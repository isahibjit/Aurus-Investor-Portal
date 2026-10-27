import React from 'react';
import { ShieldCheck, X } from 'lucide-react';
import { Button } from './Button';

interface ComplianceBannerProps {
  message?: string;
  onClose?: () => void;
}

export const ComplianceBanner: React.FC<ComplianceBannerProps> = ({ 
  message = "For your security, do not share bank details or passwords in messages. All communication is audited.",
  onClose 
}) => {
  return (
    <div className="relative shrink-0 overflow-hidden rounded-2xl border border-border bg-surface-muted px-3 py-3 sm:h-11 sm:rounded-lg sm:px-6 sm:py-0">
      {/* Visual Glint */}
      <div className="absolute inset-0 hidden bg-gradient-to-r from-transparent via-primary/5 to-transparent -translate-x-full animate-[shimmer_5s_infinite] sm:block" />
      
      <div className="relative z-10 flex w-full items-start justify-between gap-3 sm:h-full sm:items-center">
        <div className="flex min-w-0 flex-1 flex-col items-start gap-2 sm:flex-row sm:items-center sm:gap-3">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-primary/20 bg-primary/10 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-[0.18em] text-primary">
             <ShieldCheck size={12} />
             Secure
          </div>
          <p className="max-w-full text-[12px] leading-5 text-text-secondary sm:text-[11px] sm:leading-normal sm:tracking-wide">
            {message}
          </p>
        </div>
        
        {onClose && (
          <Button
            variant="ghost"
            size="icon"
            onClick={onClose}
            className="h-7 w-7 shrink-0 rounded-full text-text-secondary hover:text-text-primary sm:rounded-md"
          >
            <X size={14} />
          </Button>
        )}
      </div>
    </div>
  );
};
