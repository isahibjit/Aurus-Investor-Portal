import {
  Controller,
  Post,
  Patch,
  Get,
  Param,
  Query,
  UseGuards,
  Request,
  UploadedFile,
  UseInterceptors,
  Body,
  ForbiddenException,
  BadRequestException,
  Delete,
  Res,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { DocumentService } from './documents.service';
import { PrismaService } from '../prisma/prisma.service';
import { RolesGuard } from '../auth/guards/roles.guard';
import { DocumentFolderKey, FolderMapping } from '@aurus/shared';
import { Response } from 'express';

@Controller('documents')
@UseGuards(RolesGuard)
export class DocumentController {
  private readonly inferredDocTypeByFolder: Record<DocumentFolderKey, string> =
    {
      ENGAGEMENT_LETTER: 'ENGAGEMENT',
      KYC_DOCUMENTS: 'GENERIC',
      SUBSCRIPTION_DOCUMENTS: 'SUBSCRIPTION',
      SHARE_CERTIFICATE: 'SHARE_CERT',
      REPORTS: 'REPORT',
      BROKER_GLOBAL_DOCS: 'BROKER_FINANCIALS',
    } as Record<string, string>;

  private readonly allowedDocTypesByFolder: Record<
    DocumentFolderKey,
    string[]
  > = {
    ENGAGEMENT_LETTER: ['ENGAGEMENT'],
    KYC_DOCUMENTS: ['GENERIC', 'KYC_ID', 'KYC_ADDRESS'],
    SUBSCRIPTION_DOCUMENTS: ['SUBSCRIPTION', 'PAYMENT_PROOF'],
    SHARE_CERTIFICATE: ['SHARE_CERT'],
    REPORTS: ['REPORT', 'MONTHLY', 'QUARTERLY', 'ANNUAL'],
    BROKER_GLOBAL_DOCS: [
      'BROKER_FINANCIALS',
      'BROKER_AUDITED_FINANCIALS',
      'BROKER_FORECAST',
      'BROKER_INSURER_LETTER',
      'BROKER_VALUER_LETTER',
      'BROKER_PORTFOLIO_DETAILS',
      'BROKER_ADDITIONAL',
    ],
  } as any;
  private readonly fundManagerReportDocTypes = [
    'MONTHLY',
    'QUARTERLY',
    'ANNUAL',
  ];
  private readonly brokerDocumentAccessLevels = [
    'NDA_PROTECTED',
    'PUBLIC_TO_AUTHORIZED',
  ];

  constructor(
    private readonly documentService: DocumentService,
    private readonly prisma: PrismaService,
  ) {}

  private parseFolderKey(raw: unknown): DocumentFolderKey {
    const value = typeof raw === 'string' ? raw.trim() : '';
    if (!value) {
      throw new BadRequestException('folderKey is required');
    }

    if (!(value in FolderMapping)) {
      throw new BadRequestException(
        `Invalid folderKey. Allowed values: ${Object.keys(FolderMapping).join(', ')}`,
      );
    }

    return value as DocumentFolderKey;
  }

  private parseLimit(raw: unknown) {
    if (typeof raw !== 'string' || !raw.trim()) {
      return undefined;
    }

    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) {
      throw new BadRequestException('limit must be a number');
    }
    if (parsed < 1 || parsed > 200) {
      throw new BadRequestException('limit must be between 1 and 200');
    }
    return Math.floor(parsed);
  }

  private parseDocType(folderKey: DocumentFolderKey, raw: unknown) {
    const fallbackType = this.inferredDocTypeByFolder[folderKey];
    const cleanValue = typeof raw === 'string' ? raw.trim().toUpperCase() : '';
    if (!cleanValue) {
      return fallbackType;
    }

    const allowedTypes = this.allowedDocTypesByFolder[folderKey];
    if (!allowedTypes.includes(cleanValue)) {
      throw new BadRequestException(
        `Invalid docType "${cleanValue}" for ${folderKey}. Allowed values: ${allowedTypes.join(', ')}`,
      );
    }

    return cleanValue;
  }

  private parseBrokerAccessLevel(raw: unknown) {
    const cleanValue = typeof raw === 'string' ? raw.trim().toUpperCase() : '';
    if (!cleanValue) {
      return 'NDA_PROTECTED';
    }
    if (!this.brokerDocumentAccessLevels.includes(cleanValue)) {
      throw new BadRequestException(
        `Invalid accessLevel "${cleanValue}". Allowed values: ${this.brokerDocumentAccessLevels.join(', ')}`,
      );
    }
    return cleanValue;
  }

  private parseMetadata(raw: unknown) {
    if (!raw) {
      return undefined;
    }

    if (typeof raw !== 'string') {
      return typeof raw === 'object' && !Array.isArray(raw) ? raw : undefined;
    }

    try {
      const parsed = JSON.parse(raw);
      return typeof parsed === 'object' && parsed && !Array.isArray(parsed)
        ? parsed
        : undefined;
    } catch {
      return undefined;
    }
  }

  private sanitizeBrokerDocumentMetadata(raw: unknown) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return null;
    }

    const metadata = raw as Record<string, unknown>;
    const title =
      typeof metadata.title === 'string' ? metadata.title.trim() : '';
    const description =
      typeof metadata.description === 'string'
        ? metadata.description.trim()
        : '';

    const sanitized = {
      ...(title ? { title } : {}),
      ...(description ? { description } : {}),
    };

    return Object.keys(sanitized).length > 0 ? sanitized : null;
  }

  @Get()
  async list(
    @Query('folderKey') folderKeyRaw: string | undefined,
    @Query('investorId') investorIdRaw: string | undefined,
    @Query('search') searchRaw: string | undefined,
    @Query('limit') limitRaw: string | undefined,
    @Request() req: any,
  ) {
    const folderKey = folderKeyRaw
      ? this.parseFolderKey(folderKeyRaw)
      : undefined;
    const investorId =
      typeof investorIdRaw === 'string' && investorIdRaw.trim().length > 0
        ? investorIdRaw.trim()
        : undefined;
    const search =
      typeof searchRaw === 'string' && searchRaw.trim().length > 0
        ? searchRaw.trim()
        : undefined;
    const limit = this.parseLimit(limitRaw);

    return this.documentService.listDocuments({
      actorUserId: req.user.sub,
      actorRole: req.user.role,
      folderKey,
      investorId,
      search,
      limit,
    });
  }

  @Post('upload')
  @UseInterceptors(FileInterceptor('file'))
  async upload(
    @UploadedFile() file: Express.Multer.File,
    @Body('investorId') investorId: string,
    @Body('folderKey') folderKeyRaw: string,
    @Body('docType') docTypeRaw: string | undefined,
    @Body('accessLevel') accessLevelRaw: string | undefined,
    @Body('metadata') metadataRaw: string | undefined,
    @Request() req: any,
  ) {
    if (!file) {
      throw new BadRequestException('File is required');
    }

    const folderKey = this.parseFolderKey(folderKeyRaw);
    const role = req.user.role;

    const metadata = this.parseMetadata(metadataRaw);

    if ((folderKey as string) === 'BROKER_GLOBAL_DOCS') {
      if (role !== 'SUPER_ADMIN') {
        throw new ForbiddenException(
          'Only Super Admins can upload global broker documents.',
        );
      }

      const docType = this.parseDocType(folderKey, docTypeRaw);
      const accessLevel = this.parseBrokerAccessLevel(accessLevelRaw);
      const brokerMetadata = this.sanitizeBrokerDocumentMetadata(metadata);
      return this.documentService.uploadDocument(
        null,
        folderKey,
        file,
        req.user.sub,
        docType,
        accessLevel,
        brokerMetadata,
        {
          ip: req.ip,
          userAgent: req.headers?.['user-agent'],
        },
      );
    }

    const cleanInvestorId =
      typeof investorId === 'string' ? investorId.trim() : '';
    if (!cleanInvestorId) {
      throw new BadRequestException('investorId is required');
    }

    const investor = await this.prisma.investorProfile.findUnique({
      where: { id: cleanInvestorId },
      select: {
        id: true,
        userId: true,
        assignedSolicitorId: true,
        status: true,
      },
    });
    if (!investor) {
      throw new BadRequestException('Investor not found');
    }

    if (role === 'INVESTOR' && investor.userId !== req.user.sub) {
      throw new ForbiddenException('You can only upload to your own vault');
    }
    if (role === 'SOLICITOR' && investor.assignedSolicitorId !== req.user.sub) {
      throw new ForbiddenException(
        'You can only upload documents for your assigned investors',
      );
    }

    const uploadPermissionByFolder: Record<DocumentFolderKey, string[]> = {
      ENGAGEMENT_LETTER: ['ADMIN'],
      KYC_DOCUMENTS: ['SOLICITOR', 'ADMIN'],
      SUBSCRIPTION_DOCUMENTS: ['ADMIN', 'INVESTOR'],
      SHARE_CERTIFICATE: ['ADMIN'],
      REPORTS: ['ADMIN', 'FUND_MANAGER'],
      BROKER_GLOBAL_DOCS: ['SUPER_ADMIN'],
    };

    if (!uploadPermissionByFolder[folderKey].includes(role)) {
      throw new ForbiddenException(
        `Role ${role} cannot upload to ${folderKey}`,
      );
    }

    if (role === 'FUND_MANAGER' && folderKey !== 'REPORTS') {
      throw new ForbiddenException(
        'Fund managers can only upload investor reports.',
      );
    }

    if (folderKey === 'REPORTS' && investor.status !== 'COMPLETED') {
      throw new ForbiddenException(
        'Reports can only be uploaded after investor onboarding is COMPLETED.',
      );
    }

    if (folderKey === 'SHARE_CERTIFICATE') {
      const allowedStatuses = ['ADMIN_FUNDS_CONFIRMED', 'COMPLETED'];
      if (!allowedStatuses.includes(investor.status)) {
        throw new ForbiddenException(
          'Cannot issue share certificate until admin funds confirmation (Step 9.5) is complete.',
        );
      }
    }

    const docType = this.parseDocType(folderKey, docTypeRaw);
    if (role === 'FUND_MANAGER') {
      if (!docTypeRaw || !docTypeRaw.trim()) {
        throw new BadRequestException(
          `Fund manager report uploads require docType: ${this.fundManagerReportDocTypes.join(', ')}`,
        );
      }
      if (!this.fundManagerReportDocTypes.includes(docType)) {
        throw new BadRequestException(
          `Fund managers can only upload: ${this.fundManagerReportDocTypes.join(', ')}`,
        );
      }
    }
    const accessLevel =
      role === 'FUND_MANAGER' && folderKey === 'REPORTS'
        ? 'INTERNAL_REVIEW'
        : 'INVESTOR_VISIBLE';

    return this.documentService.uploadDocument(
      cleanInvestorId,
      folderKey,
      file,
      req.user.sub,
      docType,
      accessLevel,
      metadata,
      {
        ip: req.ip,
        userAgent: req.headers?.['user-agent'],
      },
    );
  }

  @Post(':id/reports/send')
  async sendReviewedReport(@Param('id') id: string, @Request() req: any) {
    return this.documentService.sendReviewedReportToInvestor(
      id,
      req.user.sub,
      req.user.role,
      {
        ip: req.ip,
        userAgent: req.headers?.['user-agent'],
      },
    );
  }

  @Get(':id/download-url')
  async getDownloadUrl(
    @Param('id') id: string,
    @Query('download') downloadRaw: string | undefined,
    @Request() req: any,
  ) {
    return {
      url: await this.documentService.getDownloadUrl(
        id,
        req.user.sub,
        req.user.role,
        {
          ip: req.ip,
          userAgent: req.headers?.['user-agent'],
          forceDownload: downloadRaw === '1' || downloadRaw === 'true',
        },
      ),
    };
  }

  @Get(':id/download')
  async download(
    @Param('id') id: string,
    @Request() req: any,
    @Res() res: Response,
  ) {
    const url = await this.documentService.getDownloadUrl(
      id,
      req.user.sub,
      req.user.role,
      {
        ip: req.ip,
        userAgent: req.headers?.['user-agent'],
        forceDownload: true,
      },
    );

    return res.redirect(url);
  }

  @Delete(':id')
  async delete(@Param('id') id: string, @Request() req: any) {
    return this.documentService.deleteDocument(id, req.user.sub, req.user.role);
  }

  @Patch('reorder')
  async reorder(
    @Body('documentIds') documentIds: string[],
    @Request() req: any,
  ) {
    if (req.user.role !== 'SUPER_ADMIN' && req.user.role !== 'ADMIN') {
      throw new ForbiddenException('Only administrators can reorder documents.');
    }

    return this.documentService.reorderDocuments(
      documentIds,
      req.user.sub,
      req.user.role,
    );
  }

  @Patch(':id/broker-settings')
  async updateBrokerSettings(
    @Param('id') id: string,
    @Body('docType') docTypeRaw: string | undefined,
    @Body('accessLevel') accessLevelRaw: string | undefined,
    @Body('metadata') metadataRaw: unknown,
    @Request() req: any,
  ) {
    if (req.user.role !== 'SUPER_ADMIN') {
      throw new ForbiddenException(
        'Only Super Admins can edit broker documents.',
      );
    }

    const docType = this.parseDocType(
      'BROKER_GLOBAL_DOCS' as DocumentFolderKey,
      docTypeRaw,
    );
    const accessLevel = this.parseBrokerAccessLevel(accessLevelRaw);
    const metadata = this.sanitizeBrokerDocumentMetadata(
      this.parseMetadata(metadataRaw),
    );

    return this.documentService.updateBrokerDocumentSettings(
      id,
      req.user.sub,
      {
        docType,
        accessLevel,
        metadata,
      },
      {
        ip: req.ip,
        userAgent: req.headers?.['user-agent'],
      },
    );
  }
}
