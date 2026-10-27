import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Job, JobsOptions, Queue, QueueEvents, Worker } from 'bullmq';
import { promises as fs } from 'fs';
import * as nodemailer from 'nodemailer';
import { extname, resolve } from 'path';
import {
  Resend,
  type Attachment as ResendAttachment,
  type CreateEmailOptions,
} from 'resend';
import { PrismaService } from '../prisma/prisma.service';
import { MailAssetsService } from './mail-assets.service';
import {
  MAIL_TEMPLATE_DEFINITION_MAP,
  MAIL_TEMPLATE_DEFINITIONS,
  MailTemplateKey,
  isMailTemplateKey,
} from './mail-template-definitions';

type MailJobName =
  | 'mail.two-factor-code'
  | 'mail.password-reset'
  | 'mail.investor-invitation'
  | 'mail.investor-onboarding-documents'
  | 'mail.kyc-requested'
  | 'mail.kyc-final-approval-admin'
  | 'mail.onboarding-step-investor'
  | 'mail.onboarding-step-solicitor'
  | 'mail.engagement-signing-request-solicitor'
  | 'mail.subscription-signing-request'
  | 'mail.subscription-review-solicitor'
  | 'mail.investor-reminder'
  | 'mail.report-uploaded-notification'
  | 'mail.staff-invitation'
  | 'mail.kyc-document-uploaded'
  | 'mail.kyc-resend-request'
  | 'mail.subscription-resignature-investor'
  | 'mail.funds-transfer-request'
  | 'mail.kyc-submission-completed-admin'
  | 'mail.funds-transfer-admin'
  | 'mail.subscription-countersign-request-admin'
  | 'mail.subscription-signature-reminder'
  | 'mail.solicitor-fee-default-updated'
  | 'mail.solicitor-fee-payment-received';

type InvitationDeliveryTarget =
  | { kind: 'INVESTOR'; investorId: string; userId: string }
  | { kind: 'STAFF'; userId: string };

type InvitationDeliveryData = {
  invitationDelivery?: InvitationDeliveryTarget;
};

type MailJobData =
  | { email: string; code: string }
  | { email: string; fullName: string; resetUrl: string }
  | ({
      email: string;
      fullName: string;
      setupUrl: string;
    } & InvitationDeliveryData)
  | { email: string; fullName: string; sendAttachments: boolean }
  | { email: string; fullName: string }
  | {
      investorEmail: string;
      investorName: string;
      fromStatus: string;
      toStatus: string;
    }
  | {
      solicitorEmail: string;
      investorEmail: string;
      investorName: string;
      fromStatus: string;
      toStatus: string;
    }
  | {
      solicitorEmail: string;
      solicitorName: string;
      investorName: string;
      signatoryName?: string;
    }
  | {
      solicitorEmail: string;
      solicitorName: string;
      investorName: string;
    }
  | { email: string; fullName: string; status: string }
  | {
      email: string;
      investorName: string;
      reportName: string;
      category: string;
    }
  | ({
      email: string;
      fullName: string;
      role: string;
      setupUrl: string;
    } & InvitationDeliveryData)
  | {
      solicitorEmail: string;
      solicitorName: string;
      investorName: string;
      investorEmail: string;
      fileName: string;
    }
  | {
      email: string;
      investorName: string;
      remarks: string;
    }
  | {
      investorEmail: string;
      investorId: string;
    }
  | {
      email: string;
      investorName: string;
      investorId: string;
    }
  | {
      email: string;
      solicitorName: string;
      amountLabel: string;
      updatedByName: string;
      updatedAt: string;
    }
  | {
      email: string;
      recipientName: string;
      investorName: string;
      investorEmail: string;
      amountLabel: string;
      paidAt: string;
      stripeCheckoutSessionId?: string | null;
      stripePaymentIntentId?: string | null;
      invoicePdfUrl?: string | null;
    };

type MailScheduleOptions = {
  sendAt?: Date | string | number;
  delayMs?: number;
  jobId?: string;
  priority?: number;
  invitationDelivery?: InvitationDeliveryTarget;
};

type MailProvider = 'SMTP' | 'RESEND';

type MailQueueConnectionConfig = {
  host: string;
  port: number;
  db: number;
  username?: string;
  password?: string;
  maxRetriesPerRequest: number | null;
  enableReadyCheck: boolean;
  url?: string;
};

type SmtpDkimConfig = {
  domainName: string;
  keySelector: string;
  privateKey: string;
};

type TemplateMailOptions = {
  useDefaultTemplate?: boolean;
};

export type TemplateAttachment = {
  fileName: string;
  url: string;
  storageKey?: string;
  mimeType?: string;
  sizeBytes?: number;
};

export type MailTemplateAdminView = {
  key: MailTemplateKey;
  label: string;
  description: string;
  sampleVariables: Record<string, string>;
  subject: string;
  htmlBody: string;
  fromName: string;
  isEnabled: boolean;
  attachments: TemplateAttachment[];
  defaultSubject: string;
  defaultHtmlBody: string;
  defaultFromName: string;
  isCustomized: boolean;
  updatedAt: Date | null;
  updatedByUserId: string | null;
};

type MailTemplateUpdateInput = {
  subject?: string;
  htmlBody?: string;
  fromName?: string | null;
  isEnabled?: boolean;
  attachments?: TemplateAttachment[];
  updatedByUserId?: string | null;
};

@Injectable()
export class MailService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(MailService.name);
  private readonly provider: MailProvider;
  private readonly transporter: nodemailer.Transporter | null;
  private readonly resendClient: Resend | null;

  private queue: Queue<MailJobData> | null = null;
  private worker: Worker<MailJobData, void, MailJobName> | null = null;
  private queueEvents: QueueEvents | null = null;
  private queueEnabled = false;

  constructor(
    private configService: ConfigService,
    @Optional() private prismaService?: PrismaService,
    @Optional() private mailAssetsService?: MailAssetsService,
  ) {
    this.provider = this.resolveMailProvider();

    if (this.provider === 'RESEND') {
      const apiKey = this.configService.get<string>('RESEND_API_KEY')?.trim();

      if (!apiKey) {
        throw new Error(
          'RESEND_API_KEY is required when MAIL_PROVIDER=RESEND.',
        );
      }

      this.transporter = null;
      this.resendClient = new Resend(apiKey);
      return;
    }

    const smtpPort = this.getNumberConfig('SMTP_PORT', 587);
    const secureFromPort = smtpPort === 465;
    const secureConfig = this.parseBoolean(
      this.configService.get<string>('SMTP_SECURE'),
    );
    const dkim = this.getDkimConfig();

    this.transporter = nodemailer.createTransport({
      host: this.configService.get<string>('SMTP_HOST'),
      port: smtpPort,
      secure: secureConfig ?? secureFromPort,
      auth: {
        user: this.configService.get<string>('SMTP_USER'),
        pass: this.configService.get<string>('SMTP_PASS'),
      },
      ...(dkim ? { dkim } : {}),
    });
    this.resendClient = null;
  }

  async onModuleInit() {
    this.logMailAuthenticationConfiguration();
    await this.initializeQueue();
  }

  async onModuleDestroy() {
    await Promise.allSettled([
      this.worker?.close(),
      this.queueEvents?.close(),
      this.queue?.close(),
    ]);
  }

  async sendTwoFactorCode(
    email: string,
    code: string,
    options?: MailScheduleOptions,
  ) {
    await this.dispatchOrEnqueue(
      'mail.two-factor-code',
      { email, code },
      options,
    );
  }

  async sendPasswordReset(
    email: string,
    fullName: string,
    resetUrl: string,
    options?: MailScheduleOptions,
  ) {
    await this.dispatchOrEnqueue(
      'mail.password-reset',
      { email, fullName, resetUrl },
      options,
    );
  }

  async sendInvestorInvitation(
    email: string,
    fullName: string,
    setupUrl: string,
    options?: MailScheduleOptions,
  ) {
    await this.dispatchOrEnqueue(
      'mail.investor-invitation',
      {
        email,
        fullName,
        setupUrl,
        invitationDelivery: options?.invitationDelivery,
      },
      options,
    );
  }

  async sendInvestorOnboardingDocuments(
    email: string,
    fullName: string,
    options?: MailScheduleOptions,
  ) {
    await this.dispatchOrEnqueue(
      'mail.investor-onboarding-documents',
      { email, fullName, sendAttachments: true },
      options,
    );
  }

  async sendKycRequestedNotification(
    email: string,
    fullName: string,
    options?: MailScheduleOptions,
  ) {
    await this.dispatchOrEnqueue(
      'mail.kyc-requested',
      { email, fullName },
      options,
    );
  }

  async sendKycFinalApprovalAdminNotification(
    email: string,
    investorName: string,
    investorEmail: string,
    investorId: string,
    options?: MailScheduleOptions,
  ) {
    await this.dispatchOrEnqueue(
      'mail.kyc-final-approval-admin',
      { email, investorName, investorEmail, investorId },
      options,
    );
  }

  async sendOnboardingStepAdvancedEmails(
    params: {
      investorEmail: string;
      investorName: string;
      solicitorEmail?: string | null;
      fromStatus: string;
      toStatus: string;
    },
    options?: MailScheduleOptions,
  ) {
    await this.dispatchOrEnqueue(
      'mail.onboarding-step-investor',
      {
        investorEmail: params.investorEmail,
        investorName: params.investorName,
        fromStatus: params.fromStatus,
        toStatus: params.toStatus,
      },
      options,
    );

    if (!params.solicitorEmail) {
      return;
    }

    await this.dispatchOrEnqueue(
      'mail.onboarding-step-solicitor',
      {
        solicitorEmail: params.solicitorEmail,
        investorEmail: params.investorEmail,
        investorName: params.investorName,
        fromStatus: params.fromStatus,
        toStatus: params.toStatus,
      },
      options,
    );
  }

  async sendEngagementSigningRequestToSolicitor(
    solicitorEmail: string,
    solicitorName: string,
    investorName: string,
    signatoryName?: string,
    options?: MailScheduleOptions,
  ) {
    await this.dispatchOrEnqueue(
      'mail.engagement-signing-request-solicitor',
      { solicitorEmail, solicitorName, investorName, signatoryName },
      options,
    );
  }

  async sendSolicitorFeeDefaultUpdated(
    email: string,
    solicitorName: string,
    amountLabel: string,
    updatedByName: string,
    options?: MailScheduleOptions,
  ) {
    await this.dispatchOrEnqueue(
      'mail.solicitor-fee-default-updated',
      {
        email,
        solicitorName,
        amountLabel,
        updatedByName,
        updatedAt: new Date().toISOString(),
      },
      options,
    );
  }

  async sendSolicitorFeePaymentReceivedNotification(
    email: string,
    recipientName: string,
    investorName: string,
    investorEmail: string,
    amountLabel: string,
    paidAt: Date,
    stripeCheckoutSessionId?: string | null,
    stripePaymentIntentId?: string | null,
    invoicePdfUrl?: string | null,
    options?: MailScheduleOptions,
  ) {
    await this.dispatchOrEnqueue(
      'mail.solicitor-fee-payment-received',
      {
        email,
        recipientName,
        investorName,
        investorEmail,
        amountLabel,
        paidAt: paidAt.toISOString(),
        stripeCheckoutSessionId,
        stripePaymentIntentId,
        invoicePdfUrl,
      },
      options,
    );
  }

  async sendSubscriptionSigningRequest(
    email: string,
    fullName: string,
    options?: MailScheduleOptions,
  ) {
    await this.dispatchOrEnqueue(
      'mail.subscription-signing-request',
      { email, fullName },
      options,
    );
  }

  async sendSubscriptionCountersignRequestAdmin(
    email: string,
    investorName: string,
    investorId: string,
    options?: MailScheduleOptions,
  ) {
    await this.dispatchOrEnqueue(
      'mail.subscription-countersign-request-admin',
      { email, investorName, investorId },
      options,
    );
  }

  async sendSubscriptionReviewRequest(
    solicitorEmail: string,
    solicitorName: string,
    investorName: string,
    options?: MailScheduleOptions,
  ) {
    await this.dispatchOrEnqueue(
      'mail.subscription-review-solicitor',
      { solicitorEmail, solicitorName, investorName },
      options,
    );
  }

  async sendSubscriptionResignatureRequest(
    email: string,
    investorName: string,
    remarks: string,
    options?: MailScheduleOptions,
  ) {
    await this.dispatchOrEnqueue(
      'mail.subscription-resignature-investor',
      { email, investorName, remarks },
      options,
    );
  }

  async sendInvestorReminder(
    email: string,
    fullName: string,
    status: string,
    options?: MailScheduleOptions,
  ) {
    await this.dispatchOrEnqueue(
      'mail.investor-reminder',
      { email, fullName, status },
      options,
    );
  }

  async sendReportUploadedNotification(
    email: string,
    investorName: string,
    reportName: string,
    category: string,
    options?: MailScheduleOptions,
  ) {
    await this.dispatchOrEnqueue(
      'mail.report-uploaded-notification',
      { email, investorName, reportName, category },
      options,
    );
  }

  async sendSubscriptionSignatureReminder(
    email: string,
    fullName: string,
    options?: MailScheduleOptions,
  ) {
    await this.dispatchOrEnqueue(
      'mail.subscription-signature-reminder',
      { email, fullName },
      options,
    );
  }

  async sendBrokerNdaSignedCopy(params: {
    email: string;
    fullName: string;
    fileName: string;
    pdf: Buffer;
  }) {
    const safeName = params.fullName?.trim() || 'Broker';
    const html = `
      <div style="font-family: sans-serif; max-width: 600px; margin: auto; padding: 20px; border: 1px solid #eee; border-radius: 10px;">
        <h2 style="color: #0f172a; text-align: center;">Signed NDA Copy</h2>
        <p style="color: #64748b;">Dear ${this.escapeHtml(safeName)},</p>
        <p style="color: #64748b;">Your Non-Disclosure Agreement has been signed successfully. A copy of the signed document is attached for your records.</p>
        <p style="color: #64748b; font-size: 13px;">Please keep this document confidential.</p>
        <hr style="border: 0; border-top: 1px solid #eee; margin: 20px 0;" />
        <p style="text-align: center; font-size: 10px; color: #cbd5e1;">&copy; ${new Date().getFullYear()} Aurus.</p>
      </div>
    `;

    await this.sendMail(
      {
        to: params.email,
        subject: 'Your signed Aurus NDA',
        html,
        text: this.htmlToText(html),
        attachments: [
          {
            filename: params.fileName,
            content: params.pdf,
            contentType: 'application/pdf',
          },
        ],
        headers: this.getTransactionalHeaders(),
      },
      `Signed broker NDA copy sent to ${params.email}`,
      `Failed to send signed broker NDA copy to ${params.email}`,
    );
  }

  async sendKycDocumentUploadedNotification(
    solicitorEmail: string,
    solicitorName: string,
    investorName: string,
    investorEmail: string,
    fileName: string,
    options?: MailScheduleOptions,
  ) {
    await this.dispatchOrEnqueue(
      'mail.kyc-document-uploaded',
      { solicitorEmail, solicitorName, investorName, investorEmail, fileName },
      options,
    );
  }

  async sendKycResendRequest(
    email: string,
    investorName: string,
    remarks: string,
    options?: MailScheduleOptions,
  ) {
    await this.dispatchOrEnqueue(
      'mail.kyc-resend-request',
      { email, investorName, remarks },
      options,
    );
  }

  async sendFundsTransferRequest(
    email: string,
    fullName: string,
    options?: MailScheduleOptions,
  ) {
    await this.dispatchOrEnqueue(
      'mail.funds-transfer-request',
      { email, fullName },
      options,
    );
  }

  async sendKycSubmissionCompletedAdminNotification(
    email: string,
    investorName: string,
    investorEmail: string,
    investorId: string,
    options?: MailScheduleOptions,
  ) {
    await this.dispatchOrEnqueue(
      'mail.kyc-submission-completed-admin',
      { email, investorName, investorEmail, investorId },
      options,
    );
  }

  async sendFundsTransferAdminNotification(
    email: string,
    investorName: string,
    investorEmail: string,
    investorId: string,
    options?: MailScheduleOptions,
  ) {
    await this.dispatchOrEnqueue(
      'mail.funds-transfer-admin',
      { email, investorName, investorEmail, investorId },
      options,
    );
  }

  async sendTemplateTestEmail(templateKey: string, toEmail: string) {
    if (!isMailTemplateKey(templateKey)) {
      throw new Error(`Unsupported mail template key: ${templateKey}`);
    }

    const appUrl =
      this.configService.get('APP_URL') ||
      this.configService.get('FRONTEND_URL', 'http://localhost:5173');
    const definition = MAIL_TEMPLATE_DEFINITION_MAP[templateKey];
    const baseVariables = {
      ...definition.sampleVariables,
      appUrl,
      email: toEmail,
      investorEmail: toEmail,
      solicitorEmail: toEmail,
      year: String(new Date().getFullYear()),
    };

    const composed = await this.composeTemplateMail({
      key: templateKey,
      toEmail,
      variables: baseVariables,
      bypassDisabledCheck: true,
    });

    if (!composed) {
      throw new Error(`Template "${templateKey}" is disabled.`);
    }

    await this.sendMail(
      composed,
      `Mail template test sent to ${toEmail} for key=${templateKey}`,
      `Failed to send mail template test to ${toEmail} for key=${templateKey}`,
    );
  }

  async listTemplateConfigs(): Promise<MailTemplateAdminView[]> {
    const delegate = this.getMailTemplateConfigDelegate();
    const overrides = delegate
      ? await delegate.findMany({
          where: {
            key: { in: MAIL_TEMPLATE_DEFINITIONS.map((item) => item.key) },
          },
        })
      : [];

    const overridesByKey = new Map<string, any>(
      overrides.map((item: any) => [item.key, item]),
    );
    return MAIL_TEMPLATE_DEFINITIONS.map((definition) =>
      this.toAdminTemplateView(
        definition.key,
        overridesByKey.get(definition.key) || null,
      ),
    );
  }

  async getTemplateConfig(templateKey: string): Promise<MailTemplateAdminView> {
    const key = this.ensureTemplateKey(templateKey);
    const delegate = this.getMailTemplateConfigDelegate();
    const override = delegate
      ? await delegate.findUnique({ where: { key } })
      : null;
    return this.toAdminTemplateView(key, override);
  }

  async updateTemplateConfig(
    templateKey: string,
    input: MailTemplateUpdateInput,
  ): Promise<MailTemplateAdminView> {
    const key = this.ensureTemplateKey(templateKey);
    const delegate = this.ensureMailTemplateConfigDelegate();
    const definition = MAIL_TEMPLATE_DEFINITION_MAP[key];
    const existing = await delegate.findUnique({ where: { key } });

    const subject = this.resolveTextValue(
      input.subject,
      existing?.subject || definition.subject,
    );
    const htmlBody = this.resolveTextValue(
      input.htmlBody,
      existing?.htmlBody || definition.htmlBody,
    );
    const fromName = this.resolveNameValue(
      input.fromName,
      existing?.fromName ?? definition.fromName,
    );
    const isEnabled =
      typeof input.isEnabled === 'boolean'
        ? input.isEnabled
        : (existing?.isEnabled ?? true);

    const attachments = Array.isArray(input.attachments)
      ? (input.attachments as any)
      : (existing?.attachments ?? undefined);

    const saved = await delegate.upsert({
      where: { key },
      create: {
        key,
        subject,
        htmlBody,
        fromName,
        isEnabled,
        attachments: attachments ?? undefined,
        updatedByUserId: input.updatedByUserId || null,
      },
      update: {
        subject,
        htmlBody,
        fromName,
        isEnabled,
        attachments: attachments ?? undefined,
        updatedByUserId: input.updatedByUserId || null,
      },
    });

    return this.toAdminTemplateView(key, saved);
  }

  async resetTemplateConfig(
    templateKey: string,
  ): Promise<MailTemplateAdminView> {
    const key = this.ensureTemplateKey(templateKey);
    const delegate = this.ensureMailTemplateConfigDelegate();
    await delegate.deleteMany({ where: { key } });
    return this.toAdminTemplateView(key, null);
  }

  private async initializeQueue() {
    try {
      const queueName = this.getQueueName();
      const queuePrefix =
        this.configService.get<string>('MAIL_QUEUE_PREFIX') || 'aurus';
      const queueConcurrency = this.getNumberConfig(
        'MAIL_QUEUE_CONCURRENCY',
        5,
      );
      const producerConnection = this.createRedisConnectionOptions(false);
      const workerConnection = this.createRedisConnectionOptions(true);

      this.queue = new Queue<MailJobData>(queueName, {
        connection: producerConnection,
        prefix: queuePrefix,
        defaultJobOptions: this.getDefaultJobOptions(),
      });

      this.worker = new Worker<MailJobData, void, MailJobName>(
        queueName,
        async (job) => this.processMailJob(job),
        {
          connection: workerConnection,
          concurrency: queueConcurrency,
          prefix: queuePrefix,
        },
      );

      this.queueEvents = new QueueEvents(queueName, {
        connection: workerConnection,
        prefix: queuePrefix,
      });

      this.queueEvents.on('failed', ({ jobId, failedReason }) => {
        this.logger.error(
          `Mail queue job failed: id=${jobId ?? 'unknown'} reason=${failedReason}`,
        );
      });

      this.queueEvents.on('completed', ({ jobId }) => {
        this.logger.debug(`Mail queue job completed: id=${jobId ?? 'unknown'}`);
      });

      this.worker.on('error', (error) => {
        this.logger.error(`Mail worker error: ${error.message}`, error.stack);
      });

      await Promise.all([
        this.queue.waitUntilReady(),
        this.worker.waitUntilReady(),
        this.queueEvents.waitUntilReady(),
      ]);
      this.queueEnabled = true;
      this.logger.log(
        `Mail queue initialized successfully using BullMQ queue "${queueName}"`,
      );
    } catch (error: any) {
      this.queueEnabled = false;
      this.logger.error(
        `Failed to initialize BullMQ mail queue. Falling back to direct send mode. Reason: ${error?.message || error}`,
        error?.stack,
      );
    }
  }

  private async dispatchOrEnqueue(
    jobName: MailJobName,
    data: MailJobData,
    options?: MailScheduleOptions,
  ) {
    const requestedDelayMs = this.getDelayMs(options);
    const hasScheduling = requestedDelayMs > 0;

    if (this.queueEnabled && this.queue) {
      await this.queue.add(
        jobName,
        data,
        this.buildQueueAddOptions(options, requestedDelayMs),
      );
      return;
    }

    if (hasScheduling) {
      throw new Error(
        'Scheduled mails require Redis/BullMQ queue connectivity.',
      );
    }

    this.logger.warn(
      `Mail queue unavailable, sending directly for job "${jobName}"`,
    );
    await this.processMailPayload(jobName, data);
  }

  private buildQueueAddOptions(
    options: MailScheduleOptions | undefined,
    delayMs: number,
  ): JobsOptions {
    return {
      delay: delayMs,
      jobId: options?.jobId,
      priority: options?.priority,
    };
  }

  private getDefaultJobOptions(): JobsOptions {
    const attempts = this.getNumberConfig('MAIL_QUEUE_ATTEMPTS', 5);
    const backoffDelay = this.getNumberConfig('MAIL_QUEUE_BACKOFF_MS', 10_000);
    const removeOnCompleteAge = this.getNumberConfig(
      'MAIL_QUEUE_COMPLETE_TTL_SECONDS',
      86_400,
    );
    const removeOnFailAge = this.getNumberConfig(
      'MAIL_QUEUE_FAIL_TTL_SECONDS',
      604_800,
    );

    return {
      attempts,
      backoff: { type: 'exponential', delay: backoffDelay },
      removeOnComplete: { age: removeOnCompleteAge, count: 1000 },
      removeOnFail: { age: removeOnFailAge, count: 5000 },
    };
  }

  private getDelayMs(options?: MailScheduleOptions): number {
    if (typeof options?.delayMs === 'number' && options.delayMs > 0) {
      return options.delayMs;
    }

    if (!options?.sendAt) {
      return 0;
    }

    const scheduledAt = new Date(options.sendAt).getTime();
    if (!Number.isFinite(scheduledAt)) {
      throw new Error('Invalid sendAt date for scheduled mail job.');
    }

    return Math.max(0, scheduledAt - Date.now());
  }

  private getQueueName(): string {
    return this.configService.get<string>('MAIL_QUEUE_NAME') || 'mail';
  }

  private createRedisConnectionOptions(
    isWorkerConnection: boolean,
  ): MailQueueConnectionConfig {
    const redisUrl = this.configService.get<string>('REDIS_URL') || undefined;

    return {
      host: this.configService.get<string>('REDIS_HOST') || '127.0.0.1',
      port: this.getNumberConfig('REDIS_PORT', 6379),
      db: this.getNumberConfig('REDIS_DB', 0),
      username: this.configService.get<string>('REDIS_USERNAME') || undefined,
      password: this.configService.get<string>('REDIS_PASSWORD') || undefined,
      maxRetriesPerRequest: isWorkerConnection ? null : 20,
      enableReadyCheck: true,
      url: redisUrl,
    };
  }

  private async processMailJob(job: Job<MailJobData, void, MailJobName>) {
    await this.processMailPayload(job.name, job.data);
  }

  private async processMailPayload(jobName: MailJobName, data: MailJobData) {
    switch (jobName) {
      case 'mail.two-factor-code':
        await this.deliverTwoFactorCode(
          data as { email: string; code: string },
        );
        return;
      case 'mail.password-reset':
        await this.deliverPasswordReset(
          data as { email: string; fullName: string; resetUrl: string },
        );
        return;
      case 'mail.investor-invitation':
        await this.deliverTrackedInvestorInvitation(
          data as {
            email: string;
            fullName: string;
            setupUrl: string;
            invitationDelivery?: InvitationDeliveryTarget;
          },
        );
        return;
      case 'mail.investor-onboarding-documents':
        await this.deliverInvestorOnboardingDocuments(
          data as { email: string; fullName: string; sendAttachments: boolean },
        );
        return;
      case 'mail.kyc-requested':
        await this.deliverKycRequestedNotification(
          data as { email: string; fullName: string },
        );
        return;
      case 'mail.kyc-final-approval-admin':
        await this.deliverKycFinalApprovalAdminNotification(
          data as {
            email: string;
            investorName: string;
            investorEmail: string;
            investorId: string;
          },
        );
        return;
      case 'mail.onboarding-step-investor':
        await this.deliverOnboardingInvestorUpdateEmail(
          data as {
            investorEmail: string;
            investorName: string;
            fromStatus: string;
            toStatus: string;
          },
        );
        return;
      case 'mail.onboarding-step-solicitor':
        await this.deliverOnboardingSolicitorUpdateEmail(
          data as {
            solicitorEmail: string;
            investorEmail: string;
            investorName: string;
            fromStatus: string;
            toStatus: string;
          },
        );
        return;
      case 'mail.engagement-signing-request-solicitor':
        await this.deliverEngagementSigningRequestToSolicitor(
          data as {
            solicitorEmail: string;
            solicitorName: string;
            investorName: string;
            signatoryName?: string;
          },
        );
        return;
      case 'mail.subscription-signing-request':
        await this.deliverSubscriptionSigningRequest(
          data as { email: string; fullName: string; signingUrl: string },
        );
        return;
      case 'mail.subscription-review-solicitor':
        await this.deliverSubscriptionReviewRequest(
          data as {
            solicitorEmail: string;
            solicitorName: string;
            investorName: string;
          },
        );
        return;
      case 'mail.investor-reminder':
        await this.deliverInvestorReminder(
          data as { email: string; fullName: string; status: string },
        );
        return;
      case 'mail.report-uploaded-notification':
        await this.deliverReportUploadedNotification(
          data as {
            email: string;
            investorName: string;
            reportName: string;
            category: string;
          },
        );
        return;
      case 'mail.staff-invitation':
        await this.deliverTrackedStaffInvitation(
          data as {
            email: string;
            fullName: string;
            role: string;
            setupUrl: string;
            invitationDelivery?: InvitationDeliveryTarget;
          },
        );
        return;
      case 'mail.kyc-document-uploaded':
        await this.deliverKycDocumentUploadedNotification(
          data as {
            solicitorEmail: string;
            solicitorName: string;
            investorName: string;
            investorEmail: string;
            fileName: string;
          },
        );
        return;
      case 'mail.funds-transfer-request':
        await this.deliverFundsTransferRequest(
          data as { email: string; fullName: string },
        );
        return;
      case 'mail.subscription-resignature-investor':
        await this.deliverSubscriptionResignatureRequest(
          data as { email: string; investorName: string; remarks: string },
        );
        return;
      case 'mail.kyc-submission-completed-admin':
        await this.deliverKycSubmissionCompletedAdminNotification(
          data as {
            email: string;
            investorName: string;
            investorEmail: string;
            investorId: string;
          },
        );
        return;
      case 'mail.funds-transfer-admin':
        await this.deliverFundsTransferAdminNotification(
          data as {
            email: string;
            investorName: string;
            investorEmail: string;
            investorId: string;
          },
        );
        return;
      case 'mail.subscription-countersign-request-admin':
        await this.deliverSubscriptionCountersignRequestAdmin(
          data as {
            email: string;
            investorName: string;
            investorId: string;
          },
        );
        return;
      case 'mail.subscription-signature-reminder':
        await this.deliverSubscriptionSignatureReminder(
          data as { email: string; fullName: string },
        );
        return;
      case 'mail.solicitor-fee-default-updated':
        await this.deliverSolicitorFeeDefaultUpdated(
          data as {
            email: string;
            solicitorName: string;
            amountLabel: string;
            updatedByName: string;
            updatedAt: string;
          },
        );
        return;
      case 'mail.solicitor-fee-payment-received':
        await this.deliverSolicitorFeePaymentReceivedNotification(
          data as {
            email: string;
            recipientName: string;
            investorName: string;
            investorEmail: string;
            amountLabel: string;
            paidAt: string;
            stripeCheckoutSessionId?: string | null;
            stripePaymentIntentId?: string | null;
          },
        );
        return;
      default:
        throw new Error(`Unhandled mail job type "${jobName}"`);
    }
  }

  async deliverSolicitorFeeDefaultUpdated(data: {
    email: string;
    solicitorName: string;
    amountLabel: string;
    updatedByName: string;
    updatedAt: string;
  }) {
    const appUrl =
      this.configService.get('APP_URL') ||
      this.configService.get('FRONTEND_URL', 'http://localhost:5173');
    const changedAt = new Date(data.updatedAt);
    const formattedDate = Number.isNaN(changedAt.getTime())
      ? data.updatedAt
      : new Intl.DateTimeFormat('en-GB', {
          dateStyle: 'medium',
          timeStyle: 'short',
          timeZone: 'Europe/London',
        }).format(changedAt);

    await this.sendMail(
      {
        to: data.email,
        subject: 'Solicitor fee default updated',
        text:
          `Dear ${data.solicitorName || 'Solicitor'},\n\n` +
          `${data.updatedByName || 'Super Admin'} has updated the platform default solicitor fee to ${data.amountLabel}.\n\n` +
          `Updated: ${formattedDate}\n\n` +
          `This default is applied to newly created investors unless a staff member overrides it during investor setup. Existing investors keep their stored fee unless edited before payment succeeds.\n\n` +
          `Open the platform: ${appUrl}\n\n` +
          `Best regards,\nAurus`,
        html: `
          <div style="font-family: Inter, Arial, sans-serif; color: #0f172a; line-height: 1.6;">
            <p>Dear ${data.solicitorName || 'Solicitor'},</p>
            <p><strong>${data.updatedByName || 'Super Admin'}</strong> has updated the platform default solicitor fee.</p>
            <div style="margin: 20px 0; padding: 18px; border: 1px solid #e2e8f0; border-radius: 12px; background: #f8fafc;">
              <p style="margin: 0; color: #475569; font-size: 13px;">New default solicitor fee</p>
              <p style="margin: 4px 0 0; font-size: 26px; font-weight: 700;">${data.amountLabel}</p>
            </div>
            <p style="margin: 0 0 12px;"><strong>Updated:</strong> ${formattedDate}</p>
            <p>This default is applied to newly created investors unless a staff member overrides it during investor setup. Existing investors keep their stored fee unless edited before payment succeeds.</p>
            <p>
              <a href="${appUrl}" style="display: inline-block; padding: 10px 14px; border-radius: 8px; background: #0f172a; color: #ffffff; text-decoration: none;">
                Open platform
              </a>
            </p>
            <p>Best regards,<br />Aurus</p>
          </div>
        `,
      },
      `Solicitor fee default update email sent to ${data.email}`,
      `Failed to send solicitor fee default update email to ${data.email}`,
    );
  }

  async deliverSolicitorFeePaymentReceivedNotification(data: {
    email: string;
    recipientName: string;
    investorName: string;
    investorEmail: string;
    amountLabel: string;
    paidAt: string;
    stripeCheckoutSessionId?: string | null;
    stripePaymentIntentId?: string | null;
    invoicePdfUrl?: string | null;
  }) {
    const appUrl =
      this.configService.get('APP_URL') ||
      this.configService.get('FRONTEND_URL', 'http://localhost:5173');
    const paidAt = new Date(data.paidAt);
    const formattedPaidAt = Number.isNaN(paidAt.getTime())
      ? data.paidAt
      : new Intl.DateTimeFormat('en-GB', {
          dateStyle: 'medium',
          timeStyle: 'short',
          timeZone: 'Europe/London',
        }).format(paidAt);
    const sessionLine = data.stripeCheckoutSessionId
      ? `Stripe checkout session: ${data.stripeCheckoutSessionId}\n`
      : '';
    const intentLine = data.stripePaymentIntentId
      ? `Stripe payment intent: ${data.stripePaymentIntentId}\n`
      : '';

    const mailOptions: nodemailer.SendMailOptions = {
      to: data.email,
      subject: 'Solicitor fee payment received',
      text:
        `Dear ${data.recipientName || 'Team'},\n\n` +
        `A solicitor fee payment has been completed successfully in Stripe.\n\n` +
        `Investor: ${data.investorName}\n` +
        `Investor email: ${data.investorEmail}\n` +
        `Amount received: ${data.amountLabel}\n` +
        `Paid at: ${formattedPaidAt}\n` +
        sessionLine +
        intentLine +
        `\nThe investor has been moved to KYC pending where applicable.\n\n` +
        `Open the platform: ${appUrl}\n\n` +
        `Best regards,\nAurus`,
      html: `
        <div style="font-family: Inter, Arial, sans-serif; color: #0f172a; line-height: 1.6;">
          <p>Dear ${data.recipientName || 'Team'},</p>
          <p>A solicitor fee payment has been completed successfully in Stripe.</p>
          <div style="margin: 20px 0; padding: 18px; border: 1px solid #dbeafe; border-radius: 12px; background: #f8fafc;">
            <p style="margin: 0; color: #475569; font-size: 13px;">Amount received</p>
            <p style="margin: 4px 0 0; font-size: 26px; font-weight: 700;">${data.amountLabel}</p>
          </div>
          <p style="margin: 0 0 8px;"><strong>Investor:</strong> ${data.investorName}</p>
          <p style="margin: 0 0 8px;"><strong>Investor email:</strong> ${data.investorEmail}</p>
          <p style="margin: 0 0 8px;"><strong>Paid at:</strong> ${formattedPaidAt}</p>
          ${
            data.stripeCheckoutSessionId
              ? `<p style="margin: 0 0 8px;"><strong>Stripe checkout session:</strong> ${data.stripeCheckoutSessionId}</p>`
              : ''
          }
          ${
            data.stripePaymentIntentId
              ? `<p style="margin: 0 0 8px;"><strong>Stripe payment intent:</strong> ${data.stripePaymentIntentId}</p>`
              : ''
          }
          <p>The investor has been moved to KYC pending where applicable.</p>
          <p>
            <a href="${appUrl}" style="display: inline-block; padding: 10px 14px; border-radius: 8px; background: #0f172a; color: #ffffff; text-decoration: none;">
              Open platform
            </a>
          </p>
          <p>Best regards,<br />Aurus</p>
        </div>
      `,
    };

    if (data.invoicePdfUrl) {
      mailOptions.attachments = [
        {
          filename: `solicitor-fee-invoice-${data.investorName.replace(/\s+/g, '-').toLowerCase()}.pdf`,
          path: data.invoicePdfUrl,
          contentType: 'application/pdf',
        },
      ];
    }

    await this.sendMail(
      mailOptions,
      `Solicitor fee payment received email sent to ${data.email}`,
      `Failed to send solicitor fee payment received email to ${data.email}`,
    );
  }

  async deliverFundsTransferRequest(data: { email: string; fullName: string }) {
    // Basic email implementation
    await this.sendMail(
      {
        to: data.email,
        subject: 'Action Required: Funds Transfer',
        text: `Dear ${data.fullName},\n\nPlease transfer the subscription funds to complete your investment.\n\nBest regards,\nThe Team`,
        html: `<p>Dear ${data.fullName},</p><p>Please transfer the subscription funds to complete your investment.</p><p>Best regards,<br>The Team</p>`,
      },
      `Funds transfer request sent to ${data.email}`,
      `Failed to send funds transfer request to ${data.email}`,
    );
  }

  async sendSignedDocumentToInvestor(data: {
    email: string;
    fullName: string;
    docType: 'ENGAGEMENT' | 'SUBSCRIPTION';
    signedPdfBuffer: Buffer;
    fileName: string;
  }) {
    const isEngagement = data.docType === 'ENGAGEMENT';
    const docTitle = isEngagement ? "Solicitor's Engagement Letter" : 'Subscription Pack';
    const subject = `Your Signed ${docTitle} - Aurus Impact Capital`;

    const mailOptions: nodemailer.SendMailOptions = {
      to: data.email,
      subject,
      text:
        `Dear ${data.fullName},\n\n` +
        `Thank you for completing your signature.\n\n` +
        `Please find attached a copy of your signed ${docTitle} for your information and records.\n\n` +
        `Kind regards,\n` +
        `Aurus Impact Capital`,
      html: `
        <div style="font-family: Inter, Arial, sans-serif; color: #0f172a; line-height: 1.6;">
          <p>Dear ${data.fullName},</p>
          <p>Thank you for completing your signature.</p>
          <p>Please find attached a copy of your signed <strong>${docTitle}</strong> for your information and records.</p>
          <p style="margin-top: 24px;">Kind regards,<br /><strong>Aurus Impact Capital</strong></p>
        </div>
      `,
      attachments: [
        {
          filename: data.fileName,
          content: data.signedPdfBuffer,
          contentType: 'application/pdf',
        },
      ],
    };

    await this.sendMail(
      mailOptions,
      `Signed ${data.docType} document email sent to ${data.email}`,
      `Failed to send signed ${data.docType} document email to ${data.email}`,
    );
  }

  async deliverKycSubmissionCompletedAdminNotification(data: {
    email: string;
    investorName: string;
    investorEmail: string;
    investorId: string;
  }) {
    const appUrl =
      this.configService.get('APP_URL') ||
      this.configService.get('FRONTEND_URL', 'http://localhost:5173');

    const composed = await this.composeTemplateMail({
      key: 'kyc-submission-completed-admin',
      toEmail: data.email,
      variables: {
        investorName: data.investorName,
        investorEmail: data.investorEmail,
        investorId: data.investorId,
        appUrl,
        year: String(new Date().getFullYear()),
      },
    });

    if (composed) {
      await this.sendMail(
        composed,
        `Admin KYC completion notification sent to ${data.email} for investor ${data.investorName}`,
        `Failed to send admin KYC completion notification to ${data.email}`,
      );
    }
  }

  async deliverFundsTransferAdminNotification(data: {
    email: string;
    investorName: string;
    investorEmail: string;
    investorId: string;
  }) {
    const appUrl =
      this.configService.get('APP_URL') ||
      this.configService.get('FRONTEND_URL', 'http://localhost:5173');

    const composed = await this.composeTemplateMail({
      key: 'funds-transfer-admin',
      toEmail: data.email,
      variables: {
        investorName: data.investorName,
        investorEmail: data.investorEmail,
        investorId: data.investorId,
        appUrl,
        year: String(new Date().getFullYear()),
      },
    });

    if (composed) {
      await this.sendMail(
        composed,
        `Admin funds transfer notification sent to ${data.email} for investor ${data.investorName}`,
        `Failed to send admin funds transfer notification to ${data.email}`,
      );
    }
  }

  async deliverSubscriptionCountersignRequestAdmin(data: {
    email: string;
    investorName: string;
    investorId: string;
  }) {
    const appUrl =
      this.configService.get('APP_URL') ||
      this.configService.get('FRONTEND_URL', 'http://localhost:5173');

    const composed = await this.composeTemplateMail({
      key: 'subscription-countersign-request-admin',
      toEmail: data.email,
      variables: {
        investorName: data.investorName,
        investorId: data.investorId,
        appUrl,
        year: String(new Date().getFullYear()),
      },
    });

    if (composed) {
      await this.sendMail(
        composed,
        `Admin countersign request sent to ${data.email} for investor ${data.investorName}`,
        `Failed to send admin countersign request to ${data.email}`,
      );
    }
  }

  private async sendMail(
    mailOptions: nodemailer.SendMailOptions,
    successLog: string,
    errorLog: string,
  ) {
    try {
      const preparedOptions = this.prepareMailOptions(mailOptions);

      if (this.provider === 'RESEND') {
        await this.sendWithResend(preparedOptions);
      } else {
        await this.sendWithSmtp(preparedOptions);
      }

      this.logger.log(successLog);
    } catch (error: any) {
      this.logger.error(errorLog, error?.stack);
      throw error;
    }
  }

  private async sendWithSmtp(mailOptions: nodemailer.SendMailOptions) {
    if (!this.transporter) {
      throw new Error('SMTP transporter is not configured.');
    }

    await this.transporter.sendMail(mailOptions);
  }

  private async sendWithResend(mailOptions: nodemailer.SendMailOptions) {
    if (!this.resendClient) {
      throw new Error('Resend client is not configured.');
    }

    const payload = await this.toResendEmailOptions(mailOptions);
    const result = await this.resendClient.emails.send(payload);

    if (result.error) {
      throw new Error(
        `Resend email failed: ${result.error.name}: ${result.error.message}`,
      );
    }
  }

  private async toResendEmailOptions(
    mailOptions: nodemailer.SendMailOptions,
  ): Promise<CreateEmailOptions> {
    const from = this.stringifyAddressHeader(mailOptions.from);
    const to = this.normalizeAddressList(mailOptions.to);
    const subject = this.stringifyMailValue(mailOptions.subject);
    const html =
      typeof mailOptions.html === 'string' ? mailOptions.html : undefined;
    const text =
      typeof mailOptions.text === 'string' ? mailOptions.text : undefined;

    if (!from) {
      throw new Error('A sender address is required to send mail with Resend.');
    }

    if (to.length === 0) {
      throw new Error('At least one recipient is required to send mail.');
    }

    if (!subject) {
      throw new Error('A subject is required to send mail with Resend.');
    }

    if (!html && !text) {
      throw new Error('HTML or text content is required for Resend email.');
    }

    const payload: CreateEmailOptions = {
      from,
      to,
      subject,
      ...(html ? { html } : { text: text || '' }),
      ...(html && text ? { text } : {}),
    };

    const cc = this.normalizeAddressList(mailOptions.cc);
    if (cc.length > 0) {
      payload.cc = cc;
    }

    const bcc = this.normalizeAddressList(mailOptions.bcc);
    if (bcc.length > 0) {
      payload.bcc = bcc;
    }

    const replyTo = this.normalizeAddressList(mailOptions.replyTo);
    if (replyTo.length > 0) {
      payload.replyTo = replyTo;
    }

    const headers = this.normalizeHeaders(mailOptions.headers);
    if (headers) {
      payload.headers = headers;
    }

    const attachments = await this.normalizeResendAttachments(
      mailOptions.attachments,
    );
    if (attachments.length > 0) {
      payload.attachments = attachments;
    }

    return payload;
  }

  private prepareMailOptions(
    mailOptions: nodemailer.SendMailOptions,
  ): nodemailer.SendMailOptions {
    const preparedOptions: nodemailer.SendMailOptions = { ...mailOptions };

    if (!preparedOptions.from) {
      preparedOptions.from = this.formatFromHeader(
        this.configService.get<string>('MAIL_FROM_NAME') || 'Aurus',
        this.getConfiguredFromAddress(),
      );
    }

    if (!preparedOptions.replyTo) {
      const replyTo = this.getConfiguredReplyTo();
      if (replyTo) {
        preparedOptions.replyTo = replyTo;
      }
    }

    if (!preparedOptions.text && typeof preparedOptions.html === 'string') {
      preparedOptions.text = this.htmlToText(preparedOptions.html);
    }

    return preparedOptions;
  }

  private async getInvestorInvitationAttachments(): Promise<
    NonNullable<nodemailer.SendMailOptions['attachments']>
  > {
    const documentsDir = await this.resolveOnboardingDocumentsDir();

    try {
      const entries = await fs.readdir(documentsDir, { withFileTypes: true });
      const attachments = entries
        .filter(
          (entry) =>
            entry.isFile() && extname(entry.name).toLowerCase() === '.pdf',
        )
        .sort((left, right) => left.name.localeCompare(right.name))
        .map((entry) => ({
          filename: entry.name,
          path: resolve(documentsDir, entry.name),
          contentType: 'application/pdf',
        }));

      if (attachments.length > 0) {
        this.logger.log(
          `Found ${attachments.length} onboarding document(s) in: ${documentsDir}`,
        );
      } else {
        this.logger.warn(
          `No .pdf onboarding documents found in resolved directory: ${documentsDir}`,
        );
      }

      return attachments;
    } catch (error: any) {
      if (error?.code === 'ENOENT') {
        this.logger.warn(
          `Onboarding documents directory not found at ${documentsDir}; onboarding document email will be sent without attachments.`,
        );
      } else {
        this.logger.warn(
          `Unable to load onboarding document attachments from ${documentsDir}: ${error?.message || error}`,
        );
      }

      return [];
    }
  }

  private async resolveOnboardingDocumentsDir(): Promise<string> {
    const configuredDir = this.configService
      .get<string>('ONBOARDING_DOCUMENTS_DIR')
      ?.trim();

    if (configuredDir) {
      return configuredDir;
    }

    const possiblePaths = [
      resolve(process.cwd(), 'apps', 'api', 'Onboarding Documents'),
      resolve(process.cwd(), 'Onboarding Documents'),
      // Add fallback for common dev/dist structures
      resolve(__dirname, '..', '..', 'Onboarding Documents'),
    ];

    for (const path of possiblePaths) {
      try {
        await fs.access(path);
        const stats = await fs.stat(path);
        if (stats.isDirectory()) {
          return path;
        }
      } catch {
        continue;
      }
    }

    // Default to the most likely monorepo root path
    return possiblePaths[0];
  }

  private getMailTemplateConfigDelegate(): {
    findMany: (params: any) => Promise<any[]>;
    findUnique: (params: any) => Promise<any | null>;
    upsert: (params: any) => Promise<any>;
    deleteMany: (params: any) => Promise<any>;
  } | null {
    const prisma = this.prismaService as any;
    return prisma?.mailTemplateConfig || null;
  }

  private ensureMailTemplateConfigDelegate() {
    const delegate = this.getMailTemplateConfigDelegate();
    if (!delegate) {
      throw new Error(
        'MailTemplateConfig delegate is unavailable on Prisma client. Run prisma generate and restart the API.',
      );
    }
    return delegate;
  }

  private ensureTemplateKey(templateKey: string): MailTemplateKey {
    if (!isMailTemplateKey(templateKey)) {
      throw new Error(`Unsupported mail template key: ${templateKey}`);
    }
    return templateKey;
  }

  private resolveTextValue(
    inputValue: string | undefined,
    fallback: string,
  ): string {
    if (typeof inputValue !== 'string') {
      return fallback;
    }
    const trimmed = inputValue.trim();
    return trimmed.length > 0 ? trimmed : fallback;
  }

  private resolveNameValue(
    inputValue: string | null | undefined,
    fallback: string,
  ): string | null {
    if (inputValue === null) {
      return null;
    }
    if (typeof inputValue !== 'string') {
      const normalizedFallback = fallback.trim();
      return normalizedFallback.length > 0 ? normalizedFallback : null;
    }
    const trimmed = inputValue.trim();
    return trimmed.length > 0 ? trimmed : null;
  }

  private toAdminTemplateView(
    key: MailTemplateKey,
    override: {
      key: string;
      subject: string;
      htmlBody: string;
      fromName: string | null;
      isEnabled: boolean;
      attachments?: any;
      updatedByUserId: string | null;
      updatedAt: Date;
    } | null,
  ): MailTemplateAdminView {
    const definition = MAIL_TEMPLATE_DEFINITION_MAP[key];
    const subject = (override?.subject || definition.subject).trim();
    const htmlBody = (override?.htmlBody || definition.htmlBody).trim();
    const fromName = (override?.fromName || definition.fromName).trim();
    const isEnabled = override?.isEnabled ?? true;

    const attachments: TemplateAttachment[] = Array.isArray(override?.attachments)
      ? (override!.attachments as TemplateAttachment[])
      : [];

    const isCustomized =
      Boolean(override) &&
      (subject !== definition.subject.trim() ||
        htmlBody !== definition.htmlBody.trim() ||
        fromName !== definition.fromName.trim() ||
        isEnabled !== true ||
        attachments.length > 0);

    return {
      key,
      label: definition.label,
      description: definition.description,
      sampleVariables: definition.sampleVariables,
      subject,
      htmlBody,
      fromName,
      isEnabled,
      attachments,
      defaultSubject: definition.subject.trim(),
      defaultHtmlBody: definition.htmlBody.trim(),
      defaultFromName: definition.fromName.trim(),
      isCustomized,
      updatedAt: override?.updatedAt || null,
      updatedByUserId: override?.updatedByUserId || null,
    };
  }

  private interpolateTemplate(
    template: string,
    variables: Record<string, string>,
  ) {
    return template.replace(/{{\s*([a-zA-Z0-9_]+)\s*}}/g, (_match, key) => {
      if (!Object.prototype.hasOwnProperty.call(variables, key)) {
        return '';
      }
      return String(variables[key] ?? '');
    });
  }

  private async composeTemplateMail(params: {
    key: MailTemplateKey;
    toEmail: string;
    variables: Record<string, string>;
    bypassDisabledCheck?: boolean;
    options?: TemplateMailOptions;
  }): Promise<nodemailer.SendMailOptions | null> {
    const definition = MAIL_TEMPLATE_DEFINITION_MAP[params.key];
    const variables = {
      ...definition.sampleVariables,
      ...params.variables,
      year: String(new Date().getFullYear()),
    };

    const delegate = this.getMailTemplateConfigDelegate();
    const override = params.options?.useDefaultTemplate
      ? null
      : delegate
        ? await delegate
            .findUnique({ where: { key: params.key } })
            .catch(() => null)
        : null;

    const isEnabled = override?.isEnabled ?? true;
    if (!isEnabled && !params.bypassDisabledCheck) {
      this.logger.warn(
        `Mail template "${params.key}" is disabled. Skipping email to ${params.toEmail}.`,
      );
      return null;
    }

    const fromName = (override?.fromName || definition.fromName).trim();
    const subjectTemplate = (override?.subject || definition.subject).trim();
    const htmlTemplate = (override?.htmlBody || definition.htmlBody).trim();
    const html = this.interpolateTemplate(htmlTemplate, variables);

    const rawAttachments: any[] = Array.isArray(override?.attachments)
      ? (override!.attachments as any[])
      : [];

    const mailAttachments = rawAttachments
      .filter((att) => att && (att.url || att.path))
      .map((att) => ({
        filename: String(att.fileName || att.filename || 'attachment'),
        path: String(att.url || att.path),
        ...(att.mimeType ? { contentType: String(att.mimeType) } : {}),
      }));

    return {
      from: this.formatFromHeader(fromName, this.getConfiguredFromAddress()),
      replyTo: this.getConfiguredReplyTo(),
      to: params.toEmail,
      subject: this.interpolateTemplate(subjectTemplate, variables),
      html,
      text: this.htmlToText(html),
      headers: this.getTransactionalHeaders(),
      ...(mailAttachments.length > 0 ? { attachments: mailAttachments } : {}),
    };
  }

  private getConfiguredFromAddress(): string | null {
    const fromAddress = this.configService.get<string>('MAIL_FROM_ADDRESS');
    if (typeof fromAddress === 'string' && fromAddress.trim().length > 0) {
      return fromAddress.trim();
    }

    const smtpUser = this.configService.get<string>('SMTP_USER');
    if (typeof smtpUser === 'string' && smtpUser.trim().length > 0) {
      return smtpUser.trim();
    }

    return null;
  }

  private resolveMailProvider(): MailProvider {
    const configuredProvider =
      this.configService.get<string>('MAIL_PROVIDER') ||
      this.configService.get<string>('MAIL_TRANSPORT') ||
      'SMTP';
    const normalizedProvider = configuredProvider.trim().toUpperCase();

    if (normalizedProvider === 'SMTP' || normalizedProvider === 'CURRENT') {
      return 'SMTP';
    }

    if (normalizedProvider === 'RESEND') {
      return 'RESEND';
    }

    throw new Error(
      `Unsupported MAIL_PROVIDER "${configuredProvider}". Use SMTP or RESEND.`,
    );
  }

  private getConfiguredReplyTo(): string | undefined {
    const replyTo = this.configService.get<string>('MAIL_REPLY_TO');
    if (typeof replyTo !== 'string') {
      return undefined;
    }

    const normalized = replyTo.trim();
    return normalized.length > 0 ? normalized : undefined;
  }

  private getDkimConfig(): SmtpDkimConfig | undefined {
    const domainName = this.configService
      .get<string>('SMTP_DKIM_DOMAIN')
      ?.trim();
    const keySelector = this.configService
      .get<string>('SMTP_DKIM_SELECTOR')
      ?.trim();
    const privateKey = this.configService
      .get<string>('SMTP_DKIM_PRIVATE_KEY')
      ?.replace(/\\n/g, '\n')
      .trim();

    if (!domainName && !keySelector && !privateKey) {
      return undefined;
    }

    if (!domainName || !keySelector || !privateKey) {
      this.logger.warn(
        'SMTP DKIM configuration is incomplete. Configure SMTP_DKIM_DOMAIN, SMTP_DKIM_SELECTOR, and SMTP_DKIM_PRIVATE_KEY together.',
      );
      return undefined;
    }

    return { domainName, keySelector, privateKey };
  }

  private logMailAuthenticationConfiguration() {
    const fromAddress = this.getConfiguredFromAddress();
    const replyTo = this.getConfiguredReplyTo();

    if (!fromAddress) {
      this.logger.warn(
        'No sender address is configured. Set MAIL_FROM_ADDRESS to an address on the authenticated sending domain.',
      );
    }

    if (!replyTo) {
      this.logger.warn(
        'No reply-to address is configured. Set MAIL_REPLY_TO to a monitored mailbox on the sending domain.',
      );
    }

    if (this.provider === 'RESEND') {
      this.logger.log('Mail provider configured: Resend API.');
      return;
    }

    const dkim = this.getDkimConfig();
    if (!dkim) {
      this.logger.warn(
        'DKIM is not configured in the application. Confirm that the SMTP provider signs mail for the sender domain, or configure SMTP_DKIM_DOMAIN, SMTP_DKIM_SELECTOR, and SMTP_DKIM_PRIVATE_KEY.',
      );
    }
  }

  private formatFromHeader(
    fromName: string | null | undefined,
    fromAddress: string | null,
  ): string | undefined {
    if (!fromAddress) {
      return undefined;
    }

    const normalizedName = typeof fromName === 'string' ? fromName.trim() : '';
    return normalizedName
      ? `"${normalizedName}" <${fromAddress}>`
      : fromAddress;
  }

  private stringifyAddressHeader(
    value: nodemailer.SendMailOptions['from'],
  ): string | undefined {
    if (!value) {
      return undefined;
    }

    if (typeof value === 'string') {
      return value.trim() || undefined;
    }

    if (typeof value === 'object' && 'address' in value) {
      const address = value.address?.trim();
      if (!address) {
        return undefined;
      }

      const name = value.name?.trim();
      return name ? `"${name}" <${address}>` : address;
    }

    return String(value).trim() || undefined;
  }

  private normalizeAddressList(
    value:
      | nodemailer.SendMailOptions['to']
      | nodemailer.SendMailOptions['replyTo'],
  ): string[] {
    if (!value) {
      return [];
    }

    if (typeof value === 'string') {
      return value
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean);
    }

    if (Array.isArray(value)) {
      return value.flatMap((item) => this.normalizeAddressList(item));
    }

    if (typeof value === 'object' && 'address' in value) {
      const address = value.address?.trim();
      if (!address) {
        return [];
      }

      const name = value.name?.trim();
      return [name ? `"${name}" <${address}>` : address];
    }

    return [String(value).trim()].filter(Boolean);
  }

  private stringifyMailValue(value: unknown): string {
    if (typeof value === 'string') {
      return value.trim();
    }

    if (value === null || value === undefined) {
      return '';
    }

    return String(value).trim();
  }

  private normalizeHeaders(
    headers: nodemailer.SendMailOptions['headers'],
  ): Record<string, string> | undefined {
    if (!headers || Array.isArray(headers)) {
      return undefined;
    }

    const normalizedHeaders = Object.entries(headers).reduce<
      Record<string, string>
    >((accumulator, [key, value]) => {
      if (typeof value === 'string') {
        accumulator[key] = value;
      } else if (typeof value === 'number' || typeof value === 'boolean') {
        accumulator[key] = String(value);
      }

      return accumulator;
    }, {});

    return Object.keys(normalizedHeaders).length > 0
      ? normalizedHeaders
      : undefined;
  }

  private async normalizeResendAttachments(
    attachments: nodemailer.SendMailOptions['attachments'],
  ): Promise<ResendAttachment[]> {
    if (!attachments) {
      return [];
    }

    const normalizedAttachments: ResendAttachment[] = [];
    for (const attachment of attachments) {
      if (!attachment) {
        continue;
      }

      const filename = attachment.filename || undefined;
      const contentType = attachment.contentType || undefined;

      if (Buffer.isBuffer(attachment.content)) {
        normalizedAttachments.push({
          filename,
          content: attachment.content,
          contentType,
        });
        continue;
      }

      if (typeof attachment.content === 'string') {
        normalizedAttachments.push({
          filename,
          content: attachment.content,
          contentType,
        });
        continue;
      }

      if (typeof attachment.path === 'string') {
        const pathStr = attachment.path.trim();

        if (
          this.mailAssetsService &&
          (pathStr.includes('mail-assets/') || pathStr.includes('/mail/assets/'))
        ) {
          try {
            const keyMatch = pathStr.match(/(mail-assets\/[^\s?#]+)/);
            if (keyMatch?.[1]) {
              const storageKey = keyMatch[1];
              const assetData =
                await this.mailAssetsService.readAssetByStorageKey(storageKey);
              normalizedAttachments.push({
                filename:
                  filename ||
                  storageKey.split('/').pop()?.split('?')[0] ||
                  'attachment',
                content: assetData.buffer,
                contentType: contentType || assetData.contentType,
              });
              continue;
            }
          } catch (s3Error: any) {
            this.logger.warn(
              `Failed to read attachment storage key from S3 via MailAssetsService for ${pathStr}: ${s3Error?.message || s3Error}`,
            );
          }
        }

        if (pathStr.startsWith('http://') || pathStr.startsWith('https://')) {
          try {
            const res = await fetch(pathStr);
            if (!res.ok) {
              throw new Error(`HTTP ${res.status} ${res.statusText}`);
            }
            const arrayBuffer = await res.arrayBuffer();
            normalizedAttachments.push({
              filename:
                filename ||
                pathStr.split('/').pop()?.split('?')[0] ||
                'attachment',
              content: Buffer.from(arrayBuffer),
              contentType,
            });
          } catch (fetchError: any) {
            this.logger.warn(
              `Failed to fetch remote attachment from ${pathStr}: ${fetchError?.message || fetchError}. Passing URL directly to Resend.`,
            );
            normalizedAttachments.push({
              filename:
                filename ||
                pathStr.split('/').pop()?.split('?')[0] ||
                'attachment',
              path: pathStr,
              contentType,
            });
          }
        } else {
          normalizedAttachments.push({
            filename,
            content: await fs.readFile(pathStr),
            contentType,
          });
        }
        continue;
      }

      throw new Error(
        `Unsupported attachment "${filename || 'unnamed'}" for Resend mail delivery.`,
      );
    }

    return normalizedAttachments;
  }

  private getTransactionalHeaders(): Record<string, string> {
    return {
      'Auto-Submitted': 'auto-generated',
      'X-Auto-Response-Suppress': 'All',
      'X-Entity-Ref-ID': `aurus-${Date.now().toString(36)}`,
    };
  }

  private htmlToText(html: string): string {
    return html
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|section|article|li|tr|h[1-6]|ul|ol)>/gi, '\n')
      .replace(/<li[^>]*>/gi, '- ')
      .replace(/<[^>]+>/g, ' ')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/\r/g, '')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .replace(/[ \t]{2,}/g, ' ')
      .trim();
  }

  private escapeHtml(value: string): string {
    return value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  private async deliverTwoFactorCode(data: { email: string; code: string }) {
    const mailOptions = await this.composeTemplateMail({
      key: 'two-factor-code',
      toEmail: data.email,
      variables: { code: data.code },
      options: { useDefaultTemplate: true },
    });

    if (!mailOptions) return;
    await this.sendMail(
      mailOptions,
      `2FA code sent to ${data.email}`,
      `Failed to send 2FA code to ${data.email}`,
    );
  }

  private async deliverPasswordReset(data: {
    email: string;
    fullName: string;
    resetUrl: string;
  }) {
    const mailOptions = await this.composeTemplateMail({
      key: 'password-reset',
      toEmail: data.email,
      variables: {
        fullName: data.fullName,
        resetUrl: data.resetUrl,
      },
    });

    if (!mailOptions) return;
    await this.sendMail(
      mailOptions,
      `Password reset email sent to ${data.email}`,
      `Failed to send password reset email to ${data.email}`,
    );
  }

  private async deliverKycDocumentUploadedNotification(data: {
    solicitorEmail: string;
    solicitorName: string;
    investorName: string;
    investorEmail: string;
    fileName: string;
  }) {
    const mailOptions = await this.composeTemplateMail({
      key: 'kyc-document-uploaded',
      toEmail: data.solicitorEmail,
      variables: {
        solicitorName: data.solicitorName,
        investorName: data.investorName,
        investorEmail: data.investorEmail,
        fileName: data.fileName,
      },
    });

    if (!mailOptions) return;
    await this.sendMail(
      mailOptions,
      `KYC upload notification sent to solicitor ${data.solicitorEmail}`,
      `Failed to send KYC upload notification to solicitor ${data.solicitorEmail}`,
    );
  }

  private async deliverInvestorInvitation(data: {
    email: string;
    fullName: string;
    setupUrl: string;
  }) {
    const mailOptions = await this.composeTemplateMail({
      key: 'investor-invitation',
      toEmail: data.email,
      variables: {
        fullName: data.fullName,
        email: data.email,
        setupUrl: data.setupUrl,
      },
      options: { useDefaultTemplate: true },
    });

    if (!mailOptions) return;
    await this.sendMail(
      mailOptions,
      `Investor invitation sent to ${data.email}`,
      `Failed to send investor invitation to ${data.email}`,
    );
  }

  private async deliverInvestorOnboardingDocuments(data: {
    email: string;
    fullName: string;
    sendAttachments: boolean;
  }) {
    const mailOptions = await this.composeTemplateMail({
      key: 'investor-onboarding-documents',
      toEmail: data.email,
      variables: {
        fullName: data.fullName,
      },
    });

    if (!mailOptions) return;

    const templateAttachments = mailOptions.attachments || [];
    const staticAttachments = data.sendAttachments
      ? await this.getInvestorInvitationAttachments()
      : [];

    const finalAttachments = [...templateAttachments];
    for (const att of staticAttachments) {
      if (
        att &&
        !finalAttachments.some(
          (existing: any) =>
            existing.filename === att.filename ||
            existing.path === att.path,
        )
      ) {
        finalAttachments.push(att);
      }
    }

    if (finalAttachments.length > 0) {
      mailOptions.attachments = finalAttachments;
    }

    await this.sendMail(
      mailOptions,
      `Investor onboarding documents sent to ${data.email}`,
      `Failed to send investor onboarding documents to ${data.email}`,
    );
  }

  private async deliverKycRequestedNotification(data: {
    email: string;
    fullName: string;
  }) {
    const mailOptions = await this.composeTemplateMail({
      key: 'kyc-requested',
      toEmail: data.email,
      variables: {
        fullName: data.fullName,
      },
    });

    if (!mailOptions) return;
    await this.sendMail(
      mailOptions,
      `KYC tracking started notification sent to ${data.email}`,
      `Failed to send KYC tracking started notification to ${data.email}`,
    );
  }

  private async deliverKycFinalApprovalAdminNotification(data: {
    email: string;
    investorName: string;
    investorEmail: string;
    investorId: string;
  }) {
    const mailOptions = await this.composeTemplateMail({
      key: 'kyc-final-approval-admin',
      toEmail: data.email,
      variables: {
        investorName: data.investorName,
        investorEmail: data.investorEmail,
        investorId: data.investorId,
      },
    });

    if (!mailOptions) return;
    await this.sendMail(
      mailOptions,
      `Final KYC approval notification sent to admin ${data.email}`,
      `Failed to send final KYC approval notification to admin ${data.email}`,
    );
  }

  async sendStaffInvitation(
    email: string,
    fullName: string,
    role: string,
    setupUrl: string,
    options?: MailScheduleOptions,
  ) {
    await this.dispatchOrEnqueue(
      'mail.staff-invitation',
      {
        email,
        fullName,
        role,
        setupUrl,
        invitationDelivery: options?.invitationDelivery,
      },
      options,
    );
  }

  private async deliverTrackedInvestorInvitation(data: {
    email: string;
    fullName: string;
    setupUrl: string;
    invitationDelivery?: InvitationDeliveryTarget;
  }) {
    try {
      await this.deliverInvestorInvitation(data);
      await this.markInvitationDelivery(data.invitationDelivery, {
        status: 'SENT',
        email: data.email,
      });
    } catch (error: unknown) {
      await this.markInvitationDelivery(data.invitationDelivery, {
        status: 'FAILED',
        email: data.email,
        errorMessage: this.getErrorMessage(error),
      });
      throw error;
    }
  }

  private async deliverTrackedStaffInvitation(data: {
    email: string;
    fullName: string;
    role: string;
    setupUrl: string;
    invitationDelivery?: InvitationDeliveryTarget;
  }) {
    try {
      await this.deliverStaffInvitation(data);
      await this.markInvitationDelivery(data.invitationDelivery, {
        status: 'SENT',
        email: data.email,
      });
    } catch (error: unknown) {
      await this.markInvitationDelivery(data.invitationDelivery, {
        status: 'FAILED',
        email: data.email,
        errorMessage: this.getErrorMessage(error),
      });
      throw error;
    }
  }

  private async markInvitationDelivery(
    target: InvitationDeliveryTarget | undefined,
    result: { status: 'SENT' | 'FAILED'; email: string; errorMessage?: string },
  ) {
    if (!target || !this.prismaService) {
      return;
    }

    const latestInvitationDelivery = {
      status: result.status,
      email: result.email,
      attemptedAt: new Date().toISOString(),
      errorMessage: result.errorMessage || null,
    };

    try {
      if (target.kind === 'INVESTOR') {
        const investor = await this.prismaService.investorProfile.findUnique({
          where: { id: target.investorId },
          select: { metadata: true },
        });
        const metadata = this.toMetadataRecord(investor?.metadata);
        await this.prismaService.investorProfile.update({
          where: { id: target.investorId },
          data: {
            metadata: {
              ...metadata,
              latestInvitationDelivery,
            },
          },
        });
        return;
      }

      const user = await this.prismaService.user.findUnique({
        where: { id: target.userId },
        select: { metadata: true },
      });
      const metadata = this.toMetadataRecord(user?.metadata);
      await this.prismaService.user.update({
        where: { id: target.userId },
        data: {
          metadata: {
            ...metadata,
            latestInvitationDelivery,
          },
        },
      });
    } catch (error: unknown) {
      this.logger.error(
        `Failed to update invitation delivery status for ${target.kind.toLowerCase()} ${target.kind === 'INVESTOR' ? target.investorId : target.userId}`,
        error instanceof Error ? error.stack : undefined,
      );
    }
  }

  private toMetadataRecord(value: unknown): Record<string, unknown> {
    return value && typeof value === 'object' && !Array.isArray(value)
      ? { ...(value as Record<string, unknown>) }
      : {};
  }

  private getErrorMessage(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
  }

  private async deliverStaffInvitation(data: {
    email: string;
    fullName: string;
    role: string;
    setupUrl: string;
  }) {
    const mailOptions = await this.composeTemplateMail({
      key: 'staff-invitation',
      toEmail: data.email,
      variables: {
        fullName: data.fullName,
        email: data.email,
        role: data.role,
        setupUrl: data.setupUrl,
      },
      options: { useDefaultTemplate: true },
    });

    if (!mailOptions) return;
    await this.sendMail(
      mailOptions,
      `Account invitation sent to ${data.email}`,
      `Failed to send account invitation to ${data.email}`,
    );
  }

  private toStepLabel(status: string): string {
    // Phase-aware labels aligned with the 3-phase investor onboarding model:
    // Phase 1: Engagement | Phase 2: Compliance (KYC) | Phase 3: Subscription & Investment
    const map: Record<string, string> = {
      ONBOARDING_INITIATED: 'Onboarding Started',
      ENGAGEMENT_SIGNED: 'Phase 1 Complete — Engagement Signed',
      AWAITING_PAYMENT_CONFIRMATION:
        'Phase 2 Begins — Awaiting Retainer Payment',
      KYC_REQUESTED: 'KYC Verification Requested',
      KYC_SUBMITTED: 'KYC Documents Submitted',
      KYC_APPROVED_BY_SOLICITOR: 'KYC Reviewed by Solicitor',
      KYC_PENDING: 'KYC Documents Under Review',
      KYC_APPROVED: 'Phase 2 Complete — KYC Approved',
      SUBSCRIPTION_COMPLETED_AWAITING_CONFIRMATION:
        'Phase 3 — Subscription Pack Signed, Awaiting Confirmation',
      SUBSCRIPTION_CONFIRMED_BY_SOLICITOR:
        'Subscription Confirmed — Investment Funds Pending',
      ADMIN_FUNDS_CONFIRMED: 'Investment Funds Confirmed',
      COMPLETED: 'Onboarding Completed',
    };
    return map[status] || status.replace(/_/g, ' ');
  }

  private toPhaseLabel(status: string): string {
    const phaseMap: Record<string, string> = {
      ONBOARDING_INITIATED: 'Phase 1: Engagement',
      ENGAGEMENT_SIGNED: 'Phase 1: Engagement',
      AWAITING_PAYMENT_CONFIRMATION: 'Phase 2: Compliance',
      KYC_REQUESTED: 'Phase 2: Compliance',
      KYC_SUBMITTED: 'Phase 2: Compliance',
      KYC_APPROVED_BY_SOLICITOR: 'Phase 2: Compliance',
      KYC_PENDING: 'Phase 2: Compliance',
      KYC_APPROVED: 'Phase 2: Compliance',
      SUBSCRIPTION_COMPLETED_AWAITING_CONFIRMATION:
        'Phase 3: Subscription & Investment',
      SUBSCRIPTION_CONFIRMED_BY_SOLICITOR: 'Phase 3: Subscription & Investment',
      ADMIN_FUNDS_CONFIRMED: 'Phase 3: Subscription & Investment',
      COMPLETED: 'Phase 3: Subscription & Investment',
    };
    return phaseMap[status] || '';
  }

  private toNextStepHint(
    toStatus: string,
    recipient: 'INVESTOR' | 'SOLICITOR',
  ): string {
    const wrap = (text: string) =>
      `<div style="background: #eff6ff; border: 1px solid #bfdbfe; border-radius: 8px; padding: 14px 18px; margin-bottom: 20px;"><p style="margin: 0; color: #1e40af; font-size: 14px;">💡 ${text}</p></div>`;
    const investorHints: Record<string, string> = {
      AWAITING_PAYMENT_CONFIRMATION: wrap(
        '<strong>Next step:</strong> Please transfer your solicitor retainer. Your solicitor will provide the bank details.',
      ),
      KYC_PENDING: wrap(
        '<strong>Next step:</strong> Your KYC documents are being reviewed. We will notify you when a decision is made.',
      ),
      KYC_APPROVED: wrap(
        '<strong>Next step:</strong> Your KYC is approved. Please log in to sign your subscription documents.',
      ),
      SUBSCRIPTION_COMPLETED_AWAITING_CONFIRMATION: wrap(
        '<strong>Next step:</strong> Your documents have been submitted. Please wait for your solicitor to review and confirm.',
      ),
      SUBSCRIPTION_CONFIRMED_BY_SOLICITOR: wrap(
        '<strong>Next step:</strong> Please transfer your investment funds. Your solicitor will share the wire instructions.',
      ),
      ADMIN_FUNDS_CONFIRMED: wrap(
        '<strong>Status:</strong> Your fund transfer has been received and verified. No further action required.',
      ),
      COMPLETED: wrap(
        '<strong>Complete:</strong> Your investment account is fully active. You can now access your investor dashboard.',
      ),
    };
    const solicitorHints: Record<string, string> = {
      KYC_PENDING: wrap(
        '<strong>Action required:</strong> Please review the uploaded KYC documents and approve or request corrections.',
      ),
      SUBSCRIPTION_COMPLETED_AWAITING_CONFIRMATION: wrap(
        '<strong>Action required:</strong> The investor has signed their subscription pack. Please review and confirm in the portal.',
      ),
      SUBSCRIPTION_CONFIRMED_BY_SOLICITOR: wrap(
        "<strong>Status:</strong> Awaiting the investor's fund transfer. No action required at this stage.",
      ),
      ADMIN_FUNDS_CONFIRMED: wrap(
        "<strong>Complete:</strong> The admin team has confirmed the investor's fund transfer. Onboarding is complete.",
      ),
    };
    const hints = recipient === 'INVESTOR' ? investorHints : solicitorHints;
    return hints[toStatus] || '';
  }

  private async deliverOnboardingInvestorUpdateEmail(data: {
    investorEmail: string;
    investorName: string;
    fromStatus: string;
    toStatus: string;
  }) {
    const appUrl =
      this.configService.get('APP_URL') ||
      this.configService.get('FRONTEND_URL', 'http://localhost:5173');
    const fromLabel = this.toStepLabel(data.fromStatus);
    const toLabel = this.toStepLabel(data.toStatus);
    const phaseLabel = this.toPhaseLabel(data.toStatus);
    const nextStepHint = this.toNextStepHint(data.toStatus, 'INVESTOR');

    const mailOptions = await this.composeTemplateMail({
      key: 'onboarding-step-investor',
      toEmail: data.investorEmail,
      variables: {
        investorName: data.investorName || 'Investor',
        fromLabel,
        toLabel,
        phaseLabel,
        nextStepHint,
        appUrl,
      },
    });

    if (!mailOptions) return;
    await this.sendMail(
      mailOptions,
      `Onboarding step email sent to investor ${data.investorEmail}`,
      `Failed to send onboarding step email to investor ${data.investorEmail}`,
    );
  }

  private async deliverOnboardingSolicitorUpdateEmail(data: {
    solicitorEmail: string;
    investorEmail: string;
    investorName: string;
    fromStatus: string;
    toStatus: string;
  }) {
    const appUrl =
      this.configService.get('APP_URL') ||
      this.configService.get('FRONTEND_URL', 'http://localhost:5173');
    const fromLabel = this.toStepLabel(data.fromStatus);
    const toLabel = this.toStepLabel(data.toStatus);
    const phaseLabel = this.toPhaseLabel(data.toStatus);
    const nextStepHint = this.toNextStepHint(data.toStatus, 'SOLICITOR');

    const mailOptions = await this.composeTemplateMail({
      key: 'onboarding-step-solicitor',
      toEmail: data.solicitorEmail,
      variables: {
        investorName: data.investorName || data.investorEmail || 'Investor',
        investorEmail: data.investorEmail,
        fromLabel,
        toLabel,
        phaseLabel,
        nextStepHint,
        appUrl,
      },
    });

    if (!mailOptions) return;
    await this.sendMail(
      mailOptions,
      `Onboarding step email sent to solicitor ${data.solicitorEmail}`,
      `Failed to send onboarding step email to solicitor ${data.solicitorEmail}`,
    );
  }

  private async deliverEngagementSigningRequestToSolicitor(data: {
    solicitorEmail: string;
    solicitorName: string;
    investorName: string;
    signatoryName?: string;
  }) {
    const appUrl =
      this.configService.get('APP_URL') ||
      this.configService.get('FRONTEND_URL', 'http://localhost:5173');
    const signatoryName =
      typeof data.signatoryName === 'string' ? data.signatoryName.trim() : '';
    const signatoryLine =
      signatoryName && signatoryName !== data.investorName
        ? `<p style="color: #475569; margin: 0 0 18px;"><strong>Signatory:</strong> ${signatoryName}</p>`
        : '';

    const mailOptions = await this.composeTemplateMail({
      key: 'engagement-signing-request-solicitor',
      toEmail: data.solicitorEmail,
      variables: {
        solicitorName: data.solicitorName || 'Solicitor',
        investorName: data.investorName,
        signatoryLine,
        appUrl,
      },
    });

    if (!mailOptions) return;
    await this.sendMail(
      mailOptions,
      `Engagement signing request sent to solicitor ${data.solicitorEmail}`,
      `Failed to send engagement signing request to solicitor ${data.solicitorEmail}`,
    );
  }

  private async deliverSubscriptionSigningRequest(data: {
    email: string;
    fullName: string;
    signingUrl: string;
  }) {
    const mailOptions = await this.composeTemplateMail({
      key: 'subscription-signing-request',
      toEmail: data.email,
      variables: {
        fullName: data.fullName,
        signingUrl: data.signingUrl,
      },
    });

    if (!mailOptions) return;
    await this.sendMail(
      mailOptions,
      `Subscription signing request sent to ${data.email}`,
      `Failed to send subscription signing request to ${data.email}`,
    );
  }

  private async deliverSubscriptionReviewRequest(data: {
    solicitorEmail: string;
    solicitorName: string;
    investorName: string;
  }) {
    const appUrl =
      this.configService.get('APP_URL') ||
      this.configService.get('FRONTEND_URL', 'http://localhost:5173');

    const mailOptions = await this.composeTemplateMail({
      key: 'subscription-review-solicitor',
      toEmail: data.solicitorEmail,
      variables: {
        solicitorName: data.solicitorName || 'Solicitor',
        investorName: data.investorName,
        appUrl,
      },
    });

    if (!mailOptions) return;
    await this.sendMail(
      mailOptions,
      `Subscription review request sent to solicitor ${data.solicitorEmail}`,
      `Failed to send subscription review request to solicitor ${data.solicitorEmail}`,
    );
  }

  private async deliverSubscriptionResignatureRequest(data: {
    email: string;
    investorName: string;
    remarks: string;
  }) {
    const appUrl =
      this.configService.get('APP_URL') ||
      this.configService.get('FRONTEND_URL', 'http://localhost:5173');

    const mailOptions = await this.composeTemplateMail({
      key: 'subscription-resignature-investor',
      toEmail: data.email,
      variables: {
        investorName: data.investorName,
        remarks: data.remarks,
        appUrl,
      },
    });

    if (!mailOptions) return;
    await this.sendMail(
      mailOptions,
      `Subscription resignature request sent to ${data.email}`,
      `Failed to send subscription resignature request to ${data.email}`,
    );
  }

  private async deliverInvestorReminder(data: {
    email: string;
    fullName: string;
    status: string;
  }) {
    const appUrl =
      this.configService.get('APP_URL') ||
      this.configService.get('FRONTEND_URL', 'http://localhost:5173');
    const statusLabel = this.toStepLabel(data.status);

    const mailOptions = await this.composeTemplateMail({
      key: 'investor-reminder',
      toEmail: data.email,
      variables: {
        fullName: data.fullName || 'Investor',
        statusLabel,
        appUrl,
      },
    });

    if (!mailOptions) return;
    await this.sendMail(
      mailOptions,
      `Investor reminder sent to ${data.email}`,
      `Failed to send investor reminder to ${data.email}`,
    );
  }

  private async deliverReportUploadedNotification(data: {
    email: string;
    investorName: string;
    reportName: string;
    category: string;
  }) {
    const appUrl =
      this.configService.get('APP_URL') ||
      this.configService.get('FRONTEND_URL', 'http://localhost:5173');

    const mailOptions = await this.composeTemplateMail({
      key: 'report-uploaded-notification',
      toEmail: data.email,
      variables: {
        investorName: data.investorName,
        reportName: data.reportName,
        category: data.category,
        appUrl,
      },
      bypassDisabledCheck: true,
    });

    if (!mailOptions) {
      throw new Error(
        'Report uploaded notification template could not be resolved.',
      );
    }
    await this.sendMail(
      mailOptions,
      `Report uploaded notification sent to ${data.email}`,
      `Failed to send report uploaded notification to ${data.email}`,
    );
  }

  private getNumberConfig(key: string, fallback: number): number {
    const raw = this.configService.get<string>(key);
    if (!raw) {
      return fallback;
    }

    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : fallback;
  }

  private parseBoolean(value: string | undefined | null): boolean | null {
    if (typeof value !== 'string') {
      return null;
    }

    const normalized = value.trim().toLowerCase();
    if (normalized === 'true' || normalized === '1') {
      return true;
    }
    if (normalized === 'false' || normalized === '0') {
      return false;
    }
    return null;
  }

  private async deliverSubscriptionSignatureReminder(data: {
    email: string;
    fullName: string;
  }) {
    const appUrl =
      this.configService.get('APP_URL') ||
      this.configService.get('FRONTEND_URL', 'http://localhost:5173');
    const year = new Date().getFullYear().toString();

    const mailOptions = await this.composeTemplateMail({
      key: 'subscription-signature-reminder',
      toEmail: data.email,
      variables: {
        fullName: data.fullName,
        appUrl,
        year,
      },
    });

    if (!mailOptions) return;
    await this.sendMail(
      mailOptions,
      `Subscription signature reminder sent to ${data.email}`,
      `Failed to send subscription signature reminder to ${data.email}`,
    );
  }
}
