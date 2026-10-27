import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Queue, QueueEvents, Worker } from 'bullmq';
import * as nodemailer from 'nodemailer';
import { Resend } from 'resend';
import { MailService } from './mail.service';

const mockResendSend = jest.fn();

jest.mock('bullmq', () => ({
  Queue: jest.fn(),
  Worker: jest.fn(),
  QueueEvents: jest.fn(),
}));

jest.mock('nodemailer', () => ({
  createTransport: jest.fn(),
}));

jest.mock('resend', () => ({
  Resend: jest.fn().mockImplementation(() => ({
    emails: {
      send: mockResendSend,
    },
  })),
}));

describe('MailService', () => {
  const QueueMock = Queue as unknown as jest.Mock;
  const WorkerMock = Worker as unknown as jest.Mock;
  const QueueEventsMock = QueueEvents as unknown as jest.Mock;
  const createTransportMock =
    nodemailer.createTransport as unknown as jest.Mock;
  const ResendMock = Resend as unknown as jest.Mock;

  let sendMailMock: jest.Mock;

  const baseConfig: Record<string, string> = {
    SMTP_HOST: 'smtp.example.com',
    SMTP_PORT: '587',
    SMTP_USER: 'noreply@example.com',
    SMTP_PASS: 'secret',
    REDIS_HOST: '127.0.0.1',
    REDIS_PORT: '6379',
    REDIS_DB: '0',
    MAIL_QUEUE_NAME: 'mail',
    MAIL_QUEUE_PREFIX: 'aurus',
    MAIL_QUEUE_CONCURRENCY: '5',
    MAIL_QUEUE_ATTEMPTS: '5',
    MAIL_QUEUE_BACKOFF_MS: '10000',
    MAIL_QUEUE_COMPLETE_TTL_SECONDS: '86400',
    MAIL_QUEUE_FAIL_TTL_SECONDS: '604800',
  };

  const createConfigService = (
    overrides: Record<string, string> = {},
  ): ConfigService =>
    ({
      get: jest.fn((key: string) => {
        const config = { ...baseConfig, ...overrides };
        return config[key];
      }),
    }) as unknown as ConfigService;

  const setupQueueMocks = (queueReady: 'ok' | 'fail' = 'ok') => {
    QueueMock.mockImplementation(() => ({
      add: jest.fn().mockResolvedValue(undefined),
      close: jest.fn().mockResolvedValue(undefined),
      waitUntilReady:
        queueReady === 'ok'
          ? jest.fn().mockResolvedValue(undefined)
          : jest.fn().mockRejectedValue(new Error('queue unavailable')),
    }));

    WorkerMock.mockImplementation(() => ({
      on: jest.fn(),
      close: jest.fn().mockResolvedValue(undefined),
      waitUntilReady: jest.fn().mockResolvedValue(undefined),
    }));

    QueueEventsMock.mockImplementation(() => ({
      on: jest.fn(),
      close: jest.fn().mockResolvedValue(undefined),
      waitUntilReady: jest.fn().mockResolvedValue(undefined),
    }));
  };

  const setupInfrastructureMocks = () => {
    sendMailMock = jest.fn().mockResolvedValue(undefined);
    createTransportMock.mockReturnValue({ sendMail: sendMailMock });
    mockResendSend.mockResolvedValue({
      data: { id: 'email_123' },
      error: null,
    });
  };

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'debug').mockImplementation(() => undefined);
    setupInfrastructureMocks();
    setupQueueMocks('ok');
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('enqueues investor invitation emails when queue is healthy', async () => {
    const service = new MailService(createConfigService());

    await service.onModuleInit();
    await service.sendInvestorInvitation(
      'investor@example.com',
      'Investor Name',
      'http://localhost:5173/auth/setup-password?token=invite-token',
    );

    const queueInstance = QueueMock.mock.results[0].value;
    expect(queueInstance.add).toHaveBeenCalledWith(
      'mail.investor-invitation',
      {
        email: 'investor@example.com',
        fullName: 'Investor Name',
        setupUrl:
          'http://localhost:5173/auth/setup-password?token=invite-token',
      },
      expect.objectContaining({ delay: 0 }),
    );
    expect(sendMailMock).not.toHaveBeenCalled();
  });

  it('enqueues password reset emails when queue is healthy', async () => {
    const service = new MailService(createConfigService());

    await service.onModuleInit();
    await service.sendPasswordReset(
      'user@example.com',
      'User Name',
      'http://localhost:5173/reset-password?token=test-token',
    );

    const queueInstance = QueueMock.mock.results[0].value;
    expect(queueInstance.add).toHaveBeenCalledWith(
      'mail.password-reset',
      {
        email: 'user@example.com',
        fullName: 'User Name',
        resetUrl: 'http://localhost:5173/reset-password?token=test-token',
      },
      expect.objectContaining({ delay: 0 }),
    );
    expect(sendMailMock).not.toHaveBeenCalled();
  });

  it('enqueues investor onboarding document emails when queue is healthy', async () => {
    const service = new MailService(createConfigService());

    await service.onModuleInit();
    await service.sendInvestorOnboardingDocuments(
      'investor@example.com',
      'Investor Name',
    );

    const queueInstance = QueueMock.mock.results[0].value;
    expect(queueInstance.add).toHaveBeenCalledWith(
      'mail.investor-onboarding-documents',
      {
        email: 'investor@example.com',
        fullName: 'Investor Name',
        sendAttachments: true,
      },
      expect.objectContaining({ delay: 0 }),
    );
    expect(sendMailMock).not.toHaveBeenCalled();
  });

  it('uses SMTP_SECURE override and passes plain BullMQ connection options when configured', async () => {
    const service = new MailService(
      createConfigService({
        SMTP_SECURE: 'true',
        SMTP_PORT: '465',
        REDIS_URL: 'redis://localhost:6379/0',
      }),
    );

    expect(createTransportMock).toHaveBeenCalledWith(
      expect.objectContaining({
        port: 465,
        secure: true,
      }),
    );

    await service.onModuleInit();
    expect(QueueMock).toHaveBeenCalledWith(
      'mail',
      expect.objectContaining({
        connection: expect.objectContaining({
          host: '127.0.0.1',
          port: 6379,
          url: 'redis://localhost:6379/0',
          maxRetriesPerRequest: 20,
        }),
      }),
    );
    expect(WorkerMock).toHaveBeenCalledWith(
      'mail',
      expect.any(Function),
      expect.objectContaining({
        connection: expect.objectContaining({
          url: 'redis://localhost:6379/0',
          maxRetriesPerRequest: null,
        }),
      }),
    );
  });

  it('configures DKIM signing when the full key configuration is provided', () => {
    new MailService(
      createConfigService({
        SMTP_DKIM_DOMAIN: 'aurusic.com',
        SMTP_DKIM_SELECTOR: 'mail',
        SMTP_DKIM_PRIVATE_KEY: 'private-key-line-1\\nprivate-key-line-2',
      }),
    );

    expect(createTransportMock).toHaveBeenCalledWith(
      expect.objectContaining({
        dkim: {
          domainName: 'aurusic.com',
          keySelector: 'mail',
          privateKey: 'private-key-line-1\nprivate-key-line-2',
        },
      }),
    );
  });

  it('uses Resend when MAIL_PROVIDER is configured for Resend', async () => {
    setupQueueMocks('fail');
    const service = new MailService(
      createConfigService({
        MAIL_PROVIDER: 'RESEND',
        RESEND_API_KEY: 're_test_key',
        MAIL_FROM_NAME: 'Aurus Security',
        MAIL_FROM_ADDRESS: 'noreply@aurusic.com',
        MAIL_REPLY_TO: 'admin@aurusic.com',
      }),
    );

    await service.onModuleInit();
    await service.sendTwoFactorCode('user@example.com', '123456');

    expect(createTransportMock).not.toHaveBeenCalled();
    expect(ResendMock).toHaveBeenCalledWith('re_test_key');
    expect(mockResendSend).toHaveBeenCalledWith(
      expect.objectContaining({
        from: '"Aurus Security" <noreply@aurusic.com>',
        to: ['user@example.com'],
        replyTo: ['admin@aurusic.com'],
        subject: 'Your Aurus Access Code',
        html: expect.stringContaining('123456'),
        text: expect.stringContaining('123456'),
      }),
    );
  });

  it('requires RESEND_API_KEY when Resend is selected', () => {
    expect(
      () =>
        new MailService(
          createConfigService({
            MAIL_PROVIDER: 'RESEND',
            RESEND_API_KEY: '',
          }),
        ),
    ).toThrow('RESEND_API_KEY is required when MAIL_PROVIDER=RESEND.');
  });

  it('computes delay from sendAt and enqueues with that delay', async () => {
    jest.spyOn(Date, 'now').mockReturnValue(1_000);

    const service = new MailService(createConfigService());
    await service.onModuleInit();
    await service.sendTwoFactorCode('user@example.com', '123456', {
      sendAt: new Date(8_000),
    });

    const queueInstance = QueueMock.mock.results[0].value;
    expect(queueInstance.add).toHaveBeenCalledWith(
      'mail.two-factor-code',
      { email: 'user@example.com', code: '123456' },
      expect.objectContaining({ delay: 7_000 }),
    );
  });

  it('invokes the worker processor callback for queued jobs', async () => {
    const service = new MailService(createConfigService());
    await service.onModuleInit();

    const workerProcessor = WorkerMock.mock.calls[0][1];
    await workerProcessor({
      name: 'mail.kyc-requested',
      data: { email: 'investor@example.com', fullName: 'Investor Name' },
    });

    expect(sendMailMock).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'investor@example.com',
        subject: 'Due Diligence Verification Tracking - Aurus',
      }),
    );
  });

  it('invokes the worker processor callback for admin countersign request jobs', async () => {
    const service = new MailService(createConfigService());
    await service.onModuleInit();

    const workerProcessor = WorkerMock.mock.calls[0][1];
    await workerProcessor({
      name: 'mail.subscription-countersign-request-admin',
      data: {
        email: 'admin@example.com',
        investorName: 'Investor Name',
        investorId: 'inv-123',
      },
    });

    expect(sendMailMock).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'admin@example.com',
        subject: 'Action Required: Countersign subscription for Investor Name',
      }),
    );
  });

  it('enqueues engagement signed notification jobs for the assigned solicitor', async () => {
    const service = new MailService(createConfigService());
    await service.onModuleInit();

    await service.sendEngagementSigningRequestToSolicitor(
      'solicitor@example.com',
      'Solicitor Name',
      'Acme SPV Ltd',
      'Jane Director',
    );

    const queueInstance = QueueMock.mock.results[0].value;
    expect(queueInstance.add).toHaveBeenCalledWith(
      'mail.engagement-signing-request-solicitor',
      {
        solicitorEmail: 'solicitor@example.com',
        solicitorName: 'Solicitor Name',
        investorName: 'Acme SPV Ltd',
        signatoryName: 'Jane Director',
      },
      expect.objectContaining({ delay: 0 }),
    );
  });

  it('invokes the worker processor callback for engagement signed notification jobs', async () => {
    const service = new MailService(createConfigService());
    await service.onModuleInit();

    const workerProcessor = WorkerMock.mock.calls[0][1];
    await workerProcessor({
      name: 'mail.engagement-signing-request-solicitor',
      data: {
        solicitorEmail: 'solicitor@example.com',
        solicitorName: 'Solicitor Name',
        investorName: 'Acme SPV Ltd',
        signatoryName: 'Jane Director',
      },
    });

    expect(sendMailMock).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'solicitor@example.com',
        subject: 'Engagement letter signed: Acme SPV Ltd',
        html: expect.stringContaining('Signatory:</strong> Jane Director'),
      }),
    );
  });

  it('uses configured from and reply-to values for template emails', async () => {
    const service = new MailService(
      createConfigService({
        MAIL_FROM_ADDRESS: 'noreply@aurusic.com',
        MAIL_REPLY_TO: 'support@aurusic.com',
      }),
    );
    await service.onModuleInit();

    const workerProcessor = WorkerMock.mock.calls[0][1];
    await workerProcessor({
      name: 'mail.password-reset',
      data: {
        email: 'user@example.com',
        fullName: 'User Name',
        resetUrl: 'https://aurusic.com/reset-password?token=test-token',
      },
    });

    expect(sendMailMock).toHaveBeenCalledWith(
      expect.objectContaining({
        from: '"Aurus Security" <noreply@aurusic.com>',
        replyTo: 'support@aurusic.com',
        to: 'user@example.com',
        subject: 'Reset your Aurus password',
        text: expect.stringContaining('Password Reset Request'),
      }),
    );
  });

  it('applies default sender settings to non-template emails', async () => {
    const service = new MailService(
      createConfigService({
        MAIL_FROM_NAME: 'Aurus Operations',
        MAIL_FROM_ADDRESS: 'ops@aurusic.com',
        MAIL_REPLY_TO: 'support@aurusic.com',
      }),
    );
    await service.onModuleInit();

    const workerProcessor = WorkerMock.mock.calls[0][1];
    await workerProcessor({
      name: 'mail.funds-transfer-request',
      data: {
        email: 'investor@example.com',
        fullName: 'Investor Name',
      },
    });

    expect(sendMailMock).toHaveBeenCalledWith(
      expect.objectContaining({
        from: '"Aurus Operations" <ops@aurusic.com>',
        replyTo: 'support@aurusic.com',
        to: 'investor@example.com',
        subject: 'Action Required: Funds Transfer',
      }),
    );
  });

  it('enqueues investor and solicitor onboarding updates as separate jobs', async () => {
    const service = new MailService(createConfigService());
    await service.onModuleInit();

    await service.sendOnboardingStepAdvancedEmails({
      investorEmail: 'investor@example.com',
      investorName: 'Investor Name',
      solicitorEmail: 'solicitor@example.com',
      fromStatus: 'KYC_REQUESTED',
      toStatus: 'KYC_SUBMITTED',
    });

    const queueInstance = QueueMock.mock.results[0].value;
    expect(queueInstance.add).toHaveBeenCalledTimes(2);
    expect(queueInstance.add).toHaveBeenNthCalledWith(
      1,
      'mail.onboarding-step-investor',
      {
        investorEmail: 'investor@example.com',
        investorName: 'Investor Name',
        fromStatus: 'KYC_REQUESTED',
        toStatus: 'KYC_SUBMITTED',
      },
      expect.objectContaining({ delay: 0 }),
    );
    expect(queueInstance.add).toHaveBeenNthCalledWith(
      2,
      'mail.onboarding-step-solicitor',
      {
        solicitorEmail: 'solicitor@example.com',
        investorEmail: 'investor@example.com',
        investorName: 'Investor Name',
        fromStatus: 'KYC_REQUESTED',
        toStatus: 'KYC_SUBMITTED',
      },
      expect.objectContaining({ delay: 0 }),
    );
  });

  it('enqueues only investor onboarding update when solicitor email is missing', async () => {
    const service = new MailService(createConfigService());
    await service.onModuleInit();

    await service.sendOnboardingStepAdvancedEmails({
      investorEmail: 'investor@example.com',
      investorName: 'Investor Name',
      fromStatus: 'KYC_REQUESTED',
      toStatus: 'KYC_SUBMITTED',
    });

    const queueInstance = QueueMock.mock.results[0].value;
    expect(queueInstance.add).toHaveBeenCalledTimes(1);
    expect(queueInstance.add).toHaveBeenCalledWith(
      'mail.onboarding-step-investor',
      expect.objectContaining({
        investorEmail: 'investor@example.com',
      }),
      expect.objectContaining({ delay: 0 }),
    );
  });

  it('falls back to immediate SMTP send when queue initialization fails', async () => {
    setupQueueMocks('fail');
    const service = new MailService(createConfigService());

    await service.onModuleInit();
    await service.sendTwoFactorCode('user@example.com', '654321');

    expect(sendMailMock).toHaveBeenCalledTimes(1);
    expect(sendMailMock).toHaveBeenCalledWith(
      expect.objectContaining({
        to: 'user@example.com',
        subject: 'Your Aurus Access Code',
      }),
    );
  });

  it('sends all mail templates through direct SMTP fallback when queue is unavailable', async () => {
    setupQueueMocks('fail');
    const service = new MailService(createConfigService());
    await service.onModuleInit();

    await service.sendInvestorInvitation(
      'investor@example.com',
      'Investor Name',
      'http://localhost:5173/auth/setup-password?token=invite-token',
    );
    await service.sendPasswordReset(
      'user@example.com',
      'User Name',
      'http://localhost:5173/reset-password?token=test-token',
    );
    await service.sendInvestorOnboardingDocuments(
      'investor@example.com',
      'Investor Name',
    );
    await service.sendKycRequestedNotification(
      'investor@example.com',
      'Investor Name',
    );
    await service.sendOnboardingStepAdvancedEmails({
      investorEmail: 'investor@example.com',
      investorName: 'Investor Name',
      solicitorEmail: 'solicitor@example.com',
      fromStatus: 'KYC_REQUESTED',
      toStatus: 'KYC_SUBMITTED',
    });
    await service.sendSubscriptionSigningRequest(
      'investor@example.com',
      'Investor Name',
    );

    const subjects = sendMailMock.mock.calls.map((call) => call[0].subject);
    expect(subjects).toEqual(
      expect.arrayContaining([
        'Your Aurus portal access',
        'Reset your Aurus password',
        'Welcome to Aurus Impact Capital',
        'Due Diligence Verification Tracking - Aurus',
        'Onboarding update: KYC Documents Submitted',
        'Phase 2: Compliance: Investor Name — KYC Documents Submitted',
        'Subscription Documents Ready for Signature',
      ]),
    );
  });

  it('rejects scheduled emails when queue is unavailable', async () => {
    setupQueueMocks('fail');
    const service = new MailService(createConfigService());
    await service.onModuleInit();

    await expect(
      service.sendTwoFactorCode('user@example.com', '654321', {
        delayMs: 1000,
      }),
    ).rejects.toThrow(
      'Scheduled mails require Redis/BullMQ queue connectivity.',
    );
  });

  it('rejects invalid sendAt values', async () => {
    const service = new MailService(createConfigService());
    await service.onModuleInit();

    await expect(
      service.sendTwoFactorCode('user@example.com', '654321', {
        sendAt: 'not-a-date',
      }),
    ).rejects.toThrow('Invalid sendAt date for scheduled mail job.');
  });

  it('closes BullMQ resources on module destroy', async () => {
    const service = new MailService(createConfigService());
    await service.onModuleInit();
    await service.onModuleDestroy();

    const queueInstance = QueueMock.mock.results[0].value;
    const workerInstance = WorkerMock.mock.results[0].value;
    const queueEventsInstance = QueueEventsMock.mock.results[0].value;

    expect(queueInstance.close).toHaveBeenCalled();
    expect(workerInstance.close).toHaveBeenCalled();
    expect(queueEventsInstance.close).toHaveBeenCalled();
  });
});
