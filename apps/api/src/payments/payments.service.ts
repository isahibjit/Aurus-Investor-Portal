import {
  BadRequestException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import Stripe = require('stripe');
import { PrismaService } from '../prisma/prisma.service';
import { OnboardingService } from '../onboarding/onboarding.service';
import { MailService } from '../mail/mail.service';
import { RealtimeGateway } from '../notifications/realtime.gateway';

type StripePaymentDocuments = {
  invoiceId: string | null;
  invoiceStatus: string | null;
  invoicePaid: boolean | null;
  invoiceAmountRemaining: number | null;
  invoicePdfUrl: string | null;
  hostedInvoiceUrl: string | null;
  receiptUrl: string | null;
};

@Injectable()
export class PaymentsService {
  private readonly logger = new Logger(PaymentsService.name);
  private readonly stripe: Stripe.Stripe | null;

  constructor(
    private prisma: PrismaService,
    private configService: ConfigService,
    private onboardingService: OnboardingService,
    private mailService: MailService,
    private realtimeGateway: RealtimeGateway,
  ) {
    const secretKey = this.configService.get<string>('STRIPE_SECRET_KEY');
    this.stripe = secretKey ? new Stripe(secretKey) : null;
  }

  async getLatestSolicitorFeePayment(investorId: string) {
    return this.prisma.payment.findFirst({
      where: { investorId, type: 'SOLICITOR_FEE' },
      orderBy: { createdAt: 'desc' },
    });
  }

  async createSolicitorFeeCheckoutSession(userId: string) {
    if (!this.stripe) {
      throw new ServiceUnavailableException('Stripe is not configured.');
    }

    const investor = await this.prisma.investorProfile.findUnique({
      where: { userId },
      include: { user: { select: { email: true } } },
    });

    if (!investor) {
      throw new BadRequestException('Investor profile not found.');
    }

    if (investor.status !== 'AWAITING_PAYMENT_CONFIRMATION') {
      throw new BadRequestException(
        `Solicitor fee payment is available only during payment confirmation. Current status: ${investor.status}`,
      );
    }

    const paidPayment = await this.prisma.payment.findFirst({
      where: {
        investorId: investor.id,
        type: 'SOLICITOR_FEE',
        status: 'SUCCEEDED',
      },
    });

    if (paidPayment) {
      return { paid: true, payment: paidPayment };
    }

    await this.cancelStalePendingStripePayments(
      investor.id,
      investor.solicitorFeeAmountPence,
      investor.solicitorFeeCurrency,
    );

    const existing = await this.prisma.payment.findFirst({
      where: {
        investorId: investor.id,
        type: 'SOLICITOR_FEE',
        provider: 'STRIPE',
        status: 'PENDING',
        amountPence: investor.solicitorFeeAmountPence,
        currency: investor.solicitorFeeCurrency,
        stripeCheckoutSessionId: { not: null },
      },
      orderBy: { createdAt: 'desc' },
    });

    const existingMetadata = this.getRawProviderObject(
      existing?.rawProviderMetadata,
    );
    const existingUrl =
      existingMetadata.invoiceCreationEnabled === true
        ? this.getStoredCheckoutUrl(existingMetadata)
        : null;
    if (existingUrl) {
      return { checkoutUrl: existingUrl, payment: existing };
    }

    if (existing) {
      await this.prisma.payment.update({
        where: { id: existing.id },
        data: { status: 'CANCELED' },
      });
    }

    const payment = await this.prisma.payment.create({
      data: {
        investorId: investor.id,
        type: 'SOLICITOR_FEE',
        provider: 'STRIPE',
        status: 'PENDING',
        amountPence: investor.solicitorFeeAmountPence,
        currency: investor.solicitorFeeCurrency,
      },
    });

    const session = await this.stripe.checkout.sessions.create({
      mode: 'payment',
      customer_email: investor.user.email,
      success_url: this.getStripeReturnUrl('success'),
      cancel_url: this.getStripeReturnUrl('cancel'),
      invoice_creation: {
        enabled: true,
        invoice_data: {
          description: 'Solicitor onboarding retainer fee',
          metadata: {
            paymentId: payment.id,
            investorId: investor.id,
            paymentType: 'solicitor_fee',
          },
        },
      },
      line_items: [
        {
          quantity: 1,
          price_data: {
            currency: investor.solicitorFeeCurrency,
            unit_amount: investor.solicitorFeeAmountPence,
            product_data: {
              name: 'Solicitor fee',
              description: 'Solicitor onboarding retainer fee',
            },
          },
        },
      ],
      metadata: {
        paymentId: payment.id,
        investorId: investor.id,
        brokerId: investor.invitedByUserId || '',
        paymentType: 'solicitor_fee',
      },
    });

    const updatedPayment = await this.prisma.payment.update({
      where: { id: payment.id },
      data: {
        stripeCheckoutSessionId: session.id,
        rawProviderMetadata: {
          url: session.url,
          mode: session.mode,
          metadata: session.metadata,
          invoiceCreationEnabled: true,
        },
      },
    });

    return { checkoutUrl: session.url, payment: updatedPayment };
  }

  async getSolicitorFeeInvoiceForUser(userId: string) {
    const investor = await this.prisma.investorProfile.findUnique({
      where: { userId },
      select: { id: true, fullName: true },
    });

    if (!investor) {
      throw new BadRequestException('Investor profile not found.');
    }

    const payment = await this.prisma.payment.findFirst({
      where: {
        investorId: investor.id,
        type: 'SOLICITOR_FEE',
        status: 'SUCCEEDED',
      },
      orderBy: { paidAt: 'desc' },
    });

    if (!payment) {
      throw new BadRequestException('Solicitor fee payment has not been paid.');
    }

    if (payment.provider !== 'STRIPE') {
      return {
        available: false,
        reason: 'This payment was confirmed manually, so no Stripe invoice is available.',
        paymentId: payment.id,
        provider: payment.provider,
      };
    }

    let metadata = this.getRawProviderObject(payment.rawProviderMetadata);
    let documents = this.extractStripePaymentDocuments(metadata);

    const refreshedDocuments = await this.collectStripePaymentDocumentMetadata(
      {
        id: payment.stripeCheckoutSessionId,
        invoice: metadata.invoiceId,
      },
      payment.stripePaymentIntentId,
    );

    documents = this.mergeStripePaymentDocuments(documents, refreshedDocuments);
    metadata = { ...metadata, ...documents };

    await this.prisma.payment.update({
      where: { id: payment.id },
      data: { rawProviderMetadata: metadata as Prisma.InputJsonValue },
    });

    const url = this.getPreferredStripePaymentDocumentUrl(documents);

    return {
      available: Boolean(url),
      paymentId: payment.id,
      provider: payment.provider,
      invoiceId: documents.invoiceId || null,
      invoiceStatus: documents.invoiceStatus || null,
      invoicePaid: documents.invoicePaid ?? null,
      invoiceAmountRemaining: documents.invoiceAmountRemaining ?? null,
      invoicePdfUrl: documents.invoicePdfUrl || null,
      hostedInvoiceUrl: documents.hostedInvoiceUrl || null,
      receiptUrl: documents.receiptUrl || null,
      url,
      fileName: `solicitor-fee-invoice-${investor.id.slice(0, 8)}.pdf`,
      amountPence: payment.amountPence,
      currency: payment.currency,
      paidAt: payment.paidAt,
      reason: url
        ? null
        : 'Stripe has not returned an invoice or receipt link for this payment yet.',
    };
  }

  async getSolicitorFeeInvoicePdfForUser(userId: string) {
    const invoice = await this.getSolicitorFeeInvoiceForUser(userId);

    if (
      !invoice.invoicePdfUrl ||
      !this.isStripeInvoiceSettled({
        invoicePaid: invoice.invoicePaid ?? null,
        invoiceAmountRemaining: invoice.invoiceAmountRemaining ?? null,
      })
    ) {
      throw new BadRequestException('A paid Stripe invoice PDF is not available yet.');
    }

    const response = await fetch(invoice.invoicePdfUrl);
    if (!response.ok) {
      throw new BadRequestException(
        `Unable to retrieve Stripe invoice PDF. Status: ${response.status}`,
      );
    }

    const arrayBuffer = await response.arrayBuffer();

    return {
      buffer: Buffer.from(arrayBuffer),
      fileName: invoice.fileName || 'solicitor-fee-invoice.pdf',
    };
  }

  async handleStripeWebhook(rawBody: Buffer, signature: string | undefined) {
    if (!this.stripe) {
      throw new ServiceUnavailableException('Stripe is not configured.');
    }

    const webhookSecret = this.configService.get<string>('STRIPE_WEBHOOK_SECRET');
    if (!webhookSecret) {
      throw new ServiceUnavailableException('Stripe webhook is not configured.');
    }

    if (!signature) {
      throw new BadRequestException('Missing Stripe signature.');
    }

    let event: any;
    try {
      event = this.stripe.webhooks.constructEvent(
        rawBody,
        signature,
        webhookSecret,
      );
    } catch (error: any) {
      throw new BadRequestException(
        `Stripe webhook signature verification failed: ${error.message}`,
      );
    }

    if (event.type === 'checkout.session.completed') {
      await this.handleCheckoutSessionCompleted(
        event.data.object,
        event.id,
      );
    }

    if (event.type === 'checkout.session.expired') {
      await this.handleCheckoutSessionExpired(
        event.data.object,
        event.id,
      );
    }

    if (
      event.type === 'invoice.paid' ||
      event.type === 'invoice.payment_succeeded'
    ) {
      await this.handleInvoicePaid(event.data.object, event.id);
    }

    return { received: true };
  }

  async confirmManualSolicitorFeePayment(investorId: string, actorUserId: string) {
    const investor = await this.prisma.investorProfile.findUnique({
      where: { id: investorId },
      include: { user: true },
    });

    if (!investor) {
      throw new BadRequestException('Investor not found.');
    }

    if (investor.status !== 'AWAITING_PAYMENT_CONFIRMATION') {
      throw new BadRequestException(
        `Payment confirmation can only be done in AWAITING_PAYMENT_CONFIRMATION. Current status: ${investor.status}`,
      );
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.payment.updateMany({
        where: {
          investorId,
          type: 'SOLICITOR_FEE',
          provider: 'STRIPE',
          status: 'PENDING',
        },
        data: { status: 'CANCELED' },
      });

      await tx.payment.create({
        data: {
          investorId,
          type: 'SOLICITOR_FEE',
          provider: 'MANUAL',
          status: 'SUCCEEDED',
          amountPence: investor.solicitorFeeAmountPence,
          currency: investor.solicitorFeeCurrency,
          paidAt: new Date(),
          rawProviderMetadata: { confirmedByUserId: actorUserId },
        },
      });
    });

    return this.onboardingService.updateStatus(
      investorId,
      'KYC_PENDING',
      actorUserId,
    );
  }

  private async handleCheckoutSessionCompleted(
    session: any,
    eventId: string,
  ) {
    const payment = await this.prisma.payment.findFirst({
      where: { stripeCheckoutSessionId: session.id },
      include: {
        investor: {
          include: {
            user: { select: { id: true, email: true, fullName: true } },
            assignedSolicitor: {
              select: { id: true, email: true, fullName: true },
            },
          },
        },
      },
    });

    if (!payment) {
      this.logger.warn(`Stripe session ${session.id} has no local payment.`);
      return;
    }

    if (payment.status === 'SUCCEEDED') {
      return;
    }

    const amountTotal = Number(session.amount_total || 0);
    const currency = String(session.currency || '').toLowerCase();
    const investor = payment.investor;

    if (
      amountTotal !== investor.solicitorFeeAmountPence ||
      currency !== investor.solicitorFeeCurrency ||
      amountTotal !== payment.amountPence ||
      currency !== payment.currency
    ) {
      await this.prisma.payment.update({
        where: { id: payment.id },
        data: {
          status: 'FAILED',
          rawProviderMetadata: {
            sessionId: session.id,
            eventId,
            amountTotal,
            currency,
            reason: 'amount_or_currency_mismatch',
          },
        },
      });
      this.logger.error(
        `Stripe solicitor fee mismatch for investor ${investor.id}, session ${session.id}.`,
      );
      return;
    }

    const paidAt = new Date();
    const stripePaymentIntentId =
      typeof session.payment_intent === 'string'
        ? session.payment_intent
        : session.payment_intent?.id || null;
    const paymentDocuments = await this.collectStripePaymentDocumentMetadata(
      session,
      stripePaymentIntentId,
    );

    const updateResult = await this.prisma.payment.updateMany({
      where: {
        id: payment.id,
        status: { not: 'SUCCEEDED' },
      },
      data: {
        status: 'SUCCEEDED',
        stripePaymentIntentId,
        paidAt,
        rawProviderMetadata: {
          sessionId: session.id,
          eventId,
          paymentStatus: session.payment_status,
          metadata: session.metadata,
          ...paymentDocuments,
        },
      },
    });

    if (updateResult.count === 0) {
      return;
    }

    if (investor.status === 'AWAITING_PAYMENT_CONFIRMATION') {
      await this.onboardingService.updateStatus(
        investor.id,
        'KYC_PENDING',
        investor.userId,
      );
    }

    await this.notifyStaffSolicitorFeePaymentReceived({
      investor,
      amountPence: amountTotal,
      currency,
      paidAt,
      stripeCheckoutSessionId: session.id,
      stripePaymentIntentId,
      invoicePdfUrl: paymentDocuments.invoicePdfUrl,
    });
  }

  private async notifyStaffSolicitorFeePaymentReceived(params: {
    investor: any;
    amountPence: number;
    currency: string;
    paidAt: Date;
    stripeCheckoutSessionId: string;
    stripePaymentIntentId?: string | null;
    invoicePdfUrl?: string | null;
  }) {
    try {
      const admins = await this.prisma.user.findMany({
        where: {
          role: { in: ['ADMIN', 'SUPER_ADMIN'] },
          isActive: true,
        },
        select: { id: true, email: true, fullName: true, role: true },
      });
      const solicitor = params.investor.assignedSolicitor || null;
      const recipients = [
        ...admins,
        ...(solicitor ? [{ ...solicitor, role: 'SOLICITOR' }] : []),
      ].filter(
        (recipient, index, list) =>
          recipient.email &&
          list.findIndex((item) => item.id === recipient.id) === index,
      );

      if (recipients.length === 0) {
        this.logger.warn(
          `Solicitor fee payment ${params.stripeCheckoutSessionId} succeeded, but no active admin or solicitor recipients were found.`,
        );
        return;
      }

      const amountLabel = this.formatMoney(
        params.amountPence,
        params.currency,
      );
      const payload = {
        event: 'SOLICITOR_FEE_PAYMENT_SUCCEEDED',
        investorId: params.investor.id,
        investorName: params.investor.fullName,
        investorEmail: params.investor.user.email,
        amountPence: params.amountPence,
        currency: params.currency,
        amountLabel,
        provider: 'STRIPE',
        stripeCheckoutSessionId: params.stripeCheckoutSessionId,
        stripePaymentIntentId: params.stripePaymentIntentId,
        paidAt: params.paidAt.toISOString(),
        message: `${params.investor.fullName} has paid the ${amountLabel} solicitor fee by Stripe.`,
      };

      await this.prisma.$transaction(async (tx) => {
        await tx.notification.createMany({
          data: recipients.map((recipient) => ({
            userId: recipient.id,
            type: 'STATUS_CHANGED',
            channel: 'IN_APP',
            payload,
            sentAt: params.paidAt,
          })),
        });

        await tx.auditLog.create({
          data: {
            actorUserId: params.investor.userId,
            action: 'SOLICITOR_FEE_PAYMENT_SUCCEEDED',
            entityType: 'PAYMENT',
            entityId: params.stripeCheckoutSessionId,
            metadata: {
              investorId: params.investor.id,
              amountPence: params.amountPence,
              currency: params.currency,
              provider: 'STRIPE',
              adminNotificationCount: admins.length,
              solicitorNotified: Boolean(solicitor),
            },
          },
        });
      });

      for (const recipient of recipients) {
        this.realtimeGateway.emitToUser(recipient.id, 'notification', payload);
        this.realtimeGateway.emitToUser(
          recipient.id,
          'payment:confirmed',
          payload,
        );
      }

      const emailRecipients = recipients.filter(
        (recipient) => recipient.role !== 'SOLICITOR',
      );

      await Promise.allSettled(
        emailRecipients.map((recipient) =>
          this.mailService.sendSolicitorFeePaymentReceivedNotification(
            recipient.email,
            recipient.fullName || 'Team',
            params.investor.fullName,
            params.investor.user.email,
            amountLabel,
            params.paidAt,
            params.stripeCheckoutSessionId,
            params.stripePaymentIntentId,
            params.invoicePdfUrl,
          ),
        ),
      );
    } catch (error: any) {
      this.logger.warn(
        `Unable to notify staff for solicitor fee payment ${params.stripeCheckoutSessionId}: ${error?.message || error}`,
      );
    }
  }

  private async handleCheckoutSessionExpired(
    session: any,
    eventId: string,
  ) {
    await this.prisma.payment.updateMany({
      where: {
        stripeCheckoutSessionId: session.id,
        status: 'PENDING',
      },
      data: {
        status: 'EXPIRED',
        rawProviderMetadata: {
          sessionId: session.id,
          eventId,
          paymentStatus: session.payment_status,
        },
      },
    });
  }

  private async handleInvoicePaid(invoice: any, eventId: string) {
    const metadata =
      invoice?.metadata && typeof invoice.metadata === 'object'
        ? (invoice.metadata as Record<string, unknown>)
        : {};

    const paymentId =
      typeof metadata.paymentId === 'string' ? metadata.paymentId : null;
    const invoiceId = typeof invoice?.id === 'string' ? invoice.id : null;

    const payment = paymentId
      ? await this.prisma.payment.findUnique({ where: { id: paymentId } })
      : invoiceId
        ? await this.prisma.payment.findFirst({
            where: {
              rawProviderMetadata: {
                path: ['invoiceId'],
                equals: invoiceId,
              },
            },
          })
        : null;

    if (!payment) {
      this.logger.warn(
        `Stripe invoice.paid ${invoiceId || 'unknown'} has no local payment.`,
      );
      return;
    }

    const paymentDocuments = await this.collectStripePaymentDocumentMetadata(
      {
        invoice: invoice,
      },
      payment.stripePaymentIntentId,
    );

    const existingMetadata = this.getRawProviderObject(payment.rawProviderMetadata);

    await this.prisma.payment.update({
      where: { id: payment.id },
      data: {
        rawProviderMetadata: {
          ...existingMetadata,
          eventId,
          ...this.mergeStripePaymentDocuments(
            this.extractStripePaymentDocuments(existingMetadata),
            paymentDocuments,
          ),
        },
      },
    });
  }

  private async cancelStalePendingStripePayments(
    investorId: string,
    amountPence: number,
    currency: string,
  ) {
    // Stripe sessions expire after 24 hours. 
    // We'll treat anything older than 23 hours as stale to be safe.
    const staleAt = new Date(Date.now() - 23 * 60 * 60 * 1000);

    await this.prisma.payment.updateMany({
      where: {
        investorId,
        type: 'SOLICITOR_FEE',
        provider: 'STRIPE',
        status: 'PENDING',
        OR: [
          { amountPence: { not: amountPence } },
          { currency: { not: currency } },
          { createdAt: { lt: staleAt } },
        ],
      },
      data: { status: 'EXPIRED' },
    });
  }

  private getStoredCheckoutUrl(metadata: unknown) {
    if (!metadata || typeof metadata !== 'object') {
      return null;
    }

    const url = (metadata as Record<string, unknown>).url;
    return typeof url === 'string' && url.startsWith('https://')
      ? url
      : null;
  }

  private getRawProviderObject(metadata: unknown) {
    return metadata && typeof metadata === 'object'
      ? (metadata as Record<string, unknown>)
      : {};
  }

  private extractStripePaymentDocuments(
    metadata: Record<string, unknown>,
  ): StripePaymentDocuments {
    const invoiceId =
      typeof metadata.invoiceId === 'string' ? metadata.invoiceId : null;
    const invoiceStatus =
      typeof metadata.invoiceStatus === 'string' ? metadata.invoiceStatus : null;
    const invoicePaid =
      typeof metadata.invoicePaid === 'boolean' ? metadata.invoicePaid : null;
    const invoiceAmountRemaining =
      typeof metadata.invoiceAmountRemaining === 'number'
        ? metadata.invoiceAmountRemaining
        : null;
    const invoicePdfUrl =
      typeof metadata.invoicePdfUrl === 'string' ? metadata.invoicePdfUrl : null;
    const hostedInvoiceUrl =
      typeof metadata.hostedInvoiceUrl === 'string'
        ? metadata.hostedInvoiceUrl
        : null;
    const receiptUrl =
      typeof metadata.receiptUrl === 'string' ? metadata.receiptUrl : null;

    return {
      invoiceId,
      invoiceStatus,
      invoicePaid,
      invoiceAmountRemaining,
      invoicePdfUrl,
      hostedInvoiceUrl,
      receiptUrl,
    };
  }

  private async collectStripePaymentDocumentMetadata(
    session: any,
    paymentIntentId?: string | null,
  ): Promise<StripePaymentDocuments> {
    const documents: StripePaymentDocuments = {
      invoiceId: null,
      invoiceStatus: null,
      invoicePaid: null,
      invoiceAmountRemaining: null,
      invoicePdfUrl: null,
      hostedInvoiceUrl: null,
      receiptUrl: null,
    };

    if (!this.stripe) {
      return documents;
    }

    try {
      let hydratedSession = session;
      if (session?.id) {
        hydratedSession = await this.stripe.checkout.sessions.retrieve(
          session.id,
          { expand: ['invoice', 'payment_intent.latest_charge'] },
        );
      }

      const invoice = hydratedSession?.invoice;
      const invoiceId =
        typeof invoice === 'string'
          ? invoice
          : typeof invoice?.id === 'string'
            ? invoice.id
            : null;

      if (invoiceId) {
        const invoiceObject =
          typeof invoice === 'string'
            ? await this.stripe.invoices.retrieve(invoiceId)
            : invoice;

        documents.invoiceId = invoiceId;
        documents.invoiceStatus =
          typeof invoiceObject?.status === 'string' ? invoiceObject.status : null;
        documents.invoicePaid =
          typeof invoiceObject?.paid === 'boolean' ? invoiceObject.paid : null;
        documents.invoiceAmountRemaining =
          typeof invoiceObject?.amount_remaining === 'number'
            ? invoiceObject.amount_remaining
            : null;
        documents.invoicePdfUrl =
          typeof invoiceObject?.invoice_pdf === 'string'
            ? invoiceObject.invoice_pdf
            : null;
        documents.hostedInvoiceUrl =
          typeof invoiceObject?.hosted_invoice_url === 'string'
            ? invoiceObject.hosted_invoice_url
            : null;
      }

      const paymentIntent =
        typeof hydratedSession?.payment_intent === 'object'
          ? hydratedSession.payment_intent
          : null;
      const resolvedPaymentIntentId =
        paymentIntentId ||
        (typeof hydratedSession?.payment_intent === 'string'
          ? hydratedSession.payment_intent
          : paymentIntent?.id || null);

      const hydratedPaymentIntent =
        paymentIntent ||
        (resolvedPaymentIntentId
          ? await this.stripe.paymentIntents.retrieve(resolvedPaymentIntentId, {
              expand: ['latest_charge'],
            })
          : null);

      const latestCharge = hydratedPaymentIntent?.latest_charge;
      documents.receiptUrl =
        typeof latestCharge === 'object' &&
        typeof latestCharge?.receipt_url === 'string'
          ? latestCharge.receipt_url
          : null;
    } catch (error: any) {
      this.logger.warn(
        `Unable to collect Stripe invoice metadata for session ${session?.id || 'unknown'}: ${error?.message || error}`,
      );
    }

    return documents;
  }

  private mergeStripePaymentDocuments(
    existing: StripePaymentDocuments,
    incoming: StripePaymentDocuments,
  ): StripePaymentDocuments {
    return {
      invoiceId: incoming.invoiceId || existing.invoiceId,
      invoiceStatus: incoming.invoiceStatus || existing.invoiceStatus,
      invoicePaid: incoming.invoicePaid ?? existing.invoicePaid,
      invoiceAmountRemaining:
        incoming.invoiceAmountRemaining ?? existing.invoiceAmountRemaining,
      invoicePdfUrl: incoming.invoicePdfUrl || existing.invoicePdfUrl,
      hostedInvoiceUrl:
        incoming.hostedInvoiceUrl || existing.hostedInvoiceUrl,
      receiptUrl: incoming.receiptUrl || existing.receiptUrl,
    };
  }

  private getPreferredStripePaymentDocumentUrl(
    documents: StripePaymentDocuments,
  ) {
    if (!this.isStripeInvoiceSettled(documents)) {
      return documents.receiptUrl || null;
    }

    return (
      documents.invoicePdfUrl ||
      documents.receiptUrl ||
      documents.hostedInvoiceUrl ||
      null
    );
  }

  private isStripeInvoiceSettled(documents: {
    invoicePaid: boolean | null;
    invoiceAmountRemaining: number | null;
  }) {
    return (
      documents.invoicePaid === true ||
      documents.invoiceAmountRemaining === 0
    );
  }

  private formatMoney(amountPence: number, currency: string) {
    return new Intl.NumberFormat('en-GB', {
      style: 'currency',
      currency: currency.toUpperCase(),
    }).format(amountPence / 100);
  }

  private getStripeReturnUrl(result: 'success' | 'cancel') {
    const explicit = this.configService.get<string>(
      result === 'success' ? 'STRIPE_SUCCESS_URL' : 'STRIPE_CANCEL_URL',
    );
    if (explicit) {
      return explicit;
    }

    const appUrl =
      this.configService.get<string>('APP_URL') ||
      this.configService.get<string>('FRONTEND_URL') ||
      'http://localhost:5173';
    const status = result === 'success' ? 'success' : 'cancel';
    return `${appUrl}/app/payments/solicitor-fee/${status}?session_id={CHECKOUT_SESSION_ID}`;
  }
}
