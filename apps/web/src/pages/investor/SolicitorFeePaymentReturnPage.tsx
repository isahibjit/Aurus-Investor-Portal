import { useMemo } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  ArrowRight,
  CheckCircle2,
  Clock3,
  FileText,
  Loader2,
  Receipt,
  ShieldCheck,
  XCircle,
} from 'lucide-react';
import api from '../../lib/api';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { useAuth } from '../../contexts/AuthContext';

type SolicitorFeePaymentResponse = {
  amountPence: number;
  currency: string;
  payment?: {
    id: string;
    status: string;
    provider: string;
    paidAt?: string | null;
  } | null;
};

const formatMoney = (amountPence?: number | null, currency = 'gbp') =>
  new Intl.NumberFormat('en-GB', {
    style: 'currency',
    currency: currency.toUpperCase(),
  }).format((Number(amountPence || 0) || 0) / 100);

export default function SolicitorFeePaymentReturnPage() {
  const { result } = useParams();
  const location = useLocation();
  const { refreshUser } = useAuth();
  const searchParams = new URLSearchParams(location.search);
  const sessionId = searchParams.get('session_id');
  const isCancel = result === 'cancel';

  const { data, isLoading, isFetching } = useQuery({
    queryKey: ['investors', 'me', 'solicitor-fee-payment-return', sessionId],
    queryFn: async () => {
      const res = await api.get('/investors/me/solicitor-fee/payment');
      await refreshUser();
      return res.data as SolicitorFeePaymentResponse;
    },
    refetchInterval: (query) => {
      const payment = query.state.data?.payment;
      if (isCancel || payment?.status === 'SUCCEEDED') {
        return false;
      }
      return 3000;
    },
    staleTime: 0,
  });

  const paymentStatus = data?.payment?.status || (isCancel ? 'CANCELED' : 'PENDING');
  const isSucceeded = paymentStatus === 'SUCCEEDED';
  const amountLabel = formatMoney(data?.amountPence ?? 60000, data?.currency ?? 'gbp');

  const content = useMemo(() => {
    if (isCancel) {
      return {
        icon: XCircle,
        tone: 'text-warning bg-warning/10 border-warning/25',
        title: 'Payment was cancelled',
        description:
          'No solicitor fee payment was taken. You can return to onboarding and start Stripe Checkout again when you are ready.',
        primaryLabel: 'Return to onboarding',
        primaryTo: '/app/onboarding',
      };
    }

    if (isSucceeded) {
      return {
        icon: CheckCircle2,
        tone: 'text-success bg-success/10 border-success/25',
        title: 'Solicitor fee paid',
        description:
          'Stripe has confirmed your payment. Due diligence is now unlocked and your solicitor can continue the review.',
        primaryLabel: 'Continue onboarding',
        primaryTo: '/app/onboarding',
      };
    }

    return {
      icon: Clock3,
      tone: 'text-primary bg-primary/10 border-primary/25',
      title: 'Payment is being confirmed',
      description:
        'Stripe has received the payment result. We are waiting for final confirmation before unlocking due diligence.',
      primaryLabel: 'View onboarding',
      primaryTo: '/app/onboarding',
    };
  }, [isCancel, isSucceeded]);

  const Icon = content.icon;

  return (
    <div className="w-full max-w-5xl mx-auto space-y-6 animate-in fade-in duration-500">
      <section className="relative overflow-hidden rounded-2xl border border-border bg-surface shadow-sm">
        <div className="absolute inset-x-0 top-0 h-1 bg-primary" />
        <div className="grid grid-cols-1 lg:grid-cols-[1.2fr_0.8fr] gap-0">
          <div className="p-6 sm:p-8 lg:p-10">
            <div
              className={`inline-flex h-14 w-14 items-center justify-center rounded-2xl border ${content.tone}`}
            >
              <Icon size={28} />
            </div>
            <div className="mt-6 max-w-2xl">
              <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-text-primary">
                {content.title}
              </h1>
              <p className="mt-3 text-base text-text-secondary leading-relaxed">
                {content.description}
              </p>
            </div>

            <div className="mt-8 flex flex-col sm:flex-row gap-3">
              <Button asChild size="lg" className="gap-2">
                <Link to={content.primaryTo}>
                  {content.primaryLabel}
                  <ArrowRight size={16} />
                </Link>
              </Button>
              <Button asChild variant="outline" size="lg" className="gap-2">
                <Link to="/app/documents">
                  <FileText size={16} />
                  View documents
                </Link>
              </Button>
            </div>
          </div>

          <div className="border-t lg:border-t-0 lg:border-l border-border bg-surface-muted/30 p-6 sm:p-8 lg:p-10">
            <Card className="p-5 border-border bg-surface">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-sm font-semibold text-text-primary">Solicitor fee</p>
                  <p className="mt-2 text-3xl font-bold text-text-primary">{amountLabel}</p>
                </div>
                <Receipt size={22} className="text-primary" />
              </div>
              <div className="mt-5 space-y-3 text-sm">
                <div className="flex items-center justify-between gap-3 border-t border-border pt-3">
                  <span className="text-text-secondary">Payment status</span>
                  <span className="font-semibold text-text-primary">
                    {isLoading || isFetching ? 'Checking' : paymentStatus.toLowerCase()}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3 border-t border-border pt-3">
                  <span className="text-text-secondary">Provider</span>
                  <span className="font-semibold text-text-primary">
                    {data?.payment?.provider?.toLowerCase() || 'Stripe'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3 border-t border-border pt-3">
                  <span className="text-text-secondary">Reference</span>
                  <span className="font-mono text-xs font-semibold text-text-primary">
                    {sessionId ? sessionId.slice(-12) : 'Pending'}
                  </span>
                </div>
              </div>
            </Card>

            <div className="mt-4 rounded-xl border border-border bg-surface p-4">
              <div className="flex items-start gap-3">
                {isLoading || isFetching ? (
                  <Loader2 size={18} className="mt-0.5 animate-spin text-primary" />
                ) : (
                  <ShieldCheck size={18} className="mt-0.5 text-primary" />
                )}
                <div>
                  <p className="text-sm font-semibold text-text-primary">
                    Secure payment verification
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-text-secondary">
                    The platform updates your onboarding status from the Stripe webhook, not from the browser redirect alone.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
