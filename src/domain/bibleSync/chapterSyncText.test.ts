import { describe, expect, it } from "vitest";
import {
  CHAPTER_SYNC_MAX_WORDS,
  capChapterPlain,
  chapterSyncHash,
  chapterSyncPlain,
} from "@/domain/bibleSync/chapterSyncText";

function words(n: number, prefix = "w"): string {
  return Array.from({ length: n }, (_, i) => `${prefix}${i}`).join(" ");
}

describe("chapterSyncText (shared AI window + hash)", () => {
  it("caps at the 3,500-word tail the AI sees", () => {
    expect(CHAPTER_SYNC_MAX_WORDS).toBe(3500);
    const body = `<p>${words(4000)}</p>`;
    const plain = chapterSyncPlain(body);
    const ws = plain.split(/\s+/);
    expect(ws).toHaveLength(3500);
    expect(ws[0]).toBe("w500");
    expect(ws[ws.length - 1]).toBe("w3999");
  });

  it("tails long text and keeps short text as-is (trimmed)", () => {
    const capped = capChapterPlain(words(5000), 100);
    expect(capped.split(/\s+/)).toHaveLength(100);
    expect(capped).toContain("w4999");
    expect(capped).not.toContain("w0 ");
    expect(capChapterPlain("  line one\n\nline two  ", 100)).toBe("line one\n\nline two");
  });

  it("strips HTML before capping", () => {
    expect(chapterSyncPlain("<p>Mara <b>met</b> Tobias.</p>")).toBe("Mara met Tobias.");
    expect(capChapterPlain("  hello world  ", 100)).toBe("hello world");
  });

  it("an edit outside the AI window does not change the hash", () => {
    const tail = words(3500, "t");
    const a = `<p>early draft opening</p><p>${tail}</p>`;
    const b = `<p>completely rewritten opening paragraph here</p><p>${tail}</p>`;
    expect(chapterSyncHash(a)).toBe(chapterSyncHash(b));
  });

  it("an edit inside the AI window changes the hash", () => {
    const tail = words(3500, "t");
    expect(chapterSyncHash(`<p>${tail}</p>`)).not.toBe(
      chapterSyncHash(`<p>${tail} Iven</p>`),
    );
  });

  it("short chapters hash the whole text", () => {
    expect(chapterSyncHash("<p>Mara met Tobias.</p>")).not.toBe(
      chapterSyncHash("<p>Mara met Iven.</p>"),
    );
  });
});
