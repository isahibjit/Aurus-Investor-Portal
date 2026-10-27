import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Building2,
  ChevronDown,
  Download,
  Eye,
  FileText,
  Lock,
  PieChart,
  Search,
  ShieldCheck,
  TrendingUp,
  type LucideIcon,
} from 'lucide-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import toast from 'react-hot-toast';
import { Dialog, DialogContent } from '../../components/ui/Dialog';
import { Card } from '../../components/ui/Card';
import { PageHeader } from '../../components/layout/PageHeader';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { useAuth } from '../../contexts/AuthContext';
import { NDAModal } from '../../components/broker/NDAModal';
import { BrokerOnboardingForm } from '../../components/broker/BrokerOnboardingForm';
import api from '../../lib/api';
import { DocumentPreviewDialog } from '../../components/documents/DocumentPreviewDialog';
import {
  closePreparedExternalWindow,
  openExternalUrl,
  prepareExternalWindow,
  type PreparedExternalWindow,
} from '../../lib/externalWindow';
import {
  DEFAULT_BROKER_DOC_TYPES,
  normalizeBrokerDocTypes,
  resolveBrokerDocumentTitle,
  type BrokerDocTypeOption,
  type BrokerDocTypeValue,
} from '../../lib/brokerDocumentTypes';

type BrokerDocument = {
  id: string;
  fileName: string;
  mimeType: string;
  sizeBytes: string;
  folderKey?: string;
  docType?: string | null;
  accessLevel?: string;
  metadata?: {
    title?: string;
    description?: string;
  } | null;
};

type DocumentAccessFilter = 'ALL' | 'PROTECTED' | 'DOWNLOADABLE';
type BrokerDocumentTypeConfig = {
  title: string;
  subtext: string;
  icon: LucideIcon;
};
type BrokerDocumentGroup = {
  key: string;
  config: BrokerDocumentTypeConfig;
  documents: BrokerDocument[];
  isStandalone?: boolean;
};

const DOC_TYPE_ICONS: Record<BrokerDocTypeValue, LucideIcon> = {
  BROKER_FINANCIALS: PieChart,
  BROKER_FORECAST: TrendingUp,
  BROKER_INSURER_LETTER: ShieldCheck,
  BROKER_VALUER_LETTER: Building2,
  BROKER_PORTFOLIO_DETAILS: FileText,
  BROKER_ADDITIONAL: FileText,
};

const isDownloadableDocument = (doc?: BrokerDocument | null) =>
  doc?.accessLevel === 'PUBLIC_TO_AUTHORIZED';

const isAdditionalBrokerDocument = (doc?: BrokerDocument | null) =>
  doc?.docType === 'BROKER_ADDITIONAL';

const getDocumentTypeConfig = (
  doc: BrokerDocument | null | undefined,
  documentTypes: BrokerDocTypeOption[],
) => {
  if (!doc?.docType || isAdditionalBrokerDocument(doc)) {
    return undefined;
  }

  const configuredType = documentTypes.find(
    (type) => type.value === doc.docType,
  );
  if (!configuredType) {
    return undefined;
  }

  return {
    title: configuredType.label,
    subtext: configuredType.subtext,
    icon: DOC_TYPE_ICONS[configuredType.value] ?? FileText,
  };
};

const getBrokerDocumentTitle = (
  doc: BrokerDocument,
  documentTypes: BrokerDocTypeOption[] = DEFAULT_BROKER_DOC_TYPES,
) => {
  if (isAdditionalBrokerDocument(doc)) {
    return doc.metadata?.title?.trim() || doc.fileName;
  }

  return (
    resolveBrokerDocumentTitle(
      doc.docType,
      doc.metadata?.title,
      documentTypes,
    ) ||
    getDocumentTypeConfig(doc, documentTypes)?.title ||
    doc.fileName
  );
};

const getBrokerDocumentDescription = (doc: BrokerDocument) => {
  const metadataDescription = doc.metadata?.description?.trim();
  if (typeof doc.metadata?.description === 'string') {
    return metadataDescription || null;
  }

  return null;
};

const buildBrokerDocumentGroups = (
  documents: BrokerDocument[],
  documentTypes: BrokerDocTypeOption[],
): BrokerDocumentGroup[] => {
  const grouped = new Map<string, BrokerDocumentGroup>();

  documents.forEach((doc) => {
    const configuredType = getDocumentTypeConfig(doc, documentTypes);
    const docTitle = getBrokerDocumentTitle(doc, documentTypes);
    const config = configuredType ?? {
      title: docTitle,
      subtext: '',
      icon: FileText,
    };
    const key = configuredType
      ? doc.docType || doc.id
      : `standalone-${docTitle.toLowerCase()}`;
    const isStandalone = !configuredType;
    const existingGroup = grouped.get(key);

    if (existingGroup) {
      existingGroup.documents.push(doc);
      return;
    }

    grouped.set(key, {
      key,
      config: { ...config },
      documents: [doc],
      isStandalone,
    });
  });

  const groups = Array.from(grouped.values());
  groups.forEach((group) => {
    if (group.documents.length === 1 && !group.isStandalone) {
      const singleDocTitle = getBrokerDocumentTitle(
        group.documents[0],
        documentTypes,
      );
      if (singleDocTitle) {
        group.config.title = singleDocTitle;
      }
    }
  });

  return groups;
};

const ACCESS_FILTER_OPTIONS: Array<{
  value: DocumentAccessFilter;
  label: string;
}> = [
  { value: 'ALL', label: 'All documents' },
  { value: 'PROTECTED', label: 'Read only' },
  { value: 'DOWNLOADABLE', label: 'Download enabled' },
];

const getDocumentAccessPresentation = (doc?: BrokerDocument | null) => {
  if (!doc) {
    return {
      badge: 'Not published',
      badgeClass: 'border-border bg-surface-muted text-text-secondary',
      cardClass: 'cursor-default border-border bg-surface text-text-secondary',
      iconClass: 'border-border bg-surface-muted text-text-secondary/60',
      statusText: 'Awaiting administrator upload',
      actionText: 'Locked',
      ActionIcon: Lock,
    };
  }

  if (isDownloadableDocument(doc)) {
    return {
      badge: 'Download enabled',
      badgeClass: 'border-success/35 bg-success/15 text-success',
      cardClass:
        'cursor-pointer border-success/45 bg-surface hover:bg-success/5',
      iconClass: 'border-success/35 bg-success/10 text-success',
      statusText: 'Visible document',
      actionText: 'Open file',
      ActionIcon: Download,
    };
  }

  return {
    badge: 'Read only',
    badgeClass: 'border-primary/35 bg-primary/10 text-primary',
    cardClass: 'cursor-pointer border-primary/35 bg-surface hover:bg-primary/5',
    iconClass: 'border-primary/35 bg-primary/10 text-primary',
    statusText: 'Read-only after NDA',
    actionText: 'View document',
    ActionIcon: Eye,
  };
};

function BrokerDocumentItem({
  doc,
  icon: Icon,
  index,
  documentTypes,
  onOpen,
}: {
  doc: BrokerDocument;
  icon: LucideIcon;
  index: string;
  documentTypes: BrokerDocTypeOption[];
  onOpen: (doc: BrokerDocument) => void;
}) {
  const access = getDocumentAccessPresentation(doc);
  const ActionIcon = access.ActionIcon;
  const title = getBrokerDocumentTitle(doc, documentTypes);
  const description = getBrokerDocumentDescription(doc);

  return (
    <button
      type="button"
      onClick={() => onOpen(doc)}
      className={`group flex w-full items-start gap-3 rounded-lg border border-border/70 bg-background/60 p-3 text-left transition-colors duration-200 hover:bg-surface-muted/45 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/20 focus-visible:ring-offset-2 ${access.cardClass}`}
    >
      <span className="mt-2 flex w-8 shrink-0 justify-end text-xs font-semibold tabular-nums text-text-secondary">
        {index}
      </span>
      <div
        className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border ${access.iconClass}`}
      >
        <Icon size={17} strokeWidth={2.25} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <h4
              className="line-clamp-1 text-sm font-semibold text-text-primary"
              title={title}
            >
              {title}
            </h4>
            {description && (
              <p className="mt-1 line-clamp-2 text-xs leading-relaxed text-text-secondary">
                {description}
              </p>
            )}
            <p
              className="mt-2 truncate text-[11px] font-medium text-text-secondary/80"
              title={doc.fileName}
            >
              {doc.fileName}
            </p>
          </div>
          <span
            className={`inline-flex w-fit shrink-0 items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-semibold ${access.badgeClass}`}
          >
            <ActionIcon size={12} />
            {access.badge}
          </span>
        </div>
      </div>
    </button>
  );
}

function BrokerAccessColumn({
  title,
  description,
  count,
  groups,
  documentTypes,
  icon: Icon,
  tone,
  onOpenDocument,
}: {
  title: string;
  description: string;
  count: number;
  groups: BrokerDocumentGroup[];
  documentTypes: BrokerDocTypeOption[];
  icon: LucideIcon;
  tone: 'primary' | 'success';
  onOpenDocument: (doc: BrokerDocument) => void;
}) {
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>(
    {},
  );
  const isReadOnly = tone === 'primary';
  const accentClass = isReadOnly
    ? 'border-primary/25 bg-primary/10 text-primary'
    : 'border-success/30 bg-success/10 text-success';
  const chipClass = isReadOnly
    ? 'border-primary/25 bg-primary/5 text-primary'
    : 'border-success/30 bg-success/5 text-success';
  const headerClass = isReadOnly
    ? 'border-primary/20 bg-primary/5'
    : 'border-success/20 bg-success/5';
  const emptyCopy = isReadOnly
    ? 'No read-only documents match this view.'
    : 'No download-enabled documents match this view.';
  const toggleGroup = (groupKey: string) => {
    setExpandedGroups((current) => ({
      ...current,
      [groupKey]: !(current[groupKey] ?? false),
    }));
  };

  return (
    <Card className="flex min-h-[420px] flex-col overflow-hidden border border-border bg-surface p-0 shadow-sm">
      <div className={`border-b px-5 py-4 sm:px-6 ${headerClass}`}>
        <div className="flex items-start justify-between gap-4">
          <div className="flex min-w-0 items-start gap-3">
            <div
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border ${accentClass}`}
            >
              <Icon size={21} strokeWidth={2.25} />
            </div>
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base font-semibold leading-snug text-text-primary">
                  {title}
                </h3>
                <span
                  className={`rounded-md border px-2 py-0.5 text-xs font-semibold ${chipClass}`}
                >
                  {count}
                </span>
              </div>
              <p className="text-xs leading-relaxed text-text-secondary">
                {description}
              </p>
            </div>
          </div>
        </div>
      </div>

      <div className="flex flex-1 flex-col divide-y divide-border/80">
        {groups.length > 0 ? (
          groups.map((group, groupIndex) => {
            const GroupIcon = group.config.icon || FileText;
            const isExpanded = expandedGroups[group.key] ?? false;

            return (
              <section key={group.key} className="bg-surface">
                <button
                  type="button"
                  aria-expanded={isExpanded}
                  onClick={() => toggleGroup(group.key)}
                  className="group flex w-full items-center justify-between gap-4 px-5 py-4 text-left transition-colors duration-150 hover:bg-surface-muted/35 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/20 sm:px-6"
                >
                  <div className="flex min-w-0 items-center gap-4">
                    <span className="flex w-6 shrink-0 justify-end text-xs font-semibold tabular-nums text-text-secondary">
                      {groupIndex + 1}.
                    </span>
                    <div className="flex min-w-0 items-center gap-3">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-surface-muted text-primary transition-colors group-hover:border-primary/25">
                        <GroupIcon size={18} strokeWidth={2.25} />
                      </div>
                      <div className="min-w-0">
                        <h4 className="text-sm font-semibold leading-snug text-text-primary">
                          {group.config.title}
                        </h4>
                      </div>
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <span className="hidden items-center gap-1.5 rounded-md border border-border bg-surface-muted px-2.5 py-1 text-xs font-semibold text-text-secondary sm:inline-flex">
                      <FileText size={12} />
                      {group.documents.length}{' '}
                      {group.documents.length === 1 ? 'file' : 'files'}
                    </span>
                    <span
                      className={`flex h-8 w-8 items-center justify-center rounded-md border bg-background transition-colors duration-150 ${
                        isExpanded
                          ? 'border-primary/35 text-primary'
                          : 'border-border text-text-secondary group-hover:border-primary/25 group-hover:text-primary'
                      }`}
                    >
                      <ChevronDown
                        size={16}
                        className={`transition-transform duration-200 ease-out ${isExpanded ? 'rotate-180' : ''}`}
                      />
                    </span>
                  </div>
                </button>
                <div
                  className={`grid transition-[grid-template-rows,opacity] duration-200 ease-out ${
                    isExpanded
                      ? 'grid-rows-[1fr] opacity-100'
                      : 'grid-rows-[0fr] opacity-0'
                  }`}
                >
                  <div className="overflow-hidden">
                    <div className="flex flex-col gap-2 px-4 pb-5 sm:px-5">
                      {group.documents.map((doc, docIndex) => (
                        <BrokerDocumentItem
                          key={doc.id}
                          doc={doc}
                          icon={GroupIcon}
                          index={`${groupIndex + 1}.${docIndex + 1}`}
                          documentTypes={documentTypes}
                          onOpen={onOpenDocument}
                        />
                      ))}
                    </div>
                  </div>
                </div>
              </section>
            );
          })
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center px-6 py-14 text-center">
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-lg border border-border bg-surface-muted text-text-secondary">
              <Search size={21} />
            </div>
            <p className="text-sm font-semibold text-text-primary">
              {emptyCopy}
            </p>
            <p className="mt-1 max-w-xs text-xs leading-relaxed text-text-secondary">
              Clear the search or switch access filters to show more broker
              documents.
            </p>
          </div>
        )}
      </div>
    </Card>
  );
}

export default function BrokerDashboard() {
  const { user, refreshUser } = useAuth();
  const queryClient = useQueryClient();
  const [searchTerm, setSearchTerm] = useState('');
  const [accessFilter, setAccessFilter] = useState<DocumentAccessFilter>('ALL');
  const [showNDA, setShowNDA] = useState(false);
  const showOnboarding = !!user && !user.metadata?.onboardingCompleted;
  const [documentToPreview, setDocumentToPreview] =
    useState<BrokerDocument | null>(null);

  // Automatically show NDA modal on mount ONLY IF onboarding is completed
  React.useEffect(() => {
    if (user && !user.brokerNdaSigned && user.metadata?.onboardingCompleted) {
      setShowNDA(true);
    } else {
      setShowNDA(false);
    }
  }, [user]);

  const { data: documents = [] } = useQuery<BrokerDocument[]>({
    queryKey: ['documents', 'BROKER_GLOBAL_DOCS'],
    queryFn: async () => {
      const res = await api.get<BrokerDocument[]>('documents', {
        params: { folderKey: 'BROKER_GLOBAL_DOCS' },
      });
      return res.data;
    },
    enabled: !!user?.id,
  });
  const { data: brokerDocumentTypeSettings } = useQuery({
    queryKey: ['platform-settings', 'broker-document-types'],
    queryFn: async () => {
      const res = await api.get('platform-settings/broker-document-types');
      return normalizeBrokerDocTypes(res.data);
    },
    enabled: !!user?.id,
  });
  const brokerDocTypes = useMemo(
    () => normalizeBrokerDocTypes(brokerDocumentTypeSettings),
    [brokerDocumentTypeSettings],
  );
  const downloadMutation = useMutation({
    mutationFn: async ({
      documentId,
      preparedWindow,
    }: {
      documentId: string;
      preparedWindow?: PreparedExternalWindow;
    }) => {
      const res = await api.get(`documents/${documentId}/download-url`, {
        params: { download: 1 },
      });
      return {
        url: res.data?.url as string,
        preparedWindow,
      };
    },
    onSuccess: ({ url, preparedWindow }) => {
      if (url) {
        openExternalUrl(url, preparedWindow);
        return;
      }

      closePreparedExternalWindow(preparedWindow);
      toast.error('Download URL was not returned.');
    },
    onError: (error: any, variables) => {
      closePreparedExternalWindow(variables?.preparedWindow);
      const message =
        error?.response?.data?.message || 'Unable to open document.';
      toast.error(Array.isArray(message) ? message.join(', ') : message);
    },
  });

  const openBrokerDocument = (doc: BrokerDocument) => {
    setDocumentToPreview(doc);
  };

  const downloadBrokerDocument = (
    documentId: string,
    preparedWindow?: PreparedExternalWindow,
  ) => {
    downloadMutation.mutate({
      documentId,
      preparedWindow,
    });
  };

  const handleNdaVerified = async () => {
    setShowNDA(false);
    await refreshUser();
    queryClient.invalidateQueries({ queryKey: ['broker-docs'] });
    queryClient.invalidateQueries({
      queryKey: ['documents', 'BROKER_GLOBAL_DOCS'],
    });
  };

  const handleOnboardingComplete = async () => {
    await refreshUser();
  };

  const normalizedSearchTerm = searchTerm.trim().toLowerCase();
  const filteredDocs = documents.filter((doc) => {
    const configuredTitle = getDocumentTypeConfig(doc, brokerDocTypes)?.title;
    const matchesSearch =
      normalizedSearchTerm.length === 0 ||
      doc.fileName.toLowerCase().includes(normalizedSearchTerm) ||
      configuredTitle?.toLowerCase().includes(normalizedSearchTerm) ||
      getBrokerDocumentTitle(doc, brokerDocTypes)
        .toLowerCase()
        .includes(normalizedSearchTerm) ||
      (getBrokerDocumentDescription(doc)
        ?.toLowerCase()
        .includes(normalizedSearchTerm) ??
        false);
    const matchesAccess =
      accessFilter === 'ALL' ||
      (accessFilter === 'DOWNLOADABLE' && isDownloadableDocument(doc)) ||
      (accessFilter === 'PROTECTED' && !isDownloadableDocument(doc));

    return matchesSearch && matchesAccess;
  });
  const visibleDownloadDocuments = filteredDocs.filter((doc) =>
    isDownloadableDocument(doc),
  );
  const hasActiveDocumentFilters =
    normalizedSearchTerm.length > 0 || accessFilter !== 'ALL';
  const visibleReadOnlyDocuments = filteredDocs.filter(
    (doc) => !isDownloadableDocument(doc),
  );
  const readOnlyDocumentGroups = buildBrokerDocumentGroups(
    visibleReadOnlyDocuments,
    brokerDocTypes,
  );
  const downloadableDocumentGroups = buildBrokerDocumentGroups(
    visibleDownloadDocuments,
    brokerDocTypes,
  );
  const protectedDocumentCount = documents.filter(
    (doc) => !isDownloadableDocument(doc),
  ).length;
  const downloadableDocumentCount = documents.filter((doc) =>
    isDownloadableDocument(doc),
  ).length;
  const resultSummary = hasActiveDocumentFilters
    ? `${filteredDocs.length} matching ${filteredDocs.length === 1 ? 'document' : 'documents'}`
    : `${documents.length} published ${documents.length === 1 ? 'document' : 'documents'}`;

  return (
    <div className="w-full space-y-6 animate-in fade-in duration-500">
      <NDAModal isOpen={showNDA} onAccept={handleNdaVerified} />

      {showOnboarding && (
        <Dialog open={showOnboarding}>
          <DialogContent className="sm:max-w-2xl bg-transparent border-0 shadow-none p-0">
            <BrokerOnboardingForm onComplete={handleOnboardingComplete} />
          </DialogContent>
        </Dialog>
      )}

      <DocumentPreviewDialog
        document={documentToPreview}
        open={!!documentToPreview}
        onOpenChange={(open) => !open && setDocumentToPreview(null)}
        onDownload={downloadBrokerDocument}
        hideDownload={documentToPreview?.accessLevel !== 'PUBLIC_TO_AUTHORIZED'}
      />

      <div className="mx-auto max-w-8xl">
        <PageHeader
          title="Broker Documents"
          breadcrumbs={[{ label: 'Portal' }]}
        />
      </div>

      {!user?.brokerNdaSigned ? (
        <div className="mx-auto max-w-8xl space-y-6">
          <Card className="mt-2 overflow-hidden border-primary/25 bg-surface p-6 shadow-sm sm:p-8">
            <div className="grid gap-6 lg:grid-cols-[1fr_auto] lg:items-center">
              <div className="flex items-start gap-4">
                <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg border border-primary/25 bg-primary/10 text-primary">
                  <ShieldCheck size={24} />
                </div>
                <div className="max-w-2xl space-y-2">
                  <h2 className="text-2xl font-semibold tracking-tight text-text-primary">
                    Identity verification required
                  </h2>
                  <p className="text-sm leading-relaxed text-text-secondary">
                    Sign the Non-Disclosure Agreement in Zoho Sign to open
                    protected financial models, forecasts, and proprietary
                    investment materials.
                  </p>
                  <div className="flex items-center gap-2 text-xs font-semibold text-text-secondary">
                    <Lock size={14} />
                    Protected documents remain read-only after access is
                    granted.
                  </div>
                </div>
              </div>
              <Button
                size="lg"
                onClick={() => setShowNDA(true)}
                className="w-full gap-2 sm:w-auto"
              >
                <FileText size={18} />
                Sign via Zoho
              </Button>
            </div>
          </Card>

          {visibleDownloadDocuments.length > 0 && (
            <div className="space-y-4">
              <div className="flex flex-col gap-1 border-b border-border pb-4">
                <h2 className="text-xl font-semibold tracking-tight text-text-primary">
                  Visible documents
                </h2>
                <p className="text-sm text-text-secondary">
                  These resources are available before NDA signing and can be
                  downloaded.
                </p>
              </div>
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {visibleDownloadDocuments.map((doc) => (
                  <Card key={doc.id} className="h-full p-0">
                    <button
                      onClick={() => openBrokerDocument(doc)}
                      className="flex min-h-[160px] w-full flex-col items-start rounded-xl p-5 text-left transition-colors duration-200 hover:bg-surface-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/20 focus-visible:ring-offset-2"
                    >
                      <div className="flex w-full items-start justify-between gap-4">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-success/20 bg-success/10 text-success">
                          <Download size={19} />
                        </div>
                        <span className="rounded-md border border-success/20 bg-success/10 px-2.5 py-1 text-xs font-semibold text-success">
                          Download enabled
                        </span>
                      </div>
                      <h3 className="mt-4 line-clamp-2 text-base font-semibold leading-snug text-text-primary">
                        {getBrokerDocumentTitle(doc, brokerDocTypes)}
                      </h3>
                      {getBrokerDocumentDescription(doc) && (
                        <p className="mt-2 line-clamp-2 text-sm text-text-secondary">
                          {getBrokerDocumentDescription(doc)}
                        </p>
                      )}
                      <div className="mt-auto flex w-full items-center justify-between border-t border-border pt-4">
                        <span className="text-xs font-medium text-success">
                          Download enabled
                        </span>
                        <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-success">
                          <Eye size={16} />
                          Preview file
                        </span>
                      </div>
                    </button>
                  </Card>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="mx-auto max-w-8xl space-y-6">
          <div className="space-y-4">
            <div className="flex flex-col gap-4 border-b border-border pb-5 lg:flex-row lg:items-end lg:justify-between">
              <div className="max-w-2xl space-y-2">
                <h2 className="text-2xl font-semibold tracking-tight text-text-primary sm:text-3xl">
                  Documents available for viewing
                </h2>
                <p className="text-sm text-text-secondary">
                  Access approved investment documents and financial records.
                </p>
              </div>
              <div className="flex w-full flex-col gap-3 sm:flex-row sm:items-center lg:w-auto">
                <div className="relative w-full sm:min-w-80 lg:w-96">
                  <Search
                    size={18}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-text-secondary"
                  />
                  <Input
                    placeholder="Search documentation..."
                    className="pl-10"
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                  />
                </div>
                <div className="shrink-0 rounded-lg border border-border bg-surface px-3 py-2 text-sm font-medium text-text-secondary shadow-sm">
                  {resultSummary}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-surface p-2 shadow-sm">
              {ACCESS_FILTER_OPTIONS.map((option) => {
                const isActive = accessFilter === option.value;
                const count =
                  option.value === 'PROTECTED'
                    ? protectedDocumentCount
                    : option.value === 'DOWNLOADABLE'
                      ? downloadableDocumentCount
                      : documents.length;

                return (
                  <button
                    key={option.value}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => setAccessFilter(option.value)}
                    className={`inline-flex min-h-9 items-center justify-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/20 ${
                      isActive
                        ? 'bg-primary text-white shadow-sm dark:bg-primary dark:text-background'
                        : 'text-text-secondary hover:bg-surface-muted/60 hover:text-text-primary'
                    }`}
                  >
                    {option.label}
                    <span
                      className={`rounded-md px-1.5 py-0.5 text-xs ${
                        isActive
                          ? 'bg-white/15 text-white dark:bg-background/15 dark:text-background'
                          : 'bg-surface-muted text-text-secondary'
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {documents.length === 0 ? (
            <div className="mb-16 mt-6 flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-surface px-6 py-16 text-center">
              <div className="mb-5 flex h-14 w-14 items-center justify-center rounded-lg border border-border bg-surface-muted text-text-secondary">
                <AlertCircle size={26} />
              </div>
              <div className="space-y-2">
                <h3 className="text-lg font-semibold text-text-primary tracking-tight">
                  No documents published yet
                </h3>
                <p className="mx-auto max-w-sm text-sm text-text-secondary">
                  Approved broker documents will appear here once they are
                  uploaded by the administrator.
                </p>
              </div>
            </div>
          ) : hasActiveDocumentFilters && filteredDocs.length === 0 ? (
            <div className="mb-16 mt-2 flex flex-col items-center justify-center rounded-xl border border-dashed border-border bg-surface px-6 py-14 text-center">
              <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-lg border border-border bg-surface-muted text-text-secondary">
                <Search size={22} />
              </div>
              <div className="space-y-2">
                <h3 className="text-lg font-semibold tracking-tight text-text-primary">
                  No documents match this view
                </h3>
                <p className="mx-auto max-w-sm text-sm text-text-secondary">
                  Clear the search or switch access filters to return to the
                  full document list.
                </p>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-5 pb-16 xl:grid-cols-2">
              <BrokerAccessColumn
                title="Read only"
                description="Protected files open in preview mode after NDA approval."
                count={visibleReadOnlyDocuments.length}
                groups={readOnlyDocumentGroups}
                documentTypes={brokerDocTypes}
                icon={Eye}
                tone="primary"
                onOpenDocument={openBrokerDocument}
              />
              <BrokerAccessColumn
                title="Download enabled"
                description="Visible files open normally and include a direct download action."
                count={visibleDownloadDocuments.length}
                groups={downloadableDocumentGroups}
                documentTypes={brokerDocTypes}
                icon={Download}
                tone="success"
                onOpenDocument={openBrokerDocument}
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
}
