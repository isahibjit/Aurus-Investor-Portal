import React, { useState, useEffect } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { useNavigate, Link, useLocation } from 'react-router-dom';
import { ShieldCheck, Mail, Lock, Server, Briefcase, ArrowLeft } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { PasswordInput } from '../../components/ui/PasswordInput';
import { Card } from '../../components/ui/Card';
import { BrandLogo } from '../../components/ui/BrandLogo';
import { ThemeToggle } from '../../components/ui/ThemeToggle';
import { DEFAULT_LOGIN_PATH, DEFAULT_POST_LOGIN_PATH } from '../../lib/authRouting';
import { normalizeEmailInput } from '../../lib/email';

interface LoginPageProps {
  role: 'INVESTOR' | 'SOLICITOR' | 'ADMIN' | 'SUPER_ADMIN' | 'FUND_MANAGER' | 'MARKETING' | 'BROKER';
  title: string;
  subtitle: string;
  brandText: string;
  accentColor: string;
  stats?: { label: string; value: string | React.ReactNode }[];
  redirectPath?: string;
  loginPath?: string;
}

export default function GenericLoginPage({
  role,
  title,
  subtitle,
  brandText,
  accentColor,
  stats,
  redirectPath = DEFAULT_POST_LOGIN_PATH,
  loginPath,
}: LoginPageProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const { login, user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const resolvedLoginPath = loginPath || location.pathname;

  useEffect(() => {
    if (user) {
      navigate(user.role === role ? redirectPath : DEFAULT_POST_LOGIN_PATH, { replace: true });
    }
  }, [user, role, navigate, redirectPath]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError('');
    try {
      const res = await login({ email, password, role });
      if (res.passwordSetupRequired) {
        navigate('/auth/setup-password', {
          state: {
            tempToken: res.tempToken,
            email,
            requiresAvatar: res.requiresAvatar,
            redirectPath,
            loginPath: resolvedLoginPath,
          },
        });
      } else if (res.mfaRequired) {
        navigate('/auth/2fa', {
          state: {
            tempToken: res.tempToken,
            email: res.email || email,
            redirectPath,
            loginPath: resolvedLoginPath,
          },
        });
      } else {
        navigate(redirectPath);
      }
    } catch (err: any) {
      setError(err.response?.data?.message || 'Authentication failed.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-background flex flex-col relative overflow-x-hidden">
      <div className="absolute inset-0 flex flex-col lg:flex-row pointer-events-none">
        <div className={`w-full lg:w-[55%] ${accentColor ? accentColor : 'bg-primary'} dark:bg-background relative overflow-hidden hidden lg:block`}>
          <div className="absolute top-0 left-0 w-full h-full opacity-30 bg-[radial-gradient(circle_at_top_right,rgba(255,255,255,0.2),transparent_70%)] dark:opacity-10" />
        </div>
        <div className="w-full lg:w-[45%] bg-surface dark:bg-background flex-1" />
      </div>

      <header className="w-full z-50 relative">
        <div className="flex lg:hidden items-center justify-between px-6 py-5">
          <BrandLogo className="h-8 w-auto" />
          <div className="flex items-center gap-3">
            <ThemeToggle />
            <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-surface-muted/50 backdrop-blur-sm border border-border">
              <div className="h-2 w-2 rounded-full bg-success animate-pulse" />
            </div>
          </div>
        </div>

        <div className="hidden lg:flex w-full">
          <div className="w-[55%]" />
          <div className="w-[45%] flex justify-between items-center px-8 py-6">
            <BrandLogo className="h-10 w-auto" />
            <div className="flex items-center gap-4">
              <ThemeToggle />
              <div className="flex items-center gap-2 px-3 py-1 rounded-full bg-surface-muted/50 backdrop-blur-sm border border-border">
                <div className="h-2 w-2 rounded-full bg-success animate-pulse" />
                <span className="text-xs font-medium text-text-secondary">System Operational</span>
              </div>
            </div>
          </div>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-6 py-12 relative z-10 w-full">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 max-w-[1200px] w-full items-center">
          <div className="lg:col-span-7 space-y-8 hidden lg:block text-white">
            <div className="space-y-4">
              <div className="flex items-center gap-4 mb-4">
                <div className="h-12 w-12 bg-white/10 backdrop-blur-md rounded-xl flex items-center justify-center text-white border border-white/20 shadow-xl">
                  {role === 'INVESTOR' && <ShieldCheck size={28} />}
                  {role === 'SOLICITOR' && <Lock size={28} />}
                  {role === 'ADMIN' && <Server size={28} />}
                  {role === 'SUPER_ADMIN' && <ShieldCheck size={28} />}
                  {role === 'MARKETING' && <Mail size={28} />}
                  {role === 'FUND_MANAGER' && <ShieldCheck size={28} />}
                  {role === 'BROKER' && <Briefcase size={28} />}
                </div>
                <div>
                  <p className="text-xs text-white/60 font-black tracking-[0.2em] uppercase">Aurus Protocol</p>
                  <h2 className="text-xl font-black tracking-tight uppercase text-white">{brandText}</h2>
                </div>
              </div>

              <h1 className="text-4xl lg:text-5xl font-bold tracking-tight leading-tight text-white drop-shadow-[0_4px_20px_rgba(0,0,0,0.35)]">
                {title}
              </h1>
              <p className="text-lg text-white/80 font-medium leading-relaxed max-w-lg">
                {subtitle}
              </p>
            </div>

            <div className="pt-10 border-t border-white/20">
              <div className="flex items-center gap-2 text-xs text-white/40 font-bold uppercase tracking-widest mb-6">
                <ShieldCheck size={14} className="text-white/30" />
                <span>FCA Regulated & ISO 27001 Certified</span>
              </div>
              <div className="grid grid-cols-3 gap-8">
                {stats?.map((stat, i) => (
                  <div key={i}>
                    <p className="text-2xl font-black mb-1 text-white">{stat.value}</p>
                    <p className="text-[10px] text-white/40 font-black uppercase tracking-widest">{stat.label}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="lg:col-span-5 w-full flex flex-col items-center">
            <div className="lg:hidden w-full mb-10 space-y-8 text-left">
              <div className="space-y-4">
                <h1 className="text-4xl font-bold text-text-primary tracking-tight leading-tight">{title}</h1>
                <p className="text-lg text-text-secondary leading-relaxed">{subtitle}</p>
              </div>
            </div>

            <Card className="w-full p-8 lg:p-10 border-border shadow-2xl bg-surface/80 backdrop-blur-xl">
              <div className="mb-6">
                <Button
                  asChild
                  variant="ghost"
                  size="sm"
                  className="group -ml-2 h-auto px-2 py-1.5 text-text-secondary hover:text-text-primary"
                >
                  <Link to={DEFAULT_LOGIN_PATH}>
                    <ArrowLeft size={16} className="mr-2 transition-transform duration-200 group-hover:-translate-x-0.5" />
                    Back to role selection
                  </Link>
                </Button>
              </div>

              <div className="mb-8 text-left">
                <h2 className="text-2xl font-bold text-text-primary mb-1">Welcome back</h2>
                <p className="text-sm text-text-secondary">
                  Please enter your details to login to your {role.toLowerCase().replace('_', ' ')} workspace.
                </p>
              </div>

              <form onSubmit={handleSubmit} className="space-y-6">
                <div className="space-y-2">
                  <label className="text-sm font-medium text-text-primary">Professional Identity</label>
                  <div className="relative">
                    <Mail className="absolute left-3 top-1/2 z-10 -translate-y-1/2 text-text-secondary" size={16} />
                    <Input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(normalizeEmailInput(e.target.value))}
                      className="pl-9"
                      placeholder="name@company.com"
                      required
                    />
                  </div>
                </div>

                <div className="space-y-2">
                  <div className="flex justify-between items-center">
                    <label className="text-sm font-medium text-text-primary">Password</label>
                    <Link to="/forgot-password" title="Recover Access" className="text-xs font-medium text-primary hover:underline">
                      Forgot password?
                    </Link>
                  </div>
                  <PasswordInput
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    leftIcon={<Lock size={16} />}
                    placeholder="Enter your password"
                    required
                  />
                </div>

                {error && (
                  <div className="p-3 bg-danger/10 border border-danger/20 rounded-lg flex items-center gap-3 text-danger text-sm font-medium">
                    <ShieldCheck size={16} />
                    {error}
                  </div>
                )}

                <Button type="submit" disabled={isLoading} className="w-full" size="lg">
                  {isLoading ? 'Signing in...' : 'Sign in'}
                </Button>
              </form>
            </Card>

            <p className="mt-8 text-center text-xs text-text-secondary/60">
              Managed Security by <span className="text-text-primary font-bold">AURUS VAULT</span>.<br /> Unauthorized access is strictly prohibited.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
