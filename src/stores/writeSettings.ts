import { create } from "zustand";
import { persist } from "zustand/middleware";
import {
  WRITE_CARD_COUNT_DEFAULT,
  WRITE_CREATIVITY_DEFAULT,
  WRITE_CUSTOM_LENGTH_DEFAULT,
  WRITE_LOOKBACK_MAX,
  WRITE_LOOKBACK_MIN,
  WRITE_LOOKBACK_WORDS,
  clampCardCount,
  clampCreativity,
  clampCustomLength,
  resolveTargetWordCount,
} from "@/domain/tools/writeSettingsLogic";
import {
  closePeerOverlays,
  registerOverlayCloser,
} from "@/stores/overlayExclusive";

/** Re-export coherence lookback band for Write UI / callers (1500–2000, target 1800). */
export {
  WRITE_LOOKBACK_WORDS,
  WRITE_LOOKBACK_MIN,
  WRITE_LOOKBACK_MAX,
};

export type WriteMode = "auto" | "guided" | "toneShift";

export type WriteLengthPreset = 50 | 150 | 300 | "custom";

export type ProseModeId =
  | "muse-1.5"
  | "claude-sonnet-4.5"
  | "gpt-4o"
  | "experimental";

/** Frozen selection for Tone Shift · Restyle (ephemeral; not persisted). */
export type ToneRestyleSource = {
  text: string;
  from?: number;
  to?: number;
};

export const TONE_TAGS = [
  "Ominous",
  "Fantastical",
  "Fast-Paced",
  "Upbeat",
  "Authoritative",
  "Conflicted",
  "Romantic",
  "Sensual",
  "Sarcastic",
  "Hemingway-style",
  "Gothic",
] as const;

export type WriteSettingsState = {
  cardCount: number;
  lengthPreset: WriteLengthPreset;
  customLength: number;
  creativity: number;
  proseMode: ProseModeId;
  keyDetailsEnabled: boolean;
  keyDetails: string;
  useStoryBible: boolean;
  settingsOpen: boolean;
  guidedInstruction: string;
  selectedTones: string[];
  customTone: string;
  /**
   * Selection frozen when Tone panel opens (for Restyle after highlight dismisses).
   * Not persisted.
   */
  pendingToneSource: ToneRestyleSource | null;
  /** Which Write dropdown subpanel to show when opened */
  dropdownPanel: "menu" | "guided" | "tones";
  setCardCount: (n: number) => void;
  setLengthPreset: (p: WriteLengthPreset) => void;
  setCustomLength: (n: number) => void;
  setCreativity: (n: number) => void;
  setProseMode: (m: ProseModeId) => void;
  /** When true, switching prose mode may prefer a matching installed Ollama model. */
  proseModeAutoModel: boolean;
  setProseModeAutoModel: (v: boolean) => void;
  setKeyDetailsEnabled: (v: boolean) => void;
  setKeyDetails: (v: string) => void;
  setUseStoryBible: (v: boolean) => void;
  setSettingsOpen: (v: boolean) => void;
  setGuidedInstruction: (v: string) => void;
  toggleTone: (tone: string) => void;
  setCustomTone: (v: string) => void;
  setPendingToneSource: (source: ToneRestyleSource | null) => void;
  setDropdownPanel: (p: "menu" | "guided" | "tones") => void;
  targetWordCount: () => number;
};

export const useWriteSettings = create<WriteSettingsState>()(
  persist(
    (set, get) => ({
      cardCount: WRITE_CARD_COUNT_DEFAULT,
      lengthPreset: 150,
      customLength: WRITE_CUSTOM_LENGTH_DEFAULT,
      creativity: WRITE_CREATIVITY_DEFAULT,
      proseMode: "muse-1.5",
      keyDetailsEnabled: true,
      keyDetails: "",
      useStoryBible: true,
      settingsOpen: false,
      guidedInstruction: "",
      selectedTones: [],
      customTone: "",
      pendingToneSource: null,
      dropdownPanel: "menu",
      setCardCount: (n) => set({ cardCount: clampCardCount(n) }),
      setLengthPreset: (p) => set({ lengthPreset: p }),
      setCustomLength: (n) => set({ customLength: clampCustomLength(n) }),
      setCreativity: (n) => set({ creativity: clampCreativity(n) }),
      proseModeAutoModel: true,
      setProseMode: (m) => set({ proseMode: m }),
      setProseModeAutoModel: (v) => set({ proseModeAutoModel: v }),
      setKeyDetailsEnabled: (v) => set({ keyDetailsEnabled: v }),
      setKeyDetails: (v) => set({ keyDetails: v }),
      setUseStoryBible: (v) => set({ useStoryBible: v }),
      setSettingsOpen: (v) => {
        if (v) closePeerOverlays("writeSettings");
        set({ settingsOpen: v });
      },
      setGuidedInstruction: (v) => set({ guidedInstruction: v }),
      toggleTone: (tone) =>
        set((state) => ({
          selectedTones: state.selectedTones.includes(tone)
            ? state.selectedTones.filter((t) => t !== tone)
            : [...state.selectedTones, tone],
        })),
      setCustomTone: (v) => set({ customTone: v }),
      setPendingToneSource: (source) => set({ pendingToneSource: source }),
      setDropdownPanel: (p) => {
        if (get().dropdownPanel === p) return;
        set({ dropdownPanel: p });
      },
      targetWordCount: () => {
        const { lengthPreset, customLength } = get();
        return resolveTargetWordCount(lengthPreset, customLength);
      },
    }),
    {
      name: "dreamcatcher.write-settings",
      partialize: (s) => ({
        cardCount: s.cardCount,
        lengthPreset: s.lengthPreset,
        customLength: s.customLength,
        creativity: s.creativity,
        proseMode: s.proseMode,
        keyDetailsEnabled: s.keyDetailsEnabled,
        keyDetails: s.keyDetails,
        useStoryBible: s.useStoryBible,
        proseModeAutoModel: s.proseModeAutoModel,
      }),
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<WriteSettingsState>;
        return {
          ...current,
          ...p,
          cardCount: clampCardCount(
            p.cardCount ?? current.cardCount,
          ),
          customLength: clampCustomLength(
            p.customLength ?? current.customLength,
          ),
          creativity: clampCreativity(
            p.creativity ?? current.creativity,
          ),
          // Ephemeral — never restore from storage
          pendingToneSource: null,
          settingsOpen: false,
          guidedInstruction: current.guidedInstruction,
          selectedTones: current.selectedTones,
          customTone: current.customTone,
          dropdownPanel: "menu",
        };
      },
    },
  ),
);

registerOverlayCloser("writeSettings", () =>
  useWriteSettings.getState().setSettingsOpen(false),
);

/**
 * Prose Mode craft/quality profiles (Q7 / prose-mode-honesty).
 * Internal ids are stable persistence keys (legacy older names);
 * **labels** shown in UI are honest craft names — not cloud model SKUs.
 * Selecting a mode injects prompt craft guidance only; it does not switch
 * a hosted model suite. Optional local Ollama prefer is separate (proseModeModels).
 */
export const PROSE_MODES: Array<{
  id: ProseModeId;
  label: string;
  bars: { creativity: number; instruction: number; unfiltered: number };
}> = [
  {
    id: "muse-1.5",
    label: "Literary",
    bars: { creativity: 0.8, instruction: 0.7, unfiltered: 0.6 },
  },
  {
    id: "claude-sonnet-4.5",
    label: "Commercial Excellent",
    bars: { creativity: 0.7, instruction: 0.95, unfiltered: 0.4 },
  },
  {
    id: "gpt-4o",
    label: "Clear & Direct",
    bars: { creativity: 0.75, instruction: 0.9, unfiltered: 0.5 },
  },
  {
    id: "experimental",
    label: "Experimental",
    bars: { creativity: 0.95, instruction: 0.5, unfiltered: 0.9 },
  },
];
