import { Card } from '../ui/Card';
import { Skeleton } from '../ui/LoadingSkeleton';

export function OnboardingPageSkeleton() {
  return (
    <div className="w-full space-y-6 animate-in fade-in duration-300">
      <div className="space-y-3">
        <Skeleton className="h-9 w-72 rounded-xl" />
        <Skeleton className="h-4 w-28 rounded-full" />
      </div>

      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12">
        <div className="space-y-5 xl:col-span-8">
          {Array.from({ length: 3 }).map((_, index) => (
            <Card key={index} className="space-y-5 border-border bg-surface p-5">
              <div className="flex items-center justify-between gap-4">
                <div className="space-y-2">
                  <Skeleton className="h-6 w-48 rounded-lg" />
                  <Skeleton className="h-4 w-32 rounded-full" />
                </div>
                <Skeleton className="h-8 w-20 rounded-full" />
              </div>

              <div className="space-y-3">
                {Array.from({ length: index === 0 ? 1 : 4 }).map((__, rowIndex) => (
                  <div
                    key={rowIndex}
                    className="flex items-start gap-4 rounded-2xl border border-border/60 bg-surface-muted/15 p-4"
                  >
                    <Skeleton className="mt-1 h-10 w-10 rounded-full" />
                    <div className="flex-1 space-y-2">
                      <Skeleton className="h-4 w-48 rounded-full" />
                      <Skeleton className="h-3 w-full rounded-full" />
                      <Skeleton className="h-3 w-2/3 rounded-full" />
                    </div>
                    <Skeleton className="h-8 w-8 rounded-lg" />
                  </div>
                ))}
              </div>
            </Card>
          ))}
        </div>

        <div className="xl:col-span-4">
          <Card className="space-y-5 border-border bg-surface p-5 xl:sticky xl:top-24">
            <div className="space-y-2">
              <Skeleton className="h-6 w-44 rounded-lg" />
              <Skeleton className="h-4 w-24 rounded-full" />
            </div>

            <div className="space-y-4">
              <Skeleton className="h-3 w-full rounded-full" />
              <Skeleton className="h-3 w-[92%] rounded-full" />
              <Skeleton className="h-3 w-[78%] rounded-full" />
            </div>

            <div className="grid grid-cols-3 gap-3">
              {Array.from({ length: 3 }).map((_, index) => (
                <div key={index} className="space-y-2 rounded-xl border border-border/60 p-3">
                  <Skeleton className="h-4 w-full rounded-full" />
                  <Skeleton className="h-6 w-2/3 rounded-lg" />
                </div>
              ))}
            </div>

            <div className="space-y-3">
              {Array.from({ length: 4 }).map((_, index) => (
                <div key={index} className="space-y-2 rounded-xl bg-surface-muted/20 p-3">
                  <Skeleton className="h-3 w-24 rounded-full" />
                  <Skeleton className="h-3 w-full rounded-full" />
                </div>
              ))}
            </div>
          </Card>
        </div>
      </div>
    </div>
  );
}
