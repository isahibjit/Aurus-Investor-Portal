import { useQuery } from '@tanstack/react-query';
import api from '../../lib/api';
import { getInvestorOnboardingDisplayStatus } from '../../lib/investorOnboarding';
import {
  Clock,
  AlertCircle,
  ArrowRight,
  Briefcase, 
  MessageCircle, 
  Activity,
  UserCheck,
  Search,
  Filter
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { PageHeader } from '../../components/layout/PageHeader';
import { useAuth } from '../../contexts/AuthContext';
import { cn } from '../../lib/utils';

type InvestorRow = {
  id: string;
  fullName: string;
  status: string;
  email: string;
  investorProfile?: {
    assignedSolicitorId: string;
  };
};

type RecentDocumentRow = {
  id: string;
  fileName: string;
  folderKey: string;
  createdAt: string;
  investor?: {
    id: string;
    fullName: string;
    email?: string | null;
  } | null;
};

const FOLDER_LABELS: Record<string, string> = {
  ENGAGEMENT_LETTER: 'Engagement Letter',
  KYC_DOCUMENTS: 'KYC Documents',
  SUBSCRIPTION_DOCUMENTS: 'Subscription Docs',
  SHARE_CERTIFICATE: 'Share Certificate',
  REPORTS: 'Reports',
};

function formatFolderLabel(folderKey: string) {
  return FOLDER_LABELS[folderKey] || folderKey;
}

function formatRelativeTime(value: string) {
  const ts = new Date(value).getTime();
  if (!Number.isFinite(ts)) return '-';
  const diffMs = Date.now() - ts;
  const diffMins = Math.max(1, Math.round(diffMs / 60000));
  if (diffMins < 60) return `${diffMins}m ago`;
  const diffHours = Math.round(diffMins / 60);
  if (diffHours < 24) return `${diffHours}h ago`;
  return new Date(value).toLocaleDateString();
}

function getGreeting(name?: string) {
  const hour = new Date().getHours();
  let greeting = 'Good evening';
  if (hour < 12) greeting = 'Good morning';
  else if (hour < 18) greeting = 'Good afternoon';
  
  return name ? `${greeting}, ${name}` : greeting;
}

// Strictly aligned KPI Card Component
function KpiCard({
  label,
  value,
  icon: Icon,
  accent,
  trend,
  onClick,
}: {
  label: string;
  value: number;
  icon: any;
  accent: string;
  trend?: string;
  onClick: () => void;
}) {
  return (
    <Card
      className="card-hover relative h-full cursor-pointer overflow-hidden border-border bg-surface p-5 shadow-sm transition-all duration-200 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/20 focus-visible:ring-offset-2"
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
          {trend && <p className="mt-2 text-xs text-text-secondary">{trend}</p>}
        </div>
        <div className={cn('h-10 w-10 rounded-lg bg-gradient-to-br text-white shadow-sm flex shrink-0 items-center justify-center', accent)}>
          <Icon size={18} />
        </div>
      </div>
    </Card>
  );
}

// Quick Action Button Component
function QuickAction({ icon: Icon, label, to }: { icon: any; label: string; to: string }) {
  return (
    <Link 
      to={to} 
      className="flex items-center gap-2 px-3 py-1.5 rounded-md bg-surface hover:bg-surface-muted border border-border transition-colors text-text-secondary hover:text-primary text-xs font-medium shadow-sm"
    >
      <Icon size={14} className="text-primary" />
      {label}
    </Link>
  );
}

export default function SolicitorDashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  
  const { data: stats = [] } = useQuery<InvestorRow[]>({
    queryKey: ['solicitor-stats'],
    queryFn: async () => {
      const res = await api.get('/investors');
      return Array.isArray(res.data) ? res.data : [];
    },
  });

  const { data: recentDocuments = [] } = useQuery<RecentDocumentRow[]>({
    queryKey: ['solicitor-dashboard-recent-documents'],
    queryFn: async () => {
      const res = await api.get('/documents', {
        params: {
          limit: 10,
        },
      });
      return Array.isArray(res.data) ? res.data : [];
    },
  });

  // Calculate Metrics
  const activeCases = stats.length;
  const pendingKyc = stats.filter((i: any) => 
    getInvestorOnboardingDisplayStatus(i.status) === 'KYC_PENDING'
  ).length;
  const pendingSubscription = stats.filter((i: any) => 
    i.status === 'SUBSCRIPTION_COMPLETED_AWAITING_CONFIRMATION'
  ).length;
  const pendingFundsReceipt = stats.filter((i: any) => 
    i.status === 'SUBSCRIPTION_CONFIRMED_BY_SOLICITOR'
  ).length;
  const pendingSecondaryTransfer = stats.filter((i: any) => 
    i.status === 'SOLICITOR_FUNDS_RECEIVED'
  ).length;
  const approvedCases = stats.filter((i: any) => i.status === 'KYC_APPROVED').length;
  const urgentCases = stats.filter((i: any) => 
    [
      'KYC_PENDING',
      'AWAITING_PAYMENT_CONFIRMATION',
      'SUBSCRIPTION_COMPLETED_AWAITING_CONFIRMATION',
      'SUBSCRIPTION_CONFIRMED_BY_SOLICITOR',
      'SOLICITOR_FUNDS_RECEIVED',
    ].includes(getInvestorOnboardingDisplayStatus(i.status))
  ).length;

  return (
    <div className="flex flex-col gap-6 w-full animate-in fade-in duration-300 pb-8">
      
      {/* 1. Standard Page Header & Toolbar */}
      <div className="space-y-4">
        <PageHeader
          title={getGreeting(user?.fullName?.split(' ')[0])}
          breadcrumbs={[{ label: 'Dashboard' }]}
          description={`Legal Command Center • System Operational • ${new Date().toLocaleDateString(undefined, { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}`}
          primaryAction={{
            label: "View All Cases",
            icon: Briefcase,
            link: "/app/investors"
          }}
        />

        <div className="flex items-center gap-3">
          <QuickAction icon={Activity} label="Registry Logs" to="/app/audit-logs" />
          <QuickAction icon={MessageCircle} label="Messages" to="/app/messages" />
        </div>
      </div>

      {/* 2. Case Summary Row (Strict 4-Column Grid) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <KpiCard 
          label="Active Matters" 
          value={activeCases} 
          icon={Briefcase} 
          accent="from-sky-500 to-blue-600"
          trend="Total assigned cases"
          onClick={() => navigate('/app/investors')}
        />
        <KpiCard 
          label="Pending Review" 
          value={pendingKyc + pendingSubscription + pendingFundsReceipt + pendingSecondaryTransfer} 
          icon={Clock} 
          accent="from-amber-400 to-orange-500"
          trend={`${pendingKyc} KYC, ${pendingSubscription} Subs, ${pendingFundsReceipt} Receipt, ${pendingSecondaryTransfer} Transfer`}
          onClick={() => navigate('/app/investors?status=KYC_PENDING,SUBSCRIPTION_COMPLETED_AWAITING_CONFIRMATION,SUBSCRIPTION_CONFIRMED_BY_SOLICITOR,SOLICITOR_FUNDS_RECEIVED')}
        />
         <KpiCard 
          label="Urgent Attention" 
          value={urgentCases} 
          icon={AlertCircle} 
          accent="from-red-500 to-rose-600"
          trend="Requires immediate focus"
          onClick={() => navigate('/app/investors?status=KYC_PENDING,AWAITING_PAYMENT_CONFIRMATION,SUBSCRIPTION_COMPLETED_AWAITING_CONFIRMATION,SUBSCRIPTION_CONFIRMED_BY_SOLICITOR,SOLICITOR_FUNDS_RECEIVED')}
        />
        <KpiCard 
          label="Compliance Cleared" 
          value={approvedCases} 
          icon={UserCheck} 
          accent="from-emerald-500 to-teal-600"
          trend="Successfully onboarded"
          onClick={() => navigate('/app/investors?status=KYC_APPROVED')}
        />
      </div>

      {/* 3. The Work Center (Sortable Grid) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start h-full">
        
        {/* Left Pane: Priority Case Files (Col Span 8) */}
        <div className="lg:col-span-8 flex flex-col gap-4 h-full">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-bold text-text-primary flex items-center gap-2">
              <Briefcase size={18} />
              Priority Work Queue
            </h3>
            <div className="flex items-center gap-2">
              <div className="relative">
                <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-text-secondary" />
                <input 
                  type="text" 
                  placeholder="Filter cases..." 
                  className="h-8 pl-8 pr-3 text-xs border border-border rounded bg-surface focus:outline-none focus:ring-1 focus:ring-primary w-48"
                />
              </div>
              <Button variant="outline" size="icon" className="h-8 w-8">
                <Filter size={14} />
              </Button>
            </div>
          </div>

          <Card className="flex-1 border-border shadow-sm overflow-hidden p-0">
            <div className="w-full overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-border bg-surface-muted/50">
                    <th className="py-3 px-4 text-xs font-semibold text-text-secondary uppercase tracking-wider w-[40%]">Client Identity</th>
                    <th className="py-3 px-4 text-xs font-semibold text-text-secondary uppercase tracking-wider w-[25%]">Status</th>
                    <th className="py-3 px-4 text-xs font-semibold text-text-secondary uppercase tracking-wider w-[20%]">Last Action</th>
                    <th className="py-3 px-4 text-xs font-semibold text-text-secondary uppercase tracking-wider w-[15%] text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {stats.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="py-12 text-center text-sm text-text-secondary">
                        No active cases found.
                      </td>
                    </tr>
                  ) : (
                    stats
                      .filter((i: any) => 
                        [
                          'KYC_PENDING',
                          'SUBSCRIPTION_COMPLETED_AWAITING_CONFIRMATION',
                          'SUBSCRIPTION_CONFIRMED_BY_SOLICITOR',
                          'SOLICITOR_FUNDS_RECEIVED',
                        ].includes(getInvestorOnboardingDisplayStatus(i.status))
                      )
                      .slice(0, 5)
                      .map((investor: any) => (
                      <tr key={investor.id} className="group hover:bg-surface-muted/30 transition-colors">
                        <td className="py-3 px-4">
                          <div className="flex items-center gap-3">
                            <div className="h-8 w-8 rounded bg-primary/10 text-primary font-bold flex items-center justify-center text-xs">
                              {investor.fullName.substring(0, 2).toUpperCase()}
                            </div>
                            <div>
                              <p className="text-sm font-semibold text-text-primary">{investor.fullName}</p>
                              <p className="text-[11px] text-text-secondary">{investor.email}</p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3 px-4">
                          {investor.status === 'SOLICITOR_FUNDS_RECEIVED' ? (
                            <span className="inline-flex items-center px-2 py-1 rounded text-[10px] font-bold bg-warning/10 text-warning uppercase">
                              Transfer Funds to Admin
                            </span>
                          ) : investor.status === 'SUBSCRIPTION_CONFIRMED_BY_SOLICITOR' ? (
                            <span className="inline-flex items-center px-2 py-1 rounded text-[10px] font-bold bg-primary/10 text-primary uppercase">
                              Confirm Funds Receipt
                            </span>
                          ) : investor.status === 'SUBSCRIPTION_COMPLETED_AWAITING_CONFIRMATION' ? (
                            <span className="inline-flex items-center px-2 py-1 rounded text-[10px] font-bold bg-primary/10 text-primary uppercase">
                              Awaiting Countersign
                            </span>
                          ) : (
                            <span className="inline-flex items-center px-2 py-1 rounded text-[10px] font-bold bg-warning/10 text-warning uppercase">
                              Pending Review
                            </span>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <p className="text-xs text-text-secondary">
                            {investor.status === 'SOLICITOR_FUNDS_RECEIVED'
                              ? 'Secondary transfer'
                              : investor.status === 'SUBSCRIPTION_CONFIRMED_BY_SOLICITOR'
                              ? 'Funds receipt'
                              : investor.status === 'SUBSCRIPTION_COMPLETED_AWAITING_CONFIRMATION'
                              ? 'Subscription'
                              : 'Onboarding'}
                          </p>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <Button variant="ghost" size="sm" className="h-7 text-xs font-medium text-primary hover:text-primary-hover hover:bg-primary/5" asChild>
                            <Link to={`/app/investors/${investor.id}`}>
                              Review <ArrowRight size={12} className="ml-1" />
                            </Link>
                          </Button>
                        </td>
                      </tr>
                    ))
                  )}
                   {stats.filter((i: any) => 
                      [
                        'KYC_PENDING',
                        'SUBSCRIPTION_COMPLETED_AWAITING_CONFIRMATION',
                        'SUBSCRIPTION_CONFIRMED_BY_SOLICITOR',
                        'SOLICITOR_FUNDS_RECEIVED',
                      ].includes(getInvestorOnboardingDisplayStatus(i.status))
                   ).length === 0 && (
                      <tr>
                        <td colSpan={4} className="py-8 text-center bg-surface-muted/10">
                          <p className="text-sm text-text-secondary mb-1">Queue Clear</p>
                          <p className="text-xs text-text-secondary opacity-70">No pending solicitor actions.</p>
                        </td>
                      </tr>
                   )}
                </tbody>
              </table>
            </div>
            <div className="border-t border-border p-2 bg-surface-muted/20 text-center">
              <Link to="/app/investors" className="text-xs font-medium text-text-secondary hover:text-primary transition-colors flex items-center justify-center gap-1">
                View Global Case Registry <ArrowRight size={12} />
              </Link>
            </div>
          </Card>
        </div>

        {/* Right Pane: Registry Stream (Col Span 4) */}
        <div className="lg:col-span-4 flex flex-col gap-4 h-full">
           <div className="flex items-center justify-between h-9">
            <h3 className="text-base font-bold text-text-primary flex items-center gap-2">
              <Activity size={18} />
              Registry Stream
            </h3>
          </div>

          <Card className="flex-1 border-border shadow-sm p-0 overflow-hidden h-full min-h-[400px]">
            <div className="flex flex-col divide-y divide-border">
              {recentDocuments.length === 0 ? (
                <div className="p-8 text-center text-sm text-text-secondary">
                  No recent activity logged.
                </div>
              ) : (
                recentDocuments.slice(0, 6).map((doc) => (
                  <div key={doc.id} className="p-3 hover:bg-surface-muted/30 transition-colors flex gap-3 group items-start">
                    <div className="mt-1 h-2 w-2 rounded-full bg-slate-300 group-hover:bg-primary transition-colors shrink-0" />
                    <div className="min-w-0 flex-1">
                      <p className="text-[11px] font-bold text-text-secondary uppercase mb-0.5 tracking-wide">
                        {formatFolderLabel(doc.folderKey)}
                      </p>
                      <p className="text-sm text-text-primary font-medium truncate leading-snug">
                         {doc.investor?.fullName || 'Unknown Investor'} uploaded <span className="text-text-primary font-semibold">"{doc.fileName}"</span>
                      </p>
                      <p className="text-[10px] text-text-secondary mt-1.5 flex items-center gap-2">
                        <span>{formatRelativeTime(doc.createdAt)}</span>
                        <span className="w-1 h-1 rounded-full bg-text-secondary/40"></span>
                        <Link to={doc.investor?.id ? `/app/investors/${doc.investor.id}/documents` : '#'} className="hover:text-primary hover:underline">View Document</Link>
                      </p>
                    </div>
                  </div>
                ))
              )}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
