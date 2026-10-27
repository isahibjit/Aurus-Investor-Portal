import { useMemo } from 'react';
import type { LucideIcon } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';
import api from '../../lib/api';
import { 
  Users, 
  Clock, 
  FileCheck, 
  TrendingUp,
  ShieldCheck,
  FileSignature,
  ArrowUpRight,
} from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { PageHeader } from '../../components/layout/PageHeader';
import { ActionPanel } from '../../components/ui/ActionPanel';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { useAuth } from '../../contexts/AuthContext';

type InvestorQueueRow = {
  id: string;
  fullName: string;
  status: string;
  createdAt?: string;
  statusUpdatedAt?: string;
  metadata?: Record<string, unknown> | null;
  assignedSolicitor?: { id: string; email: string } | null;
  user?: { email?: string | null } | null;
};

type AdminActionKind =
  | 'FINAL_APPROVAL'
  | 'SUBSCRIPTION_AWAITING_INVESTOR'
  | 'SUBSCRIPTION_REVIEW'
  | 'FINAL_FUNDS_VERIFICATION'
  | 'SHARE_CERTIFICATE_ISSUANCE';

type DashboardAuditEvent = {
  id: string;
  action: string;
  actor: string;
  createdAt: string;
  entityType?: string | null;
  entityId?: string | null;
};

type AuditLogResponse = {
  events: DashboardAuditEvent[];
};

const PIPELINE_META_KEYS = {
  commitment: ['totalInvestment', 'commitmentAmount', 'committedAmount', 'amountCommitted', 'investmentAmount', 'commitment', 'amount'],
};

export default function AdminDashboard() {
  const navigate = useNavigate();
  const { user } = useAuth();

  const { data: investors = [] } = useQuery<InvestorQueueRow[]>({
    queryKey: ['investors-all'],
    queryFn: async () => {
       const res = await api.get('/investors');
       return Array.isArray(res.data) ? res.data : [];
    }
  });

  const { data: auditResponse } = useQuery<AuditLogResponse>({
    queryKey: ['super-admin-dashboard-audit'],
    enabled: user?.role === 'SUPER_ADMIN',
    queryFn: async () => {
      const res = await api.get('/users/audit-logs', { params: { limit: 5 } });
      return res.data as AuditLogResponse;
    },
  });

  const adminActionInvestors = useMemo(
    () => investors.filter((i) => getAdminActionKind(i) !== null),
    [investors],
  );

  const workQueueRows = useMemo(
    () =>
      [...adminActionInvestors]
        .sort(
          (a, b) =>
            getQueueAgeDays(getAwaitingSince(b)) -
            getQueueAgeDays(getAwaitingSince(a)),
        )
        .slice(0, 8),
    [adminActionInvestors],
  );

  const pendingCount = adminActionInvestors.length;
  const overSlaCount = adminActionInvestors.filter(
    (i) => getQueueAgeDays(getAwaitingSince(i)) >= 3,
  ).length;
  const unassignedCount = adminActionInvestors.filter(
    (i) => !i.assignedSolicitor?.email,
  ).length;

  const kpis = [
    {
      label: 'Total active investors',
      value: investors.length,
      icon: Users,
      iconBg: 'bg-rose-500',
      onClick: () => navigate('/app/investors'),
    },
    {
      label: 'Administrator Action Required',
      value: pendingCount,
      icon: Clock,
      iconBg: 'bg-amber-500',
      onClick: () => navigate('/app/investors?dashboardFilter=ADMIN_ACTION_REQUIRED&status=KYC_PENDING,KYC_APPROVED,SUBSCRIPTION_COMPLETED_AWAITING_CONFIRMATION,SOLICITOR_FUNDS_TRANSFERRED,ADMIN_FUNDS_CONFIRMED'),
    },
    {
      label: 'Engagement Signed',
      value: investors.filter((i) => i.status === 'ENGAGEMENT_SIGNED').length,
      icon: FileSignature,
      iconBg: 'bg-blue-500',
      onClick: () => navigate('/app/investors?status=ENGAGEMENT_SIGNED'),
    },
    {
      label: 'Fully Completed',
      value: investors.filter((i) => i.status === 'COMPLETED').length,
      icon: FileCheck,
      iconBg: 'bg-emerald-500',
      onClick: () => navigate('/app/investors?status=COMPLETED'),
    },
  ];

  const recentAudit = auditResponse?.events ?? [];
  const assetPipeline = useMemo(() => getAssetPipelineSummary(investors), [investors]);

  return (
    <div className="space-y-8 w-full animate-in fade-in duration-500">
      <PageHeader 
        title="Administrator Overview" 
        breadcrumbs={[]}
      />

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        {kpis.map((kpi) => (
          <AdminMetricCard key={kpi.label} {...kpi} />
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
         <div className="lg:col-span-8 space-y-8">
            <section className="space-y-6">
               <div className="flex items-center justify-between">
                  <div>
                    <h2 className="text-lg font-bold text-text-primary">Administrator Action Queue</h2>
                    <p className="text-xs text-text-secondary mt-0.5">Loads investors whose next required task is with the administrator.</p>
                  </div>
                  <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold border ${
                    pendingCount > 0
                      ? 'bg-amber-500/10 border-amber-500/30 text-amber-600'
                      : 'bg-success/10 border-success/30 text-success'
                  }`}>
                    {pendingCount > 0 ? `${pendingCount} Pending` : 'All Clear'}
                  </span>
               </div>

               <Card className="overflow-hidden border-border bg-surface shadow-sm">
                 <div className="grid grid-cols-1 gap-3 border-b border-border bg-surface-muted/20 px-4 py-3 md:grid-cols-3">
                   <QueueStat label="Awaiting Action" value={pendingCount} tone="neutral" />
                   <QueueStat label="Over SLA (3d+)" value={overSlaCount} tone="danger" />
                   <QueueStat label="Unassigned Solicitor" value={unassignedCount} tone="warning" />
                 </div>

                 <div className="overflow-x-auto">
                   <table className="min-w-[980px] w-full border-collapse text-left">
                     <thead>
                       <tr className="border-b border-border bg-surface-muted/40">
                         <th className="px-5 py-3 text-[11px] font-semibold uppercase tracking-wider text-text-secondary">Investor</th>
                         <th className="px-5 py-3 text-[11px] font-semibold uppercase tracking-wider text-text-secondary">Assigned Solicitor</th>
                         <th className="px-5 py-3 text-[11px] font-semibold uppercase tracking-wider text-text-secondary">Awaiting Since</th>
                         <th className="px-5 py-3 text-[11px] font-semibold uppercase tracking-wider text-text-secondary">Waiting</th>
                         <th className="px-5 py-3 text-[11px] font-semibold uppercase tracking-wider text-text-secondary">Priority</th>
                         <th className="px-5 py-3 text-[11px] font-semibold uppercase tracking-wider text-text-secondary text-right">Action</th>
                       </tr>
                     </thead>
                     <tbody className="divide-y divide-border">
                       {workQueueRows.length === 0 ? (
                         <tr>
                           <td colSpan={6} className="px-6 py-14 text-center">
                             <div className="flex flex-col items-center gap-2">
                               <FileCheck size={28} className="text-success opacity-60" />
                               <p className="text-sm font-medium text-text-secondary opacity-70">
                                 No investors currently require administrator action.
                               </p>
                             </div>
                           </td>
                         </tr>
                       ) : (
                         workQueueRows.map((investor) => {
                           const actionKind = getAdminActionKind(investor);
                           if (!actionKind) {
                             return null;
                           }
                           const awaitingSince = getAwaitingSince(investor);
                           const queueAgeDays = getQueueAgeDays(awaitingSince);
                           const priority = getQueuePriority(queueAgeDays);
                           const actionConfig = getAdminActionConfig(actionKind);

                           return (
                             <tr key={investor.id} className="transition-colors hover:bg-surface-muted/25">
                               <td className="px-5 py-4 align-middle">
                                 <div className="flex items-center gap-3">
                                   <div className="flex h-9 w-9 items-center justify-center rounded-full border border-primary/15 bg-primary/10 text-xs font-bold text-primary">
                                     {getInitials(investor.fullName)}
                                   </div>
                                   <div className="min-w-0">
                                     <p className="truncate text-sm font-semibold text-text-primary">{investor.fullName}</p>
                                     <p className="truncate text-xs text-text-secondary">{investor.user?.email || 'No email available'}</p>
                                   </div>
                                 </div>
                               </td>
                               <td className="px-5 py-4 align-middle">
                                 {investor.assignedSolicitor?.email ? (
                                   <p className="text-sm font-medium text-text-primary">{investor.assignedSolicitor.email}</p>
                                 ) : (
                                   <span className="inline-flex rounded-md border border-warning/40 bg-warning/10 px-2 py-1 text-xs font-semibold text-warning">
                                     Unassigned
                                   </span>
                                 )}
                               </td>
                               <td className="px-5 py-4 align-middle">
                                 <p className="text-sm text-text-primary">{formatDateTime(awaitingSince)}</p>
                                 <p className="mt-0.5 text-xs text-text-secondary">{formatRelativeAge(queueAgeDays)}</p>
                               </td>
                               <td className="px-5 py-4 align-middle">
                                 <p className="text-sm font-semibold text-text-primary">{formatQueueAge(queueAgeDays)}</p>
                               </td>
                               <td className="px-5 py-4 align-middle">
                                 <div className="flex flex-col gap-1">
                                   <span className={`inline-flex items-center w-fit rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${actionConfig.badgeClassName}`}>
                                     {actionConfig.badgeLabel}
                                   </span>
                                   <span className={`inline-flex rounded-md border px-2.5 py-1 text-xs font-semibold ${priority.className}`}>
                                     {priority.label}
                                   </span>
                                 </div>
                               </td>
                               <td className="px-5 py-4 align-middle text-right">
                                 <Button
                                   variant="primary"
                                   size="sm"
                                   className="gap-1.5"
                                   onClick={() => navigate(`/app/investors/${investor.id}`)}
                                 >
                                   {actionConfig.ctaLabel}
                                   <ArrowUpRight size={14} />
                                 </Button>
                               </td>
                             </tr>
                           );
                         })
                       )}
                     </tbody>
                   </table>
                 </div>
               </Card>
            </section>

            <ActionPanel 
               title="Financial Year Report Ready"
               description="The annual performance summary for FY2025 is now ready for global distribution. Review and publish to the Reports folder for all investors."
               ctaLabel="Review Report"
               onCtaClick={() => navigate('/app/reports?reportType=ANNUAL&year=FY2025')}
               status="info"
               helperText="Publication will be logged in the global audit trail."
            />
         </div>


         <aside className="lg:col-span-4 space-y-6">
            <Card className="p-6 bg-surface-muted border-none">
               <h3 className="text-sm font-bold mb-6 flex items-center gap-2 text-text-primary">
                 <ShieldCheck size={18} className="text-primary" />
                 {user?.role === 'SUPER_ADMIN' ? 'Recent Audit Trail' : 'Audit Access'}
               </h3>
               <div className="space-y-6">
                  {user?.role === 'SUPER_ADMIN' ? (
                    recentAudit.length > 0 ? (
                      recentAudit.map((log) => (
                        <div key={log.id} className="flex gap-3">
                           <div className="h-2 w-2 rounded-full bg-primary mt-1.5 shrink-0" />
                           <div>
                              <p className="text-xs font-bold text-text-primary">{formatAuditAction(log.action)}</p>
                              <p className="text-xs text-text-secondary mt-0.5">
                                By {log.actor}
                                {log.entityType || log.entityId ? ` on ${[log.entityType, log.entityId].filter(Boolean).join(' ')}` : ''}
                              </p>
                              <p className="text-[10px] text-text-secondary/60 mt-0.5 uppercase tracking-wider">
                                {formatDashboardRelativeTime(log.createdAt)}
                              </p>
                           </div>
                        </div>
                      ))
                    ) : (
                      <p className="text-xs text-text-secondary">No audit activity recorded yet.</p>
                    )
                  ) : (
                    <div className="rounded-lg border border-border bg-surface px-4 py-3">
                      <p className="text-sm font-semibold text-text-primary">Restricted to super admins</p>
                      <p className="mt-1 text-xs leading-relaxed text-text-secondary">
                        Global audit logs are not exposed in the administrator dashboard.
                      </p>
                    </div>
                  )}
               </div>
                {user?.role === 'SUPER_ADMIN' && (
                  <Button
                    variant="ghost"
                    size="sm"
                    className="w-full mt-6 text-text-secondary hover:text-text-primary"
                    onClick={() => navigate('/app/audit-logs')}
                  >
                     View Full Audit Logs
                  </Button>
                )}
            </Card>

            <Card className="p-6 border-primary/20 bg-primary/5">
               <h3 className="text-sm font-bold text-text-primary mb-2 flex items-center gap-2">
                  <TrendingUp size={18} className="text-primary" />
                  Asset Pipeline
               </h3>
               <p className="text-xs text-text-secondary leading-relaxed">
                  {assetPipeline.description}
               </p>
               <div className="mt-4 h-1.5 w-full bg-background rounded-full overflow-hidden">
                  <div className="h-full bg-primary rounded-full transition-all duration-1000" style={{ width: `${assetPipeline.onboardedPercent}%` }} />
               </div>
               <p className="text-xs text-right mt-2 text-primary font-bold">{assetPipeline.progressLabel}</p>
            </Card>
         </aside>
      </div>
    </div>
  );
}

function formatAuditAction(action: string) {
  return action
    .toLowerCase()
    .split('_')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function getAssetPipelineSummary(investors: InvestorQueueRow[]) {
  const committedAmounts = investors
    .map((investor) => {
      const metadata = getInvestorMetadata(investor);
      return metadata ? getNumberFromMetadata(metadata, PIPELINE_META_KEYS.commitment) : null;
    })
    .filter((amount): amount is number => amount !== null && amount > 0);

  const totalCommitted = committedAmounts.reduce((sum, amount) => sum + amount, 0);
  const committedInvestorCount = committedAmounts.length;
  const completedInvestorCount = investors.filter((investor) => investor.status === 'COMPLETED').length;
  const onboardedPercent =
    investors.length > 0 ? Math.round((completedInvestorCount / investors.length) * 100) : 0;

  return {
    onboardedPercent,
    description:
      committedInvestorCount > 0
        ? `${formatCurrencyAmount(totalCommitted)} in recorded commitments across ${formatInvestorCount(committedInvestorCount)}.`
        : 'No recorded investor commitments yet.',
    progressLabel:
      investors.length > 0
        ? `${onboardedPercent}% onboarded (${completedInvestorCount}/${investors.length})`
        : 'No active investor data',
  };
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

function getMetadataValue(metadata: Record<string, unknown>, keys: string[]) {
  for (const key of keys) {
    if (Object.prototype.hasOwnProperty.call(metadata, key)) {
      return metadata[key];
    }
  }
  return undefined;
}

function formatCurrencyAmount(amount: number) {
  return new Intl.NumberFormat('en-GB', {
    style: 'currency',
    currency: 'GBP',
    maximumFractionDigits: 0,
  }).format(amount);
}

function formatInvestorCount(count: number) {
  return `${count.toLocaleString()} investor${count === 1 ? '' : 's'}`;
}

function formatDashboardRelativeTime(value: string) {
  const timestamp = new Date(value).getTime();
  if (!Number.isFinite(timestamp)) return 'Unknown';

  const diffMs = Date.now() - timestamp;
  const minutes = Math.floor(diffMs / (1000 * 60));
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes}m ago`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;

  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

function getAwaitingSince(investor: InvestorQueueRow) {
  const actionKind = getAdminActionKind(investor);
  const metadata = getInvestorMetadata(investor);

  if (actionKind === 'FINAL_APPROVAL') {
    return (
      readMetadataString(metadata, 'adminFinalApprovalRequestedAt') ||
      readMetadataString(metadata, 'kycSolicitorApprovedAt') ||
      readMetadataString(metadata, 'ddReportUploadedAt') ||
      investor.statusUpdatedAt ||
      investor.createdAt ||
      ''
    );
  }

  return investor.statusUpdatedAt || investor.createdAt || '';
}

function getQueueAgeDays(value?: string) {
  if (!value) return 0;
  const timestamp = new Date(value).getTime();
  if (!Number.isFinite(timestamp)) return 0;
  const diffMs = Date.now() - timestamp;
  return Math.max(0, Math.floor(diffMs / (1000 * 60 * 60 * 24)));
}

function formatQueueAge(days: number) {
  if (days <= 0) return 'Today';
  return `${days} day${days === 1 ? '' : 's'}`;
}

function formatRelativeAge(days: number) {
  if (days <= 0) return 'Submitted today';
  if (days === 1) return 'Submitted yesterday';
  return `Submitted ${days} days ago`;
}

function formatDateTime(value?: string) {
  if (!value) return 'N/A';
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return 'N/A';
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

function getQueuePriority(days: number) {
  if (days >= 5) {
    return {
      label: 'High',
      className: 'border-danger/30 bg-danger/10 text-danger',
    };
  }

  if (days >= 2) {
    return {
      label: 'Medium',
      className: 'border-warning/40 bg-warning/10 text-warning',
    };
  }

  return {
    label: 'New',
    className: 'border-primary/30 bg-primary/10 text-primary',
  };
}

function getInitials(name?: string) {
  const safeName = (name || '').trim();
  if (!safeName) return 'NA';

  const parts = safeName.split(/\s+/).filter(Boolean);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0] || ''}${parts[1][0] || ''}`.toUpperCase();
}

function getInvestorMetadata(investor: InvestorQueueRow) {
  return investor.metadata && typeof investor.metadata === 'object'
    ? investor.metadata
    : null;
}

function readMetadataString(
  metadata: Record<string, unknown> | null,
  key: string,
) {
  const value = metadata?.[key];
  return typeof value === 'string' && value.trim().length > 0 ? value : '';
}

function getAdminActionKind(investor: InvestorQueueRow): AdminActionKind | null {
  const metadata = getInvestorMetadata(investor);
  const hasFinalApprovalArtifacts =
    !!readMetadataString(metadata, 'ddReportUploadedAt') &&
    !!readMetadataString(metadata, 'ddReportDocumentId') &&
    !!readMetadataString(metadata, 'kycSolicitorApprovedAt');

  if (investor.status === 'KYC_PENDING' && hasFinalApprovalArtifacts) {
    return 'FINAL_APPROVAL';
  }

  if (investor.status === 'KYC_APPROVED') {
    return 'SUBSCRIPTION_AWAITING_INVESTOR';
  }

  if (investor.status === 'SUBSCRIPTION_COMPLETED_AWAITING_CONFIRMATION') {
    return 'SUBSCRIPTION_REVIEW';
  }

  if (investor.status === 'SOLICITOR_FUNDS_TRANSFERRED') {
    return 'FINAL_FUNDS_VERIFICATION';
  }

  if (investor.status === 'ADMIN_FUNDS_CONFIRMED') {
    return 'SHARE_CERTIFICATE_ISSUANCE';
  }

  return null;
}

function getAdminActionConfig(actionKind: AdminActionKind) {
  if (actionKind === 'FINAL_APPROVAL') {
    return {
      badgeLabel: 'Final Approval',
      badgeClassName: 'border-danger/35 bg-danger/12 text-danger',
      ctaLabel: 'Review KYC',
    };
  }

  if (actionKind === 'SUBSCRIPTION_AWAITING_INVESTOR') {
    return {
      badgeLabel: 'Not Signed By Investor',
      badgeClassName: 'border-amber-200 bg-amber-50 text-amber-700',
      ctaLabel: 'Remind Investor',
    };
  }

  if (actionKind === 'SUBSCRIPTION_REVIEW') {
    return {
      badgeLabel: 'Sign Document',
      badgeClassName: 'border-primary/35 bg-primary/12 text-primary',
      ctaLabel: 'Countersign Document',
    };
  }

  if (actionKind === 'FINAL_FUNDS_VERIFICATION') {
    return {
      badgeLabel: 'Final Verification',
      badgeClassName: 'border-warning/35 bg-warning/12 text-warning',
      ctaLabel: 'Confirm Funds',
    };
  }

  if (actionKind === 'SHARE_CERTIFICATE_ISSUANCE') {
    return {
      badgeLabel: 'Share Issuance',
      badgeClassName: 'border-success/35 bg-success/12 text-success',
      ctaLabel: 'Issue Certificate',
    };
  }

  return {
    badgeLabel: 'Unknown Action',
    badgeClassName: 'border-border bg-surface-muted text-text-secondary',
    ctaLabel: 'View Details',
  };
}

function QueueStat({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: 'neutral' | 'warning' | 'danger';
}) {
  const toneClass =
    tone === 'danger'
      ? 'border-danger/20 bg-danger/5 text-danger'
      : tone === 'warning'
        ? 'border-warning/30 bg-warning/5 text-warning'
        : 'border-border bg-surface text-text-primary';

  return (
    <div className={`rounded-lg border px-3 py-2 ${toneClass}`}>
      <p className="text-[11px] font-semibold uppercase tracking-wide opacity-80">{label}</p>
      <p className="mt-1 text-lg font-bold leading-none tabular-nums">{value.toLocaleString()}</p>
    </div>
  );
}

function AdminMetricCard({
  label,
  value,
  icon: Icon,
  iconBg,
  onClick,
}: {
  label: string;
  value: number;
  icon: LucideIcon;
  iconBg: string;
  onClick: () => void;
}) {
  return (
    <Card
      className="card-hover relative cursor-pointer overflow-hidden border-border bg-surface p-5 md:p-6 shadow-sm transition-all duration-200 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/20 focus-visible:ring-offset-2"
      role="button"
      tabIndex={0}
      onClick={onClick}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onClick();
        }
      }}
      aria-label={`View investors filtered by ${label}`}
    >
      <div className={`absolute inset-y-0 left-0 w-1 ${iconBg}`} />
      <div className="flex items-start justify-between gap-4 pl-2">
        <div className="min-w-0">
          <p className="text-base font-medium text-text-secondary">{label}</p>
          <p className="mt-2 text-4xl font-semibold tracking-tight leading-none text-text-primary tabular-nums">
            {value.toLocaleString()}
          </p>
        </div>
        <div
          className={`h-10 w-10 rounded-lg text-white flex items-center justify-center shrink-0 ${iconBg} shadow-sm`}
        >
          <Icon size={18} />
        </div>
      </div>
    </Card>
  );
}
