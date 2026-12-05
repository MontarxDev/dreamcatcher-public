import { splitSentences, type Sentence } from "@/domain/stt/repeatCollapse";

/**
 * Off-topic / ramble filter for a finished dictation (opt-in, default OFF).
 * A cheap deterministic pre-check vouches for clearly on-topic text so the
 * model only sees what it must; only tiny story context is ever sent.
 * Nothing here deletes text: held-out segments go to the "Set aside" list.
 */

export type RambleLabel = "on" | "off" | "unsure";

export type RambleContext = {
  title?: string;
  genre?: string;
  names: string[];
  summary?: string;
};

export type RambleSegment = {
  id: number;
  text: string;
  label: RambleLabel;
  source: "heuristic" | "ai" | "fallback";
  keep: boolean;
  /** True when a batch answer was unsure and the segment was then asked alone. */
  rechecked?: boolean;
};

const STOP = new Set(
  (
    "about above after again against also always among and another any are around because been before being between both but " +
    "can could did does doing done down during each even every from further had has have having here hers him himself his how " +
    "into its itself just like more most much must myself not now off once only other ought our ours out over own same shall she " +
    "should some such than that the their theirs them then there these they this those through too under until upon very was were " +
    "what when where which while who whom why will with would you your yours yourself then than still told said says"
  ).split(" "),
);

function stem(w: string): string {
  return w.length > 4 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w;
}

function tokens(text: string): string[] {
  return (text.toLowerCase().replace(/[’‘]/g, "'").match(/[a-z']+/g) ?? []).map(stem);
}

/** One group of lowercase needles per Story Bible entry (full name, first, last). */
function nameGroups(names: string[]): string[][] {
  const out: string[][] = [];
  for (const raw of names) {
    const n = raw.trim().toLowerCase();
    if (!n) continue;
    const g = new Set<string>([n]);
    const parts = n.split(/\s+/);
    if (parts.length > 1) {
      const first = parts[0]!;
      const last = parts[parts.length - 1]!;
      if (first.length >= 4) g.add(first);
      if (last.length >= 6) g.add(last);
    }
    out.push([...g]);
  }
  return out;
}

function vocabulary(ctx: RambleContext): Set<string> {
  const base = `${ctx.title ?? ""} ${ctx.genre ?? ""} ${ctx.summary ?? ""}`;
  return new Set(tokens(base).filter((w) => w.length >= 4 && !STOP.has(w)));
}

/** A sentence this long can hide an aside, so one name hit is not enough to vouch for it. */
export const LONG_SENTENCE_WORDS = 24;
/** Clauses shorter than this are merged into a neighbour before vouching. */
const MIN_CLAUSE_WORDS = 6;

const wordCount = (t: string) => t.split(/\s+/).filter(Boolean).length;

/**
 * True when a segment can be vouched for without a model: it mentions a
 * Story Bible name, or uses story vocabulary, or is too short to be worth
 * a model call. A LONG sentence (more than ~24 words) needs more than one
 * name hit: two different entries, or one entry plus a strong story word.
 */
export function heuristicOnTopic(
  text: string,
  ctx: RambleContext,
  minWords = 6,
): boolean {
  const toks = tokens(text);
  if (toks.length < minWords) return true;
  const joined = ` ${text.toLowerCase().replace(/[^a-z' ]+/g, " ").replace(/\s+/g, " ")} `;
  let entities = 0;
  for (const g of nameGroups(ctx.names)) {
    if (g.some((n) => joined.includes(` ${n} `))) entities++;
  }
  const vocab = vocabulary(ctx);
  let strong = 0;
  let weak = 0;
  const seen = new Set<string>();
  for (const t of toks) {
    if (seen.has(t) || !vocab.has(t)) continue;
    seen.add(t);
    if (t.length >= 6) strong++;
    else weak++;
  }
  if (wordCount(text) > LONG_SENTENCE_WORDS) {
    return entities >= 2 || (entities >= 1 && strong >= 1) || strong >= 3;
  }
  return entities >= 1 || strong >= 1 || weak >= 2;
}

type Piece = { text: string; gap: string; clause: boolean };

const CLAUSE_MARK = /\s+(?=(?:anyway|anyways|any way|by the way|speaking of)\b)/gi;

/** Split one long sentence at commas / dashes / "anyway"; bits under 6 words are merged. */
function splitClauses(sentence: Sentence): Piece[] {
  const t = sentence.text;
  const cuts: Array<{ end: number; gapEnd: number }> = [];
  for (const m of t.matchAll(/[,;:—–]+\s+/g)) {
    cuts.push({ end: m.index! + m[0].trimEnd().length, gapEnd: m.index! + m[0].length });
  }
  for (const m of t.matchAll(CLAUSE_MARK)) {
    if (m.index! > 0) cuts.push({ end: m.index!, gapEnd: m.index! + m[0].length });
  }
  cuts.sort((a, b) => a.end - b.end);
  const raw: Array<{ text: string; gap: string }> = [];
  let start = 0;
  for (const c of cuts) {
    if (c.end <= start) continue;
    raw.push({ text: t.slice(start, c.end), gap: t.slice(c.end, c.gapEnd) });
    start = c.gapEnd;
  }
  raw.push({ text: t.slice(start), gap: "" });
  const merged: Array<{ text: string; gap: string }> = [];
  let buf: { text: string; gap: string } | null = null;
  for (const r of raw) {
    buf = buf ? { text: buf.text + buf.gap + r.text, gap: r.gap } : r;
    if (wordCount(buf.text) >= MIN_CLAUSE_WORDS) {
      merged.push(buf);
      buf = null;
    }
  }
  if (buf) {
    const last = merged.pop();
    merged.push(last ? { text: last.text + last.gap + buf.text, gap: buf.gap } : buf);
  }
  if (merged.length < 2) return [{ text: t, gap: sentence.gap, clause: false }];
  merged[merged.length - 1]!.gap = sentence.gap;
  return merged.map((m) => ({ ...m, clause: true }));
}

/**
 * Group sentences into small numbered chunks. A sentence is never split,
 * unless `clauses` is on and it is long: then its clauses become one segment
 * each, so an aside glued into a sentence can be judged on its own. With
 * `clauses` on, every sentence of 6+ words is also its own segment, so a ramble
 * is never held together with the story sentence next to it; only tiny
 * sentences ("Okay then.") are grouped.
 */
export function segmentTranscript(
  text: string,
  maxWords = 40,
  opts: { clauses?: boolean } = {},
): Array<{ id: number; text: string }> {
  if (!text.trim()) return [];
  const pieces: Piece[] = splitSentences(text).flatMap((s) =>
    opts.clauses && wordCount(s.text) > LONG_SENTENCE_WORDS
      ? splitClauses(s)
      : [{ text: s.text, gap: s.gap, clause: false }],
  );
  const segs: Array<{ id: number; text: string }> = [];
  let cur = "";
  let curWords = 0;
  let curGap = "";
  const flush = () => {
    if (cur) segs.push({ id: segs.length + 1, text: cur });
    cur = "";
    curWords = 0;
    curGap = "";
  };
  for (const p of pieces) {
    const w = wordCount(p.text);
    if (p.clause || (opts.clauses && w >= MIN_CLAUSE_WORDS)) {
      flush();
      cur = p.text;
      flush();
      continue;
    }
    if (cur && curWords + w > maxWords) flush();
    cur = cur ? cur + curGap + p.text : p.text;
    curWords += w;
    curGap = p.gap;
  }
  flush();
  return segs;
}

const MAX_NAMES = 30;
const MAX_SUMMARY = 400;
const MAX_SEG_CHARS = 500;

export function buildRamblePrompt(
  segs: Array<{ id: number; text: string }>,
  ctx: RambleContext,
): { system: string; prompt: string } {
  const system =
    "You help a fiction author who dictated by voice. For each numbered segment decide if it belongs to the story being written " +
    '("on"), is an unrelated aside/ramble about something else ("off"), or you cannot tell ("unsure"). ' +
    'Reply with ONLY a JSON array like [{"id":1,"label":"on"}]. Never rewrite or answer the text.';
  const lines = [
    `Story title: ${ctx.title || "(untitled)"}`,
    ctx.genre ? `Genre: ${ctx.genre}` : "",
    ctx.names.length
      ? `Characters and places: ${ctx.names.slice(0, MAX_NAMES).join(", ")}`
      : "",
    ctx.summary ? `Current chapter: ${ctx.summary.slice(0, MAX_SUMMARY)}` : "",
    "",
    "Segments:",
    ...segs.map((s) => `[${s.id}] ${s.text.slice(0, MAX_SEG_CHARS)}`),
  ].filter((l, i, a) => l !== "" || a[i - 1] !== "");
  return { system, prompt: lines.join("\n") };
}

function normLabel(v: unknown): RambleLabel {
  const s = String(v ?? "").trim().toLowerCase();
  if (/^on(\b|-)/.test(s) || s === "on") return "on";
  if (/^off(\b|-)/.test(s) || s === "off") return "off";
  return "unsure";
}

export function parseRambleResponse(
  raw: string,
  ids: number[],
): Record<number, RambleLabel> {
  const out: Record<number, RambleLabel> = {};
  for (const id of ids) out[id] = "unsure";
  const text = raw.replace(/```(?:json)?/gi, " ");
  const tryParse = (s: string): unknown => {
    try {
      return JSON.parse(s);
    } catch {
      return undefined;
    }
  };
  let data: unknown;
  const a0 = text.indexOf("[");
  const a1 = text.lastIndexOf("]");
  if (a0 >= 0 && a1 > a0) data = tryParse(text.slice(a0, a1 + 1));
  if (data === undefined) {
    const o0 = text.indexOf("{");
    const o1 = text.lastIndexOf("}");
    if (o0 >= 0 && o1 > o0) data = tryParse(text.slice(o0, o1 + 1));
  }
  // Small models often answer with bare labels in order: ["off","on"] or [{"label":"on"}].
  if (Array.isArray(data) && data.length === ids.length && data.length > 0) {
    const bare = data.every(
      (it) =>
        typeof it === "string" ||
        (!!it && typeof it === "object" && !("id" in it) && "label" in it),
    );
    if (bare) {
      data.forEach((it, i) => {
        const label = typeof it === "string" ? it : (it as { label?: unknown }).label;
        out[ids[i]!] = normLabel(label);
      });
      return out;
    }
  }
  const set = (id: unknown, label: unknown) => {
    const n = Number(id);
    if (ids.includes(n)) out[n] = normLabel(label);
  };
  const looksLikeOneItem =
    !!data && typeof data === "object" && !Array.isArray(data) && ("id" in data || "label" in data);
  if (data === undefined || looksLikeOneItem) {
    // Cut-off or malformed reply: salvage every complete {"id":N,"label":"x"} pair.
    const re1 = /["']?id["']?\s*:\s*["']?(\d+)["']?\s*,\s*["']?label["']?\s*:\s*["']([a-zA-Z-]+)["']/g;
    const re2 = /["']?label["']?\s*:\s*["']([a-zA-Z-]+)["']\s*,\s*["']?id["']?\s*:\s*["']?(\d+)/g;
    let m: RegExpExecArray | null;
    while ((m = re1.exec(text))) set(m[1], m[2]);
    while ((m = re2.exec(text))) set(m[2], m[1]);
    // [id,"label"] pairs, as some small models answer
    const re3 = /\[\s*["']?(\d+)["']?\s*,\s*["']([a-zA-Z-]+)["']\s*\]/g;
    while ((m = re3.exec(text))) set(m[1], m[2]);
    return out;
  }
  if (Array.isArray(data)) {
    for (const it of data) {
      if (Array.isArray(it) && it.length === 2) set(it[0], it[1]);
      else if (it && typeof it === "object") {
        set((it as { id?: unknown }).id, (it as { label?: unknown }).label);
      }
    }
  } else if (data && typeof data === "object") {
    for (const [k, v] of Object.entries(data as Record<string, unknown>)) set(k, v);
  }
  return out;
}

const PROVIDER_NAMES: Record<string, string> = {
  grok: "xAI Grok",
  openai: "OpenAI",
  anthropic: "Anthropic",
  gemini: "Google Gemini",
  custom: "your custom endpoint",
};

export type RamblePlan = {
  provider: "local" | "cloud";
  leavesComputer: boolean;
  label: string;
};

/**
 * Local (Ollama) unless the user explicitly chose Cloud mode in Settings → AI.
 * Hybrid counts as local here: this tool never silently goes to the cloud.
 */
export function planRambleProvider(ai: {
  mode: "local" | "cloud" | "hybrid";
  cloudProvider: string;
  ollamaModel: string;
}): RamblePlan {
  if (ai.mode === "cloud") {
    const name = PROVIDER_NAMES[ai.cloudProvider] ?? ai.cloudProvider;
    return {
      provider: "cloud",
      leavesComputer: true,
      label: `Transcript text (not audio) will be sent to ${name} — it leaves this computer and uses a few of your tokens (billed by ${name}).`,
    };
  }
  return {
    provider: "local",
    leavesComputer: false,
    label: `Uses your local model (Ollama: ${ai.ollamaModel}) — text stays on this computer.`,
  };
}

/** Extra calls for segments the batch left unsure; the cost and privacy are those of `chat`. */
export const RECHECK_MAX_DEFAULT = 8;
const RECHECK_MAX_TOKENS = 12;

export type ClassifyDeps = {
  chat: (system: string, prompt: string, opts?: { maxTokens?: number }) => Promise<string>;
  /** Max one-at-a-time re-asks per dictation (default 8; 0 = off). */
  recheckMax?: number;
  batchSize?: number;
  maxWords?: number;
  minWords?: number;
};

export type RecheckStats = {
  /** Extra one-segment calls made. */
  asked: number;
  /** Of those, how many came back on/off. */
  resolved: number;
  stillUnsure: number;
  /** Unsure segments not re-asked because the cap was reached or a call failed. */
  skipped: number;
  /** A re-check call failed, so no more were tried. */
  failed: boolean;
};

const NO_RECHECK: RecheckStats = { asked: 0, resolved: 0, stillUnsure: 0, skipped: 0, failed: false };

export type ClassifyResult = {
  segments: RambleSegment[];
  skippedAi: boolean;
  /** Batch calls plus re-check calls. */
  aiCalls: number;
  error?: string;
  recheck: RecheckStats;
};

const RECHECK_SYSTEM =
  "You help a fiction author who dictated by voice. Decide if the ONE numbered segment belongs to the story being written " +
  '("on"), is an unrelated aside/ramble about something else ("off"), or you cannot tell ("unsure"). ' +
  "Reply with ONE word only: on, off or unsure. Never rewrite or answer the text.";

/** A whole reply that is just one label (quotes / period / "-topic" allowed); else a JSON answer; else unsure. */
export function parseSingleLabel(raw: string, id: number): RambleLabel {
  const m = /^[\s"'`\[]*(on|off|unsure)(?:[-\s]?topic)?[\s"'`\].!]*$/i.exec(raw.trim());
  if (m) return m[1]!.toLowerCase() as RambleLabel;
  return parseRambleResponse(raw, [id])[id] ?? "unsure";
}

export async function classifyRambles(
  text: string,
  ctx: RambleContext,
  deps: ClassifyDeps,
): Promise<ClassifyResult> {
  const base = segmentTranscript(text, deps.maxWords ?? 20, { clauses: true });
  const segments: RambleSegment[] = base.map((s) => {
    // vouched only if EVERY sentence in the chunk is clearly on-topic
    const vouched = splitSentences(s.text).every((x) =>
      heuristicOnTopic(x.text, ctx, deps.minWords ?? 6),
    );
    return {
      id: s.id,
      text: s.text,
      label: vouched ? "on" : "unsure",
      source: vouched ? "heuristic" : "fallback",
      keep: true,
    };
  });
  const pending = segments.filter((s) => s.source === "fallback");
  if (pending.length === 0) return { segments, skippedAi: true, aiCalls: 0, recheck: NO_RECHECK };

  const size = Math.max(1, deps.batchSize ?? 8);
  let calls = 0;
  try {
    for (let i = 0; i < pending.length; i += size) {
      const batch = pending.slice(i, i + size);
      const { system, prompt } = buildRamblePrompt(batch, ctx);
      calls++;
      const raw = await deps.chat(system, prompt);
      const labels = parseRambleResponse(raw, batch.map((b) => b.id));
      for (const seg of batch) {
        seg.label = labels[seg.id] ?? "unsure";
        seg.source = "ai";
        seg.keep = seg.label === "on";
      }
    }
  } catch (err) {
    for (const seg of pending) {
      if (seg.source === "fallback") {
        seg.label = "unsure";
        seg.keep = true;
      }
    }
    return {
      segments,
      skippedAi: false,
      aiCalls: calls,
      error: err instanceof Error ? err.message : String(err),
      recheck: NO_RECHECK,
    };
  }
  const recheck = await recheckUnsure(segments, ctx, deps);
  return { segments, skippedAi: false, aiCalls: calls + recheck.asked, recheck };
}

/**
 * Ask about each segment the batch left "unsure" again, alone, with the same
 * tiny context. Only on/off answers change a segment; anything else (still
 * unsure, junk, a failed call) leaves it held for review. Never deletes text.
 */
async function recheckUnsure(
  segments: RambleSegment[],
  ctx: RambleContext,
  deps: ClassifyDeps,
): Promise<RecheckStats> {
  const cap = Math.max(0, Math.floor(deps.recheckMax ?? RECHECK_MAX_DEFAULT));
  const todo = segments.filter((s) => s.source === "ai" && s.label === "unsure");
  const stats: RecheckStats = { ...NO_RECHECK };
  for (const seg of todo) {
    if (stats.asked >= cap || stats.failed) {
      stats.skipped++;
      continue;
    }
    stats.asked++;
    try {
      const { prompt } = buildRamblePrompt([{ id: seg.id, text: seg.text }], ctx);
      const raw = await deps.chat(RECHECK_SYSTEM, prompt, { maxTokens: RECHECK_MAX_TOKENS });
      const label = parseSingleLabel(raw, seg.id);
      seg.rechecked = true;
      if (label === "on" || label === "off") {
        seg.label = label;
        seg.keep = label === "on";
        stats.resolved++;
      } else {
        stats.stillUnsure++;
      }
    } catch {
      stats.failed = true;
    }
  }
  return stats;
}

export function splitKept(segments: RambleSegment[]): {
  kept: string;
  setAside: RambleSegment[];
} {
  return {
    kept: segments.filter((s) => s.keep).map((s) => s.text).join(" "),
    setAside: segments.filter((s) => !s.keep),
  };
}
