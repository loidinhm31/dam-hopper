import { ShieldAlert } from "lucide-react";
import type { HostMetrics, HostResourceSnapshotV1 } from "@/api/client.js";
import { HostQuickCheckMeter } from "@/components/molecules/HostQuickCheckMeter.js";
import {
  formatQuickCheckMetricLabel,
  resolveHostQuickCheckMetrics,
  type QuickCheckMetric,
} from "@/lib/host-quick-check-metrics.js";

export interface HostQuickCheckStripProps {
  metrics?: HostMetrics | null;
  snapshot?: HostResourceSnapshotV1 | null;
  pinnedMount?: string | null;
  pinnedMountPending?: boolean;
  stale?: boolean;
  protected?: boolean;
  className?: string;
}

function formatDetailText(metric: QuickCheckMetric): string {
  return metric.detail ? `${metric.label} · ${metric.detail}` : metric.label;
}

export function HostQuickCheckStrip({
  metrics,
  snapshot,
  pinnedMount = null,
  pinnedMountPending = false,
  stale = false,
  protected: isProtected = false,
  className = "",
}: HostQuickCheckStripProps) {
  const resolvedMetrics = isProtected
    ? []
    : resolveHostQuickCheckMetrics({
        metrics,
        snapshot,
        pinnedMount,
        pinnedMountPending,
        stale,
      });

  return (
    <section
      aria-label="Host quick check"
      data-testid="host-quick-check-strip"
      data-stale={stale ? "true" : undefined}
      className={`rounded border border-[var(--color-border)] bg-[var(--color-surface)] p-2.5 space-y-2 min-w-0 ${className}`.trim()}
    >
      {stale && (
        <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-[var(--color-warning)]">
          <span className="font-bold uppercase tracking-wider">Stale</span>
        </div>
      )}

      {isProtected ? (
        <div
          data-testid="host-quick-check-protected"
          className="flex items-center gap-1.5 text-[11px] font-mono text-[var(--color-text-muted)]"
        >
          <ShieldAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Protected</span>
        </div>
      ) : (
        <div className="flex flex-wrap items-stretch gap-2 min-w-0">
          {resolvedMetrics.map((metric) => {
            const detailText = formatDetailText(metric);
            return (
              <div
                key={metric.id}
                role="group"
                data-testid={`host-quick-check-tile-${metric.id}`}
                data-stale={metric.stale ? "true" : undefined}
                aria-label={formatQuickCheckMetricLabel(metric)}
                className={`flex-1 min-w-[min(96px,100%)] max-w-full rounded border border-[var(--color-border)] bg-[var(--color-surface-2)] px-2 py-1.5 overflow-hidden ${
                  metric.stale ? "opacity-60" : ""
                }`.trim()}
              >
                <div aria-hidden="true" className="flex flex-col gap-1 min-w-0">
                  <HostQuickCheckMeter
                    metric={metric}
                    dimStale={false}
                    className="w-full"
                  />
                  <span
                    title={detailText}
                    className="block truncate text-[10px] font-mono text-[var(--color-text-muted)] leading-tight"
                  >
                    {detailText}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
