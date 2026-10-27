import { useEffect, useState } from 'react';
import { Mail, User, Shield } from 'lucide-react';
import { Button } from '../ui/Button';
import { Input } from '../ui/Input';
import { Select, SelectTrigger, SelectValue, SelectContent, SelectItem } from '../ui/Select';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '../ui/Dialog';
import api from '../../lib/api';
import toast from 'react-hot-toast';
import { normalizeEmailForSubmit, normalizeEmailInput } from '../../lib/email';

type CreateStaffDialogProps = {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: () => void;
  lockedRole?: 'BROKER' | 'MARKETING' | 'SOLICITOR' | 'FUND_MANAGER' | 'ADMIN' | 'SUPER_ADMIN';
  mode?: 'create' | 'edit';
  staffUser?: {
    id: string;
    fullName: string;
    email: string;
    role: StaffRole;
    metadata?: Record<string, unknown> | null;
  } | null;
};

type StaffRole = NonNullable<CreateStaffDialogProps['lockedRole']>;

type StaffFormData = {
  fullName: string;
  email: string;
  role: StaffRole;
  brokerType: 'INDIVIDUAL' | 'CORPORATE';
};

function getInitialFormData(
  lockedRole?: StaffRole,
  staffUser?: CreateStaffDialogProps['staffUser'],
): StaffFormData {
  const brokerType =
    staffUser?.metadata?.brokerType === 'CORPORATE' ? 'CORPORATE' : 'INDIVIDUAL';

  return {
    fullName: staffUser?.fullName || '',
    email: staffUser?.email || '',
    role: (lockedRole || staffUser?.role || 'MARKETING') as StaffRole,
    brokerType,
  };
}

export function CreateStaffDialog({
  isOpen,
  onClose,
  onSuccess,
  lockedRole,
  mode = 'create',
  staffUser = null,
}: CreateStaffDialogProps) {
  const [isLoading, setIsLoading] = useState(false);
  const isEditMode = mode === 'edit';
  const [formData, setFormData] = useState<StaffFormData>(
    getInitialFormData(lockedRole, staffUser),
  );

  const effectiveRole = lockedRole || formData.role;

  const resetForm = () => {
    setFormData(getInitialFormData(lockedRole, isEditMode ? staffUser : null));
  };

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    setFormData(getInitialFormData(lockedRole, staffUser));
  }, [isOpen, lockedRole, staffUser]);

  const handleOpenChange = (open: boolean) => {
    if (!open) {
      resetForm();
      onClose();
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);

    try {
      const payload = {
        email: normalizeEmailForSubmit(formData.email),
        fullName: formData.fullName.trim(),
        role: effectiveRole,
        metadata: effectiveRole === 'BROKER' ? { brokerType: formData.brokerType } : undefined,
      };

      if (isEditMode) {
        if (!staffUser?.id) {
          throw new Error('Staff user id is required for editing.');
        }

        const response = await api.patch(`/users/staff/${staffUser.id}`, payload);
        const invitationResent = Boolean(response.data?.invitationResent);
        const accountLabel = effectiveRole === 'BROKER' ? 'Broker' : 'Account';
        toast.success(
          invitationResent
            ? `${accountLabel} account updated. A fresh invitation email has been sent.`
            : `${accountLabel} account updated successfully.`,
        );
      } else {
        await api.post('/users/staff', payload);
        const accountLabel = effectiveRole === 'BROKER' ? 'Broker' : 'Account';
        toast.success(
          `${accountLabel} account created successfully.`,
        );
      }
      onSuccess();
      onClose();
      resetForm();
    } catch (err: any) {
      const message =
        err.response?.data?.message ||
        `Failed to ${isEditMode ? 'update' : 'create'} account.`;
      toast.error(Array.isArray(message) ? message.join(', ') : message);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-[425px]">
        <DialogHeader>
          <DialogTitle>
            {lockedRole === 'BROKER'
              ? isEditMode
                ? 'Edit Broker'
                : 'Add Broker'
              : isEditMode
                ? 'Edit Staff Member'
                : 'Add Staff Member'}
          </DialogTitle>
          <DialogDescription>
            {lockedRole === 'BROKER'
              ? isEditMode
                ? 'Update this broker account while keeping broker-only access.'
                : 'Create a broker account with broker-only access.'
              : isEditMode
                ? 'Update this account and its permissions.'
                : 'Create a new account with specific permissions.'}
          </DialogDescription>
        </DialogHeader>
        <div className="py-4">
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <label className="text-sm font-medium text-text-primary">Full Name</label>
              <div className="relative">
                <User size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-secondary" />
                <Input
                  value={formData.fullName}
                  onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
                  placeholder="e.g. Jane Doe"
                  className="pl-9"
                  required
                />
              </div>
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium text-text-primary">Email Address</label>
              <div className="relative">
                <Mail size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-secondary" />
                <Input
                  type="email"
                  value={formData.email}
                  onChange={(e) => setFormData({ ...formData, email: normalizeEmailInput(e.target.value) })}
                  placeholder="jane@aurus.com"
                  className="pl-9"
                  required
                />
              </div>
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium text-text-primary">Role</label>
              <div className="relative">
                <Shield size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-secondary" />
                <div className="pl-9">
                 {lockedRole ? (
                    <Input value="Broker (Read-only Access)" disabled className="bg-surface-muted/50" />
                  ) : (
                    <Select
                      value={formData.role}
                      onValueChange={(value) => setFormData({ ...formData, role: value as StaffRole })}
                    >
                      <SelectTrigger className="w-full">
                         <SelectValue placeholder="Select a role" />
                      </SelectTrigger>
                      <SelectContent>
                         <SelectItem value="MARKETING">Marketing (Investor Intake)</SelectItem>
                         <SelectItem value="BROKER">Broker (Read-only Access)</SelectItem>
                         <SelectItem value="SOLICITOR">Solicitor (Legal Compliance)</SelectItem>
                         <SelectItem value="FUND_MANAGER">Fund Manager (Asset Ops)</SelectItem>
                         <SelectItem value="ADMIN">Administrator (Investor Lifecycle)</SelectItem>
                         <SelectItem value="SUPER_ADMIN">Super Admin (Global Infrastructure)</SelectItem>
                      </SelectContent>
                   </Select>
                 )}
              </div>
            </div>
            <p className="text-xs text-text-secondary">
              {lockedRole === 'BROKER'
                ? 'This page only creates broker accounts.'
                : 'Determines system access levels and permissions.'}
            </p>
            {effectiveRole === 'BROKER' && (
              <div className="space-y-2">
                <label className="text-sm font-medium text-text-primary">Broker Type</label>
                <Select
                  value={formData.brokerType}
                  onValueChange={(value) => setFormData({ ...formData, brokerType: value as 'INDIVIDUAL' | 'CORPORATE' })}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue placeholder="Select broker type" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="INDIVIDUAL">Individual</SelectItem>
                    <SelectItem value="CORPORATE">Corporate</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => handleOpenChange(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={isLoading}>
                {isLoading ? (isEditMode ? 'Saving...' : 'Creating...') : isEditMode ? 'Save Changes' : 'Create Account'}
              </Button>
            </DialogFooter>
          </form>
        </div>
      </DialogContent>
    </Dialog>
  );
}
