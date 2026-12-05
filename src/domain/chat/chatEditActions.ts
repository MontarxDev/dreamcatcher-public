import { matchFactionName } from "@/domain/analyze/nameOverlap";
import { fillOrAppend, matchName, normalizeName, textContains } from "@/domain/analyze/normalizeName";
import { factionTypeForName } from "@/domain/bible/factionMigration";
import {
  newEmptyCharacter,
  newEmptyFaction,
  newId,
  type BibleFaction,
  type StoryBibleData,
} from "@/domain/bible/types";
import { groupNameHead } from "@/domain/bibleSync/groupNames";
import { useBibleStore } from "@/stores/bibleStore";
import {
  getActiveEditor,
  getActiveEditorDocumentId,
  insertIntoEditor,
  replaceVerifiedRange,
} from "@/lib/editorRegistry";
import {
  findSnippetOccurrences,
  isWholeWordRange,
  resolveAnchorInDoc,
  shrinkRangeToContent,
} from "@/lib/historyAnchor";

/** The writer's selection when a chat message was sent (session only). */
export type ChatSelectionAnchor = {
  from: number;
  to: number;
  docId: string | null;
  text: string;
};

const selectionAnchors = new Map<string, ChatSelectionAnchor>();
const MAX_SELECTION_ANCHORS = 50;

/** Remember the selection a chat turn was sent with (keyed by assistant message id). */
export function setChatSelectionAnchor(messageId: string, anchor: ChatSelectionAnchor | null): void {
  if (!anchor) {
    selectionAnchors.delete(messageId);
    return;
  }
  selectionAnchors.set(messageId, anchor);
  while (selectionAnchors.size > MAX_SELECTION_ANCHORS) {
    const first = selectionAnchors.keys().next().value;
    if (first === undefined) break;
    selectionAnchors.delete(first);
  }
}

export function getChatSelectionAnchor(messageId: string): ChatSelectionAnchor | undefined {
  return selectionAnchors.get(messageId);
}

/** Attach the captured selection to `target:"selection"` actions. */
export function withSelectionAnchor(
  actions: ChatEditAction[],
  anchor: ChatSelectionAnchor | undefined,
): ChatEditAction[] {
  return actions.map((a) =>
    a.type === "replace_editor" && a.target === "selection" && anchor ? { ...a, anchor } : a,
  );
}

/**
 * Structured actions Chat may propose when "Allow edits" is on.
 * Always user-confirmed before apply.
 */
export type ChatEditAction =
  | { type: "insert_editor"; text: string }
  /**
   * Replace existing manuscript text IN PLACE. `find` = the exact current text
   * (a sentence / line / one paragraph); or `target: "selection"` = the text the
   * writer had selected when they sent the message (`anchor`, captured by
   * sendChatMessage and attached when the proposals are reviewed).
   */
  | {
      type: "replace_editor";
      text: string;
      find?: string;
      target?: "selection";
      anchor?: ChatSelectionAnchor;
    }
  | { type: "set_style"; value: string }
  | { type: "append_timeline"; value: string }
  | { type: "append_synopsis"; value: string }
  | { type: "add_character"; name: string; role?: string; note?: string }
  | { type: "add_location"; name: string; notes?: string }
  | {
      type: "add_faction";
      name: string;
      /** Faction type ("guild", "company", …). */
      kind?: string;
      /** Description. */
      note?: string;
      goals?: string;
      /** Character names (linked to existing Character cards). */
      members?: string[];
    }
  | {
      type: "update_faction";
      name: string;
      kind?: string;
      note?: string;
      goals?: string;
      members?: string[];
      aliases?: string[];
    };

/**
 * Allow-edits protocol for the Chat system prompt. Faction type travels as
 * `kind` (`type` is the action name).
 */
export const CHAT_EDIT_PROTOCOL = [
  "Allow-edits mode is ON. Prefer answering first.",
  "If you propose Story Bible or editor changes, append a fenced JSON block:",
  "```json",
  '{"actions":[{"type":"add_character","name":"…","role":"…","note":"…"},{"type":"add_location","name":"…","notes":"…"},{"type":"add_faction","name":"…","kind":"guild|company|order|house|crew|…","note":"…","goals":"…","members":["character name"]},{"type":"update_faction","name":"…","note":"…","goals":"…","members":["…"],"aliases":["…"]},{"type":"set_style","value":"…"},{"type":"append_timeline","value":"…"},{"type":"append_synopsis","value":"…"},{"type":"insert_editor","text":"…"},{"type":"replace_editor","find":"exact current text","text":"replacement"},{"type":"replace_editor","target":"selection","text":"replacement for the selected text"}]}',
  "```",
  "Groups (guilds, companies, orders, houses, crews) use add_faction / update_faction, never add_character.",
  "To change text that already exists in the manuscript use replace_editor (it swaps that text IN PLACE; insert_editor only adds new text at the cursor). \"find\" must be copied EXACTLY, character for character, from the editor prose you were given and be ONE sentence, line or paragraph; use target \"selection\" when the writer selected the text to change. Never put text in \"find\" that you are unsure of.",
  "Only use those action types. Never claim you already applied changes — the user must confirm in the UI.",
].join("\n");

const FENCE_RE = /```json\s*([\s\S]*?)```/i;

/** Remove fenced ```json … ``` action blocks from assistant text. */
export function stripChatEditActionsFence(content: string): string {
  return content.replace(FENCE_RE, "").replace(/\n{3,}/g, "\n\n").trim();
}

/**
 * Prose safe to insert into the manuscript: prefer insert_editor action text,
 * otherwise the reply with JSON protocol fences stripped.
 */
export function proseForEditorInsert(content: string): string {
  const actions = parseChatEditActions(content);
  const insert = actions.find((a) => a.type === "insert_editor");
  if (insert && insert.type === "insert_editor" && insert.text.trim()) {
    return insert.text.trim();
  }
  return stripChatEditActionsFence(content);
}

/**
 * Extract optional ```json { "actions": [...] } ``` block from assistant text.
 */
export function parseChatEditActions(content: string): ChatEditAction[] {
  const fence = content.match(FENCE_RE);
  const raw = fence?.[1]?.trim() || "";
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as { actions?: unknown[] };
    if (!Array.isArray(parsed.actions)) return [];
    const out: ChatEditAction[] = [];
    for (const a of parsed.actions) {
      if (!a || typeof a !== "object") continue;
      const row = a as Record<string, unknown>;
      const type = String(row.type ?? "");
      if (type === "insert_editor" && typeof row.text === "string") {
        out.push({ type, text: row.text });
      } else if (
        type === "replace_editor" &&
        typeof row.text === "string" &&
        row.text.trim()
      ) {
        if (row.target === "selection") {
          out.push({ type, target: "selection", text: row.text });
        } else if (typeof row.find === "string" && row.find.trim()) {
          out.push({ type, find: row.find, text: row.text });
        }
      } else if (type === "set_style" && typeof row.value === "string") {
        out.push({ type, value: row.value });
      } else if (type === "append_timeline" && typeof row.value === "string") {
        out.push({ type, value: row.value });
      } else if (type === "append_synopsis" && typeof row.value === "string") {
        out.push({ type, value: row.value });
      } else if (type === "add_character" && typeof row.name === "string") {
        out.push({
          type,
          name: row.name,
          role: typeof row.role === "string" ? row.role : undefined,
          note: typeof row.note === "string" ? row.note : undefined,
        });
      } else if (type === "add_location" && typeof row.name === "string") {
        out.push({
          type,
          name: row.name,
          notes: typeof row.notes === "string" ? row.notes : undefined,
        });
      } else if (
        (type === "add_faction" || type === "update_faction") &&
        typeof row.name === "string" &&
        row.name.trim()
      ) {
        const str = (v: unknown) => (typeof v === "string" && v.trim() ? v : undefined);
        const list = (v: unknown) => {
          if (!Array.isArray(v)) return undefined;
          const xs = v.filter((x): x is string => typeof x === "string" && !!x.trim());
          return xs.length ? xs : undefined;
        };
        const fields = {
          kind: str(row.kind),
          note: str(row.note) ?? str(row.description),
          goals: str(row.goals),
          members: list(row.members),
        };
        const clean = <T extends Record<string, unknown>>(o: T) =>
          Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
        if (type === "add_faction") {
          out.push({ type, name: row.name, ...clean(fields) });
        } else {
          out.push({ type, name: row.name, ...clean({ ...fields, aliases: list(row.aliases) }) });
        }
      }
    }
    return out.slice(0, 8);
  } catch {
    return [];
  }
}

function shortText(s: string, n: number): string {
  const t = s.trim().replace(/\s+/g, " ");
  return t.length > n ? `${t.slice(0, n)}…` : t;
}

export type ChatReplaceFailure =
  | "no-editor"
  | "no-selection"
  | "wrong-document"
  | "missing"
  | "ambiguous"
  | "split-word"
  | "multi-block";

export type ChatReplaceTarget =
  | { ok: true; from: number; to: number; before: string }
  | { ok: false; reason: ChatReplaceFailure; message: string };

const FAIL_MESSAGES: Record<ChatReplaceFailure, string> = {
  "no-editor": "No chapter is open in the editor, so there is nothing to replace.",
  "no-selection":
    "This edit targets your selected text, but no selection was captured. Select the text, then ask again.",
  "wrong-document":
    "The selection was in a different chapter. Open that chapter (or select the text again) and ask again.",
  missing:
    "Text to replace not found — it may have changed since the reply. Nothing was changed.",
  ambiguous:
    "That text appears more than once in this chapter, so DreamCatcher can’t tell which to replace. Nothing was changed.",
  "split-word":
    "The text to replace starts or ends in the middle of a word, so replacing it would leave fragments behind. Nothing was changed.",
  "multi-block":
    "The text to replace spans more than one paragraph. Ask for one paragraph or line at a time. Nothing was changed.",
};

const fail = (reason: ChatReplaceFailure): ChatReplaceTarget => ({
  ok: false,
  reason,
  message: FAIL_MESSAGES[reason],
});

/**
 * Where a replace_editor action applies in the LIVE chapter right now: the
 * exact text (once, whole words, one paragraph) — or the captured selection
 * while it still holds its text. Never guesses; never touches anything else.
 */
export function resolveChatReplaceTarget(a: ChatEditAction): ChatReplaceTarget {
  if (a.type !== "replace_editor") return fail("missing");
  const editor = getActiveEditor();
  if (!editor || editor.isDestroyed) return fail("no-editor");
  const { doc } = editor.state;
  let from: number;
  let to: number;
  if (a.target === "selection") {
    const anchor = a.anchor;
    if (!anchor || !anchor.text.trim()) return fail("no-selection");
    if (anchor.docId && anchor.docId !== getActiveEditorDocumentId()) return fail("wrong-document");
    const r = resolveAnchorInDoc(doc, anchor.from, anchor.to, anchor.text, { wholeWords: true });
    if (!r.ok) {
      return fail(
        r.reason === "ambiguous" ? "ambiguous" : r.reason === "split-word" ? "split-word" : "missing",
      );
    }
    from = r.from;
    to = r.to;
  } else {
    const hits = findSnippetOccurrences(doc, a.find ?? "");
    if (hits.length === 0) return fail("missing");
    if (hits.length > 1) return fail("ambiguous");
    const r = shrinkRangeToContent(doc, hits[0]!.from, hits[0]!.to);
    if (!r) return fail("missing");
    if (!isWholeWordRange(doc, r.from, r.to)) return fail("split-word");
    from = r.from;
    to = r.to;
  }
  if (doc.resolve(from).parent !== doc.resolve(to).parent) return fail("multi-block");
  return { ok: true, from, to, before: doc.textBetween(from, to, "\n") };
}

export type ChatApplyResult = { ok: boolean; message: string };

const squash = (s: string) => s.replace(/\s+/g, " ").trim();

/**
 * Apply one confirmed action and say honestly what happened. `expectedBefore`
 * (replace_editor) is the exact text the writer saw in the preview; if the
 * live text no longer equals it, nothing is changed.
 */
export function applyChatEditActionResult(
  a: ChatEditAction,
  opts?: { expectedBefore?: string },
): ChatApplyResult {
  if (a.type === "replace_editor") {
    const t = resolveChatReplaceTarget(a);
    if (!t.ok) return { ok: false, message: t.message };
    if (opts?.expectedBefore !== undefined && squash(opts.expectedBefore) !== squash(t.before)) {
      return {
        ok: false,
        message: "The text changed since the preview — nothing was replaced. Review the edit again.",
      };
    }
    // Recheck immediately before writing: the range must still hold `before`.
    const ed = getActiveEditor();
    if (!ed || squash(ed.state.doc.textBetween(t.from, t.to, "\n")) !== squash(t.before)) {
      return { ok: false, message: FAIL_MESSAGES.missing };
    }
    return replaceVerifiedRange(t.from, t.to, a.text)
      ? { ok: true, message: "Replaced in editor (Undo restores it)" }
      : { ok: false, message: "Could not replace — nothing was changed." };
  }
  if (a.type === "insert_editor") {
    const ok = insertIntoEditor(a.text);
    return { ok, message: ok ? "Inserted into editor" : "No editor focused" };
  }
  return { ok: true, message: applyChatEditAction(a) };
}

export function describeChatEditAction(a: ChatEditAction): string {
  switch (a.type) {
    case "insert_editor": {
      const preview = a.text.trim().replace(/\s+/g, " ");
      const short =
        preview.length > 80 ? `${preview.slice(0, 80)}…` : preview;
      return short
        ? `Insert into editor: “${short}”`
        : "Insert into editor";
    }
    case "replace_editor": {
      const target =
        a.target === "selection"
          ? "your selected text"
          : `“${shortText(a.find ?? "", 60)}”`;
      return `Replace in editor: ${target} → “${shortText(a.text, 60)}”`;
    }
    case "set_style":
      // fillOrAppend: empty → set; non-empty → append (never hard-replace).
      return "Set/append style sample";
    case "append_timeline":
      return "Append to timeline";
    case "append_synopsis":
      return "Append to synopsis";
    case "add_character":
      return groupNameHead(a.name)
        ? `Add faction “${a.name.trim()}” (group name)`
        : `Add character “${a.name}”`;
    case "add_location":
      return `Add location “${a.name}”`;
    case "add_faction":
      return `Add faction “${a.name.trim()}”`;
    case "update_faction": {
      const what = [
        a.kind ? "type" : "",
        a.note ? "description" : "",
        a.goals ? "goals" : "",
        a.members?.length ? "members" : "",
        a.aliases?.length ? "aliases" : "",
      ].filter(Boolean);
      return `Update faction “${a.name.trim()}”${what.length ? ` (${what.join(", ")})` : ""}`;
    }
  }
}

function findFaction(data: StoryBibleData, name: string): BibleFaction | undefined {
  const hit = matchFactionName(
    name,
    (data.factions ?? []).map((f) => ({ id: f.id, name: f.name, aliases: f.aliases ?? [] })),
  );
  return hit ? data.factions.find((f) => f.id === hit.id) : undefined;
}

/** Link member names to Character cards; returns the names that matched none. */
function linkMembers(data: StoryBibleData, f: BibleFaction, names: string[] | undefined): string[] {
  const cands = data.characters.map((c) => ({ id: c.id, name: c.name, aliases: c.aliases ?? [] }));
  const missing: string[] = [];
  for (const n of names ?? []) {
    const c = matchName(n, cands);
    if (!c) missing.push(n.trim());
    else if (!f.memberIds.includes(c.id)) f.memberIds.push(c.id);
  }
  return missing;
}

function notLinked(missing: string[]): string {
  return missing.length ? ` (not linked: ${missing.join(", ")})` : "";
}

function addFaction(
  data: StoryBibleData,
  a: { name: string; kind?: string; note?: string; goals?: string; members?: string[] },
): { data: StoryBibleData | null; message: string } {
  const name = a.name.trim();
  if (!name) return { data: null, message: "Skipped empty faction" };
  const existing = findFaction(data, name);
  if (existing) return { data: null, message: `Faction “${existing.name}” already exists` };
  const f = newEmptyFaction({
    name,
    type: a.kind?.trim() || factionTypeForName(name),
    description: a.note?.trim() || "",
    goals: a.goals?.trim() || "",
  });
  data.factions = [...(data.factions ?? []), f];
  const missing = linkMembers(data, f, a.members);
  return { data, message: `Added faction “${name}”${notLinked(missing)}` };
}

/** Apply one confirmed action. Non-destructive where possible (append/fill-empty). */
export function applyChatEditAction(a: ChatEditAction): string {
  const bible = useBibleStore.getState();
  const data = structuredClone(bible.data) as StoryBibleData;

  switch (a.type) {
    case "insert_editor": {
      const ok = insertIntoEditor(a.text);
      return ok ? "Inserted into editor" : "No editor focused";
    }
    case "replace_editor":
      return applyChatEditActionResult(a).message;
    case "set_style":
      if (!data.overview.styleSample.trim()) {
        data.overview.styleSample = a.value.trim();
        bible.setData(data);
        return "Style sample filled";
      }
      data.overview.styleSample = fillOrAppend(
        data.overview.styleSample,
        a.value.trim(),
      );
      bible.setData(data);
      return "Style sample updated (appended)";
    case "append_timeline":
      data.world.timeline = fillOrAppend(data.world.timeline, a.value.trim());
      bible.setData(data);
      return "Timeline updated";
    case "append_synopsis":
      data.plot.synopsis = fillOrAppend(data.plot.synopsis, a.value.trim());
      bible.setData(data);
      return "Synopsis updated";
    case "add_character": {
      const name = a.name.trim();
      if (!name) return "Skipped empty character";
      if (groupNameHead(name)) {
        // Groups are never Character cards (same rule as name detection).
        const r = addFaction(data, { name, note: a.note });
        if (r.data) bible.setData(r.data);
        return r.message;
      }
      if (data.characters.some((c) => c.name.toLowerCase() === name.toLowerCase())) {
        return `Character “${name}” already exists`;
      }
      data.characters.push(
        newEmptyCharacter({
          name,
          role: a.role?.trim() || "Supporting",
          personality: a.note?.trim() || "",
        }),
      );
      bible.setData(data);
      return `Added character “${name}”`;
    }
    case "add_location": {
      const name = a.name.trim();
      if (!name) return "Skipped empty location";
      if (
        data.world.locations.some(
          (l) => l.name.toLowerCase() === name.toLowerCase(),
        )
      ) {
        return `Location “${name}” already exists`;
      }
      data.world.locations.push({
        id: newId("loc"),
        name,
        notes: a.notes?.trim() || "",
      });
      bible.setData(data);
      return `Added location “${name}”`;
    }
    case "add_faction": {
      const r = addFaction(data, a);
      if (r.data) bible.setData(r.data);
      return r.message;
    }
    case "update_faction": {
      const f = findFaction(data, a.name);
      if (!f) return `Faction “${a.name.trim()}” not found — add it first`;
      const before = JSON.stringify(f);
      if (a.kind?.trim() && !f.type.trim()) f.type = a.kind.trim();
      if (a.note?.trim() && !textContains(f.description, a.note)) {
        f.description = fillOrAppend(f.description, a.note.trim());
      }
      if (a.goals?.trim() && !textContains(f.goals, a.goals)) {
        f.goals = fillOrAppend(f.goals, a.goals.trim());
      }
      for (const al of a.aliases ?? []) {
        const t = al.trim();
        const known = [f.name, ...(f.aliases ?? [])].map(normalizeName);
        if (t && !known.includes(normalizeName(t))) f.aliases = [...(f.aliases ?? []), t];
      }
      const missing = linkMembers(data, f, a.members);
      if (JSON.stringify(f) === before) {
        return `Faction “${f.name}” already has that${notLinked(missing)}`;
      }
      bible.setData(data);
      return `Updated faction “${f.name}”${notLinked(missing)}`;
    }
  }
}
