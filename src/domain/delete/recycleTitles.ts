/**
 * Display-title helpers for Recycling Bin rows.
 * Prefer real names / content snippets over type fallbacks like "Untitled" or "Character".
 */
import {
  isBibleTrashKind,
  type LocalTrashItem,
  type RecycleBinRow,
} from "@/domain/delete/trashTypes";
import type { CanvasCard } from "@/stores/canvasStore";
import type { DraftScene } from "@/stores/draftStore";

const CANVAS_KIND_LABELS = new Set([
  "character",
  "beat",
  "image",
  "theme",
  "note",
  "canvas card",
]);

/** True when the stored label is a type fallback, not a name the writer set. */
export function isGenericLabel(
  kind: RecycleBinRow["kind"] | "document" | string,
  title: string,
): boolean {
  const t = title.trim().toLowerCase();
  if (!t || t === "untitled") return true;
  if (kind === "canvas_card") return CANVAS_KIND_LABELS.has(t);
  if (kind === "draft_beat") return t === "draft scene" || t === "scene";
  if (kind === "character") return t === "unnamed character" || t === "character";
  if (kind === "location") return t === "unnamed location" || t === "location";
  if (kind === "faction") return t === "unnamed faction" || t === "faction";
  if (kind === "beat") return t === "untitled beat" || t === "beat";
  if (kind === "scene") return t === "untitled scene" || t === "scene";
  if (kind === "image") return t === "image";
  if (kind === "document") return t === "untitled document" || t === "document";
  return false;
}

export function clipTitle(text: string, max = 80): string {
  const trimmed = text.trim().replace(/\s+/g, " ");
  return trimmed.length > max ? `${trimmed.slice(0, max - 1)}…` : trimmed;
}

export function firstMeaningfulLine(text: string): string | null {
  const plain = text
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .split(/\n/)
    .map((line) => line.trim())
    .find((line) => line.length > 0);
  if (!plain) return null;
  return clipTitle(plain);
}

export function headingFromBody(html: string): string | null {
  const match = html.match(/<h[1-3][^>]*>([\s\S]*?)<\/h[1-3]>/i);
  if (!match?.[1]) return null;
  const text = match[1]
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/gi, " ")
    .trim();
  if (!text || text.toLowerCase() === "untitled") return null;
  return clipTitle(text);
}

/** Best title from document metadata + body (for Untitled / empty titles). */
export function titleFromDocumentFields(
  title: string | null | undefined,
  body: string | null | undefined,
): string {
  const stored = (title ?? "").trim();
  if (stored && !isGenericLabel("document", stored)) return stored;
  const html = body ?? "";
  return (
    headingFromBody(html) ||
    firstMeaningfulLine(html) ||
    stored ||
    "Untitled"
  );
}

/** Prefer a real canvas card name; fall back to body snippet over kind labels. */
export function titleFromCanvasCard(card: {
  title?: string;
  body?: string;
  kind?: string;
}): string {
  const title = (card.title || "").trim();
  if (title && !isGenericLabel("canvas_card", title)) return title;
  const fromBody = firstMeaningfulLine(card.body || "");
  if (fromBody && !isGenericLabel("canvas_card", fromBody)) return fromBody;
  return title || "Canvas card";
}

export function localPayloadTitle(
  row: RecycleBinRow,
  localTrash: LocalTrashItem[],
): string | null {
  const item = localTrash.find((t) => t.id === row.id || t.id === row.refId);
  if (!item) return null;
  if (item.kind === "canvas_card") {
    const card = item.payload as CanvasCard;
    const resolved = titleFromCanvasCard({
      title: card.title || item.title,
      body: card.body,
      kind: card.kind,
    });
    if (resolved && !isGenericLabel("canvas_card", resolved)) return resolved;
    return null;
  }
  const scene = item.payload as DraftScene;
  const title = (scene.title || item.title || "").trim();
  if (title && !isGenericLabel("draft_beat", title)) return title;
  const snippet =
    firstMeaningfulLine(scene.beat || "") ||
    firstMeaningfulLine(
      [scene.pov, scene.location].filter(Boolean).join(" · "),
    );
  if (snippet) return snippet;
  return null;
}

export function biblePayloadTitle(
  row: RecycleBinRow,
  trash: Array<{ id: string; payload: unknown; title: string }>,
): string | null {
  if (!isBibleTrashKind(row.kind)) return null;
  const item = trash.find((t) => t.id === row.refId);
  if (!item) return null;
  const payload = item.payload as {
    name?: string;
    title?: string;
    notes?: string;
    description?: string;
    goals?: string;
    personality?: string;
    appearance?: string;
    summary?: string;
    role?: string;
  };
  const name = (payload.name || payload.title || item.title || "").trim();
  if (name && !isGenericLabel(row.kind, name)) return name;
  const snippet =
    firstMeaningfulLine(payload.notes || "") ||
    firstMeaningfulLine(payload.description || "") ||
    firstMeaningfulLine(payload.goals || "") ||
    firstMeaningfulLine(payload.personality || "") ||
    firstMeaningfulLine(payload.appearance || "") ||
    firstMeaningfulLine(payload.summary || "") ||
    firstMeaningfulLine(payload.role || "");
  if (snippet) return snippet;
  return null;
}

export function rowDisplayTitle(
  row: RecycleBinRow,
  localTrash: LocalTrashItem[],
  docTitles: Record<string, string>,
  bibleTrash: Array<{ id: string; payload: unknown; title: string }>,
): string {
  const fromDoc = docTitles[row.id]?.trim();
  if (fromDoc && !isGenericLabel(row.kind, fromDoc)) return fromDoc;
  const stored = row.title.trim();
  if (stored && !isGenericLabel(row.kind, stored)) return stored;
  return (
    localPayloadTitle(row, localTrash) ||
    biblePayloadTitle(row, bibleTrash) ||
    stored ||
    "Untitled"
  );
}
