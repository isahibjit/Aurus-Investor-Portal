import React from 'react';
import { cn } from '../../lib/utils';
import { Card } from '../ui/Card';
import { CheckCircle2, Clock, AlertTriangle } from 'lucide-react';
import { Button } from '../ui/Button';

export interface JourneyProgressHeaderProps {
  globalStatus: string;
  actionTitle: string;
  actionDescription: string;
  actionOwner: 'Investor' | 'Solicitor' | 'Administrator' | 'System';
  actionButtonLabel?: string;
  onActionClick?: () => void;
  actionDisabled?: boolean;
  phase1Progress: number; // 0 to 100
  phase2Progress: number; // 0 to 100
  phase3Progress: number; // 0 to 100
  onScrollToPhase?: (phaseIndex: number) => void;
  onReminderClick?: () => void;
  reminderDisabled?: boolean;
  reminderLabel?: string;
}

export function JourneyProgressHeader({
  globalStatus,
  actionTitle,
  actionDescription,
  actionOwner,
  actionButtonLabel,
  onActionClick,
  actionDisabled,
  phase1Progress,
  phase2Progress,
  phase3Progress,
  onScrollToPhase,
  onReminderClick,
  reminderDisabled,
  reminderLabel,
}: JourneyProgressHeaderProps) {
  
  const isComplete = globalStatus === 'COMPLETED';
  const isWaiting = !isComplete && actionOwner !== 'Investor';
  const isActionInteractive = Boolean(onActionClick) && !actionDisabled;

  // Helper to render segmented progress bars
  const PhaseBar = ({ phase, title, progressFn, index }: { phase: number, title: string, progressFn: number, index: number }) => {
     const isActive = progressFn > 0 && progressFn < 100;
     const isCompleted = progressFn === 100;
     const isPending = progressFn === 0;

     return (
       <button 
         onClick={() => onScrollToPhase?.(index)}
         className={cn(
           "group relative flex-1 text-left flex flex-col gap-1.5 p-3 rounded-xl border transition-all duration-300 ease-out",
           "hover:shadow-[0px_4px_12px_rgba(0,0,0,0.05)] hover:-translate-y-1 transform-gpu",
           isActive ? "bg-primary/5 border-primary/20 shadow-sm" : 
           isCompleted ? "bg-success/5 border-success/20" : 
           "bg-surface border-transparent hover:border-border/60"
         )}
       >
          {isActive && (
            <div className="absolute inset-0 rounded-xl ring-1 ring-primary/20 animate-pulse pointer-events-none" />
          )}

          <div className="flex justify-between items-start w-full">
             <span className={cn(
               "text-[10px] font-bold transition-colors",
               isCompleted ? "text-success" : isActive ? "text-primary" : "text-text-secondary group-hover:text-text-primary"
             )}>
               Phase {phase}
             </span>
             <span className={cn(
               "text-xs font-extrabold transition-colors",
               isCompleted ? "text-success" : isActive ? "text-primary" : "text-text-secondary group-hover:text-text-primary"
             )}>
               {progressFn}%
             </span>
          </div>

          <p className={cn(
             "text-[13px] sm:text-sm font-bold truncate w-full transition-colors",
             isCompleted || isActive ? "text-text-primary" : "text-text-secondary group-hover:text-text-primary"
          )}>
            {title}
          </p>

          <div className="h-1.5 w-full bg-surface-muted/60 rounded-full overflow-hidden mt-1 transform-gpu">
             <div 
               className={cn(
                 "h-full transition-all duration-1000 ease-in-out rounded-full relative",
                 isCompleted ? "bg-success" : "bg-primary"
               )}
               style={{ width: `${progressFn}%` }}
             >
                {isActive && (
                   <div className="absolute inset-0 w-full h-full bg-white/20 animate-pulse" />
                )}
             </div>
          </div>
       </button>
     );
  };

  return (
    <div className="w-full flex flex-col gap-4 mt-1">
      {/* Top Health & Next Action Panel */}
       <Card className={cn(
         "w-full p-6 sm:p-8 flex flex-col gap-6 justify-between items-start bg-surface rounded-2xl relative overflow-hidden transition-all duration-300 shadow-[0px_8px_24px_rgba(0,0,0,0.04)]",
         isComplete ? "border-success/20 ring-1 ring-success/5" :
         isWaiting ? "border-border ring-1 ring-border/50" :
         "border-primary/20 ring-1 ring-primary/5"
       )}>
          {/* Decorative Gradient Background */}
          <div className={cn(
            "absolute top-0 right-0 w-[500px] h-full pointer-events-none transition-all duration-500",
            isComplete ? "bg-gradient-to-l from-success/5 via-success/5 to-transparent" :
            isWaiting ? "bg-gradient-to-l from-warning/10 via-warning/5 to-transparent" :
            "bg-gradient-to-l from-primary/5 via-primary/5 to-transparent"
          )} />

         <div className="flex flex-col gap-4 w-full relative z-10">
            {/* Global Status Pill */}
            <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3">
               <span className={cn(
                 "px-3 py-1 rounded-full text-xs font-bold flex items-center justify-center sm:justify-start gap-1.5 shadow-sm self-start sm:self-auto",
                  isComplete ? "bg-[#34A853]/10 text-[#34A853]" : 
                  isWaiting ? "bg-slate-100 dark:bg-slate-800/80 text-slate-600 dark:text-slate-300 border border-slate-200 dark:border-slate-700/50" :
                  "bg-primary text-white"
                )}>
                  {isComplete ? <CheckCircle2 size={14} strokeWidth={2.5} /> : <div className={cn("w-1.5 h-1.5 rounded-full animate-pulse", isWaiting ? "bg-slate-400" : "bg-white")} />}
                  {isComplete ? 'Journey Complete' : isWaiting ? 'Awaiting System Action' : 'Onboarding Active'}
                </span>
                <span className="text-sm font-semibold text-text-secondary">
                   {actionOwner} Action Required
                </span>
            </div>

            {/* Next Action Content */}
            <div className="flex flex-col sm:flex-row gap-4 sm:gap-5 items-start">
             <div className={cn(
               "shrink-0 w-10 h-10 sm:w-12 sm:h-12 rounded-xl border flex items-center justify-center shadow-sm hidden sm:flex transition-all relative overflow-hidden",
               isComplete ? "bg-success/10 border-success/20 text-success" :
               isWaiting ? "bg-slate-100 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700/50 text-slate-500 dark:text-slate-400" :
               "bg-primary/10 border-primary/20 text-primary"
             )}>
               {isComplete ? <CheckCircle2 size={24} /> : actionOwner === 'Investor' ? <AlertTriangle size={24} /> : <Clock size={24} />}
             </div>
               
               <div className="flex-1">
                  <div className="flex items-center gap-3 mb-2">
                   <div className={cn(
                     "shrink-0 w-8 h-8 rounded-lg border flex items-center justify-center shadow-sm sm:hidden transition-all",
                     isComplete ? "bg-success/10 border-success/20 text-success" :
                     isWaiting ? "bg-slate-100 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700/50 text-slate-500 dark:text-slate-400" :
                     "bg-primary/10 border-primary/20 text-primary"
                   )}>
                     {isComplete ? <CheckCircle2 size={18} /> : actionOwner === 'Investor' ? <AlertTriangle size={18} /> : <Clock size={18} />}
                   </div>
                     <h1 className="text-xl sm:text-2xl lg:text-3xl font-extrabold text-text-primary tracking-tight">
                        {actionTitle}
                     </h1>
                  </div>
                  <p className="text-sm sm:text-base font-medium text-text-secondary/80 max-w-2xl leading-relaxed">
                     {actionDescription}
                  </p>
               </div>
            </div>
         </div>

         {/* Contextual CTA */}
         {(actionButtonLabel || (isWaiting && actionOwner === 'Solicitor')) && (
            <div className="w-full shrink-0 relative z-10 flex flex-col gap-3 items-stretch mt-4">
               {actionButtonLabel ? (
                 <Button
                   variant="primary"
                   onClick={onActionClick}
                   disabled={!isActionInteractive}
                   className={cn(
                      "w-full lg:w-auto min-w-[220px] h-12 text-sm font-bold  transition-all rounded-xl",
                      isActionInteractive
                        ? "bg-primary text-white hover:bg-primary/90 hover:-translate-y-0.5 shadow-primary/30"
                        : "bg-surface-muted/50 border border-border text-text-secondary hover:text-white shadow-none cursor-not-allowed"
                   )}
                 >
                   {actionButtonLabel}
                 </Button>
               ) : null}
                {isWaiting && actionOwner === 'Solicitor' && (
                   <button
                     type="button"
                     onClick={onReminderClick}
                     disabled={!onReminderClick || reminderDisabled}
                     className={cn(
                       "group flex items-center justify-center gap-2 text-xs font-bold transition-all text-center w-full px-4 py-2 rounded-lg border",
                       onReminderClick && !reminderDisabled
                         ? "text-text-secondary hover:text-text-primary bg-surface-muted hover:bg-surface-muted/80 border-border/60"
                         : "text-text-secondary/50 bg-surface-muted/40 border-border/40 cursor-not-allowed",
                     )}
                   >
                      <Clock size={14} className="group-hover:rotate-12 transition-transform" />
                      {reminderLabel || `Send Reminder to ${actionOwner}`}
                   </button>
                )}
            </div>
         )}
      </Card>

      {/* Global Sector Progress Bar */}
      <div className="w-full bg-surface p-2 rounded-2xl border border-border/60 shadow-[0px_2px_8px_rgba(0,0,0,0.02)] flex flex-col gap-2 mt-2 relative z-10">
         <PhaseBar phase={1} title="Solicitor Engagement" progressFn={phase1Progress} index={0} />
         <PhaseBar phase={2} title="Due Diligence" progressFn={phase2Progress} index={1} />
         <PhaseBar phase={3} title="Subscription & Investment Funds" progressFn={phase3Progress} index={2} />
      </div>
    </div>
  );
}
