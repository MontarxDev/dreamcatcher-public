import { beforeEach, describe, expect, it } from "vitest";
import { createMemoryScanState } from "@/domain/bibleScan/scanState";
import type { ScanChunkRow } from "@/domain/bibleScan/types";

const row = (p: Partial<ScanChunkRow> = {}): ScanChunkRow => ({
  projectId: "p1",
  documentId: "d1",
  chunkHash: "v1:a",
  ordinal: 0,
  words: 1200,
  localAt: "2026-09-25T10:00:00.000Z",
  aiAt: null,
  aiModel: null,
  status: "local",
  reason: "offline",
  failCount: 0,
  nextRetryAt: null,
  sketch: null,
  ...p,
});

describe("memory scan state (browser / vitest; same semantics as SQLite V5)", () => {
  let s = createMemoryScanState();
  beforeEach(() => {
    s = createMemoryScanState();
  });

  it("upserts by (document, hash) and loads per project", async () => {
    await s.upsert([row(), row({ chunkHash: "v1:b", ordinal: 1 }), row({ projectId: "p2", documentId: "d9" })]);
    expect(await s.load("p1")).toHaveLength(2);
    await s.upsert([row({ status: "ai", aiAt: "x", aiModel: "m", reason: null })]);
    const rows = await s.load("p1");
    expect(rows).toHaveLength(2);
    expect(rows.find((r) => r.chunkHash === "v1:a")!.status).toBe("ai");
  });

  it("rejects an unknown status", async () => {
    await expect(s.upsert([row({ status: "weird" as never })])).rejects.toThrow();
    expect(await s.load("p1")).toHaveLength(0);
  });

  it("loaded rows are copies (callers can't mutate the store)", async () => {
    await s.upsert([row()]);
    const [r] = await s.load("p1");
    r!.status = "failed";
    expect((await s.load("p1"))[0]!.status).toBe("local");
  });

  it("prunes one document's other hashes", async () => {
    await s.upsert([row(), row({ chunkHash: "v1:b" }), row({ documentId: "d2", chunkHash: "v1:c" })]);
    expect(await s.prune("d1", ["v1:a"])).toBe(1);
    expect((await s.load("p1")).map((r) => r.chunkHash).sort()).toEqual(["v1:a", "v1:c"]);
  });

  it("clearAi resets AI state for Re-check all, keeping sketches", async () => {
    await s.upsert([row({ status: "ai", aiAt: "t", aiModel: "m", sketch: "1:2", failCount: 2, nextRetryAt: "n" })]);
    expect(await s.clearAi("p1")).toBe(1);
    const [r] = await s.load("p1");
    expect(r).toMatchObject({ status: "pending", reason: "recheck", aiAt: null, aiModel: null, failCount: 0, nextRetryAt: null, sketch: "1:2" });
  });

  it("ledger accumulates per project and day; negatives ignored", async () => {
    expect(await s.ledgerGet("p1", "2026-09-25")).toMatchObject({ aiCalls: 0, day: "2026-09-25" });
    await s.ledgerAdd({ projectId: "p1", day: "2026-09-25", aiCalls: 1, estInTokens: 10, estOutTokens: 2, autoCreates: 1 });
    const t = await s.ledgerAdd({ projectId: "p1", day: "2026-09-25", aiCalls: 2, estInTokens: -5, estOutTokens: 3, autoCreates: 0 });
    expect(t).toMatchObject({ aiCalls: 3, estInTokens: 10, estOutTokens: 5, autoCreates: 1 });
    expect((await s.ledgerGet("p1", "2026-09-26")).aiCalls).toBe(0);
  });

  it("prefs round-trip per project (default not paused)", async () => {
    expect(await s.prefsGet("p1")).toEqual({ paused: false });
    await s.prefsSet("p1", { paused: true });
    expect(await s.prefsGet("p1")).toEqual({ paused: true });
    expect(await s.prefsGet("p2")).toEqual({ paused: false });
  });

  it("forgetProject drops rows, ledger and prefs of that project", async () => {
    await s.upsert([row()]);
    await s.ledgerAdd({ projectId: "p1", day: "d", aiCalls: 1, estInTokens: 0, estOutTokens: 0, autoCreates: 0 });
    await s.prefsSet("p1", { paused: true });
    s.forgetProject("p1");
    expect(await s.load("p1")).toEqual([]);
    expect((await s.ledgerGet("p1", "d")).aiCalls).toBe(0);
    expect(await s.prefsGet("p1")).toEqual({ paused: false });
  });
});
