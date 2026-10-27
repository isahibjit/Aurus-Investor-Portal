import GenericLoginPage from './GenericLoginPage';
import { Scale, FileCheck, Shield } from 'lucide-react';

export default function SolicitorLoginPage() {
  return (
    <GenericLoginPage 
      role="SOLICITOR"
      brandText="Legal Vault"
      title="Professional Compliance."
      subtitle="Dedicated workroom for legal solicitors. Streamline KYC reviews, verify subscriptions, and maintain legal rigor."
      accentColor="bg-[#182851]"
      stats={[
        { label: 'Security', value: 'Tier 1' },
        { label: 'KYC Success', value: '98%' },
        { label: 'Drafting', value: 'v2.4' }
      ]}
    />
  );
}

