import React, { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FileText, ArrowRight, Search, ShieldCheck, Clock3 } from 'lucide-react';
import toast from 'react-hot-toast';
import api from '../../lib/api';
import { useAuth } from '../../contexts/AuthContext';
import { PageHeader } from '../../components/layout/PageHeader';
import { PrivacyCard } from '../../components/privacy/PrivacyCard';
import { ConsentToggles } from '../../components/privacy/ConsentToggles';
import { AuditTimeline } from '../../components/privacy/AuditTimeline';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';

type InvestorSettings = {
  notifications: {
    documentUpdates: boolean;
    onboarding: boolean;
    marketing: boolean;
    messaging: boolean;
  };
  security: {
    twoFactorEnabled: boolean;
    mfaMethod: 'EMAIL_OTP' | 'TOTP';
    lastPasswordChange?: string | null;
    devices: Array<{ id: string; label: string; lastSeen: string; ip: string }>;
  };
};

type StaffSettings = {
  profile: {
    fullName: string;
    email: string;
    role: string;
  };
  security: {
    twoFactorEnabled: boolean;
    mfaMethod: 'EMAIL_OTP' | 'TOTP';
    lastPasswordChange?: string | null;
    devices: Array<{ id: string; label: string; lastSeen: string; ip: string }>;
  };
};

type PrivacyAuditEvent = {
  id: string;
  type: 'LOGIN' | 'UPLOAD' | 'DOWNLOAD' | 'STATUS_CHANGE' | 'PRIVACY_REQUEST';
  actor: string;
  description: string;
  timestamp: string;
};

function nowLabel() {
  return new Date().toLocaleString();
}

export default function PrivacyCenter() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const isInvestorRole = user?.role === 'INVESTOR';

  const [preferences, setPreferences] = useState({
    marketing: false,
    operational: true,
    audit: true,
  });
  const [privacyRequests, setPrivacyRequests] = useState<PrivacyAuditEvent[]>([]);

  const { data: investorSettings } = useQuery<InvestorSettings>({
    queryKey: ['investor-settings'],
    queryFn: async () => {
      const res = await api.get('/investors/me/settings');
      return res.data;
    },
    enabled: isInvestorRole,
  });

  const { data: staffSettings } = useQuery<StaffSettings>({
    queryKey: ['user-settings', user?.role],
    queryFn: async () => {
      const res = await api.get('/users/me/settings');
      return res.data;
    },
    enabled: Boolean(user && !isInvestorRole),
  });

  useEffect(() => {
    if (!investorSettings) return;
    setPreferences({
      marketing: investorSettings.notifications.marketing,
      operational: investorSettings.notifications.documentUpdates || investorSettings.notifications.onboarding,
      audit: investorSettings.notifications.messaging,
    });
  }, [investorSettings]);

  const updateNotificationsMutation = useMutation({
    mutationFn: (payload: InvestorSettings['notifications']) =>
      api.patch('/investors/me/settings/notifications', payload),
    onSuccess: (res) => {
      queryClient.setQueryData<InvestorSettings>(['investor-settings'], (prev) =>
        prev ? { ...prev, notifications: { ...prev.notifications, ...res.data } } : prev
      );
      toast.success('Privacy preferences updated.');
    },
    onError: () => {
      toast.error('Unable to update privacy preferences.');
    },
  });

  const security = isInvestorRole ? investorSettings?.security : staffSettings?.security;

  const baseAuditEvents = useMemo<PrivacyAuditEvent[]>(() => {
    const events: PrivacyAuditEvent[] = [];

    if (security?.devices?.length) {
      security.devices.slice(0, 3).forEach((device) => {
        events.push({
          id: `login-${device.id}`,
          type: 'LOGIN',
          actor: 'You',
          description: `Successful session from ${device.label} (${device.ip})`,
          timestamp: device.lastSeen || 'Recent',
        });
      });
    }

    if (security?.lastPasswordChange) {
      events.push({
        id: 'password-change',
        type: 'STATUS_CHANGE',
        actor: 'You',
        description: `Password updated on ${new Date(security.lastPasswordChange).toLocaleDateString()}`,
        timestamp: new Date(security.lastPasswordChange).toLocaleDateString(),
      });
    }

    if (typeof security?.twoFactorEnabled === 'boolean') {
      events.push({
        id: 'mfa-status',
        type: 'STATUS_CHANGE',
        actor: 'System',
        description: `Two-factor authentication is enabled (${security.mfaMethod || 'EMAIL_OTP'}).`,
        timestamp: 'Current',
      });
    }

    if (events.length === 0) {
      events.push({
        id: 'no-security-events',
        type: 'STATUS_CHANGE',
        actor: 'System',
        description: 'No security history available yet.',
        timestamp: 'N/A',
      });
    }

    return events;
  }, [security]);

  const auditEvents = useMemo<PrivacyAuditEvent[]>(
    () => [...privacyRequests, ...baseAuditEvents].slice(0, 8),
    [privacyRequests, baseAuditEvents]
  );

  const handleConsentChange = (key: string, value: boolean) => {
    setPreferences((prev) => ({ ...prev, [key]: value }));

    if (!isInvestorRole || !investorSettings) {
      toast('Consent editing is available for investor profiles only.', { icon: '!' });
      return;
    }

    const nextNotifications = { ...investorSettings.notifications };
    if (key === 'marketing') nextNotifications.marketing = value;
    if (key === 'audit') nextNotifications.messaging = value;
    if (key === 'operational') return;

    updateNotificationsMutation.mutate(nextNotifications);
  };

  const addPrivacyRequest = (description: string) => {
    const timestamp = nowLabel();
    setPrivacyRequests((prev) => [
      {
        id: `privacy-${Date.now()}`,
        type: 'PRIVACY_REQUEST',
        actor: 'You',
        description,
        timestamp,
      },
      ...prev,
    ]);
  };

  const handleDataExport = () => {
    addPrivacyRequest('Data export requested from Privacy Center.');
    toast.success('Data export request submitted.');
  };

  const handleCorrectionRequest = () => {
    addPrivacyRequest('Data correction request submitted.');
    toast.success('Correction request submitted.');
  };

  const handleDeletionRequest = () => {
    addPrivacyRequest('Data deletion request submitted (subject to compliance retention).');
    toast.success('Deletion request submitted.');
  };

  const latestRequestStatus = useMemo(() => {
    const exportReq = privacyRequests.find((e) => e.description.includes('Data export'));
    const correctionReq = privacyRequests.find((e) => e.description.includes('correction'));
    const deletionReq = privacyRequests.find((e) => e.description.includes('deletion'));
    return {
      exportStatus: exportReq ? `Requested ${exportReq.timestamp}` : undefined,
      correctionStatus: correctionReq ? `Requested ${correctionReq.timestamp}` : undefined,
      deletionStatus: deletionReq ? `Requested ${deletionReq.timestamp}` : undefined,
    };
  }, [privacyRequests]);

  const downloadAuditLog = () => {
    const escapeCsv = (value: string) => `"${String(value).replace(/"/g, '""')}"`;
    const header = ['id', 'type', 'actor', 'description', 'timestamp'];
    const rows = auditEvents.map((event) => [
      event.id,
      event.type,
      event.actor,
      event.description,
      event.timestamp,
    ]);
    const csv = [
      header.map(escapeCsv).join(','),
      ...rows.map((row) => row.map((cell) => escapeCsv(cell)).join(',')),
    ].join('\n');

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `privacy-audit-log-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <div className="w-full space-y-12 animate-in fade-in duration-500">
      <PageHeader title="Privacy Center" breadcrumbs={[{ label: 'Privacy & Security' }]} />

      <section>
        <div className="mb-6 flex items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <ShieldCheck size={20} />
          </div>
          <h2 className="text-xl font-bold text-text-primary">Your Data Rights</h2>
        </div>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-3">
          <PrivacyCard
            title="Download Data"
            description="Request a complete archive of your personal information and documents stored in our system."
            actionLabel="Request Export"
            onAction={handleDataExport}
            icon={FileText}
            status={latestRequestStatus.exportStatus}
          />
          <PrivacyCard
            title="Correction"
            description="Found an error? Notify us to correct your personal details, tax residence, or profile information."
            actionLabel="Notify Team"
            onAction={handleCorrectionRequest}
            icon={ArrowRight}
            status={latestRequestStatus.correctionStatus}
          />
          <PrivacyCard
            title="Deletion"
            description="Request to be forgotten. Note: Legal regulatory retention periods may apply to financial data."
            actionLabel="Request Deletion"
            onAction={handleDeletionRequest}
            icon={Search}
            status={latestRequestStatus.deletionStatus}
          />
        </div>
      </section>

      <div className="grid grid-cols-1 gap-12 lg:grid-cols-3">
        <div className="space-y-8 lg:col-span-2">
          <section>
            <h2 className="mb-6 text-lg font-bold text-text-primary">Communication Preferences</h2>
            <ConsentToggles preferences={preferences} onChange={handleConsentChange} />
            {!isInvestorRole && (
              <p className="mt-3 text-xs text-text-secondary">
                Privacy notification controls are editable on investor profiles. Your role currently has read-only privacy preferences.
              </p>
            )}
          </section>

          <Card className="relative overflow-hidden border-none bg-surface p-8 text-text-primary">
            <div className="absolute right-0 top-0 p-8 opacity-10">
              <ShieldCheck size={100} />
            </div>
            <div className="relative z-10">
              <h3 className="mb-2 text-lg font-bold">Legal Retention Notice</h3>
              <p className="max-w-xl text-xs leading-relaxed text-text-secondary">
                Aurus is required by financial regulations to retain KYC and transaction records for 7 years after account closure.
                Deletion requests will remove active profile visibility, while regulated records remain encrypted for compliance.
              </p>
              <div className="mt-4 inline-flex items-center gap-2 rounded-lg bg-surface-muted px-3 py-2 text-xs text-text-secondary">
                <Clock3 size={12} />
                Security policy snapshot: 2FA active · {security?.mfaMethod || 'EMAIL_OTP'}
              </div>
            </div>
          </Card>
        </div>

        <aside className="space-y-8">
          <div>
            <h2 className="mb-6 text-lg font-bold text-text-primary">Security History</h2>
            <Card className="border-border p-6">
              <AuditTimeline events={auditEvents} />
              <Button
                variant="outline"
                size="sm"
                className="mt-4 w-full"
                onClick={downloadAuditLog}
              >
                Download Full Security Log
              </Button>
            </Card>
          </div>
        </aside>
      </div>
    </div>
  );
}
