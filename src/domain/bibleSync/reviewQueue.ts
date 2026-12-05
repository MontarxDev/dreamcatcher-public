import type { SyncAction } from "@/domain/bibleSync/applyPolicy";
import { clipText, foldName } from "@/domain/bibleSync/names";
import type { BibleSyncReviewItem } from "@/domain/bibleSync/types";

/** Review titles stay one short line (N-M3). */
export const REVIEW_TITLE_MAX = 80;

export function reviewKindForAction(
  action: SyncAction,
): BibleSyncReviewItem["kind"] {
  if (action.type === "ambiguous") return "ambiguous";
  if (action.type === "update") return "update";
  if (action.type === "create" && action.entity === "character") {
    // Missing role → ambiguous; non-Supporting (Protagonist etc.) → promote.
    return action.role.trim() ? "promote" : "ambiguous";
  }
  if (action.type === "moveToFaction") return "faction";
  if (action.type === "create" && action.entity === "faction") return "faction";
  if (action.type === "other") {
    const r = action.reason.toLowerCase();
    if (r.includes("relationship")) return "relationship";
    if (r.includes("world") || r.includes("magic") || r.includes("rule")) {
      return "world";
    }
    if (r.includes("delete")) return "delete";
    return "ambiguous";
  }
  return "ambiguous";
}

export function reviewTitleForAction(action: SyncAction): string {
  return clipText(rawReviewTitle(action), REVIEW_TITLE_MAX);
}

function rawReviewTitle(action: SyncAction): string {
  if (action.type === "ambiguous") return `Check: ${action.reason}`;
  if (action.type === "update") return `Update ${action.entity}`;
  if (action.type === "create" && action.entity === "character") {
    return action.role.trim()
      ? `Create ${action.role} character`
      : "Create character (role unclear)";
  }
  if (action.type === "create" && action.entity === "location") {
    return "Create location";
  }
  if (action.type === "create" && action.entity === "faction") {
    return "Create faction";
  }
  if (action.type === "other") return action.reason || "Other";
  if (action.type === "moveToFaction") return moveToFactionTitle(action.name);
  return "Review";
}

/** Title of the "Old Guild" group-named Character card review item. */
export function moveToFactionTitle(name: string): string {
  return clipText(`${clipText(name, 30)} looks like a group — move to Factions?`, REVIEW_TITLE_MAX);
}

/** Stable JSON: object keys sorted, strings case/space-normalized. */
function normalizedValue(v: unknown): string {
  if (typeof v === "string") return JSON.stringify(v.replace(/\s+/g, " ").trim().toLowerCase());
  if (Array.isArray(v)) return `[${v.map(normalizedValue).join(",")}]`;
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${normalizedValue(o[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(v ?? null);
}

/** Short FNV-1a hash (base36) of the normalized proposed value. */
export function shortValueHash(v: unknown): string {
  const s = normalizedValue(v);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

/** (target, field) parts of the content key, without the kind. */
function targetAndField(action: SyncAction): [string, string] {
  switch (action.type) {
    case "create":
      return [
        foldName(action.name),
        action.entity === "character"
          ? `character:${action.role.trim().toLowerCase()}`
          : action.entity,
      ];
    case "update": {
      // N3-M1: the value hash keeps a dismissed suggestion from hiding
      // future, different suggestions for the same card/field; a target
      // without an id keys on its normalized name hint.
      const target = action.id
        ? `${action.entity}:${action.id}`
        : `${action.entity}:name:${foldName(action.name ?? "")}`;
      return [
        target,
        `${Object.keys(action.patch).sort().join(",")}#${shortValueHash(action.patch)}`,
      ];
    }
    case "other":
      return [foldName(action.reason), ""];
    case "moveToFaction":
      return [foldName(action.name), "move-to-faction"];
    case "ambiguous": {
      const c = action.candidate;
      if (c.type === "update") {
        // Unresolvable / disputed target: key on the normalized name hint
        // (or raw id) too, never a shared constant.
        const hint = foldName(c.name || c.id || "");
        const [, f] = targetAndField(c);
        return [`${c.entity}:${c.id}:name:${hint}`, f];
      }
      return targetAndField(c);
    }
  }
}

/** Stable dedupe key: (kind, normalized target, field). */
export function reviewKeyForAction(action: SyncAction): string {
  const [target, field] = targetAndField(action);
  // Move-to-group items were keyed under "world" before the Factions tab:
  // keep that key so a dismissal made then still holds.
  const kind = action.type === "moveToFaction" ? "world" : reviewKindForAction(action);
  return `${kind}|${target}|${field}`;
}

let reviewIdCounter = 0;

/** Collision-safe id: crypto.randomUUID when available, else time + counter. */
export function newReviewItemId(documentId: string): string {
  reviewIdCounter += 1;
  const uuid =
    typeof globalThis.crypto?.randomUUID === "function"
      ? globalThis.crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return `bsr-${documentId}-${reviewIdCounter}-${uuid}`;
}

export function syncActionsToReviewItems(
  actions: SyncAction[],
  opts: { documentId: string; projectId?: string | null; now?: number },
): BibleSyncReviewItem[] {
  const now = opts.now ?? Date.now();
  return actions.map((a) => ({
    id: newReviewItemId(opts.documentId),
    key: reviewKeyForAction(a),
    ...(opts.projectId !== undefined ? { projectId: opts.projectId } : {}),
    kind: reviewKindForAction(a),
    title: reviewTitleForAction(a),
    detail: JSON.stringify(a).slice(0, 2000),
    payload: a,
    createdAt: now,
  }));
}
