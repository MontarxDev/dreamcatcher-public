/** @vitest-environment happy-dom */
import { describe, expect, it, vi } from "vitest";
import { countPlainWords, htmlToPlain } from "@/domain/analyze/htmlToPlain";
import { cleanupChapterOffline } from "@/domain/cleanup/offlineCleanup";
import { MISSPELLINGS } from "@/domain/cleanup/detectCleanupSignals";
import { detectCleanupSignals } from "@/domain/cleanup/detectCleanupSignals";
import { MISSPELLING_FIX } from "@/domain/cleanup/misspellingFix";

const ENDING =
  "The lantern stayed lit at the end of the road and nobody moved it.";

function pad(): string {
  return Array.from({ length: 8 }, () =>
    "The harbor stayed quiet after dark and the bell did not ring again.",
  ).join(" ");
}

const DICTATED =
  "Um uh I I I dont know what teh plan is. She will recieve the letter because it is necesary. " +
  "She was b-b-but ready. She aint gonna run. " +
  "Kael stood in Wierd Harbor with the Freind banner while tommorrow waited.";

const NAMES = ["Kael", "Tommorrow", "Wierd Harbor", "Freind"];

function chapterHtml(): string {
  return `<p>${DICTATED}</p><p>${pad()} ${ENDING}</p>`;
}

describe("offline cleanup pre-pass", () => {
  it("covers every misspelling detectCleanupSignals flags", () => {
    for (const word of MISSPELLINGS) {
      expect(MISSPELLING_FIX[word], word).toBeTruthy();
    }
  });

  it("fixes fillers, stutters, flagged misspellings, and a dictionary typo", async () => {
    const html = chapterHtml();
    const before = htmlToPlain(html);
    const kinds = detectCleanupSignals([DICTATED]).map((s) => s.kind);
    expect(kinds).toContain("misspelling");
    expect(kinds).toContain("doubled-word");

    const result = await cleanupChapterOffline(html, NAMES);
    expect(result.changed).toBe(true);
    expect(result.error).toBeUndefined();
    const after = htmlToPlain(result.html);

    expect(after).not.toMatch(/\bum\b/i);
    expect(after).not.toMatch(/\buh\b/i);
    expect(after).not.toMatch(/\bI I\b/);
    expect(after).not.toMatch(/b-b-but/);
    expect(after).toContain("I don't know what the plan is.");
    expect(after).toContain("She will receive the letter because it is necessary.");
    expect(after).toContain("She ain't gonna run.");
    expect(after).not.toContain("recieve");
    expect(after).not.toContain("necesary");
    expect(after).not.toContain("dont know");
    expect(after).toContain(ENDING);

    const originalWords = countPlainWords(before);
    const cleanedWords = countPlainWords(after);
    expect(cleanedWords).toBeGreaterThan(originalWords * 0.9);
    expect(cleanedWords).toBeLessThan(originalWords * 1.1);
  });

  it("does not change Story Bible character, location, or faction names", async () => {
    const result = await cleanupChapterOffline(chapterHtml(), NAMES);
    const after = htmlToPlain(result.html);
    expect(after).toContain("Kael");
    expect(after).toContain("Wierd Harbor");
    expect(after).toContain("Freind");
    expect(after).toContain("tommorrow");
    expect(after).not.toContain("Weird");
    expect(after).not.toContain("Friend");
    expect(after).not.toMatch(/\btomorrow\b/);
  });

  it("makes no network requests", async () => {
    const calls: string[] = [];
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      calls.push(String(input));
      return Promise.reject(new Error("network"));
    });
    const xhrOpen = vi.spyOn(XMLHttpRequest.prototype, "open").mockImplementation(function open(
      this: XMLHttpRequest,
      method: string,
      url: string | URL,
    ) {
      calls.push(`${method} ${String(url)}`);
    });
    try {
      await cleanupChapterOffline(chapterHtml(), NAMES);
      expect(calls).toEqual([]);
    } finally {
      fetchSpy.mockRestore();
      xhrOpen.mockRestore();
    }
  });

  it("keeps the original when filler removal would change the word count by more than 10%", async () => {
    const html = `<p>${"um ".repeat(40)}${ENDING}</p>`;
    const result = await cleanupChapterOffline(html, []);
    expect(result.changed).toBe(false);
    expect(result.html).toBe(html);
    expect(result.error).toMatch(/kept original/i);
  });
});
