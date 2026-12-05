/** @vitest-environment happy-dom */
import { describe, expect, it, vi } from "vitest";

const runAnalyzeStory = vi.fn();
vi.mock("@/domain/analyze/runAnalyzeStory", () => ({ runAnalyzeStory: (...a: unknown[]) => runAnalyzeStory(...a) }));

import { fillStoryBibleFromManuscript } from "@/domain/import/importManuscript";
import {
  bibleFillRunning,
  fillFraction,
  runBibleFillJob,
  useBibleFillJobStore,
  waitForBibleFill,
} from "@/stores/bibleFillJobStore";

function deferred() {
  let resolve!: (v: string) => void;
  const promise = new Promise<string>((r) => (resolve = r));
  return { promise, resolve };
}

describe("one Story Bible fill at a time (tester round, item 2 root cause)", () => {
  it("while the import's fill runs, 'Fill from my story' starts no second whole-book analyze", async () => {
    const d = deferred();
    const importFill = runBibleFillJob("p1", (report) => {
      report("Pass A 3/9 · Crown Jewel");
      return d.promise;
    });
    expect(bibleFillRunning("p1")).toBe(true);
    expect(useBibleFillJobStore.getState().projectId).toBe("p1");
    expect(useBibleFillJobStore.getState().fraction).toBeGreaterThan(0);

    const second = await fillStoryBibleFromManuscript("p1");
    expect(second).toEqual({ status: "busy" });
    expect(runAnalyzeStory).not.toHaveBeenCalled();
    const again = await runBibleFillJob("p1", async () => "x");
    expect(again).toEqual({ busy: true });

    let waited = false;
    const wait = waitForBibleFill("p1").then(() => (waited = true));
    await Promise.resolve();
    expect(waited).toBe(false);
    d.resolve("done");
    expect(await importFill).toEqual({ busy: false, value: "done" });
    await wait;
    expect(waited).toBe(true);
    expect(bibleFillRunning("p1")).toBe(false);
    expect(useBibleFillJobStore.getState().projectId).toBeNull();
  });

  it("a different project is not blocked", async () => {
    const d = deferred();
    const a = runBibleFillJob("p1", () => d.promise);
    const b = await runBibleFillJob("p2", async () => "ok");
    expect(b).toEqual({ busy: false, value: "ok" });
    d.resolve("a");
    await a;
  });

  it("progress within the fill", () => {
    expect(fillFraction("Analyzing story…")).toBeNull();
    expect(fillFraction("Pass A 1/2")).toBeGreaterThan(0);
    expect(fillFraction("Pass A 2/2")!).toBeGreaterThan(fillFraction("Pass A 1/2")!);
    expect(fillFraction("Applying Story Bible & writing style…")).toBeGreaterThan(0.9);
  });
});
