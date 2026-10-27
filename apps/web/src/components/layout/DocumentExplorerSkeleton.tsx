import { Card } from '../ui/Card';
import { Skeleton } from '../ui/LoadingSkeleton';

export function DocumentExplorerSkeleton() {
  return (
    <div className="w-full space-y-8 animate-in fade-in duration-300">
      <div className="space-y-3">
        <Skeleton className="h-9 w-64 rounded-xl" />
        <Skeleton className="h-4 w-40 rounded-full" />
      </div>

      <div className="grid grid-cols-1 items-start gap-8 xl:grid-cols-12">
        <div className="space-y-6 xl:col-span-8">
          <Card className="space-y-5 border-border/40 bg-surface/50 p-4 shadow-sm">
            <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
              <Skeleton className="h-10 w-full max-w-md rounded-xl" />
              <Skeleton className="h-10 w-full max-w-[220px] rounded-xl" />
            </div>

            <div className="flex flex-wrap gap-2">
              {Array.from({ length: 5 }).map((_, index) => (
                <Skeleton key={index} className="h-10 w-32 rounded-xl" />
              ))}
            </div>

            <div className="flex items-center justify-between gap-4">
              <Skeleton className="h-4 w-40 rounded-full" />
              <Skeleton className="h-4 w-28 rounded-full" />
            </div>
          </Card>

          <Card className="overflow-hidden border-border/40 bg-surface shadow-sm">
            <div className="border-b border-border bg-surface-muted/20 px-4 py-3">
              <div className="grid grid-cols-[minmax(0,2fr)_120px_120px_140px] gap-4">
                {Array.from({ length: 4 }).map((_, index) => (
                  <Skeleton key={index} className="h-4 w-full rounded-full" />
                ))}
              </div>
            </div>

            <div className="divide-y divide-border">
              {Array.from({ length: 6 }).map((_, index) => (
                <div key={index} className="grid grid-cols-[minmax(0,2fr)_120px_120px_140px] items-center gap-4 px-4 py-4">
                  <div className="flex items-center gap-3">
                    <Skeleton className="h-10 w-10 rounded-xl" />
                    <div className="min-w-0 flex-1 space-y-2">
                      <Skeleton className="h-4 w-2/3 rounded-full" />
                      <Skeleton className="h-3 w-1/3 rounded-full" />
                    </div>
                  </div>
                  <Skeleton className="h-4 w-20 rounded-full" />
                  <Skeleton className="h-4 w-16 rounded-full" />
                  <Skeleton className="h-9 w-28 rounded-lg" />
                </div>
              ))}
            </div>
          </Card>
        </div>

        <div className="space-y-6 xl:col-span-4">
          <Card className="space-y-5 border-border/40 bg-surface/30 p-6 shadow-sm">
            <Skeleton className="h-6 w-44 rounded-lg" />
            <div className="space-y-3">
              <Skeleton className="h-12 w-full rounded-2xl" />
              <Skeleton className="h-12 w-full rounded-2xl" />
              <Skeleton className="h-12 w-full rounded-2xl" />
            </div>
            <div className="space-y-3">
              <Skeleton className="h-4 w-full rounded-full" />
              <Skeleton className="h-4 w-[86%] rounded-full" />
              <Skeleton className="h-4 w-[68%] rounded-full" />
            </div>
          </Card>

          <Card className="space-y-4 border-primary/20 bg-surface-muted/40 p-6 shadow-sm">
            <Skeleton className="h-5 w-40 rounded-lg" />
            <Skeleton className="h-4 w-full rounded-full" />
            <Skeleton className="h-4 w-[82%] rounded-full" />
            <Skeleton className="h-12 w-full rounded-2xl" />
          </Card>
        </div>
      </div>
    </div>
  );
}
