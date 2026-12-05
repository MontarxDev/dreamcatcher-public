/**
 * Project-wide Find & Replace (Q11=B).
 * Pure match/replace helpers — no store I/O, no secrets access.
 * Search document HTML in text nodes only (never mutates tags/attributes).
 * Soft-deleted docs and Bible trash are excluded by callers.
 */

import { foldName } from "@/domain/bibleSync/names";

export type FindReplaceOptions = {
  query: string;
  caseSensitive: boolean;
  wholeWord: boolean;
  /**
   * When true, `query` is a JavaScript RegExp pattern (not escaped).
   * Invalid patterns yield no matches. Replacement supports `$1`, `$&`, etc.
   */
  useRegex?: boolean;
  /**
   * Extra literal names matched alongside `query` ("Also match aliases"):
   * the other names of the Story Bible entry `query` names. Each is matched
   * as a whole name (shared token boundaries, apostrophe/hyphen variants,
   * any whitespace) with the `caseSensitive` rule; overlapping names prefer
   * the longer one. Ignored when `useRegex` is on.
   */
  aliasTerms?: readonly string[];
};

/** The options that shape the find pattern. */
export type FindPatternOptions = Pick<
  FindReplaceOptions,
  "caseSensitive" | "wholeWord" | "useRegex" | "aliasTerms"
>;

/** Options needed to expand a replacement string for a single match. */
export type ExpandReplacementOptions = Pick<FindReplaceOptions, "query"> &
  FindPatternOptions;

export type TextMatch = {
  /** Start index within the searched string (HTML or plain field). */
  index: number;
  /** Length of the matched span in the searched string (raw HTML for bodies). */
  length: number;
  /** The matched text as the writer sees it (HTML entities decoded). */
  matchText: string;
  /** Raw source span when it differs from `matchText` (e.g. `Tom &amp; Jerry`). */
  rawText?: string;
};

export type FindMatchSource =
  | {
      kind: "document";
      documentId: string;
      field: "body" | "title";
      documentTitle: string;
    }
  | {
      kind: "bible";
      /** Dot path for apply, e.g. characters.0.name */
      path: string;
      label: string;
    };

export type FindMatch = {
  id: string;
  source: FindMatchSource;
  match: TextMatch;
  /** Short context around the match for preview. */
  snippet: string;
  selected: boolean;
};

export type BibleFieldRef = {
  path: string;
  label: string;
  value: string;
};

/** Escape a literal string for use in a RegExp. */
export function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Token characters for whole-name matching (same rule as `isNameMentioned`). */
const NAME_TOKEN_CHAR = "[A-Za-z0-9]";
const APOSTROPHE_CLASS = "['’‘ʼ`´′]";
const HYPHEN_CLASS = "[-‐‑‒–]";

/**
 * Pattern for one alias: literal, whole-name (not inside a longer token),
 * any run of whitespace between words, apostrophe/hyphen variants equal
 * (as in the shared `foldName`).
 */
export function aliasNamePattern(term: string): string | null {
  const words = term.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return null;
  const body = words
    .map((w) =>
      escapeRegExp(w)
        .replace(/['’‘ʼ`´′]/g, APOSTROPHE_CLASS)
        .replace(/[-‐‑‒–]/g, HYPHEN_CLASS),
    )
    .join("\\s+");
  return `(?<!${NAME_TOKEN_CHAR})${body}(?!${NAME_TOKEN_CHAR})`;
}

/**
 * Build a global RegExp for find. Empty query yields null (no matches).
 * wholeWord uses \b boundaries (ASCII-ish word chars).
 * When useRegex is true, query is used as the pattern body (not escaped).
 * Literal mode with `aliasTerms`: one alternation of the query and every
 * alias, longest first, so overlapping names match once as the longer name.
 */
export function buildFindRegex(
  query: string,
  options: FindPatternOptions,
): RegExp | null {
  const q = query;
  if (!q) return null;
  const body = options.useRegex ? q : escapeRegExp(q);
  // Non-capturing group when wrapping regex patterns so user $1 groups stay stable
  // and top-level `|` does not break word boundaries.
  const queryPattern = options.wholeWord
    ? options.useRegex
      ? `\\b(?:${body})\\b`
      : `\\b${body}\\b`
    : body;
  let pattern = queryPattern;
  if (!options.useRegex && options.aliasTerms?.length) {
    const alts: Array<{ len: number; pattern: string }> = [
      { len: q.trim().length, pattern: queryPattern },
    ];
    for (const term of options.aliasTerms) {
      const p = aliasNamePattern(term);
      if (p && term.trim().length >= 2) alts.push({ len: term.trim().length, pattern: p });
    }
    if (alts.length > 1) {
      pattern = alts
        .sort((a, b) => b.len - a.len)
        .map((a) => `(?:${a.pattern})`)
        .join("|");
    }
  }
  const flags = options.caseSensitive ? "g" : "gi";
  try {
    return new RegExp(pattern, flags);
  } catch {
    return null;
  }
}

/** True when the find query can be compiled (empty always false). */
export function isValidFindPattern(
  query: string,
  options: FindPatternOptions,
): boolean {
  if (!query) return false;
  return buildFindRegex(query, options) !== null;
}

/**
 * True when `matchText` is a full match of the current find pattern.
 * Guards stale results: after Find all, if the user changes query/options,
 * a partial re-match (e.g. pattern "A" vs stored "Alice") must not drive apply.
 */
export function matchTextFullyMatchesFind(
  matchText: string,
  options: ExpandReplacementOptions,
): boolean {
  if (!matchText) return false;
  const re = buildFindRegex(options.query, options);
  if (!re) return false;
  const flags = re.flags.replace(/g/g, "");
  try {
    const single = new RegExp(re.source, flags);
    const m = single.exec(matchText);
    return Boolean(m && m.index === 0 && m[0] === matchText);
  } catch {
    return false;
  }
}

/**
 * Resolve the replacement string for one match. In regex mode, expands
 * `$1` / `$&` / `$$` via String.replace semantics; otherwise returns replacement as-is.
 *
 * Stale-criteria guard: if the current pattern does not fully consume `matchText`,
 * return the replacement literally (no $n expand) so partial re-apply cannot
 * corrupt text (e.g. Alice → [A]lice when query was shortened to "A").
 */
export function expandReplacement(
  matchText: string,
  replacement: string,
  options: ExpandReplacementOptions,
): string {
  if (!options.useRegex) return replacement;
  if (!matchTextFullyMatchesFind(matchText, options)) return replacement;
  const re = buildFindRegex(options.query, options);
  if (!re) return replacement;
  const flags = re.flags.replace(/g/g, "");
  try {
    return matchText.replace(new RegExp(re.source, flags), replacement);
  } catch {
    return replacement;
  }
}

/** Find all non-overlapping matches in a plain string. */
export function findInPlainText(
  text: string,
  query: string,
  options: FindPatternOptions,
): TextMatch[] {
  const re = buildFindRegex(query, options);
  if (!re || !text) return [];
  const out: TextMatch[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    if (m[0].length === 0) {
      // Avoid infinite loop on zero-width (e.g. regex `a*`)
      re.lastIndex += 1;
      continue;
    }
    out.push({
      index: m.index,
      length: m[0].length,
      matchText: m[0],
    });
  }
  return out;
}

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: "\u00a0",
};

/**
 * Decode the HTML entities of one text run. `map[i]` is the raw offset of
 * decoded code unit `i`; `map[text.length]` is `raw.length`. Unknown entities
 * stay literal.
 */
export function decodeHtmlText(raw: string): { text: string; map: number[] } {
  let text = "";
  const map: number[] = [];
  let i = 0;
  while (i < raw.length) {
    if (raw[i] === "&") {
      const semi = raw.indexOf(";", i + 1);
      if (semi > i + 1 && semi - i <= 12) {
        const name = raw.slice(i + 1, semi);
        let ch: string | undefined;
        if (/^#\d+$/.test(name)) {
          const code = Number.parseInt(name.slice(1), 10);
          if (code > 0 && code <= 0x10ffff) ch = String.fromCodePoint(code);
        } else if (/^#x[0-9a-f]+$/i.test(name)) {
          const code = Number.parseInt(name.slice(2), 16);
          if (code > 0 && code <= 0x10ffff) ch = String.fromCodePoint(code);
        } else {
          ch = NAMED_ENTITIES[name];
        }
        if (ch !== undefined) {
          for (let k = 0; k < ch.length; k++) {
            text += ch[k];
            map.push(i);
          }
          i = semi + 1;
          continue;
        }
      }
    }
    text += raw[i];
    map.push(i);
    i += 1;
  }
  map.push(raw.length);
  return { text, map };
}

/** Escape text for insertion into an HTML text node (as the editor serializes it). */
export function escapeHtmlText(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** Same rule as bodyToEditorHtml: a body starting with `<` is HTML, else legacy plain text. */
export function isHtmlBody(body: string): boolean {
  return body.trim().startsWith("<");
}

/**
 * Find matches only inside HTML text nodes (between tags). Entities are
 * decoded before matching (so `&` finds `&amp;` and nothing matches inside
 * an entity); indices/lengths are absolute raw offsets into the HTML string.
 */
export function findInHtml(
  html: string,
  query: string,
  options: FindPatternOptions,
): TextMatch[] {
  const re = buildFindRegex(query, options);
  if (!re || !html) return [];
  const out: TextMatch[] = [];
  let i = 0;
  while (i < html.length) {
    if (html[i] === "<") {
      const close = html.indexOf(">", i);
      i = close < 0 ? html.length : close + 1;
      continue;
    }
    const start = i;
    const nextTag = html.indexOf("<", i);
    const end = nextTag < 0 ? html.length : nextTag;
    const { text, map } = decodeHtmlText(html.slice(start, end));
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(text)) !== null) {
      if (m[0].length === 0) {
        re.lastIndex += 1;
        continue;
      }
      const rawStart = start + map[m.index]!;
      const rawEnd = start + map[m.index + m[0].length]!;
      const raw = html.slice(rawStart, rawEnd);
      out.push({
        index: rawStart,
        length: rawEnd - rawStart,
        matchText: m[0],
        ...(raw !== m[0] ? { rawText: raw } : {}),
      });
    }
    i = end;
  }
  return out;
}

type ReplaceOp = {
  index: number;
  length: number;
  replacement?: string;
  /** Text the op expects at `index` (raw match text); stale ops are skipped. */
  expect?: string;
};

/**
 * Replace selected ranges in a string. Ops applied right-to-left so earlier
 * indices stay valid. Overlapping ranges: later (higher index) wins first; an
 * op whose `expect` text is no longer there (stale, or overlapped) is skipped,
 * and the same range selected twice is applied once (M7).
 * Per-op `replacement` overrides the default when present (regex capture expand).
 * Returns the text and how many ops were applied.
 */
export function replaceAtIndicesCounted(
  text: string,
  ops: ReplaceOp[],
  replacement: string,
): { text: string; applied: number } {
  if (ops.length === 0) return { text, applied: 0 };
  const seen = new Set<string>();
  const unique = ops.filter((op) => {
    const key = `${op.index}:${op.length}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const sorted = unique.sort((a, b) => b.index - a.index);
  let result = text;
  let applied = 0;
  for (const op of sorted) {
    if (op.index < 0 || op.index + op.length > result.length) continue;
    // Offsets from an older search must not cut into text edited since.
    if (
      op.expect !== undefined &&
      result.slice(op.index, op.index + op.length) !== op.expect
    ) {
      continue;
    }
    const r = op.replacement !== undefined ? op.replacement : replacement;
    result =
      result.slice(0, op.index) + r + result.slice(op.index + op.length);
    applied += 1;
  }
  return { text: result, applied };
}

/** {@link replaceAtIndicesCounted} without the count. */
export function replaceAtIndices(
  text: string,
  ops: ReplaceOp[],
  replacement: string,
): string {
  return replaceAtIndicesCounted(text, ops, replacement).text;
}

/** Build a preview snippet with the match marked by «…». */
export function makeSnippet(
  text: string,
  match: TextMatch,
  radius = 36,
): string {
  const start = Math.max(0, match.index - radius);
  const end = Math.min(text.length, match.index + match.length + radius);
  let before = text.slice(start, match.index).replace(/\s+/g, " ");
  const mid = text
    .slice(match.index, match.index + match.length)
    .replace(/\s+/g, " ");
  let after = text
    .slice(match.index + match.length, end)
    .replace(/\s+/g, " ");
  // Don't show a word the radius cut in half ("…lked back"): drop it when
  // the context still has a whole word to show.
  const isWordAt = (i: number) => i >= 0 && i < text.length && /\S/.test(text[i]!);
  if (start > 0 && isWordAt(start - 1) && isWordAt(start)) {
    const sp = before.indexOf(" ");
    if (sp >= 0) before = before.slice(sp + 1);
  }
  if (end < text.length && isWordAt(end - 1) && isWordAt(end)) {
    const sp = after.lastIndexOf(" ");
    if (sp >= 0) after = after.slice(0, sp);
  }
  const prefix = start > 0 ? "…" : "";
  const suffix = end < text.length ? "…" : "";
  // No stray space between an ellipsis and the text ("… Heronry").
  const head = prefix ? before.trimStart() : before;
  const tail = suffix ? after.trimEnd() : after;
  return `${prefix}${head}«${mid}»${tail}${suffix}`.trim();
}

/** Tags whose boundaries separate words in the rendered text. */
const BLOCK_TAG = /^<\/?(?:p|div|h[1-6]|li|ul|ol|blockquote|pre|br|hr|tr|td|th|table|section|article|header|footer|figure|figcaption)\b/i;

/**
 * Rendered text of an HTML body (tags stripped, entities decoded; block tag
 * boundaries become a space) plus `plainAt[rawOffset]` for every raw offset
 * that starts a decoded character or ends a text run.
 */
export function htmlToPlainWithMap(html: string): {
  text: string;
  plainAt: Map<number, number>;
} {
  let text = "";
  const plainAt = new Map<number, number>();
  let i = 0;
  while (i < html.length) {
    if (html[i] === "<") {
      const close = html.indexOf(">", i);
      const end = close < 0 ? html.length : close + 1;
      if (BLOCK_TAG.test(html.slice(i, end)) && text && !text.endsWith(" ")) {
        text += " ";
      }
      i = end;
      continue;
    }
    const start = i;
    const nextTag = html.indexOf("<", i);
    const end = nextTag < 0 ? html.length : nextTag;
    const run = decodeHtmlText(html.slice(start, end));
    const base = text.length;
    for (let k = 0; k <= run.text.length; k++) {
      if (!plainAt.has(start + run.map[k]!)) plainAt.set(start + run.map[k]!, base + k);
    }
    text += run.text;
    i = end;
  }
  return { text, plainAt };
}

/**
 * Snippet for a match in an HTML body, built from the rendered text so no
 * tags / entities show; the «…» highlight still covers exactly the match.
 */
export function makeHtmlSnippet(
  html: string,
  match: TextMatch,
  radius = 36,
  /** Precomputed {@link htmlToPlainWithMap} of `html` (one parse per document). */
  plain: ReturnType<typeof htmlToPlainWithMap> = htmlToPlainWithMap(html),
): string {
  const { text, plainAt } = plain;
  const start = plainAt.get(match.index);
  const end = plainAt.get(match.index + match.length);
  if (start === undefined || end === undefined || end < start) {
    // Offsets from an older body: fall back to the decoded match alone.
    return `«${match.matchText.replace(/\s+/g, " ")}»`;
  }
  return makeSnippet(text, { index: start, length: end - start, matchText: match.matchText }, radius);
}

export type DocumentSearchInput = {
  id: string;
  title: string;
  body: string;
  kind: string;
  /** Soft-deleted docs must be skipped by caller; flag kept for safety. */
  deletedAt?: string | null;
};

/**
 * Collect document body (+ optional title) matches. Skips folders and
 * soft-deleted documents.
 */
export function collectDocumentMatches(
  documents: DocumentSearchInput[],
  options: FindReplaceOptions & { includeTitles?: boolean },
): FindMatch[] {
  const query = options.query;
  if (!query.trim()) return [];
  const matches: FindMatch[] = [];
  let seq = 0;

  for (const doc of documents) {
    if (doc.deletedAt) continue;
    if (doc.kind === "folder") continue;

    if (options.includeTitles !== false && doc.title) {
      const titleHits = findInPlainText(doc.title, query, options);
      for (const hit of titleHits) {
        matches.push({
          id: `doc:${doc.id}:title:${seq++}`,
          source: {
            kind: "document",
            documentId: doc.id,
            field: "title",
            documentTitle: doc.title,
          },
          match: hit,
          snippet: makeSnippet(doc.title, hit),
          selected: true,
        });
      }
    }

    if (doc.body) {
      // Legacy plain-text bodies are searched as text (I5).
      const html = isHtmlBody(doc.body);
      const bodyHits = html
        ? findInHtml(doc.body, query, options)
        : findInPlainText(doc.body, query, options);
      const plain = html && bodyHits.length ? htmlToPlainWithMap(doc.body) : null;
      for (const hit of bodyHits) {
        matches.push({
          id: `doc:${doc.id}:body:${seq++}`,
          source: {
            kind: "document",
            documentId: doc.id,
            field: "body",
            documentTitle: doc.title || "Untitled",
          },
          match: hit,
          snippet: plain
            ? makeHtmlSnippet(doc.body, hit, undefined, plain)
            : makeSnippet(doc.body, hit),
          selected: true,
        });
      }
    }
  }

  return matches;
}

/**
 * Enumerate safe Story Bible text fields (no ids, images, trash, flags).
 */
export function listBibleSearchFields(data: {
  overview: {
    braindump: string;
    genre: string;
    subgenre: string;
    styleSample: string;
  };
  characters: Array<{
    id: string;
    name: string;
    aliases?: string[];
    role: string;
    species: string;
    personality: string;
    appearance: string;
    relationshipLinks: Array<{ targetId: string; note: string }>;
  }>;
  world: {
    locations: Array<{
      id: string;
      name: string;
      aliases?: string[];
      notes: string;
    }>;
    magicRules: string;
    timeline: string;
  };
  /** Optional: Bible shapes from before the Factions tab have none. */
  factions?: Array<{
    id: string;
    name: string;
    aliases?: string[];
    type: string;
    description: string;
    goals: string;
  }>;
  items?: Array<{
    id: string;
    name: string;
    aliases?: string[];
    kind: string;
    description: string;
    notes: string;
  }>;
  lore?: Array<{
    id: string;
    name: string;
    aliases?: string[];
    summary: string;
    notes: string;
  }>;
  plot: {
    synopsis: string;
    beats: Array<{ id: string; title: string; summary?: string }>;
    scenes: Array<{
      id: string;
      title: string;
      pov: string;
      tense: string;
      location: string;
      beat: string;
    }>;
    outlineChapters: Array<{
      id: string;
      title: string;
      summary: string;
      pov: string;
      tense: string;
    }>;
  };
  keyDetails: string;
}): BibleFieldRef[] {
  const fields: BibleFieldRef[] = [];

  const push = (path: string, label: string, value: string | undefined) => {
    if (value == null || value === "") return;
    fields.push({ path, label, value });
  };

  push("overview.braindump", "Overview · Braindump", data.overview.braindump);
  push("overview.genre", "Overview · Genre", data.overview.genre);
  push("overview.subgenre", "Overview · Subgenre", data.overview.subgenre);
  push(
    "overview.styleSample",
    "Overview · Style sample",
    data.overview.styleSample,
  );
  push("keyDetails", "Key details", data.keyDetails);
  push("world.magicRules", "World · Magic rules", data.world.magicRules);
  push("world.timeline", "World · Timeline", data.world.timeline);
  push("plot.synopsis", "Plot · Synopsis", data.plot.synopsis);

  data.characters.forEach((c, i) => {
    const base = c.name.trim() || `Character ${i + 1}`;
    push(`characters.${i}.name`, `${base} · Name`, c.name);
    push(`characters.${i}.role`, `${base} · Role`, c.role);
    push(`characters.${i}.species`, `${base} · Species`, c.species);
    push(
      `characters.${i}.personality`,
      `${base} · Personality`,
      c.personality,
    );
    push(
      `characters.${i}.appearance`,
      `${base} · Appearance`,
      c.appearance,
    );
    (c.aliases ?? []).forEach((alias, ai) => {
      push(
        `characters.${i}.aliases.${ai}`,
        `${base} · Alias`,
        alias,
      );
    });
    c.relationshipLinks.forEach((link, li) => {
      push(
        `characters.${i}.relationshipLinks.${li}.note`,
        `${base} · Relationship note`,
        link.note,
      );
    });
  });

  data.world.locations.forEach((loc, i) => {
    const base = loc.name.trim() || `Location ${i + 1}`;
    push(`world.locations.${i}.name`, `${base} · Name`, loc.name);
    (loc.aliases ?? []).forEach((alias, ai) => {
      push(`world.locations.${i}.aliases.${ai}`, `${base} · Alias`, alias);
    });
    push(`world.locations.${i}.notes`, `${base} · Notes`, loc.notes);
  });

  (data.factions ?? []).forEach((f, i) => {
    const base = f.name.trim() || `Faction ${i + 1}`;
    push(`factions.${i}.name`, `${base} · Name`, f.name);
    (f.aliases ?? []).forEach((alias, ai) => {
      push(`factions.${i}.aliases.${ai}`, `${base} · Alias`, alias);
    });
    push(`factions.${i}.type`, `${base} · Type`, f.type);
    push(`factions.${i}.description`, `${base} · Description`, f.description);
    push(`factions.${i}.goals`, `${base} · Goals`, f.goals);
  });

  (data.items ?? []).forEach((item, i) => {
    const base = item.name.trim() || `Item ${i + 1}`;
    push(`items.${i}.name`, `${base} · Name`, item.name);
    push(`items.${i}.kind`, `${base} · Kind`, item.kind);
    push(`items.${i}.description`, `${base} · Description`, item.description);
    push(`items.${i}.notes`, `${base} · Notes`, item.notes);
  });

  (data.lore ?? []).forEach((lore, i) => {
    const base = lore.name.trim() || `Lore ${i + 1}`;
    push(`lore.${i}.name`, `${base} · Name`, lore.name);
    push(`lore.${i}.summary`, `${base} · Summary`, lore.summary);
    push(`lore.${i}.notes`, `${base} · Notes`, lore.notes);
  });

  data.plot.beats.forEach((b, i) => {
    const base = b.title.trim() || `Beat ${i + 1}`;
    push(`plot.beats.${i}.title`, `${base} · Title`, b.title);
    push(`plot.beats.${i}.summary`, `${base} · Summary`, b.summary);
  });

  data.plot.scenes.forEach((s, i) => {
    const base = s.title.trim() || `Scene ${i + 1}`;
    push(`plot.scenes.${i}.title`, `${base} · Title`, s.title);
    push(`plot.scenes.${i}.pov`, `${base} · POV`, s.pov);
    push(`plot.scenes.${i}.tense`, `${base} · Tense`, s.tense);
    push(`plot.scenes.${i}.location`, `${base} · Location`, s.location);
    push(`plot.scenes.${i}.beat`, `${base} · Beat`, s.beat);
  });

  data.plot.outlineChapters.forEach((ch, i) => {
    const base = ch.title.trim() || `Chapter ${i + 1}`;
    push(
      `plot.outlineChapters.${i}.title`,
      `Outline · ${base} · Title`,
      ch.title,
    );
    push(
      `plot.outlineChapters.${i}.summary`,
      `Outline · ${base} · Summary`,
      ch.summary,
    );
    push(
      `plot.outlineChapters.${i}.pov`,
      `Outline · ${base} · POV`,
      ch.pov,
    );
    push(
      `plot.outlineChapters.${i}.tense`,
      `Outline · ${base} · Tense`,
      ch.tense,
    );
  });

  return fields;
}

/** Collect Bible field matches. Does not include trash. */
export function collectBibleMatches(
  data: Parameters<typeof listBibleSearchFields>[0],
  options: FindReplaceOptions,
): FindMatch[] {
  const query = options.query;
  if (!query.trim()) return [];
  const fields = listBibleSearchFields(data);
  const matches: FindMatch[] = [];
  let seq = 0;
  for (const field of fields) {
    const hits = findInPlainText(field.value, query, options);
    for (const hit of hits) {
      matches.push({
        id: `bible:${field.path}:${seq++}`,
        source: {
          kind: "bible",
          path: field.path,
          label: field.label,
        },
        match: hit,
        snippet: makeSnippet(field.value, hit),
        selected: true,
      });
    }
  }
  return matches;
}

/** Human-readable location for a match. */
export function matchLocationLabel(m: FindMatch): string {
  if (m.source.kind === "document") {
    const title = m.source.documentTitle || "Untitled";
    return m.source.field === "title"
      ? `Doc · ${title} · title`
      : `Doc · ${title}`;
  }
  return `Bible · ${m.source.label}`;
}

export type DocumentPatch = {
  documentId: string;
  title?: string;
  body?: string;
  /** Replacements actually made in this document (stale matches excluded). */
  applied?: number;
};

function textMatchesToOps(
  matches: TextMatch[],
  replacement: string,
  expand?: ExpandReplacementOptions,
  /** Target is HTML: insert the replacement as escaped text (I5). */
  html = false,
): ReplaceOp[] {
  const ops: ReplaceOp[] = [];
  for (const m of matches) {
    // Skip hits that no longer fully match current find criteria (stale after
    // query/options change). Prevents corrupting text with partial $n expand.
    if (expand && !matchTextFullyMatchesFind(m.matchText, expand)) {
      continue;
    }
    const text = expand
      ? expandReplacement(m.matchText, replacement, expand)
      : replacement;
    ops.push({
      index: m.index,
      length: m.length,
      expect: m.rawText ?? m.matchText,
      replacement: html ? escapeHtmlText(text) : expand ? text : undefined,
    });
  }
  return ops;
}

/**
 * Apply selected document matches. Returns patches only for docs that change.
 * Title and body patches are independent per document.
 * Pass expand options when useRegex so `$1` / `$&` resolve per match.
 */
export function applyDocumentMatches(
  documents: DocumentSearchInput[],
  selected: FindMatch[],
  replacement: string,
  expand?: ExpandReplacementOptions,
): DocumentPatch[] {
  const docMatches = selected.filter((m) => m.source.kind === "document");
  if (docMatches.length === 0) return [];

  const byDoc = new Map<
    string,
    { title?: TextMatch[]; body?: TextMatch[] }
  >();

  for (const m of docMatches) {
    if (m.source.kind !== "document") continue;
    const entry = byDoc.get(m.source.documentId) ?? {};
    if (m.source.field === "title") {
      entry.title = entry.title ?? [];
      entry.title.push(m.match);
    } else {
      entry.body = entry.body ?? [];
      entry.body.push(m.match);
    }
    byDoc.set(m.source.documentId, entry);
  }

  const patches: DocumentPatch[] = [];
  for (const doc of documents) {
    const ops = byDoc.get(doc.id);
    if (!ops) continue;
    const patch: DocumentPatch = { documentId: doc.id };
    let applied = 0;
    if (ops.title?.length) {
      const next = replaceAtIndicesCounted(
        doc.title,
        textMatchesToOps(ops.title, replacement, expand),
        replacement,
      );
      applied += next.applied;
      if (next.text !== doc.title) patch.title = next.text;
    }
    if (ops.body?.length) {
      const next = replaceAtIndicesCounted(
        doc.body,
        textMatchesToOps(ops.body, replacement, expand, isHtmlBody(doc.body)),
        replacement,
      );
      applied += next.applied;
      if (next.text !== doc.body) patch.body = next.text;
    }
    if (patch.title !== undefined || patch.body !== undefined) {
      patch.applied = applied;
      patches.push(patch);
    }
  }
  return patches;
}

/** Set a nested value by dotted path (numeric segments = array indices). */
export function setByPath(root: unknown, path: string, value: unknown): void {
  const parts = path.split(".");
  let cur: unknown = root;
  for (let i = 0; i < parts.length - 1; i++) {
    const key = parts[i]!;
    if (cur == null || typeof cur !== "object") return;
    const asRec = cur as Record<string, unknown>;
    const next = asRec[key];
    if (next == null) return;
    cur = next;
  }
  if (cur == null || typeof cur !== "object") return;
  const last = parts[parts.length - 1]!;
  (cur as Record<string, unknown>)[last] = value;
}

/** Get nested value by dotted path. */
export function getByPath(root: unknown, path: string): unknown {
  const parts = path.split(".");
  let cur: unknown = root;
  for (const key of parts) {
    if (cur == null || typeof cur !== "object") return undefined;
    cur = (cur as Record<string, unknown>)[key];
  }
  return cur;
}

/**
 * Apply selected Bible matches. Deep-clones data first; never touches trash.
 * Returns new bible data object.
 * Pass expand options when useRegex so `$1` / `$&` resolve per match.
 */
export function applyBibleMatches<T extends object>(
  data: T,
  selected: FindMatch[],
  replacement: string,
  expand?: ExpandReplacementOptions,
): T {
  return applyBibleMatchesCounted(data, selected, replacement, expand).data;
}

/** {@link applyBibleMatches} plus how many replacements were actually made. */
export function applyBibleMatchesCounted<T extends object>(
  data: T,
  selected: FindMatch[],
  replacement: string,
  expand?: ExpandReplacementOptions,
): { data: T; applied: number } {
  const bibleMatches = selected.filter((m) => m.source.kind === "bible");
  if (bibleMatches.length === 0) return { data, applied: 0 };

  const clone = structuredClone(data) as T;

  const byPath = new Map<string, TextMatch[]>();
  for (const m of bibleMatches) {
    if (m.source.kind !== "bible") continue;
    const list = byPath.get(m.source.path) ?? [];
    list.push(m.match);
    byPath.set(m.source.path, list);
  }

  let applied = 0;
  const changedEntities = new Set<string>();
  for (const [path, matches] of byPath) {
    const current = getByPath(clone, path);
    if (typeof current !== "string") continue;
    const next = replaceAtIndicesCounted(
      current,
      textMatchesToOps(matches, replacement, expand),
      replacement,
    );
    applied += next.applied;
    if (next.text !== current) {
      setByPath(clone, path, next.text);
      const entity = ENTITY_NAME_PATH.exec(path);
      if (entity) changedEntities.add(entity[1]!);
    }
  }
  for (const base of changedEntities) tidyEntityAliases(clone, base);

  return { data: clone, applied };
}

/** `characters.N` / `world.locations.N` / `factions.N` of a name or alias field path. */
const ENTITY_NAME_PATH = /^((?:characters|world\.locations|factions)\.\d+)\.(?:name|aliases\.\d+)$/;

/**
 * After a replace touched an entry's name or aliases: drop aliases that are
 * empty, equal the name, or repeat an earlier alias (shared `foldName`), so
 * renaming "Gilded Heron" + alias "the Heron" to one new name leaves no
 * alias identical to the name. A location / faction left without aliases
 * loses the optional key (as the Bible editor does); characters keep `[]`.
 */
function tidyEntityAliases(root: unknown, base: string): void {
  const entry = getByPath(root, base) as
    | { name?: unknown; aliases?: unknown }
    | undefined;
  if (!entry || typeof entry !== "object" || !Array.isArray(entry.aliases)) return;
  const before: unknown[] = entry.aliases;
  const seen = new Set<string>([foldName(String(entry.name ?? ""))]);
  const kept: string[] = [];
  for (const raw of before) {
    const alias = String(raw ?? "").trim();
    const key = foldName(alias);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    kept.push(alias);
  }
  if (kept.length === before.length && kept.every((a, i) => a === before[i])) {
    return;
  }
  if (kept.length === 0 && (base.startsWith("world.locations.") || base.startsWith("factions."))) {
    delete entry.aliases;
  } else {
    entry.aliases = kept;
  }
}

/** Toggle / set selection helpers for UI. */
export function setMatchSelected(
  matches: FindMatch[],
  id: string,
  selected: boolean,
): FindMatch[] {
  return matches.map((m) => (m.id === id ? { ...m, selected } : m));
}

export function setAllMatchesSelected(
  matches: FindMatch[],
  selected: boolean,
): FindMatch[] {
  return matches.map((m) => ({ ...m, selected }));
}

export function countSelected(matches: FindMatch[]): number {
  return matches.filter((m) => m.selected).length;
}
