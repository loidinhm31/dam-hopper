import "@/index.css";
import "@/os/os.css";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { page } from "vitest/browser";
import type {
  ApiClient,
  GlobalConfig,
  HostMetrics,
  HostResourceSnapshotV1,
  IdleSuspendStatusV1,
} from "@/api/client.js";
import {
  __setConnectionSnapshotForTests,
  resetConnections,
} from "@/api/connections.js";
import { profileQueryKey } from "@/api/query-client.js";
import {
  saveProfiles,
  setActiveProfile,
  type ServerProfile,
} from "@/api/server-config.js";
import type { Transport } from "@/api/transport.js";
import { useHostResourceAlertPresentationStore } from "@/hooks/use-host-resource-alert-presentation.js";
import { MonitorTray } from "@/os/MonitorTray.js";
import { TopBar } from "@/os/TopBar.js";
import { createDefaultOsSession } from "@/os/window-ops.js";
import { useWindowStore } from "@/os/window-store.js";
import { useCognitoModeStore } from "@/stores/cognito-mode.js";

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const PROFILE: ServerProfile = {
  id: "profile-narrow-test",
  name: "Primary Host",
  url: "http://127.0.0.1:4801",
  authType: "none",
  createdAt: 1,
  autoConnect: true,
};

const OWNER = { profileId: PROFILE.id, generation: 1 } as const;

const availability = { state: "available", sampledAt: 1 } as const;

function createNormalMetrics(): HostMetrics {
  return {
    ...createAllAlertMetrics(),
    cpu: { usagePercent: 24, logicalCoreCount: 8 },
    memory: {
      totalBytes: 16_000_000_000,
      usedBytes: 7_680_000_000,
      availableBytes: 8_320_000_000,
      usagePercent: 48,
    },
    disks: [
      {
        name: "nvme0n1p1",
        mountPoint: "/",
        totalBytes: 1_000_000,
        availableBytes: 300_000,
        usedBytes: 700_000,
        usagePercent: 70,
      },
      {
        name: "nvme1n1p1",
        mountPoint: "/data",
        totalBytes: 2_000_000,
        availableBytes: 1_200_000,
        usedBytes: 800_000,
        usagePercent: 40,
      },
    ],
    temperatures: [{ label: "Package id 0", celsius: 55, source: "coretemp" }],
  };
}

function createNormalSnapshot(): HostResourceSnapshotV1 {
  return {
    schemaVersion: 1,
    sampleId: "sample-normal",
    sampledAt: Date.now(),
    host: { hostname: "hopper-prod", osName: "Linux" },
    capabilities: { linuxDeepMetrics: availability },
    memory: {
      totalBytes: 1_000,
      availableBytes: 520,
      availability,
    },
    battery: {
      count: 1,
      capacityPercent: 88,
      status: "discharging",
      availability,
    },
    pressure: { memory: { availability } },
    cgroups: [],
  };
}

function createAllAlertMetrics(): HostMetrics {
  return {
    sampledAt: Date.now(),
    hostname: "hopper-prod",
    osName: "Linux",
    uptimeSeconds: 1234,
    cpu: { usagePercent: 96, logicalCoreCount: 8 },
    memory: {
      totalBytes: 16_000_000_000,
      usedBytes: 14_720_000_000,
      availableBytes: 1_280_000_000,
      usagePercent: 92,
    },
    disk: {
      name: "nvme0n1p1",
      mountPoint: "/",
      totalBytes: 1_000_000,
      availableBytes: 300_000,
      usedBytes: 700_000,
      usagePercent: 70,
    },
    disks: [
      {
        name: "nvme0n1p1",
        mountPoint: "/",
        totalBytes: 1_000_000,
        availableBytes: 300_000,
        usedBytes: 700_000,
        usagePercent: 70,
      },
      {
        name: "nvme1n1p1",
        mountPoint: "/data",
        totalBytes: 2_000_000,
        availableBytes: 60_000,
        usedBytes: 1_940_000,
        usagePercent: 97,
      },
    ],
    temperatures: [{ label: "Package id 0", celsius: 88, source: "coretemp" }],
  };
}

function createAllAlertSnapshot(): HostResourceSnapshotV1 {
  return {
    schemaVersion: 1,
    sampleId: "sample-all-alert",
    sampledAt: Date.now(),
    host: { hostname: "hopper-prod", osName: "Linux" },
    capabilities: { linuxDeepMetrics: availability },
    memory: {
      totalBytes: 1_000,
      availableBytes: 80,
      availability,
    },
    battery: {
      count: 1,
      capacityPercent: 15,
      status: "charging",
      availability,
    },
    pressure: { memory: { availability } },
    cgroups: [],
    alert: {
      incidentId: "inc-critical-1",
      state: "memoryPressure",
      severity: "critical",
      updatedAt: Date.now(),
      durationSeconds: 45,
      scope: "host",
      confidence: "high",
      threshold: "available<10%",
      evidence: { cgroupOomDelta: false },
      nextAction: "Inspect workload",
    },
  };
}

function createArmedIdleStatus(): IdleSuspendStatusV1 {
  return {
    schemaVersion: 1,
    enabled: true,
    state: "armed",
    configPath: "/etc/dam-hopper/dam-hopper.toml",
    thresholds: {
      idleTimeoutSeconds: 600,
      cpuPercentThreshold: 5,
      diskIoBytesPerSecThreshold: 1024,
      networkBytesPerSecThreshold: 1024,
      sshGraceSeconds: 30,
      ptyGraceSeconds: 30,
      cooldownSeconds: 60,
    },
    signals: {
      cpuIdle: true,
      diskIdle: true,
      networkIdle: true,
      noActiveSsh: true,
      noActivePty: true,
    },
    helperConnected: true,
    canForceSuspend: true,
  };
}

function createMockTransport(): Transport {
  return {
    request: vi.fn().mockResolvedValue([]),
    invoke: vi.fn().mockResolvedValue({}),
    terminalWrite: vi.fn(),
    terminalResize: vi.fn(),
    terminalAttach: vi.fn().mockReturnValue(true),
    onTerminalData: vi.fn().mockReturnValue(() => {}),
    onTerminalBuffer: vi.fn().mockReturnValue(() => {}),
    onTerminalExit: vi.fn().mockReturnValue(() => {}),
    onTerminalLifecycle: vi.fn().mockReturnValue(() => {}),
    onProcessRestarted: vi.fn().mockReturnValue(() => {}),
    onEvent: vi.fn().mockReturnValue(() => {}),
    onStatusChange: vi.fn().mockReturnValue(() => {}),
    fsSubscribeTree: vi.fn().mockResolvedValue({ sub_id: 1 }),
    fsUnsubscribeTree: vi.fn().mockResolvedValue(undefined),
    onFsEvent: vi.fn().mockReturnValue(() => {}),
  } as unknown as Transport;
}

function assertElementVisibleWithoutClipping(
  el: Element | null,
  bounds: DOMRect,
  label: string,
) {
  expect(el, `${label} should exist`).not.toBeNull();
  const style = getComputedStyle(el!);
  expect(style.display, `${label} display`).not.toBe("none");
  expect(style.visibility, `${label} visibility`).not.toBe("hidden");
  const rect = el!.getBoundingClientRect();
  expect(rect.width, `${label} width`).toBeGreaterThan(0);
  expect(rect.height, `${label} height`).toBeGreaterThan(0);
  expect(rect.left, `${label} left inside bounds`).toBeGreaterThanOrEqual(
    bounds.left - 0.5,
  );
  expect(rect.right, `${label} right inside bounds`).toBeLessThanOrEqual(
    bounds.right + 0.5,
  );
}

// Phone widths use a stand-in header: the real TopBar already pushes the tray
// off screen below ~900px, independently of the tray itself.
describe("MonitorTray narrow and desktop layout in Chromium", () => {
  let root: Root | null = null;
  let container: HTMLDivElement | null = null;
  let queryClient: QueryClient;

  beforeEach(() => {
    localStorage.clear();
    resetConnections();
    useCognitoModeStore.getState().reset();
    useHostResourceAlertPresentationStore.getState().reset();
    saveProfiles([PROFILE]);
    setActiveProfile(PROFILE.id);
    useWindowStore
      .getState()
      .setSession(createDefaultOsSession("desk-1", "Main"));

    const metrics = createAllAlertMetrics();
    const snapshot = createAllAlertSnapshot();
    const idleStatus = createArmedIdleStatus();
    const globalConfig: GlobalConfig = {
      ui: { hostResourcePinnedMount: "/data" },
    };

    const api = {
      system: {
        metrics: vi.fn().mockResolvedValue(metrics),
        resourceSnapshot: vi.fn().mockResolvedValue(snapshot),
        idleSuspendStatus: vi.fn().mockResolvedValue(idleStatus),
        hostResourceAlerts: vi.fn().mockResolvedValue([]),
      },
      globalConfig: {
        get: vi.fn().mockResolvedValue(globalConfig),
      },
    } as unknown as ApiClient;

    __setConnectionSnapshotForTests(PROFILE.id, {
      profile: PROFILE,
      serverUrl: PROFILE.url,
      owner: OWNER,
      status: "connected",
      intent: true,
      transport: createMockTransport(),
      api,
      mfaState: "none",
      sessionTtl: null,
    });

    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false, staleTime: Infinity },
      },
    });
    queryClient.setQueryData(
      profileQueryKey(OWNER, "system", "metrics"),
      metrics,
    );
    queryClient.setQueryData(
      profileQueryKey(OWNER, "system", "resource-snapshot"),
      snapshot,
    );
    queryClient.setQueryData(
      profileQueryKey(OWNER, "system", "idle-suspend", "v1", "status"),
      idleStatus,
    );
    queryClient.setQueryData(
      profileQueryKey(OWNER, "global-config"),
      globalConfig,
    );

    useHostResourceAlertPresentationStore
      .getState()
      .recordSnapshotAlerts(snapshot.alert!, [], PROFILE.id);

    container = document.createElement("div");
    container.style.width = "100%";
    container.style.minHeight = "120px";
    container.style.background = "var(--color-background)";
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    if (root) {
      await act(async () => {
        root?.unmount();
      });
      root = null;
    }
    container?.remove();
    container = null;
    queryClient.clear();
    saveProfiles([]);
    resetConnections();
    useHostResourceAlertPresentationStore.getState().reset();
    localStorage.clear();
  });

  async function renderAndVerify(
    width: number,
    options: { useRealTopBar: boolean },
  ) {
    await page.viewport(width, 800);
    await act(async () => {
      root?.render(
        <QueryClientProvider client={queryClient}>
          {options.useRealTopBar ? (
            <TopBar />
          ) : (
            <header
              role="banner"
              className="flex items-center justify-between gap-2 px-3 h-[var(--os-topbar-height)] border-b border-[var(--color-border)] bg-[var(--color-surface)] text-xs z-50 select-none"
            >
              <span
                className="font-bold tracking-wider text-[var(--color-primary)] font-mono text-[11px] shrink-0"
                title="DamHopper Operating System"
              >
                DH//OS
              </span>
              <MonitorTray />
            </header>
          )}
        </QueryClientProvider>,
      );
    });

    // Wait for async effects & fonts/layout to settle.
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 60));
    });

    const topBar = container?.querySelector<HTMLElement>(
      'header[role="banner"]',
    );
    expect(topBar).not.toBeNull();
    const topBarRect = topBar!.getBoundingClientRect();
    expect(topBarRect.height).toBeGreaterThanOrEqual(34);
    expect(topBarRect.height).toBeLessThanOrEqual(40);
    expect(topBar!.scrollWidth).toBeLessThanOrEqual(topBar!.clientWidth);
    expect(topBarRect.right).toBeLessThanOrEqual(width + 0.5);

    const tray = container?.querySelector<HTMLElement>(
      '[data-testid="os-monitor-tray"]',
    );
    expect(tray).not.toBeNull();
    const pill = tray?.querySelector<HTMLButtonElement>("button:last-child");
    expect(pill).not.toBeNull();

    const pillRect = pill!.getBoundingClientRect();
    expect(pill!.scrollWidth).toBeLessThanOrEqual(pill!.clientWidth);
    expect(pillRect.right).toBeLessThanOrEqual(topBarRect.right + 0.5);
    expect(pillRect.left).toBeGreaterThanOrEqual(topBarRect.left - 0.5);

    // Alert dot, idle moon, charging bolt, and all 5 alerting meters visible inside pill
    assertElementVisibleWithoutClipping(
      tray?.querySelector('button[aria-label^="System Alert:"]') ?? null,
      topBarRect,
      "alert button",
    );
    assertElementVisibleWithoutClipping(
      pill?.querySelector('[aria-label="Host idle suspend armed"]') ?? null,
      pillRect,
      "idle moon",
    );

    const expectedMeters: Array<[string, string]> = [
      ["cpu", "C96%"],
      ["memory", "M92%"],
      ["temperature", "T88°C"],
      ["storage", "D97%"],
      ["battery", "B⚡15%"],
    ];
    for (const [metricId, expectedText] of expectedMeters) {
      const meter = pill?.querySelector(`[data-metric="${metricId}"]`) ?? null;
      expect(meter?.textContent).toBe(expectedText);
      assertElementVisibleWithoutClipping(
        meter,
        pillRect,
        `${metricId} meter at ${width}px`,
      );
    }
    assertElementVisibleWithoutClipping(
      pill?.querySelector('[data-metric="battery"] [data-charging="true"]') ??
        null,
      pillRect,
      "charging bolt",
    );
  }

  it("fits all 5 alerting meters, charging bolt, idle moon, and alert button at 320px in a stand-in header without overflow", async () => {
    await renderAndVerify(320, {
      useRealTopBar: false,
    });
  });

  it("fits all 5 alerting meters, charging bolt, idle moon, and alert button at 360px in a stand-in header without overflow", async () => {
    await renderAndVerify(360, {
      useRealTopBar: false,
    });
  });

  it("fits all 5 alerting meters, charging bolt, idle moon, and alert button at 375px in a stand-in header without overflow", async () => {
    await renderAndVerify(375, {
      useRealTopBar: false,
    });
  });

  it("renders MonitorTray inside the full TopBar at 1280px without overflow", async () => {
    await renderAndVerify(1280, {
      useRealTopBar: true,
    });
  });

  it("renders MonitorTray inside the full TopBar at 960px with normal metrics, hiding normal TEMP/DISK and keeping topbar-lock-button in viewport", async () => {
    const normalMetrics = createNormalMetrics();
    const normalSnapshot = createNormalSnapshot();
    const normalIdleStatus: IdleSuspendStatusV1 = {
      ...createArmedIdleStatus(),
      state: "normal",
    };

    useHostResourceAlertPresentationStore.getState().reset();
    queryClient.setQueryData(
      profileQueryKey(OWNER, "system", "metrics"),
      normalMetrics,
    );
    queryClient.setQueryData(
      profileQueryKey(OWNER, "system", "resource-snapshot"),
      normalSnapshot,
    );
    queryClient.setQueryData(
      profileQueryKey(OWNER, "system", "idle-suspend", "v1", "status"),
      normalIdleStatus,
    );

    await page.viewport(960, 800);
    await act(async () => {
      root?.render(
        <QueryClientProvider client={queryClient}>
          <TopBar />
        </QueryClientProvider>,
      );
    });

    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 60));
    });

    const topBar = container?.querySelector<HTMLElement>(
      'header[role="banner"]',
    );
    expect(topBar).not.toBeNull();
    const topBarRect = topBar!.getBoundingClientRect();
    expect(topBarRect.height).toBeGreaterThanOrEqual(34);
    expect(topBarRect.height).toBeLessThanOrEqual(40);
    expect(topBar!.scrollWidth).toBeLessThanOrEqual(topBar!.clientWidth);
    expect(topBarRect.right).toBeLessThanOrEqual(960 + 0.5);

    const tray = container?.querySelector<HTMLElement>(
      '[data-testid="os-monitor-tray"]',
    );
    expect(tray).not.toBeNull();
    expect(
      tray?.querySelector('button[aria-label^="System Alert:"]'),
    ).toBeNull();

    const pill = tray?.querySelector<HTMLButtonElement>("button:last-child");
    expect(pill).not.toBeNull();
    expect(
      pill?.querySelector('[aria-label="Host idle suspend armed"]'),
    ).toBeNull();

    const pillRect = pill!.getBoundingClientRect();
    expect(pill!.scrollWidth).toBeLessThanOrEqual(pill!.clientWidth);
    expect(pillRect.right).toBeLessThanOrEqual(topBarRect.right + 0.5);
    expect(pillRect.left).toBeGreaterThanOrEqual(topBarRect.left - 0.5);

    for (const [metricId, expectedText] of [
      ["cpu", "C24%"],
      ["memory", "M48%"],
      ["battery", "B88%"],
    ] as const) {
      const meter = pill?.querySelector(`[data-metric="${metricId}"]`) ?? null;
      expect(meter?.textContent).toBe(expectedText);
      assertElementVisibleWithoutClipping(
        meter,
        pillRect,
        `${metricId} meter at 960px`,
      );
    }

    for (const collapsedId of ["temperature", "storage"] as const) {
      const meter =
        pill?.querySelector(`[data-metric="${collapsedId}"]`) ?? null;
      expect(meter).not.toBeNull();
      expect(meter?.getAttribute("data-tone")).toBe("normal");
      expect(getComputedStyle(meter!).display).toBe("none");
    }

    const lockButton = container?.querySelector<HTMLElement>(
      '[data-testid="topbar-lock-button"]',
    );
    assertElementVisibleWithoutClipping(
      lockButton ?? null,
      topBarRect,
      "topbar-lock-button at 960px",
    );
    const lockRect = lockButton!.getBoundingClientRect();
    expect(lockRect.left).toBeGreaterThanOrEqual(0);
    expect(lockRect.right).toBeLessThanOrEqual(960 + 0.5);
    expect(lockRect.top).toBeGreaterThanOrEqual(0);
    expect(lockRect.bottom).toBeLessThanOrEqual(800 + 0.5);
  });
});
