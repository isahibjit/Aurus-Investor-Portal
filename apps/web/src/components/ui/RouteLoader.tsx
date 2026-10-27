type RouteLoaderProps = {
  label?: string;
  fullScreen?: boolean;
};

export function RouteLoader({
  label = 'Loading...',
  fullScreen = false,
}: RouteLoaderProps) {
  return (
    <div
      className={[
        'flex w-full items-center justify-center px-4 py-6',
        fullScreen ? 'min-h-screen bg-background' : 'min-h-[40vh]',
      ].join(' ')}
      role="status"
      aria-live="polite"
      aria-label={label}
    >
      <div className="flex w-full flex-col items-center justify-center gap-4">
        <div className="relative flex h-20 w-20 items-center justify-center">
          <div className="absolute inset-0 rounded-full border-4 border-border/35" />
          <div className="absolute inset-0 animate-spin rounded-full border-4 border-transparent border-t-primary border-r-primary/35" />
          <div className="absolute inset-[10px] rounded-full border-4 border-surface-muted/70 dark:border-surface-muted/90" />
          <div className="absolute inset-[10px] animate-spin rounded-full border-4 border-transparent border-t-text-secondary/70 [animation-direction:reverse] [animation-duration:1.2s]" />
          <div className="h-2.5 w-2.5 animate-pulse rounded-full bg-primary shadow-[0_0_20px_rgba(0,0,0,0.08)] dark:shadow-[0_0_20px_rgba(233,178,53,0.18)]" />
        </div>
        <p className="text-center text-[11px] font-semibold uppercase tracking-[0.18em] text-text-secondary/80">
          {label}
        </p>
        <span className="sr-only">{label}</span>
      </div>
    </div>
  );
}
