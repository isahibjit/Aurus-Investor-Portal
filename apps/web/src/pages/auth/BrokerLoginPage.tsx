import GenericLoginPage from './GenericLoginPage';
import { Briefcase, Globe, Shield } from 'lucide-react';

export default function BrokerLoginPage() {
  return (
    <GenericLoginPage 
      role="BROKER"
      brandText="Broker Portal"
      title="Strategic Partnership. Global Reach."
      subtitle="Access global investment opportunities, managed documents, and project updates in a secure, professional environment."
      accentColor="bg-slate-900" 
      stats={[
        { label: 'Partnership', value: 'Strategic' },
        { label: 'Availability', value: 'Global' },
        { label: 'Network', value: 'Verified' }
      ]}
    />
  );
}
