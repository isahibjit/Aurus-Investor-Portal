import React from 'react';

type StatusType = 'success' | 'warning' | 'error' | 'info' | 'neutral' | 'pending';

interface StatusPillProps {
  status: string;
  type?: StatusType;
  className?: string;
  labelOverride?: string;
}

const STATUS_MAP: Record<string, { type: StatusType; label: string }> = {
  ONBOARDING_INITIATED: { type: 'pending', label: 'Onboarding Started' },
  ENGAGEMENT_SIGNED: { type: 'success', label: 'Engagement Signed' },
  AWAITING_PAYMENT_CONFIRMATION: { type: 'pending', label: 'Solicitor fee pending' },
  KYC_PENDING: { type: 'warning', label: 'KYC Pending' },
  KYC_APPROVED: { type: 'success', label: 'KYC Approved' },
  SUBSCRIPTION_COMPLETED_AWAITING_CONFIRMATION: { type: 'pending', label: 'Subscription Pending Confirmation' },
  SUBSCRIPTION_CONFIRMED_BY_SOLICITOR: { type: 'info', label: 'Subscription Confirmed' },
  SOLICITOR_FUNDS_RECEIVED: { type: 'info', label: 'Funds Received (Solicitor)' },
  SOLICITOR_FUNDS_TRANSFERRED: { type: 'info', label: 'Funds Transferred to Administrator' },
  ADMIN_FUNDS_CONFIRMED: { type: 'success', label: 'Funds Confirmed (Administrator)' },
  COMPLETED: { type: 'success', label: 'Completed' },
  ACTIVE: { type: 'success', label: 'Active' },
  BLOCKED: { type: 'error', label: 'Blocked' },
  OPEN: { type: 'info', label: 'Open' },
  CLOSED: { type: 'neutral', label: 'Closed' },
};

const SCHEME: Record<StatusType, string> = {
  success: 'bg-success/10 text-success border-success/25',
  warning: 'bg-warning/10 text-warning border-warning/25',
  error: 'bg-danger/10 text-danger border-danger/25',
  info: 'bg-primary/10 text-primary border-primary/25',
  pending: 'bg-surface-muted text-text-secondary border-border',
  neutral: 'bg-surface-muted text-text-secondary border-border',
};

export const StatusPill: React.FC<StatusPillProps> = ({ status, type, className = "", labelOverride }) => {
  const config = STATUS_MAP[status] || { type: type || 'neutral', label: status.replace(/_/g, ' ') };
  
  return (
    <span className={`
      inline-flex items-center px-3 py-1 rounded-full border text-xs font-semibold
      ${SCHEME[config.type]}
      ${className}
    `}>
      {labelOverride || config.label}
    </span>
  );
};
