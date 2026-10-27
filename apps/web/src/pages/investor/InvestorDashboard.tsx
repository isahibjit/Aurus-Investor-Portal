import { ArrowUpRight, Building2, CreditCard, FileCheck, MessageSquare, TrendingUp } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { StatusPill } from '../../components/ui/StatusPill';
import { PhaseProgressIndicator } from '../../components/ui/PhaseProgressIndicator';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { useAuth } from '../../contexts/AuthContext';
import api from '../../lib/api';
import { getInvestorPhaseProgress } from '../../lib/investorOnboarding';

const ONBOARDING_STEPS = [
  { key: 'ONBOARDING_INITIATED', label: 'Sign Engagement Letter' },
  { key: 'ENGAGEMENT_SIGNED', label: 'Pay Solicitor Fees' },
  { key: 'AWAITING_PAYMENT_CONFIRMATION', label: 'Awaiting Payment Verification' },
  { key: 'KYC_PENDING', label: 'Due Diligence Checks' },
  { key: 'KYC_APPROVED', label: 'KYC Approved' },
  { key: 'SUBSCRIPTION_COMPLETED_AWAITING_CONFIRMATION', label: 'Awaiting Administrator Review' },
  { key: 'SUBSCRIPTION_CONFIRMED_BY_SOLICITOR', label: 'Transfer funds to solicitor.' },
  { key: 'SOLICITOR_FUNDS_RECEIVED', label: 'Funds Received by Solicitor' },
  { key: 'SOLICITOR_FUNDS_TRANSFERRED', label: 'Funds Transferred to Administrator' },
  { key: 'ADMIN_FUNDS_CONFIRMED', label: 'Awaiting Share Certificate' },
  { key: 'COMPLETED', label: 'Investment Active' },
];

type RecentDocument = {
  id: string;
  fileName: string;
  folderKey: string;
  createdAt: string;
};

const FOLDER_LABELS: Record<string, string> = {
  ENGAGEMENT_LETTER: '01_Engagement_Letter',
  KYC_DOCUMENTS: '02_KYC_Documents',
  SUBSCRIPTION_DOCUMENTS: '03_Subscription_Documents',
  SHARE_CERTIFICATE: '04_Share_Certificate',
  REPORTS: '05_Reports',
};

function formatFolderLabel(folderKey: string) {
  return FOLDER_LABELS[folderKey] || folderKey;
}

function formatRelativeDocumentTime(value: string) {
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

export default function InvestorDashboard() {
  const { user } = useAuth();
  const status = user?.investorProfile?.status || 'ONBOARDING_INITIATED';
  const phaseProgress = getInvestorPhaseProgress(
    status,
    (user?.investorProfile?.metadata as Record<string, any> | undefined) || null,
  );
  const currentStepIndex = Math.max(
    0,
    ONBOARDING_STEPS.findIndex((s) => s.key === status),
  );
  const currentStep = ONBOARDING_STEPS[currentStepIndex]?.label || 'Account';

  const { data: recentDocuments = [] } = useQuery<RecentDocument[]>({
    queryKey: ['investor-dashboard-recent-documents'],
    queryFn: async () => {
      const response = await api.get('/documents', {
        params: {
          limit: 5,
        },
      });
      return Array.isArray(response.data) ? response.data : [];
    },
    enabled: user?.role === 'INVESTOR',
    staleTime: 1000 * 60,
  });

  const completionPercent = Math.round(
    (phaseProgress.phase1 + phaseProgress.phase2 + phaseProgress.phase3) / 3,
  );
  const completionSubtext = `Phase 1 ${phaseProgress.phase1}% | Phase 2 ${phaseProgress.phase2}% | Phase 3 ${phaseProgress.phase3}%`;

  const nextActionByStatus: Record<string, { title: string; description: string; cta: string; link: string }> = {
    KYC_PENDING: {
      title: 'KYC Under Review',
      description: 'Your solicitor is reviewing your KYC documents. We will notify you once compliance clears.',
      cta: 'Message Solicitor',
      link: '/app/messages',
    },
    SUBSCRIPTION_COMPLETED_AWAITING_CONFIRMATION: {
      title: 'Subscription Pending Confirmation',
      description: 'Your subscription pack is completed. Awaiting solicitor confirmation.',
      cta: 'View Subscription Pack',
      link: '/app/documents?folder=03_Subscription_Documents',
    },
    ADMIN_FUNDS_CONFIRMED: {
      title: 'Funds Confirmed',
      description: 'Administrator confirmed receipt. Share certificate will be uploaded next.',
      cta: 'View Timeline',
      link: '/app/onboarding',
    },
  };

  const action = nextActionByStatus[status] ?? {
    title: 'Portfolio Active',
    description:
      'Your onboarding flow is up to date. Review your latest documents or message support when needed.',
    cta: 'Open Documents',
    link: '/app/documents',
  };

  return (
    <div className="space-y-8 w-full px-4 sm:px-6 lg:px-8 animate-in fade-in duration-500">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="space-y-2">
          <h1 className="text-3xl font-bold text-text-primary tracking-tight">
            {(user?.investorProfile?.metadata as any)?.investmentVehicle === 'CORPORATE' && (user?.investorProfile?.metadata as any)?.companyName 
              ? (user?.investorProfile?.metadata as any).companyName 
              : 'My Portfolio'}
          </h1>
          <div className="flex flex-wrap items-center gap-y-1 gap-x-2 text-text-secondary text-xs sm:text-sm">
            <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-md bg-surface-muted border border-border text-[9px] sm:text-[10px] font-bold text-text-secondary whitespace-nowrap">
              {(user?.investorProfile?.metadata as any)?.investmentVehicle || 'INDIVIDUAL'}
            </span>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card className="p-5 border-border bg-surface">
          <p className="text-[11px] uppercase tracking-wider font-semibold text-text-secondary mb-2">Current Stage</p>
          <p className="text-xl font-bold text-text-primary">{currentStep}</p>
          <p className="text-xs text-text-secondary mt-1">Step {currentStepIndex + 1} of {ONBOARDING_STEPS.length}</p>
        </Card>
        <Card className="p-5 border-border bg-surface">
          <p className="text-[11px] uppercase tracking-wider font-semibold text-text-secondary mb-2">Completion</p>
          <p className="text-xl font-bold text-text-primary">{completionPercent}%</p>
          <div className="mt-3 h-2 w-full rounded-full bg-surface-muted overflow-hidden">
            <div className="h-full rounded-full bg-primary" style={{ width: `${completionPercent}%` }} />
          </div>
          <p className="text-xs text-text-secondary mt-1">{completionSubtext}</p>
        </Card>
        <Card className="p-5 border-border bg-surface">
          <p className="text-[11px] uppercase tracking-wider font-semibold text-text-secondary mb-2">Message Support</p>
          <div className="flex items-center gap-2 text-text-primary font-bold text-xl">
            <MessageSquare size={18} className="text-primary" />
            Send a message
          </div>
          <p className="text-xs text-text-secondary mt-1">Contact support with questions about onboarding or documents.</p>
          <Button asChild variant="ghost" size="sm" className="mt-3 -ml-3 w-fit text-primary hover:bg-primary/5">
            <Link to="/app/messages" className="inline-flex items-center gap-2">
              Open Messages
              <ArrowUpRight size={14} />
            </Link>
          </Button>
        </Card>
      </div>


      <Card className="p-6 border-border relative overflow-hidden">
        <div className="absolute inset-x-0 top-0 h-16 bg-gradient-to-r from-primary/10 via-primary/5 to-transparent pointer-events-none" />
        <div className="relative">
          <div className="flex items-center justify-between mb-8">
            <h2 className="text-lg font-bold text-text-primary tracking-tight">Onboarding Progress</h2>
            <StatusPill status={status} />
          </div>
          <div className="py-2">
            <PhaseProgressIndicator
              currentStatus={status}
              metadata={(user?.investorProfile?.metadata as Record<string, any> | undefined) || null}
              layout="responsive"
            />
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-stretch">
        <Card className="p-6 border-border overflow-hidden h-full flex flex-col bg-surface relative">
          <div className="absolute -right-10 -top-10 h-28 w-28 rounded-full bg-primary/10" />
          <div className="relative">
            <p className="text-xs font-semibold text-text-secondary uppercase tracking-wider mb-2">
              Next Priority
            </p>
            <h3 className="text-lg font-bold text-text-primary">{action.title}</h3>
            <p className="text-sm text-text-secondary leading-relaxed mt-3">{action.description}</p>
          </div>
          <div className="mt-auto pt-6">
            <Button asChild className="w-full sm:w-auto">
              <Link to={action.link} className="inline-flex items-center gap-2">
                {action.cta}
                <ArrowUpRight size={14} />
              </Link>
            </Button>
          </div>
        </Card>

        <Card className="p-0 border-border overflow-hidden h-full flex flex-col bg-surface">
          <div className="p-6 border-b border-border flex items-center justify-between bg-surface-muted/20">
            <h3 className="text-base font-bold text-text-primary">Recent Documents</h3>
            <Button variant="ghost" size="sm" asChild className="text-primary hover:text-primary-hover hover:bg-primary/5 rounded-lg">
              <Link to="/app/documents" className="flex items-center gap-2">
                View Library <TrendingUp size={14} />
              </Link>
            </Button>
          </div>
          <div className="divide-y divide-border">
            {recentDocuments.length === 0 ? (
              <div className="p-8 text-center text-sm text-text-secondary">No documents available yet.</div>
            ) : (
              recentDocuments.map((doc) => (
                <Link
                  key={doc.id}
                  to="/app/documents"
                  className="p-4 flex items-center justify-between hover:bg-surface-muted/50 transition-colors group cursor-pointer"
                >
                  <div className="flex items-center gap-4">
                    <div className="p-2.5 bg-primary/5 border border-primary/10 rounded-lg text-primary group-hover:bg-primary/10 transition-colors">
                      <FileCheck size={18} />
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-text-primary group-hover:text-primary transition-colors">
                        {doc.fileName}
                      </p>
                      <div className="mt-1 inline-flex items-center rounded-full border border-border bg-surface-muted px-2 py-0.5 text-[10px] font-semibold text-text-secondary">
                        {formatFolderLabel(doc.folderKey)}
                      </div>
                    </div>
                  </div>
                  <p className="text-xs text-text-secondary font-medium">{formatRelativeDocumentTime(doc.createdAt)}</p>
                </Link>
              ))
            )}
          </div>
        </Card>

        <Card className="p-6 border-border bg-surface h-full flex flex-col">
          <div className="flex items-center gap-4 mb-6">
            <div className={`h-12 w-12 rounded-xl flex items-center justify-center ${
              (user?.investorProfile?.metadata as any)?.investmentVehicle === 'CORPORATE' 
                ? 'bg-primary/10 text-primary' 
                : 'bg-success/10 text-success'
            }`}>
              {(user?.investorProfile?.metadata as any)?.investmentVehicle === 'CORPORATE' ? <Building2 size={22} /> : <CreditCard size={22} />}
            </div>
            <div>
              <p className="text-xs font-semibold text-text-secondary">
                {(user?.investorProfile?.metadata as any)?.investmentVehicle === 'CORPORATE' ? 'Institutional Portfolio' : 'Investment Capacity'}
              </p>
              <p className="text-2xl font-bold text-text-primary">
                {(user?.investorProfile?.metadata as any)?.currency || 'GBP'} {Number((user?.investorProfile?.metadata as any)?.totalInvestment || 0).toLocaleString()}
              </p>
            </div>
          </div>
        </Card>

        <Card className="p-6 bg-primary/10 border-primary/20 h-full flex flex-col relative overflow-hidden">
          <div className="absolute -right-10 -bottom-10 h-28 w-28 rounded-full bg-primary/15" />
          <div className="flex items-center gap-4 mb-4">
            <div className="h-10 w-10 bg-primary/10 text-primary rounded-lg flex items-center justify-center">
              <MessageSquare size={20} />
            </div>
            <div>
              <h3 className="text-sm font-bold text-text-primary">Message Support</h3>
              <p className="text-xs text-text-secondary">Direct line to your solicitor</p>
            </div>
          </div>
          <p className="text-sm text-text-secondary leading-relaxed mb-6">
            Need clarity on onboarding or documents? Send a secure message and receive guided support from your assigned team.
          </p>
          <div className="mt-auto">
            <Button asChild className="w-full sm:w-auto">
              <Link to="/app/messages" className="inline-flex items-center gap-2">
                Send Message
                <ArrowUpRight size={14} />
              </Link>
            </Button>
          </div>
        </Card>
      </div>
    </div>
  );
}
