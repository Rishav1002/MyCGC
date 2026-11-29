'use client';

interface DashboardSkeletonProps {
  label?: string;
  progress?: { done: number; total: number } | null;
}

/**
 * Spines layout-matched loading skeleton with optional live sync progress bar.
 */
export function DashboardSkeleton({
  label = 'Loading workspace…',
  progress = null,
}: DashboardSkeletonProps) {
  const pct =
    progress && progress.total > 0
      ? Math.max(4, Math.min(100, Math.round((progress.done / progress.total) * 100)))
      : null;

  return (
    <div className="space-y-5" aria-busy="true" aria-label={label}>
      {/* Live sync status banner */}
      <div className="spine-card p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="h-2.5 w-2.5 rounded-full bg-[var(--brand-spine)] animate-pulse shrink-0" />
          <span className="text-sm font-medium text-[var(--text-ink)]">{label}</span>
        </div>
        {pct !== null && progress && (
          <span className="tnum text-xs font-semibold text-[var(--text-mute)]">
            {progress.done}/{progress.total} days ({pct}%)
          </span>
        )}
      </div>

      {pct !== null && (
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-[var(--bg-inset)] border border-[var(--border-rule)]">
          <div
            className="bar-fill h-full bg-[var(--brand-spine)]"
            style={{ transform: `scaleX(${pct / 100})` }}
          />
        </div>
      )}

      {/* Compact Identity + Hero + Shelf Skeleton */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-8 space-y-4">
          <div className="spine-card p-6 space-y-4">
            <div className="skeleton-block h-4 w-28" />
            <div className="skeleton-block h-8 w-64" />
            <div className="skeleton-block h-4 w-44" />
          </div>
          <div className="spine-card p-4 space-y-2.5">
            <div className="skeleton-block h-12 w-full" />
            <div className="skeleton-block h-12 w-full" />
            <div className="skeleton-block h-12 w-full" />
          </div>
        </div>

        <div className="lg:col-span-4 space-y-4">
          <div className="spine-card p-5 space-y-4">
            <div className="skeleton-block h-4 w-32" />
            <div className="skeleton-block h-36 w-full" />
            <div className="skeleton-block h-4 w-48" />
          </div>
        </div>
      </div>
    </div>
  );
}
