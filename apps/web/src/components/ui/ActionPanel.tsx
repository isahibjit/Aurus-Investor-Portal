import { ArrowRight, Info, AlertTriangle, CheckCircle } from 'lucide-react';
import { Button } from './Button';
import { Card } from './Card';
import { cn } from '../../lib/utils';

interface ActionPanelProps {
  title: string;
  description: string;
  ctaLabel: string;
  onCtaClick?: () => void;
  ctaLink?: string;
  helperText?: string;
  status?: 'warning' | 'info' | 'success';
}

export const ActionPanel: React.FC<ActionPanelProps> = ({
  title,
  description,
  ctaLabel,
  onCtaClick,
  ctaLink,
  helperText,
  status = 'info'
}) => {
  const styles = {
    info: 'bg-surface-muted/70 text-text-primary border-border',
    warning: 'bg-warning/10 text-text-primary border-warning/25',
    success: 'bg-primary/10 text-text-primary border-primary/25'
  };

  const icons = {
    info: Info,
    warning: AlertTriangle,
    success: CheckCircle
  };

  const Icon = icons[status];

  return (
    <Card className={cn("p-8 overflow-hidden relative border", styles[status])}>
       {/* Background Decor */}
       <div className="absolute top-0 right-0 p-8 opacity-10 rotate-12">
          <Icon size={140} />
       </div>

        <div className="relative z-10 max-w-2xl">
           <div className={cn("flex items-center gap-2 mb-4 font-bold uppercase tracking-wider text-xs", {
             'text-primary': status === 'info' || status === 'success',
             'text-warning': status === 'warning',
           })}>
             <Icon size={16} />
             <p>Required Action</p>
           </div>
          
          <h2 className="text-3xl font-bold mb-4 tracking-tight leading-none">{title}</h2>
          <p className="text-base opacity-90 mb-8 leading-relaxed font-medium max-w-xl">
             {description}
          </p>
          
          <div className="flex flex-col sm:flex-row items-center gap-6">
             {ctaLink ? (
                <Button variant={status === 'info' ? 'primary' : 'outline'} size="lg" asChild className={cn("w-full sm:w-auto gap-2 group", {
                  'border-warning/50 text-warning hover:bg-warning/10 hover:text-warning': status === 'warning',
                  'border-primary/50 text-primary hover:bg-primary/10 hover:text-primary': status === 'success',
                })}>
                  <a href={ctaLink}>
                    {ctaLabel}
                    <ArrowRight size={16} className="group-hover:translate-x-1 transition-transform" />
                  </a>
                </Button>
             ) : (
                <Button 
                  variant={status === 'info' ? 'primary' : 'outline'}
                  size="lg" 
                  onClick={onCtaClick}
                  className={cn("w-full sm:w-auto gap-2 group", {
                    'border-warning/50 text-warning hover:bg-warning/10 hover:text-warning': status === 'warning',
                    'border-primary/50 text-primary hover:bg-primary/10 hover:text-primary': status === 'success',
                  })}
                >
                  {ctaLabel}
                  <ArrowRight size={16} className="group-hover:translate-x-1 transition-transform" />
                </Button>
             )}

              {helperText && (
                <div className="flex items-center gap-2 px-3 py-1.5 bg-surface border border-border rounded-full">
                   <div className="h-1.5 w-1.5 bg-primary/60 rounded-full animate-pulse" />
                   <p className="text-xs text-text-secondary font-medium">{helperText}</p>
                </div>
              )}
          </div>
       </div>
    </Card>
  );
};
