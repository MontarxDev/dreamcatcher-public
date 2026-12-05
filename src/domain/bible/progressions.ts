/**
 * Bible progressions: chapter-scoped facts on a character or place ("from
 * chapter 7: has a scar", "from chapter 12: the city is ruins"). Prompts only
 * include changes at or before the chapter being written, so the AI never
 * mentions them too early. Writer-added only; nothing adds them automatically.
 */
const newId = (prefix: string) =>
  `${prefix}_${typeof crypto !== "undefined" && "randomUUID" in crypto ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).slice(2, 10)}`;

export type BibleProgression = {
  id: string;
  /** Manuscript chapter (document id) the change takes effect from. */
  fromDocumentId: string;
  /** "add" = extra fact from then on; "replace" = supersedes earlier description. */
  mode: "add" | "replace";
  text: string;
};

export function newProgression(fromDocumentId: string, text = "", mode: BibleProgression["mode"] = "add"): BibleProgression {
  return { id: newId("prog"), fromDocumentId, mode, text };
}

export function normalizeProgressions(raw: unknown): BibleProgression[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const out = raw
    .filter((p): p is Record<string, unknown> => !!p && typeof p === "object")
    .map((p) => ({
      id: typeof p.id === "string" && p.id ? p.id : newId("prog"),
      fromDocumentId: typeof p.fromDocumentId === "string" ? p.fromDocumentId : "",
      mode: p.mode === "replace" ? ("replace" as const) : ("add" as const),
      text: typeof p.text === "string" ? p.text : "",
    }))
    .filter((p) => p.fromDocumentId);
  return out.length ? out : undefined;
}

/** Chapter position lookup: index of a document in manuscript order, current chapter index. */
export type ChapterPosition = { current: number; indexOf: (documentId: string) => number };

let resolver: (() => ChapterPosition | null) | null = null;
/** App wiring: tell prompt building which chapter is being written. */
export function setChapterPositionResolver(fn: (() => ChapterPosition | null) | null): void {
  resolver = fn;
}
export function currentChapterPosition(): ChapterPosition | null {
  try {
    return resolver?.() ?? null;
  } catch {
    return null;
  }
}

/**
 * The changes that apply at the current chapter, in order. With no known
 * position nothing applies (safe: never leak a later fact).
 */
export function activeProgressions(
  list: BibleProgression[] | undefined,
  pos: ChapterPosition | null,
): BibleProgression[] {
  if (!list?.length || !pos) return [];
  const applied = list
    .map((p) => ({ p, i: pos.indexOf(p.fromDocumentId) }))
    .filter((x) => x.i >= 0 && x.i <= pos.current && x.p.text.trim())
    .sort((a, b) => a.i - b.i)
    .map((x) => x.p);
  const lastReplace = applied.map((p) => p.mode).lastIndexOf("replace");
  return lastReplace >= 0 ? applied.slice(lastReplace) : applied;
}

/** Prompt fragment, e.g. "[now: one-eyed; married to Sam]". Empty when none apply. */
export function progressionNote(list: BibleProgression[] | undefined, pos: ChapterPosition | null, maxChars = 160): string {
  const act = activeProgressions(list, pos);
  if (!act.length) return "";
  const t = act.map((p) => p.text.trim()).join("; ");
  return `[now: ${t.length > maxChars ? `${t.slice(0, maxChars - 1)}…` : t}]`;
}
