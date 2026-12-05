/** @vitest-environment happy-dom */
/**
 * The open chapter's editor keeps every History card anchored in it on its
 * text: one transaction listener per editor (rangeTracker), exact mapping.
 */
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/components/editor/useIdleBibleSync", () => ({
  useIdleBibleSync: () => () => {},
}));

import { CenterEditor } from "@/components/editor/CenterEditor";
import { projectsApi } from "@/domain/projects/api";
import { liveCardRange, resetLiveCardRanges } from "@/domain/history/rangeTracker";
import type { HistoryCard } from "@/domain/history/types";
import { getActiveEditor } from "@/lib/editorRegistry";
import { useBibleStore } from "@/stores/bibleStore";
import { useHistoryStore } from "@/stores/historyStore";
import { useProjectStore } from "@/stores/projectStore";

async function flushMicro(times = 8) {
  for (let i = 0; i < times; i++) {
    await act(async () => {
      await Promise.resolve();
    });
  }
}

function card(id: string, docId: string, from: number, to: number, snippet: string): HistoryCard {
  return {
    id,
    projectId: "p",
    tool: "rewrite",
    label: "Rewrite • Rephrase",
    promptSummary: "",
    content: "x",
    status: "complete",
    chiclets: [],
    removedChicletIds: [],
    createdAt: new Date().toISOString(),
    sourceFrom: from,
    sourceTo: to,
    beforeSnippet: snippet,
    sourceDocumentId: docId,
  };
}

afterEach(async () => {
  cleanup();
  await flushMicro();
  useHistoryStore.setState({ cards: [], activeAbort: null });
  resetLiveCardRanges();
});

describe("DocumentEditor — live History card ranges", () => {
  it("maps cards anchored in the open chapter through edits; other chapters untouched", async () => {
    const project = await projectsApi.createProject("Ranges");
    const d1 = await projectsApi.createDocument(project.id, "One", "document", null);
    await projectsApi.updateDocumentBody(d1.id, "<p>Alpha beta gamma.</p>");
    const d2 = await projectsApi.createDocument(project.id, "Two", "document", null);
    useProjectStore.setState({
      projects: [project],
      activeProjectId: project.id,
      documents: await projectsApi.listDocuments(project.id),
      activeDocumentId: d1.id,
    });
    await useBibleStore.getState().loadForProject(project.id);
    render(<CenterEditor />);
    await flushMicro();
    const ed = getActiveEditor();
    if (!ed) throw new Error("no editor");
    // "beta" = [7, 11] in <p>Alpha beta gamma.</p>
    expect(ed.state.doc.textBetween(7, 11)).toBe("beta");
    const here = card("here", d1.id, 7, 11, "beta");
    const there = card("there", d2.id, 7, 11, "beta");
    useHistoryStore.setState({ cards: [here, there] });

    act(() => {
      ed.chain().insertContentAt(1, "Oh. ").run();
    });
    expect(liveCardRange(here)).toEqual({ from: 11, to: 15 });
    expect(ed.state.doc.textBetween(11, 15)).toBe("beta");
    expect(liveCardRange(there)).toEqual({ from: 7, to: 11 });
  });
});
