import { create } from "zustand";
import { persist } from "zustand/middleware";

export type RewriteLengthMode = "same" | "shorter" | "longer";

export type BuiltinRewritePresetId =
  | "rephrase"
  | "shorter"
  | "show-not-tell"
  | "more-inner-conflict"
  | "more-intense"
  | "change-tone-pov"
  | "author-style";

export type RewritePreset = {
  id: string;
  label: string;
  instruction: string;
  builtin?: boolean;
};

/**
 * Rewrite = same length, new wording. Anything that makes a passage longer
 * (Longer, More Descriptive, Add Dialogue, Sensory Focus) lives in Expand
 * only (tester round: the two menus overlapped).
 */
export const REMOVED_REWRITE_PRESET_IDS = ["longer", "more-descriptive", "add-dialogue", "sensory-focus"];

export const BUILTIN_REWRITE_PRESETS: RewritePreset[] = [
  {
    id: "rephrase",
    label: "Rephrase",
    instruction: "Rephrase the passage while preserving meaning and voice.",
    builtin: true,
  },
  {
    id: "shorter",
    label: "Shorter",
    instruction: "Make the passage shorter and tighter without losing key meaning.",
    builtin: true,
  },
  {
    id: "show-not-tell",
    label: "Show, not Tell",
    instruction:
      "Convert telling into showing — dramatize through action, sensory detail, and dialogue instead of summarizing.",
    builtin: true,
  },
  {
    id: "more-inner-conflict",
    label: "More Inner Conflict",
    instruction: "Heighten internal conflict, doubt, and contradictory desires.",
    builtin: true,
  },
  {
    id: "more-intense",
    label: "More Intense / Emotional",
    instruction: "Intensify emotion and stakes without melodrama.",
    builtin: true,
  },
  {
    id: "change-tone-pov",
    label: "Change Tone / POV",
    instruction: "Shift tone and/or point of view as appropriate for the scene.",
    builtin: true,
  },
  {
    id: "author-style",
    label: "Author Style",
    instruction:
      "Rewrite in a distinctive literary style (Hemingway-like, Gothic, or Romantic as fits the passage).",
    builtin: true,
  },
];

export const REWRITE_TONE_TAGS = [
  "Darker",
  "Lighter",
  "Formal",
  "Casual",
  "Urgent",
  "Intimate",
] as const;

export type RewriteSource = {
  text: string;
  /** Present only when a real editor range is known (to > from). */
  from?: number;
  to?: number;
};

type RewriteSettingsState = {
  cardCount: number;
  lengthMode: RewriteLengthMode;
  keepOriginalStyle: boolean;
  toneTags: string[];
  customDraft: string;
  customPresets: RewritePreset[];
  lastPresetId: string;
  /** Captured selection when opening Rewrite */
  pendingSource: RewriteSource | null;
  setCardCount: (n: number) => void;
  setLengthMode: (m: RewriteLengthMode) => void;
  setKeepOriginalStyle: (v: boolean) => void;
  toggleToneTag: (tag: string) => void;
  setCustomDraft: (v: string) => void;
  addCustomPreset: (label: string, instruction: string) => string;
  removeCustomPreset: (id: string) => void;
  setLastPresetId: (id: string) => void;
  setPendingSource: (source: RewriteSource | null) => void;
  allPresets: () => RewritePreset[];
};

export const useRewriteSettings = create<RewriteSettingsState>()(
  persist(
    (set, get) => ({
      cardCount: 3,
      lengthMode: "same",
      keepOriginalStyle: true,
      toneTags: [],
      customDraft: "",
      customPresets: [],
      lastPresetId: "rephrase",
      pendingSource: null,
      setCardCount: (n) => set({ cardCount: Math.min(5, Math.max(1, n)) }),
      setLengthMode: (m) => set({ lengthMode: m }),
      setKeepOriginalStyle: (v) => set({ keepOriginalStyle: v }),
      toggleToneTag: (tag) =>
        set((state) => ({
          toneTags: state.toneTags.includes(tag)
            ? state.toneTags.filter((t) => t !== tag)
            : [...state.toneTags, tag],
        })),
      setCustomDraft: (v) => set({ customDraft: v }),
      addCustomPreset: (label, instruction) => {
        const id = `custom:${crypto.randomUUID()}`;
        const preset: RewritePreset = {
          id,
          label: label.trim() || "Custom",
          instruction: instruction.trim(),
        };
        set((state) => ({
          customPresets: [...state.customPresets, preset],
          lastPresetId: id,
        }));
        return id;
      },
      removeCustomPreset: (id) =>
        set((state) => ({
          customPresets: state.customPresets.filter((p) => p.id !== id),
        })),
      setLastPresetId: (id) => set({ lastPresetId: id }),
      setPendingSource: (source) => set({ pendingSource: source }),
      allPresets: () => [...BUILTIN_REWRITE_PRESETS, ...get().customPresets],
    }),
    {
      name: "dreamcatcher.rewrite-settings",
      // Older saves may point at a preset / length that moved to Expand.
      merge: (persisted, current) => {
        const p = { ...current, ...(persisted as Partial<RewriteSettingsState>) };
        if (REMOVED_REWRITE_PRESET_IDS.includes(p.lastPresetId)) p.lastPresetId = "rephrase";
        if ((p.lengthMode as string) === "longer") p.lengthMode = "same";
        return p;
      },
      partialize: (s) => ({
        cardCount: s.cardCount,
        lengthMode: s.lengthMode,
        keepOriginalStyle: s.keepOriginalStyle,
        toneTags: s.toneTags,
        customPresets: s.customPresets,
        lastPresetId: s.lastPresetId,
      }),
    },
  ),
);
