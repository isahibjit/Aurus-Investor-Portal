import React from 'react';
import { ShieldCheck, Info, Download, Trash2, Edit3, MessageSquare } from 'lucide-react';

interface PrivacyCardProps {
  title: string;
  description: string;
  actionLabel: string;
  onAction: () => void;
  icon: any;
  status?: string;
}

export const PrivacyCard: React.FC<PrivacyCardProps> = ({
  title,
  description,
  actionLabel,
  onAction,
  icon: Icon,
  status
}) => {
  return (
    <div className="card p-6 flex flex-col justify-between group transition-all">
      <div>
        <div className="p-3 bg-surface-muted text-primary rounded-xl w-fit mb-4 group-hover:bg-primary/10 transition-colors">
          <Icon size={20} />
        </div>
        <h3 className="text-sm font-bold text-text-primary mb-2">{title}</h3>
        <p className="text-xs text-text-secondary leading-relaxed mb-6">
          {description}
        </p>
      </div>

      <div className="space-y-4">
        {status && (
          <div className="flex items-center gap-2 px-3 py-1.5 bg-primary/10 rounded-lg text-primary text-xs font-medium">
             <Info size={12} />
             {status}
          </div>
        )}
        <button 
          onClick={onAction}
          className="w-full py-2.5 bg-surface border border-border rounded-lg text-xs font-bold text-text-secondary hover:text-primary hover:border-primary/40 hover:bg-primary/5 transition-all"
        >
          {actionLabel}
        </button>
      </div>
    </div>
  );
};
