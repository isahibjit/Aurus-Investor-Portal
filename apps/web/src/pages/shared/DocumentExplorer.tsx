import React, { useMemo, useState, useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Archive,
  ArrowUpRight,
  Download,
  Eye,
  File,
  Search,
  ShieldAlert,
  Trash2,
  FileText,
  Lock,
  Image as ImageIcon,
  Clock,
  HardDrive,
  Users,
  ChevronDown,
  ChevronRight,
  Calendar,
  Layers,
  X,
  ShieldCheck,
  AlertTriangle,
  MessageSquare,
  Maximize,
  Minimize,
  FolderOpen,
  Type,
  AlertCircle,
  Upload,
  Pencil,
  SlidersHorizontal,
  ArrowUpDown,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { PageHeader } from '../../components/layout/PageHeader';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { FolderKey, FolderTabs } from '../../components/documents/FolderTabs';
import { UploadDropzone } from '../../components/documents/UploadDropzone';
import { KYCUploadGuide } from '../../components/documents/KYCUploadGuide';
import { DocumentReorderModal } from '../../components/documents/DocumentReorderModal';
import { SecureUploadAnimation } from '../../components/documents/SecureUploadAnimation';
import { ComplianceBanner } from '../../components/ui/ComplianceBanner';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Input } from '../../components/ui/Input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../components/ui/Select';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '../../components/ui/Dialog';
import { DataTable } from '../../components/ui/DataTable';
import api from '../../lib/api';
import { useAuth } from '../../contexts/AuthContext';
import { useMessaging } from '../../contexts/MessagingContext';
import { cn } from '../../lib/utils';
import { KYCReviewDialog } from '../../components/investors/KYCReviewDialog';
import { DocumentPreviewDialog } from '../../components/documents/DocumentPreviewDialog';
import {
  closePreparedExternalWindow,
  openExternalUrl,
  prepareExternalWindow,
  type PreparedExternalWindow,
} from '../../lib/externalWindow';
import {
  DEFAULT_BROKER_DOC_TYPES,
  buildBrokerDocumentMetadata,
  buildBrokerDocumentPreviewMetadata,
  getBrokerDocTypeDefaults,
  getBrokerDocTypeLabels,
  normalizeBrokerDocTypes,
  resolveBrokerDocumentTitle,
  type BrokerDocTypeOption,
} from '../../lib/brokerDocumentTypes';

import { ColumnDef } from '@tanstack/react-table';

type ApiFolderKey =
  | 'ENGAGEMENT_LETTER'
  | 'KYC_DOCUMENTS'
  | 'SUBSCRIPTION_DOCUMENTS'
  | 'SHARE_CERTIFICATE'
  | 'REPORTS'
  | 'BROKER_GLOBAL_DOCS';

type DocumentRow = {
  id: string;
  investorId: string;
  folderKey: ApiFolderKey;
  fileName: string;
  mimeType: string;
  sizeBytes: string;
  createdAt: string;
  docType?: string;
  accessLevel?: string;
  metadata?: Record<string, unknown> | null;
  investor?: {
    id: string;
    fullName: string;
    email?: string | null;
  };
};

type InvestorOption = {
  id: string;
  fullName: string;
  email: string;
};

const STAFF_FILTER_ALL = '__ALL__';

const FOLDER_MAP: Record<FolderKey, ApiFolderKey> = {
  '01_Engagement_Letter': 'ENGAGEMENT_LETTER',
  '02_KYC_Documents': 'KYC_DOCUMENTS',
  '03_Subscription_Documents': 'SUBSCRIPTION_DOCUMENTS',
  '04_Share_Certificate': 'SHARE_CERTIFICATE',
  '05_Reports': 'REPORTS',
  '06_Broker_Documents': 'BROKER_GLOBAL_DOCS',
};

const FOLDER_UPLOAD_ROLES: Record<
  ApiFolderKey,
  Array<'INVESTOR' | 'SOLICITOR' | 'ADMIN' | 'FUND_MANAGER' | 'SUPER_ADMIN'>
> = {
  ENGAGEMENT_LETTER: ['ADMIN'],
  KYC_DOCUMENTS: ['SOLICITOR', 'ADMIN'],
  SUBSCRIPTION_DOCUMENTS: ['ADMIN'],
  SHARE_CERTIFICATE: ['ADMIN'],
  REPORTS: ['ADMIN', 'FUND_MANAGER'],
  BROKER_GLOBAL_DOCS: ['SUPER_ADMIN'],
};

const FOLDER_ALLOWED_TYPES: Record<ApiFolderKey, string[]> = {
  ENGAGEMENT_LETTER: ['.pdf'],
  KYC_DOCUMENTS: ['.pdf', '.jpg', '.jpeg', '.png'],
  SUBSCRIPTION_DOCUMENTS: ['.pdf'],
  SHARE_CERTIFICATE: ['.pdf'],
  REPORTS: ['.pdf'],
  BROKER_GLOBAL_DOCS: ['.pdf'],
};

const REPORT_TYPES = [
  { value: 'ANNUAL', label: 'Annual Summary' },
  { value: 'QUARTERLY', label: 'Quarterly Report' },
  { value: 'MONTHLY', label: 'Monthly Statement' },
];

const BROKER_ACCESS_OPTIONS = [
  {
    value: 'NDA_PROTECTED',
    label: 'NDA protected',
    description:
      'Requires signed NDA. Preview only for brokers; downloads stay disabled.',
    icon: Lock,
  },
  {
    value: 'PUBLIC_TO_AUTHORIZED',
    label: 'Visible document',
    description:
      'Available to authorized brokers without NDA restrictions. Download is allowed.',
    icon: Download,
  },
] as const;

const BROKER_FILTER_ALL = 'ALL';

const REPORT_TYPE_LABELS: Record<string, string> = {
  ANNUAL: 'Annual Summary',
  QUARTERLY: 'Quarterly Report',
  MONTHLY: 'Monthly Statement',
  REPORT: 'General Report',
};

const REPORT_TYPE_VALUES = new Set(REPORT_TYPES.map((type) => type.value));

function parseInitialReportType(value: string | null) {
  return value && REPORT_TYPE_VALUES.has(value) ? value : 'QUARTERLY';
}

function getBrokerDocumentMetadata(doc: DocumentRow) {
  return doc.metadata &&
    typeof doc.metadata === 'object' &&
    !Array.isArray(doc.metadata)
    ? doc.metadata
    : {};
}

function getBrokerDocumentTitle(
  doc: DocumentRow,
  documentTypes: BrokerDocTypeOption[] = DEFAULT_BROKER_DOC_TYPES,
) {
  const metadata = getBrokerDocumentMetadata(doc);
  return (
    resolveBrokerDocumentTitle(
      doc.docType || '',
      metadata.title,
      documentTypes,
    ) || doc.fileName
  );
}

function getBrokerDocumentDescription(doc: DocumentRow) {
  const metadata = getBrokerDocumentMetadata(doc);
  if (typeof metadata.description === 'string') {
    return metadata.description.trim();
  }

  return null;
}

function formatBytes(rawSize: string) {
  const bytes = Number(rawSize || 0);
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const k = 1024;
  const sizes = ['B', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
}

const getFileIcon = (fileName?: string) => {
  if (!fileName) return <File className="text-text-secondary" size={18} />;
  const ext = fileName.split('.').pop()?.toLowerCase();
  if (ext === 'pdf') return <FileText className="text-danger" size={18} />;
  if (['jpg', 'jpeg', 'png'].includes(ext || ''))
    return <ImageIcon className="text-info" size={18} />;
  return <File className="text-text-secondary" size={18} />;
};

export default function DocumentExplorer() {
  const { user } = useAuth();
  const { openPocketChat } = useMessaging();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const initialFolderFromParams = searchParams.get('folder') as FolderKey;
  const isSuperAdmin = user?.role === 'SUPER_ADMIN';
  const defaultFolder: FolderKey = isSuperAdmin
    ? '06_Broker_Documents'
    : '02_KYC_Documents';

  const [activeFolder, setActiveFolder] = useState<FolderKey>(
    initialFolderFromParams &&
      Object.keys(FOLDER_MAP).includes(initialFolderFromParams)
      ? initialFolderFromParams
      : defaultFolder,
  );
  const [search, setSearch] = useState('');
  const initialInvestorId = searchParams.get('investorId') || STAFF_FILTER_ALL;
  const [staffInvestorFilter, setStaffInvestorFilter] =
    useState(initialInvestorId);
  const [uploadDocType, setUploadDocType] = useState(() =>
    parseInitialReportType(searchParams.get('docType')),
  );
  const [brokerDocType, setBrokerDocType] = useState('BROKER_FINANCIALS');
  const [brokerAccessLevel, setBrokerAccessLevel] =
    useState<(typeof BROKER_ACCESS_OPTIONS)[number]['value']>('NDA_PROTECTED');
  const [brokerDisplayTitle, setBrokerDisplayTitle] = useState(
    DEFAULT_BROKER_DOC_TYPES[0].label,
  );
  const [brokerDisplayDescription, setBrokerDisplayDescription] = useState('');
  const [isUploadDialogOpen, setIsUploadDialogOpen] = useState(false);
  const [isReorderModalOpen, setIsReorderModalOpen] = useState(false);
  const [reviewFile, setReviewFile] = useState<File | null>(null);
  const [reviewPreview, setReviewPreview] = useState<string | null>(null);
  const [documentToDelete, setDocumentToDelete] = useState<DocumentRow | null>(
    null,
  );
  const [documentToPreview, setDocumentToPreview] =
    useState<DocumentRow | null>(null);
  const [documentToEdit, setDocumentToEdit] = useState<DocumentRow | null>(
    null,
  );
  const [brokerCategoryFilter, setBrokerCategoryFilter] =
    useState(BROKER_FILTER_ALL);
  const [brokerAccessFilter, setBrokerAccessFilter] =
    useState(BROKER_FILTER_ALL);
  const [editBrokerDocType, setEditBrokerDocType] = useState(
    DEFAULT_BROKER_DOC_TYPES[0].value,
  );
  const [editBrokerAccessLevel, setEditBrokerAccessLevel] =
    useState<(typeof BROKER_ACCESS_OPTIONS)[number]['value']>('NDA_PROTECTED');
  const [editBrokerDisplayTitle, setEditBrokerDisplayTitle] = useState('');
  const [editBrokerDisplayDescription, setEditBrokerDisplayDescription] =
    useState('');
  const [isBrokerTypeMastersOpen, setIsBrokerTypeMastersOpen] = useState(false);
  const [brokerTypeDrafts, setBrokerTypeDrafts] = useState<
    BrokerDocTypeOption[]
  >(DEFAULT_BROKER_DOC_TYPES);
  const [isStaffKycReviewOpen, setIsStaffKycReviewOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const previewRef = React.useRef<HTMLDivElement>(null);

  const apiFolder = FOLDER_MAP[activeFolder];
  const isInvestor = user?.role === 'INVESTOR';
  const isFundManager = user?.role === 'FUND_MANAGER';
  const showInvestorColumn = !isInvestor && !isSuperAdmin;
  const isBrokerFolder = apiFolder === 'BROKER_GLOBAL_DOCS';
  const investorContextId = isInvestor
    ? user?.investorProfile?.id || ''
    : staffInvestorFilter === STAFF_FILTER_ALL
      ? ''
      : staffInvestorFilter;

  useEffect(() => {
    if (isFundManager && activeFolder !== '05_Reports') {
      setActiveFolder('05_Reports');
    }
  }, [activeFolder, isFundManager]);

  useEffect(() => {
    const nextReportType = parseInitialReportType(searchParams.get('docType'));
    setUploadDocType(nextReportType);
  }, [searchParams]);

  useEffect(() => {
    const handleFsChange = () => {
      setIsFullscreen(!!document.fullscreenElement);
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    return () =>
      document.removeEventListener('fullscreenchange', handleFsChange);
  }, []);

  const toggleFullscreen = () => {
    if (!previewRef.current) return;
    if (!document.fullscreenElement) {
      previewRef.current.requestFullscreen().catch((err) => {
        console.error(
          `Error attempting to enable full-screen mode: ${err.message}`,
        );
      });
    } else {
      document.exitFullscreen();
    }
  };

  const { data: investors = [] } = useQuery({
    queryKey: ['documents', 'investors'],
    enabled: Boolean(user?.role && user.role !== 'INVESTOR'),
    queryFn: async () => {
      const res = await api.get('investors');
      return (Array.isArray(res.data) ? res.data : []).map((item: any) => ({
        id: String(item.id),
        fullName: String(item.fullName || 'Investor'),
        email: String(item.user?.email || ''),
      })) as InvestorOption[];
    },
  });

  const { data: selectedInvestorProfile } = useQuery({
    queryKey: ['investor-profile-detail', staffInvestorFilter],
    enabled:
      !isInvestor && !isFundManager && staffInvestorFilter !== STAFF_FILTER_ALL,
    queryFn: async () => {
      const res = await api.get(`investors/${staffInvestorFilter}`);
      return res.data;
    },
  });

  const { data: documents = [], isLoading } = useQuery({
    queryKey: ['documents', apiFolder, investorContextId || STAFF_FILTER_ALL],
    enabled: Boolean(user?.id),
    queryFn: async () => {
      const res = await api.get('documents', {
        params: {
          folderKey: apiFolder as any,
          investorId:
            investorContextId === STAFF_FILTER_ALL ||
            (apiFolder as string) === 'BROKER_GLOBAL_DOCS'
              ? undefined
              : investorContextId,
        },
      });
      return (Array.isArray(res.data) ? res.data : []) as DocumentRow[];
    },
  });

  const { data: brokerDocumentTypeSettings } = useQuery({
    queryKey: ['platform-settings', 'broker-document-types'],
    enabled: Boolean(user?.id && isBrokerFolder),
    queryFn: async () => {
      const res = await api.get('platform-settings/broker-document-types');
      return normalizeBrokerDocTypes(res.data);
    },
  });

  const brokerDocTypes = useMemo(
    () => normalizeBrokerDocTypes(brokerDocumentTypeSettings),
    [brokerDocumentTypeSettings],
  );
  const brokerDocTypeLabels = useMemo(
    () => getBrokerDocTypeLabels(brokerDocTypes),
    [brokerDocTypes],
  );

  useEffect(() => {
    if (!isBrokerFolder) {
      return;
    }

    const selectedType = getBrokerDocTypeDefaults(
      brokerDocType,
      brokerDocTypes,
    );
    if (selectedType.value !== brokerDocType) {
      setBrokerDocType(selectedType.value);
      setBrokerDisplayTitle(selectedType.label);
      setBrokerDisplayDescription('');
    }

    const selectedEditType = getBrokerDocTypeDefaults(
      editBrokerDocType,
      brokerDocTypes,
    );
    if (selectedEditType.value !== editBrokerDocType) {
      setEditBrokerDocType(selectedEditType.value);
      setEditBrokerDisplayTitle(selectedEditType.label);
      setEditBrokerDisplayDescription('');
    }
  }, [brokerDocType, brokerDocTypes, editBrokerDocType, isBrokerFolder]);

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
      if (!url) {
        closePreparedExternalWindow(preparedWindow);
        toast.error('Download URL was not returned.');
        return;
      }
      openExternalUrl(url, preparedWindow);
    },
    onError: (error: any, variables) => {
      closePreparedExternalWindow(variables?.preparedWindow);
      const message =
        error?.response?.data?.message || 'Unable to open document.';
      toast.error(Array.isArray(message) ? message.join(', ') : message);
    },
  });

  const openDocumentDownload = (
    documentId: string,
    preparedWindow?: PreparedExternalWindow,
  ) => {
    downloadMutation.mutate({
      documentId,
      preparedWindow,
    });
  };

  const uploadMutation = useMutation({
    mutationFn: async (files: File[]) => {
      // Artificial delay for Security Animation (User Confidence)
      await new Promise((resolve) => setTimeout(resolve, 3000));

      if (!investorContextId && apiFolder !== 'BROKER_GLOBAL_DOCS') {
        throw new Error('Choose an investor before uploading.');
      }

      for (const file of files) {
        const formData = new FormData();
        formData.append('file', file);
        formData.append('investorId', investorContextId);
        formData.append('folderKey', apiFolder);
        if (apiFolder === 'REPORTS') {
          formData.append('docType', uploadDocType);
        }
        if (apiFolder === 'BROKER_GLOBAL_DOCS') {
          const defaults = getBrokerDocTypeDefaults(
            brokerDocType,
            brokerDocTypes,
          );
          formData.append('docType', brokerDocType);
          formData.append('accessLevel', brokerAccessLevel);
          formData.append(
            'metadata',
            JSON.stringify(
              buildBrokerDocumentMetadata(
                brokerDisplayTitle,
                brokerDisplayDescription,
                defaults,
              ),
            ),
          );
        }
        await api.post('documents/upload', formData);
      }
    },
    onSuccess: () => {
      const isKycFolder = apiFolder === 'KYC_DOCUMENTS';

      if (isKycFolder && isInvestor) {
        toast.success(
          (t) => (
            <div className="flex flex-col gap-1">
              <p className="font-bold">Upload successful!</p>
              <p className="text-xs opacity-90">
                Don't forget to submit your documents for review from the
                Onboarding page.
              </p>
              <Button
                variant="outline"
                size="sm"
                className="mt-2 h-7 text-[10px] bg-white border-primary/20 text-primary"
                onClick={() => {
                  toast.dismiss(t.id);
                  window.location.href = '/app/onboarding';
                }}
              >
                Go to Onboarding
              </Button>
            </div>
          ),
          { duration: 6000 },
        );
      } else {
        toast.success('Document upload completed.');
      }

      setReviewFile(null);
      setReviewPreview(null);
      const defaultBrokerDocType = getBrokerDocTypeDefaults(
        'BROKER_FINANCIALS',
        brokerDocTypes,
      );
      setBrokerDocType(defaultBrokerDocType.value);
      setBrokerDisplayTitle(defaultBrokerDocType.label);
      setBrokerDisplayDescription('');
      setBrokerAccessLevel('NDA_PROTECTED');
      setIsUploadDialogOpen(false);
      queryClient.invalidateQueries({
        queryKey: [
          'documents',
          apiFolder,
          investorContextId || STAFF_FILTER_ALL,
        ],
      });
    },

    onError: (error: any) => {
      const message =
        error?.response?.data?.message || error?.message || 'Upload failed.';
      toast.error(Array.isArray(message) ? message.join(', ') : message);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (documentId: string) => {
      await api.delete(`documents/${documentId}`);
    },
    onSuccess: () => {
      toast.success('Document deleted.');
      queryClient.invalidateQueries({
        queryKey: [
          'documents',
          apiFolder,
          investorContextId || STAFF_FILTER_ALL,
        ],
      });
    },
    onError: (error: any) => {
      const message =
        error?.response?.data?.message || 'Unable to delete document.';
      toast.error(Array.isArray(message) ? message.join(', ') : message);
    },
  });

  const updateBrokerDocumentMutation = useMutation({
    mutationFn: async () => {
      if (!documentToEdit) {
        throw new Error('Select a document to edit.');
      }

      const defaults = getBrokerDocTypeDefaults(
        editBrokerDocType,
        brokerDocTypes,
      );
      const metadata = buildBrokerDocumentMetadata(
        editBrokerDisplayTitle,
        editBrokerDisplayDescription,
        defaults,
      );

      const res = await api.patch(
        `documents/${documentToEdit.id}/broker-settings`,
        {
          docType: editBrokerDocType,
          accessLevel: editBrokerAccessLevel,
          metadata,
        },
      );
      return res.data as DocumentRow;
    },
    onSuccess: () => {
      toast.success('Broker document updated.');
      setDocumentToEdit(null);
      queryClient.invalidateQueries({
        queryKey: [
          'documents',
          apiFolder,
          investorContextId || STAFF_FILTER_ALL,
        ],
      });
      queryClient.invalidateQueries({
        queryKey: ['documents', 'BROKER_GLOBAL_DOCS'],
      });
      queryClient.invalidateQueries({
        queryKey: ['broker-docs'],
      });
    },
    onError: (error: unknown) => {
      const apiError = error as {
        response?: { data?: { message?: string | string[] } };
        message?: string;
      };
      const message =
        apiError?.response?.data?.message ||
        apiError?.message ||
        'Unable to update broker document.';
      toast.error(Array.isArray(message) ? message.join(', ') : message);
    },
  });

  const updateBrokerDocumentTypesMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        documentTypes: brokerTypeDrafts.map((type) => ({
          value: type.value,
          label: type.label.trim(),
          subtext: type.subtext.trim(),
        })),
      };

      const res = await api.patch(
        'platform-settings/broker-document-types',
        payload,
      );
      return normalizeBrokerDocTypes(res.data);
    },
    onSuccess: (nextTypes) => {
      queryClient.setQueryData(
        ['platform-settings', 'broker-document-types'],
        nextTypes,
      );
      queryClient.invalidateQueries({
        queryKey: ['platform-settings', 'broker-document-types'],
      });

      const selectedType = getBrokerDocTypeDefaults(brokerDocType, nextTypes);
      setBrokerDocType(selectedType.value);
      setBrokerDisplayTitle(selectedType.label);

      const selectedEditType = getBrokerDocTypeDefaults(
        editBrokerDocType,
        nextTypes,
      );
      setEditBrokerDocType(selectedEditType.value);

      setIsBrokerTypeMastersOpen(false);
      toast.success('Broker document types updated.');
    },
    onError: (error: unknown) => {
      const apiError = error as {
        response?: { data?: { message?: string | string[] } };
        message?: string;
      };
      const message =
        apiError?.response?.data?.message ||
        apiError?.message ||
        'Unable to update broker document types.';
      toast.error(Array.isArray(message) ? message.join(', ') : message);
    },
  });

  const approveKycMutation = useMutation({
    mutationFn: async () => {
      if (!investorContextId) throw new Error('Investor id is missing');
      const res = await api.post(`/investors/${investorContextId}/kyc/approve`);
      return res.data;
    },
    onSuccess: () => {
      toast.success('KYC Approved. Subscription documents can now be issued.');
      setIsStaffKycReviewOpen(false);
      queryClient.invalidateQueries({
        queryKey: ['investor-profile-detail', staffInvestorFilter],
      });
      queryClient.invalidateQueries({
        queryKey: [
          'documents',
          apiFolder,
          investorContextId || STAFF_FILTER_ALL,
        ],
      });
    },
    onError: (error: any) => {
      const message =
        error?.response?.data?.message ||
        error?.message ||
        'Failed to approve KYC.';
      toast.error(Array.isArray(message) ? message.join(', ') : message);
    },
  });

  const rejectKycMutation = useMutation({
    mutationFn: async (remarks: string) => {
      if (!investorContextId) throw new Error('Investor id is missing');
      const res = await api.post(`/investors/${investorContextId}/kyc/reject`, {
        remarks,
      });
      return res.data;
    },
    onSuccess: () => {
      toast.success('Resend request sent to investor.');
      setIsStaffKycReviewOpen(false);
      queryClient.invalidateQueries({
        queryKey: ['investor-profile-detail', staffInvestorFilter],
      });
      queryClient.invalidateQueries({
        queryKey: [
          'documents',
          apiFolder,
          investorContextId || STAFF_FILTER_ALL,
        ],
      });
    },
    onError: (error: any) => {
      const message =
        error?.response?.data?.message ||
        error?.message ||
        'Failed to send resend request.';
      toast.error(Array.isArray(message) ? message.join(', ') : message);
    },
  });

  // Handle file selection for review (KYC Only)
  const handleKycFileSelect = (files: File[]) => {
    if (files.length > 0) {
      setReviewFile(files[0]);
      setIsUploadDialogOpen(false);
    }
  };

  // Generate preview URL for Review Modal
  useEffect(() => {
    if (!reviewFile) {
      setReviewPreview(null);
      return;
    }

    const objectUrl = URL.createObjectURL(reviewFile);
    setReviewPreview(objectUrl);

    // Cleanup memory
    return () => URL.revokeObjectURL(objectUrl);
  }, [reviewFile]);

  const confirmUpload = () => {
    if (reviewFile) {
      uploadMutation.mutate([reviewFile]);
    }
  };

  const openBrokerDocumentEditor = (doc: DocumentRow) => {
    const defaults = getBrokerDocTypeDefaults(
      doc.docType || '',
      brokerDocTypes,
    );
    const accessLevel = BROKER_ACCESS_OPTIONS.some(
      (option) => option.value === doc.accessLevel,
    )
      ? (doc.accessLevel as (typeof BROKER_ACCESS_OPTIONS)[number]['value'])
      : 'NDA_PROTECTED';

    setDocumentToEdit(doc);
    setEditBrokerDocType(defaults.value);
    setEditBrokerAccessLevel(accessLevel);
    setEditBrokerDisplayTitle(getBrokerDocumentTitle(doc, brokerDocTypes));
    setEditBrokerDisplayDescription(getBrokerDocumentDescription(doc) ?? '');
  };

  const openBrokerTypeMasters = () => {
    setBrokerTypeDrafts(brokerDocTypes.map((type) => ({ ...type })));
    setIsBrokerTypeMastersOpen(true);
  };

  const updateBrokerTypeDraft = (
    value: BrokerDocTypeOption['value'],
    field: 'label' | 'subtext',
    nextValue: string,
  ) => {
    setBrokerTypeDrafts((current) =>
      current.map((type) =>
        type.value === value ? { ...type, [field]: nextValue } : type,
      ),
    );
  };

  const hasInvalidBrokerTypeDraft = brokerTypeDrafts.some(
    (type) => type.label.trim().length === 0,
  );

  const investorStatus = isInvestor
    ? user?.investorProfile?.status || 'ONBOARDING_INITIATED'
    : selectedInvestorProfile?.status || 'ONBOARDING_INITIATED';

  const isPostPayment = ![
    'ONBOARDING_INITIATED',
    'ENGAGEMENT_SIGNED',
    'AWAITING_PAYMENT_CONFIRMATION',
  ].includes(investorStatus);

  const canUploadByRole = Boolean(
    user?.role && FOLDER_UPLOAD_ROLES[apiFolder].includes(user.role as any),
  );

  // Investors can only upload AFTER the payment step (AWAITING_PAYMENT_CONFIRMATION -> KYC_REQUESTED)
  const isUploadRestrictedForInvestor = isInvestor && !isPostPayment;

  const hasUploadInvestorContext = Boolean(investorContextId);
  const canUpload =
    canUploadByRole &&
    (hasUploadInvestorContext || isBrokerFolder) &&
    !isUploadRestrictedForInvestor;

  const uploadHint = !canUploadByRole
    ? isInvestor && apiFolder === 'KYC_DOCUMENTS'
      ? 'KYC documents are uploaded by your solicitor or administrator on your behalf. Please contact your assigned team member.'
      : 'This folder is read-only for your role.'
    : isUploadRestrictedForInvestor
      ? 'Manual uploads are enabled once your payment step is confirmed.'
      : isBrokerFolder
        ? 'Add global broker documents and choose whether they require an NDA or can be downloaded by authorized brokers.'
        : !hasUploadInvestorContext
          ? 'Select an investor to upload into this folder.'
          : 'You can upload to this folder. All actions are audited.';

  const selectedBrokerDocType = getBrokerDocTypeDefaults(
    brokerDocType,
    brokerDocTypes,
  );
  const selectedBrokerAccessOption =
    BROKER_ACCESS_OPTIONS.find(
      (option) => option.value === brokerAccessLevel,
    ) ?? BROKER_ACCESS_OPTIONS[0];
  const SelectedBrokerAccessIcon = selectedBrokerAccessOption.icon;
  const brokerMetadataPreview = buildBrokerDocumentPreviewMetadata(
    brokerDisplayTitle,
    brokerDisplayDescription,
    selectedBrokerDocType,
  );
  const brokerPreviewTitle = brokerMetadataPreview.title;
  const brokerPreviewDescription = brokerMetadataPreview.description;
  const selectedEditBrokerDocType = getBrokerDocTypeDefaults(
    editBrokerDocType,
    brokerDocTypes,
  );
  const selectedEditAccessOption =
    BROKER_ACCESS_OPTIONS.find(
      (option) => option.value === editBrokerAccessLevel,
    ) ?? BROKER_ACCESS_OPTIONS[0];
  const editBrokerMetadataPreview = buildBrokerDocumentPreviewMetadata(
    editBrokerDisplayTitle,
    editBrokerDisplayDescription,
    selectedEditBrokerDocType,
  );
  const isBrokerReview = isBrokerFolder && Boolean(reviewFile);
  const reviewFileName = reviewFile?.name || 'Selected document';

  const activeFolderLabel = (activeFolder || '').split('_').slice(1).join(' ');
  const visibleDocuments = useMemo(
    () =>
      (documents || []).filter((doc) => {
        const normalizedSearch = search.toLowerCase().trim();
        const categoryMatches =
          !isBrokerFolder ||
          brokerCategoryFilter === BROKER_FILTER_ALL ||
          doc.docType === brokerCategoryFilter;
        const accessMatches =
          !isBrokerFolder ||
          brokerAccessFilter === BROKER_FILTER_ALL ||
          (doc.accessLevel || 'NDA_PROTECTED') === brokerAccessFilter;
        const searchableText = [
          doc.fileName,
          isBrokerFolder ? getBrokerDocumentTitle(doc, brokerDocTypes) : '',
          isBrokerFolder ? getBrokerDocumentDescription(doc) : '',
          isBrokerFolder
            ? getBrokerDocTypeDefaults(doc.docType || '', brokerDocTypes).label
            : '',
        ]
          .join(' ')
          .toLowerCase();

        return (
          categoryMatches &&
          accessMatches &&
          searchableText.includes(normalizedSearch)
        );
      }),
    [
      brokerAccessFilter,
      brokerCategoryFilter,
      brokerDocTypes,
      documents,
      isBrokerFolder,
      search,
    ],
  );

  const selectedInvestorLabel = useMemo(() => {
    if (isInvestor) return user?.investorProfile?.fullName || 'My Vault';
    if (staffInvestorFilter === STAFF_FILTER_ALL)
      return 'All Accessible Investors';
    const selected = investors.find((item) => item.id === staffInvestorFilter);
    return selected?.fullName || 'Selected Investor';
  }, [
    investors,
    isInvestor,
    staffInvestorFilter,
    user?.investorProfile?.fullName,
  ]);

  const columns = useMemo(() => {
    const cols: ColumnDef<DocumentRow>[] = [
      {
        accessorKey: 'fileName',
        header: 'File Name',
        cell: ({ row }) => {
          const name = row.original.fileName;
          return (
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 flex-shrink-0 flex items-center justify-center bg-surface-muted rounded-xl border border-border/50 group-hover:bg-background transition-colors shadow-sm">
                {getFileIcon(name)}
              </div>
              <div className="min-w-0">
                <span
                  className="block font-semibold text-text-primary truncate max-w-[280px]"
                  title={name || 'Untitled Document'}
                >
                  {name || 'Untitled Document'}
                </span>
                <span className="block text-[10px] text-text-secondary uppercase tracking-wider font-semibold mt-0.5 opacity-60">
                  Vault Storage • Verified
                </span>
              </div>
            </div>
          );
        },
      },
      ...(isBrokerFolder
        ? [
            {
              id: 'brokerDisplay',
              header: 'Broker display',
              cell: ({ row }) => (
                <div className="min-w-0">
                  <span className="block max-w-[280px] truncate text-sm font-semibold text-text-primary">
                    {getBrokerDocumentTitle(row.original, brokerDocTypes)}
                  </span>
                  {getBrokerDocumentDescription(row.original) && (
                    <span className="mt-0.5 block max-w-[280px] truncate text-xs text-text-secondary">
                      {getBrokerDocumentDescription(row.original)}
                    </span>
                  )}
                </div>
              ),
            } satisfies ColumnDef<DocumentRow>,
          ]
        : []),
      ...(isBrokerFolder
        ? [
            {
              accessorKey: 'accessLevel',
              header: 'Access',
              cell: ({ row }) => {
                const accessLevel = row.original.accessLevel || 'NDA_PROTECTED';
                const isVisible = accessLevel === 'PUBLIC_TO_AUTHORIZED';
                return (
                  <span
                    className={cn(
                      'inline-flex min-w-[92px] items-center justify-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-semibold leading-5',
                      isVisible
                        ? 'border-success/25 bg-success/5 text-success'
                        : 'border-primary/20 bg-primary/5 text-primary',
                    )}
                  >
                    {isVisible ? <Download size={11} /> : <Lock size={11} />}
                    {isVisible ? 'Downloadable' : 'Protected'}
                  </span>
                );
              },
            } satisfies ColumnDef<DocumentRow>,
          ]
        : []),
      {
        accessorKey: 'sizeBytes',
        header: 'Size',
        cell: ({ row }) => (
          <div className="flex items-center gap-2 text-text-secondary font-medium">
            <HardDrive size={14} className="opacity-40" />
            {formatBytes(row.original.sizeBytes)}
          </div>
        ),
      },
      {
        accessorKey: 'createdAt',
        header: 'Uploaded',
        cell: ({ row }) => (
          <div className="flex items-center gap-2 text-text-secondary font-medium">
            <Clock size={14} className="opacity-40" />
            {new Date(row.original.createdAt).toLocaleDateString(undefined, {
              day: 'numeric',
              month: 'short',
              year: 'numeric',
            })}
          </div>
        ),
      },
    ];

    if (showInvestorColumn) {
      cols.push({
        accessorKey: 'investor',
        header: 'Investor',
        cell: ({ row }) => (
          <div className="flex items-center gap-2 text-text-secondary font-medium">
            <Users size={14} className="opacity-40" />
            <span className="truncate max-w-[120px]">
              {row.original.investor?.fullName || '-'}
            </span>
          </div>
        ),
      });
    }

    return cols;
  }, [brokerDocTypes, isBrokerFolder, showInvestorColumn]);

  let actions = [
    {
      label: 'View / Open',
      icon: <Eye size={16} />,
      onClick: (doc: DocumentRow) => setDocumentToPreview(doc),
    },
    ...(isBrokerFolder && isSuperAdmin
      ? [
          {
            label: 'Edit broker display',
            icon: <Pencil size={16} />,
            onClick: (doc: DocumentRow) => openBrokerDocumentEditor(doc),
          },
        ]
      : []),
    {
      label: 'Download Local Copy',
      icon: <Download size={16} />,
      onClick: (doc: DocumentRow) =>
        openDocumentDownload(doc.id, prepareExternalWindow()),
    },
    {
      label: 'Delete Record',
      icon: <Trash2 size={16} />,
      destructive: true,
      onClick: (doc: DocumentRow) => {
        setDocumentToDelete(doc);
      },
    },
  ];

  // Filter out delete action if restricted
  actions = actions.filter((action) => {
    if (action.label !== 'Delete Record') return true;
    if (isFundManager) return false;
    // Investors can only delete if the status is BEFORE submission
    const effectiveProfile = isInvestor
      ? user?.investorProfile
      : selectedInvestorProfile;
    const kycSubmitted = !!(effectiveProfile?.metadata as any)?.kycSubmitted;
    const isLockedBySubmission =
      investorStatus === 'KYC_PENDING' && kycSubmitted;
    const isPastKyc = ![
      'ONBOARDING_INITIATED',
      'ENGAGEMENT_SIGNED',
      'AWAITING_PAYMENT_CONFIRMATION',
      'KYC_PENDING',
    ].includes(investorStatus);

    return !(isLockedBySubmission || isPastKyc);
  });

  // Grouping logic for Reports
  const reportsByYear = useMemo(() => {
    if (apiFolder !== 'REPORTS') return null;

    const groups: Record<string, DocumentRow[]> = {};
    visibleDocuments.forEach((doc) => {
      const year = new Date(doc.createdAt).getFullYear().toString();
      if (!groups[year]) groups[year] = [];
      groups[year].push(doc);
    });

    return Object.entries(groups).sort(
      ([yearA], [yearB]) => Number(yearB) - Number(yearA),
    ); // Descending years
  }, [apiFolder, visibleDocuments]);

  const YearAccordion = ({
    year,
    docs,
  }: {
    year: string;
    docs: DocumentRow[];
  }) => {
    const [isOpen, setIsOpen] = useState(true);

    const docsByCategory = useMemo(() => {
      const catGroups: Record<string, DocumentRow[]> = {};
      docs.forEach((doc) => {
        const cat = doc.docType || 'REPORT';
        if (!catGroups[cat]) catGroups[cat] = [];
        catGroups[cat].push(doc);
      });
      return Object.entries(catGroups).sort();
    }, [docs]);

    return (
      <Card className="overflow-hidden border-border/40 shadow-sm transition-all duration-300">
        <button
          onClick={() => setIsOpen(!isOpen)}
          className="w-full flex items-center justify-between p-5 bg-surface-muted/30 hover:bg-surface-muted/50 transition-colors border-b border-border/40"
        >
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 flex items-center justify-center bg-primary/10 text-primary rounded-xl">
              <Calendar size={20} />
            </div>
            <div className="text-left">
              <h3 className="text-lg font-semibold text-text-primary">
                Archive {year}
              </h3>
              <p className="text-[10px] text-text-secondary uppercase tracking-widest font-semibold opacity-60">
                {docs.length} Documents stored
              </p>
            </div>
          </div>
          <div
            className={cn(
              'p-2 rounded-lg bg-surface transition-transform duration-300',
              isOpen ? 'rotate-180' : '',
            )}
          >
            <ChevronDown size={18} className="text-text-secondary" />
          </div>
        </button>

        {isOpen && (
          <div className="p-6 space-y-8 animate-in slide-in-from-top-2 duration-300">
            {docsByCategory.map(([category, items]) => (
              <div key={category} className="space-y-4">
                <div className="flex items-center gap-3 border-b border-border/40 pb-2">
                  <Layers size={14} className="text-primary opacity-50" />
                  <h4 className="text-[11px] font-semibold text-text-secondary uppercase tracking-widest">
                    {apiFolder === 'BROKER_GLOBAL_DOCS'
                      ? brokerDocTypeLabels[category]
                      : REPORT_TYPE_LABELS[category] || category}
                  </h4>
                </div>
                <DataTable
                  columns={columns}
                  data={items}
                  variant="professional"
                  actions={actions}
                  // Hide header on nested tables if they feel too busy, but let's keep it for now
                />
              </div>
            ))}
          </div>
        )}
      </Card>
    );
  };

  return (
    <div className="w-full space-y-8 animate-in fade-in duration-500">
      {apiFolder === 'BROKER_GLOBAL_DOCS' ? (
        <div className="flex flex-col gap-2">
          <PageHeader
            title="Broker Intelligence Vault"
            description="Secure, end-to-end encrypted storage for verified institutional brokers."
            breadcrumbs={[{ label: 'Vault Explorer' }]}
          >
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex w-fit items-center gap-2.5 rounded-lg border border-primary/15 bg-primary/5 px-3 py-2 shadow-sm backdrop-blur-sm transition-all">
                <div className="h-1.5 w-1.5 rounded-full bg-primary" />
                <span className="text-xs font-medium text-text-secondary">
                  Audit trail enabled
                </span>
              </div>
              <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
                <Button
                  variant="outline"
                  size="sm"
                  className="w-full gap-2 sm:w-auto"
                  onClick={() => setIsReorderModalOpen(true)}
                >
                  <ArrowUpDown size={15} />
                  Reorder documents
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="w-full gap-2 sm:w-auto"
                  onClick={openBrokerTypeMasters}
                >
                  <SlidersHorizontal size={15} />
                  Document type masters
                </Button>
                <Button
                  size="sm"
                  className="w-full gap-2 sm:w-auto"
                  onClick={() => setIsUploadDialogOpen(true)}
                  disabled={!canUpload}
                >
                  <Upload size={15} />
                  Open upload window
                </Button>
              </div>
            </div>
          </PageHeader>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          <PageHeader
            title="Document Vault"
            breadcrumbs={[{ label: 'Storage' }, { label: activeFolderLabel }]}
          />
          {!isSuperAdmin && <ComplianceBanner />}
        </div>
      )}

      <div className="grid grid-cols-1 gap-8 xl:grid-cols-12 xl:items-start">
        <section
          className={cn(
            'min-w-0 space-y-6',
            isSuperAdmin ? 'xl:col-span-12' : 'xl:col-span-8',
          )}
        >
          <Card className="p-1 px-4 border-border/40 bg-surface/50 backdrop-blur-sm shadow-sm overflow-visible">
            <div className="flex flex-col gap-4 py-3 xl:flex-row xl:items-center xl:justify-between">
              <div className="min-w-0 flex-1">
                {isFundManager ? (
                  <div className="px-3 py-2.5 rounded-lg bg-surface border border-border/60 inline-flex items-center gap-2">
                    <Layers size={14} className="text-primary" />
                    <span className="text-xs font-semibold text-text-primary">
                      Reports Workspace
                    </span>
                  </div>
                ) : isSuperAdmin ? (
                  <div className="px-3 py-2.5 rounded-lg bg-primary/5 border border-primary/20 inline-flex items-center gap-2">
                    <ShieldCheck size={14} className="text-primary" />
                    <span className="text-xs font-bold text-primary tracking-tight">
                      Broker Intelligence Vault
                    </span>
                  </div>
                ) : (
                  <FolderTabs
                    activeFolder={activeFolder}
                    onFolderChange={setActiveFolder}
                    role={user?.role}
                  />
                )}
              </div>
              {isBrokerFolder ? (
                <div className="flex w-full flex-col gap-3 xl:w-auto xl:flex-row xl:items-center">
                  <div className="flex items-center gap-2 rounded-lg border border-border/60 bg-background/50 px-3 py-2 text-xs font-medium text-text-secondary">
                    <SlidersHorizontal size={14} className="text-primary" />
                    <span>Filters</span>
                  </div>
                  <Select
                    value={brokerCategoryFilter}
                    onValueChange={setBrokerCategoryFilter}
                  >
                    <SelectTrigger className="h-10 w-full rounded-xl border-border/60 bg-background/50 font-medium xl:w-64">
                      <SelectValue placeholder="Document category" />
                    </SelectTrigger>
                    <SelectContent className="rounded-xl border-border/40 bg-surface shadow-xl">
                      <SelectItem value={BROKER_FILTER_ALL}>
                        All categories
                      </SelectItem>
                      {brokerDocTypes.map((type) => (
                        <SelectItem key={type.value} value={type.value}>
                          {type.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <Select
                    value={brokerAccessFilter}
                    onValueChange={setBrokerAccessFilter}
                  >
                    <SelectTrigger className="h-10 w-full rounded-xl border-border/60 bg-background/50 font-medium xl:w-48">
                      <SelectValue placeholder="Access mode" />
                    </SelectTrigger>
                    <SelectContent className="rounded-xl border-border/40 bg-surface shadow-xl">
                      <SelectItem value={BROKER_FILTER_ALL}>
                        All access
                      </SelectItem>
                      {BROKER_ACCESS_OPTIONS.map((option) => (
                        <SelectItem key={option.value} value={option.value}>
                          {option.value === 'PUBLIC_TO_AUTHORIZED'
                            ? 'Downloadable'
                            : 'Protected'}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <div className="relative w-full xl:w-72">
                    <Search
                      size={14}
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-text-secondary/60"
                    />
                    <Input
                      type="text"
                      placeholder="Search filename, title, description..."
                      className="h-10 rounded-xl border-border/60 bg-background/50 pl-9 font-medium transition-all focus:ring-primary/10"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                    />
                  </div>
                  {(search ||
                    brokerCategoryFilter !== BROKER_FILTER_ALL ||
                    brokerAccessFilter !== BROKER_FILTER_ALL) && (
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-10 px-3 text-text-secondary"
                      onClick={() => {
                        setSearch('');
                        setBrokerCategoryFilter(BROKER_FILTER_ALL);
                        setBrokerAccessFilter(BROKER_FILTER_ALL);
                      }}
                    >
                      Clear
                    </Button>
                  )}
                </div>
              ) : (
                <div className="relative w-full xl:w-72 xl:shrink-0">
                  <Search
                    size={14}
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-text-secondary/60"
                  />
                  <Input
                    type="text"
                    placeholder="Filter by filename..."
                    className="pl-9 h-10 bg-background/50 border-border/60 rounded-xl focus:ring-primary/10 transition-all font-medium"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </div>
              )}
            </div>
          </Card>

          <div className="space-y-4">
            <div className="flex items-center justify-between px-1">
              <div className="flex items-center gap-4">
                <h2 className="text-xs font-semibold text-text-secondary uppercase tracking-widest">
                  Directory:{' '}
                  <span className="text-text-primary ml-1">
                    {activeFolderLabel}
                  </span>
                </h2>
                <div className="h-1 w-1 rounded-full bg-border" />
                <p className="text-[10px] text-text-secondary uppercase tracking-widest opacity-60">
                  {visibleDocuments?.length ?? 0} Records found
                </p>
              </div>
              {!isInvestor && (
                <div className="flex items-center gap-2">
                  <Users size={14} className="text-text-secondary opacity-40" />
                  <span className="text-[10px] font-semibold text-text-secondary uppercase tracking-widest truncate max-w-[150px]">
                    {selectedInvestorLabel}
                  </span>
                </div>
              )}
            </div>

            {apiFolder === 'REPORTS' && reportsByYear ? (
              <div className="space-y-6">
                {reportsByYear.map(([year, docs]) => (
                  <YearAccordion key={year} year={year} docs={docs} />
                ))}
              </div>
            ) : visibleDocuments.length === 0 && !isLoading ? (
              <Card className="flex flex-col items-center justify-center py-24 text-center border-border/40 bg-surface/30 backdrop-blur-sm shadow-inner group">
                <div className="h-24 w-24 rounded-[2rem] bg-surface-muted flex items-center justify-center mb-8 rotate-12 group-hover:rotate-0 transition-all duration-700 shadow-2xl relative">
                  <div className="absolute inset-0 bg-primary/5 rounded-full animate-pulse scale-150 opacity-0 group-hover:opacity-100 transition-opacity" />
                  <FolderOpen
                    size={48}
                    className="text-text-secondary opacity-20 relative z-10"
                  />
                </div>
                <h3 className="text-2xl font-black text-text-primary tracking-tighter mb-3">
                  Vault is Empty
                </h3>
                <p className="text-xs text-text-secondary font-medium max-w-[280px] leading-relaxed opacity-60 mb-10">
                  No documents found in{' '}
                  <span className="text-primary font-bold">
                    {activeFolderLabel}
                  </span>
                  . Use the gateway on the right to upload new specialized
                  resources.
                </p>
                <div className="flex items-center gap-6 text-[10px] font-black text-text-secondary/30 uppercase tracking-[0.3em]">
                  <div className="flex items-center gap-2">
                    <ShieldCheck size={12} />
                    ES-256 Encrypted
                  </div>
                  <div className="h-1 w-1 rounded-full bg-border" />
                  <div className="flex items-center gap-2">
                    <Lock size={12} />
                    Private Access
                  </div>
                </div>
              </Card>
            ) : (
              <DataTable
                columns={columns}
                data={visibleDocuments}
                loading={isLoading}
                variant="professional"
                actions={actions}
                emptyMessage={`No documents found in ${activeFolderLabel}`}
              />
            )}
          </div>

          <div className="flex items-center justify-center py-4 text-[11px] font-medium text-text-secondary uppercase tracking-widest opacity-40 gap-4">
            <div className="flex items-center gap-1.5">
              <ShieldAlert size={12} />
              Strict Audit Policy
            </div>
            <div className="h-1 w-1 rounded-full bg-border" />
            <div>Audit trail enabled</div>
          </div>
        </section>

        <Dialog
          open={isBrokerTypeMastersOpen}
          onOpenChange={(open) => {
            if (!open && !updateBrokerDocumentTypesMutation.isPending) {
              setIsBrokerTypeMastersOpen(false);
            }
          }}
        >
          <DialogContent className="grid h-[min(720px,90vh)] w-[94vw] max-w-4xl grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden p-0">
            <DialogHeader className="border-b border-border/60 px-6 py-5">
              <DialogTitle>Broker document type masters</DialogTitle>
              <DialogDescription>
                Rename the document categories shown to brokers and Super
                Admins. System keys stay locked so existing documents keep their
                grouping.
              </DialogDescription>
            </DialogHeader>

            <div className="perfect-scrollbar min-h-0 space-y-3 overflow-y-auto p-6">
              {brokerTypeDrafts.map((type, index) => {
                const defaults = getBrokerDocTypeDefaults(type.value);

                return (
                  <div
                    key={type.value}
                    className="grid gap-4 rounded-xl border border-border/60 bg-surface p-4 shadow-sm lg:grid-cols-[180px_minmax(0,1fr)_minmax(0,1.2fr)]"
                  >
                    <div className="space-y-2">
                      <span className="inline-flex h-7 min-w-7 items-center justify-center rounded-md border border-primary/20 bg-primary/5 px-2 text-xs font-semibold text-primary">
                        {index + 1}
                      </span>
                      <div>
                        <p className="text-xs font-semibold text-text-primary">
                          System key
                        </p>
                        <p className="mt-1 break-all text-[11px] font-medium text-text-secondary">
                          {type.value}
                        </p>
                      </div>
                    </div>

                    <div className="space-y-1.5">
                      <label className="flex items-center gap-1.5 text-xs font-semibold text-text-primary">
                        <Type size={13} className="text-primary" />
                        Display name
                      </label>
                      <Input
                        value={type.label}
                        placeholder={defaults.label}
                        maxLength={120}
                        onChange={(event) =>
                          updateBrokerTypeDraft(
                            type.value,
                            'label',
                            event.target.value,
                          )
                        }
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="flex items-center gap-1.5 text-xs font-semibold text-text-primary">
                        <FileText size={13} className="text-primary" />
                        Default description
                        <span className="font-medium text-text-secondary">
                          (optional)
                        </span>
                      </label>
                      <textarea
                        value={type.subtext}
                        placeholder={defaults.subtext}
                        maxLength={180}
                        className="input-base min-h-[78px] resize-none py-2"
                        onChange={(event) =>
                          updateBrokerTypeDraft(
                            type.value,
                            'subtext',
                            event.target.value,
                          )
                        }
                      />
                    </div>
                  </div>
                );
              })}
            </div>

            <DialogFooter className="gap-2 border-t border-border/60 bg-surface px-6 py-4">
              <Button
                variant="outline"
                onClick={() =>
                  setBrokerTypeDrafts(
                    DEFAULT_BROKER_DOC_TYPES.map((type) => ({ ...type })),
                  )
                }
                disabled={updateBrokerDocumentTypesMutation.isPending}
              >
                Reset defaults
              </Button>
              <Button
                variant="outline"
                onClick={() => setIsBrokerTypeMastersOpen(false)}
                disabled={updateBrokerDocumentTypesMutation.isPending}
              >
                Cancel
              </Button>
              <Button
                onClick={() => updateBrokerDocumentTypesMutation.mutate()}
                disabled={
                  hasInvalidBrokerTypeDraft ||
                  updateBrokerDocumentTypesMutation.isPending
                }
              >
                {updateBrokerDocumentTypesMutation.isPending
                  ? 'Saving...'
                  : 'Save masters'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        <Dialog
          open={!!documentToEdit}
          onOpenChange={(open) => !open && setDocumentToEdit(null)}
        >
          <DialogContent className="w-[94vw] max-w-3xl overflow-hidden p-0">
            <DialogHeader className="border-b border-border/60 px-6 py-5">
              <DialogTitle>Edit broker document</DialogTitle>
              <DialogDescription>
                Update how this document is categorized and displayed in broker
                documents.
              </DialogDescription>
            </DialogHeader>

            <div className="grid gap-0 md:grid-cols-[minmax(0,1fr)_280px]">
              <section className="space-y-5 p-6">
                <div className="space-y-2">
                  <label className="text-sm font-semibold text-text-primary">
                    Document category
                  </label>
                  <Select
                    value={editBrokerDocType}
                    onValueChange={(nextDocType) => {
                      const defaults = getBrokerDocTypeDefaults(
                        nextDocType,
                        brokerDocTypes,
                      );
                      setEditBrokerDocType(defaults.value);
                      setEditBrokerDisplayTitle(defaults.label);
                      setEditBrokerDisplayDescription('');
                    }}
                  >
                    <SelectTrigger className="h-11 rounded-xl border-border/60 bg-background font-semibold">
                      <SelectValue placeholder="Select document category" />
                    </SelectTrigger>
                    <SelectContent className="rounded-xl border-border/40 bg-surface shadow-xl">
                      {brokerDocTypes.map((type) => (
                        <SelectItem key={type.value} value={type.value}>
                          {type.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  {BROKER_ACCESS_OPTIONS.map((option) => {
                    const Icon = option.icon;
                    const selected = editBrokerAccessLevel === option.value;
                    return (
                      <button
                        key={option.value}
                        type="button"
                        onClick={() => setEditBrokerAccessLevel(option.value)}
                        className={cn(
                          'rounded-xl border p-4 text-left transition-all focus:outline-none focus:ring-2 focus:ring-primary/30',
                          selected
                            ? 'border-primary/40 bg-primary/10 text-text-primary'
                            : 'border-border/60 bg-background hover:border-primary/25 hover:bg-surface-muted/40',
                        )}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-border/60 bg-surface text-primary">
                            <Icon size={16} />
                          </div>
                          <span
                            className={cn(
                              'mt-1 h-2.5 w-2.5 rounded-full border',
                              selected
                                ? 'border-primary bg-primary'
                                : 'border-border',
                            )}
                          />
                        </div>
                        <p className="mt-3 text-sm font-semibold">
                          {option.label}
                        </p>
                        <p className="mt-1 text-xs leading-relaxed text-text-secondary">
                          {option.description}
                        </p>
                      </button>
                    );
                  })}
                </div>

                <div className="space-y-4 rounded-xl border border-border/60 bg-surface p-4">
                  <div className="space-y-1.5">
                    <label className="flex items-center gap-1.5 text-xs font-semibold text-text-primary">
                      <Type size={13} className="text-primary" />
                      Display title
                    </label>
                    <Input
                      placeholder={selectedEditBrokerDocType.label}
                      className="h-10"
                      value={editBrokerDisplayTitle}
                      onChange={(event) =>
                        setEditBrokerDisplayTitle(event.target.value)
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <label className="flex items-center gap-1.5 text-xs font-semibold text-text-primary">
                      <FileText size={13} className="text-primary" />
                      Short description
                      <span className="font-medium text-text-secondary">
                        (optional)
                      </span>
                    </label>
                    <textarea
                      placeholder={selectedEditBrokerDocType.subtext}
                      className="input-base min-h-[92px] resize-none py-2"
                      value={editBrokerDisplayDescription}
                      onChange={(event) =>
                        setEditBrokerDisplayDescription(event.target.value)
                      }
                    />
                  </div>
                  <p className="text-[11px] leading-relaxed text-text-secondary">
                    A blank title uses the selected category default. A blank
                    description is hidden from broker documents.
                  </p>
                </div>
              </section>

              <aside className="border-border/60 bg-surface-muted/20 p-6 md:border-l">
                <p className="text-sm font-semibold text-text-primary">
                  Broker card preview
                </p>
                <p className="mt-1 text-xs leading-relaxed text-text-secondary">
                  Preview of the document card shown to authorized brokers.
                </p>

                <div className="mt-5 rounded-xl border border-border/60 bg-background p-4 shadow-sm">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-primary/15 bg-primary/10 text-primary">
                      {editBrokerAccessLevel === 'PUBLIC_TO_AUTHORIZED' ? (
                        <Download size={17} />
                      ) : (
                        <Lock size={17} />
                      )}
                    </div>
                    <span
                      className={cn(
                        'inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-semibold',
                        editBrokerAccessLevel === 'PUBLIC_TO_AUTHORIZED'
                          ? 'border-success/25 bg-success/5 text-success'
                          : 'border-primary/20 bg-primary/5 text-primary',
                      )}
                    >
                      {editBrokerAccessLevel === 'PUBLIC_TO_AUTHORIZED' ? (
                        <Download size={11} />
                      ) : (
                        <Lock size={11} />
                      )}
                      {editBrokerAccessLevel === 'PUBLIC_TO_AUTHORIZED'
                        ? 'Downloadable'
                        : 'Protected'}
                    </span>
                  </div>
                  <div className="mt-5 min-w-0">
                    <h3 className="line-clamp-2 text-base font-semibold text-text-primary">
                      {editBrokerMetadataPreview.title}
                    </h3>
                    {editBrokerMetadataPreview.description && (
                      <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-text-secondary">
                        {editBrokerMetadataPreview.description}
                      </p>
                    )}
                  </div>
                  <div className="mt-5 border-t border-border/60 pt-4">
                    <p className="truncate text-xs font-medium text-text-secondary">
                      {documentToEdit?.fileName || 'Selected document'}
                    </p>
                    <p className="mt-1 text-xs font-semibold text-primary">
                      {selectedEditAccessOption.value === 'PUBLIC_TO_AUTHORIZED'
                        ? 'View and download'
                        : 'Read-only preview'}
                    </p>
                  </div>
                </div>
              </aside>
            </div>

            <DialogFooter className="gap-2 border-t border-border/60 bg-surface px-6 py-4">
              <Button variant="outline" onClick={() => setDocumentToEdit(null)}>
                Cancel
              </Button>
              <Button
                onClick={() => updateBrokerDocumentMutation.mutate()}
                disabled={updateBrokerDocumentMutation.isPending}
              >
                {updateBrokerDocumentMutation.isPending
                  ? 'Saving...'
                  : 'Save changes'}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Review Modal */}
        <Dialog
          open={!!reviewFile}
          onOpenChange={(open) => !open && setReviewFile(null)}
        >
          <DialogContent
            className={cn(
              'transition-all duration-300',
              isFullscreen
                ? 'h-screen w-screen rounded-none border-none p-0 sm:max-w-none'
                : isBrokerReview
                  ? 'grid h-[min(760px,92vh)] w-[96vw] max-w-[96vw] grid-rows-[auto_minmax(0,1fr)_auto] overflow-hidden p-0 sm:max-w-6xl'
                  : 'sm:max-w-xl',
            )}
          >
            <DialogHeader
              className={cn(
                isFullscreen && 'hidden',
                isBrokerReview
                  ? 'border-b border-border/60 px-6 py-5'
                  : undefined,
              )}
            >
              <div
                className={cn(
                  isBrokerReview &&
                    'flex flex-col gap-4 pr-8 sm:flex-row sm:items-start sm:justify-between',
                )}
              >
                <div>
                  <DialogTitle>
                    {isBrokerReview
                      ? 'Review broker document'
                      : 'Review Document'}
                  </DialogTitle>
                  <DialogDescription
                    className={cn(isBrokerReview && 'mt-2 max-w-2xl')}
                  >
                    {isBrokerReview
                      ? 'Confirm the file preview and how this document will appear in broker documents.'
                      : 'Please verify the document content before uploading.'}
                  </DialogDescription>
                </div>
                {isBrokerReview && (
                  <div className="flex flex-wrap gap-2 text-[11px] font-semibold">
                    <span className="inline-flex items-center gap-1.5 rounded-md border border-primary/20 bg-primary/5 px-2.5 py-1 text-primary">
                      <SelectedBrokerAccessIcon size={12} />
                      {brokerAccessLevel === 'PUBLIC_TO_AUTHORIZED'
                        ? 'Download enabled'
                        : 'Read only'}
                    </span>
                    <span className="inline-flex max-w-[240px] items-center gap-1.5 rounded-md border border-border/70 bg-surface-muted/40 px-2.5 py-1 text-text-secondary">
                      <FileText size={12} />
                      <span className="truncate">{brokerPreviewTitle}</span>
                    </span>
                  </div>
                )}
              </div>
            </DialogHeader>

            {isBrokerReview && !isFullscreen ? (
              <div className="grid min-h-0 overflow-hidden bg-surface lg:grid-cols-[minmax(0,1fr)_360px]">
                <section className="flex min-h-0 flex-col gap-4 p-6">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <p className="text-sm font-semibold text-text-primary">
                        Document preview
                      </p>
                      <p className="mt-1 text-xs text-text-secondary">
                        Check that the uploaded PDF is the correct file before
                        saving it to the vault.
                      </p>
                    </div>
                    <span className="rounded-md border border-border/70 bg-surface-muted/40 px-2.5 py-1 text-[10px] font-semibold text-text-secondary">
                      {formatBytes(String(reviewFile?.size || 0))}
                    </span>
                  </div>

                  <div
                    ref={previewRef}
                    className="group relative flex min-h-0 flex-1 items-center justify-center rounded-xl border border-border/60 bg-surface-muted/40 shadow-sm"
                  >
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={toggleFullscreen}
                      className="absolute right-4 top-4 z-20 opacity-0 shadow-lg transition-opacity group-hover:opacity-100"
                    >
                      <Maximize size={14} className="mr-2" />
                      Fullscreen
                    </Button>

                    {uploadMutation.isPending ? (
                      <SecureUploadAnimation />
                    ) : reviewPreview &&
                      reviewFile?.type === 'application/pdf' ? (
                      <iframe
                        src={reviewPreview}
                        className="h-full w-full rounded-lg border-none"
                        title="PDF Preview"
                      />
                    ) : (
                      <div className="flex flex-col items-center gap-4 text-text-secondary">
                        <FileText size={56} className="opacity-50" />
                        <p className="max-w-sm truncate text-sm font-medium">
                          {reviewFileName}
                        </p>
                        <p className="text-xs opacity-60">
                          Preview not available for this file type.
                        </p>
                      </div>
                    )}
                  </div>
                </section>

                <aside className="perfect-scrollbar min-h-0 space-y-4 overflow-y-auto border-border/60 bg-surface-muted/20 p-6 lg:border-l">
                  <div className="rounded-xl border border-border/60 bg-surface p-4">
                    <p className="text-sm font-semibold text-text-primary">
                      Broker workspace card
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-text-secondary">
                      This is the card brokers will see after the upload is
                      published.
                    </p>

                    <div className="mt-4 rounded-xl border border-border/60 bg-background p-4 shadow-sm">
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-primary/15 bg-primary/10 text-primary">
                          {brokerAccessLevel === 'PUBLIC_TO_AUTHORIZED' ? (
                            <Download size={17} />
                          ) : (
                            <Lock size={17} />
                          )}
                        </div>
                        <span
                          className={cn(
                            'inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-semibold',
                            brokerAccessLevel === 'PUBLIC_TO_AUTHORIZED'
                              ? 'border-success/25 bg-success/5 text-success'
                              : 'border-primary/20 bg-primary/5 text-primary',
                          )}
                        >
                          {brokerAccessLevel === 'PUBLIC_TO_AUTHORIZED' ? (
                            <Download size={11} />
                          ) : (
                            <Lock size={11} />
                          )}
                          {brokerAccessLevel === 'PUBLIC_TO_AUTHORIZED'
                            ? 'Downloadable'
                            : 'Protected'}
                        </span>
                      </div>
                      <div className="mt-5 min-w-0">
                        <h3 className="line-clamp-2 text-base font-semibold text-text-primary">
                          {brokerPreviewTitle}
                        </h3>
                        {brokerPreviewDescription && (
                          <p className="mt-2 line-clamp-3 text-sm leading-relaxed text-text-secondary">
                            {brokerPreviewDescription}
                          </p>
                        )}
                      </div>
                      <div className="mt-5 border-t border-border/60 pt-4">
                        <div className="flex items-center justify-between gap-3 text-xs">
                          <span className="min-w-0 truncate font-medium text-text-secondary">
                            {reviewFileName}
                          </span>
                          <span className="shrink-0 font-semibold text-primary">
                            {brokerAccessLevel === 'PUBLIC_TO_AUTHORIZED'
                              ? 'View and download'
                              : 'View only'}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="rounded-xl border border-border/60 bg-surface p-4">
                    <p className="text-sm font-semibold text-text-primary">
                      Publishing rules
                    </p>
                    <dl className="mt-3 space-y-3 text-xs">
                      <div className="flex justify-between gap-4">
                        <dt className="text-text-secondary">Category</dt>
                        <dd className="text-right font-semibold text-text-primary">
                          {brokerPreviewTitle}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-4">
                        <dt className="text-text-secondary">Access</dt>
                        <dd className="text-right font-semibold text-text-primary">
                          {selectedBrokerAccessOption.label}
                        </dd>
                      </div>
                      <div className="flex justify-between gap-4">
                        <dt className="text-text-secondary">Broker action</dt>
                        <dd className="text-right font-semibold text-text-primary">
                          {brokerAccessLevel === 'PUBLIC_TO_AUTHORIZED'
                            ? 'Open and download'
                            : 'Read-only preview'}
                        </dd>
                      </div>
                    </dl>
                  </div>

                  <div className="flex items-start gap-3 rounded-xl border border-primary/10 bg-primary/5 p-4 text-primary">
                    <ShieldCheck size={16} className="mt-0.5 shrink-0" />
                    <p className="text-xs font-medium leading-relaxed">
                      Confirm this file, category, and broker access mode before
                      publishing it to the vault.
                    </p>
                  </div>
                </aside>
              </div>
            ) : (
              <div
                ref={previewRef}
                className={cn(
                  'group relative flex items-center justify-center rounded-xl border border-border/50 bg-surface-muted/50 shadow-sm',
                  isFullscreen
                    ? 'h-full w-full rounded-none border-none'
                    : 'm-4 min-h-[400px]',
                )}
              >
                <Button
                  variant="primary"
                  size="sm"
                  onClick={toggleFullscreen}
                  className="absolute right-4 top-4 z-20 opacity-0 shadow-lg transition-opacity group-hover:opacity-100"
                >
                  {isFullscreen ? (
                    <Minimize size={14} className="mr-2" />
                  ) : (
                    <Maximize size={14} className="mr-2" />
                  )}
                  {isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
                </Button>

                {uploadMutation.isPending ? (
                  <SecureUploadAnimation />
                ) : reviewPreview && reviewFile?.type === 'application/pdf' ? (
                  <iframe
                    src={reviewPreview}
                    className="h-full w-full rounded-lg border-none"
                    title="PDF Preview"
                    style={{ height: isFullscreen ? '100%' : '400px' }}
                  />
                ) : reviewPreview && reviewFile?.type.startsWith('image/') ? (
                  <img
                    src={reviewPreview}
                    alt="Preview"
                    className="max-h-full max-w-full rounded-lg object-contain shadow-sm"
                  />
                ) : (
                  <div className="flex flex-col items-center gap-4 text-text-secondary">
                    <FileText size={64} className="opacity-50" />
                    <p className="font-medium">{reviewFileName}</p>
                    <p className="text-xs opacity-60">
                      Preview not available for this file type.
                    </p>
                  </div>
                )}
              </div>
            )}

            {!isFullscreen && (
              <>
                {!isBrokerReview && (
                  <div className="mx-4 mb-4 flex items-center gap-3 rounded-lg border border-primary/10 bg-primary/5 p-3 text-xs text-primary">
                    <ShieldCheck size={16} />
                    <p className="font-medium">
                      I confirm this document is legible and valid.
                    </p>
                  </div>
                )}

                <DialogFooter
                  className={cn(
                    'gap-2 border-t p-4',
                    isBrokerReview ? 'bg-surface' : 'sm:gap-0',
                  )}
                >
                  {isBrokerReview && (
                    <Button
                      variant="outline"
                      onClick={() => {
                        setReviewFile(null);
                        setIsUploadDialogOpen(true);
                      }}
                    >
                      Back to upload details
                    </Button>
                  )}
                  <Button variant="outline" onClick={() => setReviewFile(null)}>
                    Discard
                  </Button>
                  <Button
                    onClick={confirmUpload}
                    disabled={uploadMutation.isPending}
                  >
                    {uploadMutation.isPending
                      ? 'Encrypting...'
                      : isBrokerReview
                        ? 'Publish to broker vault'
                        : 'Confirm & Upload'}
                  </Button>
                </DialogFooter>
              </>
            )}
          </DialogContent>
        </Dialog>

        <ConfirmDialog
          open={!!documentToDelete}
          title="Delete Document"
          description={`Are you sure you want to permanently delete "${documentToDelete?.fileName || 'this document'}"? This action cannot be undone.`}
          confirmLabel="Delete Forever"
          destructive
          onConfirm={() => {
            if (documentToDelete) {
              deleteMutation.mutate(documentToDelete.id);
              setDocumentToDelete(null);
            }
          }}
          onCancel={() => setDocumentToDelete(null)}
        />

        {!isSuperAdmin && (
          <aside className="space-y-6 xl:sticky xl:top-24 xl:col-span-4">
            {!isInvestor && !isSuperAdmin && (
              <Card className="p-6 border-border/40 bg-surface/30 backdrop-blur-sm shadow-sm group">
                <div className="flex items-center gap-2 mb-4">
                  <div className="p-2 bg-primary/10 rounded-lg text-primary">
                    <Users size={16} />
                  </div>
                  <h3 className="text-sm font-bold text-text-primary">
                    Investor Scope
                  </h3>
                </div>
                <p className="text-xs text-text-secondary font-medium leading-relaxed mb-6 opacity-80">
                  Switch context to manage documents for specific investors or
                  view entries globally.
                </p>
                <div className="relative group/select">
                  <Select
                    value={staffInvestorFilter}
                    onValueChange={setStaffInvestorFilter}
                  >
                    <SelectTrigger className="w-full bg-background/50 border-border/60 rounded-xl h-11 transition-all group-hover/select:border-primary/30">
                      <SelectValue placeholder="Select investor" />
                    </SelectTrigger>
                    <SelectContent className="rounded-xl border-border/40 shadow-xl overflow-hidden">
                      <SelectItem
                        value={STAFF_FILTER_ALL}
                        className="font-semibold text-xs py-3"
                      >
                        All Accessible Investors
                      </SelectItem>
                      <div className="h-px bg-border/40 my-1 mx-2" />
                      {investors.map((investor) => (
                        <SelectItem
                          key={investor.id}
                          value={investor.id}
                          className="text-xs py-3"
                        >
                          {investor.fullName}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                {/* Staff KYC Review Button */}
                {!isInvestor &&
                  !isFundManager &&
                  investorStatus === 'KYC_PENDING' && (
                    <div className="mt-6 animate-in slide-in-from-top-2 duration-500">
                      <div className="p-4 bg-primary/5 rounded-xl border border-primary/20 flex flex-col gap-3">
                        <div className="flex items-center gap-3">
                          <div className="p-2 bg-primary/10 rounded-full text-primary">
                            <ShieldCheck size={18} />
                          </div>
                          <div>
                            <h4 className="text-sm font-bold text-text-primary">
                              KYC Pending Review
                            </h4>
                            <p className="text-[10px] text-text-secondary opacity-80 leading-relaxed">
                              Documents have been submitted. Review and approve
                              to proceed.
                            </p>
                          </div>
                        </div>
                        <Button
                          className="w-full h-9 text-xs"
                          onClick={() => setIsStaffKycReviewOpen(true)}
                        >
                          Review KYC Documents
                        </Button>
                      </div>
                    </div>
                  )}
              </Card>
            )}

            {!isBrokerFolder && (
              <Card className="p-5 border-border/40 bg-surface/30 backdrop-blur-sm shadow-sm">
                <div className="flex items-start gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-primary/15 bg-primary/10 text-primary">
                    <Upload size={18} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <h3 className="text-sm font-bold text-text-primary">
                      Upload document
                    </h3>
                    <p className="mt-1 text-xs font-medium leading-relaxed text-text-secondary opacity-80">
                      {uploadHint}
                    </p>
                  </div>
                </div>

                {canUpload ? (
                  <Button
                    className="mt-5 w-full"
                    onClick={() => setIsUploadDialogOpen(true)}
                  >
                    <Upload size={15} className="mr-2" />
                    Open upload window
                  </Button>
                ) : (
                  <div className="mt-5 rounded-xl border border-dashed border-border/60 bg-surface-muted/30 px-4 py-5 text-center">
                    <HardDrive
                      size={24}
                      className="mx-auto mb-2 text-text-secondary/30"
                    />
                    <p className="text-[11px] font-bold uppercase tracking-widest text-text-secondary/50">
                      Upload disabled
                    </p>
                  </div>
                )}
              </Card>
            )}

            <Link to="/app/document-support" className="block">
              <Card className="p-6 bg-surface-muted/50 border-primary/20 group cursor-pointer overflow-hidden relative ring-offset-background transition-all hover:scale-[1.02] active:scale-[0.98] shadow-md hover:shadow-lg shadow-primary/5">
                <div className="absolute -top-10 -right-10 h-32 w-32 bg-primary/5 rounded-full group-hover:scale-125 transition-transform duration-500" />

                <div className="relative z-10 flex items-center justify-between">
                  <div className="space-y-1">
                    <p className="text-[10px] font-bold uppercase tracking-[2px] text-primary">
                      Knowledge Base
                    </p>
                    <h4 className="text-sm font-bold text-text-primary">
                      Document Support Center
                    </h4>
                  </div>
                  <div className="p-2 bg-primary text-white rounded-xl shadow-sm group-hover:translate-x-1 group-hover:-translate-y-1 transition-transform">
                    <ArrowUpRight size={20} />
                  </div>
                </div>
              </Card>
            </Link>
          </aside>
        )}

        <Dialog open={isUploadDialogOpen} onOpenChange={setIsUploadDialogOpen}>
          <DialogContent className="grid h-[min(760px,92vh)] w-[96vw] max-w-[96vw] grid-rows-[auto_minmax(0,1fr)] overflow-hidden p-0 sm:max-w-6xl">
            <div className="border-b border-border/60 px-6 py-5">
              <DialogHeader className="space-y-2">
                <div className="flex flex-col gap-4 pr-8 sm:flex-row sm:items-start sm:justify-between">
                  <div>
                    <DialogTitle>Upload document</DialogTitle>
                    <DialogDescription className="mt-2 max-w-2xl">
                      Choose the file first, then confirm exactly how it should
                      appear in broker documents.
                    </DialogDescription>
                  </div>
                  {apiFolder === 'BROKER_GLOBAL_DOCS' && (
                    <div className="flex flex-wrap gap-2 text-[11px] font-semibold">
                      <span className="inline-flex items-center gap-1.5 rounded-md border border-primary/20 bg-primary/5 px-2.5 py-1 text-primary">
                        {brokerAccessLevel === 'PUBLIC_TO_AUTHORIZED' ? (
                          <Download size={12} />
                        ) : (
                          <Lock size={12} />
                        )}
                        {brokerAccessLevel === 'PUBLIC_TO_AUTHORIZED'
                          ? 'Download enabled'
                          : 'Read only'}
                      </span>
                      <span className="inline-flex max-w-[220px] items-center gap-1.5 rounded-md border border-border/70 bg-surface-muted/40 px-2.5 py-1 text-text-secondary">
                        <FileText size={12} />
                        <span className="truncate">
                          {selectedBrokerDocType.label}
                        </span>
                      </span>
                    </div>
                  )}
                </div>
              </DialogHeader>
            </div>

            <div className="grid h-full min-h-0 overflow-hidden bg-surface lg:grid-cols-[minmax(0,1fr)_400px]">
              <section className="flex h-full min-h-0 min-w-0 flex-col p-6">
                <div className="mb-4 flex items-center justify-between gap-4">
                  <div>
                    <p className="text-sm font-semibold text-text-primary">
                      File
                    </p>
                    <p className="mt-1 text-xs text-text-secondary">
                      PDF uploads are checked in the review step before they are
                      saved.
                    </p>
                  </div>
                  <span className="hidden rounded-md border border-border/70 bg-surface-muted/40 px-2.5 py-1 text-[10px] font-bold uppercase tracking-widest text-text-secondary sm:inline-flex">
                    Max 10 MB
                  </span>
                </div>
                <UploadDropzone
                  onUpload={confirmUpload}
                  onFileSelect={handleKycFileSelect}
                  allowedTypes={FOLDER_ALLOWED_TYPES[apiFolder]}
                  maxFiles={apiFolder === 'BROKER_GLOBAL_DOCS' ? 5 : 3}
                  maxSizeMB={10}
                  className="flex min-h-0 flex-1 flex-col"
                  dropzoneClassName="grid min-h-[320px] flex-1 content-center gap-6 bg-background/60 lg:min-h-0"
                />
              </section>

              <section className="perfect-scrollbar h-full min-h-0 space-y-4 overflow-y-auto border-border/60 bg-surface-muted/20 p-6 lg:border-l">
                {apiFolder === 'REPORTS' ||
                apiFolder === 'BROKER_GLOBAL_DOCS' ? (
                  <>
                    <div className="flex items-start gap-3 rounded-xl border border-border/60 bg-surface p-4">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-primary/15 bg-primary/10 text-primary">
                        <Layers size={16} />
                      </div>
                      <div>
                        <p className="text-sm font-semibold text-text-primary">
                          Classification settings
                        </p>
                        <p className="mt-1 text-xs leading-relaxed text-text-secondary">
                          These settings control broker visibility, download
                          permission, and document grouping.
                        </p>
                      </div>
                    </div>

                    {apiFolder === 'REPORTS' && (
                      <div className="space-y-2 rounded-xl border border-border/60 bg-surface p-4">
                        <label className="text-xs font-semibold text-text-primary">
                          Report type
                        </label>
                        <Select
                          value={uploadDocType}
                          onValueChange={setUploadDocType}
                        >
                          <SelectTrigger className="w-full h-11 bg-surface-muted/30 border-border/60 rounded-xl font-bold">
                            <SelectValue placeholder="Select report type" />
                          </SelectTrigger>
                          <SelectContent className="bg-surface border-border shadow-2xl rounded-2xl">
                            {REPORT_TYPES.map((type) => (
                              <SelectItem
                                key={type.value}
                                value={type.value}
                                className="font-bold hover:bg-primary/5 transition-colors"
                              >
                                {type.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    )}

                    {apiFolder === 'BROKER_GLOBAL_DOCS' && (
                      <>
                        <div className="space-y-3 rounded-xl border border-border/60 bg-surface p-4">
                          <div className="mb-3">
                            <div className="flex items-center gap-2 text-xs font-semibold text-text-primary">
                              <Layers size={14} className="text-primary" />
                              Broker access
                            </div>
                            <p className="mt-1 text-[11px] leading-relaxed text-text-secondary">
                              Choose how brokers can open this document.
                            </p>
                          </div>
                          <div className="grid grid-cols-2 gap-2">
                            {BROKER_ACCESS_OPTIONS.map((option) => {
                              const Icon = option.icon;
                              const isSelected =
                                brokerAccessLevel === option.value;
                              return (
                                <button
                                  key={option.value}
                                  type="button"
                                  onClick={() =>
                                    setBrokerAccessLevel(option.value)
                                  }
                                  className={cn(
                                    'flex min-h-[78px] flex-col justify-between rounded-lg border p-3 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/20 focus-visible:ring-offset-2',
                                    isSelected
                                      ? 'border-primary/40 bg-primary/5'
                                      : 'border-border/60 bg-background hover:bg-surface-muted/40',
                                  )}
                                >
                                  <span className="flex items-center justify-between gap-2">
                                    <span
                                      className={cn(
                                        'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border',
                                        isSelected
                                          ? 'border-primary/20 bg-primary/10 text-primary'
                                          : 'border-border bg-surface-muted text-text-secondary',
                                      )}
                                    >
                                      <Icon size={15} />
                                    </span>
                                    <span
                                      className={cn(
                                        'h-2.5 w-2.5 rounded-full border',
                                        isSelected
                                          ? 'border-primary bg-primary'
                                          : 'border-border bg-surface',
                                      )}
                                    />
                                  </span>
                                  <span className="mt-3 block text-xs font-semibold text-text-primary">
                                    {option.label}
                                  </span>
                                </button>
                              );
                            })}
                          </div>
                          <p className="text-[11px] leading-relaxed text-text-secondary">
                            Protected files stay read-only after NDA approval.
                            Download-enabled files include broker download
                            access.
                          </p>
                        </div>

                        <div className="space-y-2 rounded-xl border border-border/60 bg-surface p-4">
                          <label className="flex items-center gap-2 text-xs font-semibold text-text-primary">
                            <ShieldCheck size={14} className="text-primary" />
                            Document category
                          </label>
                          <Select
                            value={brokerDocType}
                            onValueChange={(nextDocType) => {
                              const defaults = getBrokerDocTypeDefaults(
                                nextDocType,
                                brokerDocTypes,
                              );
                              setBrokerDocType(defaults.value);
                              setBrokerDisplayTitle(defaults.label);
                              setBrokerDisplayDescription('');
                            }}
                          >
                            <SelectTrigger className="h-11 w-full rounded-xl border-border/60 bg-background font-semibold">
                              <SelectValue placeholder="Select document category" />
                            </SelectTrigger>
                            <SelectContent className="rounded-xl border-border/40 bg-surface shadow-xl">
                              {brokerDocTypes.map((type) => (
                                <SelectItem
                                  key={type.value}
                                  value={type.value}
                                  className="py-3"
                                >
                                  <span className="font-semibold">
                                    {type.label}
                                  </span>
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          <p className="text-[11px] leading-relaxed text-text-secondary">
                            {selectedBrokerDocType.subtext}
                          </p>
                        </div>

                        <div className="space-y-3 rounded-xl border border-border/60 bg-surface p-4">
                          <div className="space-y-1.5">
                            <label className="flex items-center gap-1.5 text-xs font-semibold text-text-primary">
                              <Type size={13} className="text-primary" />
                              Display title
                            </label>
                            <Input
                              placeholder={selectedBrokerDocType.label}
                              className="h-10"
                              value={brokerDisplayTitle}
                              onChange={(e) =>
                                setBrokerDisplayTitle(e.target.value)
                              }
                            />
                          </div>
                          <div className="space-y-1.5">
                            <label className="flex items-center gap-1.5 text-xs font-semibold text-text-primary">
                              <FileText size={13} className="text-primary" />
                              Short description
                              <span className="font-medium text-text-secondary">
                                (optional)
                              </span>
                            </label>
                            <textarea
                              placeholder={selectedBrokerDocType.subtext}
                              className="input-base min-h-[84px] resize-none py-2"
                              value={brokerDisplayDescription}
                              onChange={(e) =>
                                setBrokerDisplayDescription(e.target.value)
                              }
                            />
                          </div>
                          <p className="text-[11px] leading-relaxed text-text-secondary">
                            These fields control the broker-facing card title
                            and description. A blank title uses the selected
                            category default; a blank description is hidden from
                            broker documents.
                          </p>
                        </div>
                      </>
                    )}
                  </>
                ) : (
                  <div className="rounded-xl border border-border/60 bg-surface-muted/30 p-4">
                    <div className="flex items-start gap-3">
                      <ShieldCheck size={16} className="mt-0.5 text-primary" />
                      <div>
                        <p className="text-xs font-semibold text-text-primary">
                          Secure upload
                        </p>
                        <p className="mt-1 text-xs leading-relaxed text-text-secondary">
                          This document will be saved to the selected folder and
                          recorded in the audit trail.
                        </p>
                      </div>
                    </div>
                  </div>
                )}
              </section>
            </div>
          </DialogContent>
        </Dialog>

        <KYCReviewDialog
          open={isStaffKycReviewOpen}
          onOpenChange={setIsStaffKycReviewOpen}
          investor={selectedInvestorProfile}
          onApprove={() => approveKycMutation.mutate()}
          onReject={(remarks) => rejectKycMutation.mutate(remarks)}
          isApproving={approveKycMutation.isPending}
          isRejecting={rejectKycMutation.isPending}
          onDownload={openDocumentDownload}
          canApprove={user?.role === 'ADMIN'}
        />

        <DocumentPreviewDialog
          open={!!documentToPreview}
          onOpenChange={(open) => !open && setDocumentToPreview(null)}
          document={documentToPreview}
          onDownload={openDocumentDownload}
          hideDownload={user?.role === 'BROKER'}
        />

        <DocumentReorderModal
          open={isReorderModalOpen}
          onOpenChange={setIsReorderModalOpen}
          documents={documents}
        />
      </div>
    </div>
  );
}
