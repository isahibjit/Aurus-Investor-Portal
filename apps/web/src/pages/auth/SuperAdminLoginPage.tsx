import GenericLoginPage from './GenericLoginPage';
import { ShieldCheck, Server, Globe, Lock } from 'lucide-react';

export default function SuperAdminLoginPage({
  redirectPath,
  loginPath,
}: {
  redirectPath?: string;
  loginPath?: string;
}) {
  return (
    <GenericLoginPage 
      role="SUPER_ADMIN"
      brandText="Infrastructure Command"
      title="Global System Control."
      subtitle="Exclusive access for Aurus Infrastructure Architects. Manage core users, system mailing, and master audit logs."
      accentColor="bg-[#182851]"
      redirectPath={redirectPath}
      loginPath={loginPath}
      stats={[
        { label: 'Network Uptime', value: '100%' },
        { label: 'Security Tier', value: 'L5 Vault' },
        { label: 'Protocol', value: <Lock className="text-primary-light" size={20} /> }
      ]}
    />
  );
}

