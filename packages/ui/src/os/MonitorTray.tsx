import { useCallback, useContext, useMemo } from "react";
import { QueryClientContext } from "@tanstack/react-query";
import { AlertTriangle, Moon, ShieldAlert } from "lucide-react";
import {
  useGlobalConfig,
  useHostMetrics,
  useIdleSuspendStatus,
} from "@/api/queries.js";
import { HostQuickCheckMeter } from "@/components/molecules/HostQuickCheckMeter.js";
import { useMultiHostResources } from "@/hooks/use-multi-host-resources.js";
import { useServerProfile } from "@/hooks/use-server-profile.js";
import { useHostResourceAlertPresentationStore } from "@/hooks/use-host-resource-alert-presentation.js";
import {
  formatQuickCheckMetricLabel,
  isHostEntryStale,
  resolveHostQuickCheckMetrics,
  type QuickCheckMetricId,
} from "@/lib/host-quick-check-metrics.js";
import { withUiConfigDefaults } from "@/lib/ui-config.js";
import { useCognitoModeStore } from "@/stores/cognito-mode.js";
import { dispatchIntent, createIntent } from "./intents.js";

const METRIC_TEST_IDS: Partial<Record<QuickCheckMetricId, string>> = {
  temperature: "os-monitor-tray-temperature",
  storage: "os-monitor-tray-storage",
  battery: "os-monitor-tray-battery",
};

export interface MonitorTrayProps {
  onOpenMonitor?: (profileId?: string, incidentId?: string) => void;
  className?: string;
}

export function MonitorTray(props: MonitorTrayProps) {
  const qc = useContext(QueryClientContext);
  if (!qc) {
    return null;
  }
  return <MonitorTrayInner {...props} />;
}

function MonitorTrayInner({ onOpenMonitor, className = "" }: MonitorTrayProps) {
  const multiResources = useMultiHostResources({ enabled: true });
  const activeProfile = useServerProfile();
  const cognitoActive = useCognitoModeStore((state) => state.active);
  const idleStatus = useIdleSuspendStatus(Boolean(activeProfile?.id), activeProfile ? { profileId: activeProfile.id } : undefined);
  const unreadIds = useHostResourceAlertPresentationStore((state) => state.unreadIds);
  const byProfile = useHostResourceAlertPresentationStore((state) => state.byProfile);

  // Active or first monitored host
  const activeEntry = useMemo(() => {
    if (activeProfile?.id) {
      const match = multiResources.entries.find((e) => e.profile.id === activeProfile.id);
      if (match) return match;
    }
    return multiResources.entries[0] ?? null;
  }, [activeProfile, multiResources.entries]);

  // First unread alert target if any
  let alertTarget: { profileId: string; incidentId: string } | null = null;
  if (unreadIds.length > 0) {
    for (const [profId, data] of Object.entries(byProfile)) {
      if (data.unreadIds.length > 0) {
        alertTarget = { profileId: profId, incidentId: data.unreadIds[0] };
        break;
      }
    }
    if (!alertTarget && activeEntry?.profile.id) {
      alertTarget = { profileId: activeEntry.profile.id, incidentId: unreadIds[0] };
    }
  }

  const handleOpen = useCallback(
    (profileId?: string, incidentId?: string) => {
      if (onOpenMonitor) {
        onOpenMonitor(profileId, incidentId);
        return;
      }
      if (profileId && incidentId) {
        void dispatchIntent(
          createIntent("monitor:alert", {
            profileId,
            incidentId,
          }),
        );
      } else {
        void dispatchIntent(
          createIntent("system:monitor", {
            profileId: profileId ?? activeEntry?.profile.id,
          }),
        );
      }
    },
    [onOpenMonitor, activeEntry?.profile.id],
  );

  const isConnected = activeEntry?.connected ?? false;
  const isStale = isHostEntryStale(activeEntry);
  const hostMetrics = useHostMetrics(Boolean(activeEntry && isConnected), activeEntry?.owner);
  const hasOwnedConnectedEntry = Boolean(activeEntry && isConnected && activeEntry.owner);
  const globalConfigQuery = useGlobalConfig(activeEntry?.owner, {
    enabled: hasOwnedConnectedEntry,
  });

  const isConfigLoading =
    hasOwnedConnectedEntry && Boolean(globalConfigQuery.isPending);

  const pinnedMount =
    hasOwnedConnectedEntry && !isConfigLoading && globalConfigQuery.data !== undefined
      ? withUiConfigDefaults(globalConfigQuery.data.ui).hostResourcePinnedMount
      : null;

  const metrics = useMemo(() => {
    if (cognitoActive || !isConnected) {
      return [];
    }
    return resolveHostQuickCheckMetrics({
      metrics: hostMetrics.data,
      snapshot: activeEntry?.snapshot,
      pinnedMount,
      pinnedMountPending: isConfigLoading,
      stale: isStale,
    });
  }, [
    cognitoActive,
    isConnected,
    hostMetrics.data,
    activeEntry?.snapshot,
    pinnedMount,
    isConfigLoading,
    isStale,
  ]);

  // Honest status text and color
  const statusDisplay = useMemo(() => {
    if (!activeEntry || !isConnected) {
      return { label: "Offline", dotColor: "bg-neutral-500", live: false };
    }
    const mode = activeEntry.status?.mode;
    if (mode === "terminal-unavailable" || mode === "unavailable") {
      return { label: "Offline", dotColor: "bg-neutral-500", live: false };
    }
    if (mode === "refresh-error") {
      return { label: "Error", dotColor: "bg-red-500", live: false };
    }
    if (isStale) {
      return { label: "Stale", dotColor: "bg-yellow-500", live: false };
    }
    if (mode === "sampling" || mode === "background-loading") {
      return { label: "Connecting", dotColor: "bg-blue-500", live: false };
    }
    return { label: "Live", dotColor: "bg-emerald-500", live: true };
  }, [activeEntry, isConnected, isStale]);

  const profileLabel = cognitoActive
    ? "Protected"
    : activeEntry?.profile.name ?? activeEntry?.profile.id ?? "Host";

  const metricLabels = metrics.map((metric) =>
    formatQuickCheckMetricLabel(metric, { includeStale: !isStale }),
  );
  const ariaLabel = cognitoActive
    ? "System Monitor Tray (Protected)"
    : !isConnected
      ? `System Monitor: ${profileLabel} (${statusDisplay.label})`
      : `System Monitor: ${profileLabel} (${statusDisplay.label}), ${metricLabels.join(", ")}`;

  const titleText = cognitoActive
    ? "System Monitor: Protected"
    : !isConnected
      ? `${profileLabel} [${statusDisplay.label}]`
      : `${profileLabel} [${statusDisplay.label}] · ${metricLabels.join(" · ")}`;

  return (
    <div
      data-testid="os-monitor-tray"
      className={`flex items-center gap-1 sm:gap-1.5 select-none max-w-full min-w-0 ${className}`}
    >
      {/* Alert Dot Button (Opens Monitor at exact incident) */}
      {alertTarget && (
        <button
          type="button"
          aria-label={
            cognitoActive
              ? "System Alert: active incident"
              : `System Alert: ${unreadIds.length} unread host incident(s)`
          }
          title={
            cognitoActive
              ? "System Alert: active incident"
              : `Alert on ${alertTarget.profileId}: click to inspect incident`
          }
          onClick={() => handleOpen(alertTarget.profileId, alertTarget.incidentId)}
          className="relative flex items-center justify-center p-0.5 sm:p-1 rounded hover:bg-[var(--color-surface-hover)] text-[var(--color-danger)] transition-colors animate-pulse shrink-0"
        >
          <AlertTriangle className="h-3.5 w-3.5" />
          <span className="absolute -top-0.5 -right-0.5 w-2 h-2 rounded-full bg-[var(--color-danger)]" />
        </button>
      )}

      {/* Main Mini Meters Pill */}
      <button
        type="button"
        aria-label={ariaLabel}
        title={titleText}
        onClick={() => handleOpen(activeEntry?.profile.id)}
        className="flex items-center gap-1 sm:gap-2 px-1.5 sm:px-2 py-0.5 rounded border border-[var(--color-border)] bg-[var(--color-surface-2)] hover:border-[var(--color-primary)] text-[9px] sm:text-[10px] font-mono text-[var(--color-text)] transition-colors max-w-full min-w-0"
      >
        <span
          className={`h-1.5 w-1.5 rounded-full shrink-0 ${statusDisplay.dotColor}`}
        />
        {idleStatus.data?.state === "armed" && (
          <span
            title="Host idle suspend armed"
            aria-label="Host idle suspend armed"
            className="flex items-center text-[var(--color-warning)] shrink-0"
          >
            <Moon className="h-2.5 w-2.5 sm:h-3 sm:w-3" />
          </span>
        )}

        {cognitoActive ? (
          <span className="flex items-center gap-1 text-[var(--color-text-muted)] text-[9px]">
            <ShieldAlert className="h-2.5 w-2.5" />
            <span>PROTECTED</span>
          </span>
        ) : !isConnected ? (
          <span className="text-[var(--color-text-muted)]">{statusDisplay.label}</span>
        ) : (
          <div className="flex items-center gap-1 sm:gap-2">
            {metrics.map((metric) => {
              const collapsible =
                (metric.id === "temperature" || metric.id === "storage") &&
                metric.tone === "normal";
              return (
                <HostQuickCheckMeter
                  key={metric.id}
                  metric={metric}
                  testId={METRIC_TEST_IDS[metric.id]}
                  collapsible={collapsible}
                  compact
                />
              );
            })}
          </div>
        )}
      </button>
    </div>
  );
}
