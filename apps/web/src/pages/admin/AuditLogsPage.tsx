import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import api from '../../lib/api';
import {
  AlertTriangle,
  Download,
  History,
  Search,
} from 'lucide-react';
import { PageHeader } from '../../components/layout/PageHeader';
import { AuditTimeline } from '../../components/privacy/AuditTimeline';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { Input } from '../../components/ui/Input';

type RawAuditEvent = {
  id: string;
  action: string;
  entityType?: string | null;
  entityId?: string | null;
  actor: string;
  actorEmail?: string | null;
  ip?: string | null;
  userAgent?: string | null;
  metadata?: Record<string, unknown> | null;
  createdAt: string;
};

type AuditLogResponse = {
  events: RawAuditEvent[];
  summary: {
    totalEvents: number;
    eventsLast24Hours: number;
    unusualLoginAttemptsLast24Hours: number;
    loginSuccessesLast24Hours: number;
    actionBreakdownLast24Hours: Record<string, number>;
  };
};

type TimelineEvent = {
  id: string;
  type: 'LOGIN' | 'UPLOAD' | 'DOWNLOAD' | 'STATUS_CHANGE' | 'PRIVACY_REQUEST';
  actor: string;
  description: string;
  timestamp: string;
};

export default function AuditLogsPage() {
  const [search, setSearch] = useState('');

  const { data, isLoading } = useQuery<AuditLogResponse>({
    queryKey: ['super-admin-audit-logs'],
    queryFn: async () => {
      const response = await api.get('/users/audit-logs', {
        params: { limit: 150 },
      });
      return response.data as AuditLogResponse;
    },
    refetchInterval: 30000,
  });

  const events = data?.events ?? [];
  const summary = data?.summary;

  const filteredEvents = useMemo(() => {
    const terms = search
      .trim()
      .toLowerCase()
      .split(/\s+/)
      .filter(Boolean);
    if (terms.length === 0) return events;

    return events.filter((event) => {
      const metadataString = event.metadata ? JSON.stringify(event.metadata).toLowerCase() : '';
      const haystack = [
        event.action,
        event.actor,
        event.actorEmail,
        event.entityType,
        event.entityId,
        event.ip,
        event.userAgent,
        metadataString,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();

      return terms.every((term) => haystack.includes(term));
    });
  }, [events, search]);

  const timelineEvents = useMemo<TimelineEvent[]>(
    () =>
      filteredEvents.map((event) => ({
        id: event.id,
        type: mapAuditEventType(event.action),
        actor: event.actor,
        description: buildAuditDescription(event),
        timestamp: formatRelativeTime(event.createdAt),
      })),
    [filteredEvents],
  );

  const exportAuditTrail = () => {
    const rows = filteredEvents.map((event) => [
      event.createdAt,
      event.action,
      event.actor,
      event.actorEmail || '',
      event.entityType || '',
      event.entityId || '',
      event.ip || '',
      event.userAgent || '',
      JSON.stringify(event.metadata || {}),
    ]);

    const csv = [
      [
        'createdAt',
        'action',
        'actor',
        'actorEmail',
        'entityType',
        'entityId',
        'ip',
        'userAgent',
        'metadata',
      ].join(','),
      ...rows.map((row) => row.map(toCsvValue).join(',')),
    ].join('\n');

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `audit-log-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const reviewLoginAlerts = () => {
    setSearch('failure');
  };

  return (
    <div className="space-y-10 w-full animate-in fade-in duration-500">
      <PageHeader
        title="Compliance Audit Log"
        breadcrumbs={[{ label: 'Security' }]}
        primaryAction={{ label: 'Export Audit Trail', icon: Download, onClick: exportAuditTrail }}
      />
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-8">
        <div className="lg:col-span-3 space-y-6">
          <Card className="p-4 flex items-center justify-between gap-4 border-border">
            <div className="relative flex-1">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-text-secondary" />
              <Input
                type="text"
                placeholder="Filter by actor, action, email, IP, or entity..."
                className="pl-10 h-10"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
              />
            </div>
            <Button variant="secondary" size="sm" onClick={() => setSearch('')}>
              Clear
            </Button>
          </Card>

          <Card className="p-10 border-border">
            {isLoading ? (
              <p className="text-sm text-text-secondary">Loading audit events...</p>
            ) : timelineEvents.length === 0 ? (
              <div className="text-center">
                <p className="text-sm font-medium text-text-primary">No matching audit events</p>
                <p className="mt-2 text-xs text-text-secondary">Adjust the filter or wait for new activity to be logged.</p>
              </div>
            ) : (
              <AuditTimeline events={timelineEvents} />
            )}
          </Card>
        </div>

        <aside className="space-y-6">
          <Card className="p-6 border-danger/20 bg-danger/5">
            <div className="flex items-center gap-2 text-danger mb-4">
              <AlertTriangle size={18} />
              <h3 className="text-xs font-bold uppercase tracking-wider">Security Alerts</h3>
            </div>
            <p className="text-xs text-danger/80 leading-relaxed font-medium">
              There {summary?.unusualLoginAttemptsLast24Hours === 1 ? 'is' : 'are'}{' '}
              <span className="font-bold">{summary?.unusualLoginAttemptsLast24Hours ?? 0} unusual login attempts</span>{' '}
              detected in the last 24 hours.
            </p>
            <Button variant="destructive" className="w-full mt-4" onClick={reviewLoginAlerts}>
              Review Now
            </Button>
          </Card>

          <Card className="p-6 border-border">
            <h3 className="text-sm font-bold text-text-primary mb-4 flex items-center gap-2">
              <History size={16} className="text-primary" />
              Audit Activity
            </h3>
            <div className="space-y-4">
              <SummaryRow label="Visible events" value={filteredEvents.length} />
              <SummaryRow label="Events in last 24h" value={summary?.eventsLast24Hours ?? 0} />
              <SummaryRow label="Successful logins in 24h" value={summary?.loginSuccessesLast24Hours ?? 0} />
              <SummaryRow
                label="Top action in 24h"
                value={getTopActionLabel(summary?.actionBreakdownLast24Hours)}
                isText
              />
            </div>
          </Card>
        </aside>
      </div>
    </div>
  );
}

function SummaryRow({
  label,
  value,
  isText = false,
}: {
  label: string;
  value: number | string;
  isText?: boolean;
}) {
  return (
    <div className="flex items-center justify-between rounded-lg border border-border bg-surface-muted/20 px-3 py-3">
      <span className="text-xs font-medium text-text-secondary">{label}</span>
      <span className={`font-semibold text-text-primary ${isText ? 'text-xs' : 'text-sm tabular-nums'}`}>{value}</span>
    </div>
  );
}

function mapAuditEventType(action: string): TimelineEvent['type'] {
  if (['LOGIN_SUCCESS', 'LOGIN_FAILURE', 'MFA_FAILURE', 'MFA_VERIFIED', 'PASSWORD_SETUP_REQUIRED'].includes(action)) {
    return 'LOGIN';
  }
  if (action.includes('UPLOAD')) {
    return 'UPLOAD';
  }
  if (action.includes('DOWNLOAD') || action.includes('EXPORT')) {
    return 'DOWNLOAD';
  }
  if (action.includes('PRIVACY') || action.includes('DSAR')) {
    return 'PRIVACY_REQUEST';
  }
  return 'STATUS_CHANGE';
}

function buildAuditDescription(event: RawAuditEvent) {
  const metadata = event.metadata || {};
  const email = asString(metadata.email) || event.actorEmail || event.actor;
  const reason = asString(metadata.reason);
  const stage = asString(metadata.stage);
  const method = asString(metadata.method);
  const entityLabel = [event.entityType, event.entityId].filter(Boolean).join(' ');

  switch (event.action) {
    case 'LOGIN_FAILURE':
      return `Failed login for ${email}${reason ? ` (${formatToken(reason)})` : ''}${event.ip ? ` from ${event.ip}` : ''}.`;
    case 'LOGIN_SUCCESS':
      return `Password accepted for ${email}${stage ? ` at ${formatToken(stage)}` : ''}${event.ip ? ` from ${event.ip}` : ''}.`;
    case 'MFA_FAILURE':
      return `MFA verification failed for ${email}${reason ? ` (${formatToken(reason)})` : ''}.`;
    case 'MFA_VERIFIED':
      return `MFA verified for ${email}${method ? ` via ${formatToken(method)}` : ''}.`;
    case 'PASSWORD_SETUP_REQUIRED':
      return `First-login password setup required for ${email}.`;
    default:
      return `${formatToken(event.action)}${entityLabel ? ` on ${entityLabel}` : ''}.`;
  }
}

function formatRelativeTime(value: string) {
  const timestamp = new Date(value).getTime();
  if (!Number.isFinite(timestamp)) return 'Unknown time';

  const diffMs = Date.now() - timestamp;
  const minutes = Math.floor(diffMs / (1000 * 60));
  if (minutes < 1) return 'Just now';
  if (minutes < 60) return `${minutes}m ago`;

  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;

  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;

  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(new Date(timestamp));
}

function formatToken(value: string) {
  return value
    .toLowerCase()
    .split('_')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function getTopActionLabel(actionBreakdown?: Record<string, number>) {
  if (!actionBreakdown || Object.keys(actionBreakdown).length === 0) {
    return 'No events';
  }

  const [topAction] = Object.entries(actionBreakdown).sort((a, b) => b[1] - a[1])[0];
  return formatToken(topAction);
}

function asString(value: unknown) {
  return typeof value === 'string' ? value : '';
}

function toCsvValue(value: string | number) {
  const normalized = String(value ?? '');
  return `"${normalized.replace(/"/g, '""')}"`;
}
