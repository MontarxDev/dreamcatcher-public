/** @vitest-environment happy-dom */
import { describe, expect, it, vi } from "vitest";

const runAnalyzeStory = vi.fn();
vi.mock("@/domain/analyze/runAnalyzeStory", async (orig) => ({
  ...(await orig<typeof import("@/domain/analyze/runAnalyzeStory")>()),
  runAnalyzeStory: (o: unknown) => runAnalyzeStory(o),
}));

import { useAnalyzeStore } from "./analyzeStore";

describe("Chat answer → Add to Bible / Outline", () => {
  it("extracts from the answer only (Bible surface), restores Analyze settings, and opens the review (never auto-applies)", async () => {
    runAnalyzeStory.mockResolvedValue({
      proposal: { rows: [{ id: "r1", kind: "character", selected: true }] },
      summary: "1 change",
      historyCardId: "h1",
      logPath: null,
    });
    useAnalyzeStore.setState({ scope: "document", selectionText: "", phase: "idle" });
    await useAnalyzeStore.getState().extractFromChat("Mara is the lighthouse keeper's daughter.");
    const opts = runAnalyzeStory.mock.calls[0]![0] as { scope: string; selectionText: string; surfaces: Record<string, boolean> };
    expect(opts.scope).toBe("selection");
    expect(opts.selectionText).toContain("Mara");
    expect(opts.surfaces).toEqual({ bible: true, style: false, canvas: false, draft: false, worldMap: false });
    expect(useAnalyzeStore.getState().scope).toBe("document");
    await vi.waitFor(() => expect(useAnalyzeStore.getState().reviewOpen).toBe(true));
  });
});
