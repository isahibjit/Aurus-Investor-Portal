import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import api from '../../lib/api';
import { useAuth } from '../../contexts/AuthContext';
import {
  User,
  ShieldCheck,
  BellRing,
  Globe,
  Smartphone,
  LogOut,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Mail,
  Save,
  Undo2,
  Lock,
  Clock3,
  Camera,
  Eye,
  X,
} from 'lucide-react';
import { PageHeader } from '../../components/layout/PageHeader';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Input } from '../../components/ui/Input';
import { PhoneInput } from '../../components/ui/PhoneInput';
import { AvatarCropperDialog } from '../../components/ui/AvatarCropperDialog';
import { ChangePasswordDialog } from '../../components/shared/ChangePasswordDialog';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '../../components/ui/Dialog';
import * as Switch from '@radix-ui/react-switch';
import toast from 'react-hot-toast';

type DeviceSession = {
  id: string;
  label: string;
  lastSeen: string;
  ip: string;
};

type InvestorSettings = {
  profile: {
    fullName: string;
    email: string;
    avatarUrl?: string | null;
    phone: string;
    taxResidence: string;
    timezone: string;
    addressLine1: string;
    addressLine2?: string;
    city: string;
    country: string;
    postcode: string;
    notes?: string;
    investmentVehicle: 'INDIVIDUAL' | 'CORPORATE';
    investorName?: string;
    taxResidency?: string;
    companyName?: string;
    companyTaxResidency?: string;
    uboName?: string;
    uboTaxResidency?: string;
    totalInvestment?: string;
    currency?: string;
    directorName?: string;
  };
  notifications: {
    documentUpdates: boolean;
    onboarding: boolean;
    marketing: boolean;
    messaging: boolean;
  };
  security: {
    twoFactorEnabled: boolean;
    mfaMethod: 'EMAIL_OTP' | 'TOTP';
    lastPasswordChange?: string;
    devices: DeviceSession[];
  };
};

type StaffSettings = {
  profile: {
    fullName: string;
    email: string;
    role: string;
    avatarUrl?: string | null;
    bankDetails?: {
      bankName?: string;
      accountName?: string;
      sortCode?: string;
      accountNumber?: string;
    } | null;
  };
  security: {
    twoFactorEnabled: boolean;
    mfaMethod: 'EMAIL_OTP' | 'TOTP';
    lastPasswordChange?: string | null;
    devices: DeviceSession[];
  };
};

type SolicitorFeeDefault = {
  amountPence: number;
  currency: string;
};

export default function SettingsPage() {
  const { user, logout, refreshUser } = useAuth();
  const queryClient = useQueryClient();
  const avatarInputRef = useRef<HTMLInputElement | null>(null);
  const isInvestorRole = user?.role === 'INVESTOR';

  const formatDate = (iso: string) => {
    try {
      return new Intl.DateTimeFormat('en-GB', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      }).format(new Date(iso));
    } catch {
      return iso;
    }
  };
  const { data: settings, isLoading, isFetching } = useQuery<InvestorSettings>({
    queryKey: ['investor-settings'],
    queryFn: async () => {
      const res = await api.get('/investors/me/settings');
      return res.data;
    },
    enabled: isInvestorRole,
    staleTime: 1000 * 60 * 5,
  });

  const {
    data: staffSettings,
    isLoading: isStaffSettingsLoading,
    isFetching: isStaffSettingsFetching,
  } = useQuery<StaffSettings>({
    queryKey: ['user-settings', user?.role],
    queryFn: async () => {
      const res = await api.get('/users/me/settings');
      return res.data;
    },
    enabled: Boolean(user && !isInvestorRole),
    staleTime: 1000 * 60 * 5,
  });

  const { data: solicitorFeeDefault } = useQuery<SolicitorFeeDefault>({
    queryKey: ['platform-settings', 'solicitor-fee-default'],
    queryFn: async () => {
      const res = await api.get('/platform-settings/solicitor-fee-default');
      return res.data;
    },
    enabled: user?.role === 'SUPER_ADMIN',
    staleTime: 1000 * 60 * 5,
  });

  const [profileForm, setProfileForm] = useState<InvestorSettings['profile'] | null>(null);
  const [notificationForm, setNotificationForm] = useState<InvestorSettings['notifications'] | null>(null);
  const [bankDetailsForm, setBankDetailsForm] = useState<StaffSettings['profile']['bankDetails']>(null);
  const [bankDetailsErrors, setBankDetailsErrors] = useState<{ bankName?: string; accountName?: string; sortCode?: string; accountNumber?: string }>({});
  const [solicitorFeeForm, setSolicitorFeeForm] = useState('');
  const [solicitorFeeError, setSolicitorFeeError] = useState('');
  const [isBankDetailsPreviewOpen, setIsBankDetailsPreviewOpen] = useState(false);
  const [pendingAvatarFile, setPendingAvatarFile] = useState<File | null>(null);
  const [isAvatarCropperOpen, setIsAvatarCropperOpen] = useState(false);
  const [isChangePasswordOpen, setIsChangePasswordOpen] = useState(false);

  useEffect(() => {
    if (settings) {
      setProfileForm(settings.profile);
      setNotificationForm(settings.notifications);
    }
  }, [settings]);

  useEffect(() => {
    if (staffSettings) {
      setBankDetailsForm(staffSettings.profile.bankDetails || {
        bankName: '',
        accountName: '',
        sortCode: '',
        accountNumber: '',
      });
    }
  }, [staffSettings]);

  useEffect(() => {
    if (solicitorFeeDefault) {
      setSolicitorFeeForm((solicitorFeeDefault.amountPence / 100).toFixed(2));
      setSolicitorFeeError('');
    }
  }, [solicitorFeeDefault]);

  const profileDirty = useMemo(() => {
    if (!settings || !profileForm) return false;
    return JSON.stringify(profileForm) !== JSON.stringify(settings.profile);
  }, [profileForm, settings]);

  const notificationsDirty = useMemo(() => {
    if (!settings || !notificationForm) return false;
    return JSON.stringify(notificationForm) !== JSON.stringify(settings.notifications);
  }, [notificationForm, settings]);

  const bankDetailsDirty = useMemo(() => {
    if (!staffSettings || !bankDetailsForm) return false;
    const original = staffSettings.profile.bankDetails || {
      bankName: '',
      accountName: '',
      sortCode: '',
      accountNumber: '',
    };
    return JSON.stringify(bankDetailsForm) !== JSON.stringify(original);
  }, [bankDetailsForm, staffSettings]);

  const profileMutation = useMutation({
    mutationFn: (payload: Partial<InvestorSettings['profile']>) =>
      api.patch('/investors/me/settings/profile', payload),
    onSuccess: (res) => {
      queryClient.setQueryData<InvestorSettings>(['investor-settings'], (prev) =>
        prev ? { ...prev, profile: { ...prev.profile, ...res.data } } : prev
      );
      refreshUser();
    },
  });

  const notificationsMutation = useMutation({
    mutationFn: (payload: Partial<InvestorSettings['notifications']>) =>
      api.patch('/investors/me/settings/notifications', payload),
    onSuccess: (res) => {
      queryClient.setQueryData<InvestorSettings>(['investor-settings'], (prev) =>
        prev ? { ...prev, notifications: { ...prev.notifications, ...res.data } } : prev
      );
    },
  });

  const bankDetailsMutation = useMutation({
    mutationFn: (payload: any) => api.patch('/users/me/settings/bank-details', payload),
    onSuccess: (res) => {
      queryClient.setQueryData<StaffSettings>(['user-settings', user?.role], (prev) =>
        prev ? { ...prev, profile: { ...prev.profile, bankDetails: res.data.bankDetails } } : prev
      );
      toast.success('Bank details updated successfully.');
    },
    onError: () => {
      toast.error('Failed to update bank details.');
    }
  });

  const solicitorFeeMutation = useMutation({
    mutationFn: (payload: { amountPounds: string; currency: string }) =>
      api.patch('/platform-settings/solicitor-fee-default', payload),
    onSuccess: (res) => {
      queryClient.setQueryData<SolicitorFeeDefault>(
        ['platform-settings', 'solicitor-fee-default'],
        res.data,
      );
      toast.success('Solicitor fee default updated.');
    },
    onError: (error: any) => {
      const message = error?.response?.data?.message || 'Failed to update solicitor fee default.';
      toast.error(Array.isArray(message) ? message.join(', ') : message);
    },
  });

  const avatarMutation = useMutation({
    mutationFn: async (file: File) => {
      const formData = new FormData();
      formData.append('avatar', file);
      const response = await api.post('/users/me/avatar', formData);
      return response.data as { avatarUrl?: string | null };
    },
    onSuccess: async (result) => {
      const avatarUrl = result?.avatarUrl ?? null;
      queryClient.setQueryData<InvestorSettings>(['investor-settings'], (prev) =>
        prev ? { ...prev, profile: { ...prev.profile, avatarUrl } } : prev,
      );
      queryClient.setQueryData<StaffSettings>(['user-settings', user?.role], (prev) =>
        prev ? { ...prev, profile: { ...prev.profile, avatarUrl } } : prev,
      );
      await refreshUser();
    },
    onError: (error: any) => {
      const message = error?.response?.data?.message || 'Unable to upload profile image.';
      toast.error(Array.isArray(message) ? message.join(', ') : message);
    },
  });

  const handleProfileSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (profileForm) profileMutation.mutate(profileForm);
  };

  const handleNotificationsSave = () => {
    if (notificationForm) notificationsMutation.mutate(notificationForm);
  };

  const handleBankDetailsSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const errors: typeof bankDetailsErrors = {};
    if (!bankDetailsForm?.bankName?.trim()) errors.bankName = 'Bank name is required.';
    if (!bankDetailsForm?.accountName?.trim()) errors.accountName = 'Account holder name is required.';
    if (!bankDetailsForm?.sortCode?.trim()) {
      errors.sortCode = 'Sort code is required.';
    } else if (!/^\d{2}-\d{2}-\d{2}$/.test(bankDetailsForm.sortCode.trim())) {
      errors.sortCode = 'Sort code must be in XX-XX-XX format.';
    }
    if (!bankDetailsForm?.accountNumber?.trim()) {
      errors.accountNumber = 'Account number is required.';
    } else if (!/^\d{8}$/.test(bankDetailsForm.accountNumber.trim())) {
      errors.accountNumber = 'Account number must be exactly 8 digits.';
    }
    setBankDetailsErrors(errors);
    if (Object.keys(errors).length > 0) return;
    if (bankDetailsForm) bankDetailsMutation.mutate(bankDetailsForm);
  };

  const handleSolicitorFeeSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const amount = Number(solicitorFeeForm);
    if (!Number.isFinite(amount) || amount <= 0) {
      setSolicitorFeeError('Enter a positive solicitor fee.');
      return;
    }

    setSolicitorFeeError('');
    solicitorFeeMutation.mutate({
      amountPounds: solicitorFeeForm,
      currency: 'gbp',
    });
  };

  const handleSortCodeChange = (raw: string) => {
    // Strip non-digit, then auto-insert hyphens at positions 2 and 5
    const digits = raw.replace(/\D/g, '').slice(0, 6);
    let formatted = digits;
    if (digits.length > 4) formatted = `${digits.slice(0,2)}-${digits.slice(2,4)}-${digits.slice(4)}`;
    else if (digits.length > 2) formatted = `${digits.slice(0,2)}-${digits.slice(2)}`;
    setBankDetailsForm({ ...bankDetailsForm!, sortCode: formatted });
    if (bankDetailsErrors.sortCode) setBankDetailsErrors({ ...bankDetailsErrors, sortCode: undefined });
  };

  const handleAccountNumberChange = (raw: string) => {
    const digits = raw.replace(/\D/g, '').slice(0, 8);
    setBankDetailsForm({ ...bankDetailsForm!, accountNumber: digits });
    if (bankDetailsErrors.accountNumber) setBankDetailsErrors({ ...bankDetailsErrors, accountNumber: undefined });
  };

  const handleSelectAvatar = () => {
    avatarInputRef.current?.click();
  };

  const isSupportedImage = (file: File) =>
    file.type.startsWith('image/') || /\.(jpg|jpeg|png|webp)$/i.test(file.name);

  const handleAvatarChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    if (!isSupportedImage(file)) {
      toast.error('Please choose a JPG, PNG, or WEBP image.');
      event.target.value = '';
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      toast.error('Image size must be 8MB or less.');
      event.target.value = '';
      return;
    }
    setPendingAvatarFile(file);
    setIsAvatarCropperOpen(true);
    event.target.value = '';
  };

  const handleAvatarCropped = (file: File) => {
    avatarMutation.mutate(file);
  };

  const isSaving =
    profileMutation.isPending ||
    notificationsMutation.isPending ||
    bankDetailsMutation.isPending ||
    solicitorFeeMutation.isPending ||
    avatarMutation.isPending;

  if (!isInvestorRole) {
    if (isStaffSettingsLoading || !staffSettings) {
      return (
        <div className="space-y-6 w-full">
          <PageHeader title="Settings & Account" breadcrumbs={[{ label: 'Identity' }]} />
          <Card className="p-10 animate-pulse">
            <div className="h-6 w-40 bg-surface-muted rounded mb-4" />
            <div className="h-4 w-full bg-surface-muted rounded mb-2" />
            <div className="h-4 w-3/4 bg-surface-muted rounded" />
          </Card>
        </div>
      );
    }

    return (
      <div className="space-y-8 w-full">
        <input
          ref={avatarInputRef}
          type="file"
          accept="image/png,image/jpeg,image/jpg,image/webp"
          hidden
          className="hidden"
          onChange={handleAvatarChange}
        />
        <PageHeader
          title="Settings & Account"
          description="Limited settings for your role. You can manage account security and session access."
          breadcrumbs={[{ label: 'Identity' }]}
          primaryAction={{ label: 'Privacy Center', link: '/app/privacy', icon: ShieldCheck }}
        />

        <Card className="p-5 sm:p-6 border-none bg-gradient-to-br from-primary/10 via-primary/5 to-surface shadow-sm">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="flex items-center gap-4">
              {staffSettings.profile.avatarUrl ? (
                <img
                  src={staffSettings.profile.avatarUrl}
                  alt={staffSettings.profile.fullName}
                  className="h-14 w-14 rounded-2xl object-cover shadow-md border-2 border-white/20"
                />
              ) : (
                <div className="h-14 w-14 rounded-2xl bg-primary text-white flex items-center justify-center text-2xl font-black shadow-lg">
                  {staffSettings.profile.fullName?.[0]?.toUpperCase() || user?.email?.[0]?.toUpperCase()}
                </div>
              )}
              <div className="space-y-0.5">
                <p className="text-[10px] font-black uppercase tracking-widest text-text-secondary/60">Professional Identity</p>
                <p className="text-xl font-bold text-text-primary tracking-tight">{staffSettings.profile.fullName}</p>
                <p className="text-xs font-medium text-text-secondary/80">{staffSettings.profile.email}</p>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
              <Button
                variant="outline"
                size="sm"
                onClick={handleSelectAvatar}
                disabled={avatarMutation.isPending}
                className="gap-2 bg-surface/50 backdrop-blur-sm border-primary/20 hover:bg-primary/5"
              >
                {avatarMutation.isPending ? <Loader2 size={14} className="animate-spin" /> : <Camera size={14} />}
                {staffSettings.profile.avatarUrl ? 'Replace Image' : 'Upload Image'}
              </Button>
              <div className="px-3 py-1.5 rounded-lg bg-primary/10 text-primary text-[11px] font-bold border border-primary/20 flex items-center justify-center gap-2">
                <ShieldCheck size={12} />
                Role: {staffSettings.profile.role}
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={logout}
                className="text-text-secondary hover:text-danger hover:bg-danger/5 gap-2 border border-transparent hover:border-danger/20"
              >
                <LogOut size={14} />
                Logout
              </Button>
            </div>
          </div>
        </Card>

        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
          <div className="xl:col-span-2">
            <Card className="p-6 border-border">
              <div className="flex items-start justify-between mb-4">
                <div>
                  <h3 className="text-lg font-bold text-text-primary">Security</h3>
                  <p className="text-sm text-text-secondary">
                    Two-factor authentication is enforced for all accounts.
                  </p>
                </div>
                <Lock size={18} className="text-primary" />
              </div>

              <div className="flex items-center justify-between p-4 rounded-xl bg-surface-muted/50 border border-border mb-3 gap-4">
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-bold text-text-primary tracking-tight">Two-factor authentication</p>
                  <p className="text-xs text-text-secondary mt-0.5">
                    Current method: Email OTP (mandatory)
                  </p>
                </div>
                <Switch.Root
                  checked
                  disabled
                  className="shrink-0 w-11 h-6 bg-primary rounded-full cursor-not-allowed opacity-70 transition-colors outline-none"
                >
                  <Switch.Thumb className="block w-4 h-4 bg-white rounded-full transition-transform duration-100 translate-x-1 data-[state=checked]:translate-x-6 will-change-transform" />
                </Switch.Root>
              </div>

              <div className="flex items-center justify-between p-3 rounded-lg bg-surface-muted/50 border border-border mb-3">
                <div>
                  <p className="text-sm font-semibold text-text-primary">Password</p>
                  <p className="text-xs text-text-secondary">
                    Update your account password
                  </p>
                </div>
                <Button variant="outline" size="sm" onClick={() => setIsChangePasswordOpen(true)}>
                  Change Password
                </Button>
              </div>

              <div className="mt-4 p-3 rounded-lg bg-warning/10 text-warning text-xs border border-warning/20 flex items-center gap-2">
                <AlertCircle size={14} />
                Only limited settings are editable for this role.
              </div>
            </Card>

            {user?.role === 'SUPER_ADMIN' && (
              <Card className="p-6 border-border mt-6">
                <div className="flex items-start justify-between mb-6">
                  <div>
                    <h3 className="text-lg font-bold text-text-primary">Solicitor fee default</h3>
                    <p className="text-sm text-text-secondary">
                      This amount is prefilled when broker or marketing users create investors.
                    </p>
                  </div>
                  <Save size={18} className="text-primary" />
                </div>

                <form onSubmit={handleSolicitorFeeSubmit} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-3 items-end">
                    <div className="space-y-2">
                      <label className="text-sm font-medium text-text-primary mb-1 block">Amount in GBP</label>
                      <Input
                        type="number"
                        min="0.01"
                        step="0.01"
                        value={solicitorFeeForm}
                        onChange={(event) => {
                          setSolicitorFeeForm(event.target.value);
                          if (solicitorFeeError) setSolicitorFeeError('');
                        }}
                        placeholder="600.00"
                        className={solicitorFeeError ? 'border-danger focus:border-danger' : ''}
                      />
                    </div>
                    <Button
                      type="submit"
                      disabled={solicitorFeeMutation.isPending}
                      className="gap-2"
                    >
                      {solicitorFeeMutation.isPending ? (
                        <>
                          <Loader2 size={14} className="animate-spin" />
                          Saving...
                        </>
                      ) : (
                        <>
                          <Save size={14} />
                          Save default
                        </>
                      )}
                    </Button>
                  </div>
                  {solicitorFeeError && (
                    <p className="text-xs text-danger flex items-center gap-1">
                      <AlertCircle size={11} />
                      {solicitorFeeError}
                    </p>
                  )}
                  <p className="text-xs text-text-secondary">
                    Existing investors keep their stored fee unless their profile is edited before payment succeeds.
                  </p>
                </form>
              </Card>
            )}

            {user?.role === 'SOLICITOR' && (
              <Card className="p-6 border-border mt-6">
                <div className="flex items-start justify-between mb-6">
                  <div>
                    <h3 className="text-lg font-bold text-text-primary">Bank Account</h3>
                    <p className="text-sm text-text-secondary">
                      Your bank details will be shown to investors to facilitate fund transfers.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="gap-2 text-xs"
                      onClick={() => setIsBankDetailsPreviewOpen(true)}
                    >
                      <Eye size={13} />
                      Preview
                    </Button>
                    <Globe size={18} className="text-primary" />
                  </div>
                </div>

                <form onSubmit={handleBankDetailsSubmit} className="space-y-6">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* Bank Name */}
                    <div className="space-y-1.5">
                      <label className="text-sm font-medium text-text-primary mb-1 block">
                        Bank Name <span className="text-danger">*</span>
                      </label>
                      <Input
                        value={bankDetailsForm?.bankName || ''}
                        onChange={(e) => {
                          setBankDetailsForm({ ...bankDetailsForm!, bankName: e.target.value });
                          if (bankDetailsErrors.bankName) setBankDetailsErrors({ ...bankDetailsErrors, bankName: undefined });
                        }}
                        placeholder="e.g. Barclays Bank"
                        className={bankDetailsErrors.bankName ? 'border-danger focus:border-danger' : ''}
                      />
                      {bankDetailsErrors.bankName && (
                        <p className="text-xs text-danger flex items-center gap-1">
                          <AlertCircle size={11} />{bankDetailsErrors.bankName}
                        </p>
                      )}
                    </div>

                    {/* Account Holder Name */}
                    <div className="space-y-1.5">
                      <label className="text-sm font-medium text-text-primary mb-1 block">
                        Account Holder Name <span className="text-danger">*</span>
                      </label>
                      <Input
                        value={bankDetailsForm?.accountName || ''}
                        onChange={(e) => {
                          setBankDetailsForm({ ...bankDetailsForm!, accountName: e.target.value });
                          if (bankDetailsErrors.accountName) setBankDetailsErrors({ ...bankDetailsErrors, accountName: undefined });
                        }}
                        placeholder="e.g. John Doe Legal Services"
                        className={bankDetailsErrors.accountName ? 'border-danger focus:border-danger' : ''}
                      />
                      {bankDetailsErrors.accountName && (
                        <p className="text-xs text-danger flex items-center gap-1">
                          <AlertCircle size={11} />{bankDetailsErrors.accountName}
                        </p>
                      )}
                    </div>

                    {/* Sort Code */}
                    <div className="space-y-1.5">
                      <label className="text-sm font-medium text-text-primary mb-1 block">
                        Sort Code <span className="text-danger">*</span>
                      </label>
                      <Input
                        value={bankDetailsForm?.sortCode || ''}
                        onChange={(e) => handleSortCodeChange(e.target.value)}
                        placeholder="XX-XX-XX"
                        maxLength={8}
                        className={`font-mono ${bankDetailsErrors.sortCode ? 'border-danger focus:border-danger' : ''}`}
                      />
                      {bankDetailsErrors.sortCode ? (
                        <p className="text-xs text-danger flex items-center gap-1">
                          <AlertCircle size={11} />{bankDetailsErrors.sortCode}
                        </p>
                      ) : (
                        <p className="text-[10px] text-text-secondary opacity-60">Format: 12-34-56</p>
                      )}
                    </div>

                    {/* Account Number */}
                    <div className="space-y-1.5">
                      <label className="text-sm font-medium text-text-primary mb-1 block">
                        Account Number <span className="text-danger">*</span>
                      </label>
                      <Input
                        value={bankDetailsForm?.accountNumber || ''}
                        onChange={(e) => handleAccountNumberChange(e.target.value)}
                        placeholder="12345678"
                        maxLength={8}
                        className={`font-mono ${bankDetailsErrors.accountNumber ? 'border-danger focus:border-danger' : ''}`}
                      />
                      {bankDetailsErrors.accountNumber ? (
                        <p className="text-xs text-danger flex items-center gap-1">
                          <AlertCircle size={11} />{bankDetailsErrors.accountNumber}
                        </p>
                      ) : (
                        <p className="text-[10px] text-text-secondary opacity-60">Must be exactly 8 digits</p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-3 pt-2 border-t border-border">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={!bankDetailsDirty || bankDetailsMutation.isPending}
                      onClick={() => {
                        setBankDetailsForm(staffSettings.profile.bankDetails || { bankName: '', accountName: '', sortCode: '', accountNumber: '' });
                        setBankDetailsErrors({});
                      }}
                      className="gap-2"
                    >
                      <Undo2 size={14} />
                      Reset
                    </Button>
                    <Button
                      type="submit"
                      size="sm"
                      disabled={!bankDetailsDirty}
                      className="gap-2"
                    >
                      {bankDetailsMutation.isPending ? (
                        <>
                          <Loader2 size={14} className="animate-spin" />
                          Saving...
                        </>
                      ) : (
                        <>
                          <Save size={14} />
                          Save Bank Details
                        </>
                      )}
                    </Button>
                  </div>
                </form>
              </Card>
            )}
          </div>

          {/* Bank Details Preview Dialog */}
          <Dialog open={isBankDetailsPreviewOpen} onOpenChange={setIsBankDetailsPreviewOpen}>
            <DialogContent className="sm:max-w-md">
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <Eye size={16} className="text-primary" />
                  Investor Preview
                </DialogTitle>
                <DialogDescription>
                  This is exactly how your bank details will appear to the investor in the payment modal.
                </DialogDescription>
              </DialogHeader>

              <div className="rounded-xl border border-primary/20 bg-primary/5 p-5 my-2">
                <div className="flex items-center gap-2 mb-4">
                  <Globe size={16} className="text-primary" />
                  <h4 className="text-sm font-bold text-primary">Solicitor Bank Instructions</h4>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-y-4 gap-x-6">
                  <div>
                    <p className="text-[10px] font-bold text-text-secondary opacity-60">Bank Name</p>
                    <p className="text-sm font-semibold text-text-primary mt-0.5">
                      {bankDetailsForm?.bankName?.trim() || <span className="italic opacity-40">Not set</span>}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] font-bold text-text-secondary opacity-60">Account Holder</p>
                    <p className="text-sm font-semibold text-text-primary mt-0.5">
                      {bankDetailsForm?.accountName?.trim() || <span className="italic opacity-40">Not set</span>}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] font-bold text-text-secondary opacity-60">Sort Code</p>
                    <p className="text-sm font-mono font-semibold text-text-primary mt-0.5">
                      {bankDetailsForm?.sortCode?.trim() || <span className="italic opacity-40">Not set</span>}
                    </p>
                  </div>
                  <div>
                    <p className="text-[10px] font-bold text-text-secondary opacity-60">Account Number</p>
                    <p className="text-sm font-mono font-semibold text-text-primary mt-0.5">
                      {bankDetailsForm?.accountNumber?.trim() || <span className="italic opacity-40">Not set</span>}
                    </p>
                  </div>
                </div>
                <div className="mt-4 flex items-center gap-2 text-[10px] text-primary/60 italic border-t border-primary/10 pt-3">
                  <ShieldCheck size={10} />
                  <span>Verified secure transaction details provided by your solicitor.</span>
                </div>
              </div>

              <div className="flex items-center gap-2 p-3 rounded-lg bg-warning/5 border border-warning/20">
                <AlertCircle size={13} className="text-warning shrink-0" />
                <p className="text-xs text-warning">
                  Investors can only see these details once your bank account is saved.
                </p>
              </div>
            </DialogContent>
          </Dialog>

        </div>
        <AvatarCropperDialog
          open={isAvatarCropperOpen}
          file={pendingAvatarFile}
          onOpenChange={(open) => {
            setIsAvatarCropperOpen(open);
            if (!open) setPendingAvatarFile(null);
          }}
          onConfirm={handleAvatarCropped}
          isSubmitting={avatarMutation.isPending}
        />
        <ChangePasswordDialog 
          open={isChangePasswordOpen}
          onOpenChange={setIsChangePasswordOpen}
        />
      </div>
    );
  }

  if (isLoading || !settings || !profileForm || !notificationForm) {
    return (
      <div className="space-y-6 w-full">
        <PageHeader title="Settings & Account" breadcrumbs={[{ label: 'Identity' }]} />
        <Card className="p-10 animate-pulse">
          <div className="h-6 w-40 bg-surface-muted rounded mb-4" />
          <div className="h-4 w-full bg-surface-muted rounded mb-2" />
          <div className="h-4 w-3/4 bg-surface-muted rounded" />
        </Card>
      </div>
    );
  }
  return (
    <div className="space-y-8 w-full animate-in fade-in duration-500">
      <input
        ref={avatarInputRef}
        type="file"
        accept="image/png,image/jpeg,image/jpg,image/webp"
        hidden
        className="hidden"
        onChange={handleAvatarChange}
      />
      <PageHeader
        title="Settings & Account"
        description="Manage your investor profile, notification preferences, and account security."
        breadcrumbs={[{ label: 'Identity' }]}
        primaryAction={{ label: 'Privacy Center', link: '/app/privacy', icon: ShieldCheck }}
      />

      <Card className="p-5 sm:p-6 border-none bg-gradient-to-br from-primary/10 via-primary/5 to-surface shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          <div className="flex items-center gap-4">
            {settings.profile.avatarUrl ? (
              <img
                src={settings.profile.avatarUrl}
                alt={user?.fullName || user?.email || 'Profile'}
                className="h-14 w-14 rounded-2xl object-cover shadow-md border-2 border-white/20"
              />
            ) : (
              <div className="h-14 w-14 rounded-2xl bg-primary text-white flex items-center justify-center text-2xl font-black shadow-lg">
                {user?.fullName?.[0] || user?.email?.[0]?.toUpperCase()}
              </div>
            )}
            <div className="space-y-0.5">
              <p className="text-[10px] font-black uppercase tracking-widest text-text-secondary/60">Investor Identity</p>
              <p className="text-xl font-bold text-text-primary tracking-tight">{user?.fullName}</p>
              <p className="text-xs font-medium text-text-secondary/80">{user?.email}</p>
            </div>
          </div>
          
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
            <Button
              variant="outline"
              size="sm"
              onClick={handleSelectAvatar}
              disabled={avatarMutation.isPending}
              className="gap-2 bg-surface/50 backdrop-blur-sm border-primary/20 hover:bg-primary/5"
            >
              {avatarMutation.isPending ? <Loader2 size={14} className="animate-spin" /> : <Camera size={14} />}
              {settings.profile.avatarUrl ? 'Replace Image' : 'Upload Image'}
            </Button>
            <div className="px-3 py-1.5 rounded-lg bg-success/10 text-success text-[11px] font-bold border border-success/20 flex items-center justify-center gap-2">
              <ShieldCheck size={12} />
              {settings.security.twoFactorEnabled ? '2FA Enabled' : '2FA Suggested'}
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={logout}
              className="text-text-secondary hover:text-danger hover:bg-danger/5 gap-2 border border-transparent hover:border-danger/20"
            >
              <LogOut size={14} />
              Logout
            </Button>
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 space-y-6">
          <Card className="p-6 border-border">
            <div className="flex items-start justify-between mb-6">
              <div>
                <h3 className="text-lg font-bold text-text-primary">Profile & Contact</h3>
                <p className="text-sm text-text-secondary">
                  Contact information you can manage for your account.
                </p>
              </div>
            </div>

            <form onSubmit={handleProfileSubmit} className="space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Field
                  label="Name"
                  value={profileForm.fullName}
                  onChange={(e) => setProfileForm({ ...profileForm, fullName: e.target.value })}
                  icon={<User size={14} />}
                />
                <Field label="Email" value={profileForm.email} disabled icon={<Mail size={14} />} />

                <div className="space-y-2">
                  <label className="text-sm font-medium text-text-primary mb-1 block">
                    Phone Number <span className="text-text-secondary opacity-60 text-[10px] ml-1">Optional</span>
                  </label>
                  <PhoneInput
                    value={profileForm.phone}
                    onChange={(val) => setProfileForm({ ...profileForm, phone: val })}
                    placeholder="7700 900000"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium text-text-primary mb-1 block tracking-wide">
                  Address Details (Optional)
                </label>
                <div className="grid grid-cols-1 gap-4">
                  <Field
                    label="Address Line 1"
                    value={profileForm.addressLine1}
                    onChange={(e) => setProfileForm({ ...profileForm, addressLine1: e.target.value })}
                    placeholder="Address Line 1"
                  />
                  <Field
                    label="Address Line 2 (Optional)"
                    value={profileForm.addressLine2 || ''}
                    onChange={(e) => setProfileForm({ ...profileForm, addressLine2: e.target.value })}
                    placeholder="Address Line 2 (Optional)"
                  />
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <Field
                      label="City"
                      value={profileForm.city}
                      onChange={(e) => setProfileForm({ ...profileForm, city: e.target.value })}
                      placeholder="City"
                    />
                    <Field
                      label="Postcode"
                      value={profileForm.postcode}
                      onChange={(e) => setProfileForm({ ...profileForm, postcode: e.target.value })}
                      placeholder="Postcode"
                    />
                    <Field
                      label="Country"
                      value={profileForm.country}
                      onChange={(e) => setProfileForm({ ...profileForm, country: e.target.value })}
                      placeholder="Country"
                    />
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between gap-3 pt-2">
                <p className="text-xs text-text-secondary flex items-center gap-2">
                  {profileDirty ? (
                    <>
                      <AlertCircle size={14} className="text-warning" />
                      Unsaved changes
                    </>
                  ) : (
                    <>
                      <CheckCircle2 size={14} className="text-success" />
                      In sync
                    </>
                  )}
                </p>
                <div className="flex items-center gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={!profileDirty || profileMutation.isPending}
                    onClick={() => setProfileForm(settings.profile)}
                    className="gap-2"
                  >
                    <Undo2 size={14} />
                    Reset
                  </Button>
                  <Button
                    type="submit"
                    size="sm"
                    disabled={!profileDirty}
                    className="gap-2"
                  >
                    {profileMutation.isPending ? (
                      <>
                        <Loader2 size={14} className="animate-spin" />
                        Saving...
                      </>
                    ) : (
                      <>
                        <Save size={14} />
                        Save profile
                      </>
                    )}
                  </Button>
                </div>
              </div>
            </form>
          </Card>

          <Card className="p-6 border-border">
            <div className="flex items-start justify-between mb-4">
              <div>
                <h3 className="text-lg font-bold text-text-primary">Notification Preferences</h3>
                <p className="text-sm text-text-secondary">
                  Choose how we keep you informed about onboarding, documents and messages.
                </p>
              </div>
              <BellRing size={18} className="text-primary" />
            </div>

            <div className="divide-y divide-border">
              <ToggleRow
                title="Document updates"
                description="New uploads, signed contracts, share certificates."
                checked={notificationForm.documentUpdates}
                onChange={(val) => setNotificationForm({ ...notificationForm, documentUpdates: val })}
              />
              <ToggleRow
                title="Onboarding reminders"
                description="Step progression, solicitor requests, payment confirmations."
                checked={notificationForm.onboarding}
                onChange={(val) => setNotificationForm({ ...notificationForm, onboarding: val })}
              />
              <ToggleRow
                title="Secure messaging"
                description="Mentions and replies from your solicitor."
                checked={notificationForm.messaging}
                onChange={(val) => setNotificationForm({ ...notificationForm, messaging: val })}
              />
              <ToggleRow
                title="Insights & marketing"
                description="Fund openings, quarterly letters, and portfolio news."
                checked={notificationForm.marketing}
                onChange={(val) => setNotificationForm({ ...notificationForm, marketing: val })}
              />
            </div>

            <div className="flex items-center justify-between pt-4">
              <p className="text-xs text-text-secondary flex items-center gap-2">
                {notificationsDirty ? (
                  <>
                    <AlertCircle size={14} className="text-warning" />
                    Unsaved changes
                  </>
                ) : (
                  <>
                    <CheckCircle2 size={14} className="text-success" />
                    In sync
                  </>
                )}
              </p>
              <Button
                size="sm"
                onClick={handleNotificationsSave}
                disabled={!notificationsDirty}
                className="gap-2"
              >
                {notificationsMutation.isPending ? (
                  <>
                    <Loader2 size={14} className="animate-spin" />
                    Saving...
                  </>
                ) : (
                  <>
                    <Save size={14} />
                    Save preferences
                  </>
                )}
              </Button>
            </div>
          </Card>

        </div>

        <div className="space-y-6">
          <Card className="p-6 border-border">
            <div className="flex items-start justify-between mb-4">
              <div>
                <h3 className="text-lg font-bold text-text-primary">Security</h3>
                <p className="text-sm text-text-secondary">
                  Protect your sessions with MFA and monitor recent devices.
                </p>
              </div>
              <Lock size={18} className="text-primary" />
            </div>

            <div className="flex items-center justify-between p-4 rounded-xl bg-surface-muted/50 border border-border mb-3 gap-4">
              <div className="flex-1 min-w-0">
                <p className="text-sm font-bold text-text-primary tracking-tight">Two-factor authentication</p>
                <p className="text-xs text-text-secondary mt-0.5">
                  Current method: Email OTP (mandatory)
                </p>
              </div>
              <Switch.Root
                checked
                disabled
                className="shrink-0 w-11 h-6 bg-primary rounded-full cursor-not-allowed opacity-70 transition-colors outline-none"
              >
                <Switch.Thumb className="block w-4 h-4 bg-white rounded-full transition-transform duration-100 translate-x-1 data-[state=checked]:translate-x-6 will-change-transform" />
              </Switch.Root>
            </div>

            <div className="flex items-center justify-between p-3 rounded-lg bg-surface-muted/50 border border-border mb-3">
              <div>
                <p className="text-sm font-semibold text-text-primary">Password</p>
                <p className="text-xs text-text-secondary">
                  Update your account password
                </p>
              </div>
              <Button variant="outline" size="sm" onClick={() => setIsChangePasswordOpen(true)}>
                Change Password
              </Button>
            </div>

            <div className="space-y-3">
              {settings.security.devices.map((device) => (
                <div key={device.id} className="p-3 rounded-lg border border-border bg-surface-muted/30">
                  <div className="flex items-center justify-between">
                    <p className="text-sm font-semibold text-text-primary">{device.label}</p>
                    <Clock3 size={14} className="text-text-secondary" />
                  </div>
                  <p className="text-xs text-text-secondary">
                    Last active {device.lastSeen} · {device.ip}
                  </p>
                </div>
              ))}
            </div>

            <div className="mt-4 p-3 rounded-lg bg-warning/10 text-warning text-xs border border-warning/20 flex items-center gap-2">
              <AlertCircle size={14} />
              {settings.security.lastPasswordChange
                ? `Password last changed ${formatDate(settings.security.lastPasswordChange)}`
                : 'We recommend resetting your password every 90 days.'}
            </div>
          </Card>

        </div>
      </div>

      {isSaving && (
        <div className="fixed bottom-6 right-6 px-4 py-3 rounded-lg bg-surface border border-border flex items-center gap-3 text-sm">
          <Loader2 size={16} className="animate-spin text-primary" />
          Saving your changes...
        </div>
      )}
      <AvatarCropperDialog
        open={isAvatarCropperOpen}
        file={pendingAvatarFile}
        onOpenChange={(open) => {
          setIsAvatarCropperOpen(open);
          if (!open) setPendingAvatarFile(null);
        }}
        onConfirm={handleAvatarCropped}
        isSubmitting={avatarMutation.isPending}
      />
    </div>
  );
}

function Field({
  label,
  value,
  onChange,
  placeholder,
  disabled,
  icon,
}: {
  label: string;
  value: string;
  onChange?: (e: React.ChangeEvent<HTMLInputElement>) => void;
  placeholder?: string;
  disabled?: boolean;
  icon?: React.ReactNode;
}) {
  // Trim trailing whitespace only when the user leaves the field,
  // so mid-word spaces typed normally are never blocked.
  const handleBlur = (e: React.FocusEvent<HTMLInputElement>) => {
    if (!onChange || e.target.value === e.target.value.trimEnd()) return;
    const syntheticEvent = {
      ...e,
      target: { ...e.target, value: e.target.value.trimEnd() },
    } as unknown as React.ChangeEvent<HTMLInputElement>;
    onChange(syntheticEvent);
  };

  return (
    <div className="space-y-2">
      <label className="text-sm font-medium text-text-primary mb-1 block tracking-wide">{label}</label>
      <div className="relative">
        {icon && <div className="absolute left-3 top-1/2 -translate-y-1/2 text-text-secondary">{icon}</div>}
        <Input
          value={value}
          disabled={disabled}
          onChange={onChange}
          onBlur={handleBlur}
          placeholder={placeholder}
          className={icon ? 'pl-10' : ''}
        />
      </div>
    </div>
  );
}

function ToggleRow({
  title,
  description,
  checked,
  onChange,
}: {
  title: string;
  description: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <div className="flex items-center justify-between py-4 gap-4">
      <div className="flex-1 min-w-0">
        <p className="text-sm font-bold text-text-primary tracking-tight leading-tight">{title}</p>
        <p className="text-xs text-text-secondary mt-0.5 leading-relaxed">{description}</p>
      </div>
      <Switch.Root
        checked={checked}
        onCheckedChange={onChange}
        className="shrink-0 w-11 h-6 bg-slate-200 data-[state=checked]:bg-primary rounded-full cursor-pointer transition-colors outline-none focus-visible:ring-4 focus-visible:ring-primary/20"
      >
        <Switch.Thumb className="block w-4 h-4 bg-white rounded-full transition-transform duration-100 translate-x-1 data-[state=checked]:translate-x-6 will-change-transform" />
      </Switch.Root>
    </div>
  );
}


