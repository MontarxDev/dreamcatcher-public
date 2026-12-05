import {
  formatOverlapDescription,
  type FirstClassToolOverlap,
} from "@/domain/storyTools/storyToolOverlap";
import { SPOKEN_DRAFT_HINT } from "@/domain/prompts/spokenDraftHint";

export type StoryToolCategory = "Writing" | "Editing" | "Brainstorm" | "Utility";

export type StoryToolDef = {
  id: string;
  name: string;
  description: string;
  category: StoryToolCategory;
  icon: string;
  promptTemplate: string;
  /** When true, show as toolbar button */
  pinned?: boolean;
  favorite?: boolean;
  /** Optional generation budget override (keeps title lists / short replies cheap). */
  maxTokens?: number;
  /**
   * When set, this curated tool approximates a first-class tool.
   * Description should use "Like {tool} — …" (see storyToolOverlap helpers).
   * Labels only — tools are never deleted for overlapping.
   */
  overlapsTool?: FirstClassToolOverlap;
};

/**
 * Prompt templates use {{selection}} and {{bible}} placeholders.
 * Story Tools are a fixed, developer-shipped catalog (code-only) — the app
 * never authors, imports, or persists arbitrary prompt templates from a user
 * or an archive. Only ids from this list resolve via runStoryTool(id).
 */
export const BUILTIN_STORY_TOOLS: StoryToolDef[] = [
  {
    id: "beta-reader",
    name: "Simulate Beta Reader",
    description: formatOverlapDescription(
      "Feedback",
      "alternate voice (likes, confusions, one suggestion)",
    ),
    category: "Editing",
    icon: "Eye",
    promptTemplate:
      "You are a thoughtful beta reader. React to this passage with likes, confusions, and one suggestion.\n\nPassage:\n{{selection}}\n\n{{bible}}",
    overlapsTool: "Feedback",
  },
  {
    id: "talk-character",
    name: "Talk to Character",
    description: "Interview a character in their voice.",
    category: "Brainstorm",
    icon: "MessageCircle",
    maxTokens: 280,
    promptTemplate:
      "Speak as one Story Bible character in first person.\n" +
      "If multiple cast members appear, pick the one most mentioned in the selection; otherwise the most relevant Bible character.\n" +
      "Line 1: state the character name only.\n" +
      "Then stay in voice for ~120–200 words. No OOC commentary.\n\n" +
      "Context:\n{{selection}}\n\n{{bible}}",
  },
  {
    id: "to-screenplay",
    name: "Novel to Screenplay",
    description: "Convert prose into screenplay format.",
    category: "Writing",
    icon: "Clapperboard",
    promptTemplate:
      "Convert this prose into screenplay format (sluglines, action, dialogue).\n\n{{selection}}\n\n{{bible}}",
  },
  {
    id: "plot-holes",
    name: "Find Plot Holes",
    description: formatOverlapDescription(
      "Continuity",
      "plot holes & weak motivations (not a full Coach digest)",
    ),
    category: "Editing",
    icon: "ScanSearch",
    promptTemplate:
      "Find plot holes, continuity issues, and weak motivations in this material.\n\n{{selection}}\n\n{{bible}}",
    overlapsTool: "Continuity",
  },
  {
    id: "character-poem",
    name: "Poem in Character Voice",
    description: "Write a short poem as the character would.",
    category: "Writing",
    icon: "Feather",
    promptTemplate:
      "Write a short poem in the voice of a relevant Story Bible character about this moment.\n\n{{selection}}\n\n{{bible}}",
  },
  {
    id: "reader-reaction",
    name: "Simulate Reader Reaction",
    description: formatOverlapDescription(
      "Feedback",
      "emotional beat-by-beat audience reaction",
    ),
    category: "Editing",
    icon: "Heart",
    promptTemplate:
      "Simulate a reader's emotional reaction beat by beat.\n\n{{selection}}\n\n{{bible}}",
    overlapsTool: "Feedback",
  },
  {
    id: "raise-stakes",
    name: "Raise the Stakes",
    description: "Suggest ways to increase tension.",
    category: "Brainstorm",
    icon: "Zap",
    promptTemplate:
      "Suggest 5 concrete ways to raise the stakes in this scene without breaking canon.\n" +
      SPOKEN_DRAFT_HINT +
      "\n\n{{selection}}\n\n{{bible}}",
  },
  {
    id: "chapter-summary",
    name: "Chapter Summary",
    description: formatOverlapDescription(
      "Shrink Ray",
      "clean synopsis prose (not numbered beats)",
    ),
    category: "Utility",
    icon: "FileText",
    promptTemplate:
      "Summarize this chapter/passage into a tight synopsis (5–8 sentences).\n\n{{selection}}\n\n{{bible}}",
    overlapsTool: "Shrink Ray",
  },
  {
    id: "inner-monologue",
    name: "Inner Monologue",
    description: formatOverlapDescription(
      "Rewrite",
      "add POV interiority while keeping the moment",
    ),
    category: "Writing",
    icon: "Brain",
    promptTemplate:
      "Rewrite or extend with rich inner monologue for the POV character.\n\n{{selection}}\n\n{{bible}}",
    overlapsTool: "Rewrite",
  },
  {
    id: "world-detail",
    name: "World Detail Pass",
    description: formatOverlapDescription(
      "Rewrite",
      "layer Bible-consistent setting texture",
    ),
    category: "Writing",
    icon: "Globe",
    promptTemplate:
      "Add world/setting detail consistent with the Story Bible.\n\n{{selection}}\n\n{{bible}}",
    overlapsTool: "Rewrite",
  },
  {
    id: "dialogue-polish",
    name: "Dialogue Polish",
    description: formatOverlapDescription(
      "Rewrite",
      "dialogue voice, subtext, and rhythm only",
    ),
    category: "Editing",
    icon: "MessagesSquare",
    promptTemplate:
      "Polish the dialogue for voice, subtext, and rhythm. Keep meaning.\n\n{{selection}}\n\n{{bible}}",
    overlapsTool: "Rewrite",
  },
  {
    id: "title-ideas",
    name: "Title Ideas",
    description: "Brainstorm titles for the selection/project.",
    category: "Brainstorm",
    icon: "Tag",
    maxTokens: 300,
    promptTemplate:
      "Suggest 12 title ideas for this material.\n" +
      "Mix short punchy titles with lyrical ones. Match genre/tone from the Story Bible when present.\n" +
      "Output titles only — one per line. No numbering commentary or explanations.\n\n" +
      "{{selection}}\n\n{{bible}}",
  },
];

const BUILTIN_STORY_TOOL_IDS = new Set(BUILTIN_STORY_TOOLS.map((t) => t.id));

/** True when id resolves to a known, developer-shipped Story Tool. */
export function isKnownStoryToolId(id: string): boolean {
  return BUILTIN_STORY_TOOL_IDS.has(id);
}

/** Filter an arbitrary id list down to known builtin Story Tool ids only. */
export function filterKnownStoryToolIds(ids: readonly string[]): string[] {
  return ids.filter((id) => BUILTIN_STORY_TOOL_IDS.has(id));
}
