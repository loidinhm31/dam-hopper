import type {
  QuickCheckMetric,
  QuickCheckTone,
} from "@/lib/host-quick-check-metrics.js";

const TONE_CLASSES: Record<QuickCheckTone, { value: string; fill: string }> = {
  normal: {
    value: "text-[var(--color-text)]",
    fill: "bg-[var(--color-primary)]",
  },
  warning: {
    value: "text-[var(--color-warning)] font-bold",
    fill: "bg-[var(--color-warning)]",
  },
  danger: {
    value: "text-[var(--color-danger)] font-bold",
    fill: "bg-[var(--color-danger)]",
  },
};

export function HostQuickCheckMeter({
  metric,
  testId,
  collapsible = false,
  dimStale = true,
  compact = false,
  className = "",
}: {
  metric: QuickCheckMetric;
  testId?: string;
  collapsible?: boolean;
  dimStale?: boolean;
  compact?: boolean;
  className?: string;
}) {
  const toneClasses = TONE_CLASSES[metric.tone];
  const barPercent =
    typeof metric.percent === "number" && Number.isFinite(metric.percent)
      ? Math.max(0, Math.min(100, metric.percent))
      : undefined;
  const displayClass = collapsible ? "hidden lg:inline-flex" : "inline-flex";
  const textSizeClass = compact ? "text-[9px] sm:text-[10px]" : "text-[10px]";
  const innerGapClass = compact ? "gap-px sm:gap-0.5" : "gap-0.5";

  return (
    <span
      data-testid={testId}
      data-metric={metric.id}
      data-tone={metric.tone}
      data-stale={metric.stale ? "true" : undefined}
      className={`${displayClass} flex-col justify-center gap-[2px] font-mono ${textSizeClass} leading-none ${
        dimStale && metric.stale ? "opacity-60" : ""
      } ${className}`.trim()}
    >
      <span
        className={`inline-flex items-baseline ${innerGapClass} whitespace-nowrap leading-none`}
      >
        <span className="text-[var(--color-text-muted)]">{metric.short}</span>
        {metric.charging && (
          <span
            data-charging="true"
            className="text-[var(--color-warning)] leading-none"
            aria-hidden="true"
          >
            ⚡
          </span>
        )}
        <span className={toneClasses.value}>{metric.text}</span>
      </span>
      <span
        aria-hidden="true"
        className="block w-full h-[2px] rounded-full overflow-hidden bg-[var(--color-border)]"
      >
        {barPercent !== undefined && (
          <span
            className={`block h-full rounded-full ${toneClasses.fill}`}
            style={{ width: `${barPercent}%` }}
          />
        )}
      </span>
    </span>
  );
}
