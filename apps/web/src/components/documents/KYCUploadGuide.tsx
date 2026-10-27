import React, { useState, useEffect } from 'react';
import { ScanFace, UploadCloud, ShieldCheck, CheckCircle2 } from 'lucide-react';
import { cn } from '../../lib/utils';

export const KYCUploadGuide = () => {
  const [activeStep, setActiveStep] = useState(0);

  useEffect(() => {
    const timer = setInterval(() => {
      setActiveStep((prev) => (prev + 1) % 4); // 0, 1, 2, 3 (pause)
    }, 2000);
    return () => clearInterval(timer);
  }, []);

  const steps = [
    {
      icon: <ScanFace />,
      title: 'Prepare Valid ID',
      desc: 'Passport or Driver\'s License',
      color: 'text-blue-500',
      bg: 'bg-blue-500/10',
      border: 'border-blue-500/20'
    },
    {
      icon: <UploadCloud />,
      title: 'Secure Upload',
      desc: 'Drag & drop into the box',
      color: 'text-purple-500',
      bg: 'bg-purple-500/10',
      border: 'border-purple-500/20'
    },
    {
      icon: <ShieldCheck />,
      title: 'Verify & Confirm',
      desc: 'Check details and submit',
      color: 'text-emerald-500',
      bg: 'bg-emerald-500/10',
      border: 'border-emerald-500/20'
    }
  ];

  return (
    <div className="space-y-4 mb-6">
      {steps.map((step, index) => {
        const isActive = activeStep === index;
        const isPast = activeStep > index;
        
        return (
          <div 
            key={index}
            className={cn(
              "relative flex items-center gap-4 p-3 rounded-xl border transition-all duration-500",
              isActive 
                ? `${step.bg} ${step.border} shadow-sm scale-[1.02]`
                : "bg-transparent border-transparent opacity-60 grayscale-[0.5]"
            )}
          >
            {/* Connecting Line */}
            {index !== steps.length - 1 && (
                <div className={cn(
                    "absolute left-[27px] top-[40px] w-0.5 h-6 rounded-full transition-colors duration-500",
                    isPast ? "bg-primary/50" : "bg-border/40"
                )} />
            )}

            <div className={cn(
              "h-10 w-10 shrink-0 rounded-full flex items-center justify-center border transition-all duration-500 z-10",
              isActive 
                ? `${step.color} bg-surface border-current shadow-sm` 
                : isPast
                    ? "bg-primary text-white border-primary"
                    : "bg-surface-muted text-text-secondary border-border"
            )}>
              {isPast ? <CheckCircle2 size={18} /> : React.cloneElement(step.icon as any, { size: 20 })}
            </div>
            
            <div className="space-y-0.5">
              <h4 className={cn(
                "text-sm font-bold transition-colors duration-300",
                isActive ? "text-text-primary" : "text-text-secondary"
              )}>
                {step.title}
              </h4>
              <p className="text-[11px] text-text-secondary font-medium">
                {step.desc}
              </p>
            </div>

            {isActive && (
                <div className="absolute right-4 w-2 h-2 rounded-full bg-primary/40 animate-ping" />
            )}
          </div>
        );
      })}
    </div>
  );
};
