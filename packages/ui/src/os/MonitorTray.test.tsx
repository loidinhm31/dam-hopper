// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MonitorTray } from "./MonitorTray.js";
import { useCognitoModeStore } from "@/stores/cognito-mode.js";
import type { HostMetrics } from "@/api/client.js";
import type { ServerProfile } from "@/api/server-config.js";
import { useHostResourceAlertPresentationStore } from "@/hooks/use-host-resource-alert-presentation.js";
import type { MultiHostResourceEntry } from "@/lib/host-resource-state.js";

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

let mockActiveEntry: MultiHostResourceEntry | null = null;
let mockActiveProfile: { id: string; name: string } | null = {
  id: "profile-1",
  name: "Local Host",
};
let mockHostMetrics: { data?: HostMetrics } = {
  data: createMockHostMetrics(),
};
let mockIdleStatus: { data?: { state?: string } } = {
  data: { state: "normal" },
};
let mockGlobalConfig: {
  data?: { ui?: { hostResourcePinnedMount?: string | null } };
  isLoading?: boolean;
  isPending?: boolean;
  isError?: boolean;
  status?: "pending" | "success" | "error";
} = {
  data: { ui: { hostResourcePinnedMount: null } },
  isLoading: false,
  isPending: false,
  isError: false,
  status: "success",
};

const mockUseGlobalConfig = vi.fn<
  (owner?: unknown, queryOptions?: { enabled?: boolean }) => typeof mockGlobalConfig
>(() => mockGlobalConfig);

vi.mock("@/hooks/use-multi-host-resources.js", () => ({
  useMultiHostResources: () => ({
    entries: mockActiveEntry ? [mockActiveEntry] : [],
    summary: {},
    primaryEntry: mockActiveEntry,
  }),
}));

vi.mock("@/hooks/use-server-profile.js", () => ({
  useServerProfile: () => mockActiveProfile,
}));

vi.mock("@/api/queries.js", () => ({
  useGlobalConfig: (owner?: unknown, queryOptions?: { enabled?: boolean }) =>
    mockUseGlobalConfig(owner, queryOptions),
  useHostMetrics: () => mockHostMetrics,
  useIdleSuspendStatus: () => mockIdleStatus,
}));

function createMockHostMetrics(overrides: Partial<HostMetrics> = {}): HostMetrics {
  return {
    sampledAt: 1,
    uptimeSeconds: 100,
    cpu: { usagePercent: 24, logicalCoreCount: 8 },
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
    temperatures: [{ label: "Package id 0", celsius: 55, source: "coretemp" }],
    ...overrides,
  };
}

function getMeterValueSpan(meterEl: Element | null): Element | null {
  return meterEl?.querySelector(":scope > span:first-child > span:last-child") ?? null;
}

function createMockEntry(
  battery: MultiHostResourceEntry["snapshot"]["battery"] = null,
  overrides: Partial<MultiHostResourceEntry> = {},
): MultiHostResourceEntry {
  return {
    profile: {
      id: "profile-1",
      name: "Local Host",
      url: "http://localhost:3000",
    } satisfies ServerProfile,
    connected: true,
    isStale: false,
    owner: { profileId: "profile-1", generation: 1 },
    watchReason: "active-profile",
    snapshot: {
      schemaVersion: 1,
      sampleId: "sample-1",
      sampledAt: Date.now(),
      host: { hostname: "hopper-box" },
      capabilities: { linuxDeepMetrics: { state: "available" } },
      memory: {
        totalBytes: 16000000000,
        availableBytes: 8000000000,
        availability: { state: "available" },
      },
      battery,
      pressure: { memory: {} },
      cgroups: [],
    },
    status: { mode: "live" },
    ...overrides,
  };
}

describe("MonitorTray Battery Display", () => {
  let container: HTMLDivElement;
  let root: Root;
  let queryClient: QueryClient;

  beforeEach(() => {
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    useCognitoModeStore.getState().reset();
    useHostResourceAlertPresentationStore.getState().reset();
    mockActiveProfile = { id: "profile-1", name: "Local Host" };
    mockHostMetrics = { data: createMockHostMetrics() };
    mockIdleStatus = { data: { state: "normal" } };
    mockGlobalConfig = {
      data: { ui: { hostResourcePinnedMount: null } },
      isLoading: false,
      isPending: false,
      isError: false,
      status: "success",
    };
    mockUseGlobalConfig.mockClear();
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
  });

  function renderTray(onOpenMonitor?: (profileId?: string, incidentId?: string) => void) {
    act(() => {
      root.render(
        <QueryClientProvider client={queryClient}>
          <MonitorTray onOpenMonitor={onOpenMonitor} />
        </QueryClientProvider>,
      );
    });
  }

  it("renders battery percentage and updates aria-label/title when valid battery is present", () => {
    mockActiveEntry = createMockEntry({
      count: 1,
      capacityPercent: 88,
      status: "discharging",
      availability: { state: "available" },
    });

    renderTray();

    const batEl = container.querySelector(
      '[data-testid="os-monitor-tray-battery"]',
    );
    expect(batEl).not.toBeNull();
    expect(batEl?.textContent).toBe("B88%");
    expect(
      container.querySelector('[data-metric="battery"] [data-charging="true"]'),
    ).toBeNull();

    const mainBtn = container.querySelector(
      '[data-testid="os-monitor-tray"] button:last-child',
    );
    expect(mainBtn?.getAttribute("aria-label")).toContain("BAT 88%");
    expect(mainBtn?.getAttribute("title")).toContain("BAT 88%");
  });

  it("renders charging icon and label when battery is charging", () => {
    mockActiveEntry = createMockEntry({
      count: 1,
      capacityPercent: 92,
      status: "charging",
      availability: { state: "available" },
    });

    renderTray();

    const batEl = container.querySelector(
      '[data-testid="os-monitor-tray-battery"]',
    );
    expect(batEl).not.toBeNull();
    expect(batEl?.textContent).toContain("B⚡92%");

    const chargingIcon = container.querySelector(
      '[data-metric="battery"] [data-charging="true"]',
    );
    expect(chargingIcon).not.toBeNull();
    expect(chargingIcon?.textContent).toBe("⚡");

    const mainBtn = container.querySelector(
      '[data-testid="os-monitor-tray"] button:last-child',
    );
    expect(mainBtn?.getAttribute("aria-label")).toContain("BAT 92% (Charging)");
    expect(mainBtn?.getAttribute("title")).toContain("BAT 92% (Charging)");
  });

  it("renders full status in aria-label and title when battery status is full", () => {
    mockActiveEntry = createMockEntry({
      count: 1,
      capacityPercent: 100,
      status: "full",
      availability: { state: "available" },
    });

    renderTray();

    const batEl = container.querySelector(
      '[data-testid="os-monitor-tray-battery"]',
    );
    expect(batEl?.textContent).toBe("B100%");

    const mainBtn = container.querySelector(
      '[data-testid="os-monitor-tray"] button:last-child',
    );
    expect(mainBtn?.getAttribute("aria-label")).toContain("BAT 100% (Full)");
    expect(mainBtn?.getAttribute("title")).toContain("BAT 100% (Full)");
  });

  it("renders 0% correctly without false omission", () => {
    mockActiveEntry = createMockEntry({
      count: 1,
      capacityPercent: 0,
      status: "discharging",
      availability: { state: "available" },
    });

    renderTray();

    const batEl = container.querySelector(
      '[data-testid="os-monitor-tray-battery"]',
    );
    expect(batEl).not.toBeNull();
    expect(batEl?.textContent).toBe("B0%");
  });

  describe("threshold color classes and boundaries", () => {
    it("applies danger color and font-bold when battery is < 20%", () => {
      mockActiveEntry = createMockEntry({
        count: 1,
        capacityPercent: 19,
        status: "discharging",
        availability: { state: "available" },
      });

      renderTray();

      const batEl = container.querySelector(
        '[data-testid="os-monitor-tray-battery"]',
      );
      const valSpan = getMeterValueSpan(batEl);
      expect(valSpan?.className).toContain("text-[var(--color-danger)]");
      expect(valSpan?.className).toContain("font-bold");
    });

    it("applies danger color even when charging if < 20%", () => {
      mockActiveEntry = createMockEntry({
        count: 1,
        capacityPercent: 15,
        status: "charging",
        availability: { state: "available" },
      });

      renderTray();

      const batEl = container.querySelector(
        '[data-testid="os-monitor-tray-battery"]',
      );
      const valSpan = getMeterValueSpan(batEl);
      expect(valSpan?.className).toContain("text-[var(--color-danger)]");
      expect(valSpan?.className).toContain("font-bold");
    });

    it("applies warning color and font-bold at exact 20% boundary", () => {
      mockActiveEntry = createMockEntry({
        count: 1,
        capacityPercent: 20,
        status: "discharging",
        availability: { state: "available" },
      });

      renderTray();

      const batEl = container.querySelector(
        '[data-testid="os-monitor-tray-battery"]',
      );
      const valSpan = getMeterValueSpan(batEl);
      expect(valSpan?.className).toContain("text-[var(--color-warning)]");
      expect(valSpan?.className).toContain("font-bold");
    });

    it("applies warning color and font-bold at 29%", () => {
      mockActiveEntry = createMockEntry({
        count: 1,
        capacityPercent: 29,
        status: "discharging",
        availability: { state: "available" },
      });

      renderTray();

      const batEl = container.querySelector(
        '[data-testid="os-monitor-tray-battery"]',
      );
      const valSpan = getMeterValueSpan(batEl);
      expect(valSpan?.className).toContain("text-[var(--color-warning)]");
      expect(valSpan?.className).toContain("font-bold");
    });

    it("applies normal color at exact 30% boundary", () => {
      mockActiveEntry = createMockEntry({
        count: 1,
        capacityPercent: 30,
        status: "discharging",
        availability: { state: "available" },
      });

      renderTray();

      const batEl = container.querySelector(
        '[data-testid="os-monitor-tray-battery"]',
      );
      const valSpan = getMeterValueSpan(batEl);
      expect(valSpan?.className).toContain("text-[var(--color-text)]");
      expect(valSpan?.className).not.toContain("font-bold");
      expect(valSpan?.className).not.toContain("text-[var(--color-danger)]");
      expect(valSpan?.className).not.toContain("text-[var(--color-warning)]");
    });
  });

  describe("stale battery and host state", () => {
    it("renders dimmed styling and (Stale) annotation when battery availability is stale", () => {
      mockActiveEntry = createMockEntry({
        count: 1,
        capacityPercent: 75,
        status: "discharging",
        availability: { state: "stale" },
      });

      renderTray();

      const batEl = container.querySelector(
        '[data-testid="os-monitor-tray-battery"]',
      );
      expect(batEl).not.toBeNull();
      expect(batEl?.getAttribute("data-stale")).toBe("true");
      expect(batEl?.className).toContain("opacity-60");

      const mainBtn = container.querySelector(
        '[data-testid="os-monitor-tray"] button:last-child',
      );
      expect(mainBtn?.getAttribute("aria-label")).toContain("BAT 75% (Stale)");
      expect(mainBtn?.getAttribute("title")).toContain("BAT 75% (Stale)");
    });

    it("dims all tray meters and says stale once in aria-label when the host entry is stale", () => {
      mockActiveEntry = createMockEntry(
        {
          count: 1,
          capacityPercent: 75,
          status: "discharging",
          availability: { state: "available" },
        },
        { isStale: true, status: { mode: "stale-refreshing" } },
      );

      renderTray();

      const meters = Array.from(container.querySelectorAll("[data-metric]"));
      expect(meters).toHaveLength(5);
      for (const meter of meters) {
        expect(meter.getAttribute("data-stale")).toBe("true");
        expect(meter.className).toContain("opacity-60");
      }

      const mainBtn = container.querySelector(
        '[data-testid="os-monitor-tray"] button:last-child',
      );
      const ariaLabel = mainBtn?.getAttribute("aria-label") ?? "";
      expect(ariaLabel).toBe(
        "System Monitor: Local Host (Stale), CPU 24%, MEM 50%, TEMP 55°C (Package id 0), DISK 71% (/), BAT 75%",
      );
      expect(ariaLabel.match(/stale/gi)).toHaveLength(1);
    });

    it("treats status mode stale without isStale flag as host-stale", () => {
      mockActiveEntry = createMockEntry(null, {
        isStale: false,
        status: { mode: "stale" },
      });

      renderTray();

      const mainBtn = container.querySelector(
        '[data-testid="os-monitor-tray"] button:last-child',
      );
      const dot = mainBtn?.querySelector("span.rounded-full");
      expect(dot?.className).toContain("bg-yellow-500");
      const ariaLabel = mainBtn?.getAttribute("aria-label") ?? "";
      expect(ariaLabel).toContain("Local Host (Stale)");
      expect(ariaLabel.match(/stale/gi)).toHaveLength(1);
    });

    it("treats status mode stale-refreshing without isStale flag as host-stale", () => {
      mockActiveEntry = createMockEntry(null, {
        isStale: false,
        status: { mode: "stale-refreshing" },
      });

      renderTray();

      const meters = Array.from(container.querySelectorAll("[data-metric]"));
      expect(meters.length).toBeGreaterThan(0);
      for (const meter of meters) {
        expect(meter.getAttribute("data-stale")).toBe("true");
        expect(meter.className).toContain("opacity-60");
      }

      const mainBtn = container.querySelector(
        '[data-testid="os-monitor-tray"] button:last-child',
      );
      const dot = mainBtn?.querySelector("span.rounded-full");
      expect(dot?.className).toContain("bg-yellow-500");
      const ariaLabel = mainBtn?.getAttribute("aria-label") ?? "";
      expect(ariaLabel).toContain("Local Host (Stale)");
      expect(ariaLabel.match(/stale/gi)).toHaveLength(1);
    });

    it("does not mark tray stale when entry.isStale is true but status mode is current or background-loading", () => {
      mockActiveEntry = createMockEntry(null, {
        isStale: true,
        status: { mode: "current" },
      });

      renderTray();

      const metersCurrent = Array.from(container.querySelectorAll("[data-metric]"));
      expect(metersCurrent.length).toBeGreaterThan(0);
      for (const meter of metersCurrent) {
        expect(meter.getAttribute("data-stale")).toBeNull();
        expect(meter.className).not.toContain("opacity-60");
      }

      const mainBtn = container.querySelector(
        '[data-testid="os-monitor-tray"] button:last-child',
      );
      expect(mainBtn?.querySelector("span.rounded-full")?.className).toContain(
        "bg-emerald-500",
      );
      expect(mainBtn?.querySelector("span.rounded-full")?.className).not.toContain(
        "bg-yellow-500",
      );
      expect(mainBtn?.getAttribute("aria-label")).toContain("Local Host (Live)");
      expect(mainBtn?.getAttribute("aria-label")).not.toMatch(/stale/i);

      mockActiveEntry = createMockEntry(null, {
        isStale: true,
        status: { mode: "background-loading" },
      });

      renderTray();

      const metersLoading = Array.from(container.querySelectorAll("[data-metric]"));
      expect(metersLoading.length).toBeGreaterThan(0);
      for (const meter of metersLoading) {
        expect(meter.getAttribute("data-stale")).toBeNull();
        expect(meter.className).not.toContain("opacity-60");
      }
      expect(mainBtn?.querySelector("span.rounded-full")?.className).toContain(
        "bg-blue-500",
      );
      expect(mainBtn?.querySelector("span.rounded-full")?.className).not.toContain(
        "bg-yellow-500",
      );
      expect(mainBtn?.getAttribute("aria-label")).toContain(
        "Local Host (Connecting)",
      );
      expect(mainBtn?.getAttribute("aria-label")).not.toMatch(/stale/i);
    });

    it("dims meters as stale on refresh-error while preserving Error label and red dot precedence", () => {
      mockActiveEntry = createMockEntry(null, {
        isStale: false,
        status: { mode: "refresh-error" },
      });

      renderTray();

      const meters = Array.from(container.querySelectorAll("[data-metric]"));
      expect(meters.length).toBeGreaterThan(0);
      for (const meter of meters) {
        expect(meter.getAttribute("data-stale")).toBe("true");
        expect(meter.className).toContain("opacity-60");
      }

      const mainBtn = container.querySelector(
        '[data-testid="os-monitor-tray"] button:last-child',
      );
      const dot = mainBtn?.querySelector("span.rounded-full");
      expect(dot?.className).toContain("bg-red-500");
      expect(dot?.className).not.toContain("bg-yellow-500");
      expect(mainBtn?.getAttribute("aria-label")).toContain("Local Host (Error)");
      expect(mainBtn?.getAttribute("title")).toContain("Local Host [Error]");
    });
  });

  describe("omission of battery when unsupported, absent, or invalid", () => {
    it("omits B: meter completely when battery is null or undefined", () => {
      mockActiveEntry = createMockEntry(null);
      renderTray();

      expect(
        container.querySelector('[data-testid="os-monitor-tray-battery"]'),
      ).toBeNull();
      const mainBtn = container.querySelector(
        '[data-testid="os-monitor-tray"] button:last-child',
      );
      expect(mainBtn?.getAttribute("aria-label")).not.toContain("BAT");
      expect(mainBtn?.getAttribute("title")).not.toContain("BAT");

      mockActiveEntry = createMockEntry(undefined);
      renderTray();
      expect(
        container.querySelector('[data-testid="os-monitor-tray-battery"]'),
      ).toBeNull();
    });

    it("omits B: meter when count is 0", () => {
      mockActiveEntry = createMockEntry({
        count: 0,
        capacityPercent: 80,
        status: "discharging",
        availability: { state: "available" },
      });
      renderTray();

      expect(
        container.querySelector('[data-testid="os-monitor-tray-battery"]'),
      ).toBeNull();
    });

    it("omits B: meter when count is negative or fractional", () => {
      mockActiveEntry = createMockEntry({
        count: -1,
        capacityPercent: 80,
        status: "discharging",
        availability: { state: "available" },
      });
      renderTray();
      expect(
        container.querySelector('[data-testid="os-monitor-tray-battery"]'),
      ).toBeNull();

      mockActiveEntry = createMockEntry({
        count: 1.5,
        capacityPercent: 80,
        status: "discharging",
        availability: { state: "available" },
      });
      renderTray();
      expect(
        container.querySelector('[data-testid="os-monitor-tray-battery"]'),
      ).toBeNull();
    });

    it("omits B: meter when availability state is unsupported or unavailable", () => {
      mockActiveEntry = createMockEntry({
        count: 1,
        capacityPercent: 80,
        status: "discharging",
        availability: { state: "unsupported" },
      });
      renderTray();
      expect(
        container.querySelector('[data-testid="os-monitor-tray-battery"]'),
      ).toBeNull();

      mockActiveEntry = createMockEntry({
        count: 1,
        capacityPercent: 80,
        status: "discharging",
        availability: { state: "unavailable" },
      });
      renderTray();
      expect(
        container.querySelector('[data-testid="os-monitor-tray-battery"]'),
      ).toBeNull();
    });

    it("omits B: meter when capacityPercent is null, NaN, or out of [0, 100] bounds", () => {
      mockActiveEntry = createMockEntry({
        count: 1,
        capacityPercent: null,
        status: "discharging",
        availability: { state: "available" },
      });
      renderTray();
      expect(
        container.querySelector('[data-testid="os-monitor-tray-battery"]'),
      ).toBeNull();

      mockActiveEntry = createMockEntry({
        count: 1,
        capacityPercent: NaN,
        status: "discharging",
        availability: { state: "available" },
      });
      renderTray();
      expect(
        container.querySelector('[data-testid="os-monitor-tray-battery"]'),
      ).toBeNull();

      mockActiveEntry = createMockEntry({
        count: 1,
        capacityPercent: -1,
        status: "discharging",
        availability: { state: "available" },
      });
      renderTray();
      expect(
        container.querySelector('[data-testid="os-monitor-tray-battery"]'),
      ).toBeNull();

      mockActiveEntry = createMockEntry({
        count: 1,
        capacityPercent: 101,
        status: "discharging",
        availability: { state: "available" },
      });
      renderTray();
      expect(
        container.querySelector('[data-testid="os-monitor-tray-battery"]'),
      ).toBeNull();

      mockActiveEntry = createMockEntry({
        count: 1,
        capacityPercent: 100.4,
        status: "discharging",
        availability: { state: "available" },
      });
      renderTray();
      expect(
        container.querySelector('[data-testid="os-monitor-tray-battery"]'),
      ).toBeNull();

      mockActiveEntry = createMockEntry({
        count: 1,
        capacityPercent: Infinity,
        status: "discharging",
        availability: { state: "available" },
      });
      renderTray();
      expect(
        container.querySelector('[data-testid="os-monitor-tray-battery"]'),
      ).toBeNull();
    });
  });

  describe("Cognito mode masking", () => {
    it("masks battery along with CPU/MEM and hides telemetry from title/aria-label", () => {
      mockActiveEntry = createMockEntry({
        count: 1,
        capacityPercent: 85,
        status: "discharging",
        availability: { state: "available" },
      });

      renderTray();

      expect(
        container.querySelector('[data-testid="os-monitor-tray-battery"]'),
      ).not.toBeNull();

      // Dynamically toggle Cognito mode ON
      act(() => {
        useCognitoModeStore.getState().toggle("KeyC");
      });

      const mainBtn = container.querySelector(
        '[data-testid="os-monitor-tray"] button:last-child',
      );
      expect(mainBtn?.textContent).toContain("PROTECTED");
      expect(
        container.querySelector('[data-testid="os-monitor-tray-battery"]'),
      ).toBeNull();
      expect(mainBtn?.getAttribute("aria-label")).toBe(
        "System Monitor Tray (Protected)",
      );
      expect(mainBtn?.getAttribute("title")).toBe("System Monitor: Protected");

      // Dynamically toggle Cognito mode OFF
      act(() => {
        useCognitoModeStore.getState().toggle("KeyC");
      });

      expect(
        container.querySelector('[data-testid="os-monitor-tray-battery"]'),
      ).not.toBeNull();
      expect(mainBtn?.getAttribute("aria-label")).toContain("BAT 85%");
    });
  });

  describe("disconnected host handling", () => {
    it("preserves offline label and does not render meters when disconnected", () => {
      mockActiveEntry = createMockEntry(
        {
          count: 1,
          capacityPercent: 85,
          status: "discharging",
          availability: { state: "available" },
        },
        { connected: false },
      );

      renderTray();

      const mainBtn = container.querySelector(
        '[data-testid="os-monitor-tray"] button:last-child',
      );
      expect(mainBtn?.textContent).toContain("Offline");
      expect(
        container.querySelector('[data-testid="os-monitor-tray-battery"]'),
      ).toBeNull();
      expect(mainBtn?.getAttribute("aria-label")).not.toContain("BAT");
      expect(mainBtn?.getAttribute("title")).not.toContain("BAT");
    });
  });

  describe("quick-check meters, temperature, and pinned storage", () => {
    it("renders all five meters in C, M, T, D, B order with expected aria-label and title", () => {
      mockActiveEntry = createMockEntry({
        count: 1,
        capacityPercent: 88,
        status: "discharging",
        availability: { state: "available" },
      });
      mockHostMetrics = {
        data: createMockHostMetrics({
          temperatures: [
            { label: "NVMe", celsius: 41, source: "nvme" },
            { label: "Package id 0", celsius: 55, source: "coretemp" },
          ],
        }),
      };

      renderTray();

      const renderedOrder = Array.from(
        container.querySelectorAll("[data-metric]"),
      ).map((el) => el.getAttribute("data-metric"));
      expect(renderedOrder).toEqual([
        "cpu",
        "memory",
        "temperature",
        "storage",
        "battery",
      ]);

      const mainBtn = container.querySelector(
        '[data-testid="os-monitor-tray"] button:last-child',
      );
      expect(mainBtn?.getAttribute("aria-label")).toBe(
        "System Monitor: Local Host (Live), CPU 24%, MEM 50%, TEMP 55°C (Package id 0), DISK 71% (/), BAT 88%",
      );
      expect(mainBtn?.getAttribute("title")).toBe(
        "Local Host [Live] · CPU 24% · MEM 50% · TEMP 55°C (Package id 0) · DISK 71% (/) · BAT 88%",
      );
    });

    it("renders temperature and storage with warning/danger tone and keeps them visible below lg", () => {
      mockActiveEntry = createMockEntry(null);
      mockHostMetrics = {
        data: createMockHostMetrics({
          temperatures: [{ label: "Tctl", celsius: 58, source: "k10temp" }],
        }),
      };

      renderTray();

      let tempEl = container.querySelector(
        '[data-testid="os-monitor-tray-temperature"]',
      );
      expect(tempEl?.textContent).toBe("T58°C");
      expect(tempEl?.className).toContain("hidden");
      expect(tempEl?.className).toContain("lg:inline-flex");
      expect(tempEl?.getAttribute("data-tone")).toBe("normal");

      const storageEl = container.querySelector(
        '[data-testid="os-monitor-tray-storage"]',
      );
      expect(storageEl?.className).toContain("hidden");
      expect(storageEl?.className).toContain("lg:inline-flex");
      expect(storageEl?.getAttribute("data-tone")).toBe("normal");

      mockHostMetrics = {
        data: createMockHostMetrics({
          temperatures: [{ label: "Tctl", celsius: 65, source: "k10temp" }],
          disk: {
            name: "nvme0n1p1",
            mountPoint: "/",
            totalBytes: 1_000,
            availableBytes: 100,
            usedBytes: 900,
            usagePercent: 90,
          },
          disks: [
            {
              name: "nvme0n1p1",
              mountPoint: "/",
              totalBytes: 1_000,
              availableBytes: 100,
              usedBytes: 900,
              usagePercent: 90,
            },
          ],
        }),
      };
      renderTray();

      tempEl = container.querySelector(
        '[data-testid="os-monitor-tray-temperature"]',
      );
      expect(tempEl?.textContent).toBe("T65°C");
      expect(tempEl?.className).not.toContain("hidden");
      expect(tempEl?.getAttribute("data-tone")).toBe("warning");
      expect(getMeterValueSpan(tempEl)?.className).toContain(
        "text-[var(--color-warning)]",
      );

      const warnStorageEl = container.querySelector(
        '[data-testid="os-monitor-tray-storage"]',
      );
      expect(warnStorageEl?.className).not.toContain("hidden");
      expect(warnStorageEl?.getAttribute("data-tone")).toBe("warning");

      mockHostMetrics = {
        data: createMockHostMetrics({
          temperatures: [{ label: "Tctl", celsius: 82, source: "k10temp" }],
        }),
      };
      renderTray();

      tempEl = container.querySelector(
        '[data-testid="os-monitor-tray-temperature"]',
      );
      expect(tempEl?.textContent).toBe("T82°C");
      expect(tempEl?.className).not.toContain("hidden");
      expect(tempEl?.getAttribute("data-tone")).toBe("danger");
      expect(getMeterValueSpan(tempEl)?.className).toContain(
        "text-[var(--color-danger)]",
      );
    });

    it("omits temperature meter and TEMP labels when host reports no temperature sensors", () => {
      mockActiveEntry = createMockEntry(null);
      mockHostMetrics = {
        data: createMockHostMetrics({ temperatures: [] }),
      };

      renderTray();

      expect(
        container.querySelector('[data-testid="os-monitor-tray-temperature"]'),
      ).toBeNull();
      const mainBtn = container.querySelector(
        '[data-testid="os-monitor-tray"] button:last-child',
      );
      expect(mainBtn?.getAttribute("aria-label")).not.toContain("TEMP");
      expect(mainBtn?.getAttribute("title")).not.toContain("TEMP");
    });

    it("displays pinned mount value and reads config with active entry owner", () => {
      const owner = { profileId: "profile-1", generation: 3 };
      mockActiveEntry = createMockEntry(null, { owner });
      mockGlobalConfig = {
        data: { ui: { hostResourcePinnedMount: "/data" } },
        isLoading: false,
        isPending: false,
        isError: false,
        status: "success",
      };

      renderTray();

      expect(mockUseGlobalConfig).toHaveBeenCalledWith(owner, { enabled: true });

      const storageEl = container.querySelector(
        '[data-testid="os-monitor-tray-storage"]',
      );
      expect(storageEl?.textContent).toBe("D40%");

      const mainBtn = container.querySelector(
        '[data-testid="os-monitor-tray"] button:last-child',
      );
      expect(mainBtn?.getAttribute("aria-label")).toContain("DISK 40% (/data)");
      expect(mainBtn?.getAttribute("title")).toContain("DISK 40% (/data)");
    });

    it("shows dash and missing mount detail when pinned mount is absent from disks", () => {
      mockActiveEntry = createMockEntry(null);
      mockGlobalConfig = {
        data: { ui: { hostResourcePinnedMount: "/mnt/usb" } },
        isLoading: false,
        isPending: false,
        isError: false,
        status: "success",
      };

      renderTray();

      const storageEl = container.querySelector(
        '[data-testid="os-monitor-tray-storage"]',
      );
      expect(storageEl?.textContent).toBe("D—");

      const mainBtn = container.querySelector(
        '[data-testid="os-monitor-tray"] button:last-child',
      );
      expect(mainBtn?.getAttribute("aria-label")).toContain(
        "DISK — (/mnt/usb missing)",
      );
      expect(mainBtn?.getAttribute("title")).toContain("DISK — (/mnt/usb missing)");
    });

    it("shows dash for storage while config is still loading instead of default disk", () => {
      mockActiveEntry = createMockEntry(null);
      mockGlobalConfig = {
        data: undefined,
        isPending: true,
      };

      renderTray();

      const storageEl = container.querySelector(
        '[data-testid="os-monitor-tray-storage"]',
      );
      expect(storageEl?.textContent).toBe("D—");

      const mainBtn = container.querySelector(
        '[data-testid="os-monitor-tray"] button:last-child',
      );
      expect(mainBtn?.getAttribute("aria-label")).toContain("DISK —");
      expect(mainBtn?.getAttribute("aria-label")).not.toContain("DISK 71%");
      expect(mainBtn?.getAttribute("title")).toContain("DISK —");
      expect(mainBtn?.getAttribute("title")).not.toContain("71%");
      expect(mainBtn?.getAttribute("title")).not.toContain("(/)");
    });

    it("resolves default disk once config errors instead of staying stuck on dash", () => {
      mockActiveEntry = createMockEntry(null);
      mockGlobalConfig = {
        data: undefined,
        isLoading: false,
        isPending: false,
        isError: true,
        status: "error",
      };

      renderTray();

      const storageEl = container.querySelector(
        '[data-testid="os-monitor-tray-storage"]',
      );
      expect(storageEl?.textContent).toBe("D71%");
    });

    it("disables config query and ignores any pin when offline or missing owner", () => {
      const owner = { profileId: "profile-1", generation: 1 };
      mockActiveEntry = createMockEntry(null, { connected: false, owner });
      mockGlobalConfig = {
        data: { ui: { hostResourcePinnedMount: "/data" } },
        isLoading: false,
        isPending: false,
        isError: false,
        status: "success",
      };

      renderTray();

      expect(mockUseGlobalConfig).toHaveBeenCalledWith(owner, { enabled: false });
      const mainBtn = container.querySelector(
        '[data-testid="os-monitor-tray"] button:last-child',
      );
      const aria = mainBtn?.getAttribute("aria-label") ?? "";
      const title = mainBtn?.getAttribute("title") ?? "";
      expect(aria).not.toContain("24%");
      expect(aria).not.toContain("50%");
      expect(aria).not.toContain("55°C");
      expect(aria).not.toContain("40%");
      expect(aria).not.toContain("71%");
      expect(title).not.toContain("/data");
      expect(title).not.toContain("Package id 0");
      expect(title).not.toContain("71%");

      mockUseGlobalConfig.mockClear();
      mockActiveEntry = createMockEntry(null, { connected: true, owner: undefined });
      renderTray();

      expect(mockUseGlobalConfig).toHaveBeenCalledWith(undefined, { enabled: false });
      expect(
        container.querySelector('[data-testid="os-monitor-tray-storage"]')?.textContent,
      ).toBe("D71%");
    });

    it("hides temperature, storage, sensor names, and mount paths in Cognito mode", () => {
      mockActiveEntry = createMockEntry({
        count: 1,
        capacityPercent: 85,
        status: "discharging",
        availability: { state: "available" },
      });
      mockGlobalConfig = {
        data: { ui: { hostResourcePinnedMount: "/data" } },
        isLoading: false,
        isPending: false,
        isError: false,
        status: "success",
      };

      act(() => {
        useCognitoModeStore.getState().toggle("KeyC");
      });

      renderTray();

      expect(
        container.querySelector('[data-testid="os-monitor-tray-temperature"]'),
      ).toBeNull();
      expect(
        container.querySelector('[data-testid="os-monitor-tray-storage"]'),
      ).toBeNull();
      expect(
        container.querySelector('[data-testid="os-monitor-tray-battery"]'),
      ).toBeNull();

      const rootText = container.textContent ?? "";
      const mainBtn = container.querySelector(
        '[data-testid="os-monitor-tray"] button:last-child',
      );
      const aria = mainBtn?.getAttribute("aria-label") ?? "";
      const title = mainBtn?.getAttribute("title") ?? "";

      for (const secret of ["24%", "50%", "55°C", "40%", "85%", "Package id 0", "/data"]) {
        expect(rootText).not.toContain(secret);
        expect(aria).not.toContain(secret);
        expect(title).not.toContain(secret);
      }
    });
  });
});
