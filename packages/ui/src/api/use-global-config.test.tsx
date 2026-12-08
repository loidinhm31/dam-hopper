// @vitest-environment jsdom

import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ApiClient, GlobalConfig } from "./client.js";
import {
  __setConnectionSnapshotForTests,
  resetConnections,
} from "./connections.js";
import type { ConnectionRef } from "./ownership.js";
import { useGlobalConfig } from "./queries.js";
import type { Transport } from "./transport.js";

declare global {
  var IS_REACT_ACT_ENVIRONMENT: boolean | undefined;
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

describe("useGlobalConfig", () => {
  const owner: ConnectionRef = { profileId: "profile-1", generation: 2 };
  let queryClient: QueryClient;
  let container: HTMLDivElement;
  let root: Root;
  let getGlobalConfigMock: ReturnType<
    typeof vi.fn<() => Promise<GlobalConfig>>
  >;

  beforeEach(() => {
    resetConnections();
    queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false, gcTime: 0 } },
    });
    getGlobalConfigMock = vi
      .fn<() => Promise<GlobalConfig>>()
      .mockResolvedValue({
        ui: { hostResourcePinnedMount: "/data" },
      });

    __setConnectionSnapshotForTests(owner.profileId, {
      profile: {
        id: owner.profileId,
        name: "Host 1",
        url: "http://127.0.0.1:4801",
      },
      serverUrl: "http://127.0.0.1:4801",
      owner,
      status: "connected",
      intent: true,
      transport: {} as unknown as Transport,
      api: {
        globalConfig: {
          get: getGlobalConfigMock,
        },
      } as unknown as ApiClient,
      mfaState: "none",
      sessionTtl: null,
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
    resetConnections();
    vi.restoreAllMocks();
  });

  function Harness({ enabled }: { enabled?: boolean }) {
    const query = useGlobalConfig(
      owner,
      enabled === undefined ? undefined : { enabled },
    );
    return (
      <output
        data-testid="global-config-state"
        data-fetch-status={query.fetchStatus}
        data-pinned-mount={query.data?.ui?.hostResourcePinnedMount ?? ""}
      />
    );
  }

  it("performs no request when enabled is false", async () => {
    await act(async () => {
      root.render(
        <QueryClientProvider client={queryClient}>
          <Harness enabled={false} />
        </QueryClientProvider>,
      );
    });

    expect(getGlobalConfigMock).not.toHaveBeenCalled();
    const state = container.querySelector(
      '[data-testid="global-config-state"]',
    );
    expect(state?.getAttribute("data-fetch-status")).toBe("idle");
    expect(state?.getAttribute("data-pinned-mount")).toBe("");
  });

  it("fetches global config by default when enabled is omitted", async () => {
    await act(async () => {
      root.render(
        <QueryClientProvider client={queryClient}>
          <Harness />
        </QueryClientProvider>,
      );
    });

    const state = container.querySelector(
      '[data-testid="global-config-state"]',
    );
    // TanStack Query delivers results on a later task, so wait for them.
    await act(async () => {
      await vi.waitFor(() =>
        expect(state?.getAttribute("data-pinned-mount")).toBe("/data"),
      );
    });

    expect(getGlobalConfigMock).toHaveBeenCalledTimes(1);
    expect(state?.getAttribute("data-fetch-status")).toBe("idle");
  });
});
