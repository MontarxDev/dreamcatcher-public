import { describe, expect, it } from "vitest";
import { chunkChapter, CHUNK_ANCHOR_MIN_WORDS } from "@/domain/bibleScan/chunkChapter";
import { chunkHash } from "@/domain/bibleScan/chunkHash";
import { CHAPTER_SYNC_MAX_WORDS, chapterSyncPlain } from "@/domain/bibleSync/chapterSyncText";

/** Tiny seeded PRNG (mulberry32) so fixtures are deterministic. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const WORDS = "the harbor bell rang twice before dawn and she climbed the pier with a clasp in her fist while gulls wheeled over grey water".split(" ");
function paragraph(r: () => number, words: number): string {
  const out: string[] = [];
  for (let i = 0; i < words; i++) out.push(WORDS[Math.floor(r() * WORDS.length)]!);
  return `${out.join(" ")}.`;
}
function novel(seed: number, paras: number): string[] {
  const r = rng(seed);
  return Array.from({ length: paras }, () => paragraph(r, 40 + Math.floor(r() * 160)));
}
const html = (ps: string[]) => ps.map((p) => `<p>${p}</p>`).join("");
const wc = (s: string) => (s.trim() ? s.trim().split(/\s+/).length : 0);

describe("chunkChapter", () => {
  it("empty body → no chunks", () => {
    expect(chunkChapter("").chunks).toEqual([]);
    expect(chunkChapter("<p>   </p>").chunks).toEqual([]);
  });

  it("a chapter ≤ 3,500 words is one chunk equal to chapterSyncPlain", () => {
    const body = "<h1>Chapter 1</h1><p>Mara Voss climbed the pier.</p><p>Captain Reyes watched.</p>";
    const { chunks } = chunkChapter(body);
    expect(chunks).toHaveLength(1);
    expect(chunks[0]!.text).toBe(chapterSyncPlain(body));
    expect(chunks[0]!.ordinal).toBe(0);
    expect(chunks[0]!.words).toBe(wc(chapterSyncPlain(body)));
    expect(chunks[0]!.hash).toBe(chunkHash(chunks[0]!.text));
  });

  it("long chapters split into parts of at most 3,500 words covering all text in order", () => {
    const ps = novel(7, 120); // ≈ 12k words
    const { chunks, plain } = chunkChapter(html(ps));
    expect(chunks.length).toBeGreaterThan(2);
    for (const c of chunks) expect(c.words).toBeLessThanOrEqual(CHAPTER_SYNC_MAX_WORDS);
    for (const c of chunks.slice(0, -1)) expect(c.words).toBeGreaterThanOrEqual(CHUNK_ANCHOR_MIN_WORDS);
    expect(chunks.map((c) => c.ordinal)).toEqual(chunks.map((_, i) => i));
    const norm = (s: string) => s.replace(/\s+/g, " ").trim();
    expect(norm(chunks.map((c) => c.text).join(" "))).toBe(norm(plain));
  });

  it("a single giant paragraph is split on sentences, then words", () => {
    const r = rng(3);
    const sentences = Array.from({ length: 700 }, () => paragraph(r, 12)); // ≈ 8.4k words, one <p>
    const { chunks } = chunkChapter(`<p>${sentences.join(" ")}</p>`);
    expect(chunks.length).toBeGreaterThanOrEqual(3);
    for (const c of chunks) expect(c.words).toBeLessThanOrEqual(CHAPTER_SYNC_MAX_WORDS);
    const wall = Array.from({ length: 8000 }, () => "word").join(" ");
    const w = chunkChapter(`<p>${wall}</p>`).chunks;
    expect(w.length).toBe(3);
    for (const c of w) expect(c.words).toBeLessThanOrEqual(CHAPTER_SYNC_MAX_WORDS);
  });

  it("whitespace-only edits keep every hash", () => {
    const ps = novel(11, 90);
    const a = chunkChapter(html(ps)).chunks.map((c) => c.hash);
    const b = chunkChapter(html(ps.map((p) => `  ${p.replace(/ /g, "  ")} `))).chunks.map((c) => c.hash);
    expect(b).toEqual(a);
  });

  it("stability: a one-paragraph edit changes ≤ 2 part hashes in ≥ 95% of trials", () => {
    let ok = 0;
    let trials = 0;
    for (const seed of [21, 5, 77, 1234]) {
      const base = novel(seed, 110); // ≈ 11k words each
      const before = new Set(chunkChapter(html(base)).chunks.map((c) => c.hash));
      const r = rng(seed * 7);
      for (let t = 0; t < 100; t++) {
        const ps = [...base];
        const i = Math.floor(r() * ps.length);
        ps[i] = `${ps[i]} Tobias Crane arrived${t}.`;
        const after = chunkChapter(html(ps)).chunks.map((c) => c.hash);
        if (after.filter((h) => !before.has(h)).length <= 2) ok += 1;
        trials += 1;
      }
    }
    expect(ok / trials).toBeGreaterThanOrEqual(0.95);
    // 400 chunkings of ~11k-word chapters: ~3s idle, so give it headroom when the suite
    // (or cargo/vite) is running in parallel instead of tripping the 5s default.
  }, 30_000);
});
