import { create } from "zustand";

/**
 * The AI menu (top bar) asks the Settings → AI & Models hub to scroll into
 * view ("setup") or to run its model test right away ("test").
 */
export type AiSetupRequest = { kind: "setup" | "test"; at: number };

type AiSetupFocusState = {
  request: AiSetupRequest | null;
  ask: (kind: AiSetupRequest["kind"]) => void;
  clear: () => void;
};

export const useAiSetupFocusStore = create<AiSetupFocusState>((set) => ({
  request: null,
  ask: (kind) => set({ request: { kind, at: Date.now() } }),
  clear: () => set({ request: null }),
}));
