/** @vitest-environment happy-dom */
/**
 * Live test: an import stacked 5 progress toasts over the editor. Progress
 * now updates ONE toast in place and it becomes the result toast.
 */
import { act, cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/domain/import/importAnyFile", async (orig) => {
  const real = await orig<typeof import("@/domain/import/importAnyFile")>();
  return {
    ...real,
    importAnyFile: vi.fn(async (_file: File, opts?: { onStage?: (s: string, d?: string) => void }) => {
      opts?.onStage?.("reading");
      opts?.onStage?.("detecting", "Found 2 clear chapter markers");
      opts?.onStage?.("creating", "Creating project with 2 chapters");
      opts?.onStage?.("analyzing", "Analyzing story…");
      opts?.onStage?.("analyzing", "Pass A 1/2 · Chapter 1");
      opts?.onStage?.("done");
      return {
        kind: "manuscript",
        projectName: "The Lanterns of Port Ashen",
        chapterCount: 2,
        usedAiSplit: false,
        analyzeRan: false,
      };
    }),
  };
});
const ai = vi.hoisted(() => ({ ready: false }));
vi.mock("@/ai/canUseAi", async (orig) => ({
  ...(await orig<typeof import("@/ai/canUseAi")>()),
  canUseAi: () => ai.ready,
}));

import { Homepage } from "@/components/homepage/Homepage";
import { useFirstTimeCleanupStore } from "@/stores/firstTimeCleanupStore";
import { useOllamaStatusStore } from "@/stores/ollamaStatusStore";
import { useProjectStore } from "@/stores/projectStore";
import { useToastStore } from "@/stores/toastStore";

describe("Homepage import — one progress toast", () => {
  beforeEach(() => {
    ai.ready = false;
    useToastStore.setState({ toasts: [] });
    useProjectStore.setState({ projects: [], documents: [], hydrated: true } as never);
    useOllamaStatusStore.setState({
      connected: false,
      models: [],
      refresh: vi.fn(async () => undefined),
    } as never);
  });
  afterEach(() => cleanup());

  it("progress steps and the result share one toast", async () => {
    const seen: number[] = [];
    const unsub = useToastStore.subscribe((s) => seen.push(s.toasts.length));
    const { container } = render(<Homepage />);
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(["# Book\n\n## Chapter 1\n\nText."], "book.md", { type: "text/markdown" });
    await act(async () => {
      fireEvent.change(input, { target: { files: [file] } });
    });
    // The importer loads on demand, so the toast lands after the click returns.
    await waitFor(() => expect(useToastStore.getState().toasts).toHaveLength(1));
    unsub();
    const { toasts } = useToastStore.getState();
    expect(toasts).toHaveLength(1);
    expect(toasts[0]!.kind).toBe("success");
    expect(toasts[0]!.message).toMatch(/Imported “The Lanterns of Port Ashen” \(2 chapters\)/);
    expect(Math.max(...seen)).toBe(1);
  });
});

describe("Homepage import — cleanup offer only when heuristics find something", () => {
  const importWith = async (body: string) => {
    ai.ready = true;
    useToastStore.setState({ toasts: [] });
    useOllamaStatusStore.setState({
      connected: false,
      models: [],
      refresh: vi.fn(async () => undefined),
    } as never);
    useProjectStore.setState({
      projects: [],
      hydrated: true,
      activeProjectId: "p1",
      documents: [{ id: "d1", projectId: "p1", title: "Chapter 1", body, kind: "document" }],
    } as never);
    const offer = vi.fn();
    useFirstTimeCleanupStore.setState({ offer } as never);
    const { container } = render(<Homepage />);
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    await act(async () => {
      fireEvent.change(input, { target: { files: [new File(["x"], "book.md")] } });
    });
    await waitFor(() => expect(useToastStore.getState().toasts.length).toBeGreaterThan(0));
    return offer;
  };
  afterEach(() => cleanup());

  it("clean manuscript → no 'Clean up manuscript?' dialog", async () => {
    const offer = await importWith("<p>The harbor bell rang twice. Mara Voss was on the pier.</p>");
    expect(offer).not.toHaveBeenCalled();
  });

  it("messy dictation → offers cleanup", async () => {
    const offer = await importWith("<p>the harbor bell rang twice new paragraph i dont know</p>");
    expect(offer).toHaveBeenCalledWith("p1");
  });
});
