import { describe, expect, it } from "vitest";
import type {
  BatterySnapshot,
  HostMetrics,
  HostResourceSnapshotV1,
} from "@/api/client.js";
import {
  formatQuickCheckMetricLabel,
  isHostEntryStale,
  resolveHostQuickCheckMetrics,
} from "./host-quick-check-metrics.js";

function makeMetrics(overrides: Partial<HostMetrics> = {}): HostMetrics {
  return {
    sampledAt: 1,
    uptimeSeconds: 100,
    cpu: { usagePercent: 24.4, logicalCoreCount: 8 },
    memory: {
      totalBytes: 16_000,
      usedBytes: 8_000,
      availableBytes: 8_000,
      usagePercent: 50,
    },
    disk: {
      name: "nvme0n1p1",
      mountPoint: "/",
      totalBytes: 1_000,
      availableBytes: 290,
      usedBytes: 710,
      usagePercent: 71,
    },
    disks: [
      {
        name: "nvme0n1p1",
        mountPoint: "/",
        totalBytes: 1_000,
        availableBytes: 290,
        usedBytes: 710,
        usagePercent: 71,
      },
      {
        name: "nvme1n1p1",
        mountPoint: "/data",
        totalBytes: 2_000,
        availableBytes: 1_200,
        usedBytes: 800,
        usagePercent: 40,
      },
    ],
    temperatures: [
      { label: "Package id 0", celsius: 55.2, source: "coretemp" },
    ],
    ...overrides,
  };
}

function makeSnapshot(
  overrides: Partial<HostResourceSnapshotV1> = {},
): HostResourceSnapshotV1 {
  return {
    schemaVersion: 1,
    sampleId: "s1",
    sampledAt: 1,
    host: { hostname: "hopper" },
    capabilities: { linuxDeepMetrics: { state: "available", sampledAt: 1 } },
    memory: {
      totalBytes: 1_000,
      availableBytes: 520,
      availability: { state: "available", sampledAt: 1 },
    },
    battery: {
      count: 1,
      capacityPercent: 90,
      status: "discharging",
      availability: { state: "available", sampledAt: 1 },
    },
    pressure: {
      memory: { availability: { state: "available", sampledAt: 1 } },
    },
    cgroups: [],
    processes: {
      processes: [],
      availability: { state: "available", sampledAt: 1 },
    },
    ...overrides,
  };
}

describe("resolveHostQuickCheckMetrics", () => {
  it("resolves all 5 metrics in C, M, T, D, B order for full data", () => {
    const result = resolveHostQuickCheckMetrics({
      metrics: makeMetrics(),
      snapshot: makeSnapshot(),
    });

    expect(result.map((m) => m.id)).toEqual([
      "cpu",
      "memory",
      "temperature",
      "storage",
      "battery",
    ]);
    expect(result).toEqual([
      {
        id: "cpu",
        short: "C",
        label: "CPU",
        text: "24%",
        percent: 24.4,
        tone: "normal",
      },
      {
        id: "memory",
        short: "M",
        label: "MEM",
        text: "48%",
        percent: 48,
        tone: "normal",
      },
      {
        id: "temperature",
        short: "T",
        label: "TEMP",
        text: "55°C",
        percent: 55.2,
        tone: "normal",
        detail: "Package id 0",
      },
      {
        id: "storage",
        short: "D",
        label: "DISK",
        text: "71%",
        percent: 71,
        tone: "normal",
        detail: "/",
      },
      {
        id: "battery",
        short: "B",
        label: "BAT",
        text: "90%",
        percent: 90,
        tone: "normal",
      },
    ]);
  });

  it("returns placeholder dashes for empty input", () => {
    expect(resolveHostQuickCheckMetrics({})).toEqual([
      { id: "cpu", short: "C", label: "CPU", text: "—", tone: "normal" },
      { id: "memory", short: "M", label: "MEM", text: "—", tone: "normal" },
      { id: "storage", short: "D", label: "DISK", text: "—", tone: "normal" },
    ]);

    expect(
      resolveHostQuickCheckMetrics({
        metrics: null,
        snapshot: null,
        pinnedMount: null,
      }),
    ).toEqual([
      { id: "cpu", short: "C", label: "CPU", text: "—", tone: "normal" },
      { id: "memory", short: "M", label: "MEM", text: "—", tone: "normal" },
      { id: "storage", short: "D", label: "DISK", text: "—", tone: "normal" },
    ]);
  });

  it("decides CPU and memory tones from the same rounded number that is displayed", () => {
    const atBoundary = resolveHostQuickCheckMetrics({
      metrics: makeMetrics({
        cpu: { usagePercent: 85.4, logicalCoreCount: 4 },
      }),
      snapshot: makeSnapshot({
        memory: {
          totalBytes: 1_000,
          availableBytes: 146, // used = 85.4% -> rounds to 85%
          availability: { state: "available", sampledAt: 1 },
        },
      }),
    });
    expect(atBoundary.find((m) => m.id === "cpu")).toMatchObject({
      text: "85%",
      percent: 85.4,
      tone: "normal",
    });
    expect(atBoundary.find((m) => m.id === "memory")).toMatchObject({
      text: "85%",
      tone: "normal",
    });

    const overBoundary = resolveHostQuickCheckMetrics({
      metrics: makeMetrics({
        cpu: { usagePercent: 85.5, logicalCoreCount: 4 },
      }),
      snapshot: makeSnapshot({
        memory: {
          totalBytes: 1_000,
          availableBytes: 145, // used = 85.5% -> rounds to 86%
          availability: { state: "available", sampledAt: 1 },
        },
      }),
    });
    expect(overBoundary.find((m) => m.id === "cpu")).toMatchObject({
      text: "86%",
      percent: 85.5,
      tone: "danger",
    });
    expect(overBoundary.find((m) => m.id === "memory")).toMatchObject({
      text: "86%",
      percent: 85.5,
      tone: "warning",
    });
  });

  it("handles temperature thresholds, hottest sensor selection, non-finite readings, and omission", () => {
    const noSensors = resolveHostQuickCheckMetrics({
      metrics: makeMetrics({ temperatures: [] }),
    });
    expect(noSensors.find((m) => m.id === "temperature")).toBeUndefined();

    const allNonFinite = resolveHostQuickCheckMetrics({
      metrics: makeMetrics({
        temperatures: [
          { label: "a", celsius: Number.NaN, source: "s1" },
          { label: "b", celsius: Number.POSITIVE_INFINITY, source: "s2" },
        ],
      }),
    });
    expect(allNonFinite.find((m) => m.id === "temperature")).toBeUndefined();

    const multi = resolveHostQuickCheckMetrics({
      metrics: makeMetrics({
        temperatures: [
          { label: "cold", celsius: 35, source: "s1" },
          { label: "bad", celsius: Number.NaN, source: "s2" },
          { label: "", celsius: 59.9, source: "acpitz" },
        ],
      }),
    });
    expect(multi.find((m) => m.id === "temperature")).toEqual({
      id: "temperature",
      short: "T",
      label: "TEMP",
      text: "60°C",
      percent: 59.9,
      tone: "normal",
      detail: "acpitz",
    });

    const atSixty = resolveHostQuickCheckMetrics({
      metrics: makeMetrics({
        temperatures: [{ label: "core", celsius: 60, source: "coretemp" }],
      }),
    });
    expect(atSixty.find((m) => m.id === "temperature")).toMatchObject({
      text: "60°C",
      tone: "normal",
    });

    const warn = resolveHostQuickCheckMetrics({
      metrics: makeMetrics({
        temperatures: [{ label: "core", celsius: 60.1, source: "coretemp" }],
      }),
    });
    expect(warn.find((m) => m.id === "temperature")).toMatchObject({
      text: "60°C",
      tone: "warning",
    });

    const warnHigh = resolveHostQuickCheckMetrics({
      metrics: makeMetrics({
        temperatures: [{ label: "core", celsius: 79.4, source: "coretemp" }],
      }),
    });
    expect(warnHigh.find((m) => m.id === "temperature")).toMatchObject({
      text: "79°C",
      tone: "warning",
    });

    const dangerRounded = resolveHostQuickCheckMetrics({
      metrics: makeMetrics({
        temperatures: [{ label: "core", celsius: 79.5, source: "coretemp" }],
      }),
    });
    expect(dangerRounded.find((m) => m.id === "temperature")).toMatchObject({
      text: "80°C",
      tone: "danger",
    });

    const danger = resolveHostQuickCheckMetrics({
      metrics: makeMetrics({
        temperatures: [{ label: "core", celsius: 80, source: "coretemp" }],
      }),
    });
    expect(danger.find((m) => m.id === "temperature")?.tone).toBe("danger");

    const clamped = resolveHostQuickCheckMetrics({
      metrics: makeMetrics({
        temperatures: [{ label: "hot", celsius: 112, source: "coretemp" }],
      }),
    });
    expect(clamped.find((m) => m.id === "temperature")?.percent).toBe(100);

    const subZero = resolveHostQuickCheckMetrics({
      metrics: makeMetrics({
        temperatures: [{ label: "ambient", celsius: -5, source: "sensor" }],
      }),
    });
    expect(subZero.find((m) => m.id === "temperature")).toMatchObject({
      text: "-5°C",
      percent: 0,
      tone: "normal",
    });
  });

  it("handles storage pin states, missing pin, no pin, no disk, and thresholds", () => {
    const pinned = resolveHostQuickCheckMetrics({
      metrics: makeMetrics(),
      pinnedMount: "/data",
    });
    expect(pinned.find((m) => m.id === "storage")).toEqual({
      id: "storage",
      short: "D",
      label: "DISK",
      text: "40%",
      percent: 40,
      tone: "normal",
      detail: "/data",
    });

    const missingPin = resolveHostQuickCheckMetrics({
      metrics: makeMetrics(),
      pinnedMount: "/mnt/usb",
    });
    expect(missingPin.find((m) => m.id === "storage")).toEqual({
      id: "storage",
      short: "D",
      label: "DISK",
      text: "—",
      tone: "normal",
      detail: "/mnt/usb missing",
    });

    const noPin = resolveHostQuickCheckMetrics({ metrics: makeMetrics() });
    expect(noPin.find((m) => m.id === "storage")).toMatchObject({
      text: "71%",
      detail: "/",
    });

    const noDisk = resolveHostQuickCheckMetrics({
      metrics: makeMetrics({
        disk: undefined as unknown as HostMetrics["disk"],
        disks: [],
      }),
      pinnedMount: "/data",
    });
    expect(noDisk.find((m) => m.id === "storage")).toEqual({
      id: "storage",
      short: "D",
      label: "DISK",
      text: "—",
      tone: "normal",
    });

    const storageCases: Array<
      [number, "normal" | "warning" | "danger", string]
    > = [
      [85.4, "normal", "85%"],
      [85.5, "warning", "86%"],
      [94.4, "warning", "94%"],
      [94.5, "danger", "95%"],
      [95, "danger", "95%"],
    ];
    for (const [usagePercent, tone, text] of storageCases) {
      const res = resolveHostQuickCheckMetrics({
        metrics: makeMetrics({
          disk: {
            name: "root",
            mountPoint: "/",
            totalBytes: 100,
            availableBytes: 100 - usagePercent,
            usedBytes: usagePercent,
            usagePercent,
          },
          disks: undefined,
        }),
      });
      expect(res.find((m) => m.id === "storage")).toMatchObject({ tone, text });
    }
  });

  it("returns placeholder dash with no percent or detail when pinnedMountPending is true", () => {
    const pendingWithData = resolveHostQuickCheckMetrics({
      metrics: makeMetrics(),
      pinnedMount: "/data",
      pinnedMountPending: true,
    });
    expect(pendingWithData.find((m) => m.id === "storage")).toEqual({
      id: "storage",
      short: "D",
      label: "DISK",
      text: "—",
      tone: "normal",
    });

    const pendingDefault = resolveHostQuickCheckMetrics({
      metrics: makeMetrics(),
      pinnedMountPending: true,
    });
    const storage = pendingDefault.find((m) => m.id === "storage");
    expect(storage).toEqual({
      id: "storage",
      short: "D",
      label: "DISK",
      text: "—",
      tone: "normal",
    });
    expect(storage?.percent).toBeUndefined();
    expect(storage?.detail).toBeUndefined();
  });

  it("handles battery thresholds, charging/full details, stale flag, and invalid omissions", () => {
    const batAt = (battery: BatterySnapshot | null | undefined) =>
      resolveHostQuickCheckMetrics({
        snapshot: makeSnapshot({ battery }),
      }).find((m) => m.id === "battery");

    expect(
      batAt({
        count: 1,
        capacityPercent: 19.4,
        status: "discharging",
        availability: { state: "available", sampledAt: 1 },
      }),
    ).toMatchObject({ text: "19%", percent: 19.4, tone: "danger" });

    expect(
      batAt({
        count: 1,
        capacityPercent: 19.5,
        status: "discharging",
        availability: { state: "available", sampledAt: 1 },
      }),
    ).toMatchObject({ text: "20%", tone: "warning" });

    expect(
      batAt({
        count: 1,
        capacityPercent: 20,
        status: "discharging",
        availability: { state: "available", sampledAt: 1 },
      }),
    ).toMatchObject({ text: "20%", tone: "warning" });

    expect(
      batAt({
        count: 1,
        capacityPercent: 29.4,
        status: "discharging",
        availability: { state: "available", sampledAt: 1 },
      }),
    ).toMatchObject({ text: "29%", tone: "warning" });

    expect(
      batAt({
        count: 1,
        capacityPercent: 29.5,
        status: "discharging",
        availability: { state: "available", sampledAt: 1 },
      }),
    ).toMatchObject({ text: "30%", tone: "normal" });

    expect(
      batAt({
        count: 1,
        capacityPercent: 30,
        status: "discharging",
        availability: { state: "available", sampledAt: 1 },
      }),
    ).toMatchObject({ text: "30%", tone: "normal" });

    expect(
      batAt({
        count: 1,
        capacityPercent: 0,
        status: "discharging",
        availability: { state: "available", sampledAt: 1 },
      }),
    ).toMatchObject({ text: "0%", percent: 0, tone: "danger" });

    expect(
      batAt({
        count: 1,
        capacityPercent: 65,
        status: "charging",
        availability: { state: "stale", sampledAt: 1 },
      }),
    ).toEqual({
      id: "battery",
      short: "B",
      label: "BAT",
      text: "65%",
      percent: 65,
      tone: "normal",
      detail: "Charging",
      stale: true,
      charging: true,
    });

    expect(
      batAt({
        count: 1,
        capacityPercent: 100,
        status: "full",
        availability: { state: "available", sampledAt: 1 },
      }),
    ).toMatchObject({ text: "100%", detail: "Full" });

    const invalidBatteries: Array<BatterySnapshot | null | undefined> = [
      null,
      undefined,
      {
        count: 0,
        capacityPercent: 50,
        availability: { state: "available", sampledAt: 1 },
      },
      {
        count: -1,
        capacityPercent: 50,
        availability: { state: "available", sampledAt: 1 },
      },
      {
        count: 1.5,
        capacityPercent: 50,
        availability: { state: "available", sampledAt: 1 },
      },
      {
        count: 1,
        capacityPercent: 50,
        availability: { state: "unsupported", sampledAt: 1 },
      },
      {
        count: 1,
        capacityPercent: 50,
        availability: { state: "temporarilyUnavailable", sampledAt: 1 },
      },
      {
        count: 1,
        capacityPercent: null,
        availability: { state: "available", sampledAt: 1 },
      },
      {
        count: 1,
        capacityPercent: Number.NaN,
        availability: { state: "available", sampledAt: 1 },
      },
      {
        count: 1,
        capacityPercent: Number.POSITIVE_INFINITY,
        availability: { state: "available", sampledAt: 1 },
      },
      {
        count: 1,
        capacityPercent: -0.1,
        availability: { state: "available", sampledAt: 1 },
      },
      {
        count: 1,
        capacityPercent: 100.4,
        availability: { state: "available", sampledAt: 1 },
      },
    ];
    for (const bad of invalidBatteries) {
      expect(batAt(bad)).toBeUndefined();
    }
  });

  it("never produces NaN on non-finite CPU, memory, or storage values", () => {
    const res = resolveHostQuickCheckMetrics({
      metrics: makeMetrics({
        cpu: { usagePercent: Number.NaN, logicalCoreCount: 4 },
        disk: {
          name: "root",
          mountPoint: "/",
          totalBytes: 100,
          availableBytes: 50,
          usedBytes: 50,
          usagePercent: Number.POSITIVE_INFINITY,
        },
        disks: undefined,
        temperatures: [],
      }),
      snapshot: makeSnapshot({
        memory: {
          totalBytes: Number.NaN,
          availableBytes: 100,
          availability: { state: "available", sampledAt: 1 },
        },
        battery: null,
      }),
    });

    expect(res).toHaveLength(3);
    for (const metric of res) {
      expect(metric.text).toBe("—");
      expect(metric.text).not.toContain("NaN");
      expect(metric.percent).toBeUndefined();
    }
  });

  it("propagates host stale flag to all metrics and formats shared labels", () => {
    const staleMetrics = resolveHostQuickCheckMetrics({
      metrics: makeMetrics(),
      snapshot: makeSnapshot({
        battery: {
          count: 1,
          capacityPercent: 65,
          status: "charging",
          availability: { state: "available", sampledAt: 1 },
        },
      }),
      stale: true,
    });
    expect(staleMetrics).toHaveLength(5);
    for (const metric of staleMetrics) {
      expect(metric.stale).toBe(true);
    }
    expect(formatQuickCheckMetricLabel(staleMetrics[0])).toBe(
      "CPU 24% (Stale)",
    );
    expect(formatQuickCheckMetricLabel(staleMetrics[2])).toBe(
      "TEMP 55°C (Package id 0) (Stale)",
    );
    expect(formatQuickCheckMetricLabel(staleMetrics[4])).toBe(
      "BAT 65% (Charging) (Stale)",
    );
    expect(
      formatQuickCheckMetricLabel(staleMetrics[0], { includeStale: false }),
    ).toBe("CPU 24%");
    expect(
      formatQuickCheckMetricLabel(staleMetrics[4], { includeStale: false }),
    ).toBe("BAT 65% (Charging)");
  });
});

describe("isHostEntryStale", () => {
  it("returns false when entry is missing or disconnected", () => {
    expect(isHostEntryStale(null)).toBe(false);
    expect(isHostEntryStale(undefined)).toBe(false);
    expect(
      isHostEntryStale({
        connected: false,
        isStale: true,
        status: { mode: "stale-refreshing" },
      }),
    ).toBe(false);
    expect(
      isHostEntryStale({
        connected: false,
        status: { mode: "stale" },
      }),
    ).toBe(false);
    expect(
      isHostEntryStale({
        connected: false,
        status: { mode: "refresh-error" },
      }),
    ).toBe(false);
  });

  it("returns true for connected entries in stale, stale-refreshing, or refresh-error mode", () => {
    expect(
      isHostEntryStale({
        connected: true,
        isStale: false,
        status: { mode: "stale" },
      }),
    ).toBe(true);
    expect(
      isHostEntryStale({
        connected: true,
        isStale: false,
        status: { mode: "stale-refreshing" },
      }),
    ).toBe(true);
    expect(
      isHostEntryStale({
        connected: true,
        isStale: false,
        status: { mode: "refresh-error" },
      }),
    ).toBe(true);
  });

  it("ignores query isStale when mode is current, background-loading, or other non-stale modes", () => {
    for (const mode of [
      "current",
      "background-loading",
      "sampling",
      "unavailable",
      "terminal-unavailable",
      null,
      undefined,
    ] as const) {
      expect(
        isHostEntryStale({
          connected: true,
          isStale: true,
          status: { mode },
        }),
      ).toBe(false);
    }
    expect(
      isHostEntryStale({
        connected: true,
        isStale: true,
      }),
    ).toBe(false);
  });
});
