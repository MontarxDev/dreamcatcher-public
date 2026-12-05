import { beforeEach, describe, expect, it, vi } from "vitest";
import type { CallAiInput, CallAiResult } from "@/ai/types";
import {
  chunkForPov,
  estimatePov,
  maskDialogue,
  restoreDialogue,
  samplePassages,
  tokensIntact,
} from "./povCore";
import { runPovConversion, samplePovConversion, type PovJob, type PovJobStore } from "./convertPov";
import {
  listSnapshots,
  MAX_SNAPSHOTS_PER_CHAPTER,
  resetSnapshotStoreForTests,
  saveSnapshot,
  saveSnapshots,
  snapshotGroup,
} from "@/domain/snapshots/chapterSnapshots";

const para = (n: number, w = "word") => Array.from({ length: n }, () => w).join(" ");

function memJobs(): PovJobStore & { job: PovJob | null } {
  const m = {
    job: null as PovJob | null,
    load: () => m.job,
    save: (j: PovJob) => void (m.job = structuredClone(j)),
    clear: () => void (m.job = null),
  };
  return m;
}

/** Fake model: "Tina" → "I", keeps tokens. */
const fakeImpl = async (input: CallAiInput): Promise<CallAiResult> => {
  const body = input.prompt.split(/Passage to convert:\n|separated by blank lines:\n/).pop() ?? "";
  return { kind: "text", text: body.replace(/\bTina\b/g, "I") } as CallAiResult;
};
const fakeCall = vi.fn(fakeImpl);

describe("POV core", () => {
  it("chunks at 600–900 words, preferring scene breaks, keeping every paragraph", () => {
    const text = [para(400), para(300), "***", para(500), para(500), para(100)].join("\n\n");
    const chunks = chunkForPov(text);
    expect(chunks[0]!.endsWith("***")).toBe(true);
    for (const c of chunks) expect(c.split(/\s+/).length).toBeLessThanOrEqual(901);
    expect(chunks.join("\n\n")).toBe(text);
  });

  it("masks and restores dialogue; detects altered tokens", () => {
    const m = maskDialogue(`Tina smiled. “Hi,” she said. "Bye."`);
    expect(m.lines).toEqual(["“Hi,”", '"Bye."']);
    expect(m.text).toBe("Tina smiled. ⟦D1⟧ she said. ⟦D2⟧");
    expect(tokensIntact(m.text, 2)).toBe(true);
    expect(tokensIntact("⟦D1⟧ ⟦D1⟧", 2)).toBe(false);
    expect(restoreDialogue("I smiled. ⟦D1⟧ I said. ⟦D2⟧", m.lines)).toBe(`I smiled. “Hi,” I said. "Bye."`);
  });

  it("sample: ~2 paragraphs that would change + short lines; estimate counts requests", () => {
    const plain = ["Tina ran to the shore.", "The sea was grey.", "Tina laughed at the gulls.", "Later Tina slept. The end."].join("\n\n");
    const s = samplePassages(plain, "Tina Marlow");
    expect(s.paragraphs).toEqual(["Tina ran to the shore.", "Tina laughed at the gulls."]);
    expect(s.lines[0]).toMatch(/Later Tina slept\./);
    expect(estimatePov([{ plain: [para(800), para(800)].join("\n\n") }]).requests).toBe(2);
  });
});

describe("runPovConversion", () => {
  beforeEach(() => {
    fakeCall.mockReset();
    fakeCall.mockImplementation(fakeImpl);
  });

  it("converts chunk by chunk (never the whole book), keeps dialogue, carries a ledger tail", async () => {
    const jobs = memJobs();
    const ch = { documentId: "c1", title: "One", plain: [`Tina walked. “Tina, wait,” Sam said.`, para(895), "Tina sat."].join("\n\n") };
    const progress: number[] = [];
    const out = await runPovConversion({ projectId: "p", target: "first", narrator: "Tina", chapters: [ch], bible: "Genre: Cozy", call: fakeCall, jobs, onProgress: (p) => progress.push(p.done) });
    expect(fakeCall.mock.calls.length).toBe(2);
    for (const [c] of fakeCall.mock.calls) expect(c.prompt.split(/\s+/).length).toBeLessThan(1300);
    expect(out[0]!.after).toContain(`I walked. “Tina, wait,” Sam said.`);
    expect(out[0]!.after).toContain("I sat.");
    expect(fakeCall.mock.calls[1]![0].prompt).toContain("Previous converted text");
    expect(fakeCall.mock.calls[0]![0].system).toContain("Genre: Cozy");
    expect(progress[progress.length - 1]).toBe(2);
  });

  it("retries once when dialogue tokens are altered, then keeps the chunk as written", async () => {
    const bad = vi.fn(async (): Promise<CallAiResult> => ({ kind: "text", text: "I walked, dialogue lost." }) as CallAiResult);
    const out = await runPovConversion({ projectId: "p", target: "first", narrator: "Tina", chapters: [{ documentId: "c", title: "T", plain: `Tina walked. "Hi."` }], bible: "", call: bad, jobs: memJobs() });
    expect(bad).toHaveBeenCalledTimes(2);
    expect(out[0]!.after).toBe(`Tina walked. "Hi."`);
    expect(out[0]!.keptChunks).toBe(1);
  });

  it("cancel stops; the job file resumes finished chunks; changed input restarts that chapter", async () => {
    const jobs = memJobs();
    const ch = { documentId: "c1", title: "One", plain: [para(850, "Tina"), para(850, "Tina")].join("\n\n") };
    const ctl = new AbortController();
    const call = vi.fn(async (i: CallAiInput) => {
      const r = await fakeCall(i);
      ctl.abort();
      return r;
    });
    await expect(runPovConversion({ projectId: "p", target: "first", narrator: "Tina", chapters: [ch], bible: "", call, jobs, signal: ctl.signal })).rejects.toThrow();
    expect(jobs.job!.chapters.c1!.done.length).toBe(1);
    fakeCall.mockClear();
    await runPovConversion({ projectId: "p", target: "first", narrator: "Tina", chapters: [ch], bible: "", call: fakeCall, jobs });
    expect(fakeCall).toHaveBeenCalledTimes(1);
    fakeCall.mockClear();
    await runPovConversion({ projectId: "p", target: "first", narrator: "Tina", chapters: [{ ...ch, plain: ch.plain + "\n\nNew." }], bible: "", call: fakeCall, jobs });
    expect(fakeCall).toHaveBeenCalledTimes(2);
  });

  it("sample preview is one small request", async () => {
    const s = await samplePovConversion({ projectId: "p", target: "first", narrator: "Tina", chapters: [{ documentId: "c", title: "T", plain: ["Tina ran.", "Tina hid.", para(5000)].join("\n\n") }], bible: "", call: fakeCall });
    expect(fakeCall).toHaveBeenCalledTimes(1);
    expect(s.after).toEqual(["I ran.", "I hid."]);
  });
});

describe("chapter snapshots", () => {
  beforeEach(() => resetSnapshotStoreForTests());
  const base = { projectId: "p", documentId: "d", title: "T", reason: "manual" as const, label: "x" };

  it("caps per chapter and groups snapshots", async () => {
    for (let i = 0; i < MAX_SNAPSHOTS_PER_CHAPTER + 3; i++) await saveSnapshot({ ...base, body: `v${i}` });
    const list = await listSnapshots("p", "d");
    expect(list.length).toBe(MAX_SNAPSHOTS_PER_CHAPTER);
    await saveSnapshots([{ ...base, documentId: "a", body: "A", groupId: "g" }, { ...base, documentId: "b", body: "B", groupId: "g" }]);
    expect((await snapshotGroup("p", "g")).map((s) => s.body).sort()).toEqual(["A", "B"]);
  });
});
