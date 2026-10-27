export type BrokerDocTypeValue =
  | 'BROKER_FINANCIALS'
  | 'BROKER_FORECAST'
  | 'BROKER_INSURER_LETTER'
  | 'BROKER_VALUER_LETTER'
  | 'BROKER_PORTFOLIO_DETAILS'
  | 'BROKER_ADDITIONAL';

export type BrokerDocTypeOption = {
  value: BrokerDocTypeValue;
  label: string;
  subtext: string;
};

export const DEFAULT_BROKER_DOC_TYPES: BrokerDocTypeOption[] = [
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
];

const DEFAULT_BROKER_DOC_TYPE_BY_VALUE = new Map(
  DEFAULT_BROKER_DOC_TYPES.map((type) => [type.value, type]),
);

const LEGACY_DEFAULT_LABELS: Partial<Record<BrokerDocTypeValue, string[]>> = {
  BROKER_FINANCIALS: ['Signed & audited financials'],
};

const isBrokerDocTypeValue = (value: unknown): value is BrokerDocTypeValue =>
  typeof value === 'string' &&
  DEFAULT_BROKER_DOC_TYPE_BY_VALUE.has(value as BrokerDocTypeValue);

const readString = (value: unknown) =>
  typeof value === 'string' ? value.trim() : '';

export function normalizeBrokerDocTypes(value: unknown): BrokerDocTypeOption[] {
  const incoming = new Map<BrokerDocTypeValue, Partial<BrokerDocTypeOption>>();

  if (Array.isArray(value)) {
    value.forEach((item) => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) {
        return;
      }

      const record = item as Record<string, unknown>;
      if (!isBrokerDocTypeValue(record.value)) {
        return;
      }

      incoming.set(record.value, {
        label: readString(record.label),
        subtext: readString(record.subtext),
      });
    });
  }

  return DEFAULT_BROKER_DOC_TYPES.map((defaults) => {
    const override = incoming.get(defaults.value);
    return {
      value: defaults.value,
      label: override?.label || defaults.label,
      subtext: override?.subtext ?? defaults.subtext,
    };
  });
}

export function getBrokerDocTypeDefaults(
  docType: string | null | undefined,
  documentTypes: BrokerDocTypeOption[] = DEFAULT_BROKER_DOC_TYPES,
) {
  return (
    documentTypes.find((type) => type.value === docType) ??
    documentTypes[0] ??
    DEFAULT_BROKER_DOC_TYPES[0]
  );
}

export function resolveBrokerDocumentTitle(
  docType: string | null | undefined,
  metadataTitle: unknown,
  documentTypes: BrokerDocTypeOption[] = DEFAULT_BROKER_DOC_TYPES,
) {
  const cleanTitle = readString(metadataTitle);
  if (!isBrokerDocTypeValue(docType)) {
    return cleanTitle;
  }

  const defaults = getBrokerDocTypeDefaults(docType, documentTypes);
  const legacyLabels = LEGACY_DEFAULT_LABELS[docType] || [];

  if (
    !cleanTitle ||
    cleanTitle === defaults.label ||
    legacyLabels.includes(cleanTitle)
  ) {
    return defaults.label;
  }

  return cleanTitle;
}

export function getBrokerDocTypeLabels(documentTypes?: BrokerDocTypeOption[]) {
  return (documentTypes || []).reduce<Record<string, string>>((labels, type) => {
    labels[type.value] = type.label;
    return labels;
  }, {});
}

export function buildBrokerDocumentMetadata(
  title: string,
  description: string,
  defaults: BrokerDocTypeOption,
) {
  const cleanTitle = title.trim();
  const cleanDescription = description.trim();

  return {
    ...(cleanTitle && cleanTitle !== defaults.label
      ? { title: cleanTitle }
      : {}),
    ...(cleanDescription ? { description: cleanDescription } : {}),
  };
}

export function buildBrokerDocumentPreviewMetadata(
  title: string,
  description: string,
  defaults: BrokerDocTypeOption,
) {
  return {
    title: title.trim() || defaults.label,
    description: description.trim(),
  };
}
