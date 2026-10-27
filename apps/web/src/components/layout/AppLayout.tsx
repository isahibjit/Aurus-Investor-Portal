import * as React from 'react';
import { SidebarNav } from './SidebarNav';
import { TopHeader } from './TopHeader';
import { useAuth } from '../../contexts/AuthContext';
import * as Dialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { VisuallyHidden } from '@radix-ui/react-visually-hidden';
import { BrandLogo } from '../ui/BrandLogo';

const StaffWelcomeKit = React.lazy(() =>
  import('../shared/StaffWelcomeKit').then((module) => ({
    default: module.StaffWelcomeKit,
  })),
);

const PocketChat = React.lazy(() =>
  import('../messaging/PocketChat').then((module) => ({
    default: module.PocketChat,
  })),
);

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const { user, refreshUser } = useAuth();
  const canUseMessaging =
    user?.role === 'INVESTOR' ||
    user?.role === 'SOLICITOR' ||
    user?.role === 'ADMIN';
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false);
  const [showWelcomeKit, setShowWelcomeKit] = React.useState(false);

  React.useEffect(() => {
    // Show welcome kit if staff (non-investor) and hasn't seen it
    if (user && user.role !== 'INVESTOR' && !user.hasSeenWelcomeKit) {
      setShowWelcomeKit(true);
    }
  }, [user]);

  const handleWelcomeKitComplete = async () => {
    setShowWelcomeKit(false);
    await refreshUser();
  };

  return (
    <div className="flex min-h-screen bg-background text-text-primary font-sans">
      {/* Sidebar (Desktop) */}
      <aside className="hidden lg:fixed lg:inset-y-0 lg:z-40 lg:flex lg:w-64 lg:flex-col lg:border-r lg:border-border lg:bg-surface">
        <div className="flex h-16 items-center px-6 border-b border-border">
          <div className="flex items-center gap-2">
            <BrandLogo className="h-8 w-auto" />
          </div>
        </div>
        <div className="flex flex-1 flex-col overflow-y-auto">
          <SidebarNav role={user?.role} />
        </div>
        <div className="p-4 border-t border-border">
          <div className="rounded-lg bg-surface-muted p-3">
             <div className="flex items-center gap-2">
               <div className="h-2 w-2 rounded-full bg-primary/70 animate-pulse" />
               <p className="text-xs font-medium text-text-secondary">System Operational</p>
             </div>
          </div>
        </div>
      </aside>

      {showWelcomeKit && (
        <React.Suspense fallback={null}>
          <StaffWelcomeKit
            open={showWelcomeKit}
            onOpenChange={setShowWelcomeKit}
            onComplete={handleWelcomeKitComplete}
          />
        </React.Suspense>
      )}

      {/* Main Content */}
      <div className="flex flex-1 flex-col lg:pl-64">
        <TopHeader onMobileMenuClick={() => setMobileMenuOpen(true)} />
        
        <main className="flex-1 py-6">
          <div className="page-container h-full">
            {children}
          </div>
        </main>
      </div>

      {canUseMessaging && (
        <React.Suspense fallback={null}>
          <PocketChat />
        </React.Suspense>
      )}

      {/* Mobile Drawer */}
      <Dialog.Root open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
          <Dialog.Content className="fixed inset-y-0 left-0 z-50 h-full w-3/4 max-w-sm border-r border-border bg-surface p-0 shadow-xl transition ease-in-out data-[state=closed]:duration-300 data-[state=open]:duration-500 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:slide-out-to-left data-[state=open]:slide-in-from-left sm:max-w-sm">
             <Dialog.Title asChild>
                <VisuallyHidden>Mobile Menu</VisuallyHidden>
             </Dialog.Title>
            <div className="flex h-16 items-center justify-between px-6 border-b border-border">
              <BrandLogo className="h-8 w-auto" />
              <Dialog.Close className="rounded-sm opacity-70 ring-offset-background transition-opacity hover:opacity-100 focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2 disabled:pointer-events-none data-[state=open]:bg-secondary">
                <X className="h-5 w-5" />
                <span className="sr-only">Close</span>
              </Dialog.Close>
            </div>
            <div className="h-full overflow-y-auto py-6">
              <SidebarNav role={user?.role} />
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}
