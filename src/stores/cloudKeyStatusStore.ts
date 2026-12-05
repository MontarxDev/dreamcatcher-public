import { create } from "zustand";
import {
  cloudProviderKeyId,
} from "@/ai/connectionStatus";
import { hasSecretKey } from "@/ai/secrets";
import { useSettingsStore } from "@/stores/settingsStore";

type CloudKeyStatusState = {
  /** True only when `forProvider` is the provider this flag was measured for. */
  present: boolean;
  /** Provider id `present` belongs to. A Grok key must not count as OpenAI. */
  forProvider: string | null;
  /** Last known key presence per provider, so a switch can update before the network check. */
  byProvider: Record<string, boolean>;
  checking: boolean;
  lastCheckedAt?: string;
  /** Immediate present write (save/clear) so canUseAi updates without waiting. */
  setPresent: (present: boolean) => void;
  /** Immediate present=false (e.g. after clearAllSecrets) so canUseAi updates without waiting. */
  markAbsent: () => void;
  refresh: () => Promise<void>;
};

let refreshSeq = 0;

function stamp(present: boolean, forProvider: string, byProvider: Record<string, boolean>) {
  return {
    present,
    forProvider,
    byProvider: { ...byProvider, [forProvider]: present },
    lastCheckedAt: new Date().toISOString(),
  };
}

/** Key presence for the provider currently selected in Settings. */
export function selectedCloudKeyPresent(): boolean {
  const provider = useSettingsStore.getState().cloudProvider;
  const state = useCloudKeyStatusStore.getState();
  return state.byProvider[provider] === true;
}

/** React snapshot of {@link selectedCloudKeyPresent}. */
export function useSelectedCloudKeyPresent(): boolean {
  const provider = useSettingsStore((s) => s.cloudProvider);
  return useCloudKeyStatusStore((s) => s.byProvider[provider] === true);
}

/**
 * Call when the selected cloud provider changes so the status pill drops the
 * previous provider's "connected" state in the same turn.
 */
export function noteCloudProvider(provider: string): void {
  const cached = useCloudKeyStatusStore.getState().byProvider[provider] === true;
  useCloudKeyStatusStore.setState({
    forProvider: provider,
    present: cached,
  });
  void useCloudKeyStatusStore.getState().refresh();
}

export const useCloudKeyStatusStore = create<CloudKeyStatusState>((set, get) => ({
  present: false,
  forProvider: null,
  byProvider: {},
  checking: false,
  setPresent: (present) => {
    const forProvider = useSettingsStore.getState().cloudProvider;
    set(stamp(present, forProvider, get().byProvider));
  },
  markAbsent: () =>
    set({
      present: false,
      byProvider: {},
      lastCheckedAt: new Date().toISOString(),
    }),
  refresh: async () => {
    const seq = ++refreshSeq;
    const cloudProvider = useSettingsStore.getState().cloudProvider;
    set((s) => ({
      checking: true,
      forProvider: cloudProvider,
      present: s.byProvider[cloudProvider] === true,
    }));
    try {
      const present = await hasSecretKey(cloudProviderKeyId(cloudProvider));
      if (seq !== refreshSeq) return;
      set((s) => {
        const byProvider = { ...s.byProvider, [cloudProvider]: present };
        const current = useSettingsStore.getState().cloudProvider;
        return {
          checking: false,
          byProvider,
          forProvider: current,
          present: byProvider[current] === true,
          lastCheckedAt: new Date().toISOString(),
        };
      });
    } catch {
      if (seq !== refreshSeq) return;
      set((s) => {
        const byProvider = { ...s.byProvider, [cloudProvider]: false };
        const current = useSettingsStore.getState().cloudProvider;
        return {
          checking: false,
          byProvider,
          forProvider: current,
          present: byProvider[current] === true,
          lastCheckedAt: new Date().toISOString(),
        };
      });
    }
  },
}));
