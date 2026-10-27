import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  BarChart3,
  Clock3,
  Filter,
  ShieldCheck,
  Sparkles,
  TimerReset,
  UserPlus2,
  Users,
} from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import api from '../../lib/api';
import { PageHeader } from '../../components/layout/PageHeader';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { StatusPill } from '../../components/ui/StatusPill';
import { cn } from '../../lib/utils';

type TimeRange = '7d' | '30d' | 'all';

type Investor = {
  id: string;
  fullName: string;
  status: string;
  statusUpdatedAt?: string;
  createdAt?: string;
};

const PIPELINE_GROUPS = [
  {
    label: 'Invited',
    statuses: ['ONBOARDING_INITIATED'],
    color: 'bg-sky-500',
    softColor: 'bg-sky-500/15',
    textColor: 'text-sky-600 dark:text-sky-300',
  },
  {
    label: 'Engagement',
    statuses: ['ENGAGEMENT_SIGNED', 'AWAITING_PAYMENT_CONFIRMATION'],
    color: 'bg-indigo-500',
    softColor: 'bg-indigo-500/15',
    textColor: 'text-indigo-600 dark:text-indigo-300',
  },
  {
    label: 'KYC',
    statuses: ['KYC_REQUESTED', 'KYC_SUBMITTED', 'KYC_APPROVED_BY_SOLICITOR'],
    color: 'bg-amber-500',
    softColor: 'bg-amber-500/15',
    textColor: 'text-amber-700 dark:text-amber-300',
  },
  {
    label: 'Subscription',
    statuses: ['KYC_APPROVED', 'SUBSCRIPTION_COMPLETED_AWAITING_CONFIRMATION', 'SUBSCRIPTION_CONFIRMED_BY_SOLICITOR'],
    color: 'bg-violet-500',
    softColor: 'bg-violet-500/15',
    textColor: 'text-violet-600 dark:text-violet-300',
  },
  {
    label: 'Complete',
    statuses: ['ADMIN_FUNDS_CONFIRMED', 'COMPLETED'],
    color: 'bg-emerald-500',
    softColor: 'bg-emerald-500/15',
    textColor: 'text-emerald-700 dark:text-emerald-300',
  },
];

const RANGE_META: Record<TimeRange, { label: string; days: number | null }> = {
  '7d': { label: 'Last 7 days', days: 7 },
  '30d': { label: 'Last 30 days', days: 30 },
  all: { label: 'All time', days: null },
};

const DAY_MS = 24 * 60 * 60 * 1000;

function getInvestorTimestamp(investor: Investor) {
  return new Date(investor.statusUpdatedAt || investor.createdAt || 0).getTime();
}

function formatDateTimeSafe(value?: string) {
  if (!value) return 'N/A';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'N/A';
  return date.toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function formatRelativeTime(value?: string) {
  if (!value) return 'Unknown';
  const ts = new Date(value).getTime();
  if (!Number.isFinite(ts)) return 'Unknown';
  const diffMs = Date.now() - ts;
  const diffMins = Math.max(1, Math.round(diffMs / 60000));
  if (diffMins < 60) return `${diffMins}m ago`;
  const diffHours = Math.round(diffMins / 60);
  if (diffHours < 48) return `${diffHours}h ago`;
  const diffDays = Math.round(diffHours / 24);
  return `${diffDays}d ago`;
}

function buildTrend(current: number, previous: number) {
  if (previous === 0 && current === 0) return { value: '0%', positive: true };
  if (previous === 0) return { value: 'New', positive: true };
  const delta = ((current - previous) / previous) * 100;
  const rounded = Math.abs(delta) >= 100 ? Math.round(delta) : Math.round(delta * 10) / 10;
  return { value: `${Math.abs(rounded)}%`, positive: delta >= 0 };
}

export default function MarketingDashboard() {
  const navigate = useNavigate();
  const [timeRange, setTimeRange] = useState<TimeRange>('30d');
  const windowDays = RANGE_META[timeRange].days;

  const { data: investors = [], isLoading, dataUpdatedAt, isFetching } = useQuery<Investor[]>({
    queryKey: ['investors-marketing-dashboard'],
    queryFn: async () => {
      const res = await api.get('/investors');
      return res.data;
    },
    refetchInterval: 30000,
    refetchIntervalInBackground: true,
    refetchOnWindowFocus: true,
  });

  const filteredInvestors = useMemo(() => {
    if (!windowDays) return investors;
    const cutoff = Date.now() - windowDays * DAY_MS;
    return investors.filter((investor) => {
      const ts = getInvestorTimestamp(investor);
      return Number.isFinite(ts) && ts >= cutoff;
    });
  }, [investors, windowDays]);

  const previousPeriodInvestors = useMemo(() => {
    if (!windowDays) return [];
    const end = Date.now() - windowDays * DAY_MS;
    const start = end - windowDays * DAY_MS;
    return investors.filter((investor) => {
      const ts = getInvestorTimestamp(investor);
      return Number.isFinite(ts) && ts >= start && ts < end;
    });
  }, [investors, windowDays]);

  const metrics = useMemo(() => {
    const total = filteredInvestors.length;
    const invited = filteredInvestors.filter((i) => i.status === 'ONBOARDING_INITIATED').length;
    const kycInProgress = filteredInvestors.filter((i) => ['KYC_REQUESTED', 'KYC_SUBMITTED'].includes(i.status)).length;
    const completed = filteredInvestors.filter((i) => i.status === 'COMPLETED').length;
    return { total, invited, kycInProgress, completed };
  }, [filteredInvestors]);

  const previousMetrics = useMemo(() => {
    const total = previousPeriodInvestors.length;
    const invited = previousPeriodInvestors.filter((i) => i.status === 'ONBOARDING_INITIATED').length;
    const kycInProgress = previousPeriodInvestors.filter((i) => ['KYC_REQUESTED', 'KYC_SUBMITTED'].includes(i.status)).length;
    const completed = previousPeriodInvestors.filter((i) => i.status === 'COMPLETED').length;
    return { total, invited, kycInProgress, completed };
  }, [previousPeriodInvestors]);

  const completionRate = metrics.total === 0 ? 0 : Math.round((metrics.completed / metrics.total) * 100);
  const averageStatusAgeDays = useMemo(() => {
    if (!filteredInvestors.length) return 0;
    const totalAge = filteredInvestors.reduce((sum, investor) => {
      const ts = getInvestorTimestamp(investor);
      if (!Number.isFinite(ts)) return sum;
      return sum + Math.max(0, (Date.now() - ts) / DAY_MS);
    }, 0);
    return Math.round(totalAge / filteredInvestors.length);
  }, [filteredInvestors]);

  const staleInvestors = useMemo(() => {
    return [...filteredInvestors]
      .map((investor) => {
        const ts = getInvestorTimestamp(investor);
        const ageDays = Number.isFinite(ts) ? Math.max(0, Math.round((Date.now() - ts) / DAY_MS)) : 0;
        return { ...investor, ageDays };
      })
      .sort((a, b) => b.ageDays - a.ageDays)
      .slice(0, 5);
  }, [filteredInvestors]);

  const pipeline = useMemo(() => {
    const total = Math.max(filteredInvestors.length, 1);
    return PIPELINE_GROUPS.map((group) => {
      const count = filteredInvestors.filter((investor) => group.statuses.includes(investor.status)).length;
      return {
        ...group,
        count,
        pct: Math.round((count / total) * 100),
      };
    });
  }, [filteredInvestors]);

  const recentActivity = useMemo(() => {
    return [...filteredInvestors]
      .sort((a, b) => getInvestorTimestamp(b) - getInvestorTimestamp(a))
      .slice(0, 8);
  }, [filteredInvestors]);

  const kpiCards = [
    {
      label: 'Total Investors',
      value: metrics.total,
      icon: Users,
      accent: 'from-sky-500 to-cyan-500',
      trend: windowDays ? buildTrend(metrics.total, previousMetrics.total) : undefined,
      detail: `${RANGE_META[timeRange].label} scope`,
      onClick: () => navigate('/app/investors'),
    },
    {
      label: 'Newly Invited',
      value: metrics.invited,
      icon: UserPlus2,
      accent: 'from-indigo-500 to-violet-500',
      trend: windowDays ? buildTrend(metrics.invited, previousMetrics.invited) : undefined,
      detail: 'Top of funnel momentum',
      onClick: () => navigate('/app/investors?status=ONBOARDING_INITIATED'),
    },
    {
      label: 'KYC In Progress',
      value: metrics.kycInProgress,
      icon: BarChart3,
      accent: 'from-amber-500 to-orange-500',
      trend: windowDays ? buildTrend(metrics.kycInProgress, previousMetrics.kycInProgress) : undefined,
      detail: 'Requires pipeline nurturing',
      onClick: () => navigate('/app/investors?status=KYC_REQUESTED,KYC_SUBMITTED'),
    },
    {
      label: 'Completed',
      value: metrics.completed,
      icon: ShieldCheck,
      accent: 'from-emerald-500 to-teal-500',
      trend: windowDays ? buildTrend(metrics.completed, previousMetrics.completed) : undefined,
      detail: `${completionRate}% conversion`,
      onClick: () => navigate('/app/investors?status=COMPLETED'),
    },
  ];

  return (
    <div className="w-full space-y-8 animate-in fade-in duration-500">
      <PageHeader
        title="Marketing Dashboard"
        description="Monitor acquisition momentum, stage progression, and high-priority follow-ups from one command center."
        breadcrumbs={[{ label: 'Dashboard' }]}
        primaryAction={{ label: 'Open Investor Directory', icon: Users, onClick: () => navigate('/app/investors') }}
        secondaryAction={{ label: 'Privacy Center', icon: ShieldCheck, onClick: () => navigate('/app/privacy') }}
      />

      <Card className="relative overflow-hidden border-primary/20 bg-gradient-to-br from-primary/10 via-surface to-surface p-5 md:p-6">
        <div className="absolute -top-10 -right-12 h-40 w-40 rounded-full bg-primary/10 blur-2xl" />
        <div className="absolute -bottom-16 -left-10 h-36 w-36 rounded-full bg-accent/10 blur-2xl" />

        <div className="relative flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
          <div className="space-y-2">
            <div className="inline-flex items-center gap-2 rounded-full border border-primary/20 bg-primary/5 px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-primary">
              <Sparkles size={12} />
              Campaign Intelligence
            </div>
            <h2 className="text-xl font-bold text-text-primary">Live funnel visibility for the marketing team</h2>
            <p className="text-sm text-text-secondary">
              {isFetching ? 'Syncing live investor feed...' : `Last synced ${formatDateTimeSafe(new Date(dataUpdatedAt || Date.now()).toISOString())}`}
            </p>
          </div>

          <div className="inline-flex w-full flex-wrap items-center gap-2 rounded-xl border border-border bg-surface p-2 md:w-auto">
            {(Object.keys(RANGE_META) as TimeRange[]).map((range) => (
              <Button
                key={range}
                size="sm"
                variant={timeRange === range ? 'primary' : 'ghost'}
                className={cn('min-w-[92px]', timeRange === range ? '' : 'text-text-secondary')}
                onClick={() => setTimeRange(range)}
              >
                {RANGE_META[range].label}
              </Button>
            ))}
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-6 md:grid-cols-2 xl:grid-cols-4">
        {kpiCards.map((kpi) => (
          <MarketingMetricCard
            key={kpi.label}
            label={kpi.label}
            value={isLoading ? '...' : kpi.value.toLocaleString()}
            icon={kpi.icon}
            accent={kpi.accent}
            trend={kpi.trend}
            detail={kpi.detail}
            onClick={kpi.onClick}
          />
        ))}
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <Card className="xl:col-span-7 p-6">
          <div className="mb-6 flex items-center justify-between">
            <div>
              <h3 className="text-lg font-bold text-text-primary">Pipeline Architecture</h3>
              <p className="text-xs text-text-secondary">Stage distribution across the active marketing funnel</p>
            </div>
            <Button variant="ghost" size="sm" className="gap-1" onClick={() => navigate('/app/investors')}>
              View all <ArrowRight size={14} />
            </Button>
          </div>

          {isLoading ? (
            <div className="space-y-4">
              {Array.from({ length: 5 }).map((_, index) => (
                <div key={index} className="space-y-2">
                  <div className="h-3 w-24 animate-pulse rounded bg-surface-muted" />
                  <div className="h-2.5 w-full animate-pulse rounded bg-surface-muted" />
                </div>
              ))}
            </div>
          ) : (
            <>
              <div className="space-y-4">
                {pipeline.map((item) => (
                  <div key={item.label} className="rounded-xl border border-border bg-surface-muted/25 p-3">
                    <div className="mb-2 flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className={cn('h-2.5 w-2.5 rounded-full', item.color)} />
                        <span className="text-xs font-semibold uppercase tracking-wider text-text-secondary">{item.label}</span>
                      </div>
                      <div className="flex items-center gap-2 text-xs">
                        <span className={cn('rounded-full px-2 py-0.5 font-semibold', item.softColor, item.textColor)}>
                          {item.pct}%
                        </span>
                        <span className="font-semibold text-text-primary tabular-nums">{item.count}</span>
                      </div>
                    </div>
                    <div className="h-2.5 overflow-hidden rounded-full bg-surface-muted">
                      <div className={cn('h-full rounded-full transition-all duration-500', item.color)} style={{ width: `${item.pct}%` }} />
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-6">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-text-secondary">Stacked Funnel Share</p>
                <div className="flex h-3 overflow-hidden rounded-full bg-surface-muted">
                  {pipeline.map((item) => (
                    <div key={item.label} className={cn('h-full transition-all', item.color)} style={{ width: `${item.pct}%` }} />
                  ))}
                </div>
              </div>
            </>
          )}
        </Card>

        <div className="xl:col-span-5 space-y-6">
          <Card className="relative overflow-hidden border-primary/20 bg-primary/5 p-6">
            <div className="absolute -right-8 -top-8 h-24 w-24 rounded-full bg-primary/10" />
            <div className="relative flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-text-secondary">Funnel Health</p>
                <p className="mt-2 text-3xl font-bold text-text-primary tabular-nums">{completionRate}%</p>
                <p className="text-xs text-text-secondary">Completion rate in selected range</p>
              </div>
              <div className="rounded-xl bg-primary/10 p-2.5 text-primary">
                <Filter size={18} />
              </div>
            </div>
            <div className="mt-5 h-2.5 overflow-hidden rounded-full bg-background">
              <div className="h-full rounded-full bg-primary transition-all duration-700" style={{ width: `${completionRate}%` }} />
            </div>
          </Card>

          <Card className="p-6">
            <h3 className="mb-4 text-base font-bold text-text-primary">Operational Signals</h3>
            <div className="space-y-4">
              <div className="flex items-center justify-between rounded-lg border border-border bg-surface-muted/30 px-4 py-3">
                <div className="flex items-center gap-3">
                  <div className="rounded-lg bg-warning/15 p-2 text-warning">
                    <TimerReset size={15} />
                  </div>
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-text-secondary">Avg Stage Age</p>
                    <p className="text-sm font-semibold text-text-primary">{averageStatusAgeDays} days</p>
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between rounded-lg border border-border bg-surface-muted/30 px-4 py-3">
                <div className="flex items-center gap-3">
                  <div className="rounded-lg bg-danger/15 p-2 text-danger">
                    <Clock3 size={15} />
                  </div>
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wider text-text-secondary">Stale Profiles</p>
                    <p className="text-sm font-semibold text-text-primary">
                      {staleInvestors.filter((investor) => investor.ageDays >= 14).length} investors over 14 days
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </Card>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <Card className="xl:col-span-8 p-6">
          <div className="mb-5 flex items-center justify-between">
            <div>
              <h3 className="text-lg font-bold text-text-primary">Recent Investor Activity</h3>
              <p className="text-xs text-text-secondary">Most recent status movement in the selected range</p>
            </div>
            <Button variant="outline" size="sm" onClick={() => navigate('/app/investors')}>
              Open Directory
            </Button>
          </div>

          <div className="space-y-3">
            {!isLoading && recentActivity.length === 0 && (
              <div className="rounded-lg border border-dashed border-border p-8 text-center text-sm text-text-secondary">
                No investor activity yet.
              </div>
            )}
            {isLoading &&
              Array.from({ length: 4 }).map((_, index) => (
                <div key={index} className="h-16 animate-pulse rounded-lg bg-surface-muted" />
              ))}

            {!isLoading &&
              recentActivity.map((investor) => (
                <div key={investor.id} className="group relative rounded-xl border border-border bg-surface-muted/30 px-4 py-3 transition-colors hover:border-primary/30 hover:bg-primary/5">
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-text-primary group-hover:text-primary">{investor.fullName}</p>
                      <p className="text-xs text-text-secondary">
                        Updated {formatDateTimeSafe(investor.statusUpdatedAt || investor.createdAt)} ({formatRelativeTime(investor.statusUpdatedAt || investor.createdAt)})
                      </p>
                    </div>
                    <StatusPill status={investor.status} />
                  </div>
                </div>
              ))}
          </div>
        </Card>

        <Card className="xl:col-span-4 p-6">
          <h3 className="mb-1 text-base font-bold text-text-primary">Priority Follow-up</h3>
          <p className="mb-5 text-xs text-text-secondary">Investors with the longest status inactivity</p>

          <div className="space-y-3">
            {!isLoading &&
              staleInvestors.map((investor) => (
                <div key={investor.id} className="rounded-xl border border-border bg-surface-muted/30 p-3">
                  <p className="truncate text-sm font-semibold text-text-primary">{investor.fullName}</p>
                  <div className="mt-2 flex items-center justify-between">
                    <StatusPill status={investor.status} />
                    <span className="rounded-full bg-warning/15 px-2 py-0.5 text-[11px] font-semibold text-warning">
                      {investor.ageDays}d idle
                    </span>
                  </div>
                </div>
              ))}

            {!isLoading && staleInvestors.length === 0 && (
              <div className="rounded-lg border border-dashed border-border p-6 text-center text-xs text-text-secondary">
                No follow-ups required.
              </div>
            )}

            {isLoading &&
              Array.from({ length: 4 }).map((_, index) => (
                <div key={index} className="h-14 animate-pulse rounded-lg bg-surface-muted" />
              ))}
          </div>
        </Card>
      </div>
    </div>
  );
}

function MarketingMetricCard({
  label,
  value,
  icon: Icon,
  accent,
  detail,
  trend,
  onClick,
}: {
  label: string;
  value: string | number;
  icon: LucideIcon;
  accent: string;
  detail: string;
  trend?: { value: string; positive: boolean };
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
      <div className={cn('absolute inset-x-0 top-0 h-1 bg-gradient-to-r', accent)} />
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wider text-text-secondary">{label}</p>
          <p className="mt-2 text-3xl font-semibold leading-none tracking-tight text-text-primary tabular-nums">{value}</p>
          <p className="mt-2 text-xs text-text-secondary">{detail}</p>
          {trend && (
            <div
              className={cn(
                'mt-3 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold',
                trend.positive ? 'bg-success/15 text-success' : 'bg-danger/15 text-danger',
              )}
            >
              {trend.positive ? <ArrowUpRight size={12} /> : <ArrowDownRight size={12} />}
              {trend.value}
            </div>
          )}
        </div>
        <div className={cn('h-10 w-10 rounded-lg bg-gradient-to-br text-white shadow-sm', accent, 'flex shrink-0 items-center justify-center')}>
          <Icon size={18} />
        </div>
      </div>
    </Card>
  );
}
