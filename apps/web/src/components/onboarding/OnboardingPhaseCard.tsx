import { CheckCircle2 } from 'lucide-react';
import { cn } from '../../lib/utils';
import { Card } from '../ui/Card';

export interface OnboardingPhaseCardProps {
  title: string;
  icon?: React.ReactNode;
  isActive?: boolean;
  statusText?: string;
  subStatusText?: string;
  isCompleted?: boolean;
  completedDate?: string | null;
  buttonLabel?: string;
  onButtonClick?: () => void;
  buttonDisabled?: boolean;
  buttonVariant?: 'primary' | 'outline' | 'ghost'; // Based on Figma, action required tends to have a primary or text link. In the design it's a blue text 'Review & Sign' or 'Wire Instructions'. We can just use a ghost or variant.
}

export const OnboardingPhaseCard: React.FC<OnboardingPhaseCardProps> = ({
  title,
  icon,
  isActive,
  statusText,
  subStatusText,
  isCompleted,
  completedDate,
  buttonLabel,
  onButtonClick,
  buttonDisabled,
}) => {
  return (
    <Card className={cn(
      "relative p-5 flex flex-col items-start gap-1 mb-4 rounded-xl",
      isActive ? "bg-surface border-border/80 shadow-[0px_4px_12px_rgba(0,0,0,0.03)]" : "bg-surface border-border/60 shadow-[0px_2px_8px_rgba(0,0,0,0.02)]",
      isCompleted && "bg-surface-muted/10 border-border/40"
    )}>
       {isActive && <div className="absolute left-0 top-0 bottom-0 w-1.5 bg-primary rounded-l-xl" />}
       
      {/* Header */}
      <div className="flex w-full items-start justify-between relative z-10 mb-3">
        <h3 className={cn(
           "text-[10px] font-black uppercase tracking-widest",
           isActive ? "text-primary" : isCompleted ? "text-text-secondary" : "text-text-primary"
        )}>
          {title}
        </h3>
        {icon && <div className={cn("w-4 h-4", isActive ? "text-primary" : "text-text-secondary/40")}>{icon}</div>}
      </div>

      {/* Status Block */}
      <div className="space-y-0.5 w-full pb-4 relative z-10 border-b border-border/30 mb-3">
        {isCompleted ? (
          <>
            <p className="text-sm font-bold text-text-primary flex items-center gap-2">
              <CheckCircle2 size={16} className="text-success fill-success/10" strokeWidth={2.5} />
              {statusText || 'Completed'}
            </p>
            {completedDate && (
              <span className="text-[11px] font-medium text-text-secondary ml-6">{completedDate}</span>
            )}
          </>
        ) : (
          <>
            <div className="flex items-center gap-2">
              {isActive && (
                <div className="w-1.5 h-1.5 rounded-full bg-primary" />
              )}
              <p className={cn("text-sm font-bold", isActive ? "text-text-primary" : "text-text-primary opacity-90")}>
                {statusText || 'Awaiting Action'}
              </p>
            </div>
            {subStatusText && (
              <p className="text-[11px] font-medium text-text-secondary/70 mt-1 ml-3.5">
                {subStatusText}
              </p>
            )}
            {!subStatusText && !isActive && (
              <p className="text-[11px] font-medium text-text-secondary/50 mt-1">Pending prerequisites</p>
            )}
          </>
        )}
      </div>

      {/* Actions */}
      {buttonLabel && (
         <div className="w-full relative z-10 flex justify-end">
            <button
              onClick={onButtonClick}
              disabled={buttonDisabled}
              className={cn(
                "inline-flex items-center justify-center text-xs font-semibold px-4 py-2 rounded-full transition-all border",
                buttonDisabled 
                  ? "bg-surface-muted/50 border-border/50 text-text-secondary/40 cursor-not-allowed" 
                  : isActive || isCompleted
                  ? "bg-surface text-primary border-primary/30 hover:bg-primary/5"
                  : "bg-surface text-text-secondary border-border hover:border-text-secondary/50 hover:text-text-primary"
              )}
            >
               {buttonLabel}
            </button>
         </div>
      )}
    </Card>
  );
};
