import { useState, useEffect } from 'react';
import { useAuth } from '../../contexts/AuthContext';
import { useNavigate, Link } from 'react-router-dom';
import { ShieldCheck, Lock, Mail, ChevronRight, User, Briefcase, BarChart3, Scale, Megaphone } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Input } from '../../components/ui/Input';
import { PasswordInput } from '../../components/ui/PasswordInput';
import { Card } from '../../components/ui/Card';
import { BrandLogo } from '../../components/ui/BrandLogo';
import { ThemeToggle } from '../../components/ui/ThemeToggle';
import { normalizeEmailInput } from '../../lib/email';

export default function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const { login, user } = useAuth();
  const navigate = useNavigate();

  useEffect(() => {
    if (user) {
      navigate('/app/dashboard');
    }
  }, [user, navigate]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError('');
    try {
      const res = await login({ email, password });
      if (res.passwordSetupRequired) {
        navigate('/auth/setup-password', { state: { tempToken: res.tempToken, email, requiresAvatar: res.requiresAvatar } });
      } else if (res.mfaRequired) {
        navigate('/auth/2fa', { state: { tempToken: res.tempToken, email: res.email || email } });
      } else {
        navigate('/app/dashboard');
      }
    } catch (err: any) {
      setError(err.response?.data?.message || 'Login failed.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-background flex flex-col">
      <header className="px-6 py-6 flex justify-between items-center max-w-[1200px] mx-auto w-full">
         <div className="flex items-center gap-3">
          <a href="https://www.aurusic.com" target="_blank" rel="noopener noreferrer">
            <BrandLogo className="h-10 w-auto" />
          </a>
         </div>
         <div className="flex items-center gap-4">
            <ThemeToggle />
            <div className="flex items-center gap-2 px-3 py-1 rounded-full bg-surface-muted border border-border">
               <div className="h-2 w-2 rounded-full bg-success animate-pulse" />
               <span className="hidden sm:inline text-xs font-medium text-text-secondary">System Operational</span>
            </div>
         </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-6 py-12">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 max-w-[1200px] w-full">
          {/* Left: Role Selection */}
          <div className="lg:col-span-7 space-y-8">
            <div className="space-y-4">
               <h1 className="text-4xl lg:text-5xl font-bold text-text-primary tracking-tight">Gateway to Excellence.</h1>
               <p className="text-lg text-text-secondary">Choose your specialized portal for the most efficient workflow.</p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
               <RoleCard 
                  to="/login/investor" 
                  icon={User} 
                  title="Investor" 
                  desc="Portfolio & Onboarding" 
                  className="hover:border-primary/50 hover:shadow-md"
               />
               <RoleCard 
                  to="/login/solicitor" 
                  icon={Scale} 
                  title="Solicitor" 
                  desc="Legal & Compliance" 
                   className="hover:border-primary/50 hover:shadow-md"
               />
               <RoleCard 
                  to="/login/manager" 
                  icon={BarChart3} 
                  title="Manager" 
                  desc="Performance & Asset Ops" 
                   className="hover:border-primary/50 hover:shadow-md"
               />
                <RoleCard 
                   to="/login/admin" 
                   icon={Briefcase} 
                   title="Administrator" 
                   desc="Investor Lifecycle" 
                    className="hover:border-primary/50 hover:shadow-md"
                />
                <RoleCard 
                   to="/login/super-admin" 
                   icon={ShieldCheck} 
                   title="Super Admin" 
                   desc="Global Infrastructure" 
                   className="hover:border-primary/50 hover:shadow-md "
                />
                <RoleCard 
                   to="/login/marketing" 
                   icon={Megaphone} 
                   title="Marketing" 
                   desc="Investor Intake" 
                   className="hover:border-primary/50 hover:shadow-md"
                />
                <RoleCard 
                   to="/login/broker" 
                   icon={Briefcase} 
                   title="Broker" 
                   desc="Broker & Documents" 
                   className="hover:border-primary/50 hover:shadow-md"
                />
            </div>
          </div>

          {/* Right: Quick Login */}
          <div className="lg:col-span-5 flex items-center justify-center">
             <Card className="w-full max-w-sm border-border p-8">
                <div className="mb-8">
                  <h2 className="text-2xl font-bold text-text-primary">Quick Entry</h2>
                  <p className="text-sm text-text-secondary mt-1">Access your account securely</p>
                </div>
                
                <form onSubmit={handleSubmit} className="space-y-6">
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-text-primary">Email</label>
                    <div className="relative">
                      <Mail className="absolute left-3 top-1/2 -translate-y-1/2 text-text-secondary" size={16} />
                      <Input
                        type="email"
                        value={email}
                        onChange={(e) => setEmail(normalizeEmailInput(e.target.value))}
                        className="pl-9"
                        placeholder="name@email.com"
                        required
                      />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <div className="flex justify-between items-center">
                      <label className="text-sm font-medium text-text-primary">Password</label>
                      <Link to="/forgot-password" title="Lost Access?" className="text-xs font-medium text-primary hover:underline">Forgot password?</Link>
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
                    <div className="p-3 bg-danger/10 border border-danger/20 rounded-lg text-danger text-sm text-center font-medium">
                      {error}
                    </div>
                  )}

                  <Button
                    type="submit"
                    disabled={isLoading}
                    className="w-full"
                    size="lg"
                  >
                    {isLoading ? 'Decrypting...' : 'Sign in'}
                  </Button>
                </form>
             </Card>
          </div>
        </div>
      </main>

      <footer className="px-8 py-6 text-center text-xs text-text-secondary opacity-60">
         Secured by Aurus Vault Infrastructure • 2FA Enabled
      </footer>
    </div>
  );
}

function RoleCard({ to, icon: Icon, title, desc, className }: any) {
   return (
      <Link to={to} className="block group">
        <Card className={`h-full transition-all duration-200 border-border group-hover:-translate-y-1 ${className}`}>
           <div className="flex items-start gap-4">
             <div className="p-3 rounded-lg bg-surface-muted group-hover:bg-surface text-text-secondary group-hover:text-primary transition-colors">
                <Icon size={24} />
             </div>
             <div className="flex-1">
               <div className="flex items-center justify-between">
                  <h3 className="font-semibold text-text-primary group-hover:text-primary transition-colors">{title}</h3>
                  <ChevronRight size={16} className="text-text-secondary opacity-0 group-hover:opacity-100 transition-all transform group-hover:translate-x-1" />
               </div>
               <p className="text-sm text-text-secondary mt-1">{desc}</p>
             </div>
           </div>
        </Card>
      </Link>
   );
}

