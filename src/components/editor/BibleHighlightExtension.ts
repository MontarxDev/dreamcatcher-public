import { Extension } from "@tiptap/core";
import type { Node } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import type { Transaction } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import type { EditorView } from "@tiptap/pm/view";
import { collectBibleEntityNames } from "@/domain/bible/bibleEntityMentions";
import { buildHoverLookup } from "@/domain/bible/bibleHoverBlurb";
import type { StoryBibleData } from "@/domain/bible/types";

export type BibleHighlightOptions = {
  getBible: () => StoryBibleData | null;
  enabled: boolean;
};

const key = new PluginKey<BibleHighlightState>("bibleHighlight");

/** Cap names in the alternation regex to avoid pathological compile/match cost. */
const MAX_NAMES = 48;
/** Debounce a local rebuild after typing (ms). */
const REBUILD_MS = 220;
/**
 * Hold the full-document scan while keys are landing, and for a second after
 * the last one. A 150k-word chapter is ~13k underlines; mapping or painting
 * that set in the same frames as typing was a multi-hundred-ms hitch.
 */
const SCAN_RESUME_MS = 1000;

/**
 * One slice per frame. A full rebuild of the synthetic 150k-word chapter
 * created ~13k inline decorations in a single task (~692ms). Eight blocks or
 * forty underlines stays on the order of a few milliseconds.
 */
export const BIBLE_HIGHLIGHT_LIMITS = { maxBlocks: 8, maxDecos: 40 };

const REFRESH_META = "bibleHighlightRefresh";
const SLICE_META = "bibleHighlightSlice";

export type HighlightSpan = { from: number; to: number };

type BibleHighlightState = {
  decos: DecorationSet;
  /** Textblocks edited since the last local rebuild. */
  dirty: HighlightSpan[];
  /** Next document position of the background scan, or null when it is caught up. */
  scanFrom: number | null;
};

type HighlightSlice = {
  from: number;
  to: number;
  decorations: Decoration[];
  scanFrom: number | null;
  dirty: HighlightSpan[];
};

export type PlannedHighlightSlice = {
  from: number;
  to: number;
  decorations: Decoration[];
  /** True when this call consumed everything up to `until`. */
  reachedUntil: boolean;
};

function collectNames(bible: StoryBibleData): string[] {
  // Shared with Draft scene Detection underlines.
  return collectBibleEntityNames(bible).slice(0, MAX_NAMES);
}

let cachedNameKey = "";
let cachedRe: RegExp | null = null;

function namesRegex(names: string[]): RegExp | null {
  if (names.length === 0) return null;
  const key = names.join("\n");
  if (cachedRe && key === cachedNameKey) return cachedRe;
  const escaped = names.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  cachedNameKey = key;
  cachedRe = new RegExp(`\\b(${escaped.join("|")})\\b`, "gi");
  return cachedRe;
}

function idleState(): BibleHighlightState {
  return { decos: DecorationSet.empty, dirty: [], scanFrom: null };
}

/** Expand a position to the top-level textblock that contains it. */
export function coverTextblocks(doc: Node, from: number, to: number): HighlightSpan {
  const max = doc.content.size;
  if (max === 0 || doc.childCount === 0) return { from: 0, to: 0 };
  const into = (pos: number) => {
    if (pos <= 0) return Math.min(1, max);
    if (pos >= max) return max - 1;
    return pos;
  };
  const $a = doc.resolve(into(from));
  const $b = doc.resolve(into(to));
  const start = $a.depth > 0 ? $a.before(1) : 0;
  // `before` is the token before the block. The block's interior starts one
  // position later; decorations live in the interior, and the slice end is
  // the position after the block so the next child is not included.
  const startPos = $a.depth > 0 ? $a.start(1) - 1 : 0;
  const endPos = $b.depth > 0 ? $b.end(1) + 1 : max;
  const lo = Math.max(0, Math.min(startPos, start));
  return { from: lo, to: Math.max(lo, Math.min(max, endPos)) };
}

function mergeHighlightSpans(spans: HighlightSpan[]): HighlightSpan[] {
  const sorted = spans
    .filter((span) => span.to > span.from)
    .sort((a, b) => a.from - b.from || a.to - b.to);
  const out: HighlightSpan[] = [];
  for (const span of sorted) {
    const last = out[out.length - 1];
    if (last && span.from <= last.to) last.to = Math.max(last.to, span.to);
    else out.push({ from: span.from, to: span.to });
  }
  return out;
}

/** Block ranges touched by this transaction, in the document after the change. */
export function changedBlockRanges(tr: Transaction): HighlightSpan[] {
  const ranges: HighlightSpan[] = [];
  for (let i = 0; i < tr.mapping.maps.length; i++) {
    const map = tr.mapping.maps[i];
    if (!map) continue;
    map.forEach((_oldStart, _oldEnd, newStart, newEnd) => {
      const later = tr.mapping.slice(i + 1);
      const from = later.map(newStart, -1);
      const to = later.map(Math.max(newStart, newEnd), 1);
      ranges.push(coverTextblocks(tr.doc, from, to));
    });
  }
  return mergeHighlightSpans(ranges);
}

function pushBlockMatches(
  block: Node,
  blockStart: number,
  regionFrom: number,
  regionTo: number,
  decorations: Decoration[],
  maxDecos: number,
  re: RegExp,
  blurbs: Map<string, string>,
): number | null {
  let resumeAt: number | null = null;
  block.descendants((child, rel) => {
    if (resumeAt != null) return false;
    if (!child.isText || !child.text) return;
    const origin = blockStart + 1 + rel;
    const text = child.text;
    const localFrom = Math.max(0, regionFrom - origin);
    const localTo = Math.min(text.length, regionTo - origin);
    if (localTo <= localFrom) return;
    re.lastIndex = localFrom;
    let match: RegExpExecArray | null;
    while ((match = re.exec(text)) !== null) {
      if (match.index < localFrom) {
        if (match[0].length === 0) re.lastIndex += 1;
        continue;
      }
      if (match.index >= localTo) break;
      const absFrom = origin + match.index;
      const absTo = absFrom + match[0].length;
      if (absTo > regionTo) break;
      if (decorations.length >= maxDecos) {
        resumeAt = absFrom;
        return false;
      }
      const blurb = blurbs.get(match[0].toLowerCase()) ?? "Story Bible character";
      decorations.push(
        Decoration.inline(absFrom, absTo, {
          class: "dc-bible-hit",
          // Rich card replaces the native tooltip (BibleHoverCard); keep the
          // short blurb for assistive tech.
          "aria-description": blurb,
        }),
      );
      if (match[0].length === 0) re.lastIndex += 1;
    }
  });
  return resumeAt;
}

/**
 * Underlines for a bounded slice of `doc`, starting at `from` and stopping at
 * `until` (default: the end of the document). One call never walks more than
 * {@link BIBLE_HIGHLIGHT_LIMITS} blocks or matches, so a long chapter cannot
 * rebuild every underline in one frame.
 */
export function planHighlightSlice(
  doc: Node,
  from: number,
  bible: StoryBibleData,
  opts?: { maxBlocks?: number; maxDecos?: number; until?: number },
): PlannedHighlightSlice {
  const maxBlocks = opts?.maxBlocks ?? BIBLE_HIGHLIGHT_LIMITS.maxBlocks;
  const maxDecos = opts?.maxDecos ?? BIBLE_HIGHLIGHT_LIMITS.maxDecos;
  const until = Math.max(0, Math.min(opts?.until ?? doc.content.size, doc.content.size));
  const start = Math.max(0, Math.min(from, until));
  if (start >= until || doc.childCount === 0) {
    return { from: start, to: until, decorations: [], reachedUntil: true };
  }
  const re = namesRegex(collectNames(bible));
  if (!re) return { from: start, to: until, decorations: [], reachedUntil: true };
  const blurbs = buildHoverLookup(bible);
  const decorations: Decoration[] = [];
  let pos = 0;
  let taken = 0;
  let to = start;
  let stopped = false;

  for (let i = 0; i < doc.childCount; i++) {
    const block = doc.child(i);
    const blockStart = pos;
    const blockEnd = pos + block.nodeSize;
    pos = blockEnd;
    if (blockEnd <= start) continue;
    if (blockStart >= until) break;
    if (taken >= maxBlocks || decorations.length >= maxDecos) {
      stopped = true;
      break;
    }
    const regionFrom = Math.max(start, blockStart);
    const regionTo = Math.min(until, blockEnd);
    const resumeAt = pushBlockMatches(
      block,
      blockStart,
      regionFrom,
      regionTo,
      decorations,
      maxDecos,
      re,
      blurbs,
    );
    if (resumeAt != null) {
      to = Math.max(start + 1, Math.min(resumeAt, until));
      stopped = true;
      break;
    }
    taken += 1;
    to = regionTo;
  }

  if (!stopped) to = until;
  if (stopped && to <= start) to = Math.min(until, start + 1);
  return { from: start, to, decorations, reachedUntil: !stopped };
}

/** Rebuild one bounded piece of the dirty list. `remaining` is what is left. */
export function planDirtySlice(
  doc: Node,
  dirty: HighlightSpan[],
  bible: StoryBibleData,
  opts?: { maxBlocks?: number; maxDecos?: number },
): { from: number; to: number; decorations: Decoration[]; remaining: HighlightSpan[] } {
  const [first, ...rest] = dirty;
  if (!first || first.to <= first.from) {
    return { from: 0, to: 0, decorations: [], remaining: rest };
  }
  const slice = planHighlightSlice(doc, first.from, bible, { ...opts, until: first.to });
  const remaining = slice.reachedUntil
    ? rest
    : [{ from: slice.to, to: first.to }, ...rest];
  return {
    from: slice.from,
    to: slice.to,
    decorations: slice.decorations,
    remaining: mergeHighlightSpans(remaining),
  };
}

function replaceRange(
  decos: DecorationSet,
  doc: Node,
  from: number,
  to: number,
  next: readonly Decoration[],
): DecorationSet {
  const end = Math.max(from, to);
  if (end <= from && next.length === 0) return decos;
  const found = decos
    .find(from, end)
    .filter((deco) => deco.from < end && deco.to > from);
  let updated = found.length > 0 ? decos.remove(found) : decos;
  if (next.length > 0) updated = updated.add(doc, next as Decoration[]);
  return updated;
}

/**
 * Underline Story Bible character/location names in the manuscript.
 * Typing rebuilds the edited textblocks only. A bible load walks the document
 * in idle slices (one slice per frame), and that walk waits until typing pauses.
 * Dispatch `bibleHighlightRefresh` when bible data changes.
 */
export const BibleHighlightExtension = Extension.create<BibleHighlightOptions>({
  name: "bibleHighlight",

  addOptions() {
    return {
      getBible: () => null,
      enabled: true,
    };
  },

  addProseMirrorPlugins() {
    const getBible = () => this.options.getBible();
    const isEnabled = () => this.options.enabled;

    return [
      new Plugin<BibleHighlightState>({
        key,
        state: {
          init: () => idleState(),
          apply(tr, old, _prev, newState) {
            if (!isEnabled() || !getBible()) return idleState();
            if (tr.getMeta(REFRESH_META)) return { decos: DecorationSet.empty, dirty: [], scanFrom: 0 };
            const slice = tr.getMeta(SLICE_META) as HighlightSlice | undefined;
            if (slice) {
              return {
                decos: replaceRange(old.decos, newState.doc, slice.from, slice.to, slice.decorations),
                dirty: slice.dirty,
                scanFrom: slice.scanFrom,
              };
            }
            if (!tr.docChanged) return old;
            const scanFrom =
              old.scanFrom == null
                ? null
                : Math.min(newState.doc.content.size, tr.mapping.map(old.scanFrom, 1));
            const mappedDirty = old.dirty.map((span) =>
              coverTextblocks(
                newState.doc,
                tr.mapping.map(span.from, -1),
                tr.mapping.map(span.to, 1),
              ),
            );
            return {
              decos: old.decos.map(tr.mapping, newState.doc),
              dirty: mergeHighlightSpans([...mappedDirty, ...changedBlockRanges(tr)]),
              scanFrom: scanFrom != null && scanFrom >= newState.doc.content.size ? null : scanFrom,
            };
          },
        },
        view() {
          let soon = false;
          let working = false;
          let paused = false;
          let dirtyDue = false;
          let rafId = 0;
          let idleId: number | null = null;
          let timer: ReturnType<typeof setTimeout> | null = null;
          let dirtyTimer: ReturnType<typeof setTimeout> | null = null;
          let resumeTimer: ReturnType<typeof setTimeout> | null = null;

          const cancelSoon = () => {
            soon = false;
            if (rafId) {
              if (typeof cancelAnimationFrame === "function") cancelAnimationFrame(rafId);
              rafId = 0;
            }
            if (idleId != null) {
              if (typeof cancelIdleCallback === "function") cancelIdleCallback(idleId);
              idleId = null;
            }
            if (timer) {
              clearTimeout(timer);
              timer = null;
            }
          };

          const scheduleSoon = (target: EditorView) => {
            if (soon) return;
            soon = true;
            const run = () => {
              soon = false;
              rafId = 0;
              idleId = null;
              timer = null;
              runWork(target);
            };
            const arm = () => {
              rafId = 0;
              if (!target.dom.isConnected) {
                soon = false;
                return;
              }
              if (typeof requestIdleCallback === "function") {
                idleId = requestIdleCallback(() => run(), { timeout: 48 });
              } else {
                timer = setTimeout(run, 0);
              }
            };
            if (typeof requestAnimationFrame === "function") {
              rafId = requestAnimationFrame(arm);
            } else {
              arm();
            }
          };

          const runWork = (target: EditorView) => {
            if (!target.dom.isConnected) return;
            if (working) {
              if (!soon) {
                soon = true;
                timer = setTimeout(() => {
                  timer = null;
                  soon = false;
                  runWork(target);
                }, 0);
              }
              return;
            }
            working = true;
            try {
              const bible = getBible();
              const st = key.getState(target.state);
              if (!isEnabled() || !bible || !st) return;
              if (dirtyDue && st.dirty.length > 0) {
                const planned = planDirtySlice(target.state.doc, st.dirty, bible);
                target.dispatch(
                  target.state.tr.setMeta(SLICE_META, {
                    from: planned.from,
                    to: planned.to,
                    decorations: planned.decorations,
                    scanFrom: st.scanFrom,
                    dirty: planned.remaining,
                  } satisfies HighlightSlice),
                );
                if (planned.remaining.length > 0) scheduleSoon(target);
                else dirtyDue = false;
                return;
              }
              if (paused || st.scanFrom == null) return;
              const planned = planHighlightSlice(target.state.doc, st.scanFrom, bible);
              const nextScan = planned.reachedUntil ? null : planned.to;
              target.dispatch(
                target.state.tr.setMeta(SLICE_META, {
                  from: planned.from,
                  to: planned.to,
                  decorations: planned.decorations,
                  scanFrom: nextScan,
                  dirty: key.getState(target.state)?.dirty ?? st.dirty,
                } satisfies HighlightSlice),
              );
              if (nextScan != null && !paused) scheduleSoon(target);
            } finally {
              working = false;
            }
          };

          const pauseForTyping = (target: EditorView) => {
            paused = true;
            cancelSoon();
            if (resumeTimer) clearTimeout(resumeTimer);
            resumeTimer = setTimeout(() => {
              resumeTimer = null;
              paused = false;
              if (!target.dom.isConnected) return;
              const st = key.getState(target.state);
              if (st?.scanFrom != null) scheduleSoon(target);
            }, SCAN_RESUME_MS);
          };

          const scheduleDirty = (target: EditorView) => {
            dirtyDue = false;
            if (dirtyTimer) clearTimeout(dirtyTimer);
            dirtyTimer = setTimeout(() => {
              dirtyTimer = null;
              dirtyDue = true;
              scheduleSoon(target);
            }, REBUILD_MS);
          };

          return {
            update(next, prev) {
              if (working) return;
              if (!isEnabled()) {
                cancelSoon();
                return;
              }
              const st = key.getState(next.state);
              if (!st) return;
              if (!next.state.doc.eq(prev.doc)) {
                pauseForTyping(next);
                if (st.dirty.length > 0) scheduleDirty(next);
                return;
              }
              if (!paused && st.scanFrom != null) scheduleSoon(next);
            },
            destroy() {
              cancelSoon();
              if (dirtyTimer) clearTimeout(dirtyTimer);
              if (resumeTimer) clearTimeout(resumeTimer);
              dirtyTimer = null;
              resumeTimer = null;
            },
          };
        },
        props: {
          decorations(state) {
            return key.getState(state)?.decos ?? DecorationSet.empty;
          },
        },
      }),
    ];
  },
});
