import {
  Suspense,
  lazy,
  type ComponentType,
  type LazyExoticComponent,
} from 'react';
import { Navigate, Outlet, Route, Routes } from 'react-router-dom';
import { ProtectedRoute } from './components/auth/ProtectedRoute';
import { DashboardPageSkeleton } from './components/layout/DashboardPageSkeleton';
import { DocumentExplorerSkeleton } from './components/layout/DocumentExplorerSkeleton';
import { OnboardingPageSkeleton } from './components/layout/OnboardingPageSkeleton';
import { RouteLoader } from './components/ui/RouteLoader';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { MAILING_APP_PATH, MAILING_LOGIN_PATH } from './lib/authRouting';

type AppRole =
  | 'INVESTOR'
  | 'SOLICITOR'
  | 'ADMIN'
  | 'SUPER_ADMIN'
  | 'FUND_MANAGER'
  | 'MARKETING'
  | 'BROKER';

type LazyPage = LazyExoticComponent<ComponentType<Record<string, never>>>;

const AppLayout = lazy(() => import('./components/layout/AppLayout'));
const MessagingProvider = lazy(() =>
  import('./contexts/MessagingContext').then((module) => ({
    default: module.MessagingProvider,
  })),
);

const LoginPage = lazy(() => import('./pages/auth/LoginPage'));
const InvestorLoginPage = lazy(() => import('./pages/auth/InvestorLoginPage'));
const SolicitorLoginPage = lazy(() => import('./pages/auth/SolicitorLoginPage'));
const AdminLoginPage = lazy(() => import('./pages/auth/AdminLoginPage'));
const FundManagerLoginPage = lazy(() => import('./pages/auth/FundManagerLoginPage'));
const SuperAdminLoginPage = lazy(() => import('./pages/auth/SuperAdminLoginPage'));
const MarketingLoginPage = lazy(() => import('./pages/auth/MarketingLoginPage'));
const BrokerLoginPage = lazy(() => import('./pages/auth/BrokerLoginPage'));
const Verify2faPage = lazy(() => import('./pages/auth/Verify2faPage'));
const SetupPasswordPage = lazy(() => import('./pages/auth/SetupPasswordPage'));
const ForgotPasswordPage = lazy(() => import('./pages/auth/ForgotPasswordPage'));
const ResetPasswordPage = lazy(() => import('./pages/auth/ResetPasswordPage'));

const InvestorDashboard = lazy(() => import('./pages/investor/InvestorDashboard'));
const InvestorOnboardingPage = lazy(
  () => import('./pages/investor/InvestorOnboardingPage'),
);
const SolicitorFeePaymentReturnPage = lazy(
  () => import('./pages/investor/SolicitorFeePaymentReturnPage'),
);
const AdminDashboard = lazy(() => import('./pages/admin/AdminDashboard'));
const SolicitorDashboard = lazy(
  () => import('./pages/solicitor/SolicitorDashboard'),
);
const BrokerDashboard = lazy(() => import('./pages/broker/BrokerDashboard'));
const DocumentExplorer = lazy(() => import('./pages/shared/DocumentExplorer'));
const MessagingPage = lazy(() => import('./pages/shared/MessagingPage'));
const ReportsPage = lazy(() => import('./pages/shared/ReportsPage'));
const SettingsPage = lazy(() => import('./pages/shared/SettingsPage'));
const InvestorsList = lazy(() => import('./pages/staff/InvestorsList'));
const InvestorDetailPage = lazy(() => import('./pages/staff/InvestorDetailPage'));
const FundManagerDashboard = lazy(
  () => import('./pages/staff/FundManagerDashboard'),
);
const FundManagerInvestorsDirectory = lazy(
  () => import('./pages/staff/FundManagerInvestorsDirectory'),
);
const FundManagerInvestorReportsPage = lazy(
  () => import('./pages/staff/FundManagerInvestorReportsPage'),
);
const MarketingDashboard = lazy(
  () => import('./pages/staff/MarketingDashboard'),
);
const UserManagementPage = lazy(() => import('./pages/admin/UserManagementPage'));
const AuditLogsPage = lazy(() => import('./pages/admin/AuditLogsPage'));
const MailingStudioPage = lazy(() => import('./pages/admin/MailingStudioPage'));
const WelcomeKitManagement = lazy(
  () => import('./pages/admin/WelcomeKitManagement'),
);
const DocumentSupportPage = lazy(
  () => import('./pages/shared/DocumentSupportPage'),
);

function AuthRouteFallback() {
  return <RouteLoader fullScreen label="Loading workspace..." />;
}

function AppShellFallback() {
  return <RouteLoader fullScreen label="Loading workspace..." />;
}

function PageBoundary({
  children,
  fallback = null,
}: {
  children: React.ReactNode;
  label?: string;
  fallback?: React.ReactNode;
}) {
  return <Suspense fallback={fallback}>{children}</Suspense>;
}

function PublicPage({ component: Component }: { component: LazyPage }) {
  return (
    <Suspense fallback={<AuthRouteFallback />}>
      <Component />
    </Suspense>
  );
}

function ProtectedPage({
  component: Component,
  roles,
  fallback,
}: {
  component: LazyPage;
  roles?: string[];
  label?: string;
  fallback?: React.ReactNode;
}) {
  return (
    <ProtectedRoute roles={roles}>
      <PageBoundary fallback={fallback}>
        <Component />
      </PageBoundary>
    </ProtectedRoute>
  );
}

function ProtectedAppShell() {
  return (
    <ProtectedRoute>
      <Suspense fallback={<AppShellFallback />}>
        <MessagingProvider>
          <AppLayout>
            <PageBoundary>
              <Outlet />
            </PageBoundary>
          </AppLayout>
        </MessagingProvider>
      </Suspense>
    </ProtectedRoute>
  );
}

function RootRedirect() {
  const { user, isLoading } = useAuth();

  if (isLoading) {
    return <AuthRouteFallback />;
  }

  return <Navigate to={user ? '/app/dashboard' : '/login'} replace />;
}

const dashboardPages: Partial<Record<AppRole, LazyPage>> = {
  ADMIN: AdminDashboard,
  FUND_MANAGER: FundManagerDashboard,
  SOLICITOR: SolicitorDashboard,
  MARKETING: MarketingDashboard,
  BROKER: BrokerDashboard,
  INVESTOR: InvestorDashboard,
};

function DashboardSwitcher() {
  const { user } = useAuth();
  if (user?.role === 'SUPER_ADMIN') {
    return <Navigate to="/app/documents" replace />;
  }

  const DashboardPage = user?.role ? dashboardPages[user.role] : undefined;
  if (!DashboardPage) {
    return <div className="p-8 text-sm text-text-secondary">Role not recognized.</div>;
  }

  return (
    <PageBoundary fallback={<DashboardPageSkeleton />}>
      <DashboardPage />
    </PageBoundary>
  );
}

function InvestorsRoute() {
  const { user } = useAuth();
  const InvestorsPage =
    user?.role === 'FUND_MANAGER'
      ? FundManagerInvestorsDirectory
      : InvestorsList;

  return (
    <PageBoundary label="Loading investors...">
      <InvestorsPage />
    </PageBoundary>
  );
}

function InvestorProfileRoute() {
  const { user } = useAuth();
  const InvestorProfilePage =
    user?.role === 'FUND_MANAGER'
      ? FundManagerInvestorReportsPage
      : InvestorDetailPage;

  return (
    <PageBoundary label="Loading investor profile...">
      <InvestorProfilePage />
    </PageBoundary>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <Routes>
        <Route path="/login" element={<PublicPage component={LoginPage} />} />
        <Route
          path="/login/investor"
          element={<PublicPage component={InvestorLoginPage} />}
        />
        <Route
          path="/login/solicitor"
          element={<PublicPage component={SolicitorLoginPage} />}
        />
        <Route
          path="/login/admin"
          element={<PublicPage component={AdminLoginPage} />}
        />
        <Route
          path="/login/super-admin"
          element={<PublicPage component={SuperAdminLoginPage} />}
        />
        <Route
          path="/login/manager"
          element={<PublicPage component={FundManagerLoginPage} />}
        />
        <Route
          path="/login/marketing"
          element={<PublicPage component={MarketingLoginPage} />}
        />
        <Route
          path="/login/broker"
          element={<PublicPage component={BrokerLoginPage} />}
        />
        <Route
          path={MAILING_LOGIN_PATH}
          element={
            <Suspense fallback={<AuthRouteFallback />}>
              <SuperAdminLoginPage
                redirectPath={MAILING_APP_PATH}
                loginPath={MAILING_LOGIN_PATH}
              />
            </Suspense>
          }
        />
        <Route
          path="/auth/setup-password"
          element={<PublicPage component={SetupPasswordPage} />}
        />
        <Route
          path="/auth/2fa"
          element={<PublicPage component={Verify2faPage} />}
        />
        <Route
          path="/forgot-password"
          element={<PublicPage component={ForgotPasswordPage} />}
        />
        <Route
          path="/reset-password"
          element={<PublicPage component={ResetPasswordPage} />}
        />

        <Route path="/app" element={<ProtectedAppShell />}>
          <Route path="dashboard" element={<DashboardSwitcher />} />
          <Route
            path="onboarding"
            element={
              <ProtectedPage
                component={InvestorOnboardingPage}
                roles={['INVESTOR']}
                fallback={<OnboardingPageSkeleton />}
              />
            }
          />
          <Route
            path="payments/solicitor-fee/:result"
            element={
              <ProtectedPage
                component={SolicitorFeePaymentReturnPage}
                roles={['INVESTOR']}
                fallback={<RouteLoader label="Loading payment result..." />}
              />
            }
          />
          <Route
            path="documents"
            element={
              <ProtectedPage
                component={DocumentExplorer}
                roles={['INVESTOR', 'SOLICITOR', 'ADMIN', 'FUND_MANAGER', 'SUPER_ADMIN']}
                fallback={<DocumentExplorerSkeleton />}
              />
            }
          />
          <Route
            path="messages"
            element={
              <ProtectedPage
                component={MessagingPage}
                roles={['INVESTOR', 'SOLICITOR', 'ADMIN']}
                label="Loading messages..."
              />
            }
          />
          <Route
            path="investors"
            element={
              <ProtectedRoute roles={['ADMIN', 'SOLICITOR', 'MARKETING', 'FUND_MANAGER', 'BROKER']}>
                <InvestorsRoute />
              </ProtectedRoute>
            }
          />
          <Route
            path="investors/:id"
            element={
              <ProtectedRoute roles={['ADMIN', 'SOLICITOR', 'FUND_MANAGER', 'MARKETING', 'BROKER']}>
                <InvestorProfileRoute />
              </ProtectedRoute>
            }
          />
          <Route
            path="investors/:id/onboarding"
            element={
              <ProtectedPage
                component={InvestorDetailPage}
                roles={['ADMIN', 'SOLICITOR', 'MARKETING', 'BROKER']}
                label="Loading onboarding review..."
              />
            }
          />
          <Route
            path="investors/:id/documents"
            element={
              <ProtectedPage
                component={InvestorDetailPage}
                roles={['ADMIN', 'SOLICITOR', 'MARKETING', 'BROKER']}
                label="Loading investor documents..."
              />
            }
          />
          <Route
            path="investors/:id/messages"
            element={
              <ProtectedPage
                component={InvestorDetailPage}
                roles={['ADMIN', 'SOLICITOR', 'MARKETING', 'BROKER']}
                label="Loading investor messages..."
              />
            }
          />
          <Route
            path="reports"
            element={
              <ProtectedPage
                component={ReportsPage}
                roles={['INVESTOR', 'SOLICITOR', 'ADMIN', 'FUND_MANAGER']}
                label="Loading reports..."
              />
            }
          />
          <Route
            path="settings"
            element={
              <ProtectedPage
                component={SettingsPage}
                roles={['INVESTOR', 'SOLICITOR', 'ADMIN', 'SUPER_ADMIN', 'FUND_MANAGER', 'MARKETING', 'BROKER']}
                label="Loading settings..."
              />
            }
          />
          <Route
            path="document-support"
            element={
              <ProtectedPage
                component={DocumentSupportPage}
                label="Loading support resources..."
              />
            }
          />
          <Route
            path="users"
            element={
              <ProtectedPage
                component={UserManagementPage}
                roles={['SUPER_ADMIN', 'MARKETING']}
                label="Loading user management..."
              />
            }
          />
          <Route
            path="audit-logs"
            element={
              <ProtectedPage
                component={AuditLogsPage}
                roles={['SUPER_ADMIN']}
                label="Loading audit logs..."
              />
            }
          />
          <Route
            path="welcome-kit"
            element={
              <ProtectedPage
                component={WelcomeKitManagement}
                roles={['SUPER_ADMIN']}
                label="Loading welcome kit..."
              />
            }
          />
          <Route
            path="mailing"
            element={
              <ProtectedPage
                component={MailingStudioPage}
                roles={['SUPER_ADMIN']}
                label="Loading mailing studio..."
              />
            }
          />
          <Route path="*" element={<Navigate to="dashboard" replace />} />
        </Route>

        <Route path="/" element={<RootRedirect />} />
        <Route path="*" element={<RootRedirect />} />
      </Routes>
    </AuthProvider>
  );
}
