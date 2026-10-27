import * as React from 'react';
import { cn } from '../../lib/utils';
import { Button } from '../ui/Button';

interface PageShellProps {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}

export function PageShell({ 
  title, 
  subtitle, 
  actions, 
  children, 
  className 
}: PageShellProps) {
  return (
    <div className={cn("flex flex-col gap-6 animate-in fade-in duration-500", className)}>
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-text-primary tracking-tight">{title}</h1>
          {subtitle && (
            <p className="text-sm text-text-secondary mt-1">{subtitle}</p>
          )}
        </div>
        {actions && (
          <div className="flex items-center gap-2">
            {actions}
          </div>
        )}
      </div>
      
      <div className="flex-1">
        {children}
      </div>
    </div>
  );
}
