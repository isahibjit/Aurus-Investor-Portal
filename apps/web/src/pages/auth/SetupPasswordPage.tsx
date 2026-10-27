import { useEffect, useMemo, useState } from 'react';
import { useLocation, useNavigate, Navigate, useSearchParams } from 'react-router-dom';
import { ShieldCheck, ChevronRight, ArrowLeft, Camera } from 'lucide-react';
import toast from 'react-hot-toast';
import { useAuth } from '../../contexts/AuthContext';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';
import { PasswordInput } from '../../components/ui/PasswordInput';
import { AvatarCropperDialog } from '../../components/ui/AvatarCropperDialog';
import { DEFAULT_LOGIN_PATH, DEFAULT_POST_LOGIN_PATH } from '../../lib/authRouting';

function maskEmail(email?: string) {
  if (!email || !email.includes('@')) return 'your email';
  const [local, domain] = email.split('@');
  const safeLocal = local.length <= 2 ? `${local[0] || '*'}*` : `${local.slice(0, 2)}***`;
  return `${safeLocal}@${domain}`;
}

export default function SetupPasswordPage() {
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [pendingAvatarFile, setPendingAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState<string | null>(null);
  const [isCropperOpen, setIsCropperOpen] = useState(false);
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const { completeAccountSetupPassword, completeFirstLoginPassword } = useAuth();

  const tempToken = location.state?.tempToken as string | undefined;
  const setupToken = searchParams.get('token')?.trim() || '';
  const loginEmail = location.state?.email as string | undefined;
  const isInviteSetup = Boolean(setupToken);
  const requiresAvatar = !isInviteSetup && location.state?.requiresAvatar === true;
  const redirectPath = (location.state?.redirectPath as string | undefined) || DEFAULT_POST_LOGIN_PATH;
  const loginPath = (location.state?.loginPath as string | undefined) || DEFAULT_LOGIN_PATH;
  const maskedEmail = useMemo(() => maskEmail(loginEmail), [loginEmail]);

  useEffect(() => {
    return () => {
      if (avatarPreview) {
        URL.revokeObjectURL(avatarPreview);
      }
    };
  }, [avatarPreview]);

  if (!tempToken && !setupToken) return <Navigate to={loginPath} replace />;

  const isSupportedImage = (file: File) =>
    file.type.startsWith('image/') || /\.(jpg|jpeg|png|webp)$/i.test(file.name);

  const handleAvatarSelected = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) {
      setAvatarFile(null);
      setAvatarPreview(null);
      return;
    }

    if (!isSupportedImage(file)) {
      setError('Avatar must be an image file.');
      return;
    }

    if (file.size > 8 * 1024 * 1024) {
      setError('Avatar image must be 8MB or smaller.');
      return;
    }

    setPendingAvatarFile(file);
    setIsCropperOpen(true);
    setError('');
  };

  const handleAvatarCropped = (file: File) => {
    const nextPreview = URL.createObjectURL(file);
    setAvatarFile(file);
    setAvatarPreview((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return nextPreview;
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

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

    if (requiresAvatar && !avatarFile) {
      setError('Please upload a profile image to continue.');
      return;
    }

    setIsLoading(true);
    try {
      const res = isInviteSetup
        ? await completeAccountSetupPassword(setupToken, newPassword)
        : await completeFirstLoginPassword(newPassword, tempToken as string, avatarFile);
      toast.success('Password set successfully.');
      navigate('/auth/2fa', {
        state: {
          tempToken: res.tempToken,
          email: res.email || loginEmail,
          redirectPath,
          loginPath,
        },
      });
    } catch (err: any) {
      setError(err.response?.data?.message || 'Unable to set password. Please request a new setup link and try again.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-background p-6">
      <div className="w-full max-w-md">
        <div className="mb-10 text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-lg bg-primary text-white font-bold">A</div>
          <h1 className="text-2xl font-bold tracking-tight text-text-primary">Set Your Password</h1>
          <p className="mt-2 text-sm text-text-secondary">
            {isInviteSetup ? (
              'Create a secure password to activate your Aurus account.'
            ) : (
              <>
                First login detected for <span className="font-semibold text-text-primary">{maskedEmail}</span>. Set a new password to continue.
              </>
            )}
          </p>
        </div>

        <Card className="p-8 border-border shadow-md">
          <form onSubmit={handleSubmit} className="space-y-6">
            {requiresAvatar && (
              <div className="space-y-3">
                <label className="text-sm font-medium text-text-primary">Profile Image</label>
                <div className="flex items-center gap-4 rounded-xl border border-border bg-surface-muted/30 p-3">
                  <div className="h-16 w-16 overflow-hidden rounded-full border border-border bg-surface flex items-center justify-center">
                    {avatarPreview ? (
                      <img src={avatarPreview} alt="Avatar preview" className="h-full w-full object-cover" />
                    ) : (
                      <Camera size={18} className="text-text-secondary" />
                    )}
                  </div>
                  <div className="space-y-2">
                    <label className="inline-flex cursor-pointer items-center rounded-md border border-border px-3 py-2 text-sm text-text-primary hover:bg-surface">
                      Choose image
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/jpg,image/webp"
                        className="hidden"
                        onChange={handleAvatarSelected}
                      />
                    </label>
                    <p className="text-xs text-text-secondary">Required. JPG, PNG, WEBP up to 8MB.</p>
                  </div>
                </div>
              </div>
            )}

            <div className="space-y-2">
              <label className="text-sm font-medium text-text-primary">New Password</label>
              <PasswordInput
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="At least 8 characters"
                autoFocus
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
              <div className="flex items-center gap-3 rounded-lg border border-danger/20 bg-danger/10 p-3 text-sm font-medium text-danger">
                <ShieldCheck size={16} />
                {error}
              </div>
            )}

            <Button type="submit" disabled={isLoading || !newPassword || !confirmPassword} className="w-full" size="lg">
              {isLoading ? 'Saving password...' : 'Continue to 2FA'}
              {!isLoading && <ChevronRight size={16} className="ml-2" />}
            </Button>
          </form>

          <div className="mt-6 border-t border-border pt-6">
            <Button
              variant="ghost"
              size="sm"
              className="h-auto gap-1 p-0 text-text-secondary hover:text-text-primary"
              onClick={() => navigate(loginPath)}
            >
              <ArrowLeft size={14} />
              Back to Login
            </Button>
          </div>
        </Card>
      </div>
      <AvatarCropperDialog
        open={isCropperOpen}
        file={pendingAvatarFile}
        onOpenChange={(open) => {
          setIsCropperOpen(open);
          if (!open) {
            setPendingAvatarFile(null);
          }
        }}
        onConfirm={handleAvatarCropped}
        isSubmitting={isLoading}
      />
    </div>
  );
}

