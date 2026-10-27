import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, CheckCircle2, Clock3, FileText, Search, Users } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { PageHeader } from '../../components/layout/PageHeader';
import { Card } from '../../components/ui/Card';
import { Input } from '../../components/ui/Input';
import api from '../../lib/api';

type InvestorRow = {
  id: string;
  fullName: string;
  status: string;
  avatarUrl?: string | null;
  address?: string | null;
  user?: {
    email?: string | null;
  } | null;
};

type ReportRow = {
  investorId: string;
  accessLevel?: string;
};

type DirectoryInvestor = InvestorRow & {
  shortId: string;
  reportCount: number;
  pendingReviewCount: number;
  publishedCount: number;
  locationLabel: string;
};

export default function FundManagerInvestorsDirectory() {
  const navigate = useNavigate();
  const [searchQuery, setSearchQuery] = useState('');

  const { data: investors = [], isLoading } = useQuery<InvestorRow[]>({
    queryKey: ['fund-manager-directory-investors'],
    queryFn: async () => {
      const response = await api.get('/investors');
      return Array.isArray(response.data) ? response.data : [];
    },
  });

  const { data: reports = [] } = useQuery<ReportRow[]>({
    queryKey: ['fund-manager-directory-reports'],
    queryFn: async () => {
      const response = await api.get('/documents', {
        params: { folderKey: 'REPORTS' },
      });
      return Array.isArray(response.data) ? response.data : [];
    },
  });

  const completedInvestors = useMemo<DirectoryInvestor[]>(() => {
    const reportCounts = new Map<
      string,
      { total: number; pendingReview: number; published: number }
    >();

    reports.forEach((report) => {
      const current = reportCounts.get(report.investorId) || {
        total: 0,
        pendingReview: 0,
        published: 0,
      };
      current.total += 1;
      if (report.accessLevel === 'INTERNAL_REVIEW') {
        current.pendingReview += 1;
      } else {
        current.published += 1;
      }
      reportCounts.set(report.investorId, current);
    });

    return investors
      .filter((investor) => investor.status === 'COMPLETED')
      .map((investor) => {
        const counts = reportCounts.get(investor.id) || {
          total: 0,
          pendingReview: 0,
          published: 0,
        };

        return {
          ...investor,
          shortId: investor.id.split('-')[0],
          reportCount: counts.total,
          pendingReviewCount: counts.pendingReview,
          publishedCount: counts.published,
          locationLabel: parseCountryFromAddress(investor.address || ''),
        };
      })
      .sort((a, b) => a.fullName.localeCompare(b.fullName));
  }, [investors, reports]);

  const filteredInvestors = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) {
      return completedInvestors;
    }

    return completedInvestors.filter((investor) =>
      [investor.fullName, investor.user?.email, investor.shortId]
        .join(' ')
        .toLowerCase()
        .includes(query),
    );
  }, [completedInvestors, searchQuery]);

  const summary = useMemo(() => {
    const totals = completedInvestors.reduce(
      (acc, investor) => {
        acc.pending += investor.pendingReviewCount;
        acc.published += investor.publishedCount;
        return acc;
      },
      { pending: 0, published: 0 },
    );

    return {
      investorCount: completedInvestors.length,
      pendingCount: totals.pending,
      publishedCount: totals.published,
    };
  }, [completedInvestors]);

  return (
    <div className="w-full space-y-6 animate-in fade-in duration-500">
      <PageHeader
        title="Investor Directory"
        description="Open a completed investor record to upload, review, and dispatch reports."
        breadcrumbs={[{ label: 'Operations' }, { label: 'Reports' }]}
      />

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <Card className="border-border/60 p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-text-secondary">
              Eligible Investors
            </p>
            <Users size={16} className="text-primary" />
          </div>
          <p className="mt-3 text-3xl font-bold text-text-primary">
            {summary.investorCount}
          </p>
          <p className="mt-1 text-xs text-text-secondary">
            Reports are limited to investors with completed onboarding.
          </p>
        </Card>

        <Card className="border-border/60 p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-text-secondary">
              Pending Review
            </p>
            <Clock3 size={16} className="text-warning" />
          </div>
          <p className="mt-3 text-3xl font-bold text-text-primary">
            {summary.pendingCount}
          </p>
          <p className="mt-1 text-xs text-text-secondary">
            Uploaded reports waiting to be sent to investors.
          </p>
        </Card>

        <Card className="border-border/60 p-5">
          <div className="flex items-center justify-between">
            <p className="text-xs font-semibold uppercase tracking-[0.12em] text-text-secondary">
              Published Reports
            </p>
            <FileText size={16} className="text-success" />
          </div>
          <p className="mt-3 text-3xl font-bold text-text-primary">
            {summary.publishedCount}
          </p>
          <p className="mt-1 text-xs text-text-secondary">
            Reports already released to investor vaults.
          </p>
        </Card>
      </div>

      <Card className="border-border/60 p-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
          <div>
            <h2 className="text-lg font-bold text-text-primary">Completed Investors</h2>
            <p className="text-sm text-text-secondary">
              Select an investor to enter the report desk.
            </p>
          </div>

          <div className="relative w-full md:max-w-sm">
            <Search
              size={16}
              className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-text-secondary"
            />
            <Input
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="Search by investor, email, or ID"
              className="pl-10"
            />
          </div>
        </div>

        <div className="mt-6 space-y-3">
          {isLoading ? (
            Array.from({ length: 4 }).map((_, idx) => (
              <div
                key={`directory-loading-${idx}`}
                className="h-28 animate-pulse rounded-2xl border border-border/60 bg-surface-muted/40"
              />
            ))
          ) : filteredInvestors.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border p-10 text-center text-sm text-text-secondary">
              No completed investors match this search.
            </div>
          ) : (
            filteredInvestors.map((investor) => (
              <button
                key={investor.id}
                type="button"
                onClick={() => navigate(`/app/investors/${investor.id}`)}
                className="w-full rounded-2xl border border-border/60 p-5 text-left transition-colors hover:border-primary/40 hover:bg-primary/5"
              >
                <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                  <div className="flex min-w-0 items-start gap-4">
                    {investor.avatarUrl ? (
                      <img
                        src={investor.avatarUrl}
                        alt={investor.fullName}
                        className="h-12 w-12 rounded-full border border-border object-cover"
                      />
                    ) : (
                      <div className="flex h-12 w-12 items-center justify-center rounded-full border border-primary/20 bg-primary/10 text-sm font-semibold text-primary">
                        {(investor.fullName || 'I')[0]?.toUpperCase()}
                      </div>
                    )}

                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate text-base font-semibold text-text-primary">
                          {investor.fullName}
                        </p>
                        <span className="inline-flex items-center gap-1 rounded-full border border-success/30 bg-success/10 px-2 py-0.5 text-[11px] font-semibold text-success">
                          <CheckCircle2 size={12} />
                          Completed
                        </span>
                      </div>
                      <p className="mt-1 truncate text-sm text-text-secondary">
                        {investor.user?.email || 'No email available'}
                      </p>
                      <p className="mt-1 text-xs text-text-secondary">
                        Investor ID {investor.shortId}
                        {investor.locationLabel ? ` | ${investor.locationLabel}` : ''}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                    <div className="grid grid-cols-3 gap-3 text-left">
                      <MetricBlock label="Total" value={String(investor.reportCount)} />
                      <MetricBlock label="Pending" value={String(investor.pendingReviewCount)} />
                      <MetricBlock label="Published" value={String(investor.publishedCount)} />
                    </div>

                    <div className="flex items-center gap-2 text-sm font-semibold text-primary">
                      <span>Open report desk</span>
                      <ArrowRight size={16} />
                    </div>
                  </div>
                </div>
              </button>
            ))
          )}
        </div>
      </Card>
    </div>
  );
}

function MetricBlock({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-[5.25rem] rounded-xl border border-border/70 bg-surface-muted/40 p-3">
      <p className="text-[11px] font-semibold uppercase tracking-wide text-text-secondary">
        {label}
      </p>
      <p className="mt-1 text-lg font-bold text-text-primary">{value}</p>
    </div>
  );
}

function parseCountryFromAddress(address: string) {
  const chunks = address
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);

  return chunks[chunks.length - 1] || '';
}
