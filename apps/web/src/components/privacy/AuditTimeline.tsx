import React from 'react';
import {
  LogIn,
  FileUp,
  FileDown,
  ShieldCheck,
  CheckCircle2,
} from 'lucide-react';

interface AuditEvent {
  id: string;
  type: 'LOGIN' | 'UPLOAD' | 'DOWNLOAD' | 'STATUS_CHANGE' | 'PRIVACY_REQUEST';
  actor: string;
  description: string;
  timestamp: string;
}

interface AuditTimelineProps {
  events: AuditEvent[];
}

const ICON_MAP = {
  LOGIN: { icon: LogIn, color: 'text-primary', bg: 'bg-primary/10 border-primary/20' },
  UPLOAD: { icon: FileUp, color: 'text-warning', bg: 'bg-warning/10 border-warning/20' },
  DOWNLOAD: { icon: FileDown, color: 'text-success', bg: 'bg-success/10 border-success/20' },
  STATUS_CHANGE: { icon: CheckCircle2, color: 'text-primary', bg: 'bg-surface-muted border-border' },
  PRIVACY_REQUEST: { icon: ShieldCheck, color: 'text-danger', bg: 'bg-danger/10 border-danger/20' },
};

export const AuditTimeline: React.FC<AuditTimelineProps> = ({ events }) => {
  return (
    <div className="space-y-6">
      {events.map((event, idx) => {
        const config = ICON_MAP[event.type];
        const Icon = config.icon;

        return (
          <div key={event.id} className="flex gap-4 group">
            <div className="flex flex-col items-center">
              <div
                className={`z-10 flex h-8 w-8 items-center justify-center rounded-lg border transition-all ${config.bg} ${config.color} group-hover:scale-110`}
              >
                <Icon size={14} />
              </div>
              {idx < events.length - 1 && <div className="w-px h-full bg-border my-1" />}
            </div>
            <div className="pb-8">
              <div className="flex items-center gap-2 mb-1">
                <span className="text-xs font-bold text-text-primary">{event.actor}</span>
                <span className="text-xs text-text-secondary/50">-</span>
                <span className="text-xs text-text-secondary">{event.timestamp}</span>
              </div>
              <p className="text-xs text-text-secondary leading-relaxed font-medium">
                {event.description}
              </p>
            </div>
          </div>
        );
      })}
    </div>
  );
};
