import type {
  BatterySnapshot,
  HostMetrics,
  HostResourceSnapshotV1,
} from "@/api/client.js";
import { formatCelsius, formatPercent } from "@/lib/host-metrics-format.js";
import {
  normalizeProgressPercent,
  normalizeProgressRatio,
  resolveHostResourceStorage,
} from "@/lib/host-resource-state.js";

export type QuickCheckTone = "normal" | "warning" | "danger";
export type QuickCheckMetricId =
  | "cpu"
  | "memory"
  | "temperature"
  | "storage"
  | "battery";

export interface QuickCheckMetric {
  id: QuickCheckMetricId;
  short: "C" | "M" | "T" | "D" | "B";
  label: string;
  text: string;
  percent?: number;
  tone: QuickCheckTone;
  detail?: string;
  stale?: boolean;
  charging?: boolean;
}

const STALE_ENTRY_MODES = new Set([
  "stale",
  "stale-refreshing",
  "refresh-error",
]);

export function isHostEntryStale(
  entry:
    | {
        connected?: boolean;
        isStale?: boolean;
        status?: { mode?: string | null } | null;
      }
    | null
    | undefined,
): boolean {
  if (!entry?.connected) return false;
  const mode = entry.status?.mode;
  return typeof mode === "string" && STALE_ENTRY_MODES.has(mode);
}

export function formatQuickCheckMetricLabel(
  metric: QuickCheckMetric,
  options?: { includeStale?: boolean },
): string {
  const includeStale = options?.includeStale ?? true;
  const detailSuffix = metric.detail ? ` (${metric.detail})` : "";
  const staleSuffix = includeStale && metric.stale ? " (Stale)" : "";
  return `${metric.label} ${metric.text}${detailSuffix}${staleSuffix}`;
}

export function resolveHostQuickCheckMetrics(input: {
  metrics?: HostMetrics | null;
  snapshot?: HostResourceSnapshotV1 | null;
  pinnedMount?: string | null;
  pinnedMountPending?: boolean;
  stale?: boolean;
}): QuickCheckMetric[] {
  const hostStale = Boolean(input.stale);
  const result: QuickCheckMetric[] = [
    resolveCpuMetric(input.metrics, hostStale),
    resolveMemoryMetric(input.snapshot, hostStale),
  ];
  const temperature = resolveTemperatureMetric(input.metrics, hostStale);
  if (temperature) result.push(temperature);
  result.push(
    resolveStorageMetric(
      input.metrics,
      input.pinnedMount,
      input.pinnedMountPending,
      hostStale,
    ),
  );
  const battery = resolveBatteryMetric(input.snapshot, hostStale);
  if (battery) result.push(battery);
  return result;
}

function unavailableMetric(
  id: QuickCheckMetricId,
  short: QuickCheckMetric["short"],
  label: string,
  detail?: string,
  stale?: boolean,
): QuickCheckMetric {
  return {
    id,
    short,
    label,
    text: "—",
    tone: "normal",
    ...(detail ? { detail } : {}),
    ...(stale ? { stale: true } : {}),
  };
}

function resolveCpuMetric(
  metrics?: HostMetrics | null,
  stale?: boolean,
): QuickCheckMetric {
  const raw = metrics?.cpu?.usagePercent;
  const normalized = normalizeProgressPercent(raw);
  if (!normalized)
    return unavailableMetric("cpu", "C", "CPU", undefined, stale);
  const rounded = Math.round(normalized.value);
  return {
    id: "cpu",
    short: "C",
    label: "CPU",
    text: formatPercent(rounded),
    percent: normalized.value,
    tone: rounded > 85 ? "danger" : "normal",
    ...(stale ? { stale: true } : {}),
  };
}

function resolveMemoryMetric(
  snapshot?: HostResourceSnapshotV1 | null,
  stale?: boolean,
): QuickCheckMetric {
  const memory = snapshot?.memory;
  if (
    !memory ||
    typeof memory.totalBytes !== "number" ||
    !Number.isFinite(memory.totalBytes) ||
    memory.totalBytes <= 0 ||
    typeof memory.availableBytes !== "number" ||
    !Number.isFinite(memory.availableBytes) ||
    memory.availableBytes < 0
  ) {
    return unavailableMetric("memory", "M", "MEM", undefined, stale);
  }
  const used = Math.max(0, memory.totalBytes - memory.availableBytes);
  const normalized = normalizeProgressRatio(used, memory.totalBytes);
  if (!normalized)
    return unavailableMetric("memory", "M", "MEM", undefined, stale);
  const rounded = Math.round(normalized.value);
  return {
    id: "memory",
    short: "M",
    label: "MEM",
    text: formatPercent(rounded),
    percent: normalized.value,
    tone: rounded > 85 ? "warning" : "normal",
    ...(stale ? { stale: true } : {}),
  };
}

function resolveTemperatureMetric(
  metrics?: HostMetrics | null,
  stale?: boolean,
): QuickCheckMetric | undefined {
  const temperatures = metrics?.temperatures;
  if (!Array.isArray(temperatures) || temperatures.length === 0)
    return undefined;

  let hottest: HostMetrics["temperatures"][number] | undefined;
  for (const reading of temperatures) {
    if (
      reading &&
      typeof reading.celsius === "number" &&
      Number.isFinite(reading.celsius) &&
      (!hottest || reading.celsius > hottest.celsius)
    ) {
      hottest = reading;
    }
  }
  if (!hottest) return undefined;

  const rounded = Math.round(hottest.celsius);
  // Warning uses raw > 60 for server alert parity; danger uses rounded >= 80 to match the displayed value.
  const tone: QuickCheckTone =
    rounded >= 80 ? "danger" : hottest.celsius > 60 ? "warning" : "normal";
  const detail = hottest.label || hottest.source || undefined;
  return {
    id: "temperature",
    short: "T",
    label: "TEMP",
    text: formatCelsius(hottest.celsius),
    percent: Math.max(0, Math.min(100, hottest.celsius)),
    tone,
    ...(detail ? { detail } : {}),
    ...(stale ? { stale: true } : {}),
  };
}

function resolveStorageMetric(
  metrics?: HostMetrics | null,
  pinnedMount?: string | null,
  pinnedMountPending?: boolean,
  stale?: boolean,
): QuickCheckMetric {
  if (pinnedMountPending) {
    return unavailableMetric("storage", "D", "DISK", undefined, stale);
  }
  const resolution = resolveHostResourceStorage(
    metrics ?? undefined,
    pinnedMount,
  );
  if (resolution.state === "missing") {
    return unavailableMetric(
      "storage",
      "D",
      "DISK",
      `${resolution.savedMount} missing`,
      stale,
    );
  }
  if (resolution.state === "unavailable") {
    return unavailableMetric("storage", "D", "DISK", undefined, stale);
  }
  const raw = resolution.selected.usagePercent;
  const normalized = normalizeProgressPercent(raw);
  const detail = resolution.selected.mountPoint || undefined;
  if (!normalized) {
    return unavailableMetric("storage", "D", "DISK", detail, stale);
  }
  const rounded = Math.round(normalized.value);
  return {
    id: "storage",
    short: "D",
    label: "DISK",
    text: formatPercent(rounded),
    percent: normalized.value,
    tone: rounded >= 95 ? "danger" : rounded > 85 ? "warning" : "normal",
    ...(detail ? { detail } : {}),
    ...(stale ? { stale: true } : {}),
  };
}

function hasValidBattery(
  battery: BatterySnapshot | null | undefined,
): battery is BatterySnapshot & { capacityPercent: number } {
  if (!battery) return false;
  if (
    typeof battery.count !== "number" ||
    !Number.isInteger(battery.count) ||
    battery.count <= 0
  ) {
    return false;
  }
  if (
    battery.availability?.state !== "available" &&
    battery.availability?.state !== "stale"
  ) {
    return false;
  }
  return (
    typeof battery.capacityPercent === "number" &&
    Number.isFinite(battery.capacityPercent) &&
    battery.capacityPercent >= 0 &&
    battery.capacityPercent <= 100
  );
}

function resolveBatteryMetric(
  snapshot?: HostResourceSnapshotV1 | null,
  hostStale?: boolean,
): QuickCheckMetric | undefined {
  const battery = snapshot?.battery;
  if (!hasValidBattery(battery)) return undefined;
  const raw = battery.capacityPercent;
  const rounded = Math.round(raw);
  const stale = Boolean(hostStale || battery.availability.state === "stale");
  const charging = battery.status === "charging";
  const detail = charging
    ? "Charging"
    : battery.status === "full"
      ? "Full"
      : undefined;
  return {
    id: "battery",
    short: "B",
    label: "BAT",
    text: formatPercent(rounded),
    percent: raw,
    tone: rounded < 20 ? "danger" : rounded < 30 ? "warning" : "normal",
    ...(detail ? { detail } : {}),
    ...(stale ? { stale: true } : {}),
    ...(charging ? { charging: true } : {}),
  };
}
