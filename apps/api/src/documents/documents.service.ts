import {
  Injectable,
  BadRequestException,
  ForbiddenException,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../prisma/prisma.service';
import { MailService } from '../mail/mail.service';
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
} from '@aws-sdk/client-s3';
import { RealtimeGateway } from '../notifications/realtime.gateway';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import {
  DocumentFolderKey,
  FolderMapping,
  DocType as SharedDocType,
} from '@aurus/shared';
import { Prisma, DocType as PrismaDocType } from '@prisma/client';
import { randomUUID } from 'crypto';
import { Readable } from 'stream';

@Injectable()
export class DocumentService {
  private readonly logger = new Logger(DocumentService.name);
  private s3: S3Client;
  private bucket: string;
  private readonly s3Region: string;
  private readonly s3Endpoint: string | undefined;
  private readonly defaultDocTypeByFolder: Record<string, string> = {
    ENGAGEMENT_LETTER: 'ENGAGEMENT',
    KYC_DOCUMENTS: 'GENERIC',
    SUBSCRIPTION_DOCUMENTS: 'SUBSCRIPTION',
    SHARE_CERTIFICATE: 'SHARE_CERT',
    REPORTS: 'REPORT',
    BROKER_GLOBAL_DOCS: 'BROKER_FINANCIALS',
  };
  private readonly reportDocTypes: string[] = [
    'REPORT',
    'MONTHLY',
    'QUARTERLY',
    'ANNUAL',
  ];

  constructor(
    private prisma: PrismaService,
    private configService: ConfigService,
    private mailService: MailService,
    private realtimeGateway: RealtimeGateway,
  ) {
    const bucket = this.configService.get<string>('S3_BUCKET')!;
    const rawEndpoint =
      this.configService.get<string>('S3_ENDPOINT')?.trim() || undefined;
    const s3Endpoint = this.normalizeS3Endpoint(rawEndpoint, bucket);
    const usePathStyle = s3Endpoint ? !this.isAwsEndpoint(s3Endpoint) : false;
    this.s3Endpoint = s3Endpoint;
    this.s3Region = this.configService.get('S3_REGION') || 'us-east-1';

    this.s3 = new S3Client({
      endpoint: s3Endpoint,
      credentials: {
        accessKeyId: this.configService.get('S3_ACCESS_KEY')!,
        secretAccessKey: this.configService.get('S3_SECRET_KEY')!,
      },
      forcePathStyle: usePathStyle,
      region: this.s3Region,
    });
    this.bucket = bucket;
  }

  private requireInvestorForDocument<T extends { investor: unknown | null }>(
    document: T,
  ): NonNullable<T['investor']> {
    if (!document.investor) {
      throw new BadRequestException(
        'Document is missing its linked investor record.',
      );
    }

    return document.investor as NonNullable<T['investor']>;
  }

  async uploadDocument(
    investorId: string | null,
    folderKey: DocumentFolderKey,
    file: Express.Multer.File,
    uploadedByUserId: string,
    docType: string = 'GENERIC',
    accessLevel: string = 'INVESTOR_VISIBLE',
    metadata?: any,
    meta?: { ip?: string; userAgent?: string },
  ) {
    const persistedDocType = this.resolveDocTypeForPersistence(
      folderKey,
      docType,
    );
    const yyyy = new Date().getFullYear();
    const mm = String(new Date().getMonth() + 1).padStart(2, '0');
    const folderName = FolderMapping[folderKey];

    const docId = randomUUID();
    const storageKey = `investors/${investorId}/${folderName}/${yyyy}/${mm}/${docId}-${file.originalname.replace(/\s+/g, '_')}`;

    this.logger.log(
      `Storage upload starting. investorId=${investorId} bucket=${this.bucket} key=${storageKey} folder=${folderKey} requestedDocType=${docType} persistedDocType=${persistedDocType} mimeType=${file.mimetype} sizeBytes=${file.size}`,
    );

    const command = new PutObjectCommand({
      Bucket: this.bucket,
      Key: storageKey,
      Body: file.buffer,
      ContentType: file.mimetype,
    });

    try {
      await this.s3.send(command);
      this.logger.log(
        `Storage upload succeeded. investorId=${investorId} bucket=${this.bucket} key=${storageKey} folder=${folderKey} persistedDocType=${persistedDocType}`,
      );
    } catch (error) {
      this.logger.error(
        `Document upload to storage failed. investorId=${investorId} bucket=${this.bucket} key=${storageKey} folder=${folderKey} docType=${persistedDocType} region=${this.s3Region} endpoint=${this.s3Endpoint || 'aws-default'} reason=${this.getErrorMessage(error)}`,
        error instanceof Error ? error.stack : undefined,
      );
      throw new InternalServerErrorException('Unable to upload document.');
    }

    const created = await this.prisma.document.create({
      data: {
        id: docId,
        investorId: investorId as any, // Bypass lint until Prisma is regenerated
        folderKey: folderKey as any,
        uploadedByUserId,
        fileName: file.originalname,
        mimeType: file.mimetype,
        sizeBytes: BigInt(file.size),
        storageKey,
        checksumSha256: 'placeholder',
        docType: persistedDocType as any,
        accessLevel,
        metadata: metadata || undefined,
      } as any,
    });

    this.logger.log(
      `Document row created. investorId=${investorId} documentId=${created.id} folder=${created.folderKey} docType=${created.docType} accessLevel=${created.accessLevel}`,
    );

    await this.prisma.documentAccessLog.create({
      data: {
        documentId: created.id,
        userId: uploadedByUserId,
        action: 'UPLOAD',
        ip: meta?.ip || null,
        userAgent: meta?.userAgent || null,
      },
    });

    this.logger.log(
      `Document access log recorded. investorId=${investorId} documentId=${created.id} uploadedByUserId=${uploadedByUserId}`,
    );

    if (
      investorId &&
      folderKey === 'REPORTS' &&
      accessLevel === 'INVESTOR_VISIBLE'
    ) {
      await this.prisma.auditLog.create({
        data: {
          actorUserId: uploadedByUserId,
          action: 'REPORT_PUBLISHED',
          entityType: 'Document',
          entityId: created.id,
          metadata: {
            investorId,
            fileName: file.originalname,
            docType: persistedDocType,
            source: 'UPLOAD',
          },
          ip: meta?.ip || null,
          userAgent: meta?.userAgent || null,
        },
      });

      const investor = (await this.prisma.investorProfile.findUnique({
        where: { id: investorId },
        include: { user: { select: { email: true } } },
      })) as any;
      if (investor?.user?.email) {
        await this.mailService.sendReportUploadedNotification(
          investor.user.email,
          investor.fullName,
          file.originalname,
          this.toReportCategoryLabel(docType),
        );
      }
    }

    return this.serializeDocument(created);
  }

  async uploadBuffer(
    investorId: string | null,
    folderKey: DocumentFolderKey,
    fileName: string,
    mimeType: string,
    buffer: Buffer,
    uploadedByUserId: string,
    docType: string = 'GENERIC',
    accessLevel: string = 'INVESTOR_VISIBLE',
    metadata?: any,
    meta?: { ip?: string; userAgent?: string },
  ) {
    const persistedDocType = this.resolveDocTypeForPersistence(
      folderKey,
      docType,
    );
    const yyyy = new Date().getFullYear();
    const mm = String(new Date().getMonth() + 1).padStart(2, '0');
    const folderName = FolderMapping[folderKey];

    const docId = randomUUID();
    const storageKey = `investors/${investorId}/${folderName}/${yyyy}/${mm}/${docId}-${fileName.replace(/\s+/g, '_')}`;

    const command = new PutObjectCommand({
      Bucket: this.bucket,
      Key: storageKey,
      Body: buffer,
      ContentType: mimeType,
    });

    try {
      await this.s3.send(command);
    } catch (error) {
      this.logger.error(
        `Buffered document upload to storage failed. investorId=${investorId} bucket=${this.bucket} key=${storageKey} folder=${folderKey} docType=${persistedDocType} region=${this.s3Region} endpoint=${this.s3Endpoint || 'aws-default'} reason=${this.getErrorMessage(error)}`,
        error instanceof Error ? error.stack : undefined,
      );
      throw new InternalServerErrorException('Unable to upload document.');
    }

    const created = await this.prisma.document.create({
      data: {
        id: docId,
        investorId: investorId as any,
        folderKey: folderKey as any,
        uploadedByUserId,
        fileName,
        mimeType,
        sizeBytes: BigInt(buffer.length),
        storageKey,
        checksumSha256: 'placeholder',
        docType: persistedDocType as any,
        accessLevel,
        metadata: metadata || undefined,
      } as any,
    });

    await this.prisma.documentAccessLog.create({
      data: {
        documentId: created.id,
        userId: uploadedByUserId,
        action: 'UPLOAD',
        ip: meta?.ip || null,
        userAgent: meta?.userAgent || null,
      },
    });

    if (
      investorId &&
      folderKey === 'REPORTS' &&
      accessLevel === 'INVESTOR_VISIBLE'
    ) {
      await this.prisma.auditLog.create({
        data: {
          actorUserId: uploadedByUserId,
          action: 'REPORT_PUBLISHED',
          entityType: 'Document',
          entityId: created.id,
          metadata: {
            investorId,
            fileName,
            docType: persistedDocType,
            source: 'UPLOAD',
          },
          ip: meta?.ip || null,
          userAgent: meta?.userAgent || null,
        },
      });

      const investor = (await this.prisma.investorProfile.findUnique({
        where: { id: investorId },
        include: { user: { select: { email: true } } },
      })) as any;
      if (investor?.user?.email) {
        await this.mailService.sendReportUploadedNotification(
          investor.user.email,
          investor.fullName,
          fileName,
          this.toReportCategoryLabel(docType),
        );
      }
    }

    return this.serializeDocument(created);
  }

  async listDocuments(options: {
    actorUserId: string;
    actorRole: string;
    folderKey?: DocumentFolderKey;
    investorId?: string;
    search?: string;
    limit?: number;
  }) {
    const allowedViewerRoles = new Set([
      'INVESTOR',
      'SOLICITOR',
      'ADMIN',
      'FUND_MANAGER',
      'SUPER_ADMIN',
      'BROKER',
    ]);
    if (!allowedViewerRoles.has(options.actorRole)) {
      throw new ForbiddenException('You do not have access to documents');
    }

    const where: any = {};
    where.NOT = [
      {
        fileName: {
          endsWith: '.enc',
          mode: 'insensitive',
        },
      },
    ];
    const isFundManager = options.actorRole === 'FUND_MANAGER';
    const isAdminLike = ['ADMIN', 'SUPER_ADMIN'].includes(options.actorRole);
    if (isFundManager) {
      where.accessLevel = {
        in: ['INVESTOR_VISIBLE', 'INTERNAL_REVIEW'],
      };
    } else if (isAdminLike) {
      where.accessLevel = {
        in: [
          'INVESTOR_VISIBLE',
          'INTERNAL_REVIEW',
          'NDA_PROTECTED',
          'PUBLIC_TO_AUTHORIZED',
        ],
      };
    } else {
      where.accessLevel = 'INVESTOR_VISIBLE';
    }

    if (isFundManager) {
      if (options.folderKey && options.folderKey !== 'REPORTS') {
        throw new ForbiddenException(
          'Fund managers can only access the reports folder.',
        );
      }
      // Fund managers are scoped only to investor report vault entries.
      where.folderKey = 'REPORTS';
      const supportedReportDocTypes = this.getSupportedReportDocTypes();
      where.docType =
        supportedReportDocTypes.length === 1
          ? supportedReportDocTypes[0]
          : { in: supportedReportDocTypes };
    }
    if (options.folderKey && !isFundManager) {
      where.folderKey = options.folderKey;
      if (options.folderKey === 'REPORTS') {
        // Messaging attachments currently use REPORTS as storage; keep explorer reports clean.
        const supportedReportDocTypes = this.getSupportedReportDocTypes();
        where.docType =
          supportedReportDocTypes.length === 1
            ? supportedReportDocTypes[0]
            : { in: supportedReportDocTypes };
      }
    }

    const cleanSearch =
      typeof options.search === 'string' ? options.search.trim() : '';
    if (cleanSearch.length > 0) {
      where.fileName = {
        contains: cleanSearch,
        mode: 'insensitive',
      };
    }

    const cleanInvestorId =
      typeof options.investorId === 'string' ? options.investorId.trim() : '';

    if (options.actorRole === 'INVESTOR') {
      const investor = await this.prisma.investorProfile.findUnique({
        where: { userId: options.actorUserId },
        select: { id: true },
      });
      if (!investor) {
        throw new BadRequestException('Investor profile not found');
      }

      if (cleanInvestorId && cleanInvestorId !== investor.id) {
        throw new ForbiddenException(
          'You can only access your own document vault',
        );
      }

      where.investorId = investor.id;
    } else if (options.actorRole === 'SOLICITOR') {
      if (cleanInvestorId) {
        const investor = await this.prisma.investorProfile.findUnique({
          where: { id: cleanInvestorId },
          select: { id: true, assignedSolicitorId: true },
        });
        if (!investor) {
          throw new BadRequestException('Investor not found');
        }
        if (investor.assignedSolicitorId !== options.actorUserId) {
          throw new ForbiddenException(
            'You can only access documents for your assigned investors',
          );
        }
        where.investorId = investor.id;
      } else {
        where.investor = { assignedSolicitorId: options.actorUserId };
      }
    } else if (cleanInvestorId) {
      const investor = await this.prisma.investorProfile.findUnique({
        where: { id: cleanInvestorId },
        select: { id: true },
      });
      if (!investor) {
        throw new BadRequestException('Investor not found');
      }
      where.investorId = investor.id;
    } else if (options.actorRole === 'BROKER') {
      where.folderKey = 'BROKER_GLOBAL_DOCS';
      where.investorId = null;
      const broker = await this.prisma.user.findUnique({
        where: { id: options.actorUserId },
        select: { brokerNdaSigned: true },
      });
      where.accessLevel = broker?.brokerNdaSigned
        ? { in: ['NDA_PROTECTED', 'PUBLIC_TO_AUTHORIZED'] }
        : 'PUBLIC_TO_AUTHORIZED';
    }

    const limit = Math.min(Math.max(options.limit ?? 100, 1), 200);

    const rows = await this.prisma.document.findMany({
      where,
      orderBy: [{ displayOrder: 'asc' }, { createdAt: 'desc' }] as any,
      take: limit,
      include: {
        investor: {
          select: {
            id: true,
            fullName: true,
            user: { select: { email: true } },
          },
        },
        uploadedByUser: {
          select: {
            id: true,
            email: true,
            role: true,
          },
        },
      },
    });

    const seenSignedDocKeys = new Set<string>();
    const dedupedRows = rows.filter((row) => {
      const isSignedContract =
        (row.docType === 'ENGAGEMENT' &&
          row.fileName === 'Engagement_Letter_Signed.pdf') ||
        (row.docType === 'SUBSCRIPTION' &&
          row.fileName === 'Subscription_Documents_Signed.pdf');

      if (!isSignedContract) {
        return true;
      }

      const dedupeKey = `${row.investorId}:${row.docType}:${row.fileName}`;
      if (seenSignedDocKeys.has(dedupeKey)) {
        return false;
      }
      seenSignedDocKeys.add(dedupeKey);
      return true;
    });

    return dedupedRows.map((row) => ({
      ...this.serializeDocument(row),
      investor: row.investor
        ? {
            id: row.investor.id,
            fullName: row.investor.fullName,
            email: row.investor.user?.email || null,
          }
        : null,
      uploadedByUser: row.uploadedByUser,
    }));
  }

  async sendReviewedReportToInvestor(
    documentId: string,
    actorUserId: string,
    actorRole: string,
    meta?: { ip?: string; userAgent?: string },
  ) {
    if (!['FUND_MANAGER', 'ADMIN'].includes(actorRole)) {
      throw new ForbiddenException(
        'Only fund managers or admins can send reviewed reports.',
      );
    }

    const doc = await this.prisma.document.findUnique({
      where: { id: documentId },
      include: {
        investor: {
          select: {
            id: true,
            fullName: true,
            status: true,
            user: { select: { id: true, email: true } },
          },
        },
      },
    });

    if (!doc) {
      throw new BadRequestException('Document not found');
    }

    const investor = this.requireInvestorForDocument(doc);

    const isReportDoc =
      doc.folderKey === 'REPORTS' &&
      this.getSupportedReportDocTypes().includes(String(doc.docType));
    if (!isReportDoc) {
      throw new BadRequestException('Only report documents can be sent.');
    }

    if (doc.accessLevel !== 'INTERNAL_REVIEW') {
      throw new BadRequestException(
        'This report is already sent or not pending review.',
      );
    }

    if (investor.status !== 'COMPLETED') {
      throw new ForbiddenException(
        'Reports can only be sent when investor onboarding is COMPLETED.',
      );
    }

    const published = await this.prisma.document.update({
      where: { id: documentId },
      data: {
        accessLevel: 'INVESTOR_VISIBLE',
      },
    });

    await this.prisma.documentAccessLog.create({
      data: {
        documentId: doc.id,
        userId: actorUserId,
        action: 'VIEW',
        ip: meta?.ip || null,
        userAgent: meta?.userAgent || null,
      },
    });

    if (investor.user?.email) {
      await this.mailService.sendReportUploadedNotification(
        investor.user.email,
        investor.fullName,
        doc.fileName,
        this.toReportCategoryLabel(String(doc.docType)),
      );
    }

    await this.prisma.auditLog.create({
      data: {
        actorUserId,
        action: 'REPORT_REVIEWED_AND_SENT',
        entityType: 'Document',
        entityId: doc.id,
        metadata: {
          investorId: doc.investorId,
          fileName: doc.fileName,
          docType: doc.docType,
          sentByRole: actorRole,
        },
        ip: meta?.ip || null,
        userAgent: meta?.userAgent || null,
      },
    });

    return {
      success: true,
      message: 'Report sent to investor successfully.',
      document: this.serializeDocument(published),
    };
  }

  async getDownloadUrl(
    documentId: string,
    userId: string,
    userRole: string,
    meta?: { ip?: string; userAgent?: string; forceDownload?: boolean },
  ) {
    const doc = await this.prisma.document.findUnique({
      where: { id: documentId },
      include: {
        investor: {
          select: {
            id: true,
            userId: true,
            assignedSolicitorId: true,
          },
        },
      },
    });
    if (!doc) throw new BadRequestException('Document not found');

    const investor = doc.investorId
      ? this.requireInvestorForDocument(doc)
      : null;

    const allowedRoles = new Set([
      'INVESTOR',
      'SOLICITOR',
      'ADMIN',
      'FUND_MANAGER',
      'SUPER_ADMIN',
      'BROKER',
    ]);
    if (!allowedRoles.has(userRole)) {
      throw new ForbiddenException('You do not have access to this document');
    }

    if (investor) {
      if (userRole === 'INVESTOR' && (investor as any).userId !== userId) {
        throw new ForbiddenException('You do not have access to this document');
      }

      if (
        userRole === 'SOLICITOR' &&
        (investor as any).assignedSolicitorId !== userId
      ) {
        throw new ForbiddenException('You do not have access to this document');
      }
    } else {
      // Global document (no investorId)
      if (doc.folderKey === 'BROKER_GLOBAL_DOCS') {
        if (!['BROKER', 'SUPER_ADMIN', 'ADMIN'].includes(userRole)) {
          throw new ForbiddenException(
            'You do not have access to this global document',
          );
        }
        if (userRole === 'BROKER' && doc.accessLevel === 'NDA_PROTECTED') {
          const broker = await this.prisma.user.findUnique({
            where: { id: userId },
            select: { brokerNdaSigned: true },
          });
          if (!broker?.brokerNdaSigned) {
            throw new ForbiddenException(
              'Sign the NDA before opening this protected document.',
            );
          }
        }
      } else if (userRole === 'INVESTOR' || userRole === 'SOLICITOR') {
        throw new ForbiddenException('You do not have access to this document');
      }
    }

    if (userRole === 'FUND_MANAGER') {
      const isReportDoc =
        doc.folderKey === 'REPORTS' &&
        this.getSupportedReportDocTypes().includes(String(doc.docType));
      if (!isReportDoc) {
        throw new ForbiddenException(
          'Fund managers can only access investor report documents.',
        );
      }
    }

    await this.prisma.documentAccessLog.create({
      data: {
        documentId,
        userId,
        action: 'DOWNLOAD',
        ip: meta?.ip || null,
        userAgent: meta?.userAgent || null,
      },
    });

    const command = new GetObjectCommand({
      Bucket: this.bucket,
      Key: doc.storageKey,
      ResponseContentDisposition: meta?.forceDownload
        ? `attachment; filename="${this.sanitizeDownloadFileName(doc.fileName)}"`
        : userRole === 'BROKER' || doc.folderKey === 'BROKER_GLOBAL_DOCS'
          ? 'inline'
          : undefined,
    });

    return getSignedUrl(this.s3, command, { expiresIn: 300 });
  }

  private sanitizeDownloadFileName(fileName: string) {
    return (fileName || 'document.pdf').replace(/["\\\r\n]/g, '_');
  }

  async getObjectBuffer(storageKey: string) {
    const command = new GetObjectCommand({
      Bucket: this.bucket,
      Key: storageKey,
    });

    const response = await this.s3.send(command);
    if (!response.Body) {
      throw new BadRequestException('Document body not found in storage');
    }

    const body = response.Body as any;

    if (typeof body.transformToByteArray === 'function') {
      const bytes = await body.transformToByteArray();
      return Buffer.from(bytes);
    }

    if (body instanceof Readable) {
      const chunks: Buffer[] = [];
      for await (const chunk of body) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
      }
      return Buffer.concat(chunks);
    }

    throw new BadRequestException('Unsupported storage stream response');
  }

  async deleteDocument(documentId: string, userId: string, userRole: string) {
    const doc = await this.prisma.document.findUnique({
      where: { id: documentId },
      include: {
        investor: {
          select: {
            id: true,
            userId: true,
            assignedSolicitorId: true,
          },
        },
      },
    });

    if (!doc) {
      throw new BadRequestException('Document not found');
    }

    const investor = doc.investorId
      ? this.requireInvestorForDocument(doc)
      : null;

    // Permission Check
    const isOwner =
      investor &&
      userRole === 'INVESTOR' &&
      (investor as any).userId === userId;
    const isAssignedSolicitor =
      investor &&
      userRole === 'SOLICITOR' &&
      (investor as any).assignedSolicitorId === userId;
    const isAdmin = userRole === 'ADMIN' || userRole === 'SUPER_ADMIN';
    const isFundManagerReport =
      userRole === 'FUND_MANAGER' &&
      doc.folderKey === 'REPORTS' &&
      this.getSupportedReportDocTypes().includes(String(doc.docType));

    if (!isOwner && !isAssignedSolicitor && !isAdmin && !isFundManagerReport) {
      throw new ForbiddenException(
        'You do not have permission to delete this document',
      );
    }

    // 1. Delete from S3
    try {
      const command = new DeleteObjectCommand({
        Bucket: this.bucket,
        Key: doc.storageKey,
      });
      await this.s3.send(command);
    } catch (error) {
      console.error(`Failed to delete S3 object: ${doc.storageKey}`, error);
      // Continue to delete metadata even if S3 fails (orphan cleanup)
    }

    // 2. Delete all Access Logs (Foreign Key Constraint)
    await this.prisma.documentAccessLog.deleteMany({
      where: { documentId: documentId },
    });

    // 3. Delete from DB
    await this.prisma.document.delete({
      where: { id: documentId },
    });

    // 4. Create Audit Log (Decoupled from Document)
    await this.prisma.auditLog.create({
      data: {
        actorUserId: userId,
        action: 'DOCUMENT_DELETE',
        entityType: 'Document',
        entityId: documentId,
        metadata: {
          fileName: doc.fileName,
          investorId: doc.investorId,
          role: userRole,
        },
        ip: null,
        userAgent: null,
      },
    });

    return { success: true };
  }

  async updateBrokerDocumentSettings(
    documentId: string,
    actorUserId: string,
    updates: {
      docType: string;
      accessLevel: string;
      metadata?: Record<string, string> | null;
    },
    meta?: { ip?: string; userAgent?: string },
  ) {
    const doc = await this.prisma.document.findUnique({
      where: { id: documentId },
      select: {
        id: true,
        folderKey: true,
        fileName: true,
        docType: true,
        accessLevel: true,
        metadata: true,
      },
    });

    if (!doc) {
      throw new BadRequestException('Document not found');
    }

    if (doc.folderKey !== 'BROKER_GLOBAL_DOCS') {
      throw new BadRequestException(
        'Only broker documents can be edited here.',
      );
    }

    const persistedDocType = this.resolveDocTypeForPersistence(
      'BROKER_GLOBAL_DOCS' as DocumentFolderKey,
      updates.docType,
    ) as PrismaDocType;

    const updated = await this.prisma.document.update({
      where: { id: documentId },
      data: {
        docType: persistedDocType,
        accessLevel: updates.accessLevel,
        metadata:
          'metadata' in updates
            ? (updates.metadata ?? Prisma.JsonNull)
            : undefined,
      },
    });

    await this.prisma.auditLog.create({
      data: {
        actorUserId,
        action: 'BROKER_DOCUMENT_SETTINGS_UPDATED',
        entityType: 'Document',
        entityId: documentId,
        metadata: {
          fileName: doc.fileName,
          previousDocType: doc.docType,
          nextDocType: updated.docType,
          previousAccessLevel: doc.accessLevel,
          nextAccessLevel: updated.accessLevel,
        },
        ip: meta?.ip || null,
        userAgent: meta?.userAgent || null,
      },
    });

    return this.serializeDocument(updated);
  }

  async reorderDocuments(
    documentIds: string[],
    actorUserId: string,
    actorRole: string,
  ) {
    if (!['SUPER_ADMIN', 'ADMIN'].includes(actorRole)) {
      throw new ForbiddenException('Only administrators can reorder documents.');
    }

    if (!Array.isArray(documentIds) || documentIds.length === 0) {
      throw new BadRequestException('documentIds array is required.');
    }

    await this.prisma.$transaction(
      documentIds.map((id, index) =>
        this.prisma.document.update({
          where: { id },
          data: { displayOrder: index + 1 } as any,
        }),
      ),
    );

    await this.prisma.auditLog.create({
      data: {
        actorUserId,
        action: 'DOCUMENTS_REORDERED',
        entityType: 'Document',
        metadata: {
          count: documentIds.length,
          orderedIds: documentIds,
        },
      },
    });

    return { success: true, message: 'Document order updated successfully.' };
  }

  private isAwsEndpoint(endpoint: string): boolean {
    return endpoint.toLowerCase().includes('amazonaws.com');
  }

  private normalizeS3Endpoint(
    endpoint: string | undefined,
    bucket: string,
  ): string | undefined {
    if (!endpoint) return undefined;

    const trimmed = endpoint.replace(/\/+$/, '');
    if (!this.isAwsEndpoint(trimmed)) {
      return trimmed;
    }

    try {
      const parsed = new URL(trimmed);
      const lowerBucket = bucket.toLowerCase();
      const lowerHost = parsed.hostname.toLowerCase();
      const bucketPrefix = `${lowerBucket}.`;

      if (lowerHost.startsWith(bucketPrefix)) {
        const normalizedHost = parsed.hostname.slice(bucketPrefix.length);
        return `${parsed.protocol}//${normalizedHost}${parsed.port ? `:${parsed.port}` : ''}`;
      }

      return trimmed;
    } catch {
      return trimmed;
    }
  }

  private toReportCategoryLabel(docType: string | undefined) {
    switch ((docType || '').trim().toUpperCase()) {
      case 'MONTHLY':
        return 'Monthly Report';
      case 'QUARTERLY':
        return 'Quarterly Report';
      case 'ANNUAL':
        return 'Annual Report';
      default:
        return 'General Report';
    }
  }

  private getSupportedDocTypes() {
    // Try to get from Prisma client first
    const prismaDocTypes = Object.values(
      ((Prisma as any).DocType || {}) as Record<string, string>,
    );

    if (prismaDocTypes.length > 0) {
      return new Set<string>(prismaDocTypes);
    }

    // Fallback to shared definition if Prisma client is out of sync or not generated correctly
    return new Set<string>(Object.values(SharedDocType.Values));
  }

  private getSupportedReportDocTypes() {
    const supported = this.getSupportedDocTypes();
    const filtered = this.reportDocTypes.filter((docType) =>
      supported.has(docType),
    );
    return filtered.length > 0 ? filtered : ['REPORT'];
  }

  private resolveDocTypeForPersistence(
    folderKey: DocumentFolderKey,
    requestedDocType: string | undefined,
  ) {
    const supported = this.getSupportedDocTypes();
    const fallback = this.defaultDocTypeByFolder[folderKey] || 'GENERIC';
    const normalized =
      (requestedDocType || '').trim().toUpperCase() || fallback;

    if (supported.has(normalized)) {
      return normalized;
    }

    // Backward compatibility for deployments where Prisma client has not been regenerated yet.
    if (
      folderKey === 'REPORTS' &&
      ['MONTHLY', 'QUARTERLY', 'ANNUAL'].includes(normalized) &&
      supported.has('REPORT')
    ) {
      return 'REPORT';
    }

    throw new BadRequestException(
      `docType "${normalized}" is not supported by the current backend schema. Run Prisma migration and regenerate Prisma client.`,
    );
  }

  private serializeDocument<T extends { sizeBytes?: unknown }>(
    doc: T,
  ): Omit<T, 'sizeBytes'> & { sizeBytes: string } {
    const rawSize = (doc as any).sizeBytes;
    const sizeBytes =
      typeof rawSize === 'bigint'
        ? rawSize.toString()
        : typeof rawSize === 'number'
          ? String(rawSize)
          : typeof rawSize === 'string'
            ? rawSize
            : rawSize &&
                typeof rawSize === 'object' &&
                typeof rawSize.toString === 'function'
              ? rawSize.toString()
              : '0';

    return {
      ...(doc as any),
      sizeBytes,
    } as Omit<T, 'sizeBytes'> & { sizeBytes: string };
  }

  private getErrorMessage(error: unknown) {
    if (error instanceof Error) {
      return error.message;
    }

    if (typeof error === 'string') {
      return error;
    }

    try {
      return JSON.stringify(error);
    } catch {
      return String(error);
    }
  }
}
