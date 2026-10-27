import React from 'react';
import * as Progress from '@radix-ui/react-progress';
import { CheckCircle2, Lock } from 'lucide-react';
import { cn } from '../../lib/utils';

interface Step {
  key: string;
  label: string;
  description?: string;
}

interface StepProgressProps {
  steps: Step[];
  currentStepKey: string;
  layout?: 'horizontal' | 'vertical';
}

export const StepProgress: React.FC<StepProgressProps> = ({ 
  steps, 
  currentStepKey, 
  layout = 'horizontal' 
}) => {
  const currentIndex = Math.max(steps.findIndex(s => s.key === currentStepKey), 0);
  const percentComplete = Math.round((currentIndex / (steps.length - 1)) * 100);

  if (layout === 'vertical') {
    return (
      <div className="space-y-4">
        <div className="mb-8 px-1">
          <div className="flex justify-between items-center mb-3">
            <p className="text-xs font-semibold text-text-secondary uppercase tracking-wider">Onboarding Velocity</p>
            <p className="text-xs font-bold text-text-primary">{percentComplete}%</p>
          </div>
          <Progress.Root className="relative overflow-hidden bg-surface-muted rounded-full w-full h-1.5" value={percentComplete}>
            <Progress.Indicator 
              className="bg-primary w-full h-full transition-transform duration-500 ease-[cubic-bezier(0.65, 0, 0.35, 1)]"
              style={{ transform: `translateX(-${100 - percentComplete}%)` }}
            />
          </Progress.Root>
        </div>

        <div className="space-y-3">
          {steps.map((step, idx) => {
            const isCompleted = idx < currentIndex;
            const isCurrent = idx === currentIndex;
            const isLocked = idx > currentIndex;

            return (
              <div key={step.key} className="flex gap-5 group">
                <div className="flex flex-col items-center">
                  <div className={cn(
                    "z-10 flex h-10 w-10 items-center justify-center rounded-xl border-2 transition-all duration-300 ring-offset-2",
                    isCompleted ? 'bg-primary border-primary text-white' : 
                    isCurrent ? 'bg-surface border-primary text-primary ring-2 ring-primary/20' : 
                    'bg-surface border-border text-text-secondary/50',
                    isCurrent && 'animate-roadmap-blink'
                  )}>
                    {isCompleted ? <CheckCircle2 size={18} /> : 
                     isLocked ? <Lock size={16} className="opacity-50" /> : 
                     <span className="text-sm font-bold">{idx + 1}</span>}
                  </div>
                  {idx < steps.length - 1 && (
                    <div className={cn(
                      "w-0.5 h-12 transition-colors duration-500",
                      isCompleted ? 'bg-primary/50' : 'bg-border'
                    )} />
                  )}
                </div>
                <div className="pt-2 pb-6">
                  <p className={cn(
                    "text-sm font-medium tracking-tight transition-all",
                    isCurrent ? 'text-text-primary font-bold animate-roadmap-blink-soft' : isCompleted ? 'text-text-secondary' : 'text-text-secondary/50'
                  )}>
                    {step.label}
                  </p>
                  {step.description && (
                    <p className={cn(
                      "text-xs mt-1 leading-relaxed max-w-xs",
                      isCurrent ? 'text-text-secondary' : 'text-text-secondary/40'
                    )}>
                      {step.description}
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // Horizontal Compact (for top of mobile or dashboard)
  return (
    <div className="w-full">
      <div className="flex items-center w-full mb-6">
        {steps.map((step, idx) => {
          const isCompleted = idx < currentIndex;
          const isCurrent = idx === currentIndex;

          return (
            <React.Fragment key={step.key}>
              <div className={cn("flex flex-col items-center gap-3 transition-all", isCurrent ? 'scale-105' : '')}>
                <div className={cn(
                  "h-8 w-8 lg:h-10 lg:w-10 rounded-full border-2 flex items-center justify-center transition-all duration-300 ring-offset-2",
                  isCompleted ? 'bg-primary border-primary text-white' : 
                  isCurrent ? 'bg-surface border-primary text-primary ring-2 ring-primary/20' : 
                  'bg-surface border-border text-text-secondary/40'
                )}>
                  {isCompleted ? <CheckCircle2 size={16} /> : <span className="text-xs lg:text-sm font-bold">{idx + 1}</span>}
                </div>
                <span className={cn(
                  "text-[10px] lg:text-xs font-medium hidden md:block",
                  isCurrent ? 'text-text-primary' : 'text-text-secondary/70'
                )}>
                  {step.label}
                </span>
              </div>
              {idx < steps.length - 1 && (
                <div className="flex-1 h-0.5 bg-surface-muted mx-2 lg:mx-4 rounded-full overflow-hidden">
                   <div className={cn(
                     "h-full transition-all duration-700",
                     isCompleted ? 'w-full bg-primary/70' : 'w-0'
                   )} />
                </div>
              )}
            </React.Fragment>
          );
        })}
      </div>
      <Progress.Root className="relative overflow-hidden bg-surface-muted rounded-full w-full h-1" value={percentComplete}>
        <Progress.Indicator 
          className="bg-primary w-full h-full transition-transform duration-500 ease-[cubic-bezier(0.65, 0, 0.35, 1)]"
          style={{ transform: `translateX(-${100 - percentComplete}%)` }}
        />
      </Progress.Root>
    </div>
  );
};
