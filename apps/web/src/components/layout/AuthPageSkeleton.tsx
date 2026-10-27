import { Skeleton } from '../ui/LoadingSkeleton';

type UserRole = 'INVESTOR' | 'SOLICITOR' | 'ADMIN' | 'SUPER_ADMIN' | 'FUND_MANAGER' | 'MARKETING' | 'BROKER' | undefined;

function HeaderSkeleton({ actions = 2 }: { actions?: number }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
      <div className="space-y-2">
        <Skeleton className="h-8 w-64 max-w-full" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      <div className="flex items-center gap-3">
        {Array.from({ length: actions }).map((_, idx) => (
          <Skeleton key={idx} className="h-10 w-32" />
        ))}
      </div>
    </div>
  );
}

function KpiRowSkeleton({ count = 4 }: { count?: number }) {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
      {Array.from({ length: count }).map((_, idx) => (
        <div key={idx} className="card p-6 space-y-4">
          <div className="flex items-center justify-between">
            <Skeleton className="h-8 w-8 rounded-lg" />
            <Skeleton className="h-5 w-12 rounded-full" />
          </div>
          <Skeleton className="h-4 w-28" />
          <Skeleton className="h-8 w-24" />
        </div>
      ))}
    </div>
  );
}

function DataTableSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div className="card p-0 overflow-hidden">
      <div className="border-b border-border bg-surface-muted/50 px-6 py-4">
        <Skeleton className="h-4 w-64" />
      </div>
      <div className="p-4 space-y-3">
        {Array.from({ length: rows }).map((_, idx) => (
          <Skeleton key={idx} className="h-12 w-full" />
        ))}
      </div>
    </div>
  );
}

function DashboardSkeleton({ role }: { role?: UserRole }) {
  if (role === 'INVESTOR') {
    return (
      <div className="space-y-8">
        <div className="space-y-2">
          <Skeleton className="h-10 w-64" />
          <Skeleton className="h-4 w-80 max-w-full" />
        </div>
        <div className="card p-6 space-y-6">
          <div className="flex items-center justify-between">
            <Skeleton className="h-6 w-52" />
            <Skeleton className="h-6 w-36 rounded-full" />
          </div>
          <Skeleton className="h-12 w-full" />
        </div>
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-8">
          <div className="xl:col-span-2 space-y-8">
            <div className="card p-8 space-y-4">
              <Skeleton className="h-7 w-72 max-w-full" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-5/6" />
              <Skeleton className="h-10 w-44" />
            </div>
            <DataTableSkeleton rows={4} />
          </div>
          <aside className="space-y-6">
            <div className="card p-6 space-y-4">
              <Skeleton className="h-4 w-40" />
              <Skeleton className="h-8 w-24" />
            </div>
            <div className="card p-6 space-y-3">
              <Skeleton className="h-6 w-40" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-5/6" />
              <Skeleton className="h-10 w-full" />
            </div>
          </aside>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <HeaderSkeleton />
      <KpiRowSkeleton />
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-8 space-y-6">
          <div className="flex items-center justify-between">
            <Skeleton className="h-6 w-56" />
            <Skeleton className="h-6 w-24 rounded-full" />
          </div>
          <DataTableSkeleton rows={6} />
          <div className="card p-8 space-y-4">
            <Skeleton className="h-7 w-80 max-w-full" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-4/5" />
            <Skeleton className="h-10 w-40" />
          </div>
        </div>
        <aside className="lg:col-span-4 space-y-6">
          <div className="card p-6 space-y-4">
            <Skeleton className="h-6 w-40" />
            {Array.from({ length: 4 }).map((_, idx) => (
              <div key={idx} className="flex items-start gap-3">
                <Skeleton className="h-2.5 w-2.5 rounded-full mt-1.5" />
                <div className="space-y-2 flex-1">
                  <Skeleton className="h-3 w-3/4" />
                  <Skeleton className="h-3 w-full" />
                </div>
              </div>
            ))}
          </div>
          <div className="card p-6 space-y-3">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-2 w-full" />
          </div>
        </aside>
      </div>
    </div>
  );
}

function OnboardingSkeleton() {
  return (
    <div className="space-y-8">
      <HeaderSkeleton actions={0} />
      <div className="rounded-2xl border border-border bg-surface p-6 space-y-4">
        <Skeleton className="h-4 w-32" />
        <div className="flex flex-col lg:flex-row lg:items-center gap-6">
          <div className="space-y-2 flex-1">
            <Skeleton className="h-8 w-72 max-w-full" />
            <Skeleton className="h-4 w-56 max-w-full" />
          </div>
          <Skeleton className="h-12 w-full lg:w-96" />
        </div>
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        <div className="lg:col-span-4">
          <div className="card p-6 space-y-4">
            <Skeleton className="h-4 w-44" />
            {Array.from({ length: 7 }).map((_, idx) => (
              <div key={idx} className="flex items-center gap-4">
                <Skeleton className="h-9 w-9 rounded-lg" />
                <Skeleton className="h-4 flex-1" />
              </div>
            ))}
          </div>
        </div>
        <div className="lg:col-span-8 space-y-6">
          <div className="card p-8 space-y-6">
            <Skeleton className="h-6 w-72 max-w-full" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-5/6" />
            <Skeleton className="h-4 w-2/3" />
            <Skeleton className="h-11 w-full" />
          </div>
          <div className="card p-6 space-y-3">
            <Skeleton className="h-5 w-56 max-w-full" />
            <Skeleton className="h-4 w-full" />
          </div>
        </div>
      </div>
    </div>
  );
}

function DocumentsSkeleton() {
  return (
    <div className="space-y-6 h-[calc(100vh-theme(spacing.32))] min-h-0">
      <HeaderSkeleton actions={0} />
      <div className="card p-3">
        <Skeleton className="h-5 w-full" />
      </div>
      <div className="grid grid-cols-1 lg:grid-cols-[1fr_360px] gap-8 flex-1 min-h-0">
        <div className="space-y-6 flex flex-col min-h-0">
          <div className="flex items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <Skeleton className="h-10 w-28" />
              <Skeleton className="h-10 w-28" />
              <Skeleton className="h-10 w-28" />
            </div>
            <Skeleton className="h-9 w-64 max-w-[45%]" />
          </div>
          <div className="card p-0 flex-1 min-h-[420px] overflow-hidden">
            <div className="border-b border-border p-4">
              <Skeleton className="h-4 w-full" />
            </div>
            <div className="p-4 space-y-3">
              {Array.from({ length: 7 }).map((_, idx) => (
                <Skeleton key={idx} className="h-12 w-full" />
              ))}
            </div>
          </div>
        </div>
        <aside className="space-y-6">
          <div className="card p-6 space-y-4">
            <Skeleton className="h-6 w-40" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-36 w-full" />
          </div>
          <div className="card p-6 space-y-3">
            <Skeleton className="h-4 w-36" />
            <Skeleton className="h-8 w-full" />
          </div>
        </aside>
      </div>
    </div>
  );
}

function MessagingSkeleton() {
  return (
    <div className="space-y-6 h-[calc(100vh-theme(spacing.32))] min-h-0">
      <HeaderSkeleton actions={1} />
      <div className="card p-3">
        <Skeleton className="h-5 w-full" />
      </div>
      <div className="card p-0 flex-1 min-h-0 overflow-hidden grid grid-cols-[320px_1fr]">
        <aside className="border-r border-border p-4 space-y-3">
          <Skeleton className="h-9 w-full" />
          {Array.from({ length: 6 }).map((_, idx) => (
            <Skeleton key={idx} className="h-16 w-full" />
          ))}
        </aside>
        <div className="flex flex-col min-h-0">
          <div className="border-b border-border p-4">
            <Skeleton className="h-5 w-72" />
            <Skeleton className="h-3 w-40 mt-2" />
          </div>
          <div className="flex-1 p-6 space-y-4">
            <Skeleton className="h-16 w-2/3" />
            <Skeleton className="h-16 w-1/2 ml-auto" />
            <Skeleton className="h-16 w-3/4" />
          </div>
          <div className="border-t border-border p-4">
            <Skeleton className="h-12 w-full" />
          </div>
        </div>
      </div>
    </div>
  );
}

function InvestorsListSkeleton() {
  return (
    <div className="space-y-8">
      <HeaderSkeleton actions={1} />
      <div className="flex items-center justify-between gap-4">
        <Skeleton className="h-10 w-80 max-w-[55%]" />
        <div className="flex gap-3">
          <Skeleton className="h-9 w-28" />
          <Skeleton className="h-9 w-32" />
        </div>
      </div>
      <DataTableSkeleton rows={7} />
      <KpiRowSkeleton />
    </div>
  );
}

function InvestorDetailSkeleton() {
  return (
    <div className="space-y-8">
      <Skeleton className="h-4 w-40" />
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-6 border-b border-border">
        <div className="flex items-center gap-6">
          <Skeleton className="h-20 w-20 rounded-2xl" />
          <div className="space-y-3">
            <Skeleton className="h-8 w-72 max-w-full" />
            <Skeleton className="h-4 w-80 max-w-full" />
          </div>
        </div>
        <div className="flex items-center gap-3">
          <Skeleton className="h-10 w-36" />
          <Skeleton className="h-10 w-32" />
        </div>
      </div>
      <div className="space-y-8">
        <div className="flex gap-2">
          {Array.from({ length: 5 }).map((_, idx) => (
            <Skeleton key={idx} className="h-10 w-28" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10">
          <div className="lg:col-span-8">
            <div className="card p-10 min-h-[400px] space-y-5">
              <Skeleton className="h-6 w-64" />
              {Array.from({ length: 6 }).map((_, idx) => (
                <Skeleton key={idx} className="h-4 w-full" />
              ))}
            </div>
          </div>
          <aside className="lg:col-span-4 space-y-6">
            <div className="card p-6 space-y-4">
              <Skeleton className="h-5 w-40" />
              {Array.from({ length: 4 }).map((_, idx) => (
                <div key={idx} className="flex items-center gap-3">
                  <Skeleton className="h-8 w-8 rounded-lg" />
                  <Skeleton className="h-4 flex-1" />
                </div>
              ))}
            </div>
            <Skeleton className="h-14 w-full rounded-xl" />
          </aside>
        </div>
      </div>
    </div>
  );
}

function ReportsSkeleton() {
  return (
    <div className="space-y-10">
      <HeaderSkeleton actions={1} />
      <KpiRowSkeleton />
      <div className="flex items-center justify-between">
        <div className="flex gap-2">
          <Skeleton className="h-9 w-28" />
          <Skeleton className="h-9 w-28" />
        </div>
        <Skeleton className="h-9 w-32" />
      </div>
      <DataTableSkeleton rows={6} />
    </div>
  );
}

function SettingsSkeleton() {
  return (
    <div className="space-y-8">
      <HeaderSkeleton actions={1} />
      <div className="card p-6 space-y-4">
        <Skeleton className="h-5 w-40" />
        <Skeleton className="h-4 w-64" />
      </div>
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <div className="xl:col-span-2 space-y-6">
          {Array.from({ length: 3 }).map((_, idx) => (
            <div key={idx} className="card p-6 space-y-4">
              <Skeleton className="h-6 w-56" />
              {Array.from({ length: 6 }).map((__, rowIdx) => (
                <Skeleton key={rowIdx} className="h-10 w-full" />
              ))}
            </div>
          ))}
        </div>
        <div className="space-y-6">
          <div className="card p-6 space-y-4">
            <Skeleton className="h-6 w-40" />
            {Array.from({ length: 4 }).map((_, idx) => (
              <Skeleton key={idx} className="h-12 w-full" />
            ))}
          </div>
          <div className="card p-6 space-y-3">
            <Skeleton className="h-6 w-36" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-5/6" />
          </div>
        </div>
      </div>
    </div>
  );
}

function PrivacySkeleton() {
  return (
    <div className="space-y-12">
      <HeaderSkeleton actions={0} />
      <section className="space-y-6">
        <Skeleton className="h-7 w-72 max-w-full" />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {Array.from({ length: 3 }).map((_, idx) => (
            <div key={idx} className="card p-6 space-y-4">
              <Skeleton className="h-10 w-10 rounded-xl" />
              <Skeleton className="h-5 w-40" />
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-9 w-full" />
            </div>
          ))}
        </div>
      </section>
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-12">
        <div className="lg:col-span-2 space-y-8">
          <div className="card p-8 space-y-3">
            <Skeleton className="h-6 w-56" />
            {Array.from({ length: 4 }).map((_, idx) => (
              <Skeleton key={idx} className="h-12 w-full" />
            ))}
          </div>
          <div className="card p-8 space-y-3">
            <Skeleton className="h-6 w-48" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-5/6" />
          </div>
        </div>
        <aside>
          <div className="card p-6 space-y-4">
            <Skeleton className="h-6 w-40" />
            {Array.from({ length: 5 }).map((_, idx) => (
              <Skeleton key={idx} className="h-10 w-full" />
            ))}
          </div>
        </aside>
      </div>
    </div>
  );
}

function UsersSkeleton() {
  return (
    <div className="space-y-8">
      <HeaderSkeleton actions={1} />
      <Skeleton className="h-10 w-96 max-w-full" />
      <DataTableSkeleton rows={8} />
    </div>
  );
}

function AuditLogsSkeleton() {
  return (
    <div className="space-y-10">
      <HeaderSkeleton actions={1} />
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-8">
        <div className="lg:col-span-3 space-y-6">
          <div className="card p-4 flex items-center gap-3">
            <Skeleton className="h-10 flex-1" />
            <Skeleton className="h-10 w-10" />
            <Skeleton className="h-10 w-20" />
          </div>
          <div className="card p-10 space-y-3">
            {Array.from({ length: 7 }).map((_, idx) => (
              <Skeleton key={idx} className="h-12 w-full" />
            ))}
          </div>
        </div>
        <aside className="space-y-6">
          <div className="card p-6 space-y-3">
            <Skeleton className="h-5 w-36" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
          <div className="card p-6 space-y-3">
            <Skeleton className="h-5 w-28" />
            {Array.from({ length: 3 }).map((_, idx) => (
              <Skeleton key={idx} className="h-8 w-full" />
            ))}
          </div>
        </aside>
      </div>
    </div>
  );
}

function matchInvestorDetail(pathname: string) {
  return /^\/app\/investors\/[^/]+(?:\/.*)?$/.test(pathname);
}

export function AuthPageSkeleton({
  pathname,
  role,
}: {
  pathname: string;
  role?: UserRole;
}) {
  if (matchInvestorDetail(pathname)) return <InvestorDetailSkeleton />;
  if (pathname.startsWith('/app/onboarding')) return <OnboardingSkeleton />;
  if (pathname.startsWith('/app/documents')) return <DocumentsSkeleton />;
  if (pathname.startsWith('/app/messages')) return <MessagingSkeleton />;
  if (pathname.startsWith('/app/reports')) return <ReportsSkeleton />;
  if (pathname.startsWith('/app/settings')) return <SettingsSkeleton />;
  if (pathname.startsWith('/app/privacy')) return <PrivacySkeleton />;
  if (pathname.startsWith('/app/investors')) return <InvestorsListSkeleton />;
  if (pathname.startsWith('/app/users')) return <UsersSkeleton />;
  if (pathname.startsWith('/app/audit-logs')) return <AuditLogsSkeleton />;
  if (pathname.startsWith('/app/dashboard')) return <DashboardSkeleton role={role} />;

  return <DashboardSkeleton role={role} />;
}
