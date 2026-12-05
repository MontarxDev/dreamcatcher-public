import { beforeEach, describe, expect, it, vi } from "vitest";

const settings = vi.hoisted(() => ({ cloudProvider: "grok" }));

vi.mock("@/ai/secrets", () => ({
  hasSecretKey: vi.fn(),
}));

vi.mock("@/stores/settingsStore", () => ({
  useSettingsStore: {
    getState: () => ({ cloudProvider: settings.cloudProvider }),
    subscribe: vi.fn(),
  },
}));

import { hasSecretKey } from "@/ai/secrets";
import {
  noteCloudProvider,
  selectedCloudKeyPresent,
  useCloudKeyStatusStore,
} from "@/stores/cloudKeyStatusStore";

describe("cloudKeyStatusStore (ready-state honesty)", () => {
  beforeEach(() => {
    settings.cloudProvider = "grok";
    useCloudKeyStatusStore.setState({
      present: true,
      forProvider: "grok",
      byProvider: { grok: true },
      checking: false,
      lastCheckedAt: undefined,
    });
    vi.mocked(hasSecretKey).mockReset();
  });

  it("markAbsent immediately flips present=false (clear-keys ghost-ready fix)", () => {
    expect(useCloudKeyStatusStore.getState().present).toBe(true);
    useCloudKeyStatusStore.getState().markAbsent();
    expect(useCloudKeyStatusStore.getState().present).toBe(false);
    expect(useCloudKeyStatusStore.getState().lastCheckedAt).toBeTruthy();
  });

  it("setPresent writes known key presence without waiting on refresh", () => {
    useCloudKeyStatusStore.getState().setPresent(false);
    expect(useCloudKeyStatusStore.getState().present).toBe(false);
    useCloudKeyStatusStore.getState().setPresent(true);
    expect(useCloudKeyStatusStore.getState().present).toBe(true);
  });

  it("refresh sets present from hasSecretKey for selected provider", async () => {
    vi.mocked(hasSecretKey).mockResolvedValueOnce(true);
    await useCloudKeyStatusStore.getState().refresh();
    expect(hasSecretKey).toHaveBeenCalledWith("grok");
    expect(useCloudKeyStatusStore.getState().present).toBe(true);
    expect(useCloudKeyStatusStore.getState().checking).toBe(false);

    vi.mocked(hasSecretKey).mockResolvedValueOnce(false);
    await useCloudKeyStatusStore.getState().refresh();
    expect(useCloudKeyStatusStore.getState().present).toBe(false);
  });

  it("markAbsent stays false until refresh reconfirms a key", async () => {
    useCloudKeyStatusStore.getState().markAbsent();
    expect(useCloudKeyStatusStore.getState().present).toBe(false);

    // Simulate clearAllSecrets: store stays absent even if a stale refresh races
    // only if hasSecretKey returns false after clear.
    vi.mocked(hasSecretKey).mockResolvedValueOnce(false);
    await useCloudKeyStatusStore.getState().refresh();
    expect(useCloudKeyStatusStore.getState().present).toBe(false);
  });

  it("does not keep a Grok key as connected after the provider changes", async () => {
    vi.mocked(hasSecretKey).mockImplementation(async (id: string) => id === "grok");
    await useCloudKeyStatusStore.getState().refresh();
    expect(selectedCloudKeyPresent()).toBe(true);

    settings.cloudProvider = "openai";
    let releaseOpenAi: (value: boolean) => void = () => {};
    vi.mocked(hasSecretKey).mockImplementation(
      (id: string) =>
        new Promise<boolean>((resolve) => {
          if (id === "openai") releaseOpenAi = resolve;
          else resolve(id === "grok");
        }),
    );
    const pending = useCloudKeyStatusStore.getState().refresh();
    expect(useCloudKeyStatusStore.getState().forProvider).toBe("openai");
    expect(selectedCloudKeyPresent()).toBe(false);

    releaseOpenAi(true);
    await pending;
    expect(selectedCloudKeyPresent()).toBe(true);
    expect(hasSecretKey).toHaveBeenCalledWith("openai");
  });

  it("ignores a late refresh for the previous provider", async () => {
    let releaseGrok: (value: boolean) => void = () => {};
    vi.mocked(hasSecretKey).mockImplementation(
      (id: string) =>
        new Promise<boolean>((resolve) => {
          if (id === "grok") releaseGrok = resolve;
          else resolve(false);
        }),
    );
    const grokRefresh = useCloudKeyStatusStore.getState().refresh();

    settings.cloudProvider = "anthropic";
    vi.mocked(hasSecretKey).mockResolvedValue(false);
    await useCloudKeyStatusStore.getState().refresh();
    releaseGrok(true);
    await grokRefresh;

    expect(useCloudKeyStatusStore.getState().forProvider).toBe("anthropic");
    expect(useCloudKeyStatusStore.getState().present).toBe(false);
    expect(selectedCloudKeyPresent()).toBe(false);
  });
});

describe("noteCloudProvider (boot / rehydrate)", () => {
  it("kicks hasSecretKey for the active provider so cloud mode can go online", async () => {
    useCloudKeyStatusStore.setState({
      present: false,
      forProvider: null,
      byProvider: {},
      checking: false,
    });
    vi.mocked(hasSecretKey).mockResolvedValueOnce(true);
    noteCloudProvider("grok");
    await vi.waitFor(() => {
      expect(hasSecretKey).toHaveBeenCalledWith("grok");
      expect(selectedCloudKeyPresent()).toBe(true);
    });
  });
});
