import { AlertTriangle, CheckCircle2, Clock3, Info } from 'lucide-react';

export type InvitationDeliveryStatus = 'QUEUED' | 'SENT' | 'FAILED';

export type InvitationDelivery = {
  status: InvitationDeliveryStatus;
  email?: string;
  attemptedAt?: string;
  errorMessage?: string | null;
};

type DeliveryTone = 'danger' | 'success' | 'warning' | 'muted';

type DeliveryCopy = {
  label: string;
  description?: string;
  tone: DeliveryTone;
  Icon: typeof AlertTriangle;
};

export function getInvitationDelivery(metadata?: Record<string, unknown> | null): InvitationDelivery | null {
  const raw = metadata?.latestInvitationDelivery;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }

  const delivery = raw as Record<string, unknown>;
  const status = typeof delivery.status === 'string' ? delivery.status.toUpperCase() : '';
  if (!['QUEUED', 'SENT', 'FAILED'].includes(status)) {
    return null;
  }

  return {
    status: status as InvitationDeliveryStatus,
    email: typeof delivery.email === 'string' ? delivery.email : undefined,
    attemptedAt: typeof delivery.attemptedAt === 'string' ? delivery.attemptedAt : undefined,
    errorMessage: typeof delivery.errorMessage === 'string' ? delivery.errorMessage : null,
  };
}

function formatRelativeTime(value?: string | null) {
  if (!value) return null;

  const date = new Date(value).getTime();
  if (!Number.isFinite(date)) return null;

  const diffSeconds = Math.max(0, Math.floor((Date.now() - date) / 1000));
  if (diffSeconds < 60) return 'just now';
  if (diffSeconds < 3600) return `${Math.floor(diffSeconds / 60)}m ago`;
  if (diffSeconds < 86400) return `${Math.floor(diffSeconds / 3600)}h ago`;
  return `${Math.floor(diffSeconds / 86400)}d ago`;
}

function resolveDeliveryCopy(delivery: InvitationDelivery | null): DeliveryCopy {
  if (!delivery) {
    return {
      label: 'Not sent yet',
      description: 'No invitation attempt is recorded.',
      tone: 'muted',
      Icon: Info,
    };
  }

  if (delivery.status === 'QUEUED') {
    return {
      label: 'Queued',
      description: 'The invitation is waiting to be sent.',
      tone: 'warning',
      Icon: Clock3,
    };
  }

  if (delivery.status === 'SENT') {
    return {
      label: 'Sent',
      description: delivery.attemptedAt ? `Last sent ${formatRelativeTime(delivery.attemptedAt)}` : 'Invitation email accepted.',
      tone: 'success',
      Icon: CheckCircle2,
    };
  }

  const message = delivery.errorMessage || '';
  const normalized = message.toLowerCase();
  if (normalized.includes('email address is not verified')) {
    return {
      label: 'Delivery blocked',
      description: 'Email service approval is pending. Retry after SES production access is approved.',
      tone: 'warning',
      Icon: Clock3,
    };
  }

  if (normalized.includes('550 no such user here')) {
    return {
      label: 'Address rejected',
      description: 'The recipient mail server rejected this mailbox. Check the email address before retrying.',
      tone: 'danger',
      Icon: AlertTriangle,
    };
  }

  return {
    label: 'Delivery blocked',
    description: 'The email provider rejected this invite. Review the address and retry.',
    tone: 'danger',
    Icon: AlertTriangle,
  };
}

function getToneClassName(tone: DeliveryTone) {
  switch (tone) {
    case 'danger':
      return 'border-danger/25 bg-danger/10 text-danger';
    case 'success':
      return 'border-success/25 bg-success/10 text-success';
    case 'warning':
      return 'border-warning/25 bg-warning/10 text-warning';
    case 'muted':
      return 'border-border bg-surface-muted/40 text-text-secondary';
  }
}

export function InvitationDeliveryBadge({ delivery }: { delivery: InvitationDelivery | null }) {
  const copy = resolveDeliveryCopy(delivery);
  const Icon = copy.Icon;
  const attemptedAt = delivery?.status === 'FAILED' ? formatRelativeTime(delivery.attemptedAt) : null;

  return (
    <div className="max-w-xs space-y-1.5" title={delivery?.errorMessage || undefined}>
      <div
        className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold ${getToneClassName(
          copy.tone,
        )}`}
      >
        <Icon size={13} aria-hidden="true" />
        <span>{copy.label}</span>
      </div>
      {copy.description ? (
        <p className="line-clamp-2 text-xs leading-snug text-text-secondary">{copy.description}</p>
      ) : null}
      {attemptedAt ? <p className="text-[11px] text-text-secondary/80">Last attempt {attemptedAt}</p> : null}
    </div>
  );
}
