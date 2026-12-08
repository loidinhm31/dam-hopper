// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { HostMetrics, HostResourceSnapshotV1 } from "@/api/client.js";
import {
  HostQuickCheckStrip,
  type HostQuickCheckStripProps,
} from "./HostQuickCheckStrip.js";

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

function makeMetrics(overrides: Partial<HostMetrics> = {}): HostMetrics {
  return {
    sampledAt: 1,
    uptimeSeconds: 100,
    cpu: { usagePercent: 24.4, logicalCoreCount: 8 },
    memory: {
      totalBytes: 16_000_000_000,
      usedBytes: 8_000_000_000,
      availableBytes: 8_000_000_000,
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
      capacityPercent: 88,
      status: "charging",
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

describe("HostQuickCheckStrip", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
  });

  function renderStrip(props: HostQuickCheckStripProps) {
    act(() => {
      root.render(<HostQuickCheckStrip {...props} />);
    });
  }

  it("renders all five tiles in C, M, T, D, B order with detail lines, titles, and accessible labels", () => {
    renderStrip({
      metrics: makeMetrics(),
      snapshot: makeSnapshot(),
    });

    const section = container.querySelector('[aria-label="Host quick check"]');
    expect(section).not.toBeNull();
    expect(section?.querySelector(".flex-wrap")).not.toBeNull();

    const orderedMetrics = Array.from(
      container.querySelectorAll("[data-metric]"),
    ).map((el) => el.getAttribute("data-metric"));
    expect(orderedMetrics).toEqual([
      "cpu",
      "memory",
      "temperature",
      "storage",
      "battery",
    ]);

    const cpuTile = container.querySelector(
      '[data-testid="host-quick-check-tile-cpu"]',
    );
    expect(cpuTile?.textContent).toContain("C24%");
    expect(cpuTile?.textContent).toContain("CPU");
    expect(cpuTile?.getAttribute("aria-label")).toBe("CPU 24%");

    const memTile = container.querySelector(
      '[data-testid="host-quick-check-tile-memory"]',
    );
    expect(memTile?.textContent).toContain("M48%");
    expect(memTile?.textContent).toContain("MEM");
    expect(memTile?.getAttribute("aria-label")).toBe("MEM 48%");

    const tempTile = container.querySelector(
      '[data-testid="host-quick-check-tile-temperature"]',
    );
    expect(tempTile?.textContent).toContain("T55°C");
    expect(tempTile?.textContent).toContain("TEMP · Package id 0");
    expect(tempTile?.querySelector("[title]")?.getAttribute("title")).toBe(
      "TEMP · Package id 0",
    );
    expect(tempTile?.getAttribute("aria-label")).toBe(
      "TEMP 55°C (Package id 0)",
    );

    const diskTile = container.querySelector(
      '[data-testid="host-quick-check-tile-storage"]',
    );
    expect(diskTile?.textContent).toContain("D71%");
    expect(diskTile?.textContent).toContain("DISK · /");
    expect(diskTile?.querySelector("[title]")?.getAttribute("title")).toBe(
      "DISK · /",
    );
    expect(diskTile?.getAttribute("aria-label")).toBe("DISK 71% (/)");

    const batTile = container.querySelector(
      '[data-testid="host-quick-check-tile-battery"]',
    );
    expect(batTile?.textContent).toContain("B⚡88%");
    expect(batTile?.textContent).toContain("BAT · Charging");
    expect(batTile?.querySelector("[title]")?.getAttribute("title")).toBe(
      "BAT · Charging",
    );
    expect(batTile?.getAttribute("aria-label")).toBe("BAT 88% (Charging)");
  });

  it("omits temperature and battery tiles when sensors and battery are absent", () => {
    renderStrip({
      metrics: makeMetrics({ temperatures: [] }),
      snapshot: makeSnapshot({
        battery: {
          count: 0,
          capacityPercent: null,
          availability: { state: "unsupported", sampledAt: 1 },
        },
      }),
    });

    const orderedMetrics = Array.from(
      container.querySelectorAll("[data-metric]"),
    ).map((el) => el.getAttribute("data-metric"));
    expect(orderedMetrics).toEqual(["cpu", "memory", "storage"]);
    expect(
      container.querySelector(
        '[data-testid="host-quick-check-tile-temperature"]',
      ),
    ).toBeNull();
    expect(
      container.querySelector('[data-testid="host-quick-check-tile-battery"]'),
    ).toBeNull();
  });

  it("renders pinned mount and missing pinned mount states", () => {
    renderStrip({
      metrics: makeMetrics(),
      snapshot: makeSnapshot({ battery: null }),
      pinnedMount: "/data",
    });

    let diskTile = container.querySelector(
      '[data-testid="host-quick-check-tile-storage"]',
    );
    expect(diskTile?.textContent).toContain("D40%");
    expect(diskTile?.textContent).toContain("DISK · /data");
    expect(diskTile?.querySelector("[title]")?.getAttribute("title")).toBe(
      "DISK · /data",
    );
    expect(diskTile?.getAttribute("aria-label")).toBe("DISK 40% (/data)");

    renderStrip({
      metrics: makeMetrics(),
      snapshot: makeSnapshot({ battery: null }),
      pinnedMount: "/mnt/usb",
    });

    diskTile = container.querySelector(
      '[data-testid="host-quick-check-tile-storage"]',
    );
    expect(diskTile?.textContent).toContain("D—");
    expect(diskTile?.textContent).toContain("DISK · /mnt/usb missing");
    expect(diskTile?.querySelector("[title]")?.getAttribute("title")).toBe(
      "DISK · /mnt/usb missing",
    );
    expect(diskTile?.getAttribute("aria-label")).toBe(
      "DISK — (/mnt/usb missing)",
    );
  });

  it("renders dash with no mount path when pinnedMountPending is true", () => {
    renderStrip({
      metrics: makeMetrics(),
      snapshot: makeSnapshot({ battery: null }),
      pinnedMount: "/data",
      pinnedMountPending: true,
    });

    const diskTile = container.querySelector(
      '[data-testid="host-quick-check-tile-storage"]',
    );
    expect(diskTile?.textContent).toContain("D—");
    expect(diskTile?.textContent).not.toContain("71%");
    expect(diskTile?.textContent).not.toContain("40%");
    expect(diskTile?.textContent).not.toContain("/data");
    expect(diskTile?.textContent).not.toContain("DISK · /");
    expect(diskTile?.querySelector("[title]")?.getAttribute("title")).toBe(
      "DISK",
    );
    expect(diskTile?.getAttribute("aria-label")).toBe("DISK —");
  });

  it("leaks no values, sensor names, or mount paths in text, title, or aria attributes when protected", () => {
    renderStrip({
      metrics: makeMetrics(),
      snapshot: makeSnapshot({
        battery: {
          count: 1,
          capacityPercent: 85,
          status: "full",
          availability: { state: "available", sampledAt: 1 },
        },
      }),
      pinnedMount: "/data",
      protected: true,
    });

    expect(
      container.querySelector('[data-testid="host-quick-check-protected"]')
        ?.textContent,
    ).toContain("Protected");
    expect(container.querySelectorAll("[data-metric]")).toHaveLength(0);

    const allElements = Array.from(container.querySelectorAll("*"));
    const allTexts = [
      container.textContent ?? "",
      ...allElements.map((el) => el.getAttribute("title") ?? ""),
      ...allElements.map((el) => el.getAttribute("aria-label") ?? ""),
    ].join("\n");

    for (const secret of [
      "24%",
      "48%",
      "55°C",
      "71%",
      "40%",
      "85%",
      "Package id 0",
      "/data",
      "Full",
      "Charging",
    ]) {
      expect(allTexts).not.toContain(secret);
    }
  });

  it("dims tiles once, keeps visible Stale text undimmed, and labels tiles (Stale) when stale is true", () => {
    renderStrip({
      metrics: makeMetrics(),
      snapshot: makeSnapshot({
        battery: {
          count: 1,
          capacityPercent: 88,
          status: "charging",
          availability: { state: "stale", sampledAt: 1 },
        },
      }),
      stale: true,
    });

    const strip = container.querySelector(
      '[data-testid="host-quick-check-strip"]',
    );
    expect(strip?.getAttribute("data-stale")).toBe("true");
    expect(strip?.className).not.toContain("opacity-60");

    const staleLabel = Array.from(strip?.querySelectorAll("span") ?? []).find(
      (el) => el.textContent === "Stale",
    );
    expect(staleLabel).toBeDefined();
    expect(staleLabel?.closest(".opacity-60")).toBeNull();

    const tiles = Array.from(
      container.querySelectorAll('[data-testid^="host-quick-check-tile-"]'),
    );
    expect(tiles).toHaveLength(5);
    for (const tile of tiles) {
      expect(tile.getAttribute("data-stale")).toBe("true");
      expect(tile.className).toContain("opacity-60");
      expect(tile.getAttribute("aria-label")).toContain(" (Stale)");
      const innerMeter = tile.querySelector("[data-metric]");
      expect(innerMeter?.className).not.toContain("opacity-60");
    }
  });

  it("dims only the stale metric tile once when a single metric is stale on a live strip", () => {
    renderStrip({
      metrics: makeMetrics(),
      snapshot: makeSnapshot({
        battery: {
          count: 1,
          capacityPercent: 75,
          status: "discharging",
          availability: { state: "stale", sampledAt: 1 },
        },
      }),
      stale: false,
    });

    const batTile = container.querySelector(
      '[data-testid="host-quick-check-tile-battery"]',
    );
    expect(batTile?.getAttribute("data-stale")).toBe("true");
    expect(batTile?.className).toContain("opacity-60");
    expect(batTile?.getAttribute("aria-label")).toBe("BAT 75% (Stale)");
    expect(batTile?.querySelector("[data-metric]")?.className).not.toContain(
      "opacity-60",
    );

    const cpuTile = container.querySelector(
      '[data-testid="host-quick-check-tile-cpu"]',
    );
    expect(cpuTile?.className).not.toContain("opacity-60");
    expect(cpuTile?.getAttribute("aria-label")).toBe("CPU 24%");
  });

  it("hides visual tile children from screen readers so each group aria-label is read once", () => {
    renderStrip({
      metrics: makeMetrics(),
      snapshot: makeSnapshot(),
    });

    const tiles = Array.from(
      container.querySelectorAll(
        '[role="group"][data-testid^="host-quick-check-tile-"]',
      ),
    );
    expect(tiles).toHaveLength(5);
    for (const tile of tiles) {
      expect(tile.getAttribute("aria-label")).toBeTruthy();
      expect(tile.children).toHaveLength(1);
      expect(tile.children[0].getAttribute("aria-hidden")).toBe("true");
    }
  });
});
