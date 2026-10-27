import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowUpRight,
  BarChart3,
  Lock,
  Mail,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Input } from '../../components/ui/Input';
import { PasswordInput } from '../../components/ui/PasswordInput';
import { BrandLogo } from '../../components/ui/BrandLogo';
import { ThemeToggle } from '../../components/ui/ThemeToggle';
import {
  DEFAULT_LOGIN_PATH,
  DEFAULT_POST_LOGIN_PATH,
} from '../../lib/authRouting';
import { normalizeEmailInput } from '../../lib/email';

const investorHighlights = [
  {
    title: 'Structured access to essential housing',
    body: 'Review your commitments, monitor onboarding progress, and keep sensitive documents in one secure place.',
  },
  {
    title: 'Built for long-term clarity',
    body: 'A concise view of investment materials, reporting, and compliance milestones without operational noise.',
  },
];

const investorMetrics = [
  { label: 'Income-led strategy', value: 'Stable reporting' },
  { label: 'Governed workflow', value: 'Protected access' },
  { label: 'Investor support', value: 'Personal guidance' },
];

export default function InvestorLoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const { login, user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const redirectPath = DEFAULT_POST_LOGIN_PATH;
  const resolvedLoginPath = location.pathname;

  useEffect(() => {
    if (user) {
      navigate(user.role === 'INVESTOR' ? redirectPath : DEFAULT_POST_LOGIN_PATH, {
        replace: true,
      });
    }
  }, [navigate, redirectPath, user]);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setIsLoading(true);
    setError('');

    try {
      const result = await login({ email, password, role: 'INVESTOR' });

      if (result.passwordSetupRequired) {
        navigate('/auth/setup-password', {
          state: {
            tempToken: result.tempToken,
            email,
            requiresAvatar: result.requiresAvatar,
            redirectPath,
            loginPath: resolvedLoginPath,
          },
        });
        return;
      }

      if (result.mfaRequired) {
        navigate('/auth/2fa', {
          state: {
            tempToken: result.tempToken,
            email: result.email || email,
            redirectPath,
            loginPath: resolvedLoginPath,
          },
        });
        return;
      }

      navigate(redirectPath);
    } catch (err: any) {
      setError(err.response?.data?.message || 'Authentication failed.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="relative min-h-screen overflow-hidden bg-background">
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_left,rgba(24,41,82,0.18),transparent_28%),radial-gradient(circle_at_right,rgba(233,178,53,0.12),transparent_30%)] dark:bg-[radial-gradient(circle_at_top_left,rgba(233,178,53,0.08),transparent_24%),radial-gradient(circle_at_right,rgba(213,199,155,0.08),transparent_30%)]" />

      <div className="relative z-10 mx-auto flex min-h-screen w-full max-w-[1440px] flex-col px-5 py-5 sm:px-6 sm:py-6 lg:px-8 lg:py-8">
        <header className="mb-8 flex items-center justify-between">
          <a href="https://www.aurusic.com" target="_blank" rel="noopener noreferrer">
          <BrandLogo className="h-9 w-auto sm:h-10" />
          </a>
          <div className="flex items-center gap-3">
            <div className="hidden items-center gap-2 rounded-full border border-border/80 bg-surface/80 px-3 py-1.5 text-xs text-text-secondary shadow-sm backdrop-blur sm:flex">
              <span className="h-2 w-2 rounded-full bg-success" />
              <span>Secure investor access</span>
            </div>
            <ThemeToggle />
          </div>
        </header>

        <main className="grid flex-1 items-stretch gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(420px,620px)]">
          <section className="relative overflow-hidden rounded border  bg-[rgb(24,41,82)] text-white  dark:border-border dark:bg-[linear-gradient(135deg,rgba(22,22,22,0.98),rgba(38,38,38,0.96))] dark:shadow-[0_24px_80px_rgba(0,0,0,0.45)]">
   
            <div className="relative flex h-full flex-col justify-between gap-10 p-7 sm:p-10 lg:p-12">
              <div className="max-w-[560px] space-y-8">
                <div className="space-y-5">
                  {/* <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/8 px-4 py-2 text-sm text-white/88 backdrop-blur">
                    <ShieldCheck size={16} className="text-[rgb(233,178,53)]" />
                    <span>Investor portal</span>
                  </div> */}

                  <div className="space-y-4">
                    <h1 className="max-w-[19ch] text-4xl font-bold leading-[1.02] tracking-tight text-white sm:text-5xl lg:text-6xl">
                      Structured investment in essential housing
                    </h1>
                    <p className="max-w-[58ch] text-base leading-7 text-white/90 sm:text-lg">
                      Access a calmer view of your portfolio journey, from onboarding and
                      compliance to reporting and secure communication.
                    </p>
                  </div>
                </div>

             

                <div className="grid gap-4 md:grid-cols-2">
                  {investorHighlights.map((item) => (
                    <div
                      key={item.title}
                      className="rounded-[1.25rem] border border-white/14 bg-white/6 p-5 backdrop-blur-sm"
                    >
                      <p className="text-lg font-semibold leading-6 text-white">{item.title}</p>
                      <p className="mt-2 text-sm leading-6 text-white/70">{item.body}</p>
                    </div>
                  ))}
                </div>
              </div>

              <div className="grid gap-4 border-t border-white/14 pt-6 sm:grid-cols-3">
                {investorMetrics.map((item) => (
                  <div key={item.label} className="space-y-1">
                    <p className="text-lg font-semibold text-white">{item.value}</p>
                    <p className="text-sm text-white/60">{item.label}</p>
                  </div>
                ))}
              </div>
            </div>
          </section>

          <section className="flex items-center justify-center">
            <Card className="relative w-full max-w-[620px] overflow-hidden card border-border/80 bg-surface/92 p-6  backdrop-blur sm:p-8 lg:p-10 dark:bg-surface/96 dark:shadow-[0_22px_60px_rgba(0,0,0,0.35)]">
              <div className="absolute inset-x-0 top-0 h-1 bg-[rgb(233,178,53)] dark:bg-primary" />

              <div className="mb-8 flex items-start justify-between gap-4">
                <div className="space-y-4">
                  <Button
                    asChild
                    variant="ghost"
                    size="sm"
                    className="-ml-2 h-auto px-2 py-1.5 text-text-secondary hover:text-text-primary"
                  >
                    <Link to={DEFAULT_LOGIN_PATH}>
                      <ArrowLeft size={16} className="mr-2" />
                      Back to role selection
                    </Link>
                  </Button>

                  <div className="space-y-4">
                    <div className="space-y-2">
                      <h2 className="text-3xl font-bold tracking-tight text-text-primary">
                        Welcome back
                      </h2>
                      <p className="max-w-[34ch] text-sm leading-6 text-text-secondary">
                        Sign in to review portfolio activity, onboarding progress, and
                        secure investor updates.
                      </p>
                    </div>
                  </div>
                </div>

                <div className="hidden rounded-2xl border border-border/70 bg-surface-muted/55 p-3 text-primary sm:block dark:bg-surface-muted/45">
                  <BarChart3 size={22} />
                </div>
              </div>

              <form onSubmit={handleSubmit} className="space-y-6">
                <div className="space-y-2">
                  <label className="text-sm font-medium text-text-primary">
                    Email address
                  </label>
                  <div className="relative">
                    <Mail
                      className="absolute left-3 top-1/2 z-10 -translate-y-1/2 text-text-secondary"
                      size={16}
                    />
                    <Input
                      type="email"
                      value={email}
                      onChange={(event) => setEmail(normalizeEmailInput(event.target.value))}
                      className="pl-9"
                      placeholder="name@company.com"
                      required
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-4">
                    <label className="text-sm font-medium text-text-primary">
                      Password
                    </label>
                    <Link
                      to="/forgot-password"
                      title="Recover access"
                      className="text-sm text-primary hover:underline"
                    >
                      Forgot password?
                    </Link>
                  </div>
                  <PasswordInput
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    leftIcon={<Lock size={16} />}
                    placeholder="Enter your password"
                    required
                  />
                </div>

                {error ? (
                  <div className="flex items-start gap-3 rounded-[1rem] border border-danger/20 bg-danger/8 p-3 text-sm text-danger">
                    <ShieldCheck size={16} className="mt-0.5 shrink-0" />
                    <span>{error}</span>
                  </div>
                ) : null}

                <Button type="submit" disabled={isLoading} className="h-12 w-full text-base">
                  {isLoading ? 'Signing in...' : 'Sign in'}
                </Button>
              </form>

              <div className="mt-6 rounded-[1.25rem] border border-border/70 bg-surface-muted/35 p-4 dark:bg-surface-muted/25">
                <div className="flex items-start gap-3">
                  <div className="rounded-full bg-primary/10 p-2 text-primary dark:bg-primary/15">
                    <Lock size={16} />
                  </div>
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-text-primary">
                      Security-first access
                    </p>
                    <p className="text-sm leading-6 text-text-secondary">
                      Multi-step verification and controlled document access protect every
                      investor interaction.
                    </p>
                  </div>
                </div>
              </div>

              <div className="mt-6 flex items-center justify-between gap-4 border-t border-border/70 pt-5 text-sm text-text-secondary">
                <span>Managed by Aurus Vault</span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-full bg-success" />
                  Secure session controls
                </span>
              </div>

              <div className="mt-4 flex items-center justify-between gap-3 rounded-[1rem] bg-primary/[0.04] px-4 py-3 text-sm text-text-secondary dark:bg-primary/[0.08]">
                <span>Need access support?</span>
                <Link
                  to="/forgot-password"
                  className="inline-flex items-center gap-1 text-primary hover:underline"
                >
                  Recover account
                  <ArrowUpRight size={14} />
                </Link>
              </div>
            </Card>
          </section>
        </main>
      </div>
    </div>
  );
}
