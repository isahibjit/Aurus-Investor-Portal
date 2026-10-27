import React, { useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { cn } from '../../lib/utils';
import { Card } from '../ui/Card';

export interface JourneyPhaseContainerProps {
  phaseNumber: number;
  title: string;
  description: string;
  status: 'Complete' | 'In Progress' | 'Waiting' | 'Locked';
  progressText?: string;
  defaultExpanded?: boolean;
  children: React.ReactNode;
}

export function JourneyPhaseContainer({
  phaseNumber,
  title,
  description,
  status,
  progressText,
  defaultExpanded = false,
  children,
}: JourneyPhaseContainerProps) {
  const [isExpanded, setIsExpanded] = useState(defaultExpanded);

  const StatusPill = () => {
    switch (status) {
      case 'Complete':
        return <span className="bg-success/10 text-success px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider">Complete</span>;
      case 'In Progress':
        return <span className="bg-primary/10 text-primary px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ring-1 ring-primary/20 shadow-sm shadow-primary/10">In Progress</span>;
      case 'Waiting':
        return <span className="bg-warning/10 text-warning px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider">Waiting</span>;
      case 'Locked':
      default:
        return <span className="bg-surface-muted/50 text-text-secondary px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider">Locked</span>;
    }
  };

  const isLocked = status === 'Locked';
  const isComplete = status === 'Complete';

  return (
    <Card className={cn(
      "w-full overflow-hidden transition-all duration-300 shadow-sm",
      isLocked ? "bg-slate-50 border-slate-200/60 dark:bg-surface-muted/20 dark:border-border/60" : "bg-white border-slate-200 dark:bg-surface dark:border-border/60 hover:border-slate-300 dark:hover:border-border",
      status === 'In Progress' && "border-primary/40 dark:border-primary/30 shadow-[0px_4px_16px_rgba(42,63,154,0.06)] ring-1 ring-primary/5"
    )}>
      <button 
        onClick={() => setIsExpanded(!isExpanded)}
        className="w-full flex items-center justify-between p-4 sm:p-6 sm:px-8 text-left outline-none transition-colors hover:bg-surface-muted/5"
      >
        <div className="flex items-start gap-3 sm:gap-6 w-full">
          <div className={cn(
             "shrink-0 flex items-center justify-center w-10 h-10 sm:w-12 sm:h-12 rounded-xl text-lg sm:text-xl font-bold font-mono transition-colors",
             isComplete ? "bg-emerald-50 text-emerald-600 dark:bg-success/10 dark:text-success" : 
             status === 'In Progress' ? "bg-primary text-white shadow-md shadow-primary/20" : 
             "bg-slate-100 text-slate-400 dark:bg-surface-muted/50 dark:text-text-secondary"
          )}>
            {phaseNumber}
          </div>
          <div className="flex-1 min-w-0 pr-2">
             <div className="flex flex-wrap items-center gap-2 sm:gap-3 mb-1">
                <h2 className={cn("text-base sm:text-lg font-bold tracking-tight truncate", isLocked ? "text-text-secondary" : "text-text-primary")}>
                  {title}
                </h2>
                <div className="shrink-0"><StatusPill /></div>
             </div>
             <p className="text-xs sm:text-sm text-slate-500 dark:text-text-secondary font-medium w-full max-w-lg mb-1.5 leading-snug sm:leading-normal">{description}</p>
             {progressText && !isLocked && (
               <p className="text-[10px] font-bold text-slate-400 dark:text-text-secondary/70 uppercase tracking-widest">{progressText}</p>
             )}
          </div>
        </div>
        <div className="shrink-0 ml-2 sm:ml-4 p-1 sm:p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 dark:text-text-secondary/60 dark:hover:text-text-primary dark:hover:bg-surface-muted/10 rounded-full transition-colors">
           {isExpanded ? <ChevronUp size={20} className="sm:w-6 sm:h-6" /> : <ChevronDown size={20} className="sm:w-6 sm:h-6" />}
        </div>
      </button>

      {/* Expandable Content (Timeline Area) */}
      <div 
        className={cn(
          "grid transition-all duration-300 ease-in-out",
          isExpanded ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"
        )}
      >
         <div className="overflow-hidden">
            <div className="p-4 pl-12 sm:pl-20 sm:p-10 sm:pt-4 border-t border-slate-100 dark:border-border/20 bg-transparent">
              {children}
            </div>
         </div>
      </div>
    </Card>
  );
}
