import { describe, expect, it } from "vitest";
import { chunkChapter } from "@/domain/bibleScan/chunkChapter";
import { manuscriptOrder, planScan, type PlanDoc } from "@/domain/bibleScan/planScan";
import type { ScanChunkRow } from "@/domain/bibleScan/types";

const doc = (id: string, body: string, p: Partial<PlanDoc> = {}): PlanDoc => ({
  id,
  title: `Title ${id}`,
  kind: "document",
  body,
  parentId: null,
  sortOrder: 0,
  ...p,
});
const row = (docId: string, hash: string, p: Partial<ScanChunkRow> = {}): ScanChunkRow => ({
  projectId: "p1",
  documentId: docId,
  chunkHash: hash,
  ordinal: 0,
  words: 5,
  localAt: "t",
  aiAt: null,
  aiModel: null,
  status: "ai_not_needed",
  reason: "gate_clear",
  failCount: 0,
  nextRetryAt: null,
  sketch: null,
  ...p,
});
const hashOf = (body: string) => chunkChapter(body).chunks[0]!.hash;
const long = (tag: string) =>
  Array.from({ length: 40 }, (_, i) => `<p>${Array.from({ length: 150 }, (_, j) => `${tag}${(i * 13 + j) % 89}`).join(" ")}.</p>`).join("");

describe("manuscriptOrder", () => {
  it("depth-first by parent, then sort order", () => {
    const docs = [
      { id: "c2", parentId: "f1", sortOrder: 1 },
      { id: "f1", parentId: null, sortOrder: 0 },
      { id: "c1", parentId: "f1", sortOrder: 0 },
      { id: "c3", parentId: null, sortOrder: 1 },
    ];
    expect(manuscriptOrder(docs).map((d) => d.id)).toEqual(["f1", "c1", "c2", "c3"]);
  });
});

describe("planScan", () => {
  it("excludes and counts hidden, deleted, folder and empty docs", () => {
    const plan = planScan({
      projectId: "p1",
      docs: [
        doc("a", "<p>Mara climbed.</p>", { sortOrder: 0 }),
        doc("h", "<p>Secret Sentinel text.</p>", { sortOrder: 1, excludeFromAi: true }),
        doc("d", "<p>Deleted.</p>", { sortOrder: 2, deletedAt: "x" }),
        doc("f", "", { sortOrder: 3, kind: "folder" }),
        doc("e", "<p>  </p>", { sortOrder: 4 }),
      ],
      rows: [],
    });
    expect(plan.items.map((i) => i.docId)).toEqual(["a"]);
    expect(plan.counts).toMatchObject({ chapters: 3, hidden: 1, empty: 1, waiting: 1 });
    expect(plan.chapters.map((c) => [c.docId, c.kind])).toEqual([["a", "waiting"], ["h", "hidden"], ["e", "empty"]]);
    // A pending row is written for the new part.
    expect(plan.upserts).toHaveLength(1);
    expect(plan.upserts[0]).toMatchObject({ documentId: "a", status: "pending" });
  });

  it("unchanged parts (same hash) are up to date; AI-checked ones report time + model", () => {
    const body = "<p>Mara climbed the pier.</p>";
    const plan = planScan({
      projectId: "p1",
      docs: [doc("a", body), doc("b", "<p>Other text.</p>", { sortOrder: 1 })],
      rows: [
        row("a", hashOf(body), { status: "ai", aiAt: "2026-09-25T19:14:00.000Z", aiModel: "grok-3-mini", reason: null }),
        row("b", hashOf("<p>Other text.</p>")),
      ],
    });
    expect(plan.items).toEqual([]);
    expect(plan.upserts).toEqual([]);
    expect(plan.counts.upToDate).toBe(2);
    expect(plan.chapters[0]).toMatchObject({ kind: "ai", aiAt: "2026-09-25T19:14:00.000Z", aiModel: "grok-3-mini" });
    expect(plan.chapters[1]).toMatchObject({ kind: "ai_not_needed" });
  });

  it("a changed part gets a pending row inheriting the old AI sketch of its slot; stale rows pruned", () => {
    const plan = planScan({
      projectId: "p1",
      docs: [doc("a", "<p>Mara climbed the dock.</p>")],
      rows: [row("a", "v1:old:old", { status: "ai", aiAt: "t", sketch: "SKETCH" })],
    });
    expect(plan.upserts[0]).toMatchObject({ status: "pending", sketch: "SKETCH", ordinal: 0 });
    expect(plan.prunes).toEqual([{ documentId: "a", keep: [plan.upserts[0]!.chunkHash] }]);
    expect(plan.items[0]).toMatchObject({ kind: "new", part: 1, parts: 1 });
  });

  it("local and failed parts are AI retries (failed only once the backoff passed)", () => {
    const b1 = "<p>One.</p>";
    const b2 = "<p>Two.</p>";
    const now = Date.parse("2026-09-25T12:00:00Z");
    const plan = planScan({
      projectId: "p1",
      docs: [doc("a", b1), doc("b", b2, { sortOrder: 1 })],
      rows: [
        row("a", hashOf(b1), { status: "local", reason: "offline" }),
        row("b", hashOf(b2), { status: "failed", reason: "error:x", failCount: 1, nextRetryAt: "2026-09-25T12:10:00.000Z" }),
      ],
      now,
    });
    expect(plan.items.map((i) => [i.docId, i.kind])).toEqual([["a", "retry_ai"]]);
    expect(plan.chapters.map((c) => c.kind)).toEqual(["local", "failed"]);
    expect(plan.chapters[0]!.reason).toBe("offline");
    expect(plan.chapters[1]!.retryAt).toBe("2026-09-25T12:10:00.000Z");
    const later = planScan({ projectId: "p1", docs: [doc("b", b2)], rows: [row("b", hashOf(b2), { status: "failed", nextRetryAt: "2026-09-25T12:10:00.000Z" })], now: now + 11 * 60_000 });
    expect(later.items.map((i) => i.kind)).toEqual(["retry_ai"]);
  });

  it("chapters being edited / with a pending quiet update wait for the idle path", () => {
    const plan = planScan({ projectId: "p1", docs: [doc("a", "<p>Mara.</p>")], rows: [], waitingDocIds: new Set(["a"]) });
    expect(plan.items).toEqual([]);
    expect(plan.chapters[0]!.kind).toBe("waiting_edit");
  });

  it("long chapters are planned as parts (≤ 3,500 words each) in manuscript order; edited chapters first", () => {
    const plan = planScan({
      projectId: "p1",
      docs: [doc("a", long("alpha"), { sortOrder: 0 }), doc("b", "<p>Short b.</p>", { sortOrder: 1 })],
      rows: [],
      editedDocIds: new Set(["b"]),
    });
    expect(plan.items[0]!.docId).toBe("b");
    const parts = plan.items.filter((i) => i.docId === "a");
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.map((p) => p.part)).toEqual(parts.map((_, i) => i + 1));
    for (const p of parts) expect(p.chunk.words).toBeLessThanOrEqual(3500);
    expect(parts.every((p) => p.parts === parts.length)).toBe(true);
  });

  it("a partly checked long chapter reports how many parts are done", () => {
    const { chunks } = chunkChapter(long("alpha"));
    expect(chunks.length).toBeGreaterThan(1);
    const plan = planScan({
      projectId: "p1",
      docs: [doc("a", long("alpha"))],
      rows: [row("a", chunks[0]!.hash, { status: "ai", aiAt: "2026-09-25T12:00:00.000Z" })],
    });
    expect(plan.chapters[0]).toMatchObject({ kind: "waiting", parts: chunks.length, partsDone: 1 });
  });
});
