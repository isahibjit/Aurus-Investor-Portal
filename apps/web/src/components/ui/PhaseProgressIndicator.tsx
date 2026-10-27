import React from 'react';
import { CheckCircle2, ShieldCheck, FileText, Banknote } from 'lucide-react';
import { Link } from 'react-router-dom';
import { cn } from '../../lib/utils';
import { getInvestorPhaseProgress } from '../../lib/investorOnboarding';

export interface PhaseProgressIndicatorProps {
  currentStatus: string;
  metadata?: Record<string, any> | null;
  layout?: 'horizontal' | 'vertical' | 'responsive';
  className?: string;
}

const PHASES = [
  {
    key: 'PHASE_1',
    label: 'Solicitor Engagement',
    description: 'Sign engagement and pay fees',
    icon: FileText,
  },
  {
    key: 'PHASE_2',
    label: 'Due Diligence',
    description: 'Solictor KYC & verification',
    icon: ShieldCheck,
  },
  {
    key: 'PHASE_3',
    label: 'Subscription & Investment',
    description: 'Sign sub pack & wire funds',
    icon: Banknote,
  },
];

export function PhaseProgressIndicator({
  currentStatus,
  metadata,
  layout = 'horizontal',
  className,
}: PhaseProgressIndicatorProps) {
  const progress = getInvestorPhaseProgress(currentStatus, metadata);
  const phaseProgress = [progress.phase1, progress.phase2, progress.phase3];
  const allPending = phaseProgress.every((value) => value === 0);

  const phaseState = phaseProgress.map((value, index) => ({
    progress: value,
    isCompleted: value >= 100,
    isActive: (value > 0 && value < 100) || (allPending && index === 0),
  }));

  const isVertical = layout === 'vertical';
  const isResponsive = layout === 'responsive';

  return (
    <div
      className={cn(
        'flex w-full',
        isVertical ? 'flex-col gap-8' : 
        isResponsive ? 'flex-col md:flex-row items-start md:items-center justify-between gap-6 md:gap-4' : 
        'flex-row items-center justify-between gap-4',
        className
      )}
    >
      {PHASES.map((phase, index) => {
        const { isCompleted, isActive, progress } = phaseState[index];
        const Icon = phase.icon;

        return (
          <div
            key={phase.key}
            className={cn(
              'group relative flex flex-1',
              isVertical ? 'flex-row items-start' : 
              isResponsive ? 'flex-row md:flex-col items-start md:items-center md:text-center w-full md:w-auto' : 
              'flex-col items-center text-center'
            )}
            style={{ animationDelay: `${index * 150}ms` }}
          >
            {/* Connecting Lines */}
            {/* Horizontal Line (Desktop/Responsive) */}
            {(layout === 'horizontal' || isResponsive) && index < PHASES.length - 1 && (
              <div 
                className={cn(
                    isResponsive ? "md:block hidden" : "",
                    "absolute left-[calc(50%+1.5rem)] top-6 w-[calc(100%-2rem)] border-t-2 z-0 transition-colors duration-500",
                    isCompleted ? "border-primary border-solid" : "border-border border-dashed"
                )}
              />
            )}
            {/* Vertical Line (Mobile/Responsive) */}
            {(isVertical || isResponsive) && index < PHASES.length - 1 && (
                <div 
                  className={cn(
                      isResponsive ? "block md:hidden" : "",
                      "absolute left-6 top-12 bottom-[-2rem] border-l-2 z-0 transition-colors duration-500",
                      isCompleted ? "border-primary border-solid" : "border-border border-dashed"
                  )}
                />
            )}

            {/* Clickable Node Area */}
            <Link 
              to="/app/onboarding" 
              className={cn(
                "flex group/hover-target outline-none",
                isVertical ? "flex-row items-start w-full" : 
                isResponsive ? "flex-row md:flex-col items-start md:items-center md:text-center w-full" : 
                "flex-col items-center text-center"
              )}
            >
              {/* Icon Node */}
              <div className={cn(
                  "relative z-10 flex shrink-0 items-center justify-center rounded-2xl shadow-sm transition-all duration-300",
                  isVertical ? "h-12 w-12 mr-4" : 
                  isResponsive ? "h-12 w-12 mr-4 md:mr-0 md:mb-3" : 
                  "h-12 w-12 mb-3",
                  isCompleted ? "bg-primary text-white scale-100 group-hover/hover-target:scale-110 group-hover/hover-target:shadow-primary/30 shadow-primary/20" : 
                  isActive ? "bg-primary/10 text-primary border-2 border-primary scale-110 shadow-xl shadow-primary/10 group-hover/hover-target:bg-primary/20" : 
                  "bg-surface-muted border-2 border-border text-text-secondary scale-95 opacity-50 grayscale group-hover/hover-target:opacity-80 group-hover/hover-target:grayscale-0 group-hover/hover-target:scale-100"
              )}>
                <Icon size={isVertical ? 24 : 20} strokeWidth={isCompleted || isActive ? 2.5 : 2} />
                
                {isCompleted && (
                   <div className="absolute -bottom-1 -right-1 h-5 w-5 bg-white rounded-full flex items-center justify-center p-0.5 shadow-sm text-success">
                      <CheckCircle2 size={16} className="fill-current text-white stroke-success" />
                   </div>
                )}
              </div>

              {/* Content Details */}
              <div className={cn(
                  "flex flex-col flex-1",
                  isVertical ? "text-left pt-1" : 
                  isResponsive ? "text-left md:text-center pt-1 md:pt-0 items-start md:items-center" : 
                  "items-center"
              )}>
                <p className={cn(
                    "text-sm font-extrabold uppercase tracking-wide transition-colors duration-300 group-hover/hover-target:text-primary",
                    isCompleted || isActive ? "text-text-primary" : "text-text-secondary opacity-60"
                )}>
                  {phase.label}
                </p>
                <p className={cn(
                    "text-xs mt-1 transition-colors duration-300 font-medium",
                    isActive ? "text-primary" : "text-text-secondary opacity-70 group-hover/hover-target:opacity-100",
                    (!isVertical && !isResponsive) && "max-w-[140px]",
                    isResponsive && "max-w-none md:max-w-[140px]"
                )}>
                  {phase.description}
                </p>
                
                {isActive && (
                    <div className={cn("mt-2 text-[10px] font-bold uppercase tracking-widest text-primary animate-pulse", !isVertical && "mb-1")}>
                       {progress > 0 ? `${progress}% complete` : 'Current Phase'}
                    </div>
                )}
              </div>
            </Link>
          </div>
        );
      })}
    </div>
  );
}
