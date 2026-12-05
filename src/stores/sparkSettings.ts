import { create } from "zustand";
import { persist } from "zustand/middleware";

export type SparkToolId = "describe" | "expand" | "brainstorm";

export type SparkSource = {
  text: string;
  /** Present only when a real editor range is known (to > from). */
  from?: number;
  to?: number;
};

export type DescribeSense =
  | "sight"
  | "smell"
  | "taste"
  | "sound"
  | "touch"
  | "metaphor";

export type DescribePresetId =
  | "five-senses"
  | "visual-only"
  | "emotional"
  | "sensory-action"
  | "related-words";

export const DESCRIBE_PRESETS: Array<{
  id: DescribePresetId;
  label: string;
  instruction: string;
}> = [
  {
    id: "five-senses",
    label: "5 Senses + Metaphor",
    instruction:
      "Describe using multiple senses plus a striking metaphor. Make it vivid and immersive.",
  },
  {
    id: "visual-only",
    label: "Visual Only",
    instruction: "Describe using sight only — light, color, shape, motion.",
  },
  {
    id: "emotional",
    label: "Emotional / Inner State",
    instruction:
      "Focus on emotional and inner state — feelings, thoughts, bodily tension — without naming emotions bluntly when possible.",
  },
  {
    id: "sensory-action",
    label: "Sensory + Action",
    instruction: "Blend sensory detail with physical action in the moment.",
  },
  {
    id: "related-words",
    label: "Related Words / Synonyms",
    instruction:
      "Suggest related words and synonyms with flavor notes — useful alternatives for the selected word or phrase.",
  },
];

export const EXPAND_PRESETS: Array<{
  id: string;
  label: string;
  instruction: string;
}> = [
  {
    id: "flesh-pacing",
    label: "Flesh out pacing",
    instruction: "Flesh out the pacing — expand beats so the moment breathes.",
  },
  {
    id: "add-dialogue",
    label: "Add dialogue",
    instruction: "Expand by adding natural dialogue that fits the scene.",
  },
  {
    id: "slow-scene",
    label: "Slow the scene",
    instruction: "Slow the scene with careful detail and lingering moments.",
  },
  {
    id: "sensory-detail",
    label: "Add sensory detail",
    instruction: "Expand with rich sensory detail grounded in the scene.",
  },
  {
    id: "heighten-tension",
    label: "Heighten tension",
    instruction: "Expand while heightening tension and stakes.",
  },
  {
    id: "next-beat",
    label: "Extend into next beat",
    instruction: "Extend the passage into the next natural story beat.",
  },
];

export type BrainstormCategoryId =
  | "dialogue"
  | "characters"
  | "world-building"
  | "plot-points"
  | "names"
  | "places"
  | "objects"
  | "descriptions"
  | "something-else";

export const BRAINSTORM_CATEGORIES: Array<{
  id: BrainstormCategoryId;
  label: string;
  prompt: string;
  wide?: boolean;
}> = [
  {
    id: "dialogue",
    label: "Dialogue",
    prompt:
      "Return one card: 1–3 quoted dialogue line(s) that fit the scene, plus a brief note on who speaks and the subtext.",
  },
  {
    id: "characters",
    label: "Characters",
    prompt:
      "Return one card: character name and role, then a 2–4 sentence hook (desire, wound, or contradiction) usable in the Story Bible.",
  },
  {
    id: "world-building",
    label: "World Building",
    prompt:
      "Return one card: a single world rule or cultural detail, then how it shows on the page in a concrete beat.",
  },
  {
    id: "plot-points",
    label: "Plot Points",
    prompt:
      "Return one card: the plot beat, who it hits, and why stakes rise — keep it specific to this story.",
  },
  {
    id: "names",
    label: "Names",
    prompt:
      "Return one card: a tight list of 8–12 names (people/places/things), each with a 3-word flavor tag.",
  },
  {
    id: "places",
    label: "Places",
    prompt:
      "Return one card: place name plus a sensory hook (sight/sound/smell/touch) that makes it usable in prose.",
  },
  {
    id: "objects",
    label: "Objects",
    prompt:
      "Return one card: one object or prop and its story meaning (why it matters to a character or the plot).",
  },
  {
    id: "descriptions",
    label: "Descriptions",
    prompt:
      "Return one card: a vivid image seed (2–5 sentences) ready to drop into prose — concrete, not abstract.",
  },
  {
    id: "something-else",
    label: "Something Else",
    prompt:
      "Return one card: an unexpected lateral idea tied to the context — useful, surprising, still canon-friendly.",
    wide: true,
  },
];

type SparkSettingsState = {
  describePreset: DescribePresetId;
  describeIntensity: number;
  describeSenses: Record<DescribeSense, boolean>;
  describeTags: string[];
  describeCardCount: number;
  expandPresetId: string;
  expandLength: number;
  expandKeepTone: boolean;
  expandCardCount: number;
  brainstormCategory: BrainstormCategoryId | null;
  brainstormCardCount: number;
  pendingSource: SparkSource | null;
  setDescribePreset: (id: DescribePresetId) => void;
  setDescribeIntensity: (n: number) => void;
  toggleDescribeSense: (sense: DescribeSense) => void;
  toggleDescribeTag: (tag: string) => void;
  setDescribeCardCount: (n: number) => void;
  setExpandPresetId: (id: string) => void;
  setExpandLength: (n: number) => void;
  setExpandKeepTone: (v: boolean) => void;
  setExpandCardCount: (n: number) => void;
  setBrainstormCategory: (id: BrainstormCategoryId | null) => void;
  setBrainstormCardCount: (n: number) => void;
  setPendingSource: (source: SparkSource | null) => void;
};

const DEFAULT_SENSES: Record<DescribeSense, boolean> = {
  sight: true,
  smell: true,
  taste: true,
  sound: true,
  touch: true,
  metaphor: true,
};

export const DESCRIBE_TAGS = ["Make it poetic", "Make it gritty"] as const;

export const useSparkSettings = create<SparkSettingsState>()(
  persist(
    (set) => ({
      describePreset: "five-senses",
      describeIntensity: 0.7,
      describeSenses: { ...DEFAULT_SENSES },
      describeTags: [],
      describeCardCount: 3,
      expandPresetId: "flesh-pacing",
      expandLength: 0.6,
      expandKeepTone: true,
      expandCardCount: 2,
      brainstormCategory: null,
      brainstormCardCount: 3,
      pendingSource: null,
      setDescribePreset: (id) => set({ describePreset: id }),
      setDescribeIntensity: (n) =>
        set({ describeIntensity: Math.min(1, Math.max(0, n)) }),
      toggleDescribeSense: (sense) =>
        set((state) => ({
          describeSenses: {
            ...state.describeSenses,
            [sense]: !state.describeSenses[sense],
          },
        })),
      toggleDescribeTag: (tag) =>
        set((state) => ({
          describeTags: state.describeTags.includes(tag)
            ? state.describeTags.filter((t) => t !== tag)
            : [...state.describeTags, tag],
        })),
      setDescribeCardCount: (n) =>
        set({ describeCardCount: Math.min(5, Math.max(1, n)) }),
      setExpandPresetId: (id) => set({ expandPresetId: id }),
      setExpandLength: (n) => set({ expandLength: Math.min(1, Math.max(0, n)) }),
      setExpandKeepTone: (v) => set({ expandKeepTone: v }),
      setExpandCardCount: (n) =>
        set({ expandCardCount: Math.min(5, Math.max(1, n)) }),
      setBrainstormCategory: (id) => set({ brainstormCategory: id }),
      setBrainstormCardCount: (n) =>
        set({ brainstormCardCount: Math.min(6, Math.max(1, n)) }),
      setPendingSource: (source) => set({ pendingSource: source }),
    }),
    {
      name: "dreamcatcher.spark-settings",
      partialize: (s) => ({
        describePreset: s.describePreset,
        describeIntensity: s.describeIntensity,
        describeSenses: s.describeSenses,
        describeTags: s.describeTags,
        describeCardCount: s.describeCardCount,
        expandPresetId: s.expandPresetId,
        expandLength: s.expandLength,
        expandKeepTone: s.expandKeepTone,
        expandCardCount: s.expandCardCount,
        brainstormCategory: s.brainstormCategory,
        brainstormCardCount: s.brainstormCardCount,
      }),
    },
  ),
);
