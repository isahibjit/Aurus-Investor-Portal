import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Job, Queue, QueueEvents, Worker } from 'bullmq';
import { MailService } from '../mail/mail.service';
import { PrismaService } from '../prisma/prisma.service';
import { SignatureService } from './signature.service';

export type SignatureJobName = 'signature.issue-subscription';

export interface SignatureIssueSubscriptionData {
  investorId: string;
  adminEmail?: string;
  adminName?: string;
}

export type SignatureJobData = SignatureIssueSubscriptionData;

@Injectable()
export class SignatureQueueService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SignatureQueueService.name);
  private queue: Queue<SignatureJobData> | null = null;
  private worker: Worker<SignatureJobData, void, SignatureJobName> | null = null;
  private queueEvents: QueueEvents | null = null;
  private queueEnabled = false;

  constructor(
    private configService: ConfigService,
    private prisma: PrismaService,
    private signatureService: SignatureService,
    private mailService: MailService,
  ) {}

  async onModuleInit() {
    await this.initializeQueue();
  }

  async onModuleDestroy() {
    await Promise.allSettled([
      this.worker?.close(),
      this.queueEvents?.close(),
      this.queue?.close(),
    ]);
  }

  private async initializeQueue() {
    try {
      const queueName =
        this.configService.get<string>('SIGNATURE_QUEUE_NAME') || 'signature';
      const queuePrefix =
        this.configService.get<string>('SIGNATURE_QUEUE_PREFIX') || 'aurus';
      const connection = {
        host: this.configService.get<string>('REDIS_HOST') || '127.0.0.1',
        port: parseInt(this.configService.get<string>('REDIS_PORT') || '6379', 10),
        db: parseInt(this.configService.get<string>('REDIS_DB') || '0', 10),
        username: this.configService.get<string>('REDIS_USERNAME'),
        password: this.configService.get<string>('REDIS_PASSWORD'),
        maxRetriesPerRequest: null,
      };

      this.queue = new Queue<SignatureJobData>(queueName, {
        connection,
        prefix: queuePrefix,
        defaultJobOptions: {
          attempts: 5,
          backoff: { type: 'exponential', delay: 10000 },
          removeOnComplete: { age: 86400, count: 1000 },
          removeOnFail: { age: 604800, count: 5000 },
        },
      });

      this.worker = new Worker<SignatureJobData, void, SignatureJobName>(
        queueName,
        async (job) => this.processJob(job),
        {
          connection,
          concurrency: 2,
          prefix: queuePrefix,
        },
      );

      this.queueEvents = new QueueEvents(queueName, {
        connection,
        prefix: queuePrefix,
      });

      this.queueEnabled = true;
      this.logger.log(`Signature queue initialized successfully: "${queueName}"`);
    } catch (error: any) {
      this.queueEnabled = false;
      this.logger.error(`Failed to initialize signature queue: ${error.message}`);
    }
  }

  async addIssueSubscriptionJob(data: SignatureIssueSubscriptionData) {
    if (!this.queueEnabled || !this.queue) {
      this.logger.warn(
        `Queue disabled, processing subscription issuance directly for investor ${data.investorId}`,
      );
      return this.executeIssueSubscription(data);
    }

    await this.queue.add('signature.issue-subscription', data);
    this.logger.log(`Enqueued subscription issuance for investor ${data.investorId}`);
  }

  private async processJob(job: Job<SignatureJobData, void, SignatureJobName>) {
    switch (job.name) {
      case 'signature.issue-subscription':
        await this.executeIssueSubscription(job.data);
        break;
      default:
        this.logger.warn(`Unknown job name: ${job.name}`);
    }
  }

  private async executeIssueSubscription(data: SignatureIssueSubscriptionData) {
    const { investorId } = data;
    const investor = await this.prisma.investorProfile.findUnique({
      where: { id: investorId },
      include: { user: true },
    });

    if (!investor?.user) {
      throw new Error(`Investor or associated user not found: ${investorId}`);
    }

    const adminEmail =
      data.adminEmail || this.configService.get<string>('ZOHO_SIGN_ADMIN_SIGNER_EMAIL');
    const adminName =
      data.adminName ||
      this.configService.get<string>('ZOHO_SIGN_ADMIN_SIGNER_NAME') ||
      'Aurus Administrator';

    if (!adminEmail) {
      throw new Error('ZOHO_SIGN_ADMIN_SIGNER_EMAIL is not configured');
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
      this.logger.log(
        `Skipping duplicate subscription issuance for investor ${investor.fullName} (${investorId}); active signature request ${activeEnvelope.providerRequestId} already exists.`,
      );
      return;
    }

    await this.signatureService.createSubscriptionEnvelopeByTemplate(
      investor.id,
      {
        id: investor.user.id,
        email: investor.user.email,
        fullName: investor.fullName || '',
      },
      investor.metadata || {},
      {
        email: adminEmail,
        name: adminName,
      },
    );

    await this.mailService
      .sendSubscriptionSigningRequest(investor.user.email, investor.fullName || '')
      .catch((err) => {
        this.logger.error(
          `Failed to send subscription signing request email to ${investor.user.email}: ${err.message}`,
        );
      });
  }
}
