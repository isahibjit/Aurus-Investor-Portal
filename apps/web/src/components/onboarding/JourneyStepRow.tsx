import React from 'react';
import { CheckCircle2, Lock, Info } from 'lucide-react';
import { cn } from '../../lib/utils';
import { Button } from '../ui/Button';

export interface JourneyStepRowProps {
  title: string;
  description?: string;
  status: 'Complete' | 'Current' | 'Pending' | 'Locked' | 'Waiting';
  owner: 'Investor' | 'Solicitor' | 'Administrator' | 'System';
  isLast?: boolean;
  buttonLabel?: string;
  onButtonClick?: () => void;
  buttonDisabled?: boolean;
  customButton?: React.ReactNode;
  lockedReason?: string;
  onViewDetails?: () => void;
}

export function JourneyStepRow({
  title,
  description,
  status,
  owner,
  isLast = false,
  buttonLabel,
  onButtonClick,
  buttonDisabled,
  customButton,
  lockedReason,
  onViewDetails,
}: JourneyStepRowProps) {
  const isComplete = status === 'Complete';
  const isCurrent = status === 'Current';
  const isLocked = status === 'Locked';

  return (
    <div className="relative flex gap-6 sm:gap-8 group/step">
      {/* Vertical Timeline Track */}
      {!isLast && (
        <div className={cn(
          "absolute left-[11px] top-8 bottom-[-1rem] w-0.5 z-0",
          isComplete ? "bg-primary" : "bg-slate-200 dark:bg-border/40"
        )} />
      )}

      {/* Status Icon */}
      <div className="relative z-10 shrink-0 mt-1.5 flex justify-center w-6">
        {isComplete ? (
          <CheckCircle2 size={24} className="text-primary fill-surface-muted bg-surface rounded-full" strokeWidth={2.5} />
        ) : isCurrent ? (
          <span className="relative flex h-5 w-5 ml-0.5 mt-0.5">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-primary opacity-50"></span>
            <span className="relative inline-flex rounded-full h-5 w-5 bg-surface border-4 border-primary ring-2 ring-primary/20"></span>
          </span>
        ) : isLocked ? (
          <div className="w-6 h-6 rounded-full bg-slate-100 border border-slate-200 dark:bg-surface-muted dark:border-border flex items-center justify-center">
            <Lock size={12} className="text-slate-400 dark:text-text-secondary/50" />
          </div>
        ) : (
          <div className="w-5 h-5 ml-0.5 mt-0.5 rounded-full border-2 border-slate-300 dark:border-border/60 bg-white dark:bg-surface" />
        )}
      </div>

      {/* Content Block */}
      <div className={cn(
        "flex-1 pb-10 flex flex-col sm:flex-row sm:items-start justify-between gap-4 sm:gap-8 transition-opacity"
      )}>
        <div className="flex-1">
          <div className="flex flex-wrap items-center gap-2 sm:gap-3 mb-1.5">
            <h3 className={cn(
              "text-[15px] font-bold tracking-tight",
              isComplete || isCurrent ? "text-slate-800 dark:text-text-primary" : "text-slate-600 dark:text-text-primary/80"
            )}>
              {title}
            </h3>
            <span className={cn(
               "px-2 py-0.5 rounded-md text-[10px] font-bold",
               owner === 'Investor' ? "bg-blue-50 text-blue-700 border border-blue-200 dark:bg-primary/10 dark:text-primary dark:border-primary/20" :
               owner === 'Solicitor' ? "bg-amber-50 text-amber-700 border border-amber-200 dark:bg-warning/20 dark:text-warning dark:border-warning/30" :
               "bg-slate-100 border border-slate-200 text-slate-600 dark:bg-surface-muted dark:border-border dark:text-text-primary/70"
            )}>
              {owner} Action
            </span>
          </div>

          {description && (
            <p className="text-[13px] font-medium text-slate-500 dark:text-text-primary/60 max-w-xl leading-relaxed">
              {description}
            </p>
          )}

          {onViewDetails && (
            <button
               onClick={onViewDetails}
               className="mt-2 text-xs font-semibold text-primary hover:text-primary/80 transition-colors flex items-center gap-1.5"
            >
               <Info size={14} /> View Details
            </button>
          )}

          {isLocked && lockedReason && (
            <p className="mt-2 text-xs font-semibold text-slate-500 dark:text-text-primary/60 flex items-center gap-1.5">
               <Lock size={12} />
               Blocked by: {lockedReason}
            </p>
          )}

          {!isLocked && status === 'Waiting' && (
             <p className="mt-2 text-xs font-semibold text-slate-400 dark:text-text-primary/60">
                Pending upstream prerequisites
             </p>
          )}
        </div>

        {/* CTA Area */}
        <div className="shrink-0 sm:w-48 sm:text-right flex flex-col justify-start">
          {customButton ? customButton : buttonLabel && (isCurrent || isComplete) && (
            <Button
              variant="outline"
              onClick={onButtonClick}
              disabled={buttonDisabled}
              className={cn(
                "w-fit sm:w-auto text-xs font-bold px-5 h-9 rounded-full shadow-sm hover:shadow transition-all",
                !buttonDisabled
                   ? "bg-primary text-white border-0 hover:bg-primary/90 hover:scale-[1.02]" 
                   : "bg-surface-muted/50 border-border text-text-secondary cursor-not-allowed hover:bg-surface-muted/50 hover:text-text-secondary"
              )}
            >
              {buttonLabel}
            </Button>
          )}

        </div>
      </div>
    </div>
  );
}
