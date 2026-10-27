import React from 'react';
import * as Switch from '@radix-ui/react-switch';

interface ConsentTogglesProps {
  preferences: {
    marketing: boolean;
    operational: boolean;
    audit: boolean;
  };
  onChange: (key: string, value: boolean) => void;
}

export const ConsentToggles: React.FC<ConsentTogglesProps> = ({ preferences, onChange }) => {
  return (
    <div className="card p-0 overflow-hidden divide-y divide-border">
      <div className="p-8 flex items-center justify-between group transition-colors hover:bg-surface-muted/40">
        <div className="max-w-md">
          <p className="text-sm font-bold text-text-primary tracking-tight">Operational Emails</p>
          <p className="text-xs text-text-secondary font-medium mt-1 leading-relaxed">
            Essential notifications regarding your account security, session persistence, and regulatory disclosures.
          </p>
        </div>
        <Switch.Root disabled checked={preferences.operational} className="w-12 h-7 bg-surface-muted rounded-full cursor-not-allowed opacity-50 outline-none">
          <Switch.Thumb className="block w-5 h-5 bg-white rounded-full transition-transform duration-100 translate-x-6 will-change-transform" />
        </Switch.Root>
      </div>

      <div className="p-8 flex items-center justify-between group transition-colors hover:bg-surface-muted/40">
        <div className="max-w-md">
          <p className="text-sm font-bold text-text-primary tracking-tight">Marketing & Insights</p>
          <p className="text-xs text-text-secondary font-medium mt-1 leading-relaxed">
            Periodic dispatches detailing fund performance metrics, new subscription windows, and solicitor insights.
          </p>
        </div>
        <Switch.Root 
          checked={preferences.marketing} 
          onCheckedChange={(val) => onChange('marketing', val)}
          className="w-12 h-7 bg-surface-muted data-[state=checked]:bg-primary rounded-full cursor-pointer transition-colors outline-none focus-visible:ring-4 focus-visible:ring-primary/20"
        >
          <Switch.Thumb className="block w-5 h-5 bg-white rounded-full transition-transform duration-100 translate-x-1 data-[state=checked]:translate-x-6 will-change-transform shadow-sm" />
        </Switch.Root>
      </div>

      <div className="p-8 flex items-center justify-between group transition-colors hover:bg-surface-muted/40">
        <div className="max-w-md">
          <p className="text-sm font-bold text-text-primary tracking-tight">Activity Auditing</p>
          <p className="text-xs text-text-secondary font-medium mt-1 leading-relaxed">
            Maintains a high-fidelity audit trail of your interactions for forensic review and security transparency.
          </p>
        </div>
        <Switch.Root 
          checked={preferences.audit} 
          onCheckedChange={(val) => onChange('audit', val)}
          className="w-12 h-7 bg-surface-muted data-[state=checked]:bg-primary rounded-full cursor-pointer transition-colors outline-none focus-visible:ring-4 focus-visible:ring-primary/20"
        >
          <Switch.Thumb className="block w-5 h-5 bg-white rounded-full transition-transform duration-100 translate-x-1 data-[state=checked]:translate-x-6 will-change-transform shadow-sm" />
        </Switch.Root>
      </div>
    </div>
  );
};
