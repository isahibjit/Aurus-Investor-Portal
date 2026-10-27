import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  ChevronDown,
  Clock3,
  Download,
  Filter,
  Mail,
  MoreHorizontal,
  Plus,
  Search,
  ShieldAlert,
  Trash2,
  X,
  FileSignature,
  UserCheck,
  Wallet,
} from 'lucide-react';
import toast from 'react-hot-toast';
import { useNavigate, useSearchParams } from 'react-router-dom';
import api from '../../lib/api';
import { getInvestorOnboardingDisplayStatus } from '../../lib/investorOnboarding';
import { useAuth } from '../../contexts/AuthContext';
import { useMessaging } from '../../contexts/MessagingContext';
import { PageHeader } from '../../components/layout/PageHeader';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { Card } from '../../components/ui/Card';
import { ConfirmDialog } from '../../components/ui/ConfirmDialog';
import { InvitationDeliveryBadge, getInvitationDelivery } from '../../components/admin/InvitationDeliveryStatus';

const CreateInvestorDialog = lazy(() => import('./CreateInvestorDialog'));

type InvestorRow = {
  id: string;
  fullName: string;
  phone?: string | null;
  status: string;
  statusUpdatedAt?: string;
  createdAt?: string;
  avatarUrl?: string | null;
  assignedSolicitorId?: string | null;
  assignedSolicitor?: { id: string; email: string } | null;
  user?: { email?: string | null };
  invitedBy?: { id: string; email: string; fullName: string; role: string } | null;
  metadata?: Record<string, unknown> | null;
  address?: string | null;
  hasSignedDocuments?: boolean;
  signedDocumentCount?: number;
  signedDocumentTypes?: string[];
};

type LifecycleKey = 'ONBOARDED' | 'AWAITING_PAYMENT' | 'AWAITING_SIGNATURE' | 'NEEDS_REVIEW' | 'BLOCKED';
type DashboardFilterKey = 'ADMIN_ACTION_REQUIRED';

type EnrichedInvestor = InvestorRow & {
  lifecycle: LifecycleKey;
  lifecycleLabel: string;
  statusLabel: string;
  statusIcon: any;
  statusClassName: string;
  country: string;
  commitmentAmount: number | null;
  fundedAmount: number | null;
  currency: string;
  vehicleLabel: string;
  riskLabel: string;
  riskTone: 'danger' | 'warning' | 'neutral';
  kycState: string;
  lastActivityIso: string | null;
  lastActivityLabel: string;
  agingDays: number | null;
  agingLabel: string;
  solicitorEmail: string;
  creatorName: string;
};

const STATUS_LABEL_MAP: Record<string, string> = {
  ONBOARDING_INITIATED: 'Onboarding Started',
  ENGAGEMENT_SIGNED: 'Engagement Signed',
  AWAITING_PAYMENT_CONFIRMATION: 'Solicitor Fee Pending',
  KYC_PENDING: 'KYC Pending',
  KYC_APPROVED: 'KYC Approved',
  SUBSCRIPTION_COMPLETED_AWAITING_CONFIRMATION: 'Subscription Pending Confirmation',
  SUBSCRIPTION_CONFIRMED_BY_SOLICITOR: 'Subscription Confirmed',
  SOLICITOR_FUNDS_RECEIVED: 'Funds Received (Solicitor)',
  SOLICITOR_FUNDS_TRANSFERRED: 'Funds Transferred to Administrator',
  ADMIN_FUNDS_CONFIRMED: 'Funds Confirmed',
  COMPLETED: 'Completed',
  ACTIVE: 'Active',
  BLOCKED: 'Blocked',
};

const ADMIN_STATUS_LABEL_MAP: Partial<Record<string, string>> = {
  AWAITING_PAYMENT_CONFIRMATION: 'Engagement in progress',
};

const DASHBOARD_STATUS_FILTER_LABELS: Record<string, string> = {
  [createStatusFilterKey(['ONBOARDING_INITIATED'])]: 'Newly invited',
  [createStatusFilterKey(['KYC_REQUESTED', 'KYC_SUBMITTED'])]: 'KYC review',
  [createStatusFilterKey(['COMPLETED'])]: 'Fully onboarded',
  [createStatusFilterKey([
    'KYC_PENDING',
    'KYC_APPROVED',
    'SUBSCRIPTION_COMPLETED_AWAITING_CONFIRMATION',
    'SOLICITOR_FUNDS_TRANSFERRED',
    'ADMIN_FUNDS_CONFIRMED',
  ])]: 'Administrator action required',
  [createStatusFilterKey(['ENGAGEMENT_SIGNED'])]: 'Solicitor fee pending',
  [createStatusFilterKey([
    'KYC_PENDING',
    'SUBSCRIPTION_COMPLETED_AWAITING_CONFIRMATION',
    'SUBSCRIPTION_CONFIRMED_BY_SOLICITOR',
    'SOLICITOR_FUNDS_RECEIVED',
  ])]: 'Pending review',
  [createStatusFilterKey([
    'KYC_PENDING',
    'AWAITING_PAYMENT_CONFIRMATION',
    'SUBSCRIPTION_COMPLETED_AWAITING_CONFIRMATION',
    'SUBSCRIPTION_CONFIRMED_BY_SOLICITOR',
    'SOLICITOR_FUNDS_RECEIVED',
  ])]: 'Urgent attention',
  [createStatusFilterKey(['KYC_APPROVED'])]: 'Cleared review',
};

const ADMIN_DASHBOARD_STATUS_FILTER_LABELS: Partial<Record<string, string>> = {
  [createStatusFilterKey(['ENGAGEMENT_SIGNED'])]: 'Engagement in progress',
};

const DASHBOARD_FILTER_LABELS: Record<DashboardFilterKey, string> = {
  ADMIN_ACTION_REQUIRED: 'Administrator action required',
};

function formatRoleName(role?: string | null): string {
  if (!role) return 'System';
  const roleMap: Record<string, string> = {
    MARKETING: 'Marketing',
    BROKER: 'Broker',
    ADMIN: 'Admin',
    SUPER_ADMIN: 'Super Admin',
    SOLICITOR: 'Solicitor',
    FUND_MANAGER: 'Fund Manager',
    INVESTOR: 'Investor',
  };
  return roleMap[role.toUpperCase()] || role.replace(/_/g, ' ');
}

const LIFECYCLE_META: Record<LifecycleKey, { label: string; icon: any; className: string }> = {
  ONBOARDED: {
    label: 'Fully Onboarded',
    icon: CheckCircle2,
    className: 'bg-success/10 text-success border-success/25 dark:bg-success/15 dark:text-success dark:border-success/30',
  },
  AWAITING_PAYMENT: {
    label: 'Solicitor Fee Pending',
    icon: Wallet,
    className: 'bg-warning/10 text-warning border-warning/25 dark:bg-warning/15 dark:text-warning dark:border-warning/30',
  },
  AWAITING_SIGNATURE: {
    label: 'Awaiting Signature',
    icon: FileSignature,
    className: 'bg-primary/10 text-primary border-primary/20 dark:bg-primary/15 dark:text-primary dark:border-primary/20',
  },
  NEEDS_REVIEW: {
    label: 'Needs Review',
    icon: ShieldAlert,
    className: 'bg-accent/10 text-slate-700 dark:text-accent-light border-accent/25 dark:bg-accent/15 dark:border-accent/30',
  },
  BLOCKED: {
    label: 'Blocked / Failed',
    icon: Ban,
    className: 'bg-danger/10 text-danger border-danger/25 dark:bg-danger/15 dark:text-danger dark:border-danger/30',
  },
};

const LIFECYCLE_ORDER: LifecycleKey[] = ['ONBOARDED', 'AWAITING_PAYMENT', 'AWAITING_SIGNATURE', 'NEEDS_REVIEW', 'BLOCKED'];

function getRoleAwareStatusLabel(status: string, role?: string) {
  if (role === 'ADMIN' && ADMIN_STATUS_LABEL_MAP[status]) {
    return ADMIN_STATUS_LABEL_MAP[status];
  }
  return STATUS_LABEL_MAP[status] || status.replace(/_/g, ' ');
}

function parseStatusFilter(value: string | null): string[] {
  if (!value) return [];
  return value
    .split(',')
    .map((status) => status.trim())
    .filter(Boolean);
}

function createStatusFilterKey(statuses: readonly string[]): string {
  return [...statuses].sort().join('|');
}

function getStatusFilterSummary(statuses: readonly string[], role?: string): string {
  if (statuses.length === 0) return '';
  const filterKey = createStatusFilterKey(statuses);
  const dashboardLabel =
    role === 'ADMIN'
      ? ADMIN_DASHBOARD_STATUS_FILTER_LABELS[filterKey] || DASHBOARD_STATUS_FILTER_LABELS[filterKey]
      : DASHBOARD_STATUS_FILTER_LABELS[filterKey];
  if (dashboardLabel) return dashboardLabel;
  if (statuses.length === 1) {
    const [status] = statuses;
    return getRoleAwareStatusLabel(status, role);
  }
  return 'Dashboard selection';
}

function parseDashboardFilter(value: string | null): DashboardFilterKey | null {
  return value === 'ADMIN_ACTION_REQUIRED' ? value : null;
}

function getDashboardFilterSummary(
  dashboardFilter: DashboardFilterKey | null,
  statuses: readonly string[],
  role?: string,
): string {
  if (dashboardFilter) return DASHBOARD_FILTER_LABELS[dashboardFilter];
  return getStatusFilterSummary(statuses, role);
}

const INVESTOR_META_KEYS = {
  commitment: ['commitmentAmount', 'committedAmount', 'amountCommitted', 'investmentAmount', 'commitment', 'amount'],
  funded: ['fundedAmount', 'amountFunded', 'funded', 'amountReceived'],
  currency: ['currency', 'currencyCode', 'investmentCurrency'],
  vehicle: ['vehicle', 'fundVehicle', 'round', 'fundRound'],
  country: ['country', 'taxResidence'],
  risk: ['riskFlag', 'riskLevel', 'complianceRisk', 'reviewFlag'],
  kyc: ['kycState', 'kycStatus'],
};

export default function InvestorsList({ embeddedBrokerId }: { embeddedBrokerId?: string } = {}) {
  const { user } = useAuth();
  const { openPocketChat } = useMessaging();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const queryClient = useQueryClient();

  const brokerId = embeddedBrokerId || searchParams.get('brokerId');

  const [isCreateDialogOpen, setIsCreateDialogOpen] = useState(false);
  const [isCreateDialogLoaded, setIsCreateDialogLoaded] = useState(false);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [editingInvestor, setEditingInvestor] = useState<InvestorRow | null>(null);
  const [retryInvestor, setRetryInvestor] = useState<InvestorRow | null>(null);
  const [investorToDelete, setInvestorToDelete] = useState<InvestorRow | null>(null);
  const [isFilterPanelOpen, setIsFilterPanelOpen] = useState(false);

  const [searchQuery, setSearchQuery] = useState('');
  const [lifecycleFilter, setLifecycleFilter] = useState<'ALL' | LifecycleKey>('ALL');
  const [statusFilter, setStatusFilter] = useState<string[]>(() => parseStatusFilter(searchParams.get('status')));
  const [dashboardFilter, setDashboardFilter] = useState<DashboardFilterKey | null>(() =>
    parseDashboardFilter(searchParams.get('dashboardFilter')),
  );
  const [solicitorFilter, setSolicitorFilter] = useState<string>('ALL');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [stuckDays, setStuckDays] = useState('');

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulkSolicitorId, setBulkSolicitorId] = useState<string>('');
  const [activeKpi, setActiveKpi] = useState<string>('ALL');
  const [creatorFilter, setCreatorFilter] = useState('ALL');

  useEffect(() => {
    setStatusFilter(parseStatusFilter(searchParams.get('status')));
    setDashboardFilter(parseDashboardFilter(searchParams.get('dashboardFilter')));
  }, [searchParams]);

  const canCreateInvestor = ['MARKETING', 'BROKER'].includes(user?.role || '');
  const canBulkAssignSolicitor = user?.role === 'ADMIN';
  const canSendReminder = ['ADMIN', 'FUND_MANAGER', 'SOLICITOR'].includes(user?.role || '');
  const canSelectInvestors = true;
  const canOpenInvestorProfile = !['MARKETING', 'BROKER'].includes(user?.role || '');
  const canEditInvestor = ['MARKETING', 'ADMIN', 'BROKER'].includes(user?.role || '');
  const canMessageInvestor = user?.role !== 'MARKETING';
  const canRetryInvitation = ['MARKETING', 'ADMIN', 'BROKER'].includes(user?.role || '');
  const canDeleteInvestor = ['MARKETING', 'ADMIN', 'BROKER'].includes(user?.role || '');
  const canUseRowActions =
    canMessageInvestor || canOpenInvestorProfile || canEditInvestor || canRetryInvitation || canDeleteInvestor;
  const isAdministratorView = user?.role === 'ADMIN';

  const { data: investors = [], isLoading } = useQuery<InvestorRow[]>({
    queryKey: ['investors', brokerId],
    queryFn: async () => {
      const res = await api.get('/investors', {
        params: {
          ...(brokerId ? { invitedByUserId: brokerId } : {}),
        },
      });
      return Array.isArray(res.data) ? res.data : [];
    },
  });

  useEffect(() => {
    const hasQueuedInvitation = investors.some(
      (investor) => getInvitationDelivery(investor.metadata)?.status === 'QUEUED',
    );
    if (!hasQueuedInvitation) {
      return;
    }

    const intervalId = window.setInterval(() => {
      queryClient.invalidateQueries({ queryKey: ['investors', brokerId] });
    }, 5000);

    return () => window.clearInterval(intervalId);
  }, [brokerId, investors, queryClient]);

  const { data: solicitors = [] } = useQuery<{ id: string; email: string }[]>({
    queryKey: ['users', 'solicitors'],
    enabled: canCreateInvestor || canBulkAssignSolicitor,
    queryFn: async () => {
      const res = await api.get('/users/solicitors');
      return Array.isArray(res.data) ? res.data : [];
    },
  });

  const bulkAssignMutation = useMutation({
    mutationFn: async (payload: { investorIds: string[]; solicitorId: string | null }) => {
      const { investorIds: ids, solicitorId } = payload;
      await Promise.all(
        ids.map((id) =>
          api.patch(`/investors/${id}/assign-solicitor`, {
            solicitorId,
          }),
        ),
      );
    },
    onSuccess: async () => {
      toast.success('Solicitor assignment updated for selected investors.');
      setSelectedIds([]);
      await queryClient.invalidateQueries({ queryKey: ['investors'] });
    },
    onError: (error: any) => {
      const message = error?.response?.data?.message || 'Bulk assignment failed.';
      toast.error(Array.isArray(message) ? message.join(', ') : message);
    },
  });

  const bulkReminderMutation = useMutation({
    mutationFn: async (payload: { investorIds: string[] }) => {
      const response = await api.post('/investors/send-reminders', payload);
      return response.data as {
        sentCount: number;
        failedCount: number;
        requestedCount: number;
      };
    },
    onSuccess: (result) => {
      const sentCount = result?.sentCount || 0;
      const failedCount = result?.failedCount || 0;

      if (sentCount > 0 && failedCount === 0) {
        toast.success(`Reminder email sent to ${sentCount} investor${sentCount === 1 ? '' : 's'}.`);
        return;
      }

      if (sentCount > 0 && failedCount > 0) {
        toast.success(
          `Sent ${sentCount} reminder${sentCount === 1 ? '' : 's'} (${failedCount} failed).`,
        );
        return;
      }

      toast.error('No reminder emails were sent.');
    },
    onError: (error: any) => {
      const message = error?.response?.data?.message || 'Unable to send reminder emails.';
      toast.error(Array.isArray(message) ? message.join(', ') : message);
    },
  });

  const resendInvitationMutation = useMutation({
    mutationFn: async (investorId: string) => {
      const response = await api.post(`/investors/${investorId}/resend-invitation`);
      return response.data as { email?: string; message?: string };
    },
    onSuccess: async (result) => {
      await queryClient.invalidateQueries({ queryKey: ['investors'] });
      toast.success(
        result?.email
          ? `Invitation retry queued for ${result.email}.`
          : 'Invitation retry queued.',
      );
    },
    onError: (error: any) => {
      const message = error?.response?.data?.message || 'Unable to resend invitation email.';
      toast.error(Array.isArray(message) ? message.join(', ') : message);
    },
  });

  const deleteInvestorMutation = useMutation({
    mutationFn: async (investorId: string) => {
      const response = await api.delete(`/investors/${investorId}`);
      return response.data as { email?: string; signedDocumentCount?: number };
    },
    onSuccess: async (result, investorId) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['investors'] }),
        queryClient.invalidateQueries({ queryKey: ['investors', brokerId] }),
      ]);
      setSelectedIds((prev) => prev.filter((id) => id !== investorId));
      toast.success(
        result?.email
          ? `Investor ${result.email} was permanently deleted.`
          : 'Investor was permanently deleted.',
      );
      setInvestorToDelete(null);
    },
    onError: (error: any) => {
      const message = error?.response?.data?.message || 'Unable to delete investor.';
      toast.error(Array.isArray(message) ? message.join(', ') : message);
    },
  });

  const enrichedInvestors = useMemo<EnrichedInvestor[]>(() => {
    return investors.map((investor) => {
      const mappedStatus = getInvestorOnboardingDisplayStatus(investor.status);
      const metadata = ((investor.metadata || {}) as Record<string, unknown>) || {};
      const lifecycle = mapStatusToLifecycle(mappedStatus);
      const lifecycleMeta = LIFECYCLE_META[lifecycle];
      const lastActivityIso = toIso(investor.statusUpdatedAt || investor.createdAt);
      const commitmentAmount = getNumberFromMetadata(metadata, INVESTOR_META_KEYS.commitment);
      const fundedAmount = getNumberFromMetadata(metadata, INVESTOR_META_KEYS.funded);
      const currency = String(getMetadataValue(metadata, INVESTOR_META_KEYS.currency) || 'GBP');
      const countryFromMeta = String(getMetadataValue(metadata, INVESTOR_META_KEYS.country) || '').trim();
      const countryFromAddress = parseCountryFromAddress(investor.address || '');
      const country = countryFromMeta || countryFromAddress || 'Unknown';
      
      let creatorName = 'Aurus / Direct';
      if (investor.invitedBy) {
        creatorName = investor.invitedBy.fullName || 
          investor.invitedBy.email.split('@')[0].charAt(0).toUpperCase() + investor.invitedBy.email.split('@')[0].slice(1);
      }

      const vehicleRaw = getMetadataValue(metadata, INVESTOR_META_KEYS.vehicle);
      const vehicleLabel = typeof vehicleRaw === 'string' && vehicleRaw.trim() ? vehicleRaw.trim() : 'General Allocation';

      const riskRaw = getMetadataValue(metadata, INVESTOR_META_KEYS.risk);
      const { riskLabel, riskTone } = normalizeRisk(riskRaw);

      const kycRaw = getMetadataValue(metadata, INVESTOR_META_KEYS.kyc);
      const kycState = normalizeKycState(kycRaw, investor.status, metadata);

      return {
        ...investor,
        lifecycle,
        lifecycleLabel:
          isAdministratorView && lifecycle === 'AWAITING_PAYMENT'
            ? 'Engagement in progress'
            : lifecycleMeta.label,
        statusLabel: getRoleAwareStatusLabel(mappedStatus, user?.role),
        statusIcon: lifecycleMeta.icon,
        statusClassName: lifecycleMeta.className,
        country,
        commitmentAmount,
        fundedAmount,
        currency,
        vehicleLabel,
        riskLabel,
        riskTone,
        kycState,
        lastActivityIso,
        lastActivityLabel: formatRelativeTime(lastActivityIso),
        agingDays: getDaysSince(lastActivityIso),
        agingLabel: formatAgingLabel(lastActivityIso),
        solicitorEmail: investor.assignedSolicitor?.email || 'Unassigned',
        creatorName,
      };
    });
  }, [investors, isAdministratorView, user?.role]);

  const filteredInvestors = useMemo(() => {
    const fromTs = dateFrom ? new Date(`${dateFrom}T00:00:00`).getTime() : null;
    const toTs = dateTo ? new Date(`${dateTo}T23:59:59`).getTime() : null;
    const stuckThreshold = toNumber(stuckDays);
    const q = searchQuery.trim().toLowerCase();

    return enrichedInvestors.filter((investor) => {
      if (lifecycleFilter !== 'ALL' && investor.lifecycle !== lifecycleFilter) return false;
      if (statusFilter.length > 0 && !statusFilter.includes(investor.status)) return false;
      if (dashboardFilter === 'ADMIN_ACTION_REQUIRED' && !isAdminActionRequiredInvestor(investor)) return false;

      if (solicitorFilter === 'UNASSIGNED' && investor.assignedSolicitorId) return false;
      if (
        solicitorFilter !== 'ALL' &&
        solicitorFilter !== 'UNASSIGNED' &&
        investor.assignedSolicitorId !== solicitorFilter
      ) {
        return false;
      }

      if (creatorFilter === 'ME' && investor.invitedBy?.id !== user?.id) {
        return false;
      }

      // 5. Role-based visibility guard for Marketing (ensure no Brokers in general list)
      if (user?.role === 'MARKETING' && !brokerId) {
        if (investor.invitedBy?.role === 'BROKER') return false;
      }

      const activityTs = investor.lastActivityIso ? new Date(investor.lastActivityIso).getTime() : NaN;
      if (fromTs !== null && Number.isFinite(activityTs) && activityTs < fromTs) return false;
      if (fromTs !== null && !Number.isFinite(activityTs)) return false;
      if (toTs !== null && Number.isFinite(activityTs) && activityTs > toTs) return false;
      if (toTs !== null && !Number.isFinite(activityTs)) return false;

      if (
        Number.isFinite(stuckThreshold) &&
        investor.agingDays !== null &&
        investor.agingDays <= stuckThreshold
      ) {
        return false;
      }
      if (Number.isFinite(stuckThreshold) && investor.agingDays === null) return false;

      if (!q) return true;
      const searchBlob = [
        investor.fullName,
        investor.id,
        investor.user?.email,
        investor.solicitorEmail,
        investor.country,
        investor.vehicleLabel,
        investor.statusLabel,
        investor.lifecycleLabel,
      ]
        .join(' ')
        .toLowerCase();

      return searchBlob.includes(q);
    });
  }, [
    dateFrom,
    dateTo,
    enrichedInvestors,
    dashboardFilter,
    lifecycleFilter,
    statusFilter,
    searchQuery,
    solicitorFilter,
    stuckDays,
    creatorFilter,
    user?.id,
  ]);

  const kpiCards = useMemo(() => {
    const staleCount = enrichedInvestors.filter((investor) => (investor.agingDays || 0) > 7).length;

    return [
      {
        key: 'ALL',
        label: 'Active Investors',
        icon: UserCheck,
        value: enrichedInvestors.length,
        helper: buildTrendLabel(enrichedInvestors),
        sparkline: buildSparkline(enrichedInvestors),
        onClick: () => {
          setLifecycleFilter('ALL');
          setStuckDays('');
          setActiveKpi('ALL');
        },
      },
      {
        key: 'NEEDS_REVIEW',
        label: 'Needs Review',
        icon: ShieldAlert,
        value: enrichedInvestors.filter((investor) => investor.lifecycle === 'NEEDS_REVIEW').length,
        helper: buildTrendLabel(enrichedInvestors, 'NEEDS_REVIEW'),
        sparkline: buildSparkline(enrichedInvestors, 'NEEDS_REVIEW'),
        onClick: () => {
          setLifecycleFilter('NEEDS_REVIEW');
          setStuckDays('');
          setActiveKpi('NEEDS_REVIEW');
        },
      },
      {
        key: 'AWAITING_PAYMENT',
        label: isAdministratorView ? 'Engagement in Progress' : 'Solicitor Fee Pending',
        icon: Wallet,
        value: enrichedInvestors.filter((investor) => investor.lifecycle === 'AWAITING_PAYMENT').length,
        helper: buildTrendLabel(enrichedInvestors, 'AWAITING_PAYMENT'),
        sparkline: buildSparkline(enrichedInvestors, 'AWAITING_PAYMENT'),
        onClick: () => {
          setLifecycleFilter('AWAITING_PAYMENT');
          setStuckDays('');
          setActiveKpi('AWAITING_PAYMENT');
        },
      },
      {
        key: 'STUCK',
        label: 'Stuck > 7 Days',
        icon: Clock3,
        value: staleCount,
        helper: `${Math.round((staleCount / Math.max(enrichedInvestors.length, 1)) * 100)}% of directory`,
        sparkline: buildSparkline(enrichedInvestors, undefined, 7),
        onClick: () => {
          setLifecycleFilter('ALL');
          setStuckDays('7');
          setActiveKpi('STUCK');
        },
      },
    ];
  }, [enrichedInvestors, isAdministratorView]);

  const allVisibleSelected =
    canSelectInvestors &&
    filteredInvestors.length > 0 &&
    filteredInvestors.every((investor) => selectedIds.includes(investor.id));

  const selectedCount = canSelectInvestors ? selectedIds.length : 0;
  const tableColumnCount = 7 + (canSelectInvestors ? 1 : 0) + (canUseRowActions ? 1 : 0);

  const selectedInvestors = useMemo(
    () =>
      canSelectInvestors
        ? enrichedInvestors.filter((investor) => selectedIds.includes(investor.id))
        : [],
    [canSelectInvestors, enrichedInvestors, selectedIds],
  );

  const handleOpenCreateDialog = () => {
    setIsCreateDialogLoaded(true);
    setIsCreateDialogOpen(true);
  };

  const handleToggleSelectAllVisible = () => {
    if (!canSelectInvestors) {
      return;
    }

    if (allVisibleSelected) {
      const visibleIdSet = new Set(filteredInvestors.map((investor) => investor.id));
      setSelectedIds((prev) => prev.filter((id) => !visibleIdSet.has(id)));
      return;
    }

    const merged = new Set([...selectedIds, ...filteredInvestors.map((investor) => investor.id)]);
    setSelectedIds(Array.from(merged));
  };

  const handleToggleSelection = (id: string) => {
    if (!canSelectInvestors) {
      return;
    }

    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]));
  };

  const clearFilters = () => {
    setSearchQuery('');
    setLifecycleFilter('ALL');
    setStatusFilter([]);
    setSolicitorFilter('ALL');
    setCreatorFilter('ALL');
    setDateFrom('');
    setDateTo('');
    setStuckDays('');
    setActiveKpi('ALL');
    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete('status');
    nextParams.delete('dashboardFilter');
    setSearchParams(nextParams, { replace: true });
  };

  const clearDashboardStatusFilter = () => {
    const nextParams = new URLSearchParams(searchParams);
    nextParams.delete('status');
    nextParams.delete('dashboardFilter');
    setSearchParams(nextParams, { replace: true });
  };

  const statusFilterSummary = useMemo(
    () => getDashboardFilterSummary(dashboardFilter, statusFilter, user?.role),
    [dashboardFilter, statusFilter, user?.role],
  );

  const handleExportCsv = (rowsOverride?: EnrichedInvestor[]) => {
    const rows = Array.isArray(rowsOverride)
      ? rowsOverride
      : selectedInvestors.length > 0
        ? selectedInvestors
        : filteredInvestors;

    if (!rows.length) {
      toast.error('Nothing to export.');
      return;
    }

    const escapeCsv = (value: unknown) => `"${String(value ?? '').replace(/"/g, '""')}"`;

    const header = [
      'investor_reference',
      'investor_name',
      'status',
      'lifecycle',
      'country',
      'commitment_amount',
      'funded_amount',
      'currency',
      'vehicle',
      'risk_flag',
      'kyc_state',
      'aging_days',
      'last_activity',
      'solicitor_email',
      'investor_email',
    ];

    const dataRows = rows.map((investor) => [
      formatInvestorReference(investor.id),
      investor.fullName,
      investor.status,
      investor.lifecycle,
      investor.country,
      investor.commitmentAmount ?? '',
      investor.fundedAmount ?? '',
      investor.currency,
      investor.vehicleLabel,
      investor.riskLabel,
      investor.kycState,
      investor.agingDays ?? '',
      investor.lastActivityIso ? formatDateSafe(investor.lastActivityIso) : '',
      investor.solicitorEmail,
      investor.user?.email || '',
    ]);

    const csv = [
      header.map(escapeCsv).join(','),
      ...dataRows.map((row) => row.map((cell) => escapeCsv(cell)).join(',')),
    ].join('\n');

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `capital-pipeline-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleBulkAssign = () => {
    if (!selectedIds.length) {
      toast.error('Select at least one investor first.');
      return;
    }

    if (!canBulkAssignSolicitor) {
      toast.error('Only admin users can bulk assign solicitors.');
      return;
    }

    if (!bulkSolicitorId) {
      toast.error('Choose a solicitor for bulk assignment.');
      return;
    }

    const solicitorId = bulkSolicitorId === 'UNASSIGNED' ? null : bulkSolicitorId;
    bulkAssignMutation.mutate({ investorIds: selectedIds, solicitorId });
  };

  const handleBulkReminder = () => {
    if (!canSendReminder) {
      toast.error('You do not have permission to send reminders.');
      return;
    }

    if (!selectedIds.length) {
      toast.error('Select at least one investor first.');
      return;
    }

    bulkReminderMutation.mutate({ investorIds: selectedIds });
  };

  const handleEditInvestor = (investor: InvestorRow) => {
    setEditingInvestor(investor);
    setIsCreateDialogLoaded(true);
    setIsEditDialogOpen(true);
  };

  const handleResendInvitation = (investor: InvestorRow) => {
    if (!canRetryInvitation) {
      toast.error('You do not have permission to resend invitations.');
      return;
    }

    setRetryInvestor(investor);
  };

  const handleDeleteInvestor = (investor: InvestorRow) => {
    if (!canDeleteInvestor) {
      toast.error('You do not have permission to delete this investor.');
      return;
    }

    setInvestorToDelete(investor);
  };

  const confirmResendInvitation = () => {
    if (!retryInvestor) {
      return;
    }

    resendInvitationMutation.mutate(retryInvestor.id);
    setRetryInvestor(null);
  };

  return (
    <div className="w-full space-y-6 animate-in fade-in duration-500">
      {!embeddedBrokerId && (
        <PageHeader
          title="Investors"
          breadcrumbs={[{ label: 'Capital Operations' }]}
          primaryAction={
            canCreateInvestor
              ? { label: 'Add Investor', icon: Plus, onClick: handleOpenCreateDialog }
              : undefined
          }
        />
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {kpiCards.map((kpi) => {
          const KpiIcon = kpi.icon;
          return (
          <button
            key={kpi.key}
            type="button"
            onClick={kpi.onClick}
            className={`rounded-xl border p-3 text-left transition-colors ${
              activeKpi === kpi.key
                ? 'border-primary bg-primary/10 shadow-sm'
                : 'border-border bg-surface hover:bg-surface-muted/40'
            }`}
          >
            <div className="flex items-start justify-between gap-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-text-secondary">{kpi.label}</p>
              <span className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-border bg-surface-muted/40 text-text-secondary">
                <KpiIcon size={14} />
              </span>
            </div>
            <p className="mt-1.5 text-2xl font-bold text-text-primary">{kpi.value.toLocaleString()}</p>
            <p className="mt-1 text-xs text-text-secondary">{kpi.helper}</p>
            <div className="mt-2.5 flex h-6 items-end gap-1">
              {kpi.sparkline.map((point, index) => (
                <span
                  key={`${kpi.key}-${index}`}
                  className="w-1.5 rounded-sm bg-primary/70"
                  style={{ height: `${Math.max(8, point * 6)}px` }}
                />
              ))}
            </div>
          </button>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[14rem]">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-secondary" />
          <Input
            type="text"
            placeholder="Search investor, ID, country, solicitor..."
            className="pl-9"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
          />
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            className="gap-2"
            onClick={() => setIsFilterPanelOpen((prev) => !prev)}
          >
            <Filter size={14} />
            Filters
            <ChevronDown size={14} className={isFilterPanelOpen ? 'rotate-180 transition-transform' : 'transition-transform'} />
          </Button>
          <Button variant="outline" size="sm" onClick={clearFilters}>
            Reset
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="gap-2"
            onClick={() => handleExportCsv()}
            disabled={isLoading || !filteredInvestors.length}
          >
            <Download size={14} />
            Export
          </Button>
        </div>
      </div>

      {statusFilterSummary ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-surface px-3 py-2 shadow-sm">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-text-secondary">Showing</span>
            <span className="rounded-md border border-primary/20 bg-primary/10 px-2 py-1 text-xs font-semibold text-primary">
              {statusFilterSummary}
            </span>
            <span className="text-xs text-text-secondary">
              {filteredInvestors.length.toLocaleString()} {filteredInvestors.length === 1 ? 'investor' : 'investors'}
            </span>
          </div>
          <Button variant="ghost" size="sm" className="gap-1.5" onClick={clearDashboardStatusFilter}>
            <X size={14} />
            Clear
          </Button>
        </div>
      ) : null}

      {isFilterPanelOpen ? (
        <Card className="p-5 origin-top animate-in fade-in-0 slide-in-from-top-2 duration-300 ease-out">
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-6">
              <label className="space-y-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-text-secondary">Status</span>
              <select
                value={lifecycleFilter}
                onChange={(event) => setLifecycleFilter(event.target.value as 'ALL' | LifecycleKey)}
                className="h-10 w-full rounded-lg border border-border bg-surface px-3 text-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              >
                <option value="ALL">All statuses</option>
                {LIFECYCLE_ORDER.map((key) => (
                  <option key={key} value={key}>
                    {LIFECYCLE_META[key].label}
                  </option>
                ))}
              </select>
            </label>

              <label className="space-y-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-text-secondary">Solicitor</span>
              <select
                value={solicitorFilter}
                onChange={(event) => setSolicitorFilter(event.target.value)}
                className="h-10 w-full rounded-lg border border-border bg-surface px-3 text-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              >
                <option value="ALL">All solicitors</option>
                <option value="UNASSIGNED">Unassigned</option>
                {solicitors.map((solicitor) => (
                  <option key={solicitor.id} value={solicitor.id}>
                    {solicitor.email}
                  </option>
                ))}
              </select>
            </label>

              <label className="space-y-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-text-secondary">Activity From</span>
              <Input type="date" value={dateFrom} onChange={(event) => setDateFrom(event.target.value)} />
            </label>

              <label className="space-y-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-text-secondary">Stuck More Than</span>
              <Input
                type="number"
                placeholder="7"
                min={0}
                value={stuckDays}
                onChange={(event) => setStuckDays(event.target.value)}
              />
            </label>

              <label className="space-y-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-text-secondary">Activity To</span>
              <Input type="date" value={dateTo} onChange={(event) => setDateTo(event.target.value)} />
            </label>
 
            <label className="space-y-1">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-text-secondary">Created By</span>
              <select
                value={creatorFilter}
                onChange={(event) => setCreatorFilter(event.target.value)}
                className="h-10 w-full rounded-lg border border-border bg-surface px-3 text-sm text-text-primary focus:outline-none focus:ring-2 focus:ring-primary/20"
              >
                <option value="ALL">All Creators</option>
                <option value="ME">Only Me</option>
              </select>
            </label>
          </div>
        </Card>
      ) : null}

      <Card className="overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-surface-muted/25 px-4 py-3">
          <div className="flex items-center gap-3">
            <span className="text-sm font-semibold text-text-primary">
              {filteredInvestors.length} investors
            </span>
            {canSelectInvestors ? (
              <span className="text-xs text-text-secondary">
                {selectedCount} selected
              </span>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {canBulkAssignSolicitor ? (
              <>
                <select
                  value={bulkSolicitorId}
                  onChange={(event) => setBulkSolicitorId(event.target.value)}
                  className="h-9 min-w-[14rem] rounded-lg border border-border bg-surface px-3 text-xs text-text-primary focus:outline-none focus:ring-2 focus:ring-primary/20 disabled:opacity-60"
                >
                  <option value="">Assign solicitor...</option>
                  <option value="UNASSIGNED">Unassign solicitor</option>
                  {solicitors.map((solicitor) => (
                    <option key={solicitor.id} value={solicitor.id}>
                      {solicitor.email}
                    </option>
                  ))}
                </select>

                <Button
                  variant="outline"
                  size="sm"
                  className="gap-2"
                  onClick={handleBulkAssign}
                  disabled={!selectedCount || bulkAssignMutation.isPending}
                >
                  <UserCheck size={14} />
                  Bulk Assign
                </Button>
              </>
            ) : null}

            {canSendReminder ? (
              <Button
                variant="outline"
                size="sm"
                className="gap-2"
                onClick={handleBulkReminder}
                disabled={!selectedCount || bulkReminderMutation.isPending}
              >
                <Mail size={14} />
                {bulkReminderMutation.isPending ? 'Sending...' : 'Send Reminder'}
              </Button>
            ) : null}

            {canSelectInvestors ? (
              <Button
                variant="outline"
                size="sm"
                className="gap-2"
                onClick={() => handleExportCsv(selectedInvestors)}
                disabled={!selectedCount}
              >
                <Download size={14} />
                Export Selected
              </Button>
            ) : null}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-[1080px] w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-border bg-surface-muted/25">
                {canSelectInvestors ? (
                  <th className="px-4 py-3">
                    <input
                      type="checkbox"
                      checked={allVisibleSelected}
                      onChange={handleToggleSelectAllVisible}
                      className="h-4 w-4 rounded border-border"
                      aria-label="Select all visible investors"
                    />
                  </th>
                ) : null}
                <th className="px-4 py-3 text-[11px] font-semibold uppercase tracking-wider text-text-secondary text-left">Investor</th>
                <th className="px-4 py-3 text-[11px] font-semibold uppercase tracking-wider text-text-secondary text-left">Creator</th>
                <th className="px-4 py-3 text-[11px] font-semibold uppercase tracking-wider text-text-secondary text-left">Status</th>
                <th className="px-4 py-3 text-[11px] font-semibold uppercase tracking-wider text-text-secondary text-left">Invitation</th>
                <th className="px-4 py-3 text-[11px] font-semibold uppercase tracking-wider text-text-secondary text-left">KYC / Risk</th>
                <th className="px-4 py-3 text-[11px] font-semibold uppercase tracking-wider text-text-secondary text-left">Solicitor</th>
                <th className="px-4 py-3 text-[11px] font-semibold uppercase tracking-wider text-text-secondary text-left">Aging</th>
                {canUseRowActions ? (
                  <th className="px-4 py-3 text-[11px] font-semibold uppercase tracking-wider text-text-secondary">Actions</th>
                ) : null}
              </tr>
            </thead>
            <tbody className="divide-y divide-border bg-surface">
              {isLoading ? (
                Array.from({ length: 6 }).map((_, idx) => (
                  <tr key={`loading-${idx}`} className="animate-pulse">
                    {canSelectInvestors ? (
                      <td className="px-4 py-4">
                        <div className="h-4 w-4 rounded bg-surface-muted" />
                      </td>
                    ) : null}
                    <td className="px-4 py-4" colSpan={tableColumnCount - (canSelectInvestors ? 1 : 0)}>
                      <div className="h-4 w-2/3 rounded bg-surface-muted" />
                    </td>
                  </tr>
                ))
              ) : filteredInvestors.length === 0 ? (
                <tr>
                  <td colSpan={tableColumnCount} className="px-6 py-12 text-center">
                    <p className="text-sm text-text-secondary italic">
                      {embeddedBrokerId ? "This broker hasn't onboarded anyone yet" : "No investors match these filters."}
                    </p>
                  </td>
                </tr>
              ) : (
                filteredInvestors.map((investor) => {
                  const StatusIcon = investor.statusIcon;
                  const commitment = formatCurrency(investor.commitmentAmount, investor.currency);
                  const shortId = investor.id.split('-')[0];

                  return (
                    <tr
                      key={investor.id}
                      onClick={() => {
                        if (canOpenInvestorProfile) {
                          navigate(`/app/investors/${investor.id}`);
                        }
                      }}
                      className={`transition-colors hover:bg-primary/5 ${
                        canOpenInvestorProfile ? 'cursor-pointer' : 'cursor-default'
                      }`}
                    >
                      {canSelectInvestors ? (
                        <td
                          className="px-4 py-4 align-top"
                          onClick={(event) => {
                            event.stopPropagation();
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={selectedIds.includes(investor.id)}
                            onChange={() => handleToggleSelection(investor.id)}
                            className="mt-1 h-4 w-4 rounded border-border"
                            aria-label={`Select ${investor.fullName}`}
                          />
                        </td>
                      ) : null}

                      <td className="px-4 py-4 align-top">
                        <div className="flex items-start gap-3">
                          {investor.avatarUrl ? (
                            <img
                              src={investor.avatarUrl}
                              alt={investor.fullName || 'Investor avatar'}
                              className="h-10 w-10 rounded-full border border-border object-cover"
                            />
                          ) : (
                            <div className="flex h-10 w-10 items-center justify-center rounded-full border border-primary/20 bg-primary/10 text-xs font-semibold text-primary">
                              {(investor.fullName || 'I')[0]?.toUpperCase()}
                            </div>
                          )}

                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-text-primary">{investor.fullName}</p>
                            <p className="mt-0.5 truncate text-[11px] text-text-secondary">
                              ID {shortId} · {investor.country}{investor.commitmentAmount ? ` · ${commitment} committed` : ''}
                            </p>
                            <p className="mt-0.5 truncate text-[11px] text-text-secondary">
                              Solicitor: {investor.solicitorEmail}
                            </p>
                          </div>
                        </div>
                      </td>

                      <td className="px-4 py-4 align-top">
                        <div className="flex flex-col gap-0.5">
                          <p className="text-sm font-medium text-text-primary">{investor.creatorName}</p>
                          <p className="text-xs font-normal text-text-secondary">{formatRoleName(investor.invitedBy?.role)}</p>
                        </div>
                      </td>

                      <td className="px-4 py-4 align-top">
                        <div className="flex flex-col gap-1">
                          <div
                            className={`inline-flex items-center w-fit gap-1.5 rounded-md border px-2.5 py-0.5 text-xs font-medium ${investor.statusClassName}`}
                          >
                            <StatusIcon size={13} strokeWidth={2} />
                            <span>{investor.lifecycleLabel}</span>
                          </div>
                          {investor.statusLabel && investor.statusLabel.toLowerCase() !== investor.lifecycleLabel.toLowerCase() ? (
                            <span className="text-[11px] font-normal text-text-secondary ml-0.5">
                              {investor.statusLabel}
                            </span>
                          ) : null}
                        </div>
                      </td>

                      <td className="px-4 py-4 align-top">
                        <InvitationDeliveryBadge delivery={getInvitationDelivery(investor.metadata)} />
                      </td>

                      <td className="px-4 py-4 align-top">
                        <p className="text-sm font-medium text-text-primary">{investor.kycState}</p>
                        <RiskBadge tone={investor.riskTone} label={investor.riskLabel} />
                      </td>

                      <td className="px-4 py-4 align-top">
                        <p className="text-sm text-text-primary">{investor.solicitorEmail}</p>
                        <p className="mt-1 text-[11px] text-text-secondary">
                          {investor.assignedSolicitorId ? 'Assigned' : 'Needs assignment'}
                        </p>
                      </td>

                      <td className="px-4 py-4 align-top">
                        <p className="text-sm font-medium text-text-primary">{investor.lastActivityLabel}</p>
                        <p className="mt-1 text-[11px] text-text-secondary">{investor.agingLabel}</p>
                        <p className="mt-1 text-[11px] text-text-secondary">
                          Updated {investor.lastActivityIso ? formatDateSafe(investor.lastActivityIso) : 'N/A'}
                        </p>
                      </td>

                      {canUseRowActions ? (
                        <td
                          className="px-4 py-4 align-top"
                          onClick={(event) => {
                            event.stopPropagation();
                          }}
                        >
                          <DropdownMenu.Root>
                            <DropdownMenu.Trigger asChild>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-8 w-8 rounded-md border border-transparent text-text-secondary hover:border-border hover:bg-surface-muted/60 hover:text-text-primary"
                              >
                                <MoreHorizontal size={16} />
                              </Button>
                            </DropdownMenu.Trigger>

                            <DropdownMenu.Portal>
                              <DropdownMenu.Content className="z-[200] min-w-[160px] rounded-lg border border-border bg-surface p-1 animate-in fade-in zoom-in-95 duration-200">
                                {canMessageInvestor ? (
                                  <DropdownMenu.Item
                                    onClick={() => openPocketChat(investor.id)}
                                    className="flex items-center rounded-md px-3 py-2 text-sm text-text-primary outline-none cursor-pointer transition-colors hover:bg-surface-muted"
                                  >
                                    Message
                                  </DropdownMenu.Item>
                                ) : null}
                                {canEditInvestor ? (
                                  <DropdownMenu.Item
                                    onClick={() => handleEditInvestor(investor)}
                                    className="flex items-center rounded-md px-3 py-2 text-sm text-text-primary outline-none cursor-pointer transition-colors hover:bg-surface-muted"
                                  >
                                    Edit
                                  </DropdownMenu.Item>
                                ) : null}
                                {canRetryInvitation ? (
                                  <DropdownMenu.Item
                                    onClick={() => handleResendInvitation(investor)}
                                    className="flex items-center rounded-md px-3 py-2 text-sm text-text-primary outline-none cursor-pointer transition-colors hover:bg-surface-muted"
                                  >
                                    Retry invite
                                  </DropdownMenu.Item>
                                ) : null}
                                {canOpenInvestorProfile ? (
                                  <DropdownMenu.Item
                                    onClick={() => navigate(`/app/investors/${investor.id}`)}
                                    className="flex items-center rounded-md px-3 py-2 text-sm text-text-primary outline-none cursor-pointer transition-colors hover:bg-surface-muted"
                                  >
                                    Open
                                  </DropdownMenu.Item>
                                ) : null}
                                {canDeleteInvestor ? (
                                  <DropdownMenu.Item
                                    onClick={() => handleDeleteInvestor(investor)}
                                    className="flex items-center gap-2 rounded-md px-3 py-2 text-sm text-danger outline-none cursor-pointer transition-colors hover:bg-danger/10"
                                  >
                                    <Trash2 size={14} />
                                    Delete permanently
                                  </DropdownMenu.Item>
                                ) : null}
                              </DropdownMenu.Content>
                            </DropdownMenu.Portal>
                          </DropdownMenu.Root>
                        </td>
                      ) : null}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {isCreateDialogLoaded ? (
        <Suspense fallback={null}>
          <CreateInvestorDialog
            open={isCreateDialogOpen}
            onOpenChange={setIsCreateDialogOpen}
            solicitors={solicitors}
          />
          <CreateInvestorDialog
            open={isEditDialogOpen}
            onOpenChange={(open) => {
              setIsEditDialogOpen(open);
              if (!open) {
                setEditingInvestor(null);
              }
            }}
            solicitors={solicitors}
            mode="edit"
            investor={editingInvestor}
          />
        </Suspense>
      ) : null}

      <ConfirmDialog
        open={Boolean(retryInvestor)}
        title="Retry invitation email"
        description={
          retryInvestor
            ? `Send a fresh invitation to ${retryInvestor.user?.email || retryInvestor.fullName}. This creates a new setup link, so any older invitation email will no longer work.`
            : 'Send a fresh invitation email. This creates a new setup link.'
        }
        confirmLabel={resendInvitationMutation.isPending ? 'Sending...' : 'Retry invite'}
        onConfirm={confirmResendInvitation}
        onCancel={() => setRetryInvestor(null)}
      />

      <ConfirmDialog
        open={Boolean(investorToDelete)}
        title="Delete investor permanently"
        description={
          investorToDelete?.hasSignedDocuments
            ? `${investorToDelete.fullName || investorToDelete.user?.email || 'This investor'} has signed document activity. Deleting this investor permanently removes their account, onboarding record, signature tracking, messages, documents, payments, and portal access. This cannot be undone.`
            : investorToDelete
              ? `Delete ${investorToDelete.fullName || investorToDelete.user?.email || 'this investor'} permanently? This removes their account, onboarding record, messages, documents, payments, and portal access. This cannot be undone.`
              : 'Delete this investor permanently?'
        }
        confirmLabel={deleteInvestorMutation.isPending ? 'Deleting...' : 'Delete investor'}
        destructive
        typeToConfirm={investorToDelete?.hasSignedDocuments ? 'DELETE' : undefined}
        onConfirm={() => {
          if (investorToDelete) {
            deleteInvestorMutation.mutate(investorToDelete.id);
          }
        }}
        onCancel={() => {
          if (!deleteInvestorMutation.isPending) {
            setInvestorToDelete(null);
          }
        }}
      />
    </div>
  );
}

function mapStatusToLifecycle(status: string): LifecycleKey {
  if (status === 'BLOCKED') return 'BLOCKED';

  if (['ADMIN_FUNDS_CONFIRMED', 'COMPLETED', 'ACTIVE'].includes(status)) {
    return 'ONBOARDED';
  }

  if (['AWAITING_PAYMENT_CONFIRMATION', 'SUBSCRIPTION_CONFIRMED_BY_SOLICITOR'].includes(status)) {
    return 'AWAITING_PAYMENT';
  }

  if (
    [
      'ONBOARDING_INITIATED',
      'ENGAGEMENT_SIGNED',
      'KYC_APPROVED',
    ].includes(status)
  ) {
    return 'AWAITING_SIGNATURE';
  }

  if (status === 'KYC_PENDING' || status === 'SUBSCRIPTION_COMPLETED_AWAITING_CONFIRMATION') {
    return 'NEEDS_REVIEW';
  }

  return 'NEEDS_REVIEW';
}

function getMetadataValue(metadata: Record<string, unknown>, keys: string[]) {
  for (const key of keys) {
    if (Object.prototype.hasOwnProperty.call(metadata, key)) {
      return metadata[key];
    }
  }
  return undefined;
}

function getNumberFromMetadata(metadata: Record<string, unknown>, keys: string[]) {
  const raw = getMetadataValue(metadata, keys);
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'string') {
    const parsed = Number(raw.replace(/[^0-9.-]/g, ''));
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function readMetadataString(metadata: Record<string, unknown> | null | undefined, key: string) {
  const value = metadata?.[key];
  return typeof value === 'string' && value.trim().length > 0 ? value : '';
}

function isAdminActionRequiredInvestor(investor: InvestorRow) {
  const metadata = investor.metadata && typeof investor.metadata === 'object' ? investor.metadata : null;
  const hasFinalApprovalArtifacts =
    Boolean(readMetadataString(metadata, 'ddReportUploadedAt')) &&
    Boolean(readMetadataString(metadata, 'ddReportDocumentId')) &&
    Boolean(readMetadataString(metadata, 'kycSolicitorApprovedAt'));

  if (investor.status === 'KYC_PENDING') {
    return hasFinalApprovalArtifacts;
  }

  return [
    'KYC_APPROVED',
    'SUBSCRIPTION_COMPLETED_AWAITING_CONFIRMATION',
    'SOLICITOR_FUNDS_TRANSFERRED',
    'ADMIN_FUNDS_CONFIRMED',
  ].includes(investor.status);
}

function normalizeRisk(raw: unknown) {
  if (typeof raw === 'boolean') {
    return raw
      ? { riskLabel: 'Flagged', riskTone: 'danger' as const }
      : { riskLabel: 'Normal', riskTone: 'neutral' as const };
  }

  const cleaned = String(raw || '').trim().toLowerCase();
  if (!cleaned) return { riskLabel: 'Not flagged', riskTone: 'neutral' as const };

  if (cleaned.includes('high') || cleaned.includes('critical') || cleaned.includes('blocked')) {
    return { riskLabel: 'High Risk', riskTone: 'danger' as const };
  }

  if (cleaned.includes('review') || cleaned.includes('medium') || cleaned.includes('watch')) {
    return { riskLabel: 'Needs Review', riskTone: 'warning' as const };
  }

  return { riskLabel: String(raw), riskTone: 'neutral' as const };
}

function normalizeKycState(raw: unknown, status: string, metadata?: any) {
  const cleaned = String(raw || '').trim();
  if (cleaned && cleaned !== 'Pending' && cleaned !== 'Approved') return cleaned;

  if (['KYC_APPROVED', 'SUBSCRIPTION_COMPLETED_AWAITING_CONFIRMATION', 'SUBSCRIPTION_CONFIRMED_BY_SOLICITOR', 'ADMIN_FUNDS_CONFIRMED', 'COMPLETED'].includes(status)) return 'Approved';
  
  // Check external KYC metadata
  if (metadata?.kycSolicitorApprovedAt) return 'Solicitor Approved';
  if (metadata?.kycReceivedAt) return 'Pack Received';

  if (['KYC_REQUESTED', 'KYC_SUBMITTED', 'KYC_APPROVED_BY_SOLICITOR'].includes(status)) return 'In Review';
  return 'Pending';
}

function parseCountryFromAddress(address: string) {
  const chunks = address
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);

  return chunks[chunks.length - 1] || '';
}

function formatCurrency(value: number | null, currency = 'GBP') {
  if (value === null || !Number.isFinite(value)) return '-';

  try {
    return new Intl.NumberFormat('en-GB', {
      style: 'currency',
      currency,
      maximumFractionDigits: 0,
    }).format(value);
  } catch {
    return new Intl.NumberFormat('en-GB', {
      style: 'currency',
      currency: 'GBP',
      maximumFractionDigits: 0,
    }).format(value);
  }
}

function toIso(value?: string) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString();
}

function formatDateSafe(value?: string | null) {
  if (!value) return 'N/A';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'N/A';
  return date.toLocaleDateString();
}

function formatInvestorReference(id: string) {
  return id.split('-')[0] || id;
}

function formatRelativeTime(value?: string | null) {
  if (!value) return 'N/A';

  const date = new Date(value).getTime();
  if (!Number.isFinite(date)) return 'N/A';

  const diffSeconds = Math.max(0, Math.floor((Date.now() - date) / 1000));
  if (diffSeconds < 60) return 'just now';
  if (diffSeconds < 3600) return `${Math.floor(diffSeconds / 60)}m ago`;
  if (diffSeconds < 86400) return `${Math.floor(diffSeconds / 3600)}h ago`;
  return `${Math.floor(diffSeconds / 86400)}d ago`;
}

function getDaysSince(value?: string | null) {
  if (!value) return null;
  const ts = new Date(value).getTime();
  if (!Number.isFinite(ts)) return null;
  return Math.max(0, Math.floor((Date.now() - ts) / (1000 * 60 * 60 * 24)));
}

function formatAgingLabel(value?: string | null) {
  const days = getDaysSince(value);
  if (days === null) return 'Stage aging unavailable';
  return `Aging: ${days} day${days === 1 ? '' : 's'} in stage`;
}

function toNumber(value: string) {
  if (!value.trim()) return NaN;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : NaN;
}

function buildSparkline(investors: EnrichedInvestor[], lifecycle?: LifecycleKey, staleOnlyDays?: number) {
  const now = Date.now();
  const week = 1000 * 60 * 60 * 24 * 7;
  const buckets = [0, 0, 0, 0, 0, 0];

  investors.forEach((investor) => {
    if (lifecycle && investor.lifecycle !== lifecycle) return;
    if (staleOnlyDays && (investor.agingDays || 0) <= staleOnlyDays) return;
    if (!investor.lastActivityIso) return;

    const ageWeeks = Math.floor((now - new Date(investor.lastActivityIso).getTime()) / week);
    if (ageWeeks < 0 || ageWeeks >= buckets.length) return;
    const index = buckets.length - 1 - ageWeeks;
    buckets[index] += 1;
  });

  return buckets;
}

function buildTrendLabel(investors: EnrichedInvestor[], lifecycle?: LifecycleKey) {
  const now = Date.now();
  const days30 = 1000 * 60 * 60 * 24 * 30;

  let current = 0;
  let previous = 0;

  investors.forEach((investor) => {
    if (lifecycle && investor.lifecycle !== lifecycle) return;
    if (!investor.lastActivityIso) return;

    const age = now - new Date(investor.lastActivityIso).getTime();
    if (age <= days30) current += 1;
    if (age > days30 && age <= days30 * 2) previous += 1;
  });

  if (previous === 0 && current === 0) return 'No movement in 60 days';
  if (previous === 0 && current > 0) return '+100% vs prior 30d';

  const pct = Math.round(((current - previous) / previous) * 100);
  const sign = pct > 0 ? '+' : '';
  return `${sign}${pct}% vs prior 30d`;
}

function RiskBadge({ tone, label }: { tone: 'danger' | 'warning' | 'neutral'; label: string }) {
  const classes =
    tone === 'danger'
      ? 'bg-danger/10 text-danger border-danger/30'
      : tone === 'warning'
        ? 'bg-warning/10 text-warning border-warning/30'
        : 'bg-surface-muted text-text-secondary border-border';

  const Icon = tone === 'danger' ? AlertTriangle : tone === 'warning' ? Clock3 : CheckCircle2;

  return (
    <span className={`mt-1 inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${classes}`}>
      <Icon size={11} />
      {label}
    </span>
  );
}
