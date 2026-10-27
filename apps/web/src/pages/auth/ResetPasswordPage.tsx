import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, ShieldCheck } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { PasswordInput } from '../../components/ui/PasswordInput';
import { BrandLogo } from '../../components/ui/BrandLogo';
import { ThemeToggle } from '../../components/ui/ThemeToggle';
import { useAuth } from '../../contexts/AuthContext';

export default function ResetPasswordPage() {
  const [searchParams] = useSearchParams();
  const token = useMemo(
    () => searchParams.get('token')?.trim() || '',
    [searchParams],
  );
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const { resetPassword } = useAuth();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!token) {
      setError('This reset link is invalid or incomplete.');
      return;
    }

    if (newPassword.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }

    if (!/[A-Za-z]/.test(newPassword) || !/\d/.test(newPassword)) {
      setError('Password must include at least one letter and one number.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setIsLoading(true);
    try {
      await resetPassword(token, newPassword);
      setSubmitted(true);
    } catch (err: any) {
      setError(
        err.response?.data?.message ||
          'Unable to reset password. Please request a new link and try again.',
      );
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-background flex flex-col relative overflow-x-hidden">
      <div className="absolute inset-0 flex flex-col lg:flex-row pointer-events-none">
        <div className="w-full lg:w-[55%] bg-primary dark:bg-background relative overflow-hidden hidden lg:block">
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
                  <ShieldCheck size={28} />
                </div>
                <div>
                  <p className="text-xs text-white/60 font-black tracking-[0.2em] uppercase">Aurus Protocol</p>
                  <h2 className="text-xl font-black tracking-tight uppercase text-white">Password Reset</h2>
                </div>
              </div>

              <h1 className="text-4xl lg:text-5xl font-bold tracking-tight leading-tight text-white drop-shadow-[0_4px_20px_rgba(0,0,0,0.35)]">
                Set a new secure password.
              </h1>
              <p className="text-lg text-white/80 font-medium leading-relaxed max-w-lg">
                Use a strong password with at least one letter and one number to restore account access.
              </p>
            </div>
          </div>

          <div className="lg:col-span-5 w-full flex flex-col items-center">
            {!submitted ? (
              <Card className="w-full p-8 lg:p-10 border-border shadow-2xl bg-surface/80 backdrop-blur-xl">
                <Link
                  to="/login"
                  className="flex items-center gap-2 text-sm text-text-secondary hover:text-text-primary transition-all mb-8 w-fit"
                >
                  <ArrowLeft size={14} />
                  Back to Login
                </Link>

                <div className="mb-8 text-left">
                  <h2 className="text-2xl font-bold text-text-primary mb-1">Choose a New Password</h2>
                  <p className="text-sm text-text-secondary leading-relaxed">
                    This reset link can be used once. If it has expired, request a new password reset from the login page.
                  </p>
                </div>

                <form onSubmit={handleSubmit} className="space-y-6">
                  <div className="space-y-2">
                    <label className="text-sm font-medium text-text-primary">New Password</label>
                    <PasswordInput
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      placeholder="At least 8 characters"
                      required
                    />
                    <p className="text-xs text-text-secondary">Use at least one letter and one number.</p>
                  </div>

                  <div className="space-y-2">
                    <label className="text-sm font-medium text-text-primary">Confirm Password</label>
                    <PasswordInput
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter password"
                      required
                    />
                  </div>

                  {error && (
                    <div className="rounded-lg border border-danger/20 bg-danger/10 p-3 text-sm font-medium text-danger">
                      {error}
                    </div>
                  )}

                  <Button type="submit" className="w-full" size="lg" disabled={isLoading || !token}>
                    {isLoading ? 'Resetting password...' : 'Reset Password'}
                  </Button>
                </form>
              </Card>
            ) : (
              <Card className="w-full p-8 lg:p-10 border-border shadow-2xl bg-surface/80 backdrop-blur-xl text-center">
                <div className="h-20 w-20 bg-success/10 text-success rounded-full flex items-center justify-center mx-auto mb-8">
                  <CheckCircle2 size={40} />
                </div>
                <h2 className="text-2xl font-bold text-text-primary mb-4">Password Updated</h2>
                <p className="text-sm text-text-secondary leading-relaxed mb-10">
                  Your password has been reset successfully. You can now sign in with your new credentials.
                </p>
                <Button variant="outline" asChild className="w-full" size="lg">
                  <Link to="/login">Return to Login</Link>
                </Button>
              </Card>
            )}

            <p className="mt-8 text-center text-xs text-text-secondary/60">
              Managed Security by <span className="text-text-primary font-bold">AURUS VAULT</span>.<br /> Unauthorized access is strictly prohibited.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
