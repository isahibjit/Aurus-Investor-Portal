import React from 'react';
import { Bell, Search, Menu, LogOut } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as Popover from '@radix-ui/react-popover';
import { Button } from '../ui/Button';
import { useAuth } from '../../contexts/AuthContext';
import { ThemeToggle } from '../ui/ThemeToggle';
import { BrandLogo } from '../ui/BrandLogo';
import api from '../../lib/api';

type HeaderNotification = {
  id: string;
  type: string;
  channel: string;
  payload?: Record<string, any> | null;
  createdAt: string;
  readAt?: string | null;
  isRead?: boolean;
};

const ONBOARDING_NOTIFICATION_COPY: Record<
  string,
  { title: string; body: string }
> = {
  ONBOARDING_INITIATED: {
    title: 'Sign Engagement Letter',
    body: 'Review and sign your legal engagement terms to begin onboarding.',
  },
  ENGAGEMENT_SIGNED: {
    title: 'Engagement Letter Signed',
    body: 'Your signed engagement letter is now awaiting solicitor countersignature.',
  },
  AWAITING_PAYMENT_CONFIRMATION: {
    title: 'Awaiting Payment Verification',
    body: 'Solicitor fee payment has been flagged and is awaiting verification.',
  },
  KYC_PENDING: {
    title: 'Due Diligence Checks',
    body: 'Phase 2 is now in progress while identity and background checks are completed.',
  },
  KYC_APPROVED: {
    title: 'Due Diligence Approved',
    body: 'Phase 2 is complete and your subscription documents are the next step.',
  },
  SUBSCRIPTION_COMPLETED_AWAITING_CONFIRMATION: {
    title: 'Awaiting Administrator Review',
    body: 'Your signed subscription pack is complete and awaiting administrator review.',
  },
  SUBSCRIPTION_CONFIRMED_BY_SOLICITOR: {
    title: 'Transfer Funds to Solicitor',
    body: 'Subscription is confirmed and investment funds can now be transferred.',
  },
  SOLICITOR_FUNDS_RECEIVED: {
    title: 'Funds Received by Solicitor',
    body: 'Your solicitor confirmed receipt of funds and is preparing transfer to the administrator.',
  },
  SOLICITOR_FUNDS_TRANSFERRED: {
    title: 'Funds Transferred to Administrator',
    body: 'Final administrator confirmation is now pending.',
  },
  ADMIN_FUNDS_CONFIRMED: {
    title: 'Awaiting Share Certificate',
    body: 'Funds are confirmed and share certificate issuance is the next step.',
  },
  COMPLETED: {
    title: 'Investment Active',
    body: 'Onboarding is complete and shares have been issued.',
  },
};

const formatRelativeTime = (value: string) => {
  const timestamp = new Date(value).getTime();
  if (!Number.isFinite(timestamp)) {
    return '';
  }

  const deltaSeconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (deltaSeconds < 60) return 'just now';
  if (deltaSeconds < 3600) return `${Math.floor(deltaSeconds / 60)}m ago`;
  if (deltaSeconds < 86400) return `${Math.floor(deltaSeconds / 3600)}h ago`;
  if (deltaSeconds < 604800) return `${Math.floor(deltaSeconds / 86400)}d ago`;

  return new Date(value).toLocaleDateString();
};

const formatNotificationTitle = (notification: HeaderNotification) => {
  const payload = (notification.payload ?? {}) as Record<string, any>;
  const event = String(payload.event || '');

  if (event === 'PAYMENT_NOTIFICATION_SENT') {
    return `Payment alert from ${payload.investorName || 'an investor'}`;
  }

  if (event === 'INVESTOR_MESSAGE_NO_SOLICITOR') {
    return `Investor needs solicitor assignment`;
  }

  if (event === 'INVESTOR_ASSIGNED') {
    return `New investor assigned: ${payload.investorName || 'Investor'}`;
  }

  if (event === 'PAYMENT_CONFIRMED') {
    return 'Payment confirmed';
  }

  if (event === 'SOLICITOR_FEE_PAYMENT_SUCCEEDED') {
    return `Solicitor fee received from ${payload.investorName || 'an investor'}`;
  }

  if (event === 'SOLICITOR_REMINDER_REQUESTED') {
    return `Investor reminder from ${payload.investorName || 'an investor'}`;
  }

  if (event === 'REPORT_UPLOAD_REQUESTED') {
    return `${payload.reportType || 'Report'} upload requested`;
  }

  if (event === 'ADMIN_FINAL_APPROVAL_REQUIRED') {
    return `Final approval required for ${payload.investorName || 'an investor'}`;
  }

  if (event === 'ONBOARDING_STATUS_ADVANCED') {
    const toStatus = typeof payload.toStatus === 'string' ? payload.toStatus : '';
    return ONBOARDING_NOTIFICATION_COPY[toStatus]?.title || 'Onboarding update';
  }

  if (event === 'KYC_REJECTED') {
    return 'KYC Re-submission Requested';
  }

  if (event === 'FUNDS_TRANSFER_REQUESTED') {
    return 'Funds Transfer Requested';
  }

  if (event === 'SHARE_CERTIFICATE_ISSUED') {
    return 'Share Certificate Issued';
  }

  if (event === 'NEW_MESSAGE' || notification.type === 'MESSAGE_REPLY') {
    const sender = typeof payload.senderEmail === 'string' ? payload.senderEmail.trim() : '';
    return sender ? `Message from ${sender}` : 'New message';
  }

  if (notification.type === 'SIGNATURE_READY') {
    return `${payload.docType || 'Document'} ready for signature`;
  }

  if (notification.type === 'DOC_UPLOADED') {
    return 'New Document Uploaded';
  }

  if (notification.type === 'STATUS_CHANGED') {
    return 'Status Update';
  }

  if (notification.type === 'FUNDS_TRANSFER_ACTION_REQUIRED') {
    return 'Funds Transfer Verification Required';
  }

  return 'New notification';
};

const formatNotificationBody = (notification: HeaderNotification) => {
  const payload = (notification.payload ?? {}) as Record<string, any>;
  const event = String(payload.event || '');

  if (event === 'PAYMENT_NOTIFICATION_SENT') {
    const note = typeof payload.message === 'string' ? payload.message : payload.note;
    if (typeof note === 'string' && note.trim().length > 0) {
      return note.trim();
    }
    return payload.investorEmail || 'An investor reported payment sent.';
  }

  if (event === 'INVESTOR_MESSAGE_NO_SOLICITOR') {
    const note = typeof payload.message === 'string' ? payload.message : payload.note;
    const investorName = typeof payload.investorName === 'string' ? payload.investorName : 'An investor';
    const investorEmail = typeof payload.investorEmail === 'string' ? payload.investorEmail : '';
    if (typeof note === 'string' && note.trim().length > 0) {
      return `${investorName}: ${note.trim()}`;
    }
    return investorEmail
      ? `${investorName} (${investorEmail}) sent a payment confirmation message without an assigned solicitor.`
      : `${investorName} sent a payment confirmation message without an assigned solicitor.`;
  }

  if (event === 'INVESTOR_ASSIGNED') {
    return payload.investorEmail || 'You have been assigned a new investor.';
  }

  if (event === 'PAYMENT_CONFIRMED') {
    return 'Payment confirmed. The external KYC tracking process has now started.';
  }

  if (event === 'SOLICITOR_REMINDER_REQUESTED') {
    const investorName =
      typeof payload.investorName === 'string' ? payload.investorName : 'An investor';
    const count = Number(payload.reminderCount || 0);
    return `${investorName} sent a solicitor reminder${count > 0 ? ` (${count}/5)` : ''}.`;
  }

  if (event === 'REPORT_UPLOAD_REQUESTED') {
    const investorName =
      typeof payload.investorName === 'string' ? payload.investorName : 'An investor';
    const note = typeof payload.message === 'string' ? payload.message.trim() : '';
    const base = `${investorName} asked for a ${(payload.reportType || 'report')
      .toString()
      .toLowerCase()} upload.`;
    return note ? `${base} ${note}` : base;
  }

  if (event === 'ADMIN_FINAL_APPROVAL_REQUIRED') {
    const investorName =
      typeof payload.investorName === 'string' ? payload.investorName : 'An investor';
    const solicitorEmail =
      typeof payload.assignedSolicitorEmail === 'string'
        ? payload.assignedSolicitorEmail
        : '';
    if (solicitorEmail) {
      return `${investorName} is ready for administrator final approval after solicitor review by ${solicitorEmail}.`;
    }
    return `${investorName} is ready for administrator final approval after solicitor review.`;
  }

  if (event === 'ONBOARDING_STATUS_ADVANCED') {
    const fromStatus = typeof payload.fromStatus === 'string' ? payload.fromStatus : '';
    const toStatus = typeof payload.toStatus === 'string' ? payload.toStatus : '';
    
    if (toStatus) {
      if (fromStatus === toStatus && toStatus === 'KYC_PENDING') {
        return 'KYC documents updated.';
      }
      return (
        ONBOARDING_NOTIFICATION_COPY[toStatus]?.body ||
        'A new onboarding step has been reached.'
      );
    }
    return 'A new onboarding step has been reached.';
  }

  if (event === 'NEW_MESSAGE' || notification.type === 'MESSAGE_REPLY') {
    const subject =
      typeof payload.threadSubject === 'string' ? payload.threadSubject.trim() : '';
    const preview =
      typeof payload.message === 'string'
        ? payload.message
        : typeof payload.preview === 'string'
          ? payload.preview
          : '';
    const cleanPreview = preview.trim();

    if (subject && cleanPreview) {
      return `${cleanPreview} Thread: ${subject}.`;
    }
    if (cleanPreview) {
      return cleanPreview;
    }
    if (subject) {
      return `New message in thread: ${subject}.`;
    }
    return 'You received a new message.';
  }

  if (event === 'KYC_REJECTED') {
    return payload.text || payload.remarks || 'Your KYC documents require review and resubmission.';
  }

  if (event === 'FUNDS_TRANSFER_REQUESTED') {
    return payload.message || 'Please transfer your subscription funds to complete your investment.';
  }

  if (event === 'SHARE_CERTIFICATE_ISSUED') {
    return payload.message || 'Your share certificate has been issued and is available for download.';
  }

  if (notification.type === 'SIGNATURE_READY') {
    return 'Please open onboarding to complete the signature flow.';
  }

  if (notification.type === 'FUNDS_TRANSFER_ACTION_REQUIRED') {
    return `${payload.investorName || 'An investor'} has transferred funds. Please verify receipt.`;
  }

  if (typeof payload.message === 'string' && payload.message.trim().length > 0) {
    return payload.message.trim();
  }

  if (typeof payload.text === 'string' && payload.text.trim().length > 0) {
    return payload.text.trim();
  }

  return 'Open details to review this update.';
};

export function TopHeader({ onMobileMenuClick }: { onMobileMenuClick: () => void }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [isNotificationOpen, setIsNotificationOpen] = React.useState(false);
  const userInitials = user?.fullName
    ? user.fullName
        .split(' ')
        .map((part) => part[0])
        .join('')
        .substring(0, 2)
        .toUpperCase()
    : 'U';

  const notificationsQueryKey = ['notifications', user?.id] as const;

  const { data: notifications = [], isFetching, refetch } = useQuery<HeaderNotification[]>({
    queryKey: notificationsQueryKey,
    enabled: !!user?.id,
    refetchInterval: user?.id ? 15000 : false,
    queryFn: async () => {
      try {
        const response = await api.get('/notifications/me');
        return Array.isArray(response.data) ? response.data : [];
      } catch {
        return [];
      }
    },
  });

  const unreadCount = notifications.filter((notification) => !(notification.isRead ?? !!notification.readAt)).length;

  const markAsReadMutation = useMutation({
    mutationFn: async (id: string) => {
      await api.patch(`/notifications/${id}/read`);
      return id;
    },
    onSuccess: (id: string) => {
      queryClient.setQueryData<HeaderNotification[]>(notificationsQueryKey, (current = []) =>
        current.map((notification) =>
          notification.id === id
            ? { ...notification, isRead: true, readAt: new Date().toISOString() }
            : notification,
        ),
      );
    },
  });

  const markAllAsReadMutation = useMutation({
    mutationFn: async () => {
      await api.patch('/notifications/me/read-all');
    },
    onSuccess: () => {
      queryClient.setQueryData<HeaderNotification[]>(notificationsQueryKey, (current = []) =>
        current.map((notification) => ({ ...notification, isRead: true, readAt: new Date().toISOString() })),
      );
    },
  });

  const clearAllNotificationsMutation = useMutation({
    mutationFn: async () => {
      await api.delete('/notifications/me/clear-all');
    },
    onSuccess: () => {
      queryClient.setQueryData<HeaderNotification[]>(notificationsQueryKey, []);
    },
  });

  return (
    <header className="sticky top-0 z-30 flex h-16 w-full items-center justify-between border-b border-border bg-surface px-4 sm:px-6">
      <div className="flex items-center gap-3 min-w-0">
        <button onClick={onMobileMenuClick} className="lg:hidden text-text-secondary hover:text-text-primary p-1">
          <Menu className="h-5 w-5" />
        </button>

        <div className="lg:hidden shrink-0">
          <BrandLogo className="h-7 w-auto" alt="Aurus" />
        </div>

        <div className="hidden lg:flex items-center relative shrink-0">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-text-secondary pointer-events-none" />
          <input
            type="text"
            placeholder="Search..."
            className="h-8 w-44 lg:w-56 rounded-md border border-border bg-surface-muted/60 pl-8 pr-3 text-xs text-text-primary placeholder:text-text-secondary/60 focus:outline-none focus:ring-1 focus:ring-primary/30 focus:border-primary focus:bg-surface focus:w-64 transition-all duration-200"
          />
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <ThemeToggle />

        <Popover.Root
          open={isNotificationOpen}
          onOpenChange={(nextOpen) => {
            setIsNotificationOpen(nextOpen);
            if (nextOpen) {
              void refetch();
            }
          }}
        >
          <Popover.Trigger asChild>
            <Button variant="ghost" size="icon" className="relative text-text-secondary">
              <Bell className="h-5 w-5" />
              {unreadCount > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[1.1rem] rounded-full bg-danger px-1 text-[10px] font-semibold leading-4 text-white">
                  {unreadCount > 9 ? '9+' : unreadCount}
                </span>
              )}
            </Button>
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Content className="z-50 w-[22rem] rounded-lg border border-border bg-surface p-0 shadow-lg" align="end" sideOffset={8}>
              <div className="flex items-center justify-between border-b border-border px-4 py-3">
                <div>
                  <p className="text-sm font-semibold text-text-primary">Notifications</p>
                  <p className="text-xs text-text-secondary">{unreadCount} unread</p>
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    className="text-xs font-medium text-primary hover:underline disabled:opacity-50"
                    onClick={() => markAllAsReadMutation.mutate()}
                    disabled={
                      unreadCount === 0 ||
                      markAllAsReadMutation.isPending ||
                      clearAllNotificationsMutation.isPending
                    }
                  >
                    Mark all read
                  </button>
                  <button
                    type="button"
                    className="text-xs font-medium text-danger hover:underline disabled:opacity-50"
                    onClick={() => clearAllNotificationsMutation.mutate()}
                    disabled={
                      notifications.length === 0 ||
                      clearAllNotificationsMutation.isPending ||
                      markAllAsReadMutation.isPending
                    }
                  >
                    {clearAllNotificationsMutation.isPending ? 'Clearing...' : 'Clear all'}
                  </button>
                </div>
              </div>

              <div className="max-h-96 overflow-y-auto">
                {notifications.length === 0 && (
                  <div className="px-4 py-8 text-center">
                    <p className="text-sm text-text-secondary">No notifications yet.</p>
                  </div>
                )}

                {notifications.map((notification) => {
                  const isRead = notification.isRead ?? !!notification.readAt;
                  return (
                    <button
                      key={notification.id}
                      type="button"
                      className={`w-full border-b border-border/70 px-4 py-3 text-left transition-colors ${
                        isRead ? 'bg-surface' : 'bg-primary/5 hover:bg-primary/10'
                      } hover:bg-surface-muted`}
                      onClick={() => {
                        if (!isRead) {
                          markAsReadMutation.mutate(notification.id);
                        }

                        const payload = (notification.payload ?? {}) as Record<string, any>;
                        const event = String(payload.event || '');
                        const type = notification.type;

                        setIsNotificationOpen(false);

                        if (payload.investorId && (user?.role === 'ADMIN' || user?.role === 'SOLICITOR')) {
                           navigate(`/staff/investors/${payload.investorId}`);
                           return;
                        }

                        if (event === 'NEW_MESSAGE' || type === 'MESSAGE_REPLY') {
                          navigate('/app/messages');
                          return;
                        }

                        if (
                             event === 'PAYMENT_CONFIRMED' || 
                             event === 'ONBOARDING_STATUS_ADVANCED' || 
                             type === 'SIGNATURE_READY' ||
                             event === 'SHARE_CERTIFICATE_ISSUED'
                        ) {
                          navigate('/app/onboarding');
                          return;
                        }
                        
                        if (payload.redirectUrl) {
                            navigate(payload.redirectUrl);
                        }
                      }}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <p className="text-sm font-medium text-text-primary">{formatNotificationTitle(notification)}</p>
                        {!isRead && <span className="mt-1 h-2 w-2 rounded-full bg-primary" />}
                      </div>
                      <p className="mt-1 line-clamp-2 text-xs text-text-secondary">{formatNotificationBody(notification)}</p>
                      <p className="mt-2 text-[11px] uppercase tracking-wide text-text-secondary/80">
                        {formatRelativeTime(notification.createdAt)}
                      </p>
                    </button>
                  );
                })}
              </div>

              <div className="border-t border-border px-4 py-2 text-right">
                <button
                  type="button"
                  className="text-xs font-medium text-text-secondary hover:text-text-primary"
                  onClick={() => {
                    void refetch();
                  }}
                >
                  {isFetching ? 'Refreshing...' : 'Refresh'}
                </button>
              </div>
            </Popover.Content>
          </Popover.Portal>
        </Popover.Root>

        <div className="h-6 w-px bg-border mx-1" />

        <Popover.Root>
          <Popover.Trigger asChild>
            <button className="flex items-center gap-2 outline-none">
              {user?.avatarUrl ? (
                <img
                  src={user.avatarUrl}
                  alt={user.fullName || user.email || 'Profile'}
                  className="h-8 w-8 rounded-full object-cover ring-2 ring-transparent hover:ring-primary/20 transition-all"
                />
              ) : (
                <div className="h-8 w-8 rounded-full bg-primary/10 text-primary flex items-center justify-center text-xs font-bold ring-2 ring-transparent hover:ring-primary/20 transition-all">
                  {userInitials}
                </div>
              )}
            </button>
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Content className="z-50 w-56 rounded-lg border border-border bg-surface p-1" align="end" sideOffset={5}>
              <div className="px-3 py-2 border-b border-border mb-1">
                <p className="text-sm font-medium text-text-primary truncate">{user?.fullName}</p>
                <p className="text-xs text-text-secondary truncate">{user?.email}</p>
              </div>
              <Button
                variant="ghost"
                className="w-full justify-start text-danger hover:text-danger hover:bg-danger/5 gap-2"
                onClick={() => logout()}
              >
                <LogOut className="h-4 w-4" />
                Sign out
              </Button>
            </Popover.Content>
          </Popover.Portal>
        </Popover.Root>
      </div>
    </header>
  );
}
