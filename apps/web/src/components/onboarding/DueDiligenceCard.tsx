import { CheckCircle2 } from 'lucide-react';
import { cn } from '../../lib/utils';
import { Card } from '../ui/Card';

export interface DueDiligenceCardProps {
  steps: {
    label: string;
    isCompleted: boolean;
  }[];
  isActive?: boolean;
}

export const DueDiligenceCard: React.FC<DueDiligenceCardProps> = ({ steps, isActive }) => {
  return (
    <div className="relative w-full mb-4">
      <Card className={cn(
        "relative p-5 border flex flex-col gap-4 overflow-hidden rounded-xl",
        isActive ? "bg-surface border-border/80 shadow-[0px_4px_12px_rgba(0,0,0,0.03)]" : "bg-surface border-border/60 shadow-[0px_2px_8px_rgba(0,0,0,0.02)]"
      )}>
        <h3 className={cn(
           "text-[10px] font-black uppercase tracking-widest relative z-10",
           "text-text-primary"
        )}>
           DUE DILIGENCE
        </h3>

        <div className="space-y-0 relative z-10">
          {/* Faint track line connecting all nodes */}
          <div className="absolute left-[9px] top-6 bottom-6 w-[1px] bg-border/40 z-0" />
          
          {steps.map((step, idx) => {
             const isCurrent = isActive && !step.isCompleted && (idx === 0 || steps[idx - 1].isCompleted);
             return (
              <div key={idx} className="relative z-10 flex items-start gap-4 py-3 w-full">
                {/* Left Check Icon */}
                <div className="mt-0.5 shrink-0 bg-surface flex items-center justify-center relative z-10 w-5 h-5">
                   {step.isCompleted || isCurrent ? (
                     <CheckCircle2 size={20} className={cn("fill-surface-muted rounded-full relative z-10", step.isCompleted ? "text-success" : "text-success")} strokeWidth={2.5} />
                   ) : (
                     <div className="w-[18px] h-[18px] rounded-full border border-border bg-surface" />
                   )}
                </div>
                
                {/* Sub-step Label */}
                <div className="flex-1 mt-0.5 flex items-start justify-between gap-4">
                   <span className={cn(
                     "text-sm tracking-tight",
                     step.isCompleted || isCurrent ? "text-text-primary font-bold" : "text-text-secondary/70 font-medium"
                   )}>
                     {idx + 1}. {step.label}
                   </span>
                   
                   {/* Right Check Icon (Only on completed) */}
                   {step.isCompleted && (
                     <div className="shrink-0">
                        <CheckCircle2 size={16} className="text-success fill-success/10" strokeWidth={3} />
                     </div>
                   )}
                </div>
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
};
