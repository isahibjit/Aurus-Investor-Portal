import React, { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '../ui/Dialog';
import { Button } from '../ui/Button';
import { PasswordInput } from '../ui/PasswordInput';
import { ShieldCheck, Loader2, AlertCircle, CheckCircle2 } from 'lucide-react';
import api from '../../lib/api';
import toast from 'react-hot-toast';

interface ChangePasswordDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function ChangePasswordDialog({ open, onOpenChange }: ChangePasswordDialogProps) {
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');

  const resetForm = () => {
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    setError('');
  };

  const handleClose = () => {
    if (isLoading) return;
    onOpenChange(false);
    resetForm();
  };

  const validatePassword = (pass: string) => {
    if (pass.length < 8) return 'Password must be at least 8 characters.';
    if (!/[A-Za-z]/.test(pass) || !/\d/.test(pass)) {
      return 'Password must include at least one letter and one number.';
    }
    return null;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const validationError = validatePassword(newPassword);
    if (validationError) {
      setError(validationError);
      return;
    }

    if (newPassword !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setIsLoading(true);
    try {
      await api.patch('/auth/change-password', {
        currentPassword,
        newPassword,
      });
      toast.success('Password changed successfully');
      handleClose();
    } catch (err: any) {
      setError(err.response?.data?.message || 'Unable to change password. Please try again.');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-primary/10 text-primary">
            <ShieldCheck size={24} />
          </div>
          <DialogTitle className="text-center text-xl font-bold">Update Password</DialogTitle>
          <p className="text-center text-sm text-text-secondary mt-1">
            Ensure your account stays secure by using a strong password.
          </p>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 pt-4">
          <div className="space-y-2">
            <label className="text-sm font-medium text-text-primary">Current Password</label>
            <PasswordInput
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              placeholder="Enter current password"
              required
              disabled={isLoading}
            />
          </div>

          <div className="space-y-2">
            <label className="text-sm font-medium text-text-primary">New Password</label>
            <PasswordInput
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="At least 8 characters"
              required
              disabled={isLoading}
            />
            <div className="flex flex-col gap-1 mt-1">
              <div className="flex items-center gap-2 text-[11px]">
                {newPassword.length >= 8 ? (
                  <CheckCircle2 size={10} className="text-success" />
                ) : (
                  <div className="h-2.5 w-2.5 rounded-full border border-border" />
                )}
                <span className={newPassword.length >= 8 ? 'text-text-primary' : 'text-text-secondary'}>
                  Minimum 8 characters
                </span>
              </div>
              <div className="flex items-center gap-2 text-[11px]">
                {(/[A-Za-z]/.test(newPassword) && /\d/.test(newPassword)) ? (
                  <CheckCircle2 size={10} className="text-success" />
                ) : (
                  <div className="h-2.5 w-2.5 rounded-full border border-border" />
                )}
                <span className={(/[A-Za-z]/.test(newPassword) && /\d/.test(newPassword)) ? 'text-text-primary' : 'text-text-secondary'}>
                  At least one letter and one number
                </span>
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-sm font-medium text-text-primary">Confirm New Password</label>
            <PasswordInput
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Repeat new password"
              required
              disabled={isLoading}
            />
          </div>

          {error && (
            <div className="flex items-start gap-3 rounded-lg border border-danger/20 bg-danger/10 p-3 text-sm font-medium text-danger">
              <AlertCircle size={16} className="mt-0.5 shrink-0" />
              <span>{Array.isArray(error) ? error.join(', ') : error}</span>
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-3 pt-2">
            <Button
              type="button"
              variant="ghost"
              className="flex-1"
              onClick={handleClose}
              disabled={isLoading}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              className="flex-1"
              disabled={isLoading || !currentPassword || !newPassword || !confirmPassword}
            >
              {isLoading ? (
                <>
                  <Loader2 size={16} className="mr-2 animate-spin" />
                  Updating...
                </>
              ) : (
                'Change Password'
              )}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
