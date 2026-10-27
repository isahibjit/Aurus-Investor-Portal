import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHmac, timingSafeEqual } from 'crypto';
import { DocumentService } from '../documents/documents.service';
import { MailService } from '../mail/mail.service';
import { RealtimeGateway } from '../notifications/realtime.gateway';
import { OnboardingService } from '../onboarding/onboarding.service';
import { PrismaService } from '../prisma/prisma.service';

type SignatureDocType = 'ENGAGEMENT' | 'SUBSCRIPTION' | 'BROKER_NDA';
type SignatureStatus = 'CREATED' | 'SENT' | 'DELIVERED' | 'COMPLETED' | 'VOIDED' | 'DECLINED';
type SignerRole = 'INVESTOR' | 'ADMIN' | 'BROKER';

type SignatureRecipientActions = Partial<
  Record<
    SignerRole,
    {
      actionId: string;
      email: string;
      name: string;
      routingOrder: number;
      status?: string;
    }
  >
>;

@Injectable()
export class SignatureService {
  private readonly logger = new Logger(SignatureService.name);
  private tokenCache: { accessToken: string; expiresAtMs: number } | null = null;

  constructor(
    private prisma: PrismaService,
    private configService: ConfigService,
    private documentService: DocumentService,
    private onboardingService: OnboardingService,
    private mailService: MailService,
    private realtimeGateway: RealtimeGateway,
  ) {}

  private trimToNull(value: unknown): string | null {
    if (typeof value !== 'string') return null;
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : null;
  }

  private resolveRecipientName(
    candidates: unknown[],
    fallbackEmail?: string | null,
    fallbackLabel = 'Signer',
  ): string {
    for (const candidate of candidates) {
      const resolved = this.trimToNull(candidate);
      if (resolved) return resolved;
    }

    return this.trimToNull(fallbackEmail?.split('@')[0]) || fallbackLabel;
  }

  resolveInvestorName(
    investorUser: { fullName?: string | null; email?: string | null } | null,
    metadata: any = {},
  ): string {
    const rawType = String(
      metadata.brokerType || metadata.investmentVehicle || 'INDIVIDUAL',
    ).toUpperCase();
    const isCorporate = rawType === 'COMPANY' || rawType === 'CORPORATE';

    if (isCorporate) {
      return this.resolveRecipientName(
        [
          metadata.directorName,
          metadata.authorisedSignatory,
          metadata.authorizedSignatory,
          investorUser?.fullName,
        ],
        investorUser?.email,
        'Investor',
      );
    }

    return this.resolveRecipientName(
      [metadata.investorName, investorUser?.fullName],
      investorUser?.email,
      'Investor',
    );
  }

  resolveInvestorDisplayName(
    investorUser: { fullName?: string | null; email?: string | null } | null,
    metadata: any = {},
  ): string {
    const rawType = String(
      metadata.brokerType || metadata.investmentVehicle || 'INDIVIDUAL',
    ).toUpperCase();
    const isCorporate = rawType === 'COMPANY' || rawType === 'CORPORATE';

    if (isCorporate) {
      return this.resolveRecipientName(
        [metadata.companyName, metadata.legalName, investorUser?.fullName],
        investorUser?.email,
        'Investor',
      );
    }

    return this.resolveRecipientName(
      [metadata.investorName, investorUser?.fullName],
      investorUser?.email,
      'Investor',
    );
  }

  async createEngagementEnvelope(
    investorId: string,
    investorUserId: string,
    investorEmail: string,
    investorName: string,
    _solicitor?: {
      userId: string;
      email: string;
      fullName: string;
    },
    returnPath?: string,
  ) {
    const signerName = this.resolveRecipientName(
      [investorName],
      investorEmail,
      'Investor',
    );

    const created = await this.createTemplateRequest({
      templateId: this.getRequiredConfig('ZOHO_SIGN_ENGAGEMENT_TEMPLATE_ID'),
      docType: 'ENGAGEMENT',
      returnPath,
      fieldData: this.buildMergeFields({
        investorUser: { id: investorUserId, email: investorEmail, fullName: investorName },
        metadata: { investorName },
      }),
      signers: [
        {
          role: 'INVESTOR',
          name: signerName,
          email: investorEmail,
          routingOrder: 1,
        },
      ],
    });

    await this.prisma.signatureEnvelope.create({
      data: {
        provider: 'ZOHO_SIGN',
        investorId,
        userId: investorUserId,
        providerRequestId: created.requestId,
        docType: 'ENGAGEMENT',
        status: created.status,
        recipientActions: created.recipientActions,
        rawEvents: created.raw,
      },
    });

    await this.prisma.auditLog.create({
      data: {
        actorUserId: investorUserId,
        action: 'SIGNATURE_REQUEST_SENT',
        entityType: 'INVESTOR',
        entityId: investorId,
        metadata: {
          provider: 'ZOHO_SIGN',
          providerRequestId: created.requestId,
          envelopeId: created.requestId,
          docType: 'ENGAGEMENT',
        },
      },
    });

    return this.signatureResponse(created.requestId, created.signingUrl);
  }

  async createSubscriptionEnvelopeByTemplate(
    investorId: string,
    investorUser: { id: string; email: string; fullName: string },
    metadata: any = {},
    administrator: { email: string; name: string; userId?: string },
  ) {
    const isCorporate = this.isCorporate(metadata);
    const templateId = this.getRequiredConfig(
      isCorporate
        ? 'ZOHO_SIGN_SUBSCRIPTION_CORPORATE_TEMPLATE_ID'
        : 'ZOHO_SIGN_SUBSCRIPTION_INDIVIDUAL_TEMPLATE_ID',
    );
    const investorName = this.resolveInvestorName(investorUser, metadata);
    const adminSigner = this.resolveAdminSigner(administrator);

    const created = await this.createTemplateRequest({
      templateId,
      docType: 'SUBSCRIPTION',
      fieldData: this.buildMergeFields({ investorUser, metadata, administrator: adminSigner }),
      signers: [
        {
          role: 'INVESTOR',
          name: investorName,
          email: investorUser.email,
          routingOrder: 1,
        },
        {
          role: 'ADMIN',
          name: adminSigner.name,
          email: adminSigner.email,
          routingOrder: 2,
        },
      ],
    });

    await this.prisma.signatureEnvelope.create({
      data: {
        provider: 'ZOHO_SIGN',
        investorId,
        userId: investorUser.id,
        providerRequestId: created.requestId,
        docType: 'SUBSCRIPTION',
        status: created.status,
        recipientActions: created.recipientActions,
        rawEvents: created.raw,
      },
    });

    await this.prisma.auditLog.create({
      data: {
        actorUserId: investorUser.id,
        action: 'SIGNATURE_REQUEST_SENT',
        entityType: 'INVESTOR',
        entityId: investorId,
        metadata: {
          provider: 'ZOHO_SIGN',
          providerRequestId: created.requestId,
          envelopeId: created.requestId,
          docType: 'SUBSCRIPTION',
        },
      },
    });

    return this.signatureResponse(created.requestId, created.signingUrl);
  }

  async createSubscriptionEnvelopeFromDocuments(
    investorId: string,
    actorUserId: string,
    investorUserId: string,
    investorEmail: string,
    investorName: string,
    _sourceDocuments: Array<{
      id: string;
      fileName: string;
      mimeType: string;
      storageKey: string;
    }>,
  ) {
    const investor = await this.prisma.investorProfile.findUnique({
      where: { id: investorId },
      include: { user: true, assignedSolicitor: true },
    });

    if (!investor?.user) {
      throw new BadRequestException('Investor not found for subscription signing.');
    }

    const created = await this.createSubscriptionEnvelopeByTemplate(
      investorId,
      {
        id: investorUserId,
        email: investorEmail,
        fullName: investorName,
      },
      investor.metadata || {},
      investor.assignedSolicitor
        ? {
            email: investor.assignedSolicitor.email,
            name: investor.assignedSolicitor.fullName || investor.assignedSolicitor.email,
          }
        : this.resolveAdminSigner(),
    );

    await this.prisma.auditLog.create({
      data: {
        actorUserId,
        action: 'SIGNATURE_REQUEST_REISSUED',
        entityType: 'INVESTOR',
        entityId: investorId,
        metadata: {
          provider: 'ZOHO_SIGN',
          providerRequestId: created.signatureRequestId,
          envelopeId: created.envelopeId,
          docType: 'SUBSCRIPTION',
        },
      },
    });

    return created;
  }

  async createBrokerNDAEnvelope(
    user: { id: string; email: string; fullName: string },
    metadata: any = {},
  ) {
    const brokerType = this.isCorporate(metadata) ? 'CORPORATE' : 'INDIVIDUAL';
    const templateId = this.getRequiredConfig(
      brokerType === 'CORPORATE'
        ? 'ZOHO_SIGN_BROKER_NDA_CORPORATE_TEMPLATE_ID'
        : 'ZOHO_SIGN_BROKER_NDA_INDIVIDUAL_TEMPLATE_ID',
    );
    const signerName =
      brokerType === 'CORPORATE'
        ? this.resolveInvestorDisplayName(user, metadata)
        : this.resolveInvestorName(user, metadata);

    const created = await this.createTemplateRequest({
      templateId,
      docType: 'BROKER_NDA',
      returnPath: '/app/dashboard',
      fieldData: this.buildMergeFields({ investorUser: user, metadata }),
      signers: [
        {
          role: 'BROKER',
          name: signerName,
          email: user.email,
          routingOrder: 1,
        },
      ],
    });

    await this.prisma.signatureEnvelope.create({
      data: {
        provider: 'ZOHO_SIGN',
        userId: user.id,
        providerRequestId: created.requestId,
        docType: 'BROKER_NDA',
        status: created.status,
        recipientActions: created.recipientActions,
        rawEvents: created.raw,
      },
    });

    await this.prisma.auditLog.create({
      data: {
        actorUserId: user.id,
        action: 'SIGNATURE_REQUEST_SENT',
        entityType: 'USER',
        entityId: user.id,
        metadata: {
          provider: 'ZOHO_SIGN',
          providerRequestId: created.requestId,
          envelopeId: created.requestId,
          docType: 'BROKER_NDA',
        },
      },
    });

    return this.signatureResponse(created.requestId, created.signingUrl);
  }

  async createRecipientViewUrl(
    providerRequestId: string,
    signerUserId: string,
    signerEmail: string,
    signerName: string,
    _returnPath?: string,
  ) {
    const envelope = await this.prisma.signatureEnvelope.findUnique({
      where: { providerRequestId },
    });

    if (!envelope) {
      throw new BadRequestException('No active signature request found.');
    }

    const recipientActions = (envelope.recipientActions || {}) as SignatureRecipientActions;
    const role = this.resolveRoleForSigner(
      recipientActions,
      signerEmail,
      signerUserId,
      envelope.docType,
    );
    const action = role ? recipientActions[role] : null;

    if (!action?.actionId) {
      throw new BadRequestException(
        'The signer is not registered as a recipient for this signature request.',
      );
    }

    return this.createEmbeddedSigningUrl({
      requestId: providerRequestId,
      actionId: action.actionId,
      fallbackName: signerName,
    });
  }

  async getSubscriptionCountersignUrl(
    investorId: string,
    adminUserEmail: string,
    adminUserName: string,
    returnPath: string,
  ) {
    const latestEnvelope = await this.prisma.signatureEnvelope.findFirst({
      where: {
        investorId,
        docType: 'SUBSCRIPTION',
        status: { not: 'COMPLETED' },
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!latestEnvelope) {
      throw new BadRequestException(
        'No active subscription signature request found for this investor.',
      );
    }

    const recipients = await this.getEnvelopeRecipients(latestEnvelope.providerRequestId);
    const investorSigner = this.findSignerByRoutingOrder(recipients, 1);
    if (!this.isSignerCompleted(investorSigner)) {
      throw new BadRequestException(
        'Investor has not signed the subscription letter yet.',
      );
    }

    return this.createRecipientViewUrl(
      latestEnvelope.providerRequestId,
      'admin-countersign',
      adminUserEmail,
      adminUserName,
      returnPath,
    );
  }

  async syncBrokerNDAStatus(userId: string) {
    const envelope = await this.prisma.signatureEnvelope.findFirst({
      where: { userId, docType: 'BROKER_NDA' },
      orderBy: { createdAt: 'desc' },
    });

    if (!envelope) {
      throw new BadRequestException('No NDA signature request found for this user');
    }

    const summary = await this.getRequestDetails(envelope.providerRequestId);
    const normalizedStatus = this.normalizeRequestStatus(summary);

    await this.processEnvelopeEvent(envelope.providerRequestId, normalizedStatus, {
      source: 'manual_sync',
      requestSummary: summary,
    });

    return normalizedStatus === 'COMPLETED';
  }

  async syncEnvelopeStatusForInvestor(
    investorId: string,
    docType: SignatureDocType,
  ) {
    const envelope = await this.prisma.signatureEnvelope.findFirst({
      where: { investorId, docType },
      orderBy: { createdAt: 'desc' },
    });

    if (!envelope) {
      throw new BadRequestException(
        `No ${docType.toLowerCase()} signature request found for this investor`,
      );
    }

    const summary = await this.getRequestDetails(envelope.providerRequestId);
    const normalizedStatus = this.normalizeRequestStatus(summary);
    const recipients = this.extractActions(summary);

    await this.processEnvelopeEvent(envelope.providerRequestId, normalizedStatus, {
      source: 'manual_sync',
      requestSummary: summary,
      recipientSummary: recipients,
    });

    return {
      signatureRequestId: envelope.providerRequestId,
      envelopeId: envelope.providerRequestId,
      status: normalizedStatus,
    };
  }

  async handleWebhook(
    payload: any,
    rawBody?: string | Buffer,
    signatureHeader?: string,
    sharedSecretHeader?: string,
  ) {
    this.assertWebhookSignature(rawBody, signatureHeader, sharedSecretHeader);

    const providerRequestId = this.extractRequestId(payload);
    if (!providerRequestId) {
      this.logger.warn('Zoho Sign webhook received without request id');
      return;
    }

    const normalizedStatus = this.normalizeRequestStatus(payload);
    await this.processEnvelopeEvent(providerRequestId, normalizedStatus, payload);
  }

  public async getEnvelopeRecipients(providerRequestId: string) {
    const summary = await this.getRequestDetails(providerRequestId);
    return this.extractActions(summary);
  }

  private async processEnvelopeEvent(
    providerRequestId: string,
    normalizedStatus: SignatureStatus,
    payload: any,
  ) {
    this.logger.log(
      `Handling Zoho Sign event for request ${providerRequestId}, status: ${normalizedStatus}`,
    );

    const envelope = await this.prisma.signatureEnvelope.findUnique({
      where: { providerRequestId },
    });

    if (!envelope) {
      this.logger.warn(`No local signature request found for providerRequestId=${providerRequestId}`);
      return;
    }

    const completedAt =
      normalizedStatus === 'COMPLETED'
        ? envelope.completedAt ?? new Date()
        : envelope.completedAt;
    const recipientActions = this.mergeRecipientActions(
      (envelope.recipientActions || {}) as SignatureRecipientActions,
      this.extractActions(payload),
    );

    await this.prisma.signatureEnvelope.update({
      where: { providerRequestId },
      data: {
        status: normalizedStatus,
        completedAt,
        rawEvents: payload,
        recipientActions,
      },
    });

    const isEngagement = envelope.docType === 'ENGAGEMENT';
    const isSubscription = envelope.docType === 'SUBSCRIPTION';
    const isBrokerNda = envelope.docType === 'BROKER_NDA';

    if (
      !((isEngagement || isSubscription || isBrokerNda) && (envelope.investorId || envelope.userId))
    ) {
      return;
    }

    const investor = envelope.investorId
      ? await this.prisma.investorProfile.findUnique({
          where: { id: envelope.investorId },
          include: {
            user: true,
            assignedSolicitor: {
              select: { id: true, email: true, fullName: true },
            },
          },
        })
      : null;
    const user = envelope.userId
      ? await this.prisma.user.findUnique({ where: { id: envelope.userId } })
      : null;

    if (isSubscription && normalizedStatus !== 'COMPLETED' && investor) {
      await this.handlePartialSubscriptionCompletion(
        providerRequestId,
        envelope.docType,
        investor,
        recipientActions,
      );
    }

    if (normalizedStatus !== 'COMPLETED') return;

    if (isBrokerNda && user) {
      await this.prisma.user.update({
        where: { id: user.id },
        data: { brokerNdaSigned: true, brokerNdaSignedAt: new Date() },
      });

      await this.handleBrokerNdaCompletion(providerRequestId, user);

      await this.prisma.auditLog.create({
        data: {
          actorUserId: user.id,
          action: 'BROKER_NDA_SIGNED',
          entityType: 'USER',
          entityId: user.id,
          metadata: { provider: 'ZOHO_SIGN', providerRequestId, envelopeId: providerRequestId },
        },
      });
      return;
    }

    if (investor) {
      await this.handleFinalInvestorCompletion(
        providerRequestId,
        envelope,
        investor,
        isEngagement,
        isSubscription,
      );
    }
  }

  private async handlePartialSubscriptionCompletion(
    providerRequestId: string,
    docType: string,
    investor: any,
    recipientActions: SignatureRecipientActions,
  ) {
    const investorSigner = recipientActions.INVESTOR;
    const adminSigner = recipientActions.ADMIN;

    if (!this.isSignerCompleted(investorSigner) || this.isSignerCompleted(adminSigner)) {
      return;
    }

    const adminEmail = this.configService.get<string>('ZOHO_SIGN_ADMIN_SIGNER_EMAIL');
    if (adminEmail) {
      await this.mailService
        .sendSubscriptionCountersignRequestAdmin(
          adminEmail,
          investor.fullName || 'Investor',
          investor.id,
        )
        .catch((err) => {
          this.logger.error(`Failed to send admin countersign request email: ${err.message}`);
        });
    }

    const currentMetadata = (investor.metadata as any) || {};
    if (currentMetadata.investorSubscriptionSignedAt) return;

    await this.prisma.investorProfile.update({
      where: { id: investor.id },
      data: {
        status: 'SUBSCRIPTION_COMPLETED_AWAITING_CONFIRMATION',
        metadata: {
          ...currentMetadata,
          investorSubscriptionSignedAt: new Date().toISOString(),
        },
      },
    });

    await this.prisma.auditLog.create({
      data: {
        actorUserId: investor.userId,
        action: 'SIGNATURE_SUBSCRIPTION_PARTIAL_COMPLETED',
        entityType: 'INVESTOR',
        entityId: investor.id,
        metadata: {
          provider: 'ZOHO_SIGN',
          providerRequestId,
          envelopeId: providerRequestId,
          docType,
          signer: 'INVESTOR',
        },
      },
    });

    const realtimePayload = {
      investorId: investor.id,
      investorName: investor.fullName,
      fromStatus: investor.status,
      toStatus: 'SUBSCRIPTION_COMPLETED_AWAITING_CONFIRMATION',
    };
    this.realtimeGateway.emitToUser(investor.userId, 'onboarding:status-changed', realtimePayload);
    this.realtimeGateway.emitToRole('ADMIN', 'onboarding:status-changed', realtimePayload);
    this.realtimeGateway.emitToRole('SOLICITOR', 'onboarding:status-changed', realtimePayload);
  }

  private async handleFinalInvestorCompletion(
    providerRequestId: string,
    envelope: any,
    investor: any,
    isEngagement: boolean,
    isSubscription: boolean,
  ) {
    const signedFileName = isEngagement
      ? 'Engagement_Letter_Signed.pdf'
      : 'Subscription_Documents_Signed.pdf';
    const targetFolder = isEngagement ? 'ENGAGEMENT_LETTER' : 'SUBSCRIPTION_DOCUMENTS';
    const targetDocType = isEngagement ? 'ENGAGEMENT' : 'SUBSCRIPTION';
    let statusAdvanced = false;

    const existingSignedDoc = await this.prisma.document.findFirst({
      where: {
        investorId: investor.id,
        docType: targetDocType as any,
        fileName: signedFileName,
      },
    });

    let signedPdf: Buffer | null = null;
    if (!existingSignedDoc) {
      try {
        signedPdf = await this.downloadCombinedEnvelopePdf(providerRequestId);
        await this.documentService.uploadBuffer(
          investor.id,
          targetFolder as any,
          signedFileName,
          'application/pdf',
          signedPdf,
          investor.userId,
          targetDocType as any,
        );
      } catch (error: any) {
        this.logger.error(`Unable to persist signed PDF: ${error.message}`);
      }
    }

    if (investor.user?.email) {
      try {
        if (!signedPdf) {
          signedPdf = await this.downloadCombinedEnvelopePdf(providerRequestId).catch(() => null);
        }
        if (signedPdf) {
          const recipientName =
            investor.fullName ||
            investor.user.fullName ||
            investor.user.email.split('@')[0] ||
            'Investor';
          await this.mailService.sendSignedDocumentToInvestor({
            email: investor.user.email,
            fullName: recipientName,
            docType: targetDocType as 'ENGAGEMENT' | 'SUBSCRIPTION',
            signedPdfBuffer: signedPdf,
            fileName: signedFileName,
          });
        }
      } catch (mailError: any) {
        this.logger.error(
          `Failed to email signed ${targetDocType} document to investor ${investor.user.email}: ${mailError?.message || mailError}`,
        );
      }
    }

    if (
      isEngagement &&
      ['ONBOARDING_INITIATED', 'ENGAGEMENT_SIGNED'].includes(investor.status)
    ) {
      const investorMetadata = (investor.metadata as any) || {};

      if (investor.assignedSolicitor?.email) {
        await this.mailService
          .sendEngagementSigningRequestToSolicitor(
            investor.assignedSolicitor.email,
            investor.assignedSolicitor.fullName || investor.assignedSolicitor.email,
            this.resolveInvestorDisplayName(investor.user as any, investorMetadata),
            this.resolveInvestorName(investor.user as any, investorMetadata),
          )
          .catch((error: any) => {
            this.logger.error(
              `Failed to send engagement completion notification to solicitor ${investor.assignedSolicitor?.email}: ${error?.message || error}`,
            );
          });
      }

      await this.onboardingService.updateStatus(
        investor.id,
        'AWAITING_PAYMENT_CONFIRMATION',
        investor.userId,
      );
      statusAdvanced = true;
    }

    if (
      isSubscription &&
      ['KYC_APPROVED', 'SUBSCRIPTION_COMPLETED_AWAITING_CONFIRMATION'].includes(investor.status)
    ) {
      const metadata = (investor.metadata as any) || {};
      const rejectedAt = metadata.subscriptionRejectedAt
        ? new Date(metadata.subscriptionRejectedAt)
        : null;
      const envelopeCreatedAt = new Date(envelope.createdAt);

      if (!rejectedAt || envelopeCreatedAt > rejectedAt) {
        await this.onboardingService.updateStatus(
          investor.id,
          'SUBSCRIPTION_CONFIRMED_BY_SOLICITOR',
          investor.userId,
        );
        statusAdvanced = true;

        const realtimePayload = {
          investorId: investor.id,
          investorName: investor.fullName,
          fromStatus: investor.status,
          toStatus: 'SUBSCRIPTION_CONFIRMED_BY_SOLICITOR',
        };
        this.realtimeGateway.emitToUser(investor.userId, 'onboarding:status-changed', realtimePayload);
        this.realtimeGateway.emitToRole('ADMIN', 'onboarding:status-changed', realtimePayload);
        this.realtimeGateway.emitToRole('SOLICITOR', 'onboarding:status-changed', realtimePayload);
      }
    }

    if (statusAdvanced) {
      await this.prisma.auditLog.create({
        data: {
          actorUserId: investor.userId,
          action: isEngagement
            ? 'SIGNATURE_ENGAGEMENT_COMPLETED'
            : 'SIGNATURE_SUBSCRIPTION_COMPLETED',
          entityType: 'INVESTOR',
          entityId: investor.id,
          metadata: {
            provider: 'ZOHO_SIGN',
            providerRequestId,
            envelopeId: providerRequestId,
            docType: envelope.docType,
          },
        },
      });
    }
  }

  private async handleBrokerNdaCompletion(providerRequestId: string, user: any) {
    const existingCopyEmail = await this.prisma.auditLog.findFirst({
      where: {
        action: 'BROKER_NDA_SIGNED_COPY_SENT',
        entityType: 'SIGNATURE_REQUEST',
        entityId: providerRequestId,
      },
      select: { id: true },
    });
    const signedFileName = 'Broker_NDA_Signed.pdf';
    let signedPdf: Buffer | null = null;

    try {
      signedPdf = await this.downloadCombinedEnvelopePdf(providerRequestId);
    } catch (error: any) {
      this.logger.error(`Unable to download signed broker NDA PDF: ${error.message}`);
      return;
    }

    const existingDocument = await this.prisma.document.findFirst({
      where: {
        folderKey: 'KYC_DOCUMENTS' as any,
        fileName: signedFileName,
        metadata: {
          path: ['providerRequestId'],
          equals: providerRequestId,
        } as any,
      },
      select: { id: true },
    });

    if (!existingDocument) {
      try {
        await this.documentService.uploadBuffer(
          null,
          'KYC_DOCUMENTS' as any,
          signedFileName,
          'application/pdf',
          signedPdf,
          user.id,
          'GENERIC',
          'PRIVATE',
          {
            source: 'ZOHO_SIGN',
            docType: 'BROKER_NDA',
            providerRequestId,
            brokerUserId: user.id,
            brokerEmail: user.email,
          },
        );
      } catch (error: any) {
        this.logger.error(`Unable to persist signed broker NDA PDF: ${error.message}`);
      }
    }

    if (existingCopyEmail) return;

    try {
      await this.mailService.sendBrokerNdaSignedCopy({
        email: user.email,
        fullName: this.resolveInvestorDisplayName(user, (user as any).metadata || {}),
        fileName: signedFileName,
        pdf: signedPdf,
      });

      await this.prisma.auditLog.create({
        data: {
          actorUserId: user.id,
          action: 'BROKER_NDA_SIGNED_COPY_SENT',
          entityType: 'SIGNATURE_REQUEST',
          entityId: providerRequestId,
          metadata: {
            provider: 'ZOHO_SIGN',
            providerRequestId,
            recipientEmail: user.email,
          },
        },
      });
    } catch (error: any) {
      this.logger.error(`Failed to email signed broker NDA PDF to ${user.email}: ${error.message}`);
    }
  }

  private async createTemplateRequest(input: {
    templateId: string;
    docType: SignatureDocType;
    signers: Array<{
      role: SignerRole;
      name: string;
      email: string;
      routingOrder: number;
    }>;
    fieldData: Record<string, string>;
    returnPath?: string;
  }) {
    const templateDetails = await this.getTemplateDetails(input.templateId);
    const templateActions = this.extractActions(templateDetails);
    const actions = input.signers.map((signer) => {
      const templateAction =
        this.findTemplateAction(templateActions, signer.role, signer.routingOrder) || {};
      return {
        action_id: templateAction.actionId,
        action_type: 'SIGN',
        recipient_name: signer.name,
        recipient_email: signer.email,
        role: this.roleLabel(signer.role),
        signing_order: signer.routingOrder,
        verify_recipient: false,
        is_embedded: true,
      };
    });

    const fieldData = this.buildZohoFieldData(input.fieldData);
    const payload = {
      templates: {
        field_data: fieldData,
        actions,
        notes: `Aurus ${input.docType.toLowerCase().replace('_', ' ')} signature request`,
        redirect_pages: {
          sign_success: this.resolveReturnUrl(input.returnPath),
          sign_completed: this.resolveReturnUrl(input.returnPath),
          sign_declined: this.resolveReturnUrl(input.returnPath),
        },
      },
    };

    const created = await this.zohoRequest(
      `/templates/${encodeURIComponent(input.templateId)}/createdocument`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: this.toFormBody({
          data: JSON.stringify(payload),
          is_quicksend: 'true',
        }),
      },
    );

    const request = this.extractRequest(created);
    const requestId = this.trimToNull(
      request?.request_id || created?.request_id || created?.requests?.request_id,
    );

    if (!requestId) {
      throw new BadRequestException('Zoho Sign did not return a request id');
    }

    const requestDetails = await this.getRequestDetails(requestId).catch(() => created);
    const requestActions = this.extractActions(requestDetails);
    const recipientActions = this.mapRecipientActions(input.signers, requestActions);
    const firstSigner = input.signers[0];
    const firstAction = recipientActions[firstSigner.role];
    const signingUrl = firstAction?.actionId
      ? await this.createEmbeddedSigningUrl({
          requestId,
          actionId: firstAction.actionId,
          fallbackName: firstSigner.name,
        })
      : undefined;

    if (!signingUrl) {
      throw new BadRequestException('Zoho Sign did not return a signing URL');
    }

    return {
      requestId,
      signingUrl,
      status: this.normalizeRequestStatus(requestDetails),
      recipientActions,
      raw: requestDetails,
    };
  }

  private buildMergeFields(input: {
    investorUser?: { id?: string; email?: string | null; fullName?: string | null };
    metadata?: any;
    administrator?: { email?: string | null; name?: string | null };
  }): Record<string, string> {
    const metadata = input.metadata || {};
    const user = input.investorUser || {};
    const investorName = this.resolveInvestorName(user as any, metadata);
    const isCorporate = this.isCorporate(metadata);
    const entityName =
      metadata.companyName || metadata.legalName || metadata.entityName || investorName;
    const companyNumber =
      metadata.companyRegistrationNumber ||
      metadata.registrationNumber ||
      metadata.companyNumber ||
      metadata.registeredNumber ||
      '';
    const registrationCountry =
      metadata.companyRegistrationCountry ||
      metadata.registrationCountry ||
      metadata.countryOfIncorporation ||
      metadata.incorporationCountry ||
      '';
    const address =
      metadata.registeredAddress ||
      metadata.registeredOfficeAddress ||
      metadata.registeredOffice ||
      metadata.residentialAddress ||
      metadata.address ||
      '';
    const authorisedSignatory =
      metadata.authorisedSignatory ||
      metadata.authorizedSignatory ||
      metadata.directorName ||
      user.fullName ||
      investorName;
    const personName = authorisedSignatory || investorName;
    const primaryName = isCorporate ? entityName : personName;
    const today = this.formatZohoDateField(new Date());

    return this.cleanFieldData({
      InvestorName: primaryName,
      FullName: primaryName,
      Email: user.email || '',
      InvestorEmail: user.email || '',
      Phone: metadata.phone || metadata.phoneNumber || '',
      Address: address,
      ResidentialAddress: isCorporate ? address : metadata.residentialAddress || metadata.address || '',
      RegisteredAddress: address,
      RegistrationNumber: companyNumber,
      CountryName: registrationCountry,
      InvestmentAmount: metadata.investmentAmount || metadata.amount || '',
      SolicitorDetails: metadata.solicitorDetails || '',
      AdministratorDetails:
        input.administrator?.name || input.administrator?.email || '',
      AdministratorName: input.administrator?.name || '',
      AdministratorEmail: input.administrator?.email || '',
      BrokerDetails: metadata.brokerDetails || entityName || '',
      BrokerName: isCorporate ? entityName : metadata.brokerName || user.fullName || '',
      CompanyDetails: metadata.companyDetails || entityName,
      CompanyName: entityName,
      CompanyNumber: companyNumber,
      CompanyRegistrationNumber: companyNumber,
      LegalEntityName: metadata.legalName || entityName,
      LegalEntityAddress: metadata.address || address,
      EntityName: entityName,
      Recipient: entityName,
      RecipientName: entityName,
      RecipientCompanyName: entityName,
      RecipientCompanyNumber: companyNumber,
      RecipientAddress: address,
      RecipientRegisteredOffice: address,
      RecipientRegisteredOfficeAddress: address,
      AuthorisedSignatory: authorisedSignatory,
      AuthorizedSignatory: authorisedSignatory,
      SignerName: authorisedSignatory,
      SignerFullName: authorisedSignatory,
      DirectorName: metadata.directorName || '',
      RegistrationCountry: registrationCountry,
      CompanyRegistrationCountry: registrationCountry,
      CountryOfIncorporation: registrationCountry,
      RegisteredOffice: address,
      RegisteredOfficeAddress: address,
      'Recipient Name': entityName,
      'Recipient Email': user.email || '',
      'Recipient Phone': metadata.phone || metadata.phoneNumber || '',
      'Recipient Company Name': entityName,
      'Recipient Company Number': companyNumber,
      'Recipient Address': address,
      'Recipient Registered Office': address,
      'Recipient Registered Office Address': address,
      'Country Name': registrationCountry,
      'Registered Address': address,
      'Registration Number': companyNumber,
      'Company Name': entityName,
      'Company Number': companyNumber,
      'Company Registration Number': companyNumber,
      'Registration No': companyNumber,
      'Company Registration No': companyNumber,
      'Registered Number': companyNumber,
      'Registration Country': registrationCountry,
      'Country of Incorporation': registrationCountry,
      'Registered Office': address,
      'Registered Office Address': address,
      'Authorised Signatory': authorisedSignatory,
      'Authorized Signatory': authorisedSignatory,
      'Signer Name': authorisedSignatory,
      'Signer Full Name': authorisedSignatory,
      Name: primaryName,
      'Full Name': primaryName,
      Date: metadata.date || today,
      Today: today,
    });
  }

  private cleanFieldData(data: Record<string, unknown>): Record<string, string> {
    return Object.fromEntries(
      Object.entries(data).map(([key, value]) => [key, value == null ? '' : String(value)]),
    );
  }

  private buildZohoFieldData(fieldData: Record<string, string>) {
    const dateFieldNames = new Set(['Date', 'Today', 'Signing Date', 'Sign Date']);
    const fieldTextData: Record<string, string> = {};
    const fieldDateData: Record<string, string> = {};

    for (const [key, value] of Object.entries(fieldData)) {
      if (dateFieldNames.has(key)) {
        fieldDateData[key] = this.formatZohoDateField(value);
      } else {
        fieldTextData[key] = value;
      }
    }

    return {
      field_text_data: fieldTextData,
      field_boolean_data: {},
      field_date_data: fieldDateData,
    };
  }

  private formatZohoDateField(value: string | Date) {
    const date =
      value instanceof Date
        ? value
        : /^\d{4}-\d{2}-\d{2}$/.test(value)
          ? new Date(`${value}T00:00:00Z`)
          : new Date(value);

    if (Number.isNaN(date.getTime())) {
      return String(value);
    }

    const month = date.toLocaleString('en-US', {
      month: 'short',
      timeZone: 'UTC',
    });
    const day = String(date.getUTCDate()).padStart(2, '0');
    const year = date.getUTCFullYear();

    return `${month} ${day} ${year}`;
  }

  private mapRecipientActions(
    signers: Array<{ role: SignerRole; email: string; name: string; routingOrder: number }>,
    actions: any[],
  ): SignatureRecipientActions {
    return signers.reduce<SignatureRecipientActions>((acc, signer) => {
      const action =
        actions.find(
          (candidate) =>
            this.sameEmail(candidate.email, signer.email) ||
            Number(candidate.routingOrder) === signer.routingOrder ||
            this.trimToNull(candidate.role)?.toLowerCase() ===
              this.roleLabel(signer.role).toLowerCase(),
        ) || {};

      const actionId = this.trimToNull(action.actionId || action.action_id);
      if (actionId) {
        acc[signer.role] = {
          actionId,
          email: signer.email,
          name: signer.name,
          routingOrder: signer.routingOrder,
          status: action.status,
        };
      }
      return acc;
    }, {});
  }

  private mergeRecipientActions(
    current: SignatureRecipientActions,
    incomingActions: any[],
  ): SignatureRecipientActions {
    const merged = { ...current };
    for (const [role, currentAction] of Object.entries(current) as Array<
      [SignerRole, NonNullable<SignatureRecipientActions[SignerRole]>]
    >) {
      const incoming = incomingActions.find(
        (action) =>
          action.actionId === currentAction.actionId ||
          this.sameEmail(action.email, currentAction.email) ||
          Number(action.routingOrder) === Number(currentAction.routingOrder),
      );

      if (incoming) {
        merged[role] = {
          ...currentAction,
          status: incoming.status || currentAction.status,
        };
      }
    }

    return merged;
  }

  private async createEmbeddedSigningUrl(input: {
    requestId: string;
    actionId: string;
    fallbackName?: string;
  }) {
    const appUrl = this.configService.get<string>('APP_URL') || 'http://localhost:5173';
    const host = new URL(appUrl).origin;
    const response = await this.zohoRequest(
      `/requests/${encodeURIComponent(input.requestId)}/actions/${encodeURIComponent(
        input.actionId,
      )}/embedtoken`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: this.toFormBody({
          host,
        }),
      },
    );

    const url =
      this.trimToNull(response?.sign_url) ||
      this.trimToNull(response?.signing_url) ||
      this.trimToNull(response?.sign_url_url) ||
      this.trimToNull(response?.embed_url) ||
      this.trimToNull(response?.url);

    if (!url) {
      throw new BadRequestException(
        `Zoho Sign did not return an embedded signing URL for ${input.fallbackName || 'signer'}`,
      );
    }

    return url;
  }

  private async getTemplateDetails(templateId: string) {
    return this.zohoRequest(`/templates/${encodeURIComponent(templateId)}`, {
      method: 'GET',
    });
  }

  private async getRequestDetails(requestId: string) {
    return this.zohoRequest(`/requests/${encodeURIComponent(requestId)}`, {
      method: 'GET',
    });
  }

  private async downloadCombinedEnvelopePdf(requestId: string): Promise<Buffer> {
    const response = await this.zohoRawRequest(
      `/requests/${encodeURIComponent(requestId)}/pdf`,
      { method: 'GET' },
    );

    if (!response.ok) {
      throw new InternalServerErrorException(
        `Failed to download signed PDF: ${await response.text()}`,
      );
    }

    return Buffer.from(await response.arrayBuffer());
  }

  private async zohoRequest(path: string, init: RequestInit = {}, retry = true): Promise<any> {
    const response = await this.zohoRawRequest(path, init, retry);
    const contentType = response.headers.get('content-type') || '';

    if (!response.ok) {
      const err = await response.text();
      this.logger.error(`Zoho Sign request failed: ${path} -> ${err}`);
      throw new BadRequestException(`Zoho Sign API error: ${err}`);
    }

    if (!contentType.includes('application/json')) {
      return {};
    }

    return response.json();
  }

  private async zohoRawRequest(path: string, init: RequestInit = {}, retry = true) {
    const accessToken = await this.getAccessToken();
    const baseUrl =
      this.configService.get<string>('ZOHO_SIGN_API_BASE_URL') ||
      'https://sign.zoho.eu/api/v1';
    const url = `${baseUrl}${path}`;

    const response = await fetch(url, {
      ...init,
      headers: {
        ...(init.headers || {}),
        Authorization: `Zoho-oauthtoken ${accessToken}`,
      },
    });

    if (response.status === 401 && retry) {
      await this.getAccessToken(true);
      return this.zohoRawRequest(path, init, false);
    }

    return response;
  }

  private async getAccessToken(forceRefresh = false): Promise<string> {
    if (
      !forceRefresh &&
      this.tokenCache &&
      this.tokenCache.expiresAtMs > Date.now() + 60000
    ) {
      return this.tokenCache.accessToken;
    }

    const accountsUrl =
      this.configService.get<string>('ZOHO_SIGN_ACCOUNTS_URL') ||
      'https://accounts.zoho.eu';
    const response = await fetch(`${accountsUrl}/oauth/v2/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: this.toFormBody({
        refresh_token: this.getRequiredConfig('ZOHO_SIGN_REFRESH_TOKEN'),
        client_id: this.getRequiredConfig('ZOHO_SIGN_CLIENT_ID'),
        client_secret: this.getRequiredConfig('ZOHO_SIGN_CLIENT_SECRET'),
        grant_type: 'refresh_token',
      }),
    });

    if (!response.ok) {
      throw new InternalServerErrorException(
        `Zoho Sign auth failed: ${await response.text()}`,
      );
    }

    const data = await response.json();
    if (!data.access_token) {
      throw new InternalServerErrorException('Zoho Sign auth did not return an access token');
    }

    this.tokenCache = {
      accessToken: data.access_token,
      expiresAtMs: Date.now() + Number(data.expires_in || 3600) * 1000,
    };
    return this.tokenCache.accessToken;
  }

  private extractRequest(payload: any) {
    return (
      payload?.requests ||
      payload?.request ||
      payload?.templates ||
      payload?.template ||
      payload?.data?.requests ||
      payload?.data?.request ||
      payload?.data?.templates ||
      payload?.data?.template ||
      payload
    );
  }

  private extractActions(payload: any): any[] {
    const request = this.extractRequest(payload);
    const rawActions =
      request?.actions ||
      request?.request_actions ||
      payload?.actions ||
      payload?.request_actions ||
      [];

    if (!Array.isArray(rawActions)) return [];

    return rawActions.map((action: any) => ({
      actionId: String(action.action_id || action.actionId || ''),
      email: action.recipient_email || action.email || '',
      name: action.recipient_name || action.name || '',
      role: action.role || action.role_name || '',
      routingOrder: Number(action.signing_order || action.routingOrder || action.routing_order || 0),
      status: action.action_status || action.status || action.recipient_status || '',
    }));
  }

  private extractRequestId(payload: any): string | null {
    const request = this.extractRequest(payload);
    return this.trimToNull(
      request?.request_id ||
        request?.requestId ||
        payload?.request_id ||
        payload?.requestId ||
        payload?.notifications?.request_id,
    );
  }

  private normalizeRequestStatus(payloadOrStatus: any): SignatureStatus {
    const request = this.extractRequest(payloadOrStatus);
    const rawStatus =
      typeof payloadOrStatus === 'string'
        ? payloadOrStatus
        : request?.request_status ||
          request?.status ||
          payloadOrStatus?.request_status ||
          payloadOrStatus?.status ||
          payloadOrStatus?.notifications?.operation_type;
    const status = String(rawStatus || '').trim().toLowerCase();

    if (['completed', 'signed', 'request_completed'].includes(status)) return 'COMPLETED';
    if (['declined', 'rejected'].includes(status)) return 'DECLINED';
    if (['voided', 'expired', 'recalled'].includes(status)) return 'VOIDED';
    if (['delivered', 'viewed'].includes(status)) return 'DELIVERED';
    if (['created', 'draft'].includes(status)) return 'CREATED';
    return 'SENT';
  }

  private findSignerByRoutingOrder(actions: any[], routingOrder: number) {
    return actions.find((action) => Number(action.routingOrder) === routingOrder);
  }

  private isSignerCompleted(signer: any) {
    const status = String(signer?.status || '').trim().toUpperCase();
    return ['COMPLETED', 'SIGNED', 'APPROVED'].includes(status);
  }

  
  private findTemplateAction(actions: any[], role: SignerRole, routingOrder: number) {
    const roleLabel = this.roleLabel(role).toLowerCase();
    return (
      actions.find((action) => this.trimToNull(action.role)?.toLowerCase() === roleLabel) ||
      actions.find((action) => Number(action.routingOrder) === routingOrder) ||
      actions[routingOrder - 1]
    );
  }

  private resolveRoleForSigner(
    actions: SignatureRecipientActions,
    email: string,
    signerUserId: string,
    docType: string,
  ): SignerRole | null {
    const byEmail = (Object.keys(actions) as SignerRole[]).find((role) =>
      this.sameEmail(actions[role]?.email, email),
    );
    if (byEmail) return byEmail;
    if (signerUserId === 'admin-countersign' || docType === 'SUBSCRIPTION') return 'ADMIN';
    if (docType === 'BROKER_NDA') return 'BROKER';
    return 'INVESTOR';
  }

  private resolveAdminSigner(administrator?: { email?: string | null; name?: string | null }) {
    const email =
      this.trimToNull(this.configService.get<string>('ZOHO_SIGN_ADMIN_SIGNER_EMAIL')) ||
      this.trimToNull(administrator?.email) ||
      'admin@aurusic.com';
    const name = this.resolveRecipientName(
      [
        this.configService.get<string>('ZOHO_SIGN_ADMIN_SIGNER_NAME'),
        administrator?.name,
      ],
      email,
      'Administrator',
    );
    return { email, name };
  }

  private resolveReturnUrl(returnPath?: string) {
    const appUrl = this.configService.get<string>('APP_URL') || 'http://localhost:5173';
    if (returnPath?.startsWith('http')) return returnPath;
    if (returnPath) return `${appUrl}${returnPath}`;
    return this.configService.get<string>('ZOHO_SIGN_RETURN_URL') || `${appUrl}/app/onboarding`;
  }

  private isCorporate(metadata: any) {
    const rawType = String(metadata?.brokerType || metadata?.investmentVehicle || 'INDIVIDUAL').toUpperCase();
    return rawType === 'COMPANY' || rawType === 'CORPORATE';
  }

  private roleLabel(role: SignerRole) {
    if (role === 'ADMIN') return 'Admin';
    if (role === 'BROKER') return 'Broker';
    return 'Investor';
  }

  private sameEmail(left?: string | null, right?: string | null) {
    return Boolean(left && right && left.toLowerCase() === right.toLowerCase());
  }

  private toFormBody(data: Record<string, string>) {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(data)) {
      params.set(key, value);
    }
    return params.toString();
  }

  private signatureResponse(signatureRequestId: string, signingUrl?: string) {
    return {
      signatureRequestId,
      envelopeId: signatureRequestId,
      signingUrl,
    };
  }

  private assertWebhookSignature(
    rawBody?: string | Buffer,
    signatureHeader?: string,
    sharedSecretHeader?: string,
  ) {
    const secret = this.configService.get<string>('ZOHO_SIGN_WEBHOOK_SECRET');
    if (!secret) return;

    if (
      sharedSecretHeader &&
      this.safeCompare(sharedSecretHeader.trim(), secret)
    ) {
      return;
    }

    if (!rawBody || !signatureHeader) {
      throw new ForbiddenException('Missing Zoho Sign webhook signature');
    }

    const providedSignature = signatureHeader.split(',')[0]?.trim();
    if (!providedSignature) {
      throw new ForbiddenException('Invalid Zoho Sign webhook signature');
    }

    const hmac = createHmac('sha256', secret);
    hmac.update(rawBody);
    const calculatedSignature = hmac.digest('base64');

    if (!this.safeCompare(providedSignature, calculatedSignature)) {
      throw new ForbiddenException('Zoho Sign webhook signature mismatch');
    }
  }

  private safeCompare(left: string, right: string) {
    const leftBuffer = Buffer.from(left);
    const rightBuffer = Buffer.from(right);
    return (
      leftBuffer.length === rightBuffer.length &&
      timingSafeEqual(leftBuffer, rightBuffer)
    );
  }

  private getRequiredConfig(key: string): string {
    const value = this.configService.get<string>(key);
    if (!value) {
      throw new InternalServerErrorException(`Missing required config: ${key}`);
    }
    return value;
  }
}
