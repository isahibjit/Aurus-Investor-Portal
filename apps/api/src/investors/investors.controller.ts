import {
  Controller,
  Delete,
  Get,
  Post,
  Patch,
  Param,
  Body,
  UseGuards,
  Request,
  BadRequestException,
  ForbiddenException,
  NotFoundException,
  UploadedFile,
  UploadedFiles,
  UseInterceptors,
  Logger,
  HttpCode,
  HttpStatus,
  Query,
  Res,
  StreamableFile,
} from '@nestjs/common';
import type { Response } from 'express';
import { ConfigService } from '@nestjs/config';
import { FileInterceptor, FilesInterceptor } from '@nestjs/platform-express';
import { PrismaService } from '../prisma/prisma.service';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { OnboardingService } from '../onboarding/onboarding.service';
import { MailService } from '../mail/mail.service';
import * as argon2 from 'argon2';
import { createHash, randomBytes } from 'crypto';
import { SignatureService } from '../signature/signature.service';
import { DocumentService } from '../documents/documents.service';
import { RealtimeGateway } from '../notifications/realtime.gateway';
import { AvatarService } from '../avatar/avatar.service';
import { SignatureQueueService } from '../signature/signature-queue.service';
import { PlatformSettingsService } from '../platform-settings/platform-settings.service';
import { PaymentsService } from '../payments/payments.service';

const ACCOUNT_SETUP_WINDOW_MS = 14 * 24 * 60 * 60 * 1000;

@Controller('investors')
@UseGuards(RolesGuard)
export class InvestorController {
  private readonly logger = new Logger(InvestorController.name);

  constructor(
    private prisma: PrismaService,
    private onboardingService: OnboardingService,
    private mailService: MailService,
    private signatureService: SignatureService,
    private documentService: DocumentService,
    private realtimeGateway: RealtimeGateway,
    private avatarService: AvatarService,
    private configService: ConfigService,
    private signatureQueueService: SignatureQueueService,
    private platformSettingsService: PlatformSettingsService,
    private paymentsService: PaymentsService,
  ) {}

  private buildQueuedInvitationDelivery(email: string) {
    return {
      status: 'QUEUED',
      email,
      attemptedAt: new Date().toISOString(),
      errorMessage: null,
    };
  }

  private buildAccountSetupUrl(token: string) {
    const appUrl =
      this.configService.get<string>('APP_URL') ||
      this.configService.get<string>('FRONTEND_URL') ||
      'http://localhost:5173';
    return `${appUrl.replace(/\/+$/, '')}/auth/setup-password?token=${encodeURIComponent(token)}`;
  }

  private createAccountSetupChallenge() {
    const token = randomBytes(32).toString('hex');
    return {
      tokenHash: createHash('sha256').update(token).digest('hex'),
      expiresAt: new Date(Date.now() + ACCOUNT_SETUP_WINDOW_MS),
      setupUrl: this.buildAccountSetupUrl(token),
    };
  }

  private async ensureSolicitorUser(solicitorId: string) {
    const solicitor = await this.prisma.user.findUnique({
      where: { id: solicitorId },
      select: { id: true, role: true, email: true, isActive: true },
    });

    if (!solicitor || solicitor.role !== 'SOLICITOR') {
      throw new BadRequestException(
        'Assigned solicitor must be a valid solicitor user.',
      );
    }

    if (!solicitor.isActive) {
      throw new BadRequestException('Assigned solicitor account is inactive.');
    }

    return solicitor;
  }

  private async reissueInvestorInvitation(
    investorId: string,
    actorUserId: string,
    actorRole: string,
  ) {
    const investor = await this.prisma.investorProfile.findUnique({
      where: { id: investorId },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            fullName: true,
          },
        },
      },
    });

    if (!investor) {
      throw new NotFoundException('Investor not found');
    }

    if (actorRole === 'BROKER' && investor.invitedByUserId !== actorUserId) {
      throw new ForbiddenException(
        'You can only resend invitations for investors you invited.',
      );
    }

    const initialPassword = randomBytes(16).toString('hex');
    const passwordHash = await argon2.hash(initialPassword);
    const setupChallenge = this.createAccountSetupChallenge();
    const fullName = investor.fullName || investor.user.fullName || 'Investor';

    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: investor.user.id },
        data: {
          passwordHash,
          lastPasswordChange: null,
          passwordResetTokenHash: setupChallenge.tokenHash,
          passwordResetExpiresAt: setupChallenge.expiresAt,
          otpCode: null,
          otpExpiresAt: null,
        },
      });

      await tx.investorProfile.update({
        where: { id: investor.id },
        data: {
          metadata: {
            ...this.getInvestorMetadata(investor.metadata),
            latestInvitationDelivery: this.buildQueuedInvitationDelivery(
              investor.user.email,
            ),
          },
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId,
          action: 'INVESTOR_INVITATION_REISSUED',
          entityType: 'INVESTOR',
          entityId: investor.id,
          metadata: {
            email: investor.user.email,
            actorRole,
          },
        },
      });
    });

    await this.mailService.sendInvestorInvitation(
      investor.user.email,
      fullName,
      setupChallenge.setupUrl,
      {
        invitationDelivery: {
          kind: 'INVESTOR',
          investorId: investor.id,
          userId: investor.user.id,
        },
      },
    );

    return {
      success: true,
      email: investor.user.email,
      message: 'Investor invitation email resent.',
    };
  }

  private async getInvestorByUser(userId: string) {
    const investor = await this.prisma.investorProfile.findUnique({
      where: { userId },
      include: {
        user: true,
        assignedSolicitor: {
          select: { id: true, email: true, role: true, fullName: true },
        },
      },
    });
    if (!investor) {
      throw new NotFoundException('Investor profile not found');
    }
    return investor;
  }

  private normalizePaymentNotificationMessage(
    body: { note?: unknown; message?: unknown } | undefined,
  ) {
    const rawNote = typeof body?.note === 'string' ? body.note : '';
    const rawMessage = typeof body?.message === 'string' ? body.message : '';
    const text = (rawNote || rawMessage).trim();
    return text.length > 0 ? text.slice(0, 500) : '';
  }

  private normalizeReportRequestType(raw: unknown) {
    const value = typeof raw === 'string' ? raw.trim().toUpperCase() : '';
    if (!['MONTHLY', 'QUARTERLY', 'ANNUAL'].includes(value)) {
      throw new BadRequestException(
        'reportType must be one of: MONTHLY, QUARTERLY, ANNUAL',
      );
    }
    return value as 'MONTHLY' | 'QUARTERLY' | 'ANNUAL';
  }

  private normalizeReportRequestMessage(
    body: { note?: unknown; message?: unknown } | undefined,
  ) {
    const rawNote = typeof body?.note === 'string' ? body.note : '';
    const rawMessage = typeof body?.message === 'string' ? body.message : '';
    const text = (rawNote || rawMessage).trim();
    return text.length > 0 ? text.slice(0, 500) : '';
  }

  private getSolicitorReminderState(metadata: unknown) {
    const meta =
      metadata && typeof metadata === 'object'
        ? (metadata as Record<string, any>)
        : {};
    const rawReminder =
      meta.solicitorReminder && typeof meta.solicitorReminder === 'object'
        ? (meta.solicitorReminder as Record<string, any>)
        : {};
    const rawCount = Number(rawReminder.count || 0);
    const count = Number.isFinite(rawCount) && rawCount > 0 ? rawCount : 0;

    return {
      count,
      lastSentAt:
        typeof rawReminder.lastSentAt === 'string' ? rawReminder.lastSentAt : null,
    };
  }

  private getInvestorMetadata(metadata: unknown) {
    return metadata && typeof metadata === 'object'
      ? (metadata as Record<string, any>)
      : {};
  }

  private isSolicitorFeeRestrictedRole(role: string | undefined) {
    return role === 'ADMIN';
  }

  private redactSolicitorFeeVisibility<T extends object>(
    record: T,
    role: string | undefined,
  ) {
    if (!this.isSolicitorFeeRestrictedRole(role)) {
      return record;
    }

    const redacted = { ...(record as Record<string, unknown>) };
    delete redacted.payments;
    delete redacted.solicitorFeeAmountPence;
    delete redacted.solicitorFeeCurrency;
    delete redacted.solicitorFeePayment;

    if (redacted.metadata && typeof redacted.metadata === 'object') {
      const metadata = { ...(redacted.metadata as Record<string, unknown>) };
      delete metadata.paymentNotification;
      delete metadata.solicitorFee;
      delete metadata.solicitorFeeAmountPence;
      delete metadata.solicitorFeeCurrency;
      redacted.metadata = metadata;
    }

    return redacted;
  }

  private isSolicitorFeeAuditEvent(action: string, metadata: unknown) {
    const normalizedAction = action.toUpperCase();
    if (
      normalizedAction.includes('SOLICITOR_FEE') ||
      normalizedAction === 'PAYMENT_CONFIRMED'
    ) {
      return true;
    }

    const event =
      metadata && typeof metadata === 'object'
        ? String((metadata as Record<string, unknown>).event || '').toUpperCase()
        : '';
    return (
      event.includes('SOLICITOR_FEE') ||
      event === 'PAYMENT_CONFIRMED' ||
      event === 'SOLICITOR_FEE_PAYMENT_SUCCEEDED'
    );
  }

  private redactSolicitorFeeAuditMetadata(metadata: unknown, role: string | undefined) {
    if (!this.isSolicitorFeeRestrictedRole(role)) {
      return metadata;
    }

    if (!metadata || typeof metadata !== 'object') {
      return metadata;
    }

    const redacted = { ...(metadata as Record<string, unknown>) };
    delete redacted.solicitorFee;
    delete redacted.solicitorFeeAmountPence;
    delete redacted.solicitorFeeCurrency;
    delete redacted.payment;
    delete redacted.paymentStatus;
    return redacted;
  }

  private async resolveSolicitorFeeInput(body: any) {
    const hasExplicitAmount =
      body?.solicitorFeeAmountPence !== undefined ||
      body?.solicitorFeeAmountPounds !== undefined;

    if (hasExplicitAmount) {
      return this.platformSettingsService.normalizeSolicitorFeeInput({
        amountPence: body.solicitorFeeAmountPence,
        amountPounds: body.solicitorFeeAmountPounds,
        currency: body.solicitorFeeCurrency || 'gbp',
      });
    }

    return this.platformSettingsService.getSolicitorFeeDefault();
  }

  private isFinalKycApprovalReady(investor: {
    status?: string | null;
    metadata?: unknown;
  }) {
    const metadata = this.getInvestorMetadata(investor.metadata);
    return (
      investor.status === 'KYC_PENDING' &&
      !!metadata.ddReportUploadedAt &&
      !!metadata.ddReportDocumentId &&
      !!metadata.kycSolicitorApprovedAt
    );
  }

  private async notifyAdminsForFinalKycApprovalIfReady(
    investorId: string,
    actorUserId?: string | null,
  ) {
    const investor = await this.prisma.investorProfile.findUnique({
      where: { id: investorId },
      include: {
        user: {
          select: {
            email: true,
          },
        },
        assignedSolicitor: {
          select: {
            id: true,
            email: true,
            fullName: true,
          },
        },
      },
    });

    if (!investor?.user?.email || !this.isFinalKycApprovalReady(investor)) {
      return;
    }

    const metadata = this.getInvestorMetadata(investor.metadata);
    if (metadata.adminFinalApprovalRequestedAt) {
      return;
    }

    const activeAdmins = await this.prisma.user.findMany({
      where: {
        role: 'ADMIN',
        isActive: true,
      },
      select: {
        id: true,
        email: true,
      },
    });

    if (activeAdmins.length === 0) {
      this.logger.warn(
        `Final KYC approval became ready for investor ${investorId}, but no active admins were found to notify.`,
      );
      return;
    }

    const requestedAt = new Date().toISOString();
    const notificationPayload = {
      event: 'ADMIN_FINAL_APPROVAL_REQUIRED',
      investorId: investor.id,
      investorName: investor.fullName,
      investorEmail: investor.user.email,
      assignedSolicitorEmail: investor.assignedSolicitor?.email || null,
      requestedAt,
      status: investor.status,
    };

    await this.prisma.$transaction(async (tx) => {
      await tx.investorProfile.update({
        where: { id: investor.id },
        data: {
          metadata: {
            ...metadata,
            adminFinalApprovalRequestedAt: requestedAt,
            adminFinalApprovalRequestedBy: actorUserId || null,
          },
        },
      });

      await tx.notification.createMany({
        data: activeAdmins.map((admin) => ({
          userId: admin.id,
          type: 'STATUS_CHANGED',
          channel: 'IN_APP',
          payload: notificationPayload,
        })),
      });

      await tx.auditLog.create({
        data: {
          actorUserId: actorUserId || null,
          action: 'ADMIN_FINAL_APPROVAL_REQUIRED',
          entityType: 'INVESTOR',
          entityId: investor.id,
          metadata: {
            requestedAt,
            notifiedAdminCount: activeAdmins.length,
          },
        },
      });
    });

    for (const admin of activeAdmins) {
      await this.mailService
        .sendKycFinalApprovalAdminNotification(
          admin.email,
          investor.fullName,
          investor.user.email,
          investor.id,
        )
        .catch((err) =>
          this.logger.error(
            `Failed to send final KYC approval email to admin ${admin.email}: ${err.message}`,
          ),
        );
    }

    this.realtimeGateway.emitToRole('ADMIN', 'notification', notificationPayload);
  }

  private async buildSettings(investor: any) {
    const meta = investor.metadata || {};
    const avatarUrl = await this.avatarService.getSignedAvatarUrl(
      investor.user?.avatarStorageKey,
    );
    const profile = {
      fullName: investor.fullName,
      email: investor.user.email,
      avatarUrl,
      phone: investor.phone || '',
      taxResidence: meta.taxResidence || 'United Kingdom',
      timezone: meta.timezone || 'Europe/London',
      addressLine1: meta.addressLine1 || '',
      addressLine2: meta.addressLine2 || '',
      city: meta.city || '',
      country: meta.country || 'United Kingdom',
      postcode: meta.postcode || '',
      notes: meta.notes || '',
      investmentVehicle: meta.investmentVehicle || 'INDIVIDUAL',
      totalInvestment: meta.totalInvestment || '',
      currency: meta.currency || 'GBP',
      investorName: meta.investorName || '',
      investorAddress: meta.investorAddress || '',
      taxResidency: meta.taxResidency || meta.taxResidence || 'United Kingdom',
      companyName: meta.companyName || '',
      companyTaxResidency: meta.companyTaxResidency || '',
      uboName: meta.uboName || '',
      uboTaxResidency: meta.uboTaxResidency || '',
      directorName: meta.directorName || '',
    };

    const notifications = {
      documentUpdates: meta.notifications?.documentUpdates ?? true,
      onboarding: meta.notifications?.onboarding ?? true,
      marketing: meta.notifications?.marketing ?? false,
      messaging: meta.notifications?.messaging ?? true,
    };

    const security = {
      twoFactorEnabled: true,
      mfaMethod: 'EMAIL_OTP',
      lastPasswordChange: meta.security?.lastPasswordChange || null,
      devices: meta.security?.devices || [],
    };

    return { profile, notifications, security };
  }

  @Get('me/settings')
  @Roles('INVESTOR')
  async getMySettings(@Request() req: any) {
    const investor = await this.getInvestorByUser(req.user.sub);
    return this.buildSettings(investor);
  }

  @Patch('me/settings/profile')
  @Roles('INVESTOR')
  async updateMyProfile(@Request() req: any, @Body() body: any) {
    const investor = await this.getInvestorByUser(req.user.sub);
    const meta = (investor.metadata as any) || {};

    const updatedMeta = {
      ...meta,
      addressLine1: body.addressLine1 ?? meta.addressLine1,
      addressLine2: body.addressLine2 ?? meta.addressLine2,
      city: body.city ?? meta.city,
      country: body.country ?? meta.country,
      postcode: body.postcode ?? meta.postcode,
      notifications: meta.notifications || undefined,
      security: meta.security || undefined,
    };

    const updated = await this.prisma.investorProfile.update({
      where: { id: investor.id },
      data: {
        fullName: body.fullName ?? investor.fullName,
        phone: body.phone ?? investor.phone,
        address: [body.addressLine1, body.city, body.country]
          .filter(Boolean)
          .join(', '),
        metadata: updatedMeta,
      },
      include: { user: true },
    });

    const settings = await this.buildSettings(updated);
    return settings.profile;
  }

  @Patch('me/settings/notifications')
  @Roles('INVESTOR')
  async updateMyNotifications(@Request() req: any, @Body() body: any) {
    const investor = await this.getInvestorByUser(req.user.sub);
    const meta = (investor.metadata as any) || {};
    const notifications = {
      documentUpdates:
        body.documentUpdates ?? meta.notifications?.documentUpdates ?? true,
      onboarding: body.onboarding ?? meta.notifications?.onboarding ?? true,
      marketing: body.marketing ?? meta.notifications?.marketing ?? false,
      messaging: body.messaging ?? meta.notifications?.messaging ?? true,
    };

    const updated = await this.prisma.investorProfile.update({
      where: { id: investor.id },
      data: {
        metadata: { ...meta, notifications },
      },
      include: { user: true },
    });

    return notifications;
  }

  @Patch('me/settings/security')
  @Roles('INVESTOR')
  async updateMySecurity(@Request() req: any) {
    const investor = await this.getInvestorByUser(req.user.sub);
    const meta = (investor.metadata as any) || {};

    await this.prisma.user.update({
      where: { id: investor.userId },
      data: {
        mfaEnabled: true,
        mfaMethod: 'EMAIL_OTP',
      },
    });

    const security = {
      twoFactorEnabled: true,
      mfaMethod: 'EMAIL_OTP',
      lastPasswordChange:
        meta.security?.lastPasswordChange || new Date().toISOString(),
      devices: meta.security?.devices || [],
    };

    const updated = await this.prisma.investorProfile.update({
      where: { id: investor.id },
      data: {
        metadata: { ...meta, security },
      },
      include: { user: true },
    });

    const settings = await this.buildSettings(updated);
    return settings.security;
  }

  @Post('me/engagement/envelope')
  @Roles('INVESTOR')
  async createEngagementEnvelope(@Request() req: any) {
    const investor = await this.getInvestorByUser(req.user.sub);
    const returnPath = '/app/onboarding?engagementSync=1';

    if (investor.status !== 'ONBOARDING_INITIATED') {
      throw new BadRequestException('Engagement letter already progressed.');
    }

    const existing = await this.prisma.signatureEnvelope.findFirst({
      where: {
        investorId: investor.id,
        docType: 'ENGAGEMENT',
        status: { in: ['SENT', 'DELIVERED'] },
      },
    });

    const signingName = this.getSigningName(investor);

    if (existing) {
      const signingUrl = await this.signatureService.createRecipientViewUrl(
        existing.providerRequestId,
        investor.userId,
        investor.user.email,
        signingName,
        returnPath,
      );

      return {
        signatureRequestId: existing.providerRequestId,
        envelopeId: existing.providerRequestId,
        signingUrl,
      };
    }

    const { envelopeId, signingUrl } =
      await this.signatureService.createEngagementEnvelope(
        investor.id,
        investor.userId,
        investor.user.email,
        signingName,
        investor.assignedSolicitor
          ? {
              userId: investor.assignedSolicitor.id,
              email: investor.assignedSolicitor.email,
              fullName:
                investor.assignedSolicitor.fullName ||
                investor.assignedSolicitor.email,
            }
          : undefined,
        returnPath,
      );
    return { signatureRequestId: envelopeId, envelopeId, signingUrl };
  }

  @Post('me/engagement/sync')
  @Roles('INVESTOR')
  async syncEngagementEnvelope(@Request() req: any) {
    const investor = await this.getInvestorByUser(req.user.sub);
    const envelope =
      await this.signatureService.syncEnvelopeStatusForInvestor(
        investor.id,
        'ENGAGEMENT',
      );
    const refreshed = await this.prisma.investorProfile.findUnique({
      where: { id: investor.id },
      select: { status: true },
    });
    return {
      ...envelope,
      investorStatus: refreshed?.status || investor.status,
    };
  }

  @Post('me/subscription/sync')
  @Roles('INVESTOR')
  async syncSubscriptionEnvelope(@Request() req: any) {
    const investor = await this.getInvestorByUser(req.user.sub);
    const envelope =
      await this.signatureService.syncEnvelopeStatusForInvestor(
        investor.id,
        'SUBSCRIPTION',
      );
    const refreshed = await this.prisma.investorProfile.findUnique({
      where: { id: investor.id },
      select: { status: true },
    });
    return {
      ...envelope,
      investorStatus: refreshed?.status || investor.status,
    };
  }

  @Get('me/solicitor-fee/payment')
  @Roles('INVESTOR')
  async getMySolicitorFeePayment(@Request() req: any) {
    const investor = await this.getInvestorByUser(req.user.sub);
    const payment = await this.paymentsService.getLatestSolicitorFeePayment(
      investor.id,
    );

    return {
      amountPence: investor.solicitorFeeAmountPence,
      currency: investor.solicitorFeeCurrency,
      payment,
    };
  }

  @Get('me/solicitor-fee/invoice')
  @Roles('INVESTOR')
  async getMySolicitorFeeInvoice(@Request() req: any) {
    return this.paymentsService.getSolicitorFeeInvoiceForUser(req.user.sub);
  }

  @Get('me/solicitor-fee/invoice/pdf')
  @Roles('INVESTOR')
  async getMySolicitorFeeInvoicePdf(
    @Request() req: any,
    @Res({ passthrough: true }) res: Response,
  ) {
    const invoice = await this.paymentsService.getSolicitorFeeInvoicePdfForUser(
      req.user.sub,
    );

    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename="${invoice.fileName}"`,
      'Content-Length': invoice.buffer.length.toString(),
      'Cache-Control': 'private, no-store',
    });

    return new StreamableFile(invoice.buffer);
  }

  @Post('me/solicitor-fee/checkout-session')
  @Roles('INVESTOR')
  async createMySolicitorFeeCheckoutSession(@Request() req: any) {
    return this.paymentsService.createSolicitorFeeCheckoutSession(req.user.sub);
  }

  @Post('me/subscription/envelope')
  @Roles('INVESTOR')
  async getSubscriptionEnvelope(@Request() req: any) {
    const investor = await this.getInvestorByUser(req.user.sub);
    const returnPath = '/app/onboarding?subscriptionSync=1';
    const envelope = await this.prisma.signatureEnvelope.findFirst({
      where: {
        investorId: investor.id,
        docType: 'SUBSCRIPTION',
        status: { not: 'VOIDED' },
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!envelope) {
      const email = this.configService.get<string>('ZOHO_SIGN_ADMIN_SIGNER_EMAIL') || 'admin@urusic.com';
      const name = this.configService.get<string>('ZOHO_SIGN_ADMIN_SIGNER_NAME') || 'Administrator';

      // If no envelope exists, we could potentially auto-issue it if we want to allow investors to self-serve, 
      // but the requirement was "Administrator preparazione". However, for ease of use, if KYC is approved,
      // we can auto-issue it here too if it doesn't exist.
      if (investor.status === 'KYC_APPROVED') {
          const newEnvelope = await this.signatureService.createSubscriptionEnvelopeByTemplate(
              investor.id,
              investor.user as any,
              investor.metadata || {},
              { email, name }
          );
          const signingUrl = await this.signatureService.createRecipientViewUrl(
            newEnvelope.signatureRequestId || newEnvelope.envelopeId,
            req.user.sub,
            req.user.email,
            this.signatureService.resolveInvestorName(investor.user as any, investor.metadata || {}),
            returnPath,
          );
          return {
            signatureRequestId: newEnvelope.signatureRequestId || newEnvelope.envelopeId,
            envelopeId: newEnvelope.envelopeId || newEnvelope.signatureRequestId,
            signingUrl,
          };
      }

      throw new BadRequestException('A subscription envelope has not been issued for you yet. Please wait for an administrator to prepare your documents.');
    }

    const signingUrl = await this.signatureService.createRecipientViewUrl(
      envelope.providerRequestId,
      req.user.sub,
      req.user.email,
      this.signatureService.resolveInvestorName(investor.user as any, investor.metadata || {}),
      returnPath,
    );

    return {
      signatureRequestId: envelope.providerRequestId,
      envelopeId: envelope.providerRequestId,
      signingUrl,
    };
  }

  @Post(':id/subscription/issue')
  @Roles('ADMIN', 'SUPER_ADMIN')
  async issueSubscription(@Param('id') id: string, @Request() req: any) {
    const investor = await this.prisma.investorProfile.findUnique({
      where: { id },
      include: {
        user: { select: { id: true, email: true, fullName: true } },
      },
    });

    if (!investor) throw new NotFoundException('Investor not found');
    
    // Allow re-issuing if the previous one is voided or if they are in KYC_APPROVED
    if (investor.status !== 'KYC_APPROVED' && investor.status !== 'SUBSCRIPTION_COMPLETED_AWAITING_CONFIRMATION') {
      throw new BadRequestException('Investor must be in KYC_APPROVED status to issue subscription.');
    }

    const activeEnvelope = await this.prisma.signatureEnvelope.findFirst({
      where: {
        investorId: investor.id,
        docType: 'SUBSCRIPTION',
        status: { notIn: ['COMPLETED', 'VOIDED', 'DECLINED'] },
      },
      orderBy: { createdAt: 'desc' },
    });

    if (activeEnvelope) {
      return {
        signatureRequestId: activeEnvelope.providerRequestId,
        envelopeId: activeEnvelope.providerRequestId,
        reused: true,
      };
    }

    const admin = {
      email: req.user.email,
      name: req.user.fullName || 'Administrator',
      userId: req.user.sub,
    };

    const envelope = await this.signatureService.createSubscriptionEnvelopeByTemplate(
      investor.id,
      investor.user as any,
      investor.metadata || {},
      admin,
    );

    return {
      signatureRequestId: envelope.signatureRequestId || envelope.envelopeId,
      envelopeId: envelope.envelopeId || envelope.signatureRequestId,
      signingUrl: envelope.signingUrl,
    };
  }

  @Post(':id/subscription/countersign')
  @Roles('ADMIN', 'SUPER_ADMIN', 'SOLICITOR')
  async countersignSubscription(@Param('id') id: string, @Request() req: any) {
    const investor = await this.prisma.investorProfile.findUnique({
      where: { id },
      include: {
        user: true,
        assignedSolicitor: true,
      },
    });

    if (!investor) {
      throw new NotFoundException('Investor not found');
    }

    if (
      req.user.role === 'SOLICITOR' &&
      investor.assignedSolicitorId !== req.user.sub
    ) {
      throw new ForbiddenException(
        'You are not the assigned solicitor for this investor.',
      );
    }

    const envelope = await this.prisma.signatureEnvelope.findFirst({
      where: {
        investorId: investor.id,
        docType: 'SUBSCRIPTION',
        status: { notIn: ['COMPLETED', 'VOIDED', 'DECLINED'] },
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!envelope) {
      throw new BadRequestException('No active subscription envelope found.');
    }

    const recipients: any = await this.signatureService.getEnvelopeRecipients(
      envelope.providerRequestId,
    );
    const signers = Array.isArray(recipients) ? recipients : recipients?.signers || [];
    const investorSigner = signers.find((s: any) => Number(s.routingOrder) === 1);

    if (!['completed', 'signed', 'approved'].includes(String(investorSigner?.status || '').toLowerCase())) {
      throw new BadRequestException(
        'Investor has not signed the subscription letter yet.',
      );
    }

    const signingUrl = await this.signatureService.createRecipientViewUrl(
      envelope.providerRequestId,
      req.user.sub,
      req.user.email,
      req.user.fullName || 'Administrator',
      `/app/investors/${investor.id}`,
    );

    return {
      signatureRequestId: envelope.providerRequestId,
      envelopeId: envelope.providerRequestId,
      signingUrl,
    };
  }

  @Post('me/kyc/submit')
  @Roles('INVESTOR')
  async submitKyc(@Request() req: any) {
    const investor = await this.getInvestorByUser(req.user.sub);

    // Validate that they are in a state where they can submit
    if (
      ![
        'AWAITING_PAYMENT_CONFIRMATION',
        'ENGAGEMENT_SIGNED',
        'ONBOARDING_INITIATED',
        'KYC_PENDING',
      ].includes(investor.status)
    ) {
      if (
        [
          'KYC_APPROVED',
          'SUBSCRIPTION_COMPLETED_AWAITING_CONFIRMATION',
        ].includes(investor.status)
      ) {
        throw new BadRequestException(
          'KYC is already approved or past this stage.',
        );
      }
    }

    // Check if documents exist in KYC folder
    const kycDocs = await this.prisma.document.count({
      where: {
        investorId: investor.id,
        folderKey: 'KYC_DOCUMENTS',
      },
    });

    if (kycDocs === 0) {
      throw new BadRequestException(
        'Please upload at least one KYC document before submitting.',
      );
    }

    // Update metadata to track submission and exact time
    // This allows the UI to sense if new documents have been added since this submission
    await this.prisma.investorProfile.update({
      where: { id: investor.id },
      data: {
        metadata: {
          ...((investor.metadata as any) || {}),
          kycSubmitted: true,
          lastKycSubmittedAt: new Date().toISOString(),
        },
      },
    });

    const updated = await this.onboardingService.updateStatus(
      investor.id,
      'KYC_PENDING',
      req.user.sub,
    );

    // Notify all active admins that KYC is submitted and they need to upload subscription pack
    const activeAdmins = await this.prisma.user.findMany({
      where: {
        role: 'ADMIN',
        isActive: true,
      },
      select: {
        email: true,
      },
    });

    if (activeAdmins.length > 0) {
      for (const admin of activeAdmins) {
        await this.mailService
          .sendKycSubmissionCompletedAdminNotification(
            admin.email,
            investor.fullName,
            investor.user.email,
            investor.id,
          )
          .catch((err) => {
            this.logger.error(
              `Failed to send KYC completion email to admin ${admin.email}: ${err.message}`,
            );
          });
      }
    }

    await this.prisma.auditLog.create({
      data: {
        actorUserId: req.user.sub,
        action: 'KYC_SUBMITTED',
        entityType: 'INVESTOR',
        entityId: investor.id,
        metadata: { docCount: kycDocs },
      },
    });

    return updated;
  }

  @Post('me/payment/notify')
  @Roles('INVESTOR')
  async notifySolicitorPaymentSent(
    @Request() req: any,
    @Body() body: { note?: string; message?: string },
  ) {
    const investor = await this.getInvestorByUser(req.user.sub);

    if (
      ![
        'ENGAGEMENT_SIGNED',
        'AWAITING_PAYMENT_CONFIRMATION',
        'SUBSCRIPTION_CONFIRMED_BY_SOLICITOR',
      ].includes(investor.status)
    ) {
      throw new BadRequestException(
        `Payment notification is available only during payment confirmation. Current status: ${investor.status}`,
      );
    }

    const note = this.normalizePaymentNotificationMessage(body);
    const message = note || null;
    const nowIso = new Date().toISOString();
    const metadata = (investor.metadata as any) || {};
    let currentStatus = investor.status;
    const assignedSolicitorId = investor.assignedSolicitorId || null;

    const adminRecipients = assignedSolicitorId
      ? []
      : await this.prisma.user.findMany({
          where: {
            role: 'ADMIN',
            isActive: true,
          },
          select: {
            id: true,
            email: true,
          },
        });

    if (currentStatus === 'ENGAGEMENT_SIGNED') {
      await this.onboardingService.updateStatus(
        investor.id,
        'AWAITING_PAYMENT_CONFIRMATION',
        req.user.sub,
      );
      currentStatus = 'AWAITING_PAYMENT_CONFIRMATION';
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.investorProfile.update({
        where: { id: investor.id },
        data: {
          metadata: {
            ...metadata,
            paymentNotification: {
              lastNotifiedAt: nowIso,
              note: message,
              message,
            },
          },
        },
      });

      if (assignedSolicitorId) {
        await tx.notification.create({
          data: {
            userId: assignedSolicitorId,
            type: 'STATUS_CHANGED',
            channel: 'IN_APP',
            payload: {
              event: 'PAYMENT_NOTIFICATION_SENT',
              investorId: investor.id,
              investorName: investor.fullName,
              investorEmail: investor.user.email,
              note: message,
              message,
              status: currentStatus,
            },
          },
        });
      } else if (adminRecipients.length > 0) {
        await tx.notification.createMany({
          data: adminRecipients.map((admin) => ({
            userId: admin.id,
            type: 'STATUS_CHANGED',
            channel: 'IN_APP',
            payload: {
              event: 'INVESTOR_MESSAGE_NO_SOLICITOR',
              investorId: investor.id,
              investorName: investor.fullName,
              investorEmail: investor.user.email,
              note: message,
              message,
              status: currentStatus,
            },
          })),
        });
      }

      await tx.auditLog.create({
        data: {
          actorUserId: req.user.sub,
          action: assignedSolicitorId
            ? 'PAYMENT_NOTIFICATION_SENT'
            : 'PAYMENT_NOTIFICATION_ESCALATED_NO_SOLICITOR',
          entityType: 'INVESTOR',
          entityId: investor.id,
          metadata: {
            assignedSolicitorId,
            adminNotifiedCount: adminRecipients.length,
            note: message,
            message,
          },
        },
      });
    });

    if (assignedSolicitorId) {
      this.realtimeGateway.emitToUser(
        assignedSolicitorId,
        'payment:notification',
        {
          investorId: investor.id,
          investorName: investor.fullName,
          investorEmail: investor.user.email,
          note: message,
          message,
          createdAt: nowIso,
          status: currentStatus,
        },
      );
    } else {
      this.realtimeGateway.emitToRole('ADMIN', 'payment:notification', {
        investorId: investor.id,
        investorName: investor.fullName,
        investorEmail: investor.user.email,
        note: message,
        message,
        createdAt: nowIso,
        status: currentStatus,
        noSolicitorAssigned: true,
      });
    }

    return {
      message: assignedSolicitorId
        ? 'Solicitor has been notified.'
        : 'No solicitor assigned. Admin has been notified.',
      recipientType: assignedSolicitorId ? 'SOLICITOR' : 'ADMIN',
      solicitorId: assignedSolicitorId,
      adminNotifiedCount: assignedSolicitorId ? 0 : adminRecipients.length,
      notifiedAt: nowIso,
    };
  }

  @Post('me/reports/request')
  @Roles('INVESTOR')
  async requestFundManagerReportUpload(
    @Request() req: any,
    @Body() body: { reportType?: string; note?: string; message?: string },
  ) {
    const investor = await this.getInvestorByUser(req.user.sub);

    if (!['COMPLETED', 'ACTIVE'].includes(investor.status)) {
      throw new BadRequestException(
        `Report requests are available only after onboarding is complete. Current status: ${investor.status}`,
      );
    }

    const reportType = this.normalizeReportRequestType(body?.reportType);
    const note = this.normalizeReportRequestMessage(body);
    const nowIso = new Date().toISOString();
    const fundManagers = await this.prisma.user.findMany({
      where: {
        role: 'FUND_MANAGER',
        isActive: true,
      },
      select: {
        id: true,
        email: true,
      },
    });

    if (fundManagers.length === 0) {
      throw new BadRequestException(
        'No active fund manager is available to receive this request.',
      );
    }

    const payload = {
      event: 'REPORT_UPLOAD_REQUESTED',
      investorId: investor.id,
      investorName: investor.fullName,
      investorEmail: investor.user.email,
      reportType,
      note: note || null,
      message: note || null,
      createdAt: nowIso,
    };

    await this.prisma.$transaction(async (tx) => {
      await tx.notification.createMany({
        data: fundManagers.map((manager) => ({
          userId: manager.id,
          type: 'NEW_REPORT',
          channel: 'IN_APP',
          payload,
        })),
      });

      await tx.auditLog.create({
        data: {
          actorUserId: req.user.sub,
          action: 'REPORT_UPLOAD_REQUESTED',
          entityType: 'INVESTOR',
          entityId: investor.id,
          metadata: {
            reportType,
            note: note || null,
            fundManagerNotifiedCount: fundManagers.length,
          },
        },
      });
    });

    this.realtimeGateway.emitToRole('FUND_MANAGER', 'report:request', payload);

    return {
      message: 'Fund manager alert sent.',
      reportType,
      fundManagerNotifiedCount: fundManagers.length,
      notifiedAt: nowIso,
    };
  }

  @Post('me/solicitor-reminder')
  @Roles('INVESTOR')
  async sendReminderToSolicitor(@Request() req: any) {
    const investor = await this.getInvestorByUser(req.user.sub);

    if (!investor.assignedSolicitorId) {
      throw new BadRequestException(
        'No solicitor is assigned to this investor yet.',
      );
    }

    const allowedStatuses = [
      'ONBOARDING_INITIATED',
      'KYC_PENDING',
      'SUBSCRIPTION_CONFIRMED_BY_SOLICITOR',
      'SOLICITOR_FUNDS_RECEIVED',
    ];

    if (!allowedStatuses.includes(investor.status)) {
      throw new BadRequestException(
        `A solicitor reminder is not available at the current stage: ${investor.status}`,
      );
    }

    const metadata = (investor.metadata as Record<string, any> | null) || {};
    const reminderState = this.getSolicitorReminderState(metadata);
    const reminderLimit = 5;

    if (reminderState.count >= reminderLimit) {
      throw new BadRequestException(
        'Reminder limit reached. You can send at most 5 reminders to the solicitor.',
      );
    }

    const nextCount = reminderState.count + 1;
    const nowIso = new Date().toISOString();
    const payload = {
      event: 'SOLICITOR_REMINDER_REQUESTED',
      investorId: investor.id,
      investorName: investor.fullName,
      investorEmail: investor.user.email,
      status: investor.status,
      reminderCount: nextCount,
      reminderLimit,
      createdAt: nowIso,
      message: `${investor.fullName} sent a reminder for solicitor action.`,
    };

    await this.prisma.$transaction(async (tx) => {
      await tx.investorProfile.update({
        where: { id: investor.id },
        data: {
          metadata: {
            ...metadata,
            solicitorReminder: {
              count: nextCount,
              lastSentAt: nowIso,
            },
          },
        },
      });

      await tx.notification.create({
        data: {
          userId: investor.assignedSolicitorId!,
          type: 'STATUS_CHANGED',
          channel: 'IN_APP',
          payload,
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: req.user.sub,
          action: 'SOLICITOR_REMINDER_SENT',
          entityType: 'INVESTOR',
          entityId: investor.id,
          metadata: {
            solicitorId: investor.assignedSolicitorId,
            reminderCount: nextCount,
            reminderLimit,
            status: investor.status,
          },
        },
      });
    });

    this.realtimeGateway.emitToUser(
      investor.assignedSolicitorId,
      'solicitor:reminder',
      payload,
    );

    return {
      message: 'Solicitor reminder sent.',
      reminderCount: nextCount,
      reminderLimit,
      remainingReminders: Math.max(0, reminderLimit - nextCount),
      remindedAt: nowIso,
    };
  }

  @Post(':id/subscription/send-for-signature')
  @Roles('ADMIN', 'SUPER_ADMIN')
  @UseInterceptors(FilesInterceptor('files'))
  async sendSubscriptionForSignature(
    @Param('id') id: string,
    @UploadedFiles() files: Express.Multer.File[],
    @Request() req: any,
  ) {
    if (!files?.length) {
      throw new BadRequestException(
        'At least one subscription PDF must be uploaded',
      );
    }

    const unsupportedFiles = files.filter((file) => {
      const name = (file.originalname || '').toLowerCase();
      return file.mimetype !== 'application/pdf' && !name.endsWith('.pdf');
    });
    if (unsupportedFiles.length > 0) {
      throw new BadRequestException(
        `Only PDF files are allowed. Invalid: ${unsupportedFiles[0].originalname}`,
      );
    }

    const investor = await this.prisma.investorProfile.findUnique({
      where: { id },
      include: { user: true },
    });
    if (!investor) {
      throw new NotFoundException('Investor not found');
    }

    if (investor.status !== 'KYC_APPROVED') {
      throw new ForbiddenException(
        `Subscription signing can only start after KYC approval. Current status: ${investor.status}`,
      );
    }

    const uploadedDocuments: any[] = [];
    for (const file of files) {
      const uploaded = await this.documentService.uploadDocument(
        investor.id,
        'SUBSCRIPTION_DOCUMENTS',
        file,
        req.user.sub,
        'SUBSCRIPTION',
      );
      uploadedDocuments.push(uploaded);
    }

    const signingName = this.getSigningName(investor);

    const { envelopeId } =
      await this.signatureService.createSubscriptionEnvelopeFromDocuments(
        investor.id,
        req.user.sub,
        investor.userId,
        investor.user.email,
        signingName,
        uploadedDocuments.map((doc) => ({
          id: doc.id,
          fileName: doc.fileName,
          mimeType: doc.mimeType,
          storageKey: doc.storageKey,
        })),
      );

    await this.prisma.notification.create({
      data: {
        userId: investor.userId,
        type: 'SIGNATURE_READY',
        channel: 'IN_APP',
        payload: {
          docType: 'SUBSCRIPTION',
          envelopeId,
        },
      },
    });

    // Create audit log for subscription envelope
    await this.prisma.auditLog.create({
      data: {
        actorUserId: req.user.sub,
        action: 'SIGNATURE_REQUEST_SENT',
        entityType: 'INVESTOR',
        entityId: investor.id,
        metadata: {
          envelopeId,
          docType: 'SUBSCRIPTION',
          sourceDocumentIds: uploadedDocuments.map((doc) => doc.id),
        },
      },
    });

    await this.mailService.sendSubscriptionSigningRequest(
      investor.user.email,
      signingName,
    );

    return {
      envelopeId,
      uploadedDocuments: uploadedDocuments.map((doc) => ({
        id: doc.id,
        fileName: doc.fileName,
        mimeType: doc.mimeType,
        sizeBytes: doc.sizeBytes.toString(),
      })),
    };
  }

  @Post(':id/subscription/confirm')
  @Roles('ADMIN', 'SUPER_ADMIN', 'SOLICITOR')
  async confirmSubscription(@Param('id') id: string, @Request() req: any) {
    const investor = await this.prisma.investorProfile.findUnique({
      where: { id },
      include: { user: true },
    });

    if (!investor) {
      throw new NotFoundException('Investor not found');
    }

    if (
      req.user.role === 'SOLICITOR' &&
      investor.assignedSolicitorId !== req.user.sub
    ) {
      throw new ForbiddenException(
        'You can only confirm subscriptions for your assigned investors.',
      );
    }

    if (investor.status !== 'SUBSCRIPTION_COMPLETED_AWAITING_CONFIRMATION') {
      throw new BadRequestException(
        `Subscription can only be confirmed when status is SUBSCRIPTION_COMPLETED_AWAITING_CONFIRMATION. Current status: ${investor.status}`,
      );
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.investorProfile.update({
        where: { id },
        data: { status: 'SUBSCRIPTION_CONFIRMED_BY_SOLICITOR' },
      });

      await tx.onboardingStep.upsert({
        where: {
          investorId_stepKey: {
            investorId: id,
            stepKey: 'SUBSCRIPTION_COMPLETED_AWAITING_CONFIRMATION',
          },
        },
        create: {
          investorId: id,
          stepKey: 'SUBSCRIPTION_COMPLETED_AWAITING_CONFIRMATION',
          state: 'DONE',
          completedAt: new Date(),
        },
        update: {
          state: 'DONE',
          completedAt: new Date(),
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: req.user.sub,
          action: 'SUBSCRIPTION_CONFIRMED',
          entityType: 'INVESTOR',
          entityId: id,
          metadata: {
            confirmedByRole: req.user.role,
          },
        },
      });

      await tx.notification.create({
        data: {
          userId: investor.userId,
          type: 'STATUS_CHANGED',
          channel: 'IN_APP',
          payload: {
            oldStatus: 'SUBSCRIPTION_COMPLETED_AWAITING_CONFIRMATION',
            newStatus: 'SUBSCRIPTION_CONFIRMED_BY_SOLICITOR',
          },
        },
      });
    });

    return { status: 'SUBSCRIPTION_CONFIRMED_BY_SOLICITOR' };
  }

  @Post(':id/subscription/reject')
  @Roles('ADMIN', 'SUPER_ADMIN', 'SOLICITOR')
  async rejectSubscription(
    @Param('id') id: string,
    @Body() body: { remarks: string },
    @Request() req: any,
  ) {
    const investor = await this.prisma.investorProfile.findUnique({
      where: { id },
      include: { user: true },
    });

    if (!investor) {
      throw new NotFoundException('Investor not found');
    }

    if (
      req.user.role === 'SOLICITOR' &&
      investor.assignedSolicitorId !== req.user.sub
    ) {
      throw new ForbiddenException(
        'You can only reject subscriptions for your assigned investors.',
      );
    }

    if (investor.status !== 'SUBSCRIPTION_COMPLETED_AWAITING_CONFIRMATION') {
      throw new BadRequestException(
        `Subscription can only be rejected when status is SUBSCRIPTION_COMPLETED_AWAITING_CONFIRMATION. Current status: ${investor.status}`,
      );
    }

    const remarks =
      body.remarks?.trim() ||
      'Please review and resign your subscription documents.';

    await this.prisma.$transaction(async (tx) => {
      // 1. Revert status and store remarks
      await tx.investorProfile.update({
        where: { id },
        data: {
          status: 'KYC_APPROVED',
          metadata: {
            ...((investor.metadata as any) || {}),
            subscriptionRejectRemarks: remarks,
            subscriptionRejectedAt: new Date().toISOString(),
            subscriptionRejectedBy: req.user.sub,
          },
        },
      });

      // 2. Reset onboarding step state
      await tx.onboardingStep.upsert({
        where: {
          investorId_stepKey: {
            investorId: id,
            stepKey: 'SUBSCRIPTION_COMPLETED_AWAITING_CONFIRMATION',
          },
        },
        create: {
          investorId: id,
          stepKey: 'SUBSCRIPTION_COMPLETED_AWAITING_CONFIRMATION',
          state: 'PENDING',
        },
        update: {
          state: 'PENDING',
          completedAt: null,
        },
      });

      // 3. Find previous subscription pack documents to reuse
      let sourceDocumentIds: string[] = [];
      const audits = await tx.auditLog.findMany({
        where: {
          entityId: id,
          action: 'SIGNATURE_REQUEST_SENT',
        },
        orderBy: { createdAt: 'desc' },
        take: 5,
      });

      const subscriptionAudit = audits.find(
        (a) => (a.metadata as any)?.docType === 'SUBSCRIPTION',
      );
      if (subscriptionAudit) {
        sourceDocumentIds =
          (subscriptionAudit.metadata as any)?.sourceDocumentIds || [];
      }

      // Fallback: If no audit log, find latest SUBSCRIPTION documents uploaded for this investor
      if (sourceDocumentIds.length === 0) {
        this.logger.log(
          `No explicit audit log with sourceDocumentIds found for investor ${id}, searching all documents`,
        );
        const allPotentialDocs = await tx.document.findMany({
          where: {
            investorId: id,
            OR: [
              { docType: 'SUBSCRIPTION' },
              { folderKey: 'SUBSCRIPTION_DOCUMENTS' },
            ],
            NOT: {
              fileName: { contains: 'Signed' },
            },
          },
          orderBy: { createdAt: 'desc' },
          take: 50,
        });

        if (allPotentialDocs.length > 0) {
          // Cluster by closest createdAt to the most recent one
          const latestTime = allPotentialDocs[0].createdAt.getTime();
          sourceDocumentIds = allPotentialDocs
            .filter(
              (d) => Math.abs(d.createdAt.getTime() - latestTime) < 300000,
            ) // Within 5 minutes
            .map((d) => d.id);
        }
      }

      const sourceDocuments = await tx.document.findMany({
        where: { id: { in: sourceDocumentIds } },
        select: { id: true, fileName: true, mimeType: true, storageKey: true },
      });

      if (sourceDocuments.length > 0) {
        // 4. Trigger new Zoho Sign envelope automatically
        const signingName = this.getSigningName(investor);

        const { envelopeId } =
          await this.signatureService.createSubscriptionEnvelopeFromDocuments(
            investor.id,
            req.user.sub,
            investor.userId,
            investor.user.email,
            signingName,
            sourceDocuments.map((doc) => ({
              id: doc.id,
              fileName: doc.fileName,
              mimeType: doc.mimeType,
              storageKey: doc.storageKey,
            })),
          );

        this.logger.log(
          `Automatically re-created subscription envelope ${envelopeId} for investor ${id} after rejection`,
        );
      } else {
        this.logger.warn(
          `Could not find previous source documents for investor ${id} to auto-recreate subscription envelope.`,
        );
      }

      // 5. Create notification and audit log
      await tx.notification.create({
        data: {
          userId: investor.userId,
          type: 'STATUS_CHANGED',
          channel: 'IN_APP',
          payload: {
            event: 'SUBSCRIPTION_REJECTED',
            investorId: id,
            remarks,
            text: `A solicitor has requested a resignature of your subscription documents: ${remarks}`,
          },
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: req.user.sub,
          action: 'SUBSCRIPTION_REJECTED',
          entityType: 'INVESTOR',
          entityId: id,
          metadata: { remarks, role: req.user.role },
        },
      });
    });

    try {
      await this.mailService.sendSubscriptionResignatureRequest(
        investor.user.email,
        this.getSigningName(investor),
        remarks,
      );
    } catch (error: any) {
      this.logger.warn(
        `Failed to send subscription resignature email to ${investor.user.email}: ${error.message}`,
      );
    }

    // Notify via realtime
    this.realtimeGateway.emitToUser(investor.userId, 'subscription:rejected', {
      investorId: id,
      remarks,
      rejectedAt: new Date().toISOString(),
    });

    return {
      message: 'Subscription rejected and investor notified.',
    };
  }

  @Post(':id/funds/confirm')
  @Roles('ADMIN', 'SUPER_ADMIN')
  async confirmFunds(@Param('id') id: string, @Request() req: any) {
    const investor = await this.prisma.investorProfile.findUnique({
      where: { id },
    });

    if (!investor) {
      throw new BadRequestException('Investor not found');
    }

    if (investor.status !== 'SOLICITOR_FUNDS_TRANSFERRED') {
      throw new BadRequestException(
        `Funds can only be confirmed when status is SOLICITOR_FUNDS_TRANSFERRED. Current status: ${investor.status}`,
      );
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.investorProfile.update({
        where: { id },
        data: { status: 'ADMIN_FUNDS_CONFIRMED' },
      });

      await tx.onboardingStep.upsert({
        where: {
          investorId_stepKey: {
            investorId: id,
            stepKey: 'ADMIN_FUNDS_CONFIRMED',
          },
        },
        create: {
          investorId: id,
          stepKey: 'ADMIN_FUNDS_CONFIRMED',
          state: 'DONE',
          completedAt: new Date(),
        },
        update: {
          state: 'DONE',
          completedAt: new Date(),
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: req.user.sub,
          action: 'FUNDS_CONFIRMED',
          entityType: 'INVESTOR',
          entityId: id,
          metadata: {
            confirmedByRole: req.user.role,
          },
        },
      });

      await tx.notification.create({
        data: {
          userId: investor.userId,
          type: 'STATUS_CHANGED',
          channel: 'IN_APP',
          payload: {
            oldStatus: 'SOLICITOR_FUNDS_TRANSFERRED',
            newStatus: 'ADMIN_FUNDS_CONFIRMED',
          },
        },
      });
    });

    return { status: 'ADMIN_FUNDS_CONFIRMED' };
  }

  @Post(':id/funds/solicitor-confirm-receipt')
  @Roles('SOLICITOR')
  async confirmSolicitorFundsReceipt(
    @Param('id') id: string,
    @Request() req: any,
  ) {
    const investor = await this.prisma.investorProfile.findUnique({
      where: { id },
    });

    if (!investor) {
      throw new BadRequestException('Investor not found');
    }

    if (investor.assignedSolicitorId !== req.user.sub) {
      throw new ForbiddenException(
        'You can only confirm funds receipt for your assigned investors.',
      );
    }

    if (investor.status !== 'SUBSCRIPTION_CONFIRMED_BY_SOLICITOR') {
      throw new BadRequestException(
        `Funds receipt can only be confirmed when status is SUBSCRIPTION_CONFIRMED_BY_SOLICITOR. Current status: ${investor.status}`,
      );
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.investorProfile.update({
        where: { id },
        data: { status: 'SOLICITOR_FUNDS_RECEIVED' },
      });

      await tx.onboardingStep.upsert({
        where: {
          investorId_stepKey: {
            investorId: id,
            stepKey: 'SOLICITOR_FUNDS_RECEIVED',
          },
        },
        create: {
          investorId: id,
          stepKey: 'SOLICITOR_FUNDS_RECEIVED',
          state: 'DONE',
          completedAt: new Date(),
        },
        update: {
          state: 'DONE',
          completedAt: new Date(),
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: req.user.sub,
          action: 'SOLICITOR_FUNDS_RECEIVED_CONFIRMED',
          entityType: 'INVESTOR',
          entityId: id,
          metadata: {
            confirmedByRole: req.user.role,
          },
        },
      });

      await tx.notification.create({
        data: {
          userId: investor.userId,
          type: 'STATUS_CHANGED',
          channel: 'IN_APP',
          payload: {
            oldStatus: 'SUBSCRIPTION_CONFIRMED_BY_SOLICITOR',
            newStatus: 'SOLICITOR_FUNDS_RECEIVED',
          },
        },
      });
    });

    return { status: 'SOLICITOR_FUNDS_RECEIVED' };
  }

  @Post(':id/funds/solicitor-transfer-admin')
  @Roles('SOLICITOR')
  async transferFundsToAdmin(@Param('id') id: string, @Request() req: any) {
    const investor = await this.prisma.investorProfile.findUnique({
      where: { id },
      include: {
        user: {
          select: { email: true, fullName: true },
        },
      },
    });

    if (!investor) {
      throw new BadRequestException('Investor not found');
    }

    if (
      req.user.role === 'SOLICITOR' &&
      investor.assignedSolicitorId !== req.user.sub
    ) {
      throw new ForbiddenException(
        'You can only transfer funds for your assigned investors.',
      );
    }

    if (investor.status !== 'SOLICITOR_FUNDS_RECEIVED') {
      throw new BadRequestException(
        `Funds can only be transferred to admin when status is SOLICITOR_FUNDS_RECEIVED. Current status: ${investor.status}`,
      );
    }

    const admins = await this.prisma.user.findMany({
      where: {
        role: 'ADMIN',
        isActive: true,
      },
      select: { id: true, email: true },
    });

    const investorName = investor.fullName || 'Investor';

    await this.prisma.$transaction(async (tx) => {
      await tx.investorProfile.update({
        where: { id },
        data: { status: 'SOLICITOR_FUNDS_TRANSFERRED' },
      });

      await tx.onboardingStep.upsert({
        where: {
          investorId_stepKey: {
            investorId: id,
            stepKey: 'SOLICITOR_FUNDS_TRANSFERRED',
          },
        },
        create: {
          investorId: id,
          stepKey: 'SOLICITOR_FUNDS_TRANSFERRED',
          state: 'DONE',
          completedAt: new Date(),
        },
        update: {
          state: 'DONE',
          completedAt: new Date(),
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: req.user.sub,
          action: 'SOLICITOR_FUNDS_TRANSFERRED_TO_ADMIN',
          entityType: 'INVESTOR',
          entityId: id,
          metadata: {
            confirmedByRole: req.user.role,
          },
        },
      });

      // Notify Investor
      await tx.notification.create({
        data: {
          userId: investor.userId,
          type: 'STATUS_CHANGED',
          channel: 'IN_APP',
          payload: {
            oldStatus: 'SOLICITOR_FUNDS_RECEIVED',
            newStatus: 'SOLICITOR_FUNDS_TRANSFERRED',
          },
        },
      });

      // Notify all Administrators In-App
      for (const admin of admins) {
        await tx.notification.create({
          data: {
            userId: admin.id,
            type: 'FUNDS_TRANSFER_ACTION_REQUIRED' as any, // Cast to any until prisma client regenerates
            channel: 'IN_APP',
            payload: {
              investorName,
              investorEmail: investor.user?.email || '',
              investorId: investor.id,
              status: 'SOLICITOR_FUNDS_TRANSFERRED',
            },
          },
        });
      }
    });

    // Send Emails to Admins
    for (const admin of admins) {
      this.mailService
        .sendFundsTransferAdminNotification(
          admin.email,
          investorName,
          investor.user?.email || '',
          investor.id,
        )
        .catch((err) =>
          this.logger.error(
            `Failed to send funds transfer email to admin ${admin.email}: ${err.message}`,
          ),
        );
    }

    // Emit Realtime Notification to Admins
    this.realtimeGateway.emitToRole('ADMIN', 'notification', {
      type: 'FUNDS_TRANSFER_ACTION_REQUIRED',
      investorName,
      investorId: investor.id,
    });

    return { status: 'SOLICITOR_FUNDS_TRANSFERRED' };
  }

  @Post(':id/funds/request-transfer')
  @Roles('ADMIN', 'SUPER_ADMIN')
  async requestFundsTransfer(@Param('id') id: string, @Request() req: any) {
    const investor = await this.prisma.investorProfile.findUnique({
      where: { id },
      include: { user: true },
    });

    if (!investor) {
      throw new BadRequestException('Investor not found');
    }

    if (investor.status !== 'SUBSCRIPTION_CONFIRMED_BY_SOLICITOR') {
      throw new BadRequestException(
        `Funds transfer request can only be sent when status is SUBSCRIPTION_CONFIRMED_BY_SOLICITOR. Current status: ${investor.status}`,
      );
    }

    // Send email
    try {
      await this.mailService.sendFundsTransferRequest(
        investor.user.email,
        this.getSigningName(investor),
      );
    } catch (error: any) {
      this.logger.warn(
        `Failed to send funds transfer request email to ${investor.user.email}: ${error.message}`,
      );
    }

    await this.prisma.notification.create({
      data: {
        userId: investor.userId,
        type: 'STATUS_CHANGED',
        channel: 'EMAIL',
        payload: {
          event: 'FUNDS_TRANSFER_REQUESTED',
          message:
            'Please transfer your subscription funds to complete your investment.',
        },
      },
    });

    await this.prisma.auditLog.create({
      data: {
        actorUserId: req.user.sub,
        action: 'FUNDS_TRANSFER_REQUESTED',
        entityType: 'INVESTOR',
        entityId: id,
        metadata: { requestedBy: 'ADMIN' },
      },
    });

    return { success: true, message: 'Funds transfer request sent.' };
  }

  @Post()
  @Roles('MARKETING', 'ADMIN', 'SUPER_ADMIN', 'BROKER')
  @UseInterceptors(FileInterceptor('avatar'))
  async createInvestor(
    @Body()
    body: {
      email: string;
      fullName: string;
      phone: string;
      assignedSolicitorId?: string;
      taxResidence?: string;
      addressLine1?: string;
      addressLine2?: string;
      city?: string;
      country?: string;
      postcode?: string;
      notes?: string;
      investmentVehicle?: string;
      totalInvestment?: string;
      currency?: string;
      investorName?: string;
      investorAddress?: string;
      taxResidency?: string;
      companyName?: string;
      companyTaxResidency?: string;
      uboName?: string;
      uboTaxResidency?: string;
      directorName?: string;
      solicitorFeeAmountPence?: string;
      solicitorFeeAmountPounds?: string;
      solicitorFeeCurrency?: string;
    },
    @Request() req: any,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    const {
      email,
      fullName,
      assignedSolicitorId,
      phone,
      taxResidence,
      addressLine1,
      addressLine2,
      city,
      country,
      postcode,
      notes,
      investmentVehicle,
      totalInvestment,
      currency,
      investorName,
      investorAddress,
      taxResidency,
      companyName,
      companyTaxResidency,
      uboName,
      uboTaxResidency,
      directorName,
    } = body;
    const creatorRole = req.user?.role || 'UNKNOWN';
    const normalizedEmail = email?.trim().toLowerCase();
    const normalizedFullName = fullName?.trim();
    const normalizedPhone = phone?.trim();

    if (!normalizedEmail || !normalizedFullName || !normalizedPhone) {
      throw new BadRequestException('Email, full name, and phone are required');
    }

    if (!/\d/.test(normalizedPhone)) {
      throw new BadRequestException(
        'Phone number must include at least one digit',
      );
    }

    if (!assignedSolicitorId || !String(assignedSolicitorId).trim()) {
      throw new BadRequestException('Assigned solicitor is required');
    }

    await this.ensureSolicitorUser(assignedSolicitorId);

    // Allow the same email to exist across different roles (e.g. BROKER, ADMIN, INVESTOR).
    const existingUsers = await this.prisma.user.findMany({
      where: { email: normalizedEmail },
      select: { id: true, role: true },
    });
    const hasInvestor = existingUsers.some((user) => user.role === 'INVESTOR');
    if (hasInvestor) {
      throw new BadRequestException('Investor with this email already exists');
    }

    const solicitorFee = await this.resolveSolicitorFeeInput(body);

    const initialPassword = randomBytes(16).toString('hex');
    const passwordHash = await argon2.hash(initialPassword);
    const setupChallenge = this.createAccountSetupChallenge();

    // Create user and investor profile in transaction
    const result = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: normalizedEmail,
          fullName: normalizedFullName,
          passwordHash,
          role: 'INVESTOR',
          isActive: true,
          mfaEnabled: true,
          mfaMethod: 'EMAIL_OTP',
          passwordResetTokenHash: setupChallenge.tokenHash,
          passwordResetExpiresAt: setupChallenge.expiresAt,
          lastPasswordChange: null,
        },
      });

      const investorProfile = await tx.investorProfile.create({
        data: {
          userId: user.id,
          fullName: normalizedFullName,
          status: 'ONBOARDING_INITIATED',
          assignedSolicitorId: assignedSolicitorId || null,
          invitedByUserId: req.user.sub, // Track who invited the investor
          phone: normalizedPhone,
          solicitorFeeAmountPence: solicitorFee.amountPence,
          solicitorFeeCurrency: solicitorFee.currency,
          address:
            investorAddress || [addressLine1, city, country].filter(Boolean).join(', ') || null,
          metadata: {
            taxResidence: taxResidency || taxResidence || 'United Kingdom',
            addressLine1: addressLine1 || '',
            addressLine2: addressLine2 || '',
            city: city || '',
            country: country || '',
            postcode: postcode || '',
            notes: notes || '',
            investmentVehicle: investmentVehicle || 'INDIVIDUAL',
            totalInvestment: totalInvestment || '',
            currency: currency || 'GBP',
            investorName: investorName || '',
            investorAddress: investorAddress || '',
            taxResidency: taxResidency || taxResidence || 'United Kingdom',
            companyName: companyName || '',
            companyTaxResidency: companyTaxResidency || '',
            uboName: uboName || '',
            uboTaxResidency: uboTaxResidency || '',
            directorName: directorName || '',
            latestInvitationDelivery:
              this.buildQueuedInvitationDelivery(normalizedEmail),
          },
        },
      });

      // Create initial onboarding step
      await tx.onboardingStep.create({
        data: {
          investorId: investorProfile.id,
          stepKey: 'ONBOARDING_INITIATED',
          state: 'DONE',
          completedAt: new Date(),
        },
      });

      // Log audit
      await tx.auditLog.create({
        data: {
          actorUserId: req.user.sub,
          action: 'INVESTOR_ACCOUNT_CREATED',
          entityType: 'INVESTOR',
          entityId: investorProfile.id,
          metadata: {
            email: normalizedEmail,
            fullName: normalizedFullName,
            createdByRole: creatorRole,
            solicitorFee,
          },
        },
      });

      return { user, investorProfile };
    });

    // Handle avatar upload if provided
    if (file) {
      await this.avatarService.uploadAvatarForUser(result.user.id, file);
    }

    // Send invitation email
    await this.mailService.sendInvestorInvitation(
      result.user.email,
      result.investorProfile.fullName,
      setupChallenge.setupUrl,
      {
        invitationDelivery: {
          kind: 'INVESTOR',
          investorId: result.investorProfile.id,
          userId: result.user.id,
        },
      },
    );

    return {
      id: result.investorProfile.id,
      email: result.user.email,
      fullName: result.investorProfile.fullName,
      status: result.investorProfile.status,
      assignedSolicitorId: result.investorProfile.assignedSolicitorId,
      solicitorFeeAmountPence: result.investorProfile.solicitorFeeAmountPence,
      solicitorFeeCurrency: result.investorProfile.solicitorFeeCurrency,
    };
  }

  @Patch(':id')
  @Roles('MARKETING', 'ADMIN', 'SUPER_ADMIN', 'BROKER')
  async updateInvestor(
    @Param('id') id: string,
    @Body()
    body: {
      email?: string;
      fullName?: string;
      phone?: string;
      assignedSolicitorId?: string | null;
      taxResidence?: string;
      addressLine1?: string;
      addressLine2?: string;
      city?: string;
      country?: string;
      postcode?: string;
      notes?: string;
      investmentVehicle?: string;
      totalInvestment?: string;
      currency?: string;
      investorName?: string;
      investorAddress?: string;
      taxResidency?: string;
      companyName?: string;
      companyTaxResidency?: string;
      uboName?: string;
      uboTaxResidency?: string;
      directorName?: string;
      solicitorFeeAmountPence?: string;
      solicitorFeeAmountPounds?: string;
      solicitorFeeCurrency?: string;
    },
    @Request() req: any,
  ) {
    const existingInvestor = await this.prisma.investorProfile.findUnique({
      where: { id },
      include: {
        user: {
          select: {
            id: true,
            email: true,
          },
        },
        payments: {
          where: { type: 'SOLICITOR_FEE', status: 'SUCCEEDED' },
          select: { id: true },
          take: 1,
        },
      },
    });

    if (!existingInvestor) {
      throw new NotFoundException('Investor not found');
    }

    if (
      req.user.role === 'BROKER' &&
      existingInvestor.invitedByUserId !== req.user.sub
    ) {
      throw new ForbiddenException(
        'You can only edit investors you invited.',
      );
    }

    const normalizedEmail =
      typeof body.email === 'string' && body.email.trim()
        ? body.email.trim().toLowerCase()
        : existingInvestor.user.email;
    const normalizedFullName =
      typeof body.fullName === 'string' && body.fullName.trim()
        ? body.fullName.trim()
        : existingInvestor.fullName;
    const normalizedPhone =
      typeof body.phone === 'string' && body.phone.trim()
        ? body.phone.trim()
        : existingInvestor.phone || '';

    if (!normalizedEmail || !normalizedFullName || !normalizedPhone) {
      throw new BadRequestException('Email, full name, and phone are required');
    }

    if (!/\d/.test(normalizedPhone)) {
      throw new BadRequestException(
        'Phone number must include at least one digit',
      );
    }

    const rawSolicitorId =
      typeof body.assignedSolicitorId === 'string'
        ? body.assignedSolicitorId.trim()
        : body.assignedSolicitorId;
    const nextAssignedSolicitorId =
      rawSolicitorId === undefined
        ? existingInvestor.assignedSolicitorId
        : !rawSolicitorId || rawSolicitorId === 'UNASSIGNED'
          ? null
          : rawSolicitorId;

    if (nextAssignedSolicitorId) {
      await this.ensureSolicitorUser(nextAssignedSolicitorId);
    }

    if (normalizedEmail !== existingInvestor.user.email) {
      const emailOwners = await this.prisma.user.findMany({
        where: { email: normalizedEmail },
        select: { id: true, role: true },
      });
      const conflictingOwners = emailOwners.filter(
        (user) => user.id !== existingInvestor.userId,
      );
      const hasInvestor = conflictingOwners.some(
        (user) => user.role === 'INVESTOR',
      );

      if (hasInvestor) {
        throw new BadRequestException('Investor with this email already exists');
      }
    }

    const currentMeta = this.getInvestorMetadata(existingInvestor.metadata);
    const hasSolicitorFeeInput =
      body.solicitorFeeAmountPence !== undefined ||
      body.solicitorFeeAmountPounds !== undefined ||
      body.solicitorFeeCurrency !== undefined;
    const nextSolicitorFee = hasSolicitorFeeInput
      ? await this.resolveSolicitorFeeInput(body)
      : {
          amountPence: existingInvestor.solicitorFeeAmountPence,
          currency: existingInvestor.solicitorFeeCurrency,
        };

    if (
      hasSolicitorFeeInput &&
      existingInvestor.payments.length > 0 &&
      (nextSolicitorFee.amountPence !== existingInvestor.solicitorFeeAmountPence ||
        nextSolicitorFee.currency !== existingInvestor.solicitorFeeCurrency)
    ) {
      throw new BadRequestException(
        'Solicitor fee cannot be changed after payment succeeds.',
      );
    }

    const nextAddressLine1 =
      body.addressLine1 ?? currentMeta.addressLine1 ?? '';
    const nextAddressLine2 =
      body.addressLine2 ?? currentMeta.addressLine2 ?? '';
    const nextCity = body.city ?? currentMeta.city ?? '';
    const nextCountry = body.country ?? currentMeta.country ?? '';
    const nextPostcode = body.postcode ?? currentMeta.postcode ?? '';
    const nextInvestorAddress =
      body.investorAddress ?? currentMeta.investorAddress ?? '';

    const nextMetadata = {
      ...currentMeta,
      taxResidence:
        body.taxResidency ??
        body.taxResidence ??
        currentMeta.taxResidence ??
        'United Kingdom',
      addressLine1: nextAddressLine1,
      addressLine2: nextAddressLine2,
      city: nextCity,
      country: nextCountry,
      postcode: nextPostcode,
      notes: body.notes ?? currentMeta.notes ?? '',
      investmentVehicle:
        body.investmentVehicle ?? currentMeta.investmentVehicle ?? 'INDIVIDUAL',
      totalInvestment: body.totalInvestment ?? currentMeta.totalInvestment ?? '',
      currency: body.currency ?? currentMeta.currency ?? 'GBP',
      investorName: body.investorName ?? currentMeta.investorName ?? '',
      investorAddress: nextInvestorAddress,
      taxResidency:
        body.taxResidency ??
        body.taxResidence ??
        currentMeta.taxResidency ??
        currentMeta.taxResidence ??
        'United Kingdom',
      companyName: body.companyName ?? currentMeta.companyName ?? '',
      companyTaxResidency:
        body.companyTaxResidency ?? currentMeta.companyTaxResidency ?? '',
      uboName: body.uboName ?? currentMeta.uboName ?? '',
      uboTaxResidency:
        body.uboTaxResidency ?? currentMeta.uboTaxResidency ?? '',
      directorName: body.directorName ?? currentMeta.directorName ?? '',
    };

    const updated = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id: existingInvestor.userId },
        data: {
          email: normalizedEmail,
          fullName: normalizedFullName,
        },
      });

      const investor = await tx.investorProfile.update({
        where: { id },
        data: {
          fullName: normalizedFullName,
          phone: normalizedPhone,
          assignedSolicitorId: nextAssignedSolicitorId,
          solicitorFeeAmountPence: nextSolicitorFee.amountPence,
          solicitorFeeCurrency: nextSolicitorFee.currency,
          address:
            nextInvestorAddress ||
            [nextAddressLine1, nextCity, nextCountry].filter(Boolean).join(', ') ||
            null,
          metadata: nextMetadata,
        },
        include: {
          assignedSolicitor: { select: { id: true, email: true } },
        },
      });

      if (
        nextSolicitorFee.amountPence !== existingInvestor.solicitorFeeAmountPence ||
        nextSolicitorFee.currency !== existingInvestor.solicitorFeeCurrency
      ) {
        await tx.payment.updateMany({
          where: {
            investorId: id,
            type: 'SOLICITOR_FEE',
            status: 'PENDING',
          },
          data: { status: 'CANCELED' },
        });
      }

      await tx.auditLog.create({
        data: {
          actorUserId: req.user.sub,
          action: 'INVESTOR_PROFILE_UPDATED',
          entityType: 'INVESTOR',
          entityId: id,
          metadata: {
            updatedByRole: req.user.role,
            previousEmail: existingInvestor.user.email,
            nextEmail: normalizedEmail,
            previousSolicitorId: existingInvestor.assignedSolicitorId ?? null,
            nextSolicitorId: nextAssignedSolicitorId,
            solicitorFee: nextSolicitorFee,
          },
        },
      });

      return { user, investor };
    });

    const emailChanged = normalizedEmail !== existingInvestor.user.email;
    let invitationResent = false;
    if (emailChanged) {
      await this.reissueInvestorInvitation(id, req.user.sub, req.user.role);
      invitationResent = true;
    }

    return this.redactSolicitorFeeVisibility({
      id: updated.investor.id,
      email: updated.user.email,
      fullName: updated.investor.fullName,
      phone: updated.investor.phone,
      assignedSolicitorId: updated.investor.assignedSolicitorId,
      assignedSolicitor: updated.investor.assignedSolicitor,
      metadata: updated.investor.metadata,
      address: updated.investor.address,
      solicitorFeeAmountPence: updated.investor.solicitorFeeAmountPence,
      solicitorFeeCurrency: updated.investor.solicitorFeeCurrency,
      invitationResent,
    }, req.user.role);
  }

  @Post(':id/resend-invitation')
  @Roles('MARKETING', 'ADMIN', 'SUPER_ADMIN', 'BROKER')
  async resendInvestorInvitation(@Param('id') id: string, @Request() req: any) {
    return this.reissueInvestorInvitation(id, req.user.sub, req.user.role);
  }

  @Post('send-reminders')
  @Roles('ADMIN', 'SUPER_ADMIN', 'SOLICITOR')
  async sendInvestorReminders(
    @Body() body: { investorIds?: string[] },
    @Request() req: any,
  ) {
    const rawIds = Array.isArray(body?.investorIds) ? body.investorIds : [];
    const investorIds = Array.from(
      new Set(
        rawIds
          .filter((value): value is string => typeof value === 'string')
          .map((value) => value.trim())
          .filter((value) => value.length > 0),
      ),
    );

    if (investorIds.length === 0) {
      throw new BadRequestException('At least one investor id is required.');
    }

    const where: any = { id: { in: investorIds } };
    if (req.user.role === 'SOLICITOR') {
      where.assignedSolicitorId = req.user.sub;
    }

    const investors = await this.prisma.investorProfile.findMany({
      where,
      include: {
        user: { select: { email: true } },
      },
    });

    if (investors.length === 0) {
      throw new NotFoundException('No eligible investors found for reminders.');
    }

    if (
      req.user.role === 'SOLICITOR' &&
      investors.length !== investorIds.length
    ) {
      throw new ForbiddenException(
        'You can only send reminders to your assigned investors.',
      );
    }

    const reminderResults = await Promise.allSettled(
      investors.map((investor) =>
        this.mailService.sendInvestorReminder(
          investor.user.email,
          investor.fullName,
          investor.status,
        ),
      ),
    );

    const sentInvestorIds: string[] = [];
    const failedInvestorIds: string[] = [];
    reminderResults.forEach((result, index) => {
      if (result.status === 'fulfilled') {
        sentInvestorIds.push(investors[index].id);
      } else {
        failedInvestorIds.push(investors[index].id);
      }
    });

    if (sentInvestorIds.length > 0) {
      await this.prisma.auditLog.createMany({
        data: sentInvestorIds.map((investorId) => ({
          actorUserId: req.user.sub,
          action: 'INVESTOR_REMINDER_EMAIL_SENT',
          entityType: 'INVESTOR',
          entityId: investorId,
          metadata: { channel: 'EMAIL' },
        })),
      });
    }

    return {
      requestedCount: investorIds.length,
      eligibleCount: investors.length,
      sentCount: sentInvestorIds.length,
      failedCount: failedInvestorIds.length,
      sentInvestorIds,
      failedInvestorIds,
    };
  }

  @Get()
  @Roles('ADMIN', 'SUPER_ADMIN', 'FUND_MANAGER', 'SOLICITOR', 'MARKETING', 'BROKER')
  async findAll(@Request() req: any, @Query('invitedByUserId') invitedByUserId?: string) {
    const { user } = req;
    const where: any = {};
    if (user.role === 'FUND_MANAGER') {
      where.status = 'COMPLETED';
    }

    if (user.role === 'SOLICITOR') {
      where.assignedSolicitorId = user.sub;
    }

    if (user.role === 'BROKER') {
      where.invitedByUserId = user.sub; // Brokers only show their own invitations
    }

    if (user.role === 'MARKETING' && !invitedByUserId) {
      // General view for Marketing: only show staff-created investors (exclude brokers)
      where.NOT = {
        invitedByUser: {
          role: 'BROKER',
        },
      };
    }

    if (invitedByUserId) {
      where.invitedByUserId = invitedByUserId;
    }

    const investors = await this.prisma.investorProfile.findMany({
      where: {
        ...where,
        user: { role: 'INVESTOR' },
      },
      include: {
        user: {
          select: {
            email: true,
            isActive: true,
            avatarStorageKey: true,
            fullName: true,
          },
        },
        invitedByUser: {
          select: {
            id: true,
            email: true,
            fullName: true,
            role: true,
          },
        },
        assignedSolicitor: { select: { id: true, email: true } },
        signatureEnvelopes: {
          where: { status: 'COMPLETED' },
          select: { docType: true },
        },
      },
    });

    return Promise.all(
      investors.map(async (investor: any) => {
        const creator = investor.invitedByUser;
        return this.redactSolicitorFeeVisibility({
          ...investor,
          invitedBy: creator
            ? {
                id: creator.id,
                email: creator.email,
                fullName: creator.fullName,
                role: creator.role,
              }
            : null,
          avatarUrl: await this.avatarService.getSignedAvatarUrl(
            investor.user?.avatarStorageKey,
          ),
          hasSignedDocuments: (investor.signatureEnvelopes?.length ?? 0) > 0,
          signedDocumentCount: investor.signatureEnvelopes?.length ?? 0,
          signedDocumentTypes:
            investor.signatureEnvelopes?.map((item) => item.docType) ?? [],
        }, req.user.role);
      }),
    );
  }

  @Delete(':id')
  @Roles('MARKETING', 'ADMIN', 'SUPER_ADMIN', 'BROKER')
  async deleteInvestor(@Param('id') id: string, @Request() req: any) {
    const investor = await this.prisma.investorProfile.findUnique({
      where: { id },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            fullName: true,
          },
        },
        signatureEnvelopes: {
          where: { status: 'COMPLETED' },
          select: { docType: true },
        },
      },
    });

    if (!investor) {
      throw new NotFoundException('Investor not found');
    }

    if (req.user.role === 'BROKER' && investor.invitedByUserId !== req.user.sub) {
      throw new ForbiddenException('You can only delete investors you invited.');
    }

    const investorUserId = investor.userId;
    const signedDocumentTypes =
      investor.signatureEnvelopes?.map((item) => item.docType) ?? [];

    await this.prisma.$transaction(async (tx) => {
      const relatedThreads = await tx.messageThread.findMany({
        where: {
          OR: [{ investorId: id }, { createdByUserId: investorUserId }],
        },
        select: { id: true },
      });
      const relatedThreadIds = relatedThreads.map((thread) => thread.id);

      const relatedDocuments = await tx.document.findMany({
        where: {
          OR: [{ investorId: id }, { uploadedByUserId: investorUserId }],
        },
        select: { id: true },
      });
      const relatedDocumentIds = relatedDocuments.map((document) => document.id);

      if (relatedThreadIds.length > 0) {
        await tx.messageRecipientEnvelope.deleteMany({
          where: { message: { threadId: { in: relatedThreadIds } } },
        });
        await tx.message.deleteMany({
          where: { threadId: { in: relatedThreadIds } },
        });
        await tx.messageThread.deleteMany({
          where: { id: { in: relatedThreadIds } },
        });
      }

      await tx.messageRecipientEnvelope.deleteMany({
        where: { recipientUserId: investorUserId },
      });
      await tx.message.deleteMany({
        where: { senderUserId: investorUserId },
      });

      if (relatedDocumentIds.length > 0) {
        await tx.documentAccessLog.deleteMany({
          where: { documentId: { in: relatedDocumentIds } },
        });
        await tx.document.deleteMany({
          where: { id: { in: relatedDocumentIds } },
        });
      }

      await tx.documentAccessLog.deleteMany({
        where: { userId: investorUserId },
      });
      await tx.signatureEnvelope.deleteMany({
        where: {
          OR: [{ investorId: id }, { userId: investorUserId }],
        },
      });
      await tx.payment.deleteMany({ where: { investorId: id } });
      await tx.onboardingStep.deleteMany({ where: { investorId: id } });
      await tx.statusHistory.deleteMany({ where: { investorId: id } });
      await tx.notification.deleteMany({ where: { userId: investorUserId } });
      await tx.userEncryptionKey.deleteMany({ where: { userId: investorUserId } });
      await tx.auditLog.updateMany({
        where: { actorUserId: investorUserId },
        data: { actorUserId: null },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: req.user.sub,
          action: 'INVESTOR_PERMANENTLY_DELETED',
          entityType: 'INVESTOR',
          entityId: id,
          metadata: {
            email: investor.user.email,
            fullName: investor.fullName,
            signedDocumentTypes,
            deletedBy: req.user.email,
            deletedByRole: req.user.role,
          },
        },
      });

      await tx.investorProfile.delete({ where: { id } });
      await tx.user.delete({ where: { id: investorUserId } });
    });

    return {
      success: true,
      id,
      email: investor.user.email,
      message: 'Investor permanently deleted.',
      signedDocumentCount: signedDocumentTypes.length,
    };
  }

  @Get(':id')
  @Roles('ADMIN', 'SUPER_ADMIN', 'SOLICITOR', 'MARKETING', 'BROKER')
  async findOne(@Param('id') id: string, @Request() req: any) {
    // Add scoping: investor can only see own profile
    const authScopedActions = [
      'LOGIN_SUCCESS',
      'LOGIN_FAILURE',
      'MFA_VERIFIED',
      'MFA_FAILURE',
      'MFA_CODE_RESENT',
      'PASSWORD_SETUP_REQUIRED',
      'PASSWORD_RESET_REQUESTED',
      'PASSWORD_RESET_COMPLETED',
    ];

    const investor = await this.prisma.investorProfile.findUnique({
      where: { id },
      include: {
        user: { select: { email: true, avatarStorageKey: true } },
        onboardingSteps: true,
        documents: true,
        signatureEnvelopes: {
          orderBy: { createdAt: 'desc' },
          select: {
            id: true,
            providerRequestId: true,
            docType: true,
            status: true,
            createdAt: true,
            completedAt: true,
          },
        },
        payments: {
          where: { type: 'SOLICITOR_FEE' },
          orderBy: { createdAt: 'desc' },
          take: 5,
        },
        assignedSolicitor: { select: { id: true, email: true, role: true } },
      },
    });

    if (!investor) {
      return null;
    }

    if (req.user.role === 'BROKER' && investor.invitedByUserId !== req.user.sub) {
      throw new ForbiddenException('You can only view investors you invited.');
    }

    if (
      req.user.role === 'SOLICITOR' &&
      investor.assignedSolicitorId !== req.user.sub
    ) {
      throw new ForbiddenException(
        'You can only view investors assigned to you.',
      );
    }

    const [avatarUrl, auditLogs] = await Promise.all([
      this.avatarService.getSignedAvatarUrl(investor.user?.avatarStorageKey),
      this.prisma.auditLog.findMany({
        where: {
          OR: [
            {
              entityType: 'INVESTOR',
              entityId: investor.id,
            },
            {
              entityType: 'USER',
              entityId: investor.userId,
              action: { in: authScopedActions },
            },
          ],
        },
        orderBy: { createdAt: 'desc' },
        take: 150,
        include: {
          actorUser: {
            select: {
              id: true,
              email: true,
              fullName: true,
              investorProfile: {
                select: {
                  fullName: true,
                },
              },
            },
          },
        },
      }),
    ]);

    const formattedAuditLogs = auditLogs
      .filter(
        (event) =>
          !(
            this.isSolicitorFeeRestrictedRole(req.user.role) &&
            this.isSolicitorFeeAuditEvent(event.action, event.metadata)
          ),
      )
      .map((event) => {
        const actor =
          event.actorUser?.fullName ||
          event.actorUser?.investorProfile?.fullName ||
          event.actorUser?.email ||
          (typeof (event.metadata as any)?.email === 'string'
            ? (event.metadata as any).email
            : null) ||
          'System';

        return {
          id: event.id,
          action: event.action,
          entityType: event.entityType,
          entityId: event.entityId,
          actor,
          actorEmail: event.actorUser?.email ?? null,
          metadata: this.redactSolicitorFeeAuditMetadata(
            event.metadata,
            req.user.role,
          ),
          ip: event.ip,
          userAgent: event.userAgent,
          createdAt: event.createdAt,
        };
      });

    return this.redactSolicitorFeeVisibility({
      ...investor,
      avatarUrl,
      auditLogs: formattedAuditLogs,
      documents: (investor.documents || [])
        .filter((doc: any) => !doc.fileName?.toLowerCase().endsWith('.enc'))
        .map((doc: any) => ({
          ...doc,
          sizeBytes:
            typeof doc?.sizeBytes === 'bigint'
              ? doc.sizeBytes.toString()
              : doc?.sizeBytes && typeof doc.sizeBytes.toString === 'function'
                ? doc.sizeBytes.toString()
                : String(doc?.sizeBytes ?? '0'),
        })),
    }, req.user.role);
  }

  @Patch(':id/assign-solicitor')
  @Roles('ADMIN', 'SUPER_ADMIN')
  async assignSolicitor(
    @Param('id') id: string,
    @Body() body: { solicitorId?: string | null },
    @Request() req: any,
  ) {
    const investor = await this.prisma.investorProfile.findUnique({
      where: { id },
      include: { user: true, assignedSolicitor: true },
    });

    if (!investor) {
      throw new NotFoundException('Investor not found');
    }

    const rawSolicitorId =
      typeof body?.solicitorId === 'string' ? body.solicitorId.trim() : '';
    const solicitorId = rawSolicitorId.length > 0 ? rawSolicitorId : null;

    if (solicitorId) {
      await this.ensureSolicitorUser(solicitorId);
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const profile = await tx.investorProfile.update({
        where: { id },
        data: { assignedSolicitorId: solicitorId },
        include: {
          assignedSolicitor: { select: { id: true, email: true, role: true } },
          user: { select: { email: true } },
        },
      });

      await tx.auditLog.create({
        data: {
          actorUserId: req.user.sub,
          action: solicitorId
            ? 'INVESTOR_SOLICITOR_ASSIGNED'
            : 'INVESTOR_SOLICITOR_UNASSIGNED',
          entityType: 'INVESTOR',
          entityId: id,
          metadata: {
            fromSolicitorId: investor.assignedSolicitorId ?? null,
            toSolicitorId: solicitorId,
          },
        },
      });

      if (solicitorId && solicitorId !== investor.assignedSolicitorId) {
        await tx.notification.create({
          data: {
            userId: solicitorId,
            type: 'STATUS_CHANGED',
            channel: 'IN_APP',
            payload: {
              event: 'INVESTOR_ASSIGNED',
              investorId: id,
              investorName: investor.fullName,
              investorEmail: investor.user.email,
            },
          },
        });
      }

      return profile;
    });

    if (solicitorId && solicitorId !== investor.assignedSolicitorId) {
      this.realtimeGateway.emitToUser(solicitorId, 'investor:assigned', {
        investorId: id,
        investorName: investor.fullName,
        investorEmail: investor.user.email,
      });
    }

    return {
      id: updated.id,
      assignedSolicitorId: updated.assignedSolicitorId,
      assignedSolicitor: updated.assignedSolicitor
        ? {
            id: updated.assignedSolicitor.id,
            email: updated.assignedSolicitor.email,
            role: updated.assignedSolicitor.role,
          }
        : null,
    };
  }

  @Post(':id/remind-signature')
  @Roles('ADMIN')
  async remindSignature(@Param('id') id: string, @Request() req: any) {
    const investor = await this.prisma.investorProfile.findUnique({
      where: { id },
      include: { 
        user: { select: { id: true, email: true, fullName: true } },
      },
    });

    if (!investor) {
      throw new NotFoundException('Investor not found');
    }

    if (investor.status !== 'KYC_APPROVED') {
      throw new BadRequestException(
        `Signature reminder can only be sent when in KYC_APPROVED status. Current: ${investor.status}`,
      );
    }

    const latestEnvelope = await this.prisma.signatureEnvelope.findFirst({
      where: { investorId: id, docType: 'SUBSCRIPTION', status: { not: 'COMPLETED' } },
      orderBy: { createdAt: 'desc' },
    });

    if (!latestEnvelope) {
      throw new BadRequestException('No active subscription envelope found to remind about.');
    }

    await this.mailService.sendSubscriptionSignatureReminder(
      investor.user.email,
      investor.fullName || investor.user.fullName || 'Investor',
    );

    await this.prisma.auditLog.create({
      data: {
        actorUserId: req.user.sub,
        action: 'SUBSCRIPTION_SIGNATURE_REMINDER_SENT',
        entityType: 'INVESTOR',
        entityId: id,
        metadata: { envelopeId: latestEnvelope.providerRequestId },
      },
    });

    return { success: true, sentAt: new Date().toISOString() };
  }

  @Post(':id/subscription/sync')
  @Roles('ADMIN')
  @HttpCode(HttpStatus.OK)
  async syncSubscriptionStatus(@Param('id') id: string) {
    const result = await this.signatureService.syncEnvelopeStatusForInvestor(
      id,
      'SUBSCRIPTION',
    );
    const refreshed = await this.prisma.investorProfile.findUnique({
      where: { id },
      select: { status: true },
    });

    return {
      success: true,
      signatureRequestId: result.signatureRequestId || result.envelopeId,
      envelopeId: result.envelopeId || result.signatureRequestId,
      status: result.status,
      investorStatus: refreshed?.status || null,
      syncedAt: new Date().toISOString(),
    };
  }

  @Post(':id/subscription/countersign-url')
  @Roles('ADMIN')
  async getCountersignUrl(@Param('id') id: string, @Request() req: any) {
    const adminUser = await this.prisma.user.findUnique({
      where: { id: req.user.sub },
      select: { email: true, fullName: true },
    });

    if (!adminUser) {
      throw new BadRequestException('Administrator user not found.');
    }

    const returnPath = `/app/investors/${id}?subscriptionSync=1`;
    const signingUrl = await this.signatureService.getSubscriptionCountersignUrl(
      id,
      adminUser.email,
      adminUser.fullName || 'Administrator',
      returnPath,
    );

    return { signingUrl };
  }

  @Post(':id/status')
  @Roles('ADMIN', 'SOLICITOR')
  async updateStatus(
    @Param('id') id: string,
    @Body() body: any,
    @Request() req: any,
  ) {
    return this.onboardingService.updateStatus(id, body.status, req.user.sub);
  }

  @Post(':id/payment/confirm')
  @Roles('SUPER_ADMIN')
  async confirmInitialPayment(@Param('id') id: string, @Request() req: any) {
    const investor = await this.prisma.investorProfile.findUnique({
      where: { id },
      include: { user: true },
    });

    if (!investor) {
      throw new NotFoundException('Investor not found');
    }

    const updated = await this.paymentsService.confirmManualSolicitorFeePayment(
      id,
      req.user.sub,
    );

    await this.prisma.notification.create({
      data: {
        userId: investor.userId,
        type: 'STATUS_CHANGED',
        channel: 'IN_APP',
        payload: {
          event: 'PAYMENT_CONFIRMED',
          investorId: id,
          fromStatus: investor.status,
          toStatus: 'KYC_PENDING',
          confirmedByRole: req.user.role,
        },
      },
    });

    this.realtimeGateway.emitToRole('ADMIN', 'payment:confirmed', {
      investorId: id,
      investorName: investor.fullName,
      confirmedByUserId: req.user.sub,
      confirmedByRole: req.user.role,
      toStatus: 'KYC_PENDING',
    });

    return updated;
  }

  @Post(':id/kyc/approve')
  @Roles('ADMIN', 'SUPER_ADMIN')
  async approveKyc(@Param('id') id: string, @Request() req: any) {
    const investor = await this.prisma.investorProfile.findUnique({
      where: { id },
      include: { user: true },
    });
    if (!investor) {
      throw new BadRequestException('Investor not found');
    }

    if (investor.status !== 'KYC_PENDING') {
      throw new BadRequestException('KYC must be pending before approval');
    }

    const metadata = (investor.metadata as any) || {};
    if (!metadata.kycReceivedAt) {
      throw new BadRequestException(
        'KYC pack must be marked as received before final approval.',
      );
    }
    if (!metadata.kycSolicitorApprovedAt) {
      throw new BadRequestException(
        'Solicitor approval is required before final approval.',
      );
    }
    if (!metadata.ddReportUploadedAt || !metadata.ddReportDocumentId) {
      throw new BadRequestException(
        'An uploaded due diligence report is required before final approval.',
      );
    }

    const updated = await this.onboardingService.updateStatus(
      id,
      'KYC_APPROVED',
      req.user.sub,
    );

    await this.prisma.auditLog.create({
      data: {
        actorUserId: req.user.sub,
        action: 'KYC_APPROVED_MANUAL',
        entityType: 'INVESTOR',
        entityId: id,
        metadata: { approvedBy: req.user.role },
      },
    });

    // Notify all active admins to upload subscription letter
    if (investor.user?.email) {
      const admins = await this.prisma.user.findMany({
        where: { role: 'ADMIN', isActive: true },
        select: { email: true },
      });
      for (const admin of admins) {
        await this.mailService
          .sendKycSubmissionCompletedAdminNotification(
            admin.email,
            investor.fullName,
            investor.user.email,
            investor.id,
          )
          .catch((err) =>
            this.logger.error(
              `Failed to send KYC approval admin email to ${admin.email}: ${err.message}`,
            ),
          );
      }
    }

    // Trigger automated subscription issuance via Queue
    await this.signatureQueueService.addIssueSubscriptionJob({
      investorId: id,
      adminEmail: this.configService.get<string>('ZOHO_SIGN_ADMIN_SIGNER_EMAIL'),
    }).catch(err => {
      this.logger.error(`Failed to enqueue subscription issuance for investor ${id}: ${err.message}`);
    });

    return updated;
  }


  
  @Post(':id/kyc/upload-dd-report')
  @Roles('SOLICITOR')
  @UseInterceptors(FileInterceptor('file'))
  async uploadDueDiligenceReport(
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File,
    @Request() req: any
  ) {
    this.logger.log(
      `DD upload request received. investorId=${id} actorUserId=${req.user?.sub || 'unknown'} actorRole=${req.user?.role || 'unknown'} fileName=${file?.originalname || 'missing'} mimeType=${file?.mimetype || 'missing'} sizeBytes=${file?.size ?? 0}`,
    );

    const investor = await this.prisma.investorProfile.findUnique({
      where: { id },
      include: { user: true },
    });
    if (!investor) throw new BadRequestException('Investor not found');

    this.logger.log(
      `DD upload investor lookup complete. investorId=${id} status=${investor.status} assignedSolicitorId=${investor.assignedSolicitorId || 'none'}`,
    );

    if (
      req.user.role === 'SOLICITOR' &&
      investor.assignedSolicitorId !== req.user.sub
    ) {
      throw new ForbiddenException(
        'You can only perform actions for your assigned investors.',
      );
    }

    if (investor.status !== 'KYC_PENDING') {
      throw new BadRequestException(
        'KYC must be pending to perform this action.',
      );
    }

    if (!file) {
      throw new BadRequestException('No file uploaded.');
    }

    const metadata = (investor.metadata as any) || {};

    // Upload the document
    this.logger.log(
      `DD upload starting document storage. investorId=${id} actorUserId=${req.user.sub} existingDdReportDocumentId=${metadata.ddReportDocumentId || 'none'} existingDdReportUploadedAt=${metadata.ddReportUploadedAt || 'none'}`,
    );
    const doc = await this.documentService.uploadDocument(
      id,
      'KYC_DOCUMENTS',
      file,
      req.user.sub,
      'REPORT',
      'INVESTOR_VISIBLE'
    );

    this.logger.log(
      `DD upload storage complete. investorId=${id} documentId=${doc.id} storageKey=${doc.storageKey || 'unknown'} fileName=${doc.fileName}`,
    );

    const updated = await this.prisma.investorProfile.update({
      where: { id },
      data: {
        metadata: {
          ...metadata,
          ddReportUploadedAt: new Date().toISOString(),
          ddReportUploadedBy: req.user.sub,
          ddReportDocumentId: doc.id,
          // We still set kycReceivedAt for flow compatibility with existing checks
          kycReceivedAt: new Date().toISOString(),
          kycReceivedBy: req.user.sub,
        },
      },
    });

    const updatedMetadata = (updated.metadata as Record<string, any> | null) || {};
    this.logger.log(
      `DD upload metadata update complete. investorId=${id} ddReportDocumentId=${updatedMetadata.ddReportDocumentId || 'none'} ddReportUploadedAt=${updatedMetadata.ddReportUploadedAt || 'none'} kycReceivedAt=${updatedMetadata.kycReceivedAt || 'none'}`,
    );

    await this.prisma.auditLog.create({
      data: {
        actorUserId: req.user.sub,
        action: 'DUE_DILIGENCE_REPORT_UPLOADED',
        entityType: 'INVESTOR',
        entityId: id,
        metadata: {
          documentId: doc.id,
          fileName: file.originalname,
        },
      },
    });

    this.logger.log(
      `DD upload audit log recorded. investorId=${id} actorUserId=${req.user.sub} documentId=${doc.id}`,
    );

    await this.notifyAdminsForFinalKycApprovalIfReady(id, req.user.sub);

    this.logger.log(
      `DD upload workflow complete. investorId=${id} documentId=${doc.id} actorUserId=${req.user.sub}`,
    );

    return { 
      success: true, 
      investor: updated,
      document: doc 
    };
  }

  @Post(':id/kyc/approve-solicitor')
  @Roles('SOLICITOR')
  async approveKycSolicitor(@Param('id') id: string, @Request() req: any) {
    const investor = await this.prisma.investorProfile.findUnique({
      where: { id },
      include: { user: true },
    });
    if (!investor) throw new BadRequestException('Investor not found');

    if (
      req.user.role === 'SOLICITOR' &&
      investor.assignedSolicitorId !== req.user.sub
    ) {
      throw new ForbiddenException(
        'You can only approve KYC for your assigned investors.',
      );
    }

    if (investor.status !== 'KYC_PENDING') {
      throw new BadRequestException(
        'KYC must be pending to perform this action.',
      );
    }

    const metadata = (investor.metadata as any) || {};
    if (!metadata.kycReceivedAt) {
      throw new BadRequestException(
        'System must mark KYC pack as received first.',
      );
    }
    if (metadata.kycSolicitorApprovedAt) {
      throw new BadRequestException(
        'Solicitor has already approved this KYC pack.',
      );
    }

    const updated = await this.prisma.investorProfile.update({
      where: { id },
      data: {
        metadata: {
          ...metadata,
          kycSolicitorApprovedAt: new Date().toISOString(),
          kycSolicitorApprovedBy: req.user.sub,
        },
      },
    });

    await this.prisma.auditLog.create({
      data: {
        actorUserId: req.user.sub,
        action: 'KYC_SOLICITOR_APPROVED',
        entityType: 'INVESTOR',
        entityId: id,
      },
    });

    await this.notifyAdminsForFinalKycApprovalIfReady(id, req.user.sub);

    return updated;
  }
  @Post(':id/share-certificate')
  @Roles('ADMIN', 'SUPER_ADMIN')
  @UseInterceptors(FileInterceptor('file'))
  async uploadShareCertificate(
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File,
    @Request() req: any,
  ) {
    if (!file) {
      throw new BadRequestException('Share certificate file is required');
    }

    const name = (file.originalname || '').toLowerCase();
    if (file.mimetype !== 'application/pdf' && !name.endsWith('.pdf')) {
      throw new BadRequestException(
        'Only PDF files are allowed for share certificates',
      );
    }

    const investor = await this.prisma.investorProfile.findUnique({
      where: { id },
      include: { user: true },
    });
    if (!investor) {
      throw new NotFoundException('Investor not found');
    }

    if (investor.status !== 'ADMIN_FUNDS_CONFIRMED') {
      throw new BadRequestException(
        `Share certificate can only be uploaded when funds are confirmed. Current status: ${investor.status}`,
      );
    }

    // Upload document
    const doc = await this.documentService.uploadDocument(
      investor.id,
      'SHARE_CERTIFICATE',
      file,
      req.user.sub,
      'SHARE_CERT',
    );

    // Update status to COMPLETED
    await this.onboardingService.updateStatus(
      investor.id,
      'COMPLETED',
      req.user.sub,
    );

    // Note: status change triggers 'COMPLETED' notification via OnboardingService/Gateway if configured,
    // but here we might want to send a specific email about the certificate.

    // Send Notification
    await this.prisma.notification.create({
      data: {
        userId: investor.userId,
        type: 'DOC_UPLOADED',
        channel: 'EMAIL',
        payload: {
          event: 'SHARE_CERTIFICATE_ISSUED',
          message:
            'Your share certificate has been issued and is available for download.',
          documentId: doc.id,
        },
      },
    });

    // Audit Log
    await this.prisma.auditLog.create({
      data: {
        actorUserId: req.user.sub,
        action: 'SHARE_CERTIFICATE_ISSUED',
        entityType: 'INVESTOR',
        entityId: investor.id,
        metadata: { documentId: doc.id, fileName: file.originalname },
      },
    });

    return {
      message: 'Share certificate uploaded and investor marked as COMPLETED',
      document: doc,
    };
  }

  private getSigningName(investor: any): string {
    return this.signatureService.resolveInvestorName(
      investor.user as any,
      investor.metadata || {},
    );
  }
}
