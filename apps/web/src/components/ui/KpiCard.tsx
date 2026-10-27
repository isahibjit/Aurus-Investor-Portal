import React from 'react';
import { TrendingUp, TrendingDown } from 'lucide-react';
import { Card } from './Card';
import { cn } from '../../lib/utils';

interface KpiCardProps {
  label: string;
  value: string | number;
  icon: any;
  trend?: {
    value: string;
    isUp: boolean;
  };
  color?: string;
  bg?: string;
}

export const KpiCard: React.FC<KpiCardProps> = ({ 
  label, 
  value, 
  icon: Icon, 
  trend,
  color = 'text-text-primary',
  bg = 'bg-surface-muted'
}) => {
  return (
    <Card hover className="p-6 transition-all duration-300 group">
      <div className="flex items-center justify-between mb-6">
        <div className={cn(
          "p-3 rounded-lg border border-border/60 transition-colors group-hover:bg-primary/10 group-hover:text-primary group-hover:border-primary/40",
          bg, color
        )}>
          <Icon size={20} />
        </div>
        {trend && (
          <div className={cn(
            "flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium",
            trend.isUp ? 'bg-primary/10 text-primary' : 'bg-danger/10 text-danger'
          )}>
            {trend.isUp ? <TrendingUp size={12} /> : <TrendingDown size={12} />}
            {trend.value}
          </div>
        )}
      </div>
      <div>
        <p className="text-sm font-medium text-text-secondary mb-1">{label}</p>
        <p className="text-3xl font-bold text-text-primary tracking-tight">{value}</p>
      </div>
    </Card>
  );
};
