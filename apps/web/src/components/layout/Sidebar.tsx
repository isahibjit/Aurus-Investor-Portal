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
  ClipboardList
} from 'lucide-react';
import { NavLink } from 'react-router-dom';
import * as ScrollArea from '@radix-ui/react-scroll-area';
import * as Separator from '@radix-ui/react-separator';
import { Role } from '../../lib/permissions';
import { BrandLogo } from '../ui/BrandLogo';

interface SidebarProps {
  role?: Role;
}

interface NavItem {
  label: string;
  path: string;
  icon: any;
  roles: Role[];
}

const NAV_ITEMS: NavItem[] = [
  { label: 'Dashboard', path: '/app/dashboard', icon: LayoutDashboard, roles: ['INVESTOR', 'SOLICITOR', 'ADMIN', 'FUND_MANAGER'] },
  { label: 'Investors', path: '/app/investors', icon: Users, roles: ['SOLICITOR', 'ADMIN', 'FUND_MANAGER'] },
  { label: 'Onboarding', path: '/app/onboarding', icon: ClipboardList, roles: ['INVESTOR'] },
  { label: 'Documents', path: '/app/documents', icon: Files, roles: ['INVESTOR'] },
  { label: 'Messages', path: '/app/messages', icon: MessageSquare, roles: ['INVESTOR'] },
  { label: 'Reports', path: '/app/reports', icon: FilePieChart, roles: ['INVESTOR', 'SOLICITOR', 'FUND_MANAGER'] },
  // { label: 'Privacy Center', path: '/app/privacy', icon: ShieldCheck, roles: ['INVESTOR', 'SOLICITOR', 'ADMIN'] }, // Hidden pending legal review
  { label: 'User Mgmt', path: '/app/users', icon: UserCog, roles: ['ADMIN'] },
  { label: 'Audit Logs', path: '/app/audit-logs', icon: History, roles: ['ADMIN'] },
  { label: 'Settings', path: '/app/settings', icon: Settings, roles: ['INVESTOR', 'SOLICITOR', 'ADMIN', 'FUND_MANAGER'] },
];

export default function Sidebar({ role }: SidebarProps) {
  const filteredNav = NAV_ITEMS.filter(item => item.roles.includes(role || 'INVESTOR'));

  return (
    <div className="flex flex-col h-full bg-white">
      {/* Logo */}
      <div className="px-4 py-5 border-b border-slate-200">
        <div className="flex items-center gap-3">
          <BrandLogo className="h-10 w-auto" />
        </div>
      </div>

      {/* Navigation */}
      <ScrollArea.Root className="flex-1 w-full overflow-hidden">
        <ScrollArea.Viewport className="h-full w-full">
          <nav className="p-3 space-y-1">
            {filteredNav.map((item) => (
              <NavLink
                key={item.path}
                to={item.path}
                className={({ isActive }) => `
                  flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-all
                  ${isActive 
                    ? 'bg-primary-50 text-primary-700' 
                    : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'}
                `}
                >
                  <item.icon size={18} />
                {role === 'FUND_MANAGER' && item.path === '/app/investors'
                  ? 'Investor Directory'
                  : item.label}
              </NavLink>
            ))}
          </nav>
        </ScrollArea.Viewport>
        <ScrollArea.Scrollbar 
          className="flex select-none touch-none p-0.5 bg-slate-100 transition-colors duration-150 ease-out hover:bg-slate-200 data-[orientation=vertical]:w-2" 
          orientation="vertical"
        >
          <ScrollArea.Thumb className="flex-1 bg-slate-400 rounded-full" />
        </ScrollArea.Scrollbar>
      </ScrollArea.Root>

      {/* Status Footer */}
      <div className="p-4 border-t border-slate-200">
        <div className="px-3 py-2 rounded-lg bg-success-50 border border-success-100">
          <div className="flex items-center gap-2 mb-1">
            <div className="h-2 w-2 rounded-full bg-success-600 animate-pulse" />
            <p className="text-xs font-semibold text-success-700">System Status</p>
          </div>
          <p className="text-xs text-success-600">All services operational</p>
        </div>
      </div>
    </div>
  );
}
