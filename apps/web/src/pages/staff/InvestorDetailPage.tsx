import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useParams, useNavigate, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import api from '../../lib/api';
import { useMessaging } from '../../contexts/MessagingContext';
import { getInvestorOnboardingDisplayStatus } from '../../lib/investorOnboarding';
import {
  Activity,
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  FileText,
  Files,
  History,
  MessageSquare,
  Send,
  Search,
  Settings,
  ShieldCheck,
  Trash2,
  Upload,
  User,
  MoreVertical,
  Download,
  Eye,
  HardDrive,
  Clock,
  Loader2,
  Mail,
  RotateCw,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../../contexts/AuthContext';
import { StatusPill } from '../../components/ui/StatusPill';
import { AuditTimeline } from '../../components/privacy/AuditTimeline';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '../../components/ui/alert-dialog';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '../../components/ui/Dialog';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../../components/ui/Tabs';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { getFileIcon, formatBytes } from '../../lib/documents';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { cn } from '../../lib/utils';
import { LocalFilePreviewDialog } from '../../components/documents/LocalFilePreviewDialog';
import { DocumentPreviewDialog } from '../../components/documents/DocumentPreviewDialog';
import { PhaseProgressIndicator } from '../../components/ui/PhaseProgressIndicator';
import { SubscriptionPackageReviewDialog } from '../../components/documents/SubscriptionPackageReviewDialog';
import { SubscriptionConfirmationDialog } from '../../components/investors/SubscriptionConfirmationDialog';
import { DueDiligenceApprovalDialog } from '../../components/investors/DueDiligenceApprovalDialog';

const PAYMENT_THREAD_SUBJECT = 'Payment Verification';

const formatMoney = (amountPence?: number | null, currency = 'gbp') =>
  new Intl.NumberFormat('en-GB', {
    style: 'currency',
    currency: currency.toUpperCase(),
  }).format((Number(amountPence || 0) || 0) / 100);

const TABS = [
  { id: 'overview', label: 'Overview', icon: User },
  { id: 'onboarding', label: 'Onboarding', icon: Activity },
  { id: 'documents', label: 'Documents', icon: Files },
  { id: 'messages', label: 'Messages', icon: MessageSquare },
  { id: 'audit', label: 'Audit Log', icon: History },
];

const CONTRACT_DATE_FORMATTER = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: true,
  timeZoneName: 'short',
});

function formatDateTimeSafe(value: unknown) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(String(value));
  return Number.isNaN(date.getTime()) ? null : CONTRACT_DATE_FORMATTER.format(date);
}

type InvestorAuditEvent = {
  id: string;
  action: string;
  actor?: string | null;
  actorEmail?: string | null;
  entityType?: string | null;
  entityId?: string | null;
  metadata?: Record<string, unknown> | null;
  ip?: string | null;
  userAgent?: string | null;
  createdAt: string;
};

type InvestorTimelineEvent = {
  id: string;
  type: 'LOGIN' | 'UPLOAD' | 'DOWNLOAD' | 'STATUS_CHANGE' | 'PRIVACY_REQUEST';
  actor: string;
  description: string;
  timestamp: string;
};

function formatAuditRelativeTime(value: string) {
  const timestamp = new Date(value).getTime();
  if (!Number.isFinite(timestamp)) return 'Unknown time';

  const diffMs = Date.now() - timestamp;
  const minutes = Math.floor(diffMs / (1000 * 60));
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes}m ago`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;

  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;

  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date(timestamp));
}

function formatAuditToken(value: string) {
  return value
    .toLowerCase()
    .split('_')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function asAuditString(value: unknown) {
  return typeof value === 'string' ? value : '';
}

function mapInvestorAuditEventType(action: string): InvestorTimelineEvent['type'] {
  if (
    [
      'LOGIN_SUCCESS',
      'LOGIN_FAILURE',
      'MFA_FAILURE',
      'MFA_VERIFIED',
      'MFA_CODE_RESENT',
      'PASSWORD_SETUP_REQUIRED',
      'PASSWORD_RESET_REQUESTED',
      'PASSWORD_RESET_COMPLETED',
    ].includes(action)
  ) {
    return 'LOGIN';
  }
  if (action.includes('UPLOAD')) {
    return 'UPLOAD';
  }
  if (action.includes('DOWNLOAD') || action.includes('EXPORT')) {
    return 'DOWNLOAD';
  }
  if (action.includes('PRIVACY') || action.includes('DSAR')) {
    return 'PRIVACY_REQUEST';
  }
  return 'STATUS_CHANGE';
}

function buildInvestorAuditDescription(event: InvestorAuditEvent) {
  const metadata = event.metadata || {};
  const email = asAuditString(metadata.email) || event.actorEmail || event.actor || 'Investor';
  const reason = asAuditString(metadata.reason);
  const method = asAuditString(metadata.method);
  const stage = asAuditString(metadata.stage);
  const note = asAuditString(metadata.note) || asAuditString(metadata.message);
  const docType = asAuditString(metadata.docType);
  const reportType = asAuditString(metadata.reportType);
  const remarks = asAuditString(metadata.remarks);
  const fromStatus = asAuditString(metadata.fromStatus);
  const toStatus = asAuditString(metadata.toStatus);
  const solicitorId = asAuditString(metadata.toSolicitorId);
  const ddApprovedAt = asAuditString(metadata.approvedAt);

  switch (event.action) {
    case 'LOGIN_FAILURE':
      return `Login attempt failed for ${email}${reason ? ` (${formatAuditToken(reason)})` : ''}${event.ip ? ` from ${event.ip}` : ''}.`;
    case 'LOGIN_SUCCESS':
      return `Password accepted for ${email}${stage ? ` at ${formatAuditToken(stage)}` : ''}${event.ip ? ` from ${event.ip}` : ''}.`;
    case 'MFA_FAILURE':
      return `MFA verification failed for ${email}${reason ? ` (${formatAuditToken(reason)})` : ''}.`;
    case 'MFA_VERIFIED':
      return `Investor completed sign-in${method ? ` via ${formatAuditToken(method)}` : ''}.`;
    case 'MFA_CODE_RESENT':
      return `A new MFA code was sent${method ? ` via ${formatAuditToken(method)}` : ''}.`;
    case 'PASSWORD_SETUP_REQUIRED':
      return `First-time password setup was required for ${email}.`;
    case 'PASSWORD_RESET_REQUESTED':
      return `Password reset was requested for ${email}.`;
    case 'PASSWORD_RESET_COMPLETED':
      return `Password reset completed for ${email}.`;
    case 'STATUS_CHANGE':
      if (fromStatus || toStatus) {
        return `Status changed from ${formatAuditToken(fromStatus || 'UNKNOWN')} to ${formatAuditToken(toStatus || 'UNKNOWN')}.`;
      }
      return 'Investor status changed.';
    case 'SIGNATURE_REQUEST_SENT':
      return `${formatAuditToken(docType || 'DOCUMENT')} envelope was sent for signature.`;
    case 'SIGNATURE_ENGAGEMENT_COMPLETED':
      return 'Investor signed the engagement letter.';
    case 'SIGNATURE_SUBSCRIPTION_PARTIAL_COMPLETED':
      return 'Investor signed the subscription documents. Awaiting countersignature.';
    case 'SIGNATURE_SUBSCRIPTION_COMPLETED':
      return 'Subscription signing completed.';
    case 'KYC_SUBMITTED': {
      const docCount = Number(metadata.docCount || 0);
      return `Investor submitted KYC documents${docCount > 0 ? ` (${docCount} file${docCount === 1 ? '' : 's'})` : ''}.`;
    }
    case 'KYC_APPROVED_MANUAL':
      return 'KYC was approved manually by an administrator.';
    case 'KYC_SOLICITOR_APPROVED':
      return `Solicitor approved KYC${ddApprovedAt ? ` on ${formatDateTimeSafe(ddApprovedAt)}` : ''}.`;
    case 'PAYMENT_NOTIFICATION_SENT':
      return `Investor reported that payment was sent${note ? `: "${note}"` : ''}.`;
    case 'PAYMENT_NOTIFICATION_ESCALATED_NO_SOLICITOR':
      return `Investor reported payment${note ? `: "${note}"` : ''}, and the alert was escalated because no solicitor was assigned.`;
    case 'SUBSCRIPTION_CONFIRMED':
      return 'Subscription was confirmed.';
    case 'SUBSCRIPTION_REJECTED':
      return `Subscription was rejected${remarks ? `: ${remarks}` : ''}.`;
    case 'FUNDS_CONFIRMED':
      return 'Administrator confirmed receipt of funds.';
    case 'SOLICITOR_FUNDS_RECEIVED_CONFIRMED':
      return 'Solicitor confirmed that funds were received.';
    case 'SOLICITOR_FUNDS_TRANSFERRED_TO_ADMIN':
      return 'Solicitor confirmed that funds were transferred to the administrator.';
    case 'FUNDS_TRANSFER_REQUESTED':
      return 'Investor requested a funds transfer review.';
    case 'INVESTOR_ACCOUNT_CREATED':
      return 'Investor account was created.';
    case 'INVESTOR_PROFILE_UPDATED':
      return 'Investor profile details were updated.';
    case 'INVESTOR_SOLICITOR_ASSIGNED':
      return `A solicitor was assigned${solicitorId ? ` (${solicitorId.slice(0, 8)})` : ''}.`;
    case 'INVESTOR_SOLICITOR_UNASSIGNED':
      return 'The assigned solicitor was removed.';
    case 'REPORT_UPLOAD_REQUESTED':
      return `Investor requested a ${formatAuditToken(reportType || 'REPORT')} report upload${note ? `: "${note}"` : ''}.`;
    case 'SOLICITOR_REMINDER_SENT': {
      const reminderCount = Number(metadata.count || 0);
      return `Reminder sent to the solicitor${reminderCount > 0 ? ` (${reminderCount}/5)` : ''}.`;
    }
    case 'DUE_DILIGENCE_REPORT_UPLOADED':
      return 'Due diligence report was uploaded.';
    case 'SHARE_CERTIFICATE_ISSUED':
      return 'Share certificate was issued.';
    case 'ADMIN_FINAL_APPROVAL_REQUIRED':
      return 'Final admin approval was requested.';
    default:
      return `${formatAuditToken(event.action)}.`;
  }
}

export default function InvestorDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { openPocketChat } = useMessaging();
  const queryClient = useQueryClient();
  const { user, socket } = useAuth();
  const [activeTab, setActiveTab] = useState('overview');

  const downloadMutation = useMutation({
    mutationFn: async (documentId: string) => {
      const res = await api.get(`/documents/${documentId}/download-url`);
      return res.data?.url as string;
    },
    onSuccess: (url) => {
      if (!url) {
        toast.error('Download URL was not returned.');
        return;
      }
      window.open(url, '_blank', 'noopener,noreferrer');
    },
    onError: (error: any) => {
      const message = error?.response?.data?.message || 'Unable to open document.';
      toast.error(Array.isArray(message) ? message.join(', ') : message);
    },
  });
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [isPaymentConfirmDialogOpen, setIsPaymentConfirmDialogOpen] = useState(false);
  const [localFileToPreview, setLocalFileToPreview] = useState<File | null>(null);
  const [isSubscriptionReviewOpen, setIsSubscriptionReviewOpen] = useState(false);
  const [isSubscriptionConfirmationOpen, setIsSubscriptionConfirmationOpen] = useState(false);
  const [isFundsConfirmationOpen, setIsFundsConfirmationOpen] = useState(false);
  const [isShareCertificateReviewOpen, setIsShareCertificateReviewOpen] = useState(false);
  const [shareCertificateFile, setShareCertificateFile] = useState<File | null>(null);
  const [isPreviewModalOpen, setIsPreviewModalOpen] = useState(false);
  const [isSolicitorTransferConfirmationOpen, setIsSolicitorTransferConfirmationOpen] = useState(false);
  const [previewDocument, setPreviewDocument] = useState<any>(null);
  const [isDdReportConfirmOpen, setIsDdReportConfirmOpen] = useState(false);
  const [isDdApprovalDialogOpen, setIsDdApprovalDialogOpen] = useState(false);
  const [pendingDdReportFile, setPendingDdReportFile] = useState<File | null>(null);
  const [isOpeningSignature, setIsOpeningSignature] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const ddReportInputRef = useRef<HTMLInputElement>(null);

  const subscriptionPollingStartRef = useRef<number | null>(null);
  const autoIssueAttemptRef = useRef<string | null>(null);
  const autoSyncAfterCountersignRef = useRef(false);
  const pendingCountersignRetryCountRef = useRef(0);
  const subscriptionSyncSignalKey = id ? `subscription-countersign-sync:${id}` : '';

  const markPendingCountersignSync = () => {
    if (!subscriptionSyncSignalKey || typeof window === 'undefined') return;
    try {
      window.sessionStorage.setItem(subscriptionSyncSignalKey, '1');
    } catch {
      // Best-effort client hint only.
    }
  };

  const hasPendingCountersignSync = () => {
    if (!subscriptionSyncSignalKey || typeof window === 'undefined') return false;
    try {
      return window.sessionStorage.getItem(subscriptionSyncSignalKey) === '1';
    } catch {
      return false;
    }
  };

  const clearPendingCountersignSync = () => {
    if (subscriptionSyncSignalKey && typeof window !== 'undefined') {
      try {
        window.sessionStorage.removeItem(subscriptionSyncSignalKey);
      } catch {
        // Ignore storage cleanup failures.
      }
    }

    if (searchParams.get('subscriptionSync') === '1') {
      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete('subscriptionSync');
      setSearchParams(nextParams, { replace: true });
    }
  };

  const { data: investor, isLoading } = useQuery({
    queryKey: ['investor', id],
    enabled: Boolean(id),
    queryFn: async () => {
      const res = await api.get(`/investors/${id}`);
      return res.data;
    },
    refetchInterval: (query: any) => {
      const data = query.state.data;
      if (!data) return false;

      const rawStatus = data.status || 'ONBOARDING_INITIATED';
      const hasSubscription = (data.signatureEnvelopes || []).some((e: any) => e.docType === 'SUBSCRIPTION');

      // Stop polling if investor has moved past KYC_APPROVED
      const postKycStatuses = [
        'SUBSCRIPTION_COMPLETED_AWAITING_CONFIRMATION',
        'SUBSCRIPTION_CONFIRMED_BY_SOLICITOR',
        'SOLICITOR_FUNDS_RECEIVED',
        'SOLICITOR_FUNDS_TRANSFERRED',
        'ADMIN_FUNDS_CONFIRMED',
        'COMPLETED',
      ];

      if (postKycStatuses.includes(rawStatus) || hasSubscription) {
        subscriptionPollingStartRef.current = null;
        return false;
      }

      // Only poll while KYC_APPROVED and no envelope exists yet — with a 60s cap
      if (rawStatus === 'KYC_APPROVED' && !hasSubscription) {
        if (!subscriptionPollingStartRef.current) {
          subscriptionPollingStartRef.current = Date.now();
        }
        const elapsed = Date.now() - subscriptionPollingStartRef.current;
        if (elapsed > 60000) {
          subscriptionPollingStartRef.current = null;
          return false; // Timeout — stop polling, don't loop indefinitely
        }
        return 3000;
      }
      return false;
    },
  });

  const { data: solicitors = [] } = useQuery({
    queryKey: ['users', 'solicitors'],
    enabled: user?.role === 'ADMIN',
    queryFn: async () => {
      const res = await api.get('/users/solicitors');
      return res.data || [];
    },
  });

  const { data: subscriptionDocs = [] } = useQuery({
    queryKey: ['documents', 'SUBSCRIPTION_DOCUMENTS', id],
    enabled:
      Boolean(id) &&
      [
        'SUBSCRIPTION_CONFIRMED_BY_SOLICITOR',
        'SOLICITOR_FUNDS_RECEIVED',
        'SOLICITOR_FUNDS_TRANSFERRED',
        'ADMIN_FUNDS_CONFIRMED',
        'COMPLETED',
      ].includes(investor?.status),
    queryFn: async () => {
      const res = await api.get('documents', {
        params: {
          folderKey: 'SUBSCRIPTION_DOCUMENTS',
          investorId: id,
        },
      });
      return Array.isArray(res.data) ? res.data : [];
    },
  });

  const latestPaymentProof = useMemo(() => {
    return subscriptionDocs
      .filter((doc: any) => doc.docType === 'PAYMENT_PROOF')
      .sort((a: any, b: any) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())[0];
  }, [subscriptionDocs]);




  const issueSubscriptionMutation = useMutation({
    mutationFn: async () => {
      if (!id) throw new Error('Investor id is missing');
      const res = await api.post(`/investors/${id}/subscription/issue`);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['investor', id] });
      queryClient.invalidateQueries({ queryKey: ['investors'] });
    },
    onError: (error: any) => {
      const message =
        error?.response?.data?.message ||
        error?.message ||
        'Failed to issue subscription documents.';
      toast.error(Array.isArray(message) ? message.join(', ') : message);
    },
  });

  const countersignSubscriptionMutation = useMutation({
    mutationFn: async () => {
      if (!id) throw new Error('Investor id is missing');
      const res = await api.post(`/investors/${id}/subscription/countersign-url`);
      return res.data;
    },
    onSuccess: (data) => {
      if (data?.signingUrl) {
        markPendingCountersignSync();
        setIsOpeningSignature(true);
        toast.success('Redirecting to Zoho Sign to countersign...');
        window.location.href = data.signingUrl;
      } else {
        setIsOpeningSignature(false);
        toast.error('Did not receive a signing URL from Zoho Sign.');
      }
    },
    onError: (error: any) => {
      setIsOpeningSignature(false);
      const message =
        error?.response?.data?.message ||
        error?.message ||
        'Failed to generate countersign URL.';
      toast.error(Array.isArray(message) ? message.join(', ') : message);
    },
  });

  const syncSubscriptionStatusMutation = useMutation({
    mutationFn: async (options?: { silent?: boolean }) => {
      if (!id) throw new Error('Investor id is missing');
      const res = await api.post(`/investors/${id}/subscription/sync`);
      return {
        data: res.data,
        silent: options?.silent ?? false,
      };
    },
    onSuccess: ({ data, silent }) => {
      if (!silent) {
        toast.success('signature status synchronized successfully.');
      }
      queryClient.invalidateQueries({ queryKey: ['investor', id] });
      queryClient.invalidateQueries({ queryKey: ['investors'] });
      queryClient.invalidateQueries({ queryKey: ['documents', 'SUBSCRIPTION_DOCUMENTS', id] });

      if (
        [
          'SUBSCRIPTION_CONFIRMED_BY_SOLICITOR',
          'SOLICITOR_FUNDS_RECEIVED',
          'SOLICITOR_FUNDS_TRANSFERRED',
          'ADMIN_FUNDS_CONFIRMED',
          'COMPLETED',
        ].includes(data?.investorStatus)
      ) {
        clearPendingCountersignSync();
        autoSyncAfterCountersignRef.current = false;
        pendingCountersignRetryCountRef.current = 0;
      }
    },
    onError: (error: any, options) => {
      const message =
        error?.response?.data?.message ||
        error?.message ||
        'Failed to synchronize status.';
      if (!options?.silent) {
        toast.error(Array.isArray(message) ? message.join(', ') : message);
      }
    },
  });

  const currentStatus = getInvestorOnboardingDisplayStatus(investor?.status || 'ONBOARDING_INITIATED');
  const isAdministratorView = user?.role === 'ADMIN';
  const statusPillLabelOverride =
    isAdministratorView && currentStatus === 'AWAITING_PAYMENT_CONFIRMATION'
      ? 'Engagement in progress'
      : undefined;
  const auditTimelineEvents = useMemo<InvestorTimelineEvent[]>(() => {
    const auditLogs = Array.isArray(investor?.auditLogs)
      ? (investor.auditLogs as InvestorAuditEvent[])
      : [];

    return auditLogs.map((event) => ({
      id: event.id,
      type: mapInvestorAuditEventType(event.action),
      actor: event.actor || event.actorEmail || 'System',
      description: buildInvestorAuditDescription(event),
      timestamp: formatAuditRelativeTime(String(event.createdAt || '')),
    }));
  }, [investor?.auditLogs]);
  const profileMeta = investor?.metadata && typeof investor.metadata === 'object' ? (investor.metadata as any) : {};
  const profileContact = {
    fullName: investor?.fullName || '',
    email: investor?.user?.email || '',
    phone: investor?.phone || '',
    timezone: profileMeta.timezone || '',
    addressLine1: profileMeta.addressLine1 || '',
    addressLine2: profileMeta.addressLine2 || '',
    city: profileMeta.city || '',
    country: profileMeta.country || '',
    postcode: profileMeta.postcode || '',
    notes: profileMeta.notes || '',
  };
  const ddReportDocumentId =
    typeof profileMeta.ddReportDocumentId === 'string'
      ? profileMeta.ddReportDocumentId.trim()
      : '';
  const ddReportDocument = useMemo(() => {
    if (!Array.isArray(investor?.documents)) {
      return null;
    }
    if (ddReportDocumentId) {
      const matchedDocument = investor.documents.find(
        (doc: any) => doc.id === ddReportDocumentId,
      );
      if (matchedDocument) {
        return matchedDocument;
      }
    }

    return (
      [...investor.documents]
        .filter(
          (doc: any) =>
            doc?.folderKey === 'KYC_DOCUMENTS' &&
            String(doc?.docType || '').toUpperCase() === 'REPORT',
        )
        .sort(
          (a: any, b: any) =>
            new Date(b?.createdAt || 0).getTime() -
            new Date(a?.createdAt || 0).getTime(),
        )[0] || null
    );
  }, [ddReportDocumentId, investor?.documents]);
  const ddReportUploadedAt =
    typeof profileMeta.ddReportUploadedAt === 'string' &&
    profileMeta.ddReportUploadedAt.trim()
      ? profileMeta.ddReportUploadedAt
      : ddReportDocument?.createdAt || '';
  const hasDdReport = Boolean(ddReportDocument || ddReportUploadedAt);
  const latestEngagementEnvelope = (investor?.signatureEnvelopes || []).find((e: any) => e.docType === 'ENGAGEMENT');
  const latestSubscriptionEnvelope = (investor?.signatureEnvelopes || []).find(
    (e: any) => e.docType === 'SUBSCRIPTION',
  );
  const isCountersignReturnSyncing =
    currentStatus === 'SUBSCRIPTION_COMPLETED_AWAITING_CONFIRMATION' &&
    (searchParams.get('subscriptionSync') === '1' ||
      hasPendingCountersignSync() ||
      autoSyncAfterCountersignRef.current ||
      syncSubscriptionStatusMutation.isPending);
  const canSendSubscription = user?.role === 'ADMIN' && currentStatus === 'KYC_APPROVED';
  const issueSubscriptionErrorMessage = useMemo(() => {
    const message =
      (issueSubscriptionMutation.error as any)?.response?.data?.message ||
      (issueSubscriptionMutation.error as any)?.message ||
      '';
    return Array.isArray(message) ? message.join(', ') : String(message || '');
  }, [issueSubscriptionMutation.error]);
  const isAssignedSolicitor = user?.role !== 'SOLICITOR' || investor?.assignedSolicitorId === user?.id;
  const latestSolicitorFeePayment = useMemo(() => {
    const payments = Array.isArray((investor as any)?.payments)
      ? ((investor as any).payments as any[])
      : [];
    return payments.find((payment) => payment?.type === 'SOLICITOR_FEE') || null;
  }, [investor]);
  const solicitorFeePaid = latestSolicitorFeePayment?.status === 'SUCCEEDED';
  const solicitorFeeLabel = formatMoney(
    (investor as any)?.solicitorFeeAmountPence ?? 60000,
    (investor as any)?.solicitorFeeCurrency ?? 'gbp',
  );
  const canMarkPaymentReceived =
    user?.role === 'SUPER_ADMIN' &&
    currentStatus === 'AWAITING_PAYMENT_CONFIRMATION' &&
    !solicitorFeePaid;

  const { data: messagingThreads = [] } = useQuery({
    queryKey: ['messaging', 'threads', 'payment-card', id],
    enabled: canMarkPaymentReceived && Boolean(id),
    queryFn: async () => {
      const res = await api.get('/messaging/threads');
      return Array.isArray(res.data) ? res.data : [];
    },
  });

  const paymentVerificationThread = useMemo(() => {
    const investorId = String(id || '');
    return (messagingThreads as any[]).find((thread: any) => {
      const subject = typeof thread?.subject === 'string' ? thread.subject.trim().toLowerCase() : '';
      const threadInvestorId = typeof thread?.investor?.id === 'string' ? thread.investor.id : '';
      return subject === PAYMENT_THREAD_SUBJECT.toLowerCase() && threadInvestorId === investorId;
    }) || null;
  }, [id, messagingThreads]);

  const paymentVerificationThreadId = paymentVerificationThread?.id || null;

  const { data: paymentThreadMessages = [] } = useQuery({
    queryKey: ['messaging', 'messages', 'payment-card', paymentVerificationThreadId],
    enabled: canMarkPaymentReceived && Boolean(paymentVerificationThreadId),
    queryFn: async () => {
      const res = await api.get(`/messaging/threads/${paymentVerificationThreadId}/messages`);
      return Array.isArray(res.data) ? res.data : [];
    },
  });

  const investorPaymentReceipts = useMemo(() => {
    const seen = new Set<string>();
    return (paymentThreadMessages as any[])
      .filter(
        (message: any) =>
          message?.kind === 'ATTACHMENT' &&
          message?.senderUser?.role === 'INVESTOR' &&
          typeof message?.attachment?.documentId === 'string' &&
          message.attachment.documentId.trim().length > 0,
      )
      .map((message: any) => ({
        documentId: String(message.attachment.documentId),
        fileName: String(message.attachment.fileName || 'Receipt'),
        createdAt: String(message.createdAt || ''),
      }))
      .filter((receipt: { documentId: string }) => {
        if (seen.has(receipt.documentId)) {
          return false;
        }
        seen.add(receipt.documentId);
        return true;
      })
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [paymentThreadMessages]);

  const downloadReceiptMutation = useMutation({
    mutationFn: async (documentId: string) => {
      const response = await api.get(`/documents/${documentId}/download-url`);
      return response.data?.url as string;
    },
    onSuccess: (url) => {
      if (!url) {
        toast.error('Download link was not returned.');
        return;
      }
      window.open(url, '_blank', 'noopener,noreferrer');
    },
    onError: (error: any) => {
      const message = error?.response?.data?.message || 'Unable to open receipt.';
      toast.error(Array.isArray(message) ? message.join(', ') : message);
    },
  });

  const markPaymentReceivedMutation = useMutation({
    mutationFn: async () => {
      if (!id) throw new Error('Investor id is missing');
      const res = await api.post(`/investors/${id}/payment/confirm`);
      return res.data;
    },
    onSuccess: () => {
      toast.success('Payment verified. Investor moved to KYC Pending.');
      queryClient.invalidateQueries({ queryKey: ['investor', id] });
      queryClient.invalidateQueries({ queryKey: ['investors'] });
    },
    onError: (error: any) => {
      const message = error?.response?.data?.message || error?.message || 'Failed to update payment status.';
      toast.error(Array.isArray(message) ? message.join(', ') : message);
    },
  });

  const approveKycMutation = useMutation({
    mutationFn: async () => {
      if (!id) throw new Error('Investor id is missing');
      const res = await api.post(`/investors/${id}/kyc/approve`);
      return res.data;
    },
    onSuccess: () => {
      setIsDdApprovalDialogOpen(false);
      toast.success('KYC Approved. Subscription documents can now be issued.');
      queryClient.invalidateQueries({ queryKey: ['investor', id] });
      queryClient.invalidateQueries({ queryKey: ['investors'] });
    },
    onError: (error: any) => {
      const message = error?.response?.data?.message || error?.message || 'Failed to approve KYC.';
      toast.error(Array.isArray(message) ? message.join(', ') : message);
    },
  });

  const uploadDdReportMutation = useMutation({
    mutationFn: async (file: File) => {
      if (!id) throw new Error('Investor id is missing');
      const formData = new FormData();
      formData.append('file', file);
      const res = await api.post(`/investors/${id}/kyc/upload-dd-report`, formData, {
        headers: { 'Content-Type': 'multipart/form-data' },
      });
      return res.data;
    },
    onSuccess: (result) => {
      queryClient.setQueryData(['investor', id], (current: any) => {
        if (!current) return current;

        const nextMetadata = {
          ...((current.metadata as Record<string, unknown>) || {}),
          ...(((result?.investor as any)?.metadata as Record<string, unknown>) || {}),
        };
        const nextDocuments = Array.isArray(current.documents)
          ? current.documents.some((doc: any) => doc?.id === result?.document?.id)
            ? current.documents
            : [...current.documents, result?.document].filter(Boolean)
          : result?.document
            ? [result.document]
            : current.documents;

        return {
          ...current,
          metadata: nextMetadata,
          documents: nextDocuments,
        };
      });
      toast.success('Due Diligence report uploaded successfully.');
      queryClient.invalidateQueries({ queryKey: ['investor', id] });
      queryClient.invalidateQueries({ queryKey: ['investors'] });
    },
    onError: (error: any) => {
      const message = error?.response?.data?.message || error?.message || 'Failed to upload report.';
      toast.error(Array.isArray(message) ? message.join(', ') : message);
    },
  });



  const approveKycSolicitorMutation = useMutation({
    mutationFn: async () => {
      if (!id) throw new Error('Investor id is missing');
      const res = await api.post(`/investors/${id}/kyc/approve-solicitor`);
      return res.data;
    },
    onSuccess: () => {
      toast.success('Solicitor approval recorded.');
      queryClient.invalidateQueries({ queryKey: ['investor', id] });
    },
    onError: (error: any) => {
      const message = error?.response?.data?.message || error?.message || 'Failed to record solicitor approval.';
      toast.error(Array.isArray(message) ? message.join(', ') : message);
    },
  });


  const confirmSubscriptionMutation = useMutation({
    mutationFn: async () => {
      if (!id) throw new Error('Investor id is missing');
      const res = await api.post(`/investors/${id}/subscription/confirm`);
      return res.data;
    },
    onSuccess: () => {
      toast.success('Subscription confirmed. Investor moved to Funds Confirmation.');
      setIsSubscriptionConfirmationOpen(false);
      queryClient.invalidateQueries({ queryKey: ['investor', id] });
      queryClient.invalidateQueries({ queryKey: ['investors'] });
    },
    onError: (error: any) => {
      const message = error?.response?.data?.message || error?.message || 'Failed to confirm subscription.';
      toast.error(Array.isArray(message) ? message.join(', ') : message);
    },
  });
  
  const rejectSubscriptionMutation = useMutation({
    mutationFn: async (remarks: string) => {
      if (!id) throw new Error('Investor id is missing');
      const res = await api.post(`/investors/${id}/subscription/reject`, { remarks });
      return res.data;
    },
    onSuccess: () => {
      toast.success('Resignature requested. Investor status reverted.');
      setIsSubscriptionConfirmationOpen(false);
      queryClient.invalidateQueries({ queryKey: ['investor', id] });
      queryClient.invalidateQueries({ queryKey: ['investors'] });
    },
    onError: (error: any) => {
      const message = error?.response?.data?.message || error?.message || 'Failed to reject subscription.';
      toast.error(Array.isArray(message) ? message.join(', ') : message);
    },
  });

  const confirmFundsMutation = useMutation({
    mutationFn: async () => {
      if (!id) throw new Error('Investor id is missing');
      const res = await api.post(`/investors/${id}/funds/confirm`);
      return res.data;
    },
    onSuccess: () => {
      toast.success('Funds confirmed. Investor advanced to Share Issuance.');
      queryClient.invalidateQueries({ queryKey: ['investor', id] });
      queryClient.invalidateQueries({ queryKey: ['investors'] });
    },
    onError: (error: any) => {
      const message = error?.response?.data?.message || error?.message || 'Failed to confirm funds.';
      toast.error(Array.isArray(message) ? message.join(', ') : message);
    },
  });

  const confirmSolicitorFundsReceiptMutation = useMutation({
    mutationFn: async () => {
      if (!id) throw new Error('Investor id is missing');
      const res = await api.post(`/investors/${id}/funds/solicitor-confirm-receipt`);
      return res.data;
    },
    onSuccess: () => {
      toast.success('Funds received by solicitor.');
      queryClient.invalidateQueries({ queryKey: ['investor', id] });
      queryClient.invalidateQueries({ queryKey: ['investors'] });
    },
    onError: (error: any) => {
      const message = error?.response?.data?.message || error?.message || 'Failed to confirm funds receipt.';
      toast.error(Array.isArray(message) ? message.join(', ') : message);
    },
  });

  const transferFundsToAdminMutation = useMutation({
    mutationFn: async () => {
      if (!id) throw new Error('Investor id is missing');
      const res = await api.post(`/investors/${id}/funds/solicitor-transfer-admin`);
      return res.data;
    },
    onSuccess: () => {
      toast.success('Funds transferred to administrator.');
      queryClient.invalidateQueries({ queryKey: ['investor', id] });
      queryClient.invalidateQueries({ queryKey: ['investors'] });
    },
    onError: (error: any) => {
      const message = error?.response?.data?.message || error?.message || 'Failed to transfer funds.';
      toast.error(Array.isArray(message) ? message.join(', ') : message);
    },
  });

  const { mutate: resendEmail, isPending: isResending } = useMutation({
    mutationFn: async () => {
      await api.post(`investors/${id}/resend-invitation`);
    },
    onSuccess: () => {
      toast.success('Invitation email resent successfully');
    },
    onError: () => {
      toast.error('Failed to resend invitation email');
    },
  });

  const remindSignatureMutation = useMutation({
    mutationFn: async () => {
      if (!id) throw new Error('Investor id is missing');
      const res = await api.post(`/investors/${id}/remind-signature`);
      return res.data;
    },
    onSuccess: () => {
      toast.success('Signature reminder email sent to investor.');
    },
    onError: (error: any) => {
      const message = error?.response?.data?.message || error?.message || 'Failed to send reminder.';
      toast.error(Array.isArray(message) ? message.join(', ') : message);
    },
  });

  useEffect(() => {
    if (!socket || !id) return;
    
    const handleStatusChange = (payload: any) => {
      if (payload.investorId === id) {
        queryClient.invalidateQueries({ queryKey: ['investor', id] });
        queryClient.invalidateQueries({ queryKey: ['documents', 'SUBSCRIPTION_DOCUMENTS', id] });
      }
    };

    socket.on('onboarding:status-changed', handleStatusChange);
    return () => {
      socket.off('onboarding:status-changed', handleStatusChange);
    };
  }, [socket, id, queryClient]);

  useEffect(() => {
    const attemptKey = canSendSubscription && id && !latestSubscriptionEnvelope
      ? `${id}:${currentStatus}`
      : null;

    if (!attemptKey) {
      autoIssueAttemptRef.current = null;
      return;
    }

    if (autoIssueAttemptRef.current === attemptKey || issueSubscriptionMutation.isPending) {
      return;
    }

    autoIssueAttemptRef.current = attemptKey;
    issueSubscriptionMutation.mutate();
  }, [
    canSendSubscription,
    currentStatus,
    id,
    issueSubscriptionMutation,
    latestSubscriptionEnvelope,
  ]);

  useEffect(() => {
    const pendingCountersignSync =
      searchParams.get('subscriptionSync') === '1' || hasPendingCountersignSync();
    const shouldAutoSync =
      pendingCountersignSync &&
      Boolean(id) &&
      user?.role === 'ADMIN' &&
      [
        'KYC_APPROVED',
        'SUBSCRIPTION_COMPLETED_AWAITING_CONFIRMATION',
      ].includes(currentStatus);

    if (!shouldAutoSync) {
      autoSyncAfterCountersignRef.current = false;
      pendingCountersignRetryCountRef.current = 0;
      return;
    }

    if (
      autoSyncAfterCountersignRef.current ||
      syncSubscriptionStatusMutation.isPending
    ) {
      return;
    }

    autoSyncAfterCountersignRef.current = true;
    syncSubscriptionStatusMutation.mutate({ silent: true });
  }, [
    currentStatus,
    id,
    searchParams,
    setSearchParams,
    syncSubscriptionStatusMutation,
    user?.role,
  ]);

  useEffect(() => {
    const pendingCountersignSync = hasPendingCountersignSync();
    const shouldRetrySync =
      user?.role === 'ADMIN' &&
      Boolean(id) &&
      pendingCountersignSync &&
      currentStatus === 'SUBSCRIPTION_COMPLETED_AWAITING_CONFIRMATION' &&
      pendingCountersignRetryCountRef.current < 3;

    if (!shouldRetrySync) {
      return;
    }

    const timeout = window.setTimeout(() => {
      if (syncSubscriptionStatusMutation.isPending) return;
      pendingCountersignRetryCountRef.current += 1;
      syncSubscriptionStatusMutation.mutate({ silent: true });
    }, 4000);

    return () => window.clearTimeout(timeout);
  }, [
    currentStatus,
    id,
    syncSubscriptionStatusMutation,
    user?.role,
  ]);

  useEffect(() => {
    if (
      [
        'SUBSCRIPTION_CONFIRMED_BY_SOLICITOR',
        'SOLICITOR_FUNDS_RECEIVED',
        'SOLICITOR_FUNDS_TRANSFERRED',
        'ADMIN_FUNDS_CONFIRMED',
        'COMPLETED',
      ].includes(currentStatus)
    ) {
      clearPendingCountersignSync();
      autoSyncAfterCountersignRef.current = false;
      pendingCountersignRetryCountRef.current = 0;
    }
  }, [currentStatus]);

  useEffect(() => {
    return () => {
      if (shareCertificateFile) {
        URL.revokeObjectURL(URL.createObjectURL(shareCertificateFile));
      }
    };
  }, [shareCertificateFile]);

  const requestFundsTransferMutation = useMutation({
    mutationFn: async () => {
      if (!id) throw new Error('Investor id is missing');
      await api.post(`/investors/${id}/funds/request-transfer`);
    },
    onSuccess: () => {
      toast.success('Funds transfer request sent to investor.');
    },
    onError: (error: any) => {
      const message = error?.response?.data?.message || 'Failed to send request.';
      toast.error(Array.isArray(message) ? message.join(', ') : message);
    },
  });

  const selectedFilesTotalSize = useMemo(
    () => selectedFiles.reduce((acc, file) => acc + file.size, 0),
    [selectedFiles],
  );

  const onSelectFiles = (incoming: FileList | null) => {
    if (!incoming) return;
    const files = Array.from(incoming);
    const invalid = files.filter((file) => {
      const lower = file.name.toLowerCase();
      return file.type !== 'application/pdf' && !lower.endsWith('.pdf');
    });

    if (invalid.length > 0) {
      toast.error(`Only PDF files are allowed. Invalid: ${invalid[0].name}`);
      return;
    }

    setSelectedFiles(files);
  };

  const openFileDialog = () => {
    fileInputRef.current?.click();
  };

  const openPaymentApprovalDialog = () => {
    if (markPaymentReceivedMutation.isPending) return;
    setIsPaymentConfirmDialogOpen(true);
  };

  const confirmPaymentApproval = () => {
    if (markPaymentReceivedMutation.isPending) return;
    markPaymentReceivedMutation.mutate();
    setIsPaymentConfirmDialogOpen(false);
  };



  return (
    <div className="w-full space-y-8 animate-in fade-in duration-500">
      <Link
        to="/app/investors"
        className="flex items-center gap-2 text-xs font-bold text-text-secondary hover:text-text-primary transition-colors"
      >
        <ArrowLeft size={12} />
        Back to Investors
      </Link>

      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-6 border-b border-border">
        <div className="flex items-center gap-6">
          {investor?.avatarUrl ? (
            <img
              src={investor.avatarUrl}
              alt={investor?.fullName || 'Investor'}
              className="h-20 w-20 rounded-2xl object-cover border border-border"
            />
          ) : (
            <div className="h-20 w-20 rounded-2xl bg-surface-muted flex items-center justify-center text-text-secondary text-3xl font-bold border border-border">
              {(investor?.fullName || 'I')[0]}
            </div>
          )}
          <div>
            <div className="flex items-center gap-3 mb-1">
              <h1 className="text-3xl font-bold tracking-tight text-text-primary">
                {isLoading ? 'Loading investor...' : investor?.fullName}
              </h1>
              <StatusPill status={currentStatus} labelOverride={statusPillLabelOverride} />
            </div>
            <p className="text-sm font-medium text-text-secondary">
              Investor ID: {id?.split('-')[0] || 'N/A'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {user?.role === 'SOLICITOR' && canMarkPaymentReceived && (
            <Button
              variant="primary"
              onClick={openPaymentApprovalDialog}
              disabled={markPaymentReceivedMutation.isPending}
              className="shadow-sm ring-1 ring-primary/25"
            >
              <CheckCircle2 size={14} className="mr-2" />
              {markPaymentReceivedMutation.isPending ? 'Updating...' : 'Confirm solicitor fee payment'}
            </Button>
          )}

          <Button
            variant="outline"
            onClick={() => openPocketChat(id)}
            className="shadow-sm border-border hover:border-primary/30 transition-all font-bold"
          >
            <MessageSquare size={14} className="mr-2" />
            Message Investor
          </Button>

          {user?.role === 'ADMIN' && (
            <>
              {canMarkPaymentReceived && (
                <Button
                  variant="primary"
                  onClick={openPaymentApprovalDialog}
                  disabled={markPaymentReceivedMutation.isPending}
                  className="shadow-sm ring-1 ring-primary/25"
                >
                  <CheckCircle2 size={14} className="mr-2" />
                  {markPaymentReceivedMutation.isPending ? 'Updating...' : 'Confirm solicitor fee payment'}
                </Button>
              )}

              {currentStatus === 'SUBSCRIPTION_COMPLETED_AWAITING_CONFIRMATION' &&
                !isCountersignReturnSyncing && (
                <Button
                  variant="primary"
                  onClick={() => countersignSubscriptionMutation.mutate()}
                  disabled={
                    countersignSubscriptionMutation.isPending ||
                    isOpeningSignature
                  }
                  className="shadow-md bg-primary hover:bg-primary-hover font-bold"
                >
                  <Files size={16} className="mr-2" />
                  {countersignSubscriptionMutation.isPending || isOpeningSignature
                    ? 'Opening Zoho Sign...'
                    : 'Countersign Subscription'}
                </Button>
              )}
            </>
          )}
        </div>
      </div>

      {canMarkPaymentReceived && (
        <Card className="border-warning/40 bg-gradient-to-r from-warning/15 via-warning/10 to-surface p-5">
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
            <div className="flex items-start gap-3">
              <div className="h-10 w-10 shrink-0 rounded-lg bg-warning/20 text-warning flex items-center justify-center border border-warning/30">
                <AlertTriangle size={18} />
              </div>
              <div className="space-y-1.5 flex  flex-col">
                <p className="text-xs font-semibold uppercase tracking-wider text-warning">Action Required</p>
                <h3 className="text-base font-bold text-text-primary">Solicitor fee verification pending</h3>
                <p className="text-sm text-text-secondary leading-relaxed">
                  The solicitor fee is {solicitorFeeLabel}. Confirm receipt only when the payment has cleared.
                </p>

  <p className="text-xs font-semibold uppercase tracking-wider text-text-secondary">
                      Investor Receipt
                    </p>
               
                <div className='flex  items-center gap-2'>
                {investorPaymentReceipts.length > 0 && (
                  <div className="mt-3 space-y-2">
                  
                    <div className="flex flex-wrap items-center gap-2">
                      {investorPaymentReceipts.map((receipt: any, index: number) => (
                        <Button
                          key={receipt.documentId}
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => downloadReceiptMutation.mutate(receipt.documentId)}
                          disabled={downloadReceiptMutation.isPending}
                        >
                          <ExternalLink size={12} className="mr-1" />
                          {index === 0 ? 'View Latest Receipt' : 'View Receipt'}
                        </Button>
                      ))}
                    </div>
                  </div>
                )}
                <div className="mt-3">
                  <Button asChild type="button" variant="outline" size="sm">
                    <Link
                      to={
                        paymentVerificationThreadId
                          ? `/app/messages?threadId=${encodeURIComponent(paymentVerificationThreadId)}`
                          : '/app/messages'
                      }
                    >
                      <MessageSquare size={12} className="mr-1" />
                      Message Investor
                    </Link>
                  </Button>
                </div>
                 </div>
              </div>
            </div>
            <Button
              variant="primary"
              onClick={openPaymentApprovalDialog}
              disabled={markPaymentReceivedMutation.isPending}
              className="shadow-sm ring-1 ring-primary/25"
            >
              <CheckCircle2 size={16} className="mr-2" />
              {markPaymentReceivedMutation.isPending ? 'Updating...' : 'Confirm solicitor fee payment'}
            </Button>
          </div>
        </Card>
      )}

      {user?.role === 'SOLICITOR' && solicitorFeePaid && (
        <Card className="border-success/30 bg-success/10 p-5">
          <div className="flex items-start gap-3">
            <div className="h-10 w-10 shrink-0 rounded-lg bg-success/15 text-success flex items-center justify-center border border-success/25">
              <CheckCircle2 size={18} />
            </div>
            <div>
              <h3 className="text-base font-bold text-text-primary">Solicitor fee paid</h3>
              <p className="text-sm text-text-secondary mt-1">
                {solicitorFeeLabel} was confirmed by {latestSolicitorFeePayment?.provider === 'STRIPE' ? 'Stripe' : 'manual review'}.
              </p>
            </div>
          </div>
        </Card>
      )}

      {currentStatus === 'KYC_PENDING' && (() => {
        const kycMeta = (investor?.metadata ?? {}) as Record<string, any>;
        const step1Done = hasDdReport;
        const step2Done = !!kycMeta.kycSolicitorApprovedAt;
        const isSolicitor = user?.role === 'SOLICITOR' && isAssignedSolicitor;
        const isAdmin = ['ADMIN', 'SUPER_ADMIN'].includes(user?.role || '');

        const completedCount = [step1Done, step2Done].filter(Boolean).length;
        const progressPct = Math.round((completedCount / 3) * 100);

        type StepState = 'done' | 'active' | 'pending';
        const stepState = (done: boolean, prevDone?: boolean): StepState => {
          if (done) return 'done';
          if (prevDone === undefined || prevDone) return 'active';
          return 'pending';
        };
        const s1State = stepState(step1Done);
        const s2State = stepState(step2Done, step1Done);
        const s3State = stepState(false, step2Done);

        const stepDot = (state: StepState, num: number) => {
          if (state === 'done') return (
            <div className="h-9 w-9 shrink-0 rounded-full bg-success flex items-center justify-center shadow-[0_0_15px_rgba(var(--success),0.3)] ring-4 ring-success/20 transition-all duration-500">
              <CheckCircle2 size={18} className="text-white" strokeWidth={3} />
            </div>
          );
          if (state === 'active') return (
            <div className="h-9 w-9 shrink-0 rounded-full bg-info flex items-center justify-center shadow-[0_0_15px_rgba(var(--info),0.3)] ring-4 ring-info/10 animate-in zoom-in duration-300">
              <span className="text-info text-sm font-black tracking-tighter">{num}</span>
            </div>
          );
          return (
            <div className="h-9 w-9 shrink-0 rounded-full bg-surface-muted border-2 border-border/40 flex items-center justify-center opacity-60">
              <span className="text-text-secondary text-sm font-black">{num}</span>
            </div>
          );
        };

        const formatTs = (ts: string) => {
          try { return new Date(ts).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }); }
          catch { return ts; }
        };

        return (
          <Card className="border-border/40 bg-surface/50 backdrop-blur-md overflow-hidden rounded-2xl shadow-xl shadow-surface-muted/5">
            <div className="flex flex-col">
              {/* Header */}
              <div className="flex items-center gap-4 px-6 pt-6 pb-5 border-b border-border/40 bg-surface-muted/10">
                <div className="h-11 w-11 shrink-0 rounded-xl bg-info/20 text-info flex items-center justify-center border border-info/30 shadow-sm">
                  <ShieldCheck size={22} strokeWidth={2.5} />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-[10px] font-black uppercase tracking-[0.2em] text-info mb-0.5 opacity-80">Compliance Protocol</p>
                  <h3 className="text-base font-black text-text-primary leading-tight tracking-tight">Due Diligence Tracking</h3>
                </div>
                {/* Pill progress */}
                <div className="flex items-center gap-2 bg-surface/80 px-3 py-1.5 rounded-full border border-border/60 shadow-inner">
                  <span className="text-xs font-black text-text-primary tracking-tighter">{completedCount}/3</span>
                  <div className="w-16 h-1.5 rounded-full bg-border/40 overflow-hidden">
                    <div
                      className="h-full rounded-full bg-info transition-all duration-700 ease-out shadow-[0_0_8px_rgba(var(--info),0.4)]"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                  <span className="text-[10px] text-text-secondary font-bold tabular-nums">{progressPct}%</span>
                </div>
              </div>

              {/* Stepper body */}
              <div className="px-6 py-5 space-y-0">

                {/* Step 1: Due Diligence Report */}
                <div className="flex gap-4">
                  <div className="flex flex-col items-center">
                    {stepDot(s1State, 1)}
                    <div className={`w-1 flex-1 mt-1.5 mb-1.5 rounded-full transition-all duration-700 ${hasDdReport ? 'bg-success shadow-[0_0_8px_rgba(var(--success),0.2)]' : 'bg-border/30'}`} style={{minHeight: '2.5rem'}} />
                  </div>
                  <div className={`flex-1 pb-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${s1State === 'pending' ? 'opacity-50' : ''}`}>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className={`text-sm font-bold leading-snug ${hasDdReport ? 'text-success' : s1State === 'active' ? 'text-text-primary' : 'text-text-secondary'}`}>
                          Client Due Diligence Report
                        </p>
                        {hasDdReport && <span className="text-[10px] font-bold uppercase tracking-wider text-success bg-success/10 px-2 py-0.5 rounded-full border border-success/30">Uploaded</span>}
                        {s1State === 'active' && !hasDdReport && <span className="text-[10px] font-bold uppercase tracking-wider text-info bg-info/10 px-2 py-0.5 rounded-full border border-info/30 animate-pulse">Upload Required</span>}
                      </div>
                      <p className="text-xs text-text-secondary mt-0.5">Solicitor verifies and uploads comprehensive DD background check</p>
                      {hasDdReport && (
                        <div className="mt-2 flex items-center gap-3">
                           <p className="text-[11px] text-text-secondary/70 flex items-center gap-1">
                            <Clock size={11} /> {formatTs(ddReportUploadedAt)}
                          </p>
                          {ddReportDocument?.id && (
                            <Button 
                              variant="ghost" 
                              size="sm" 
                              className="h-6 text-[10px] text-primary hover:text-primary/80 p-0 flex items-center gap-1"
                              onClick={() => downloadMutation.mutate(ddReportDocument.id)}
                            >
                              <ExternalLink size={10} /> View Report
                            </Button>
                          )}
                        </div>
                      )}
                    </div>
                    {!hasDdReport && isSolicitor ? (
                      <div className="flex items-center gap-2 shrink-0 flex-wrap">
                        <input
                          ref={ddReportInputRef}
                          type="file"
                          accept=".pdf,application/pdf"
                          className="hidden"
                          onChange={(e) => {
                            const file = e.target.files?.[0];
                            if (file) {
                              setPendingDdReportFile(file);
                              setIsDdReportConfirmOpen(true);
                            }
                          }}
                        />
                        <Button
                          variant="outline"
                          className="shrink-0 h-8 text-xs px-3"
                          onClick={() => ddReportInputRef.current?.click()}
                          disabled={uploadDdReportMutation.isPending}
                        >
                          {uploadDdReportMutation.isPending ? 'Uploading...' : 'Upload DD Report'}
                        </Button>
                      </div>
                    ) : !hasDdReport && (
                      <span className="text-xs text-text-secondary/60 italic shrink-0">Awaiting solicitor</span>
                    )}
                  </div>
                </div>

                {/* Step 2 */}
                <div className="flex gap-4">
                  <div className="flex flex-col items-center">
                    {stepDot(s2State, 2)}
                    <div className={`w-1 flex-1 mt-1.5 mb-1.5 rounded-full transition-all duration-700 ${step2Done ? 'bg-success shadow-[0_0_8px_rgba(var(--success),0.2)]' : 'bg-border/30'}`} style={{minHeight: '2.5rem'}} />
                  </div>
                  <div className={`flex-1 pb-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${s2State === 'pending' ? 'opacity-50' : ''}`}>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className={`text-sm font-bold leading-snug ${s2State === 'done' ? 'text-success' : s2State === 'active' ? 'text-text-primary' : 'text-text-secondary'}`}>
                          Approved by Solicitor
                        </p>
                        {s2State === 'done' && <span className="text-[10px] font-bold uppercase tracking-wider text-success bg-success/10 px-2 py-0.5 rounded-full border border-success/30">Complete</span>}
                        {s2State === 'active' && <span className="text-[10px] font-bold uppercase tracking-wider text-info bg-info/10 px-2 py-0.5 rounded-full border border-info/30 animate-pulse">Action Required</span>}
                      </div>
                      <p className="text-xs text-text-secondary mt-0.5">Deep compliance check against AML directives</p>
                      {step2Done && kycMeta.kycSolicitorApprovedAt && (
                        <p className="text-[11px] text-text-secondary/70 mt-1 flex items-center gap-1">
                          <Clock size={11} /> {formatTs(kycMeta.kycSolicitorApprovedAt)}
                        </p>
                      )}
                    </div>
                    {step2Done ? null : !step1Done ? (
                      <span className="text-xs text-text-secondary/60 italic shrink-0">Awaiting Step 1</span>
                    ) : isSolicitor ? (
                      <Button
                        variant="outline"
                        className="shrink-0 h-8 text-xs px-3"
                        onClick={() => approveKycSolicitorMutation.mutate()}
                        disabled={approveKycSolicitorMutation.isPending}
                      >
                        {approveKycSolicitorMutation.isPending ? 'Saving...' : 'Approve'}
                      </Button>
                    ) : (
                      <span className="text-xs text-text-secondary/60 italic shrink-0">Awaiting solicitor</span>
                    )}
                  </div>
                </div>

                {/* Step 3 */}
                <div className="flex gap-4">
                  <div className="flex flex-col items-center">
                    {stepDot(s3State, 3)}
                  </div>
                  <div className={`flex-1 flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${s3State === 'pending' ? 'opacity-50' : ''}`}>
                    <div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className={`text-sm font-bold leading-snug ${s3State === 'active' ? 'text-text-primary' : 'text-text-secondary'}`}>
                          Final Approval
                        </p>
                        {s3State === 'active' && <span className="text-[10px] font-bold uppercase tracking-wider text-info bg-info/10 px-2 py-0.5 rounded-full border border-info/30 animate-pulse">Action Required</span>}
                      </div>
                      <p className="text-xs text-text-secondary mt-0.5">Advances investor to subscription phase</p>
                    </div>
                    {!step1Done || !step2Done ? (
                      <span className="text-xs text-text-secondary/60 italic shrink-0">Awaiting Steps 1 &amp; 2</span>
                    ) : isAdmin ? (
                      <div className="flex flex-col items-end gap-1 shrink-0">
                        <Button
                          variant="primary"
                          className="shrink-0 h-8 text-xs px-4"
                          onClick={() => setIsDdApprovalDialogOpen(true)}
                          disabled={approveKycMutation.isPending || !ddReportDocument}
                        >
                          {approveKycMutation.isPending ? 'Processing...' : 'Review & Approve'}
                        </Button>
                        {!ddReportDocument && (
                          <span className="text-[11px] text-text-secondary/70 italic">
                            DD report required before final approval
                          </span>
                        )}
                      </div>
                    ) : (
                      <span className="text-xs text-text-secondary/60 italic shrink-0">Awaiting administrator</span>
                    )}
                  </div>
                </div>

              </div>
            </div>
          </Card>
        );
      })()}

      {currentStatus === 'KYC_APPROVED' && user?.role === 'ADMIN' && !latestSubscriptionEnvelope && (
        <Card className="border-warning/30 bg-gradient-to-br from-warning/15 via-surface-muted/20 to-surface p-6 mb-8 rounded-2xl relative overflow-hidden shadow-xl shadow-warning/5 backdrop-blur-md">
          <div className="absolute top-0 right-0 w-48 h-48 bg-warning/10 rounded-full -mr-16 -mt-16 blur-3xl opacity-50" />
          <div className="relative z-10 flex flex-col md:flex-row items-center justify-between gap-6">
            <div className="flex items-start gap-5">
              <div className="h-14 w-14 shrink-0 rounded-2xl bg-warning/20 text-warning flex items-center justify-center border border-warning/30 shadow-inner">
                {issueSubscriptionMutation.isError ? (
                  <AlertCircle size={28} />
                ) : (
                  <Loader2 size={28} className="animate-spin" />
                )}
              </div>
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                   <p className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-warning">
                     {issueSubscriptionMutation.isError ? 'Automatic Issuance Blocked' : 'Background Task Active'}
                   </p>
                   <span className="h-1 w-1 rounded-full bg-warning/40" />
                   <p className="text-[10px] font-bold text-text-secondary opacity-60 uppercase tracking-widest">Phase 3</p>
                </div>
                <h3 className="text-lg font-black text-text-primary tracking-tight">
                  {issueSubscriptionMutation.isError ? 'Subscription Pack Still Pending' : 'Preparing signature subscription pack'}
                </h3>
                <p className="text-sm text-text-secondary/80 leading-relaxed max-w-xl font-medium">
                  {issueSubscriptionMutation.isError
                    ? 'Automatic issuance did not complete. Use the retry action to issue the Zoho Sign subscription pack directly for this investor.'
                    : 'KYC has been approved. The system is automatically generating the subscription package for this investor. This usually takes around 30-60 seconds.'}
                </p>
                {issueSubscriptionErrorMessage && (
                  <p className="text-xs font-medium text-danger">
                    {issueSubscriptionErrorMessage}
                  </p>
                )}
              </div>
            </div>
            <div className="flex shrink-0 flex-col gap-2">
              <Button
                variant="outline"
                onClick={() => issueSubscriptionMutation.mutate()}
                disabled={issueSubscriptionMutation.isPending}
                className="h-10 border-warning/50 text-warning hover:bg-warning/10"
              >
                {issueSubscriptionMutation.isPending ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <Send className="mr-2 h-4 w-4" />
                )}
                {issueSubscriptionMutation.isError ? 'Retry Issuance' : 'Issue Now'}
              </Button>
              <p className="text-[10px] text-text-secondary/60 text-center italic">
                Issues the subscription pack directly if the background job is delayed
              </p>
            </div>
          </div>
        </Card>
      )}

      {currentStatus === 'KYC_APPROVED' && user?.role === 'ADMIN' && latestSubscriptionEnvelope && (
        <Card className="border-warning/30 bg-gradient-to-br from-warning/15 via-surface-muted/20 to-surface p-6 mb-8 rounded-2xl relative overflow-hidden shadow-xl shadow-warning/5 backdrop-blur-md">
          <div className="absolute top-0 right-0 w-48 h-48 bg-warning/10 rounded-full -mr-16 -mt-16 blur-3xl opacity-50" />
          <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="flex items-start gap-5">
              <div className="p-4 bg-warning text-white rounded-2xl shadow-2xl shadow-warning/30 mt-1 flex-shrink-0">
                <Clock size={28} strokeWidth={2.5} />
              </div>
              <div className="space-y-1.5 flex flex-col">
                <div className="flex items-center gap-2">
                   <p className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-warning">Awaiting Investor Signature</p>
                   <span className="h-1 w-1 rounded-full bg-warning/40" />
                   <p className="text-[10px] font-bold text-text-secondary opacity-60 uppercase tracking-widest">Step 4 of 5</p>
                </div>
                <h3 className="text-lg font-black text-text-primary tracking-tight">Subscription Pack Sent</h3>
                <p className="text-sm text-text-secondary/80 leading-relaxed max-w-xl font-medium">
                  The subscription documents have been electronically sent to the investor. 
                  We are now awaiting their digital signature via Zoho Sign to proceed to the funding stage.
                </p>
              </div>
            </div>
            {user?.role === 'ADMIN' && (
              <div className="flex flex-col gap-2 shrink-0">
                <Button
                  variant="outline"
                  onClick={() => syncSubscriptionStatusMutation.mutate({ silent: false })}
                  disabled={syncSubscriptionStatusMutation.isPending}
                  className="h-10 border-primary/40 text-primary hover:bg-primary/10"
                >
                  {syncSubscriptionStatusMutation.isPending ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  ) : (
                    <RotateCw className="mr-2 h-4 w-4" />
                  )}
                  Refresh Zoho Sign Status
                </Button>
                <Button
                  variant="outline"
                  onClick={() => remindSignatureMutation.mutate()}
                  disabled={remindSignatureMutation.isPending}
                  className="h-10 border-warning/50 text-warning hover:bg-warning/10"
                >
                  {remindSignatureMutation.isPending ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  ) : (
                    <Mail className="mr-2 h-4 w-4" />
                  )}
                  Send Signature Reminder
                </Button>
                <p className="text-[10px] text-text-secondary/60 text-center italic">Force-sync Zoho Sign or send a follow-up email</p>
              </div>
            )}
          </div>
        </Card>
      )}

      {isCountersignReturnSyncing && (user?.role === 'ADMIN' || (user?.role === 'SOLICITOR' && investor?.assignedSolicitorId === user?.id)) && (
        <Card className="border-warning/30 bg-gradient-to-br from-warning/15 via-surface-muted/20 to-surface p-6 mb-8 rounded-2xl relative overflow-hidden shadow-xl shadow-warning/5 backdrop-blur-md">
          <div className="absolute top-0 right-0 w-48 h-48 bg-warning/10 rounded-full -mr-16 -mt-16 blur-3xl opacity-50" />
          <div className="relative z-10 flex flex-col xl:flex-row xl:items-center xl:justify-between gap-6">
            <div className="flex items-start gap-5">
              <div className="p-4 bg-warning text-white rounded-2xl shadow-2xl shadow-warning/30 mt-1 flex-shrink-0">
                <Loader2 size={28} strokeWidth={2.5} className="animate-spin" />
              </div>
              <div className="space-y-1.5 flex flex-col">
                <div className="flex items-center gap-2">
                  <p className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-warning">Sync In Progress</p>
                  <span className="h-1 w-1 rounded-full bg-warning/40" />
                  <p className="text-[10px] font-bold text-text-secondary opacity-60 uppercase tracking-widest">Signature Return</p>
                </div>
                <h3 className="text-lg font-black text-text-primary tracking-tight">Verifying Countersignature</h3>
                <p className="text-sm text-text-secondary/80 leading-relaxed max-w-xl font-medium">
                  Your Zoho Sign countersignature was completed and the investor profile is being synchronized now. We are verifying the latest envelope state before moving this investor to the funding step.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <Button
                variant="outline"
                className="min-w-[18rem] h-11 border-warning/40 text-warning hover:bg-warning/10"
                onClick={() => syncSubscriptionStatusMutation.mutate({ silent: false })}
                disabled={syncSubscriptionStatusMutation.isPending}
              >
                {syncSubscriptionStatusMutation.isPending ? (
                  <Loader2 size={16} className="mr-2 animate-spin" />
                ) : (
                  <RotateCw size={16} className="mr-2" />
                )}
                {syncSubscriptionStatusMutation.isPending
                  ? 'Checking Zoho Sign...'
                  : 'Refresh Zoho Sign Status'}
              </Button>
            </div>
          </div>
        </Card>
      )}

      {currentStatus === 'SUBSCRIPTION_COMPLETED_AWAITING_CONFIRMATION' && !isCountersignReturnSyncing && (user?.role === 'ADMIN' || (user?.role === 'SOLICITOR' && investor?.assignedSolicitorId === user?.id)) && (
        <Card className="border-primary/30 bg-gradient-to-br from-primary/15 via-surface-muted/20 to-surface p-6 mb-8 rounded-2xl relative overflow-hidden shadow-xl shadow-primary/5 backdrop-blur-md">
          <div className="absolute top-0 right-0 w-48 h-48 bg-primary/10 rounded-full -mr-16 -mt-16 blur-3xl opacity-50" />
          <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-6 relative z-10">
            <div className="flex items-start gap-5">
              <div className="p-4 bg-primary text-white rounded-2xl shadow-2xl shadow-primary/30 mt-1 flex-shrink-0">
                <ShieldCheck size={28} strokeWidth={2.5} />
              </div>
              <div className="space-y-1.5 flex flex-col">
                <div className="flex items-center gap-2">
                   <p className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-primary">Signature Received</p>
                   <span className="h-1 w-1 rounded-full bg-primary/40" />
                   <p className="text-[10px] font-bold text-text-secondary opacity-60 uppercase tracking-widest">Step 5 of 5</p>
                </div>
                <h3 className="text-lg font-black text-text-primary tracking-tight">Admin Countersignature Required</h3>
                <p className="text-sm text-text-secondary/80 leading-relaxed max-w-xl font-medium">
                  The investor has signed the subscription agreement. As the Administrator, you are now required to countersign the document inside Zoho Sign. Actioning this will clear the investor for funding.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3">
              <Button
                variant="primary"
                className="min-w-[18rem] h-11"
                onClick={() => countersignSubscriptionMutation.mutate()}
                disabled={
                  countersignSubscriptionMutation.isPending ||
                  isOpeningSignature
                }
              >
                <Files size={16} className="mr-2" />
                {countersignSubscriptionMutation.isPending || isOpeningSignature
                  ? 'Opening Zoho Sign...'
                  : 'Sign inside Zoho Sign'}
              </Button>
            </div>
          </div>
        </Card>
      )}

      {currentStatus === 'SUBSCRIPTION_CONFIRMED_BY_SOLICITOR' && isAssignedSolicitor && (
        <Card className="border-primary/30 bg-gradient-to-br from-primary/15 via-surface-muted/20 to-surface p-6 mb-8 rounded-2xl relative overflow-hidden shadow-xl shadow-primary/5 backdrop-blur-md">
          <div className="absolute top-0 right-0 w-48 h-48 bg-primary/10 rounded-full -mr-16 -mt-16 blur-3xl opacity-50" />
          <div className="relative z-10 flex flex-col md:flex-row items-center justify-between gap-6">
            <div className="flex items-start gap-5">
              <div className="p-4 bg-primary text-white rounded-2xl shadow-2xl shadow-primary/30 mt-1 flex-shrink-0">
                <HardDrive size={28} strokeWidth={2.5} />
              </div>
              <div className="space-y-1.5 flex flex-col">
                <div className="flex items-center gap-2">
                   <p className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-primary">Funds Verification</p>
                   <span className="h-1 w-1 rounded-full bg-primary/40" />
                   <p className="text-[10px] font-bold text-text-secondary opacity-60 uppercase tracking-widest">Awaiting Transfer</p>
                </div>
                {investor?.metadata?.paymentNotification && (
                  <div className="flex items-start gap-2 mb-1 p-2 rounded-lg bg-primary/10 border border-primary/20">
                    <AlertCircle size={14} className="text-primary mt-0.5 shrink-0" />
                    <p className="text-[10px] font-bold text-primary uppercase tracking-wider leading-normal">
                      Payment Alert: {investor.metadata.paymentNotification.note || 'Investor notified that funds are sent.'}
                    </p>
                  </div>
                )}
                <h3 className="text-lg font-black text-text-primary tracking-tight">Confirm Funds Receipt</h3>
                <p className="text-sm text-text-secondary/80 leading-relaxed max-w-xl font-medium">
                  {investor?.metadata?.paymentNotification
                    ? 'The investor has notified that funds are sent. Please verify receipt in the solicitor client account and confirm to advance the workflow.'
                    : 'The subscription is confirmed. We are now awaiting the solicitor to acknowledge receipt of the funds in the solicitor client account.'}
                </p>
              </div>
            </div>
            <div className="flex flex-col sm:flex-row items-center gap-3 w-full md:w-auto">
              <Button
                variant="outline"
                className="h-12 w-full sm:w-auto bg-surface-muted/30 border-primary/20 hover:bg-primary/10 hover:border-primary/40"
                onClick={() => {
                  if (latestPaymentProof) {
                    setPreviewDocument(latestPaymentProof);
                    setIsPreviewModalOpen(true);
                  } else {
                    setActiveTab('documents');
                    toast.error('No payment proof uploaded yet.');
                  }
                }}
              >
                <Files size={18} className="mr-2" />
                View Proofs
              </Button>
              
              <Button
                 variant="outline"
                 className="h-12 w-full sm:w-auto bg-primary/5 border-primary/20 hover:bg-primary/10 text-primary font-bold"
                 onClick={() => requestFundsTransferMutation.mutate()}
                 disabled={requestFundsTransferMutation.isPending || confirmSolicitorFundsReceiptMutation.isPending}
                 title="Send an email to the investor requesting them to wire funds."
              >
                <Send size={18} className="mr-2" />
                {requestFundsTransferMutation.isPending ? 'Requesting...' : 'Request Funds'}
              </Button>

              {user?.role === 'SOLICITOR' && (
                <Button
                  variant="primary"
                  onClick={() => setIsFundsConfirmationOpen(true)}
                  disabled={confirmSolicitorFundsReceiptMutation.isPending || requestFundsTransferMutation.isPending}
                  className="min-w-[15rem] h-12 w-full sm:w-auto font-bold shadow-lg shadow-primary/20"
                >
                  <CheckCircle2 size={18} className="mr-2" />
                  {confirmSolicitorFundsReceiptMutation.isPending ? 'Confirming...' : 'Confirm Receipt'}
                </Button>
              )}
            </div>
          </div>
        </Card>
      )}

      {currentStatus === 'SOLICITOR_FUNDS_RECEIVED' && (isAssignedSolicitor || user?.role === 'ADMIN') && (
        <Card className="border-warning/30 bg-gradient-to-br from-warning/15 via-surface-muted/20 to-surface p-6 mb-8 rounded-2xl relative overflow-hidden shadow-xl shadow-warning/5 backdrop-blur-md">
          <div className="absolute top-0 right-0 w-48 h-48 bg-warning/10 rounded-full -mr-16 -mt-16 blur-3xl opacity-50" />
          <div className="relative z-10 flex flex-col md:flex-row items-center justify-between gap-6">
            <div className="flex items-start gap-5">
              <div className="p-4 bg-warning text-white rounded-2xl shadow-2xl shadow-warning/30 mt-1 flex-shrink-0">
                <Send size={28} strokeWidth={2.5} />
              </div>
              <div className="space-y-1.5 flex flex-col">
                <div className="flex items-center gap-2">
                   <p className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-warning">Secondary Transfer</p>
                   <span className="h-1 w-1 rounded-full bg-warning/40" />
                   <p className="text-[10px] font-bold text-text-secondary opacity-60 uppercase tracking-widest">Awaiting Solicitor Action</p>
                </div>
                <h3 className="text-lg font-black text-text-primary tracking-tight">Transfer Funds to Administrator</h3>
                <p className="text-sm text-text-secondary/80 leading-relaxed max-w-xl font-medium">
                  {user?.role === 'SOLICITOR'
                    ? 'The investor funds have been received in your account. Please initiate the final wire transfer to the fund administrator account.'
                    : 'The solicitor has received the investment funds and is now in the process of transferring them to the administrator bank account.'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3 w-full md:w-auto">
              {user?.role === 'SOLICITOR' && (
                <Button
                  variant="primary"
                  onClick={() => setIsSolicitorTransferConfirmationOpen(true)}
                  disabled={transferFundsToAdminMutation.isPending}
                  className="min-w-[15rem] h-12 w-full sm:w-auto font-bold shadow-lg shadow-warning/20"
                >
                  <Send size={18} className="mr-2" />
                  {transferFundsToAdminMutation.isPending ? 'Transferring...' : 'Confirm Transferred'}
                </Button>
              )}
            </div>
          </div>
        </Card>
      )}

      {currentStatus === 'SOLICITOR_FUNDS_TRANSFERRED' && (isAssignedSolicitor || user?.role === 'ADMIN') && (
        <Card className="border-primary/30 bg-gradient-to-br from-primary/15 via-surface-muted/20 to-surface p-6 mb-8 rounded-2xl relative overflow-hidden shadow-xl shadow-primary/5 backdrop-blur-md">
           <div className="absolute top-0 right-0 w-48 h-48 bg-primary/10 rounded-full -mr-16 -mt-16 blur-3xl opacity-50" />
           <div className="relative z-10 flex flex-col md:flex-row items-center justify-between gap-6">
             <div className="flex items-start gap-5">
               <div className="p-4 bg-primary text-white rounded-2xl shadow-2xl shadow-primary/30 mt-1 flex-shrink-0">
                 <ShieldCheck size={28} strokeWidth={2.5} />
               </div>
               <div className="space-y-1.5 flex flex-col">
                  <div className="flex items-center gap-2">
                    <p className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-primary">Final Verification</p>
                    <span className="h-1 w-1 rounded-full bg-primary/40" />
                    <p className="text-[10px] font-bold text-text-secondary opacity-60 uppercase tracking-widest">Awaiting Admin Action</p>
                  </div>
                 <h3 className="text-lg font-black text-text-primary tracking-tight">Confirm Funds Receipt (Administrator)</h3>
                 <p className="text-sm text-text-secondary/80 leading-relaxed max-w-xl font-medium">
                   {user?.role === 'ADMIN'
                      ? 'The funds have been transferred by the solicitor. Please verify receipt in the administrator bank account and confirm below to proceed to the final step.'
                      : 'We have received confirmation of the solicitor transfer. Awaiting final administrator verification of funds in the master account.'}
                 </p>
               </div>
             </div>
             <div className="flex items-center gap-3 w-full md:w-auto">
                {user?.role === 'ADMIN' && (
                   <Button
                     variant="primary"
                     onClick={() => setIsFundsConfirmationOpen(true)}
                     disabled={confirmFundsMutation.isPending}
                     className="min-w-[15rem] h-12 w-full sm:w-auto font-bold shadow-lg shadow-primary/20"
                   >
                     <CheckCircle2 size={18} className="mr-2" />
                     {confirmFundsMutation.isPending ? 'Confirming...' : 'Confirm Final Receipt'}
                   </Button>
                )}
             </div>
           </div>
        </Card>
      )}

      <AlertDialog open={isFundsConfirmationOpen} onOpenChange={setIsFundsConfirmationOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {currentStatus === 'SUBSCRIPTION_CONFIRMED_BY_SOLICITOR' 
                ? 'Confirm Solicitor Funds Receipt' 
                : currentStatus === 'SOLICITOR_FUNDS_TRANSFERRED'
                ? 'Confirm Final Funds Receipt (Administrator)'
                : 'Confirm Funds Receipt'}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {currentStatus === 'SUBSCRIPTION_CONFIRMED_BY_SOLICITOR' 
                ? 'Are you sure you want to confirm that funds have been received in the solicitor account? This will prompt you to transfer them to the administrator next.'
                : currentStatus === 'SOLICITOR_FUNDS_TRANSFERRED'
                ? 'Are you sure you want to confirm that final funds have been received in the platform bank account? This will advance the investor to the Share Issuance stage.'
                : 'Are you sure you want to confirm that funds have been received? This will advance the investor to the next stage. This action cannot be undone.'
              }
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction 
              onClick={() => {
                if (currentStatus === 'SUBSCRIPTION_CONFIRMED_BY_SOLICITOR') {
                  confirmSolicitorFundsReceiptMutation.mutate();
                } else {
                  confirmFundsMutation.mutate();
                }
              }}
            >
              Confirm Received
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={isSolicitorTransferConfirmationOpen} onOpenChange={setIsSolicitorTransferConfirmationOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirm Funds Transfer</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to confirm that you have initiated the wire transfer to the platform administrator? This will update the investor's status.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction 
              onClick={() => {
                transferFundsToAdminMutation.mutate();
                setIsSolicitorTransferConfirmationOpen(false);
              }}
            >
              Confirm Transferred
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {currentStatus === 'ADMIN_FUNDS_CONFIRMED' && user?.role === 'ADMIN' && (
        <Card className="border-primary/30 bg-gradient-to-br from-primary/15 via-surface-muted/20 to-surface p-6 mb-8 rounded-2xl relative overflow-hidden shadow-xl shadow-primary/5 backdrop-blur-md">
          <div className="absolute top-0 right-0 w-48 h-48 bg-primary/10 rounded-full -mr-16 -mt-16 blur-3xl opacity-50" />
          <div className="relative z-10 flex flex-col md:flex-row items-center justify-between gap-6">
            <div className="flex items-start gap-5">
              <div className="p-4 bg-primary text-white rounded-2xl shadow-2xl shadow-primary/30 mt-1 flex-shrink-0">
                <ShieldCheck size={28} strokeWidth={2.5} />
              </div>
              <div className="space-y-1.5 flex flex-col">
                <div className="flex items-center gap-2">
                   <p className="text-[10px] font-extrabold uppercase tracking-[0.2em] text-primary">Final Step</p>
                   <span className="h-1 w-1 rounded-full bg-primary/40" />
                   <p className="text-[10px] font-bold text-text-secondary opacity-60 uppercase tracking-widest">Awaiting Share Issuance</p>
                </div>
                <h3 className="text-lg font-black text-text-primary tracking-tight">Issue Share Certificate</h3>
                <p className="text-sm text-text-secondary/80 leading-relaxed max-w-xl font-medium">
                  Investment capital has been fully cleared. Please upload the generated Share Certificate to finalize the investment and complete the onboarding process.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3 w-full md:w-auto">
              <input
                type="file"
                ref={fileInputRef}
                className="hidden"
                accept=".pdf"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) {
                    setShareCertificateFile(file);
                    setIsShareCertificateReviewOpen(true);
                    e.target.value = ''; // Reset input
                  }
                }}
              />
              <Button
                variant="primary"
                onClick={() => fileInputRef.current?.click()}
                className="h-12 flex-1 xl:flex-none xl:min-w-[15rem] font-bold shadow-lg shadow-primary/20 hover:scale-[1.02] active:scale-95 transition-all duration-300"
              >
                <Upload size={18} className="mr-2" />
                Upload & Complete
              </Button>
            </div>
          </div>
        </Card>
      )}

      <Dialog
        open={isShareCertificateReviewOpen}
        onOpenChange={(open) => {
          if (!open) {
            setShareCertificateFile(null);
            setIsShareCertificateReviewOpen(false);
          }
        }}
      >
        <DialogContent 
           className="sm:max-w-3xl h-[80vh] flex flex-col p-0 overflow-hidden" 
           onInteractOutside={(e) => e.preventDefault()}
        >
          <div className="flex-1 flex flex-col min-h-0 bg-surface">
            <DialogHeader className="p-4 border-b border-border shrink-0">
              <DialogTitle>Review Share Certificate</DialogTitle>
              <DialogDescription>
                You are about to issue the share certificate to the investor. This will mark their investment as completed.
              </DialogDescription>
            </DialogHeader>
            
            <div className="flex-1 min-h-0 bg-surface-muted/50 p-4 border-y border-border">
                {shareCertificateFile ? (
                   shareCertificateFile.type.includes('pdf') || shareCertificateFile.name.toLowerCase().endsWith('.pdf') ? (
                       <iframe
                         src={URL.createObjectURL(shareCertificateFile)}
                         className="w-full h-full rounded-lg border border-border shadow-sm bg-white"
                         title="Share Certificate Preview"
                       />
                   ) : (
                       <div className="w-full h-full flex items-center justify-center rounded-lg border border-border shadow-sm bg-white overflow-hidden p-4">
                           <img 
                               src={URL.createObjectURL(shareCertificateFile)} 
                               alt="Share Certificate Preview" 
                               className="max-w-full max-h-full object-contain"
                           />
                       </div>
                   )
                ) : (
                   <div className="h-full w-full flex flex-col items-center justify-center text-text-secondary gap-2">
                       <FileText size={48} className="opacity-20" />
                       <p className="text-sm">No file selected</p>
                   </div>
                )}
            </div>

            <DialogFooter className="p-4 bg-surface shrink-0 flex items-center justify-between">
              <span className="text-sm font-medium text-text-primary px-2 truncate flex-1">
                 File: {shareCertificateFile?.name}
              </span>
              <div className="flex gap-2 shrink-0">
                  <Button 
                    variant="outline" 
                    onClick={() => {
                        setShareCertificateFile(null);
                        setIsShareCertificateReviewOpen(false);
                    }}
                  >
                    Cancel
                  </Button>
                  <Button 
                    onClick={() => {
                      if (shareCertificateFile && id) {
                        const formData = new FormData();
                        formData.append('file', shareCertificateFile);
                        
                        setIsShareCertificateReviewOpen(false); 
                        
                        toast.promise(
                          api.post(`/investors/${id}/share-certificate`, formData),
                          {
                            loading: 'Uploading Share Certificate...',
                            success: () => {
                              queryClient.invalidateQueries({ queryKey: ['investor', id] });
                              setShareCertificateFile(null);
                              return 'Share Certificate issued. Investment completed!';
                            },
                            error: (err) => {
                              return `Failed to upload: ${err.message}`;
                            },
                          }
                        );
                      }
                    }}
                  >
                    Confirm & Issue
                  </Button>
              </div>
            </DialogFooter>
          </div>
        </DialogContent>
      </Dialog>

      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
        <TabsList className="mb-0 justify-start h-auto p-1 bg-surface-muted border border-border">
          {TABS.map((tab) => (
            <TabsTrigger
              key={tab.id}
              value={tab.id}
              className="gap-2 px-4 py-2 data-[state=active]:bg-surface data-[state=active]:text-primary text-text-secondary hover:text-text-primary transition-colors font-semibold"
            >
              <tab.icon size={14} />
              {tab.label}
            </TabsTrigger>
          ))}
        </TabsList>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 mt-8 items-start">
          <div className="lg:col-span-8 sticky top-24 self-start">
            <Card className="p-6 border-border">
              <TabsContent value="overview" className="mt-0 space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="flex items-center gap-4 p-4 rounded-xl border border-border bg-surface-muted/20">
                    <div className="h-10 w-10 flex items-center justify-center bg-primary/10 text-primary rounded-lg shrink-0">
                      <Send size={18} />
                    </div>
                    <div>
                      <p className="text-[10px] font-bold text-text-secondary uppercase tracking-widest mb-0.5">Email Address</p>
                      <p className="text-sm font-bold text-text-primary">{investor?.user?.email || 'N/A'}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-4 p-4 rounded-xl border border-border bg-surface-muted/20">
                    <div className="h-10 w-10 flex items-center justify-center bg-primary/10 text-primary rounded-lg shrink-0">
                      <Activity size={18} />
                    </div>
                    <div>
                      <p className="text-[10px] font-bold text-text-secondary uppercase tracking-widest mb-0.5">Lifecycle Stage</p>
                      <StatusPill status={currentStatus} labelOverride={statusPillLabelOverride} />
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="flex items-center justify-between p-4 rounded-xl border border-border/40 bg-surface shadow-sm">
                    <div className="flex items-center gap-3">
                       <div className="p-2 bg-info/10 text-info rounded-lg">
                          <Files size={16} />
                       </div>
                       <span className="text-[11px] font-bold text-text-secondary uppercase">Vault Documents</span>
                    </div>
                    <span className="text-lg font-black text-text-primary">{investor?.documents?.length ?? 0}</span>
                  </div>
                  <div className="flex items-center justify-between p-4 rounded-xl border border-border/40 bg-surface shadow-sm">
                    <div className="flex items-center gap-3">
                       <div className="p-2 bg-success/10 text-success rounded-lg">
                          <Activity size={16} />
                       </div>
                       <span className="text-[11px] font-bold text-text-secondary uppercase">Historical Events</span>
                    </div>
                    <span className="text-lg font-black text-text-primary">{investor?.onboardingSteps?.length ?? 0}</span>
                  </div>
                </div>

                <div className="p-6 rounded-2xl border border-border bg-surface shadow-sm space-y-6">
                  <div className="flex items-center justify-between border-b border-border pb-4">
                    <div className="flex items-center gap-2">
                       <User size={18} className="text-primary" />
                       <h3 className="text-sm font-bold text-text-primary">Profile & Contact</h3>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-6">
                    <div className="md:col-span-2 space-y-1 p-3 rounded-lg bg-surface-muted/30 border border-border/50">
                      <p className="text-[10px] font-bold text-text-secondary uppercase tracking-widest opacity-60">Designated Solicitor</p>
                      <p className="text-sm font-bold text-text-primary flex items-center gap-3">
                        {(() => {
                          const solicitor = investor?.assignedSolicitor || solicitors[0];
                          if (solicitor?.fullName || solicitor?.email) {
                            return (
                              <>
                                <span className="flex items-center gap-2">
                                  <div className="h-2 w-2 rounded-full bg-success animate-pulse" />
                                  {solicitor.fullName || solicitor.email}
                                </span>
                                {solicitor.fullName && solicitor.email && (
                                  <>
                                    <span className="h-1 w-1 rounded-full bg-border" />
                                    <span className="text-xs text-text-secondary font-medium">
                                      {solicitor.email}
                                    </span>
                                  </>
                                )}
                              </>
                            );
                          }
                          return <span className="text-text-secondary opacity-50">Unassigned</span>;
                        })()}
                      </p>
                    </div>
                    <div className="space-y-1">
                      <p className="text-[10px] font-bold text-text-secondary uppercase tracking-widest opacity-60">Full Name</p>
                      <p className="text-sm font-bold text-text-primary">{profileContact.fullName || 'Not provided'}</p>
                    </div>
                    <div className="space-y-1">
                      <p className="text-[10px] font-bold text-text-secondary uppercase tracking-widest opacity-60">Primary Email</p>
                      <p className="text-sm font-bold text-text-primary truncate">{profileContact.email || 'Not provided'}</p>
                    </div>
                    <div className="space-y-1">
                      <p className="text-[10px] font-bold text-text-secondary uppercase tracking-widest opacity-60">Direct Phone</p>
                      <p className="text-sm font-bold text-text-primary">{profileContact.phone || 'Not provided'}</p>
                    </div>
                    <div className="space-y-1">
                      <p className="text-[10px] font-bold text-text-secondary uppercase tracking-widest opacity-60">Local Timezone</p>
                      <p className="text-sm font-bold text-text-primary">{profileContact.timezone || 'Not provided'}</p>
                    </div>
                    <div className="space-y-1">
                      <p className="text-[10px] font-bold text-text-secondary uppercase tracking-widest opacity-60">Postal Code</p>
                      <p className="text-sm font-bold text-text-primary">{profileContact.postcode || 'Not provided'}</p>
                    </div>
                    <div className="md:col-span-2 space-y-1">
                      <p className="text-[10px] font-bold text-text-secondary uppercase tracking-widest opacity-60">Physical Address</p>
                      <p className="text-sm font-bold text-text-primary leading-relaxed">
                        {[
                          profileContact.addressLine1,
                          profileContact.addressLine2,
                          profileContact.city,
                          profileContact.country,
                        ]
                          .filter(Boolean)
                          .join(', ') || 'Not provided'}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="p-6 rounded-2xl border border-border bg-surface shadow-sm space-y-6">
                  <div className="flex items-center justify-between border-b border-border pb-4">
                    <div className="flex items-center gap-2">
                       <FileText size={18} className="text-primary" />
                       <h3 className="text-sm font-bold text-text-primary">Contractual Lifecycle</h3>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="p-4 rounded-xl border border-border/60 bg-surface-muted/10 space-y-2 group hover:border-primary/30 transition-colors">
                      <div className="flex items-center justify-between">
                        <p className="text-[10px] font-bold text-text-secondary uppercase tracking-widest">Engagement Contract</p>
                        <div className={cn(
                          "px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-tighter",
                          latestEngagementEnvelope?.status === 'completed' ? "bg-success/10 text-success" : "bg-warning/10 text-warning"
                        )}>
                          {latestEngagementEnvelope?.status || 'NOT_STARTED'}
                        </div>
                      </div>
                      <p className="text-xs text-text-secondary font-medium italic opacity-70">
                        {formatDateTimeSafe(latestEngagementEnvelope?.completedAt)
                          ? `Finalized on ${formatDateTimeSafe(latestEngagementEnvelope?.completedAt)}`
                          : formatDateTimeSafe(latestEngagementEnvelope?.createdAt)
                            ? `Initiated on ${formatDateTimeSafe(latestEngagementEnvelope?.createdAt)}`
                            : 'Awaiting initialization'}
                      </p>
                    </div>

                    <div className="p-4 rounded-xl border border-border/60 bg-surface-muted/10 space-y-2 group hover:border-primary/30 transition-colors">
                      <div className="flex items-center justify-between">
                        <p className="text-[10px] font-bold text-text-secondary uppercase tracking-widest">Subscription Pack</p>
                        <div className={cn(
                          "px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-tighter",
                          latestSubscriptionEnvelope?.status === 'completed' ? "bg-success/10 text-success" : "bg-warning/10 text-warning"
                        )}>
                          {latestSubscriptionEnvelope?.status || 'NOT_STARTED'}
                        </div>
                      </div>
                      <p className="text-xs text-text-secondary font-medium italic opacity-70">
                        {formatDateTimeSafe(latestSubscriptionEnvelope?.completedAt)
                          ? `Finalized on ${formatDateTimeSafe(latestSubscriptionEnvelope?.completedAt)}`
                          : formatDateTimeSafe(latestSubscriptionEnvelope?.createdAt)
                            ? `Initiated on ${formatDateTimeSafe(latestSubscriptionEnvelope?.createdAt)}`
                            : 'Awaiting issuance'}
                      </p>
                    </div>
                  </div>
                </div>
              </TabsContent>

              <TabsContent value="onboarding" className="mt-0 space-y-6">
                <Card className="p-6 border-border bg-surface-muted/30">
                  <p className="text-xs font-semibold text-text-secondary uppercase tracking-wider mb-2">
                    Subscription Signing
                  </p>
                  <h3 className="text-xl font-bold text-text-primary mb-2">
                    Issue Subscription Documents for Signature
                  </h3>
                  <p className="text-sm text-text-secondary leading-relaxed mb-5">
                    Generate and issue the subscription package via Zoho Sign automatically based on the investor's vehicle type.
                  </p>

                  <div className="flex items-center gap-3 mb-5">
                    <span className="text-xs font-semibold text-text-secondary uppercase tracking-wider">Status Gate</span>
                    <StatusPill status={currentStatus} labelOverride={statusPillLabelOverride} />
                  </div>

                  <div className="rounded-xl border border-border bg-surface p-4 space-y-4">
                    {latestSubscriptionEnvelope ? (
                      <div className="rounded-lg border border-primary/20 bg-primary/5 p-4 mb-4 flex items-start gap-3">
                        <CheckCircle2 size={18} className="text-primary mt-0.5" />
                        <div>
                          <p className="text-sm font-semibold text-text-primary">
                            Subscription Package Issued
                          </p>
                          <p className="text-xs text-text-secondary mt-1">
                            Issued via background processor on{' '}
                            {new Date(latestSubscriptionEnvelope.createdAt).toLocaleDateString(undefined, {
                              year: 'numeric',
                              month: 'long',
                              day: 'numeric',
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </p>
                        </div>
                      </div>
                    ) : currentStatus === 'KYC_APPROVED' ? (
                      <div className="rounded-lg border border-warning/20 bg-warning/5 p-4 mb-4 flex items-start gap-3">
                        {issueSubscriptionMutation.isError ? (
                          <AlertCircle size={18} className="text-warning mt-0.5" />
                        ) : (
                          <Loader2 size={18} className="text-warning mt-0.5 animate-spin" />
                        )}
                        <div>
                          <p className="text-sm font-semibold text-text-primary">
                            {issueSubscriptionMutation.isError
                              ? 'Subscription Issuance Needs Attention'
                              : 'Preparing Subscription Documents'}
                          </p>
                          <p className="text-xs text-text-secondary mt-1">
                            {issueSubscriptionMutation.isError
                              ? issueSubscriptionErrorMessage || 'Automatic issuance did not complete. Retry the direct Zoho Sign issuance below.'
                              : 'The system is automatically generating the signature package. This usually takes a few seconds.'}
                          </p>
                          <div className="mt-3">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              onClick={() => issueSubscriptionMutation.mutate()}
                              disabled={issueSubscriptionMutation.isPending}
                            >
                              {issueSubscriptionMutation.isPending ? (
                                <Loader2 size={12} className="mr-2 animate-spin" />
                              ) : (
                                <Send size={12} className="mr-2" />
                              )}
                              {issueSubscriptionMutation.isError ? 'Retry Issuance' : 'Issue Now'}
                            </Button>
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="rounded-lg border border-border bg-surface-muted/30 p-4 mb-4 flex items-start gap-3">
                        <Clock size={18} className="text-text-secondary mt-0.5" />
                        <div>
                          <p className="text-sm font-semibold text-text-secondary">
                            Awaiting KYC Approval
                          </p>
                          <p className="text-xs text-text-secondary mt-1">
                            Subscription documents will be automatically issued once KYC is approved.
                          </p>
                        </div>
                      </div>
                    )}
                  </div>

                  {canMarkPaymentReceived && (
                    <div className="mt-4 rounded-xl border border-warning/35 bg-warning/10 px-5 py-4">
                      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
                        <div>
                          <p className="text-xs font-semibold uppercase tracking-wider text-warning mb-1">
                            Solicitor fee blocker
                          </p>
                          <p className="text-sm text-text-primary font-semibold">
                            Subscription signing is locked until the solicitor fee is confirmed.
                          </p>
                          <p className="text-xs text-text-secondary mt-1">
                            Once bank transfer is verified, confirm below to unlock KYC and continue onboarding.
                          </p>
                        </div>
                        <Button
                          size="default"
                          variant="primary"
                          onClick={openPaymentApprovalDialog}
                          disabled={markPaymentReceivedMutation.isPending}
                          className="md:min-w-[14rem]"
                        >
                          <CheckCircle2 size={14} className="mr-2" />
                          {markPaymentReceivedMutation.isPending ? 'Updating...' : 'Confirm solicitor fee payment'}
                        </Button>
                      </div>
                    </div>
                  )}

                  {user?.role !== 'ADMIN' && (
                    <p className="text-xs text-warning mt-3">Only admins can upload and send subscription documents.</p>
                  )}
                  {user?.role === 'ADMIN' && currentStatus !== 'KYC_APPROVED' && (
                    <p className="text-xs text-warning mt-3">
                      {currentStatus === 'AWAITING_PAYMENT_CONFIRMATION'
                        ? 'Solicitor engagement must progress before KYC and subscription signing can continue.'
                        : 'You can send documents only after KYC is approved.'}
                    </p>
                  )}


                </Card>
              </TabsContent>

              <TabsContent value="documents" className="mt-0">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {(investor?.documents || []).length === 0 ? (
                    <div className="col-span-full py-12 flex flex-col items-center justify-center text-center bg-surface-muted/30 rounded-2xl border border-dashed border-border/60">
                      <Files size={32} className="text-text-secondary/20 mb-3" />
                      <p className="text-sm font-medium text-text-secondary">No documents uploaded yet.</p>
                    </div>
                  ) : (
                    investor.documents.map((doc: any) => (
                      <Card 
                        key={doc.id} 
                        className="group relative flex flex-col p-5 hover:border-primary/30 hover:shadow-md transition-all duration-300 border-border/40 bg-surface/50 backdrop-blur-sm"
                      >
                        <div className="flex items-start justify-between gap-4 mb-4">
                          <div className="h-12 w-12 shrink-0 flex items-center justify-center bg-surface-muted rounded-xl border border-border/50 group-hover:bg-primary/5 group-hover:border-primary/20 transition-colors">
                            {getFileIcon(doc.fileName, "text-primary/70")}
                          </div>
                          
                          <DropdownMenu.Root>
                            <DropdownMenu.Trigger asChild>
                              <Button variant="ghost" size="icon" className="h-8 w-8 -mr-2 opacity-0 group-hover:opacity-100 transition-opacity">
                                <MoreVertical size={16} className="text-text-secondary" />
                              </Button>
                            </DropdownMenu.Trigger>
                            <DropdownMenu.Portal>
                              <DropdownMenu.Content 
                                className="z-[200] min-w-[180px] bg-surface rounded-xl border border-border p-1 shadow-xl animate-in fade-in zoom-in-95 duration-200"
                              >
                                <DropdownMenu.Item 
                                  onClick={() => downloadMutation.mutate(doc.id)}
                                  className="flex items-center gap-2 px-3 py-2.5 rounded-lg text-xs font-semibold text-text-primary outline-none cursor-pointer hover:bg-primary/5 transition-colors"
                                >
                                  <Eye size={14} className="text-primary/70" />
                                  View / Open
                                </DropdownMenu.Item>
                                <DropdownMenu.Item 
                                  onClick={() => downloadMutation.mutate(doc.id)}
                                  className="flex items-center gap-2 px-3 py-2.5 rounded-lg text-xs font-semibold text-text-primary outline-none cursor-pointer hover:bg-primary/5 transition-colors"
                                >
                                  <Download size={14} className="text-primary/70" />
                                  Download Copy
                                </DropdownMenu.Item>
                                <div className="h-px bg-border/40 my-1 mx-1" />
                                <DropdownMenu.Item 
                                  className="flex items-center gap-2 px-3 py-2.5 rounded-lg text-xs font-semibold text-danger outline-none cursor-not-allowed opacity-50 transition-colors"
                                >
                                  <Trash2 size={14} />
                                  Delete Record
                                </DropdownMenu.Item>
                              </DropdownMenu.Content>
                            </DropdownMenu.Portal>
                          </DropdownMenu.Root>
                        </div>

                        <div className="min-w-0 flex-1 space-y-1">
                          <h4 
                            className="text-sm font-bold text-text-primary truncate cursor-pointer hover:text-primary transition-colors"
                            onClick={() => downloadMutation.mutate(doc.id)}
                            title={doc.fileName}
                          >
                            {doc.fileName}
                          </h4>
                          <p className="text-[10px] font-bold text-text-secondary/60 uppercase tracking-widest flex items-center gap-2">
                            {doc.folderKey.replace(/_/g, ' ')}
                            <span className="h-1 w-1 rounded-full bg-border" />
                            {doc.docType || 'General'}
                          </p>
                        </div>

                        <div className="mt-5 pt-4 border-t border-border/40 flex items-center justify-between text-[10px] font-bold text-text-secondary/50 uppercase tracking-wider">
                           <div className="flex items-center gap-1.5">
                              <HardDrive size={12} className="opacity-40" />
                              {formatBytes(doc.sizeBytes)}
                           </div>
                           <div className="flex items-center gap-1.5">
                              <Clock size={12} className="opacity-40" />
                              {new Date(doc.createdAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}
                           </div>
                        </div>

                        {/* Hover Overlay for direct primary action */}
                        <div 
                          className="absolute inset-x-5 top-5 bottom-20 cursor-pointer z-0" 
                          onClick={() => downloadMutation.mutate(doc.id)}
                        />
                      </Card>
                    ))
                  )}
                </div>
              </TabsContent>

              <TabsContent value="messages" className="mt-0">
                <div className="py-20 flex flex-col items-center justify-center text-center bg-surface-muted/20 rounded-2xl border border-dashed border-border/40">
                  <div className="h-16 w-16 bg-primary/10 rounded-full flex items-center justify-center text-primary mb-4 shadow-inner">
                    <MessageSquare size={32} />
                  </div>
                  <h3 className="text-lg font-bold text-text-primary mb-2">Dedicated Communication</h3>
                  <p className="text-sm text-text-secondary max-w-sm mx-auto mb-8">
                    All investor communications are handled through our secure, end-to-end encrypted messaging system.
                  </p>
                  <Button 
                    variant="primary" 
                    onClick={() => openPocketChat(id)}
                    className="h-11 px-8 rounded-xl font-bold shadow-lg shadow-primary/10"
                  >
                    Open Message Box
                  </Button>
                </div>
              </TabsContent>

              <TabsContent value="audit" className="mt-0">
                {auditTimelineEvents.length > 0 ? (
                  <AuditTimeline events={auditTimelineEvents} />
                ) : (
                  <div className="rounded-2xl border border-dashed border-border/40 bg-surface-muted/20 px-6 py-10 text-center">
                    <p className="text-sm font-semibold text-text-primary">No investor activity has been recorded yet.</p>
                    <p className="mt-2 text-xs text-text-secondary">
                      Current onboarding status: {currentStatus}
                    </p>
                  </div>
                )}
              </TabsContent>
            </Card>
          </div>

          <aside className="lg:col-span-4 space-y-6 order-first lg:order-none sticky top-[84px] self-start z-10">
            <Card className="p-6 border-primary/10 bg-primary/5 shadow-sm overflow-hidden relative group">
              <div className="absolute -top-10 -right-10 h-32 w-32 bg-primary/5 rounded-full group-hover:scale-125 transition-transform duration-500" />
              
              <div className="relative z-10">
                <div className="flex items-center gap-2 mb-8">
                  <div className="p-2 bg-primary rounded-lg text-white shadow-sm">
                    <Activity size={16} />
                  </div>
                  <h3 className="text-sm font-bold text-text-primary">Onboarding Flow</h3>
                </div>
                <div className="pl-2">
                   <PhaseProgressIndicator currentStatus={currentStatus} layout="vertical" />
                </div>
              </div>
            </Card>

            <Card className="p-6 border-border/40 bg-surface-muted/30 backdrop-blur-sm">
              <div className="flex items-center gap-2 mb-3">
                <ShieldCheck size={16} className="text-text-secondary" />
                <p className="text-[10px] uppercase tracking-wider font-bold text-text-secondary">Administrative Gate</p>
              </div>
              <p className="text-sm text-text-secondary leading-relaxed font-medium">
                Comprehensive actions are available once the investor reaches
                <span className="text-primary font-bold"> KYC_APPROVED</span> stage.
              </p>
            </Card>
          </aside>
        </div>
      </Tabs>

      <ConfirmDialog
        open={isPaymentConfirmDialogOpen}
        title="Confirm solicitor fee payment"
        description={`Confirm that ${investor?.fullName || 'this investor'}'s transfer has been received. This will move the investor into External KYC Tracking and notify relevant users.`}
        confirmLabel={markPaymentReceivedMutation.isPending ? 'Confirming...' : 'Confirm payment'}
        onConfirm={confirmPaymentApproval}
        onCancel={() => setIsPaymentConfirmDialogOpen(false)}
        lightweight
      />

      <LocalFilePreviewDialog
        open={!!localFileToPreview}
        onOpenChange={(open) => !open && setLocalFileToPreview(null)}
        file={localFileToPreview}
      />

      <SubscriptionConfirmationDialog
        open={isSubscriptionConfirmationOpen}
        onOpenChange={setIsSubscriptionConfirmationOpen}
        investor={investor}
        onConfirm={() => confirmSubscriptionMutation.mutate()}
        isConfirming={confirmSubscriptionMutation.isPending}
        onReject={(remarks) => rejectSubscriptionMutation.mutate(remarks)}
        isRejecting={rejectSubscriptionMutation.isPending}
        onDownload={(docId) => downloadMutation.mutate(docId)}
      />
      <DocumentPreviewDialog 
        open={isPreviewModalOpen}
        onOpenChange={setIsPreviewModalOpen}
        document={previewDocument}
        onDownload={(id) => downloadMutation.mutate(id)}
      />
      <ConfirmDialog
        open={isDdReportConfirmOpen}
        title="Upload Due Diligence Report"
        description={`Are you sure you want to upload "${pendingDdReportFile?.name}" as the Client Due Diligence Report for this investor? This will be legally recorded and visible to the investor and compliance.`}
        confirmLabel={uploadDdReportMutation.isPending ? 'Uploading...' : 'Upload Report'}
        onConfirm={() => {
          if (pendingDdReportFile) {
            uploadDdReportMutation.mutate(pendingDdReportFile, {
              onSuccess: () => {
                setIsDdReportConfirmOpen(false);
                setPendingDdReportFile(null);
                if (ddReportInputRef.current) ddReportInputRef.current.value = '';
              }
            });
          }
        }}
        onCancel={() => {
          setIsDdReportConfirmOpen(false);
          setPendingDdReportFile(null);
          if (ddReportInputRef.current) ddReportInputRef.current.value = '';
        }}
      />
      <DueDiligenceApprovalDialog
        open={isDdApprovalDialogOpen}
        onOpenChange={setIsDdApprovalDialogOpen}
        investorName={investor?.fullName || 'this investor'}
        document={ddReportDocument}
        uploadedAt={ddReportUploadedAt}
        onApprove={() => approveKycMutation.mutate()}
        isApproving={approveKycMutation.isPending}
        onDownload={(docId) => downloadMutation.mutate(docId)}
      />
    </div>
  );
}
