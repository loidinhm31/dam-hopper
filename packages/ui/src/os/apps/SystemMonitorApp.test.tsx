// @vitest-environment jsdom

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { HostMetrics, HostResourceSnapshotV1 } from "@/api/client.js";
import type { ConnectionRef } from "@/api/ownership.js";
import type { ServerProfile } from "@/api/server-config.js";
import type { MultiHostResourceEntry } from "@/lib/host-resource-state.js";
import { useCognitoModeStore } from "@/stores/cognito-mode.js";
import type { OsWindow } from "../types.js";
import { SystemMonitorApp } from "./SystemMonitorApp.js";

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

function createMetrics(overrides: Partial<HostMetrics> = {}): HostMetrics {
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

function createSnapshot(
  overrides: Partial<HostResourceSnapshotV1> = {},
): HostResourceSnapshotV1 {
  return {
    schemaVersion: 1,
    sampleId: "sample-1",
    sampledAt: 1,
    host: { hostname: "hopper-box" },
    capabilities: { linuxDeepMetrics: { state: "available", sampledAt: 1 } },
    memory: {
      totalBytes: 1_000,
      availableBytes: 500,
      availability: { state: "available", sampledAt: 1 },
    },
    battery: {
      count: 1,
      capacityPercent: 88,
      status: "discharging",
      availability: { state: "available", sampledAt: 1 },
    },
    pressure: {
      memory: { availability: { state: "available", sampledAt: 1 } },
    },
    cgroups: [],
    ...overrides,
  };
}

function createEntry(
  profileId: string,
  name: string,
  owner: ConnectionRef,
  overrides: Partial<MultiHostResourceEntry> = {},
): MultiHostResourceEntry {
  return {
    profile: {
      id: profileId,
      name,
      url: "http://127.0.0.1:4801",
    } satisfies ServerProfile,
    connected: true,
    isStale: false,
    owner,
    watchReason: "active-profile",
    snapshot: createSnapshot(),
    status: { mode: "live" },
    ...overrides,
  };
}

const mockState = vi.hoisted(() => ({
  entries: [] as MultiHostResourceEntry[],
  hostMetrics: { data: undefined as HostMetrics | undefined, isError: false },
  hostSnapshot: { data: undefined as HostResourceSnapshotV1 | undefined },
  globalConfig: {
    data: undefined as
      | { ui?: { hostResourcePinnedMount?: string | null } }
      | undefined,
    isError: false,
  },
}));

const mockUseGlobalConfig = vi.fn<
  (owner?: ConnectionRef) => typeof mockState.globalConfig
>(() => mockState.globalConfig);
const mockUseHostMetrics = vi.fn<
  (enabled?: boolean, owner?: ConnectionRef) => typeof mockState.hostMetrics
>(() => mockState.hostMetrics);
const mockUseHostResourceSnapshot = vi.fn<
  (enabled?: boolean, owner?: ConnectionRef) => typeof mockState.hostSnapshot
>(() => mockState.hostSnapshot);

vi.mock("@/hooks/use-multi-host-resources.js", () => ({
  useMultiHostResources: () => ({
    entries: mockState.entries,
    configuredProfileCount: mockState.entries.length,
    summary: {},
  }),
}));

vi.mock("@/hooks/use-aggregated-projects.js", () => ({
  useAggregatedProjects: () => ({ allProjects: [] }),
}));

vi.mock("@/hooks/use-aggregated-terminal-sessions.js", () => ({
  useAggregatedTerminalSessions: () => ({
    sessions: [],
    observations: [],
    isLoading: false,
  }),
}));

vi.mock("@/api/queries.js", () => ({
  useHostMetrics: (enabled?: boolean, owner?: ConnectionRef) =>
    mockUseHostMetrics(enabled, owner),
  useHostResourceSnapshot: (enabled?: boolean, owner?: ConnectionRef) =>
    mockUseHostResourceSnapshot(enabled, owner),
  useHostResourceAlerts: () => ({ data: [] }),
  useGlobalConfig: (owner?: ConnectionRef) => mockUseGlobalConfig(owner),
  useUpdateUiConfig: () => ({ mutate: vi.fn(), isPending: false, error: null }),
}));

vi.mock("@/components/organisms/HostResourceFleetDeck.js", () => ({
  HostResourceFleetDeck: () => <div data-testid="mock-fleet-deck" />,
}));

vi.mock("@/components/organisms/HostResourceGlance.js", () => ({
  HostResourceGlance: () => <div data-testid="mock-resource-glance" />,
}));

vi.mock("@/components/organisms/HostResourceDiagnosis.js", () => ({
  HostResourceDiagnosis: () => <div data-testid="mock-resource-diagnosis" />,
}));

vi.mock("@/components/organisms/HostIdleSuspendStatus.js", () => ({
  HostIdleSuspendStatus: () => <div data-testid="mock-idle-suspend" />,
}));

vi.mock("@/components/organisms/ForceSleepDialog.js", () => ({
  ForceSleepDialog: () => null,
}));

vi.mock("@/components/organisms/DiagnosticsExportButton.js", () => ({
  DiagnosticsExportButton: () => <div data-testid="mock-diagnostics-export" />,
}));

function makeWindow(inspectedProfileId: string): OsWindow {
  return {
    id: "win-monitor-1",
    appId: "system-monitor",
    title: "System Monitor",
    ctx: { profileId: "profile-1" },
    mode: "float",
    desktopId: "desktop-1",
    maximized: false,
    minimized: false,
    appState: { inspectedProfileId },
  };
}

describe("SystemMonitorApp quick-check strip wiring", () => {
  const selectedOwner: ConnectionRef = {
    profileId: "profile-2",
    generation: 4,
  };
  let container: HTMLDivElement;
  let root: Root;
  let queryClient: QueryClient;

  beforeEach(() => {
    useCognitoModeStore.getState().reset();
    mockState.entries = [
      createEntry("profile-1", "Primary Host", {
        profileId: "profile-1",
        generation: 1,
      }),
      createEntry("profile-2", "Secondary Host", selectedOwner),
    ];
    mockState.hostMetrics = { data: createMetrics(), isError: false };
    mockState.hostSnapshot = { data: createSnapshot() };
    mockState.globalConfig = {
      data: { ui: { hostResourcePinnedMount: "/data" } },
      isError: false,
    };

    mockUseGlobalConfig.mockClear();
    mockUseHostMetrics.mockClear();
    mockUseHostResourceSnapshot.mockClear();

    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: 0 } },
    });
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    queryClient.clear();
  });

  function renderApp(inspectedProfileId = "profile-2") {
    act(() => {
      root.render(
        <QueryClientProvider client={queryClient}>
          <SystemMonitorApp window={makeWindow(inspectedProfileId)} />
        </QueryClientProvider>,
      );
    });
  }

  it("renders the strip for a connected host with its metrics, pinned mount, and owner-scoped config", () => {
    renderApp("profile-2");

    expect(mockUseGlobalConfig).toHaveBeenCalledWith(selectedOwner);
    expect(mockUseHostMetrics).toHaveBeenCalledWith(true, selectedOwner);
    expect(mockUseHostResourceSnapshot).toHaveBeenCalledWith(
      true,
      selectedOwner,
    );

    const strip = container.querySelector(
      '[data-testid="host-quick-check-strip"]',
    );
    expect(strip).not.toBeNull();
    expect(
      strip?.querySelector('[data-testid="host-quick-check-tile-cpu"]')
        ?.textContent,
    ).toContain("C24%");
    expect(
      strip?.querySelector('[data-testid="host-quick-check-tile-memory"]')
        ?.textContent,
    ).toContain("M50%");
    expect(
      strip?.querySelector('[data-testid="host-quick-check-tile-temperature"]')
        ?.textContent,
    ).toContain("T55°C");
    expect(
      strip?.querySelector('[data-testid="host-quick-check-tile-battery"]')
        ?.textContent,
    ).toContain("B88%");

    const diskTile = strip?.querySelector(
      '[data-testid="host-quick-check-tile-storage"]',
    );
    expect(diskTile?.textContent).toContain("D40%");
    expect(diskTile?.textContent).toContain("DISK · /data");
  });

  it("shows dash for disk instead of default disk while config is loading", () => {
    mockState.globalConfig = { data: undefined, isError: false };

    renderApp("profile-2");

    const diskTile = container.querySelector(
      '[data-testid="host-quick-check-tile-storage"]',
    );
    expect(diskTile?.textContent).toContain("D—");
    expect(diskTile?.textContent).not.toContain("71%");
    expect(diskTile?.textContent).not.toContain("DISK · /");
    expect(diskTile?.getAttribute("aria-label")).toBe("DISK —");
  });

  it("falls back to default disk when config errors", () => {
    mockState.globalConfig = { data: undefined, isError: true };

    renderApp("profile-2");

    const diskTile = container.querySelector(
      '[data-testid="host-quick-check-tile-storage"]',
    );
    expect(diskTile?.textContent).toContain("D71%");
    expect(diskTile?.textContent).toContain("DISK · /");
  });

  it("hides values and mount paths in the strip when Cognito mode is active", () => {
    act(() => {
      useCognitoModeStore.getState().toggle("KeyC");
    });

    renderApp("profile-2");

    const strip = container.querySelector(
      '[data-testid="host-quick-check-strip"]',
    );
    expect(strip).not.toBeNull();
    expect(
      strip?.querySelector('[data-testid="host-quick-check-protected"]')
        ?.textContent,
    ).toContain("Protected");
    expect(strip?.querySelectorAll("[data-metric]")).toHaveLength(0);

    const allTexts = [
      strip?.textContent ?? "",
      ...Array.from(strip?.querySelectorAll("*") ?? []).flatMap((el) => [
        el.getAttribute("title") ?? "",
        el.getAttribute("aria-label") ?? "",
      ]),
    ].join("\n");

    for (const secret of [
      "24%",
      "50%",
      "55°C",
      "40%",
      "71%",
      "88%",
      "Package id 0",
      "/data",
    ]) {
      expect(allTexts).not.toContain(secret);
    }
  });

  it("marks the quick-check strip, status banner dot, and fallback text stale when entry status mode is stale, stale-refreshing, or refresh-error even if entry.isStale is false", () => {
    for (const mode of [
      "stale-refreshing",
      "stale",
      "refresh-error",
    ] as const) {
      mockState.entries = [
        createEntry("profile-2", "Secondary Host", selectedOwner, {
          isStale: false,
          status: { mode },
        }),
      ];

      renderApp("profile-2");

      const strip = container.querySelector(
        '[data-testid="host-quick-check-strip"]',
      );
      expect(strip?.getAttribute("data-stale")).toBe("true");
      expect(strip?.textContent).toContain("Stale");
      expect(
        strip
          ?.querySelector('[data-testid="host-quick-check-tile-cpu"]')
          ?.getAttribute("aria-label"),
      ).toContain("(Stale)");

      const bannerDot = container.querySelector("span.h-2.w-2.rounded-full");
      expect(bannerDot?.className).toContain("bg-yellow-500");
      expect(bannerDot?.className).not.toContain("bg-emerald-500");
      expect(bannerDot?.parentElement?.textContent).toContain(
        "Status: SSE Stale (Fallback)",
      );
    }
  });

  it("keeps quick-check strip, status banner dot, and fallback text non-stale when entry.isStale is true and mode is current or background-loading", () => {
    for (const mode of ["current", "background-loading"] as const) {
      mockState.entries = [
        createEntry("profile-2", "Secondary Host", selectedOwner, {
          isStale: true,
          status: { mode },
        }),
      ];

      renderApp("profile-2");

      const strip = container.querySelector(
        '[data-testid="host-quick-check-strip"]',
      );
      expect(strip?.getAttribute("data-stale")).toBeNull();
      expect(strip?.textContent).not.toContain("Stale");
      expect(
        strip
          ?.querySelector('[data-testid="host-quick-check-tile-cpu"]')
          ?.getAttribute("aria-label"),
      ).toBe("CPU 24%");

      const bannerDot = container.querySelector("span.h-2.w-2.rounded-full");
      expect(bannerDot?.className).toContain("bg-emerald-500");
      expect(bannerDot?.className).not.toContain("bg-yellow-500");
      expect(bannerDot?.parentElement?.textContent).toContain(
        "Status: SSE Live Streaming",
      );
    }
  });
});
