import React from 'react';
import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '../ui/Button';

interface Breadcrumb {
  label: string;
  path?: string;
  onClick?: () => void;
}

interface PageHeaderProps {
  title: string;
  description?: string;
  breadcrumbs?: Breadcrumb[];
  primaryAction?: {
    label: string;
    onClick?: () => void;
    icon?: any;
    link?: string;
  };
  secondaryAction?: {
    label: string;
    onClick?: () => void;
    icon?: any;
    link?: string;
  };
  children?: React.ReactNode;
}

export const PageHeader: React.FC<PageHeaderProps> = ({ 
  title, 
  description,
  breadcrumbs, 
  primaryAction,
  secondaryAction,
  children
}) => {
  return (
    <div className="mb-8">
      {breadcrumbs && (
        <nav className="flex items-center gap-2 text-[10px] uppercase font-semibold tracking-wider mb-4 text-text-secondary/60">
          <Link to="/app/dashboard" className="hover:text-[var(--primary)] transition-colors">Portal</Link>
          {breadcrumbs.map((bc, idx) => (
            <React.Fragment key={idx}>
              <ChevronRight size={10} />
              {bc.path ? (
                <Link to={bc.path} className="hover:text-[var(--primary)] transition-colors">{bc.label}</Link>
              ) : bc.onClick ? (
                <button 
                  onClick={bc.onClick}
                  className="hover:text-[var(--primary)] transition-colors uppercase font-semibold tracking-wider"
                >
                  {bc.label}
                </button>
              ) : (
                <span className="text-text-secondary">{bc.label}</span>
              )}
            </React.Fragment>
          ))}
        </nav>
      )}

      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight text-text-primary">{title}</h1>
          {description && <p className="text-sm text-text-secondary mt-1 max-w-2xl">{description}</p>}
        </div>
        
        <div className="flex items-center gap-3">
          {secondaryAction && (
            <Button 
              variant="secondary" 
              size="sm" 
              asChild={!!secondaryAction.link}
              onClick={secondaryAction.onClick}
            >
              {secondaryAction.link ? (
                <Link to={secondaryAction.link}>{secondaryAction.label}</Link>
              ) : (
                secondaryAction.label
              )}
            </Button>
          )}

          {primaryAction && (
            <Button 
              size="sm" 
              asChild={!!primaryAction.link}
              onClick={primaryAction.onClick}
              className="gap-2"
            >
              {primaryAction.link ? (
                <Link to={primaryAction.link}>
                  {primaryAction.icon && <primaryAction.icon size={16} />}
                  {primaryAction.label}
                </Link>
              ) : (
                <>
                  {primaryAction.icon && <primaryAction.icon size={16} />}
                  {primaryAction.label}
                </>
              )}
            </Button>
          )}
        </div>
      </div>
      {children && <div className="mt-4">{children}</div>}
    </div>
  );
};
