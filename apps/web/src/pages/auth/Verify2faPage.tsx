import { useState, useEffect } from 'react';
import { useLocation, useNavigate, Navigate } from 'react-router-dom';
import { useAuth } from '../../contexts/AuthContext';
import { ShieldCheck, ChevronRight, ArrowLeft } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { DEFAULT_LOGIN_PATH, DEFAULT_POST_LOGIN_PATH } from '../../lib/authRouting';

function maskEmail(email?: string) {
  if (!email || !email.includes('@')) return 'u***@aurus.com';
  const [local, domain] = email.split('@');
  const safeLocal = local.length <= 2 ? `${local[0] || '*'}*` : `${local.slice(0, 2)}***`;
  return `${safeLocal}@${domain}`;
}

export default function Verify2faPage() {
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isResending, setIsResending] = useState(false);
  const dev2faCodeHint = import.meta.env.DEV ? import.meta.env.VITE_DEV_2FA_CODE?.trim() : '';
  const showDev2faCodeHint = Boolean(dev2faCodeHint && /^\d{6}$/.test(dev2faCodeHint));
  const location = useLocation();
  const navigate = useNavigate();
  const stateTempToken = location.state?.tempToken as string | undefined;
  const [tempToken, setTempToken] = useState<string | undefined>(stateTempToken);
  const [statusMessage, setStatusMessage] = useState('');
  const loginEmail = location.state?.email as string | undefined;
  const redirectPath = (location.state?.redirectPath as string | undefined) || DEFAULT_POST_LOGIN_PATH;
  const loginPath = (location.state?.loginPath as string | undefined) || DEFAULT_LOGIN_PATH;
  const { verify2fa, resend2fa } = useAuth();

  const [timeLeft, setTimeLeft] = useState(300);

  useEffect(() => {
    const timer = setInterval(() => {
      setTimeLeft((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  const maskedEmail = maskEmail(loginEmail);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError('');
    setStatusMessage('');
    try {
      await verify2fa(code, tempToken);
      navigate(redirectPath, { replace: true });
    } catch (err: any) {
      setError(err.response?.data?.message || 'Invalid verification code. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  const handleResend = async () => {
    if (!tempToken) return;

    setIsResending(true);
    setError('');
    setStatusMessage('');

    try {
      const result = await resend2fa(tempToken);
      setTempToken(result?.tempToken || tempToken);
      setCode('');
      setTimeLeft(300);
      setStatusMessage('A new verification code has been sent to your email.');
    } catch (err: any) {
      setError(err.response?.data?.message || 'Unable to resend verification code.');
    } finally {
      setIsResending(false);
    }
  };

  if (!tempToken) return <Navigate to={loginPath} replace />;

  return (
    <div className="flex min-h-screen bg-background items-center justify-center p-6">
      <div className="w-full max-w-md">
        <div className="text-center mb-10">
          <div className="h-12 w-12 bg-primary/40 text-primary dark:bg-primary dark:text-white rounded-lg flex items-center justify-center font-bold mx-auto mb-4">A</div>
          <h1 className="text-2xl font-bold tracking-tight text-text-primary">Two-Factor Authentication</h1>
          <p className="text-sm text-text-secondary mt-2">
            We sent a 6-digit code to <span className="font-semibold text-text-primary">{maskedEmail}</span>
          </p>
        </div>

        <Card className="p-8 border-border shadow-md">
          <form onSubmit={handleSubmit} className="space-y-8">
            <div className="space-y-2">
              <label className="text-sm font-medium text-text-primary text-center block">
                Verification Code
              </label>

              <div className="relative flex justify-center">
                <input
                  type="text"
                  maxLength={6}
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
                  className="w-full text-center text-3xl font-mono tracking-[0.5em] px-4 py-4 bg-surface rounded-lg border border-border focus:outline-none focus:ring-2 focus:ring-primary/20 focus:border-primary transition-all text-text-primary placeholder:text-text-secondary/20"
                  placeholder="000000"
                  required
                  autoFocus
                />
              </div>
              <p className="text-xs text-center text-text-secondary">
                Code expires in {formatTime(timeLeft)}
              </p>
              {showDev2faCodeHint && (
                <p className="text-xs text-center text-primary font-semibold">
                  Dev code: {dev2faCodeHint}
                </p>
              )}
            </div>

            {statusMessage && !error && (
              <div className="p-3 bg-success/10 border border-success/20 rounded-lg flex items-center gap-3 text-success text-sm font-medium">
                <ShieldCheck size={16} />
                {statusMessage}
              </div>
            )}

            {error && (
              <div className="p-3 bg-danger/10 border border-danger/20 rounded-lg flex items-center gap-3 text-danger text-sm font-medium">
                <ShieldCheck size={16} />
                {error}
              </div>
            )}

            <Button
              type="submit"
              disabled={isLoading || code.length < 6}
              className="w-full"
              size="lg"
            >
              {isLoading ? 'Verifying...' : 'Verify & Continue'}
              {!isLoading && <ChevronRight size={16} className="ml-2" />}
            </Button>
          </form>

          <div className="mt-6 pt-6 border-t border-border flex justify-between items-center text-sm">
            <Button
              variant="ghost"
              size="sm"
              className="text-text-secondary hover:text-text-primary p-0 h-auto"
              onClick={handleResend}
              disabled={isResending || isLoading}
            >
              {isResending ? 'Resending...' : 'Resend Code'}
            </Button>

            <Button
              variant="ghost"
              size="sm"
              className="text-text-secondary hover:text-text-primary p-0 h-auto gap-1"
              onClick={() => navigate(loginPath)}
            >
              <ArrowLeft size={14} />
              Back to Login
            </Button>
          </div>
        </Card>

        <div className="mt-8 flex justify-center gap-4 text-xs text-text-secondary opacity-60">
          <span className="flex items-center gap-1"><ShieldCheck size={12} /> Secure Connection</span>
        </div>
      </div>
    </div>
  );
}

