import { htmlToProsePlain } from "@/domain/analyze/htmlToPlain";
import { chunkHash, djb2 } from "@/domain/bibleScan/chunkHash";
import type { ScanChunk } from "@/domain/bibleScan/types";
import {
  CHAPTER_SYNC_MAX_WORDS,
  capChapterPlain,
} from "@/domain/bibleSync/chapterSyncText";

/** A long chapter's part normally ends (content-defined cut) from this size on. */
export const CHUNK_MIN_WORDS = 1200;
/**
 * Rarer "anchor" paragraphs (hash ≡ 0 mod 16) cut from this size on, so the
 * parts after an edit fall back into step sooner.
 */
export const CHUNK_ANCHOR_MIN_WORDS = 400;

function wordCount(s: string): number {
  const t = s.trim();
  return t ? t.split(/\s+/).length : 0;
}

/** Split one over-long paragraph on sentence, then word, boundaries. */
function splitGiant(para: string, max: number): string[] {
  const sentences = para.split(/(?<=[.!?…]["'”’)\]]*)\s+/).filter((s) => s.trim());
  const pieces: string[] = [];
  let cur: string[] = [];
  let acc = 0;
  const flush = () => {
    if (cur.length) pieces.push(cur.join(" "));
    cur = [];
    acc = 0;
  };
  for (const s of sentences) {
    const w = wordCount(s);
    if (w > max) {
      flush();
      const words = s.trim().split(/\s+/);
      for (let i = 0; i < words.length; i += max) pieces.push(words.slice(i, i + max).join(" "));
      continue;
    }
    if (acc > 0 && acc + w > max) flush();
    cur.push(s.trim());
    acc += w;
  }
  flush();
  return pieces;
}

/**
 * Chapter body → stable parts for the background Bible sync.
 * - ≤ 3,500 words: ONE part, exactly the text chapter sync sends today
 *   (`chapterSyncPlain`).
 * - Longer: paragraph-level content-defined cuts — cut after a paragraph once
 *   the part has ≥ {@link CHUNK_MIN_WORDS} words and the paragraph's hash is
 *   ≡ 0 (mod 4) (or ≥ {@link CHUNK_ANCHOR_MIN_WORDS} and ≡ 0 mod 16), or
 *   before exceeding 3,500 words — so an edit usually changes
 *   one or two part hashes instead of shifting every later part.
 * Every part is ≤ `CHAPTER_SYNC_MAX_WORDS`; nothing longer is ever sent.
 */
export function chunkChapter(
  bodyHtmlOrPlain: string,
  max = CHAPTER_SYNC_MAX_WORDS,
): { plain: string; chunks: ScanChunk[] } {
  const plain = htmlToProsePlain(bodyHtmlOrPlain ?? "");
  const total = wordCount(plain);
  if (total === 0) return { plain, chunks: [] };
  if (total <= max) {
    const text = capChapterPlain(plain, max);
    return { plain, chunks: [{ ordinal: 0, text, words: wordCount(text), hash: chunkHash(text) }] };
  }
  const paras = plain
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean)
    .flatMap((p) => (wordCount(p) > max ? splitGiant(p, max) : [p]));

  const chunks: ScanChunk[] = [];
  let cur: string[] = [];
  let acc = 0;
  const flush = () => {
    if (!cur.length) return;
    const text = cur.join("\n\n");
    chunks.push({ ordinal: chunks.length, text, words: acc, hash: chunkHash(text) });
    cur = [];
    acc = 0;
  };
  for (const p of paras) {
    const w = wordCount(p);
    if (acc > 0 && acc + w > max) flush();
    cur.push(p);
    acc += w;
    const h = djb2(p.replace(/\s+/g, " "));
    if ((acc >= CHUNK_MIN_WORDS && h % 4 === 0) || (acc >= CHUNK_ANCHOR_MIN_WORDS && h % 16 === 0)) {
      flush();
    }
  }
  flush();
  return { plain, chunks };
}

/** Chapters kept in {@link chunkChapterCached} (the planner re-reads every chapter each step). */
const CACHE_MAX = 400;
const cache = new Map<string, { plain: string; chunks: ScanChunk[] }>();

/** {@link chunkChapter} with a small by-content cache (default window only). */
export function chunkChapterCached(bodyHtmlOrPlain: string): { plain: string; chunks: ScanChunk[] } {
  const key = bodyHtmlOrPlain ?? "";
  const hit = cache.get(key);
  if (hit) {
    cache.delete(key);
    cache.set(key, hit);
    return hit;
  }
  const out = chunkChapter(key);
  cache.set(key, out);
  if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value as string);
  return out;
}
