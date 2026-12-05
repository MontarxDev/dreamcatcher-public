/**
 * Shared registry for pin-able toolbar tools.
 * Single source of truth for id, labels, More Tools grouping, and open/run intents
 * so ToolBar + More Tools do not triple-maintain switches.
 */

/** Nested More Tools sections (mirrors shellStore.MoreToolsSection without "menu"). */
export type MoreToolsNestedSection =
  | "quickEdit"
  | "feedback"
  | "visualize"
  | "analyze";

/** Every pin-able tool that can appear on the top bar (mirrors More Tools catalog). */
export type ToolbarToolId =
  | "write"
  | "rewrite"
  | "describe"
  | "brainstorm"
  | "analyze"
  | "feedback"
  | "visualize"
  | "firstDraft"
  | "canvas"
  | "worldMap"
  | "recycle"
  | "expand"
  | "quickEdit"
  | "shrinkRay"
  | "sensoryRewrite"
  | "continuity"
  | "promiseTracker"
  | "plugins"
  | "changePov";

export type MoreToolsGroupId =
  | "writing"
  | "storyMap"
  | "aiReview"
  | "selection"
  | "visualize"
  | "plugins";

export const MORE_TOOLS_GROUP_ORDER: MoreToolsGroupId[] = [
  "writing",
  "storyMap",
  "aiReview",
  "selection",
  "visualize",
  "plugins",
];

export const MORE_TOOLS_GROUP_LABELS: Record<MoreToolsGroupId, string> = {
  writing: "Writing",
  storyMap: "Story & map",
  aiReview: "AI review",
  selection: "Selection helpers",
  visualize: "Visualize",
  plugins: "Story Tools",
};

/**
 * Pure intent describing what happens when a tool is activated from More Tools.
 * UI interprets intents against stores — domain stays free of side effects.
 */
export type ToolInvokeIntent =
  /** Close More, then set openTool on next tick (Write / Rewrite / Describe / Brainstorm). */
  | { kind: "shellTool"; tool: string }
  /** Switch More Tools nested section (inline panel). */
  | { kind: "moreSection"; section: MoreToolsNestedSection }
  /** Analyze: open analyze store + show inline section under More. */
  | { kind: "analyzeInMore" }
  /** Open a full-panel tool owned by its own store. */
  | {
      kind: "storePanel";
      panel:
        | "draft"
        | "canvas"
        | "worldMap"
        | "plugins"
        | "promiseTracker"
        | "recycle"
        | "continuityCoach"
        | "changePov";
    }
  /** Open Expand flyout (openTool = expand-more). */
  | { kind: "expandMore" }
  /** Fire a one-shot AI runner. */
  | { kind: "runAi"; run: "shrinkRay" | "sensoryRewrite" };

/**
 * How an unpinned tool hosts its UI when openTool is set from More / palette / selection.
 * Prefer real panel components over CSS hide-hacks on full button composites.
 */
export type UnpinnedHostKind =
  | "none"
  /** Host Write options panel (WriteButton panelOnly). */
  | "writePanel"
  /** Host dedicated *Panel component. */
  | "rewritePanel"
  | "describePanel"
  | "brainstormPanel"
  | "analyzePanel"
  | "feedbackPanel"
  | "visualizePanel"
  | "quickEditPanel";

export type ToolbarToolDef = {
  id: ToolbarToolId;
  /** Short label for toolbar pins. */
  label: string;
  /** Optional longer label for More Tools row. */
  moreLabel?: string;
  group: MoreToolsGroupId;
  /** Intent when the More Tools row is clicked. */
  moreIntent: ToolInvokeIntent;
  /** True when the More row should disable without AI (run-only tools). */
  requiresAi?: boolean;
  /**
   * openTool value that means this tool's dropdown/panel is open under the shell.
   * Undefined for store-owned panels and run-only tools.
   */
  openToolKey?: string;
  /** Unpinned host strategy when openToolKey is active. */
  unpinnedHost: UnpinnedHostKind;
};

export const TOOLBAR_TOOL_DEFS: readonly ToolbarToolDef[] = [
  {
    id: "write",
    label: "Write",
    group: "writing",
    moreIntent: { kind: "shellTool", tool: "write" },
    openToolKey: "write",
    unpinnedHost: "writePanel",
  },
  {
    id: "rewrite",
    label: "Rewrite",
    group: "writing",
    moreIntent: { kind: "shellTool", tool: "rewrite" },
    openToolKey: "rewrite",
    unpinnedHost: "rewritePanel",
  },
  {
    id: "describe",
    label: "Describe",
    group: "writing",
    moreIntent: { kind: "shellTool", tool: "describe" },
    openToolKey: "describe",
    unpinnedHost: "describePanel",
  },
  {
    id: "brainstorm",
    label: "Brainstorm",
    group: "writing",
    moreIntent: { kind: "shellTool", tool: "brainstorm" },
    openToolKey: "brainstorm",
    unpinnedHost: "brainstormPanel",
  },
  {
    id: "firstDraft",
    label: "First Draft",
    group: "storyMap",
    moreIntent: { kind: "storePanel", panel: "draft" },
    unpinnedHost: "none",
  },
  {
    id: "canvas",
    label: "Canvas",
    group: "storyMap",
    moreIntent: { kind: "storePanel", panel: "canvas" },
    unpinnedHost: "none",
  },
  {
    id: "worldMap",
    label: "World Map",
    group: "storyMap",
    moreIntent: { kind: "storePanel", panel: "worldMap" },
    unpinnedHost: "none",
  },
  {
    id: "changePov",
    label: "Change POV",
    moreLabel: "Change point of view…",
    group: "storyMap",
    moreIntent: { kind: "storePanel", panel: "changePov" },
    requiresAi: true,
    unpinnedHost: "none",
  },
  {
    id: "recycle",
    label: "Recycling Bin",
    group: "storyMap",
    moreIntent: { kind: "storePanel", panel: "recycle" },
    unpinnedHost: "none",
  },
  {
    id: "analyze",
    label: "Analyze",
    moreLabel: "Analyze this chapter",
    group: "aiReview",
    moreIntent: { kind: "analyzeInMore" },
    openToolKey: "analyze",
    unpinnedHost: "analyzePanel",
  },
  {
    id: "feedback",
    label: "Feedback",
    group: "aiReview",
    moreIntent: { kind: "moreSection", section: "feedback" },
    openToolKey: "feedback",
    unpinnedHost: "feedbackPanel",
  },
  {
    id: "continuity",
    label: "Continuity Coach",
    group: "aiReview",
    moreIntent: { kind: "storePanel", panel: "continuityCoach" },
    unpinnedHost: "none",
  },
  {
    id: "promiseTracker",
    label: "Promise tracker",
    group: "aiReview",
    moreIntent: { kind: "storePanel", panel: "promiseTracker" },
    unpinnedHost: "none",
  },
  {
    id: "expand",
    label: "Expand",
    group: "selection",
    moreIntent: { kind: "expandMore" },
    unpinnedHost: "none",
  },
  {
    id: "quickEdit",
    label: "Quick Edit",
    group: "selection",
    moreIntent: { kind: "moreSection", section: "quickEdit" },
    openToolKey: "quickEdit",
    unpinnedHost: "quickEditPanel",
  },
  {
    id: "shrinkRay",
    label: "Shrink Ray",
    group: "selection",
    moreIntent: { kind: "runAi", run: "shrinkRay" },
    requiresAi: true,
    unpinnedHost: "none",
  },
  {
    id: "sensoryRewrite",
    label: "Sensory Rewrite",
    group: "selection",
    moreIntent: { kind: "runAi", run: "sensoryRewrite" },
    requiresAi: true,
    unpinnedHost: "none",
  },
  {
    id: "visualize",
    label: "Visualize",
    group: "visualize",
    moreIntent: { kind: "moreSection", section: "visualize" },
    openToolKey: "visualize",
    unpinnedHost: "visualizePanel",
  },
  {
    id: "plugins",
    label: "Story Tools",
    group: "plugins",
    moreIntent: { kind: "storePanel", panel: "plugins" },
    unpinnedHost: "none",
  },
] as const;

const BY_ID = new Map<ToolbarToolId, ToolbarToolDef>(
  TOOLBAR_TOOL_DEFS.map((d) => [d.id, d]),
);

const OPEN_TOOL_TO_DEF = new Map<string, ToolbarToolDef>();
for (const d of TOOLBAR_TOOL_DEFS) {
  if (d.openToolKey) OPEN_TOOL_TO_DEF.set(d.openToolKey, d);
}

export const ALL_TOOLBAR_TOOL_IDS: ToolbarToolId[] = TOOLBAR_TOOL_DEFS.map(
  (d) => d.id,
);

export const TOOLBAR_TOOL_LABELS: Record<ToolbarToolId, string> =
  Object.fromEntries(TOOLBAR_TOOL_DEFS.map((d) => [d.id, d.label])) as Record<
    ToolbarToolId,
    string
  >;

export function getToolbarTool(id: ToolbarToolId): ToolbarToolDef {
  const def = BY_ID.get(id);
  if (!def) {
    throw new Error(`Unknown toolbar tool: ${id}`);
  }
  return def;
}

export function toolbarToolLabel(id: ToolbarToolId): string {
  return getToolbarTool(id).label;
}

export function toolbarToolMoreLabel(id: ToolbarToolId): string {
  const def = getToolbarTool(id);
  return def.moreLabel ?? def.label;
}

export function moreToolsIntent(id: ToolbarToolId): ToolInvokeIntent {
  return getToolbarTool(id).moreIntent;
}

export function toolRequiresAi(id: ToolbarToolId): boolean {
  return getToolbarTool(id).requiresAi === true;
}

/** Tools listed under a More Tools group, in registry order. */
export function toolsInGroup(group: MoreToolsGroupId): ToolbarToolDef[] {
  return TOOLBAR_TOOL_DEFS.filter((d) => d.group === group);
}

/** Grouped catalog for More Tools menu rendering. */
export function moreToolsMenuGroups(): Array<{
  group: MoreToolsGroupId;
  label: string;
  tools: ToolbarToolDef[];
}> {
  return MORE_TOOLS_GROUP_ORDER.map((group) => ({
    group,
    label: MORE_TOOLS_GROUP_LABELS[group],
    tools: toolsInGroup(group),
  })).filter((g) => g.tools.length > 0);
}

/**
 * Resolve unpinned host for a shell openTool value.
 * Returns null when the tool is pinned (caller should skip host) or has no host.
 */
export function resolveUnpinnedHost(
  openTool: string | null | undefined,
  pinnedToolIds: readonly ToolbarToolId[],
): { toolId: ToolbarToolId; host: UnpinnedHostKind } | null {
  if (!openTool) return null;
  const def = OPEN_TOOL_TO_DEF.get(openTool);
  if (!def) return null;
  if (def.unpinnedHost === "none") return null;
  if (pinnedToolIds.includes(def.id)) return null;
  return { toolId: def.id, host: def.unpinnedHost };
}

/** openTool values that should dismiss on outside pointer (shell-hosted panels). */
export function shellDismissableOpenTools(): readonly string[] {
  const keys = TOOLBAR_TOOL_DEFS.filter(
    (d) => d.openToolKey && d.unpinnedHost !== "none",
  ).map((d) => d.openToolKey as string);
  // Always include more / expand-more flyouts.
  return [...keys, "more", "expand-more"];
}

export function isKnownToolbarToolId(id: string): id is ToolbarToolId {
  return BY_ID.has(id as ToolbarToolId);
}
