import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { MailService } from '../mail/mail.service';

const SOLICITOR_FEE_DEFAULT_KEY = 'solicitorFeeDefault';
const BROKER_DOCUMENT_TYPES_KEY = 'brokerDocumentTypes';
const DEFAULT_SOLICITOR_FEE = {
  amountPence: 60000,
  currency: 'gbp',
};
const DEFAULT_BROKER_DOCUMENT_TYPES = [
  {
    value: 'BROKER_FINANCIALS',
    label: 'Financials',
    subtext: 'Current year management accounts',
  },
  {
    value: 'BROKER_FORECAST',
    label: 'Four-Year Cashflow Forecast',
    subtext: 'Financial projections',
  },
  {
    value: 'BROKER_INSURER_LETTER',
    label: 'Insurance Confirmation Letter',
    subtext: 'Cover summary by portfolio',
  },
  {
    value: 'BROKER_VALUER_LETTER',
    label: 'Valuer confirmation letter',
    subtext: 'Group & portfolio-wise values',
  },
  {
    value: 'BROKER_PORTFOLIO_DETAILS',
    label: 'Portfolio & property-level details',
    subtext: 'Full list of portfolio and property data',
  },
  {
    value: 'BROKER_ADDITIONAL',
    label: 'Additional Document',
    subtext: 'Custom document with unique title/desc',
  },
] as const;

type BrokerDocumentTypeValue =
  (typeof DEFAULT_BROKER_DOCUMENT_TYPES)[number]['value'];

type BrokerDocumentTypeSetting = {
  value: BrokerDocumentTypeValue;
  label: string;
  subtext: string;
};

@Injectable()
export class PlatformSettingsService {
  private readonly logger = new Logger(PlatformSettingsService.name);

  constructor(
    private prisma: PrismaService,
    private mailService: MailService,
  ) {}

  async getSolicitorFeeDefault() {
    const setting = await this.prisma.platformSetting.findUnique({
      where: { key: SOLICITOR_FEE_DEFAULT_KEY },
    });

    return this.normalizeSolicitorFeeValue(setting?.value);
  }

  async getBrokerDocumentTypes() {
    const setting = await this.prisma.platformSetting.findUnique({
      where: { key: BROKER_DOCUMENT_TYPES_KEY },
    });

    return this.normalizeBrokerDocumentTypesValue(setting?.value);
  }

  async updateBrokerDocumentTypes(body: any, actorUserId: string) {
    const value = this.normalizeBrokerDocumentTypesInput(
      body?.documentTypes ?? body,
    );

    const setting = await this.prisma.platformSetting.upsert({
      where: { key: BROKER_DOCUMENT_TYPES_KEY },
      create: {
        key: BROKER_DOCUMENT_TYPES_KEY,
        value,
        updatedByUserId: actorUserId,
      },
      update: {
        value,
        updatedByUserId: actorUserId,
      },
    });

    await this.prisma.auditLog.create({
      data: {
        actorUserId,
        action: 'BROKER_DOCUMENT_TYPES_UPDATED',
        entityType: 'PLATFORM_SETTING',
        entityId: setting.id,
        metadata: { documentTypes: value },
      },
    });

    return this.normalizeBrokerDocumentTypesValue(setting.value);
  }

  async updateSolicitorFeeDefault(body: any, actorUserId: string) {
    const value = this.normalizeSolicitorFeeInput(body);

    const { setting, actor, solicitors } = await this.prisma.$transaction(
      async (tx) => {
        const updatedSetting = await tx.platformSetting.upsert({
          where: { key: SOLICITOR_FEE_DEFAULT_KEY },
          create: {
            key: SOLICITOR_FEE_DEFAULT_KEY,
            value,
            updatedByUserId: actorUserId,
          },
          update: {
            value,
            updatedByUserId: actorUserId,
          },
        });

        const [actorUser, activeSolicitors] = await Promise.all([
          tx.user.findUnique({
            where: { id: actorUserId },
            select: { fullName: true, email: true },
          }),
          tx.user.findMany({
            where: { role: 'SOLICITOR', isActive: true },
            select: { id: true, email: true, fullName: true },
          }),
        ]);

        await tx.auditLog.create({
          data: {
            actorUserId,
            action: 'SOLICITOR_FEE_DEFAULT_UPDATED',
            entityType: 'PLATFORM_SETTING',
            entityId: updatedSetting.id,
            metadata: {
              ...value,
              solicitorNotificationCount: activeSolicitors.length,
            },
          },
        });

        return {
          setting: updatedSetting,
          actor: actorUser,
          solicitors: activeSolicitors,
        };
      },
    );

    await this.notifySolicitorsOfFeeDefaultUpdate(
      solicitors,
      value,
      actor?.fullName || actor?.email || 'Super Admin',
    );

    return this.normalizeSolicitorFeeValue(setting.value);
  }

  private async notifySolicitorsOfFeeDefaultUpdate(
    solicitors: Array<{ email: string; fullName: string | null }>,
    value: { amountPence: number; currency: string },
    updatedByName: string,
  ) {
    if (solicitors.length === 0) {
      return;
    }

    const amountLabel = new Intl.NumberFormat('en-GB', {
      style: 'currency',
      currency: value.currency.toUpperCase(),
    }).format(value.amountPence / 100);

    const results = await Promise.allSettled(
      solicitors.map((solicitor) =>
        this.mailService.sendSolicitorFeeDefaultUpdated(
          solicitor.email,
          solicitor.fullName || solicitor.email,
          amountLabel,
          updatedByName,
        ),
      ),
    );

    const failedCount = results.filter(
      (result) => result.status === 'rejected',
    ).length;
    if (failedCount > 0) {
      this.logger.warn(
        `Solicitor fee update email failed for ${failedCount} solicitor(s).`,
      );
    }
  }

  normalizeSolicitorFeeInput(body: any) {
    const amountPence = this.parseAmountPence(
      body?.amountPence ?? body?.solicitorFeeAmountPence,
      body?.amountPounds ?? body?.solicitorFeeAmountPounds,
    );
    const currency = this.normalizeCurrency(body?.currency);

    return { amountPence, currency };
  }

  private normalizeBrokerDocumentTypesInput(raw: unknown) {
    if (!Array.isArray(raw)) {
      throw new BadRequestException('Broker document types must be an array.');
    }

    const incoming = new Map<string, Record<string, unknown>>();
    for (const item of raw) {
      if (!item || typeof item !== 'object' || Array.isArray(item)) {
        continue;
      }

      const record = item as Record<string, unknown>;
      if (typeof record.value === 'string') {
        incoming.set(record.value.trim().toUpperCase(), record);
      }
    }

    return DEFAULT_BROKER_DOCUMENT_TYPES.map((defaults) => {
      const override = incoming.get(defaults.value);
      const label = this.normalizeBrokerDocumentTypeText(
        override?.label,
        defaults.label,
        'Document type label',
      );
      const subtext = this.normalizeBrokerDocumentTypeText(
        override?.subtext,
        '',
        'Document type description',
        true,
      );

      return {
        value: defaults.value,
        label,
        subtext,
      };
    });
  }

  private normalizeBrokerDocumentTypesValue(
    value: unknown,
  ): BrokerDocumentTypeSetting[] {
    if (!Array.isArray(value)) {
      return DEFAULT_BROKER_DOCUMENT_TYPES.map((type) => ({ ...type }));
    }

    try {
      return this.normalizeBrokerDocumentTypesInput(value);
    } catch {
      return DEFAULT_BROKER_DOCUMENT_TYPES.map((type) => ({ ...type }));
    }
  }

  private normalizeBrokerDocumentTypeText(
    value: unknown,
    fallback: string,
    fieldName: string,
    allowBlank = false,
  ) {
    const text = typeof value === 'string' ? value.trim() : '';
    const normalized = text || fallback;

    if (!normalized && !allowBlank) {
      throw new BadRequestException(`${fieldName} is required.`);
    }

    const maxLength = fieldName.includes('description') ? 180 : 120;
    if (normalized.length > maxLength) {
      throw new BadRequestException(
        `${fieldName} must be ${maxLength} characters or fewer.`,
      );
    }

    return normalized;
  }

  private normalizeSolicitorFeeValue(value: unknown) {
    const source =
      value && typeof value === 'object'
        ? (value as Record<string, unknown>)
        : DEFAULT_SOLICITOR_FEE;

    try {
      return {
        amountPence: this.parseAmountPence(source.amountPence, undefined),
        currency: this.normalizeCurrency(source.currency),
      };
    } catch {
      return DEFAULT_SOLICITOR_FEE;
    }
  }

  private parseAmountPence(rawPence: unknown, rawPounds: unknown) {
    if (rawPence !== undefined && rawPence !== null && rawPence !== '') {
      const amountPence = Number(rawPence);
      if (Number.isInteger(amountPence) && amountPence > 0) {
        return amountPence;
      }
      throw new BadRequestException('Solicitor fee amount must be positive.');
    }

    if (rawPounds !== undefined && rawPounds !== null && rawPounds !== '') {
      const amountPounds = Number(rawPounds);
      if (Number.isFinite(amountPounds) && amountPounds > 0) {
        return Math.round(amountPounds * 100);
      }
    }

    throw new BadRequestException('Solicitor fee amount is required.');
  }

  private normalizeCurrency(rawCurrency: unknown) {
    const currency =
      typeof rawCurrency === 'string' && rawCurrency.trim()
        ? rawCurrency.trim().toLowerCase()
        : 'gbp';

    if (currency !== 'gbp') {
      throw new BadRequestException('Solicitor fee currency must be GBP.');
    }

    return currency;
  }
}
