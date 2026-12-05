import type { SelectionActionId } from "@/domain/shell/selectionActions";
import {
  ALL_TOOLBAR_TOOL_IDS,
  type ToolbarToolId,
} from "@/domain/shell/toolbarToolRegistry";

export type { SelectionActionId } from "@/domain/shell/selectionActions";

export type { ToolbarToolId } from "@/domain/shell/toolbarToolRegistry";
export {
  ALL_TOOLBAR_TOOL_IDS,
  TOOLBAR_TOOL_LABELS,
  toolbarToolLabel,
  toolbarToolMoreLabel,
} from "@/domain/shell/toolbarToolRegistry";

export const DEFAULT_TOOLBAR_PINS: ToolbarToolId[] = [
  "write",
  "rewrite",
  "describe",
  "brainstorm",
];

const KNOWN = new Set<string>(ALL_TOOLBAR_TOOL_IDS);

export function normalizeToolbarPins(pins: string[]): ToolbarToolId[] {
  const out: ToolbarToolId[] = [];
  for (const id of pins) {
    if (!KNOWN.has(id)) continue;
    if (out.includes(id as ToolbarToolId)) continue;
    out.push(id as ToolbarToolId);
  }
  return out;
}

export function pinTool(
  pins: ToolbarToolId[],
  id: ToolbarToolId,
): ToolbarToolId[] {
  if (pins.includes(id)) return pins;
  return [...pins, id];
}

export function unpinTool(
  pins: ToolbarToolId[],
  id: ToolbarToolId,
): ToolbarToolId[] {
  return pins.filter((p) => p !== id);
}

export function movePin(
  pins: ToolbarToolId[],
  fromIndex: number,
  toIndex: number,
): ToolbarToolId[] {
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= pins.length ||
    toIndex >= pins.length
  ) {
    return pins;
  }
  const next = [...pins];
  const [item] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, item);
  return next;
}

export function isDefaultToolbarPins(pins: ToolbarToolId[]): boolean {
  if (pins.length !== DEFAULT_TOOLBAR_PINS.length) return false;
  return pins.every((p, i) => p === DEFAULT_TOOLBAR_PINS[i]);
}

/** Sentence selection: short default row */
export const SENTENCE_PRIMARY_ACTIONS: SelectionActionId[] = [
  "comment",
  "rewrite",
  "expand",
  "describe",
  "quickEdit",
  "brainstorm",
];

export const SENTENCE_SECONDARY_ACTIONS: SelectionActionId[] = [
  "visualize",
  "feedback",
  "analyze",
  "continuity",
];

export const WORD_PRIMARY_ACTIONS: SelectionActionId[] = [
  "comment",
  "describe",
  "quickEdit",
  "relatedWords",
  "brainstorm",
];

export const WORD_SECONDARY_ACTIONS: SelectionActionId[] = [];
