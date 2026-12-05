import { beforeEach, describe, expect, it } from "vitest";
import { markTailCoverage, partsInsideTail } from "@/domain/bibleScan/coverage";
import { chunkChapter } from "@/domain/bibleScan/chunkChapter";
import { __setScanStateForTests, createMemoryScanState, scanStateApi } from "@/domain/bibleScan/scanState";

const long = Array.from({ length: 40 }, (_, i) => `<p>${Array.from({ length: 150 }, (_, j) => `w${(i * 13 + j) % 89}`).join(" ")} Mark${i}.</p>`).join("");

describe("markTailCoverage (idle / manual sync → background engine)", () => {
  beforeEach(() => __setScanStateForTests(createMemoryScanState()));

  it("a short chapter is one part fully inside the tail", () => {
    const body = "<p>Mara Voss climbed the pier.</p>";
    expect(partsInsideTail(body).map((c) => c.hash)).toEqual(chunkChapter(body).chunks.map((c) => c.hash));
  });

  it("a long chapter: only the parts inside the last 3,500 words are covered", () => {
    const all = chunkChapter(long).chunks;
    const covered = partsInsideTail(long);
    expect(covered.length).toBeGreaterThan(0);
    expect(covered.length).toBeLessThan(all.length);
    expect(covered[covered.length - 1]!.hash).toBe(all[all.length - 1]!.hash);
    expect(covered.map((c) => c.ordinal)).not.toContain(0);
  });

  it("writes AI-checked rows (model, sketch) for the covered parts", async () => {
    const n = await markTailCoverage({ projectId: "p1", documentId: "d1", bodyHtmlOrPlain: "<p>Mara.</p>", model: "grok-3-mini", at: new Date("2026-09-25T15:00:00Z") });
    expect(n).toBe(1);
    const [r] = await scanStateApi().load("p1");
    expect(r).toMatchObject({ status: "ai", aiModel: "grok-3-mini", aiAt: "2026-09-25T15:00:00.000Z", documentId: "d1" });
    expect(r!.sketch).toBeTruthy();
    expect(await markTailCoverage({ projectId: null, documentId: "d1", bodyHtmlOrPlain: "<p>x</p>", model: null })).toBe(0);
  });
});
