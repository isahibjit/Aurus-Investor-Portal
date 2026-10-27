import { NavLink } from 'react-router-dom';
import { cn } from '../../lib/utils';
import { Role } from '../../lib/permissions';
import { 
  LayoutDashboard, 
  Users, 
  Files, 
  MessageSquare, 
  ShieldCheck, 
  Settings, 
  FilePieChart,
  UserCog,
  History,
  ClipboardList,
  Mail,
  Sparkles
} from 'lucide-react';

interface NavItem {
  label: string;
  path: string;
  icon: any;
  roles: Role[];
}

const NAV_ITEMS: NavItem[] = [
  { label: 'Dashboard', path: '/app/dashboard', icon: LayoutDashboard, roles: ['INVESTOR', 'SOLICITOR', 'ADMIN', 'FUND_MANAGER', 'MARKETING', 'BROKER'] },
  { label: 'Investors', path: '/app/investors', icon: Users, roles: ['SOLICITOR', 'ADMIN', 'MARKETING', 'FUND_MANAGER', 'BROKER'] },
  { label: 'Onboarding', path: '/app/onboarding', icon: ClipboardList, roles: ['INVESTOR'] },
  { label: 'Documents', path: '/app/documents', icon: Files, roles: ['INVESTOR', 'SOLICITOR', 'ADMIN', 'SUPER_ADMIN'] },
  { label: 'Messages', path: '/app/messages', icon: MessageSquare, roles: ['INVESTOR', 'SOLICITOR', 'ADMIN'] },
  { label: 'Reports', path: '/app/reports', icon: FilePieChart, roles: ['INVESTOR', 'SOLICITOR', 'FUND_MANAGER'] },
  { label: 'Users', path: '/app/users', icon: UserCog, roles: ['SUPER_ADMIN', 'MARKETING'] },
  { label: 'Welcome Kit', path: '/app/welcome-kit', icon: Sparkles, roles: ['SUPER_ADMIN'] },
  { label: 'Logs', path: '/app/audit-logs', icon: History, roles: ['SUPER_ADMIN'] },
  { label: 'Mailing', path: '/app/mailing', icon: Mail, roles: ['SUPER_ADMIN'] },
];

export function SidebarNav({ role }: { role?: Role }) {
  const filteredNav = NAV_ITEMS.filter(item => item.roles.includes(role || 'INVESTOR'));

  return (
    <nav className="flex-1 space-y-1 px-4 py-4">
      {filteredNav.map((item) => (
        <NavLink
          key={item.path}
          to={item.path}
          className={({ isActive }) => cn(
            "flex items-center gap-3.5 px-4 py-3 text-base font-semibold rounded-lg border border-transparent transition-colors",
            isActive 
              ? "bg-primary text-white border-primary/70 shadow-sm" 
              : "text-text-secondary hover:bg-surface-muted/80 hover:text-text-primary"
          )}
        >
          <item.icon className="h-5 w-5" />
          {role === 'FUND_MANAGER' && item.path === '/app/investors'
            ? 'Investor Directory'
            : role === 'MARKETING' && item.path === '/app/users'
              ? 'Brokers'
              : item.label}
        </NavLink>
      ))}

      <div className="my-5 border-t border-border mx-4" />

      {['INVESTOR', 'SOLICITOR', 'ADMIN', 'SUPER_ADMIN', 'FUND_MANAGER', 'MARKETING', 'BROKER'].includes(role || 'INVESTOR') && (
        <NavLink
          to="/app/settings"
          className={({ isActive }) => cn(
            "flex items-center gap-3.5 px-4 py-3 text-base font-semibold rounded-lg border border-transparent transition-colors",
            isActive 
              ? "bg-primary text-white border-primary/70 shadow-sm" 
              : "text-text-secondary hover:bg-surface-muted/80 hover:text-text-primary"
          )}
        >
          <Settings className="h-5 w-5" />
          Settings
        </NavLink>
      )}
    </nav>
  );
}
