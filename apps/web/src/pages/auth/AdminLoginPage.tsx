import GenericLoginPage from './GenericLoginPage';
import { Users, ShieldCheck, Activity } from 'lucide-react';

export default function AdminLoginPage() {
  return (
    <GenericLoginPage 
      role="ADMIN"
      brandText="Administrator Citadel"
      title="Global Oversight Systems."
      subtitle="Comprehensive control for Aurus administrators. Manage users, monitor audit logs, and oversee fund integrity."
      accentColor="bg-[#182851]"
      stats={[
        { label: 'Uptime', value: '99.9%' },
        { label: 'Active Sessions', value: '24' },
        { label: 'System Health', value: <ShieldCheck className="text-emerald-400" size={20} /> }
      ]}
    />
  );
}

