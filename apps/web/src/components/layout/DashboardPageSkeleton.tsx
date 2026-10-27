import { Card } from '../ui/Card';
import { Skeleton } from '../ui/LoadingSkeleton';

export function DashboardPageSkeleton() {
  return (
    <div className="w-full space-y-8 animate-in fade-in duration-300">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="space-y-3">
          <Skeleton className="h-10 w-64 max-w-[70vw] rounded-xl" />
          <Skeleton className="h-4 w-80 max-w-[85vw] rounded-full" />
        </div>
        <Skeleton className="h-10 w-44 rounded-full" />
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        {Array.from({ length: 3 }).map((_, index) => (
          <Card key={index} className="space-y-4 border-border bg-surface p-5">
            <Skeleton className="h-3 w-24 rounded-full" />
            <Skeleton className="h-8 w-36 rounded-lg" />
            <Skeleton className="h-2 w-full rounded-full" />
            <Skeleton className="h-3 w-40 rounded-full" />
          </Card>
        ))}
      </div>

      <Card className="space-y-6 border-border bg-surface p-6">
        <div className="flex items-center justify-between gap-4">
          <Skeleton className="h-6 w-48 rounded-lg" />
          <Skeleton className="h-6 w-28 rounded-full" />
        </div>
        <div className="space-y-4">
          <Skeleton className="h-3 w-full rounded-full" />
          <Skeleton className="h-3 w-[92%] rounded-full" />
          <Skeleton className="h-3 w-[78%] rounded-full" />
        </div>
        <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
          {Array.from({ length: 4 }).map((_, index) => (
            <div key={index} className="space-y-3 rounded-2xl border border-border/60 bg-surface-muted/25 p-4">
              <Skeleton className="h-4 w-20 rounded-full" />
              <Skeleton className="h-10 w-full rounded-xl" />
            </div>
          ))}
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-2">
        {Array.from({ length: 4 }).map((_, index) => (
          <Card key={index} className="space-y-5 border-border bg-surface p-6">
            <div className="flex items-center justify-between gap-4">
              <Skeleton className="h-6 w-40 rounded-lg" />
              <Skeleton className="h-8 w-24 rounded-lg" />
            </div>
            <div className="space-y-3">
              <Skeleton className="h-4 w-full rounded-full" />
              <Skeleton className="h-4 w-[88%] rounded-full" />
              <Skeleton className="h-4 w-[72%] rounded-full" />
            </div>
            <div className="space-y-3">
              {Array.from({ length: 3 }).map((__, rowIndex) => (
                <div key={rowIndex} className="flex items-center gap-3 rounded-xl border border-border/50 p-3">
                  <Skeleton className="h-10 w-10 rounded-xl" />
                  <div className="flex-1 space-y-2">
                    <Skeleton className="h-4 w-2/3 rounded-full" />
                    <Skeleton className="h-3 w-1/2 rounded-full" />
                  </div>
                </div>
              ))}
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
