/** @vitest-environment happy-dom */
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CallAiInput } from "@/ai/types";

const calls: CallAiInput[] = [];
vi.mock("@/ai/router", async (orig) => ({
  ...(await orig<typeof import("@/ai/router")>()),
  callAI: async (input: CallAiInput) => {
    calls.push(input);
    const body = input.prompt.split(/Passage to convert:\n|separated by blank lines:\n/).pop() ?? "";
    return { kind: "text", text: body.replace(/\bTina\b/g, "I") };
  },
}));
vi.mock("@/ai/manuscriptAiRoute", async (orig) => ({
  ...(await orig<typeof import("@/ai/manuscriptAiRoute")>()),
  manuscriptAiRouteReady: async () => ({ kind: "cloud", provider: "anthropic", model: "test-model" }),
}));
vi.mock("@/lib/flushPendingSaves", async (orig) => ({ ...(await orig<typeof import("@/lib/flushPendingSaves")>()), flushPendingManuscriptSave: async () => ({ ok: true }) }));

import { ChangePovDialog } from "./ChangePovPanel";
import { emptyStoryBibleData } from "@/domain/bible/types";
import { resetSnapshotStoreForTests } from "@/domain/snapshots/chapterSnapshots";
import { useBibleStore } from "@/stores/bibleStore";
import { useProjectStore } from "@/stores/projectStore";
import type { DocumentNode } from "@/domain/projects/types";

const doc = (id: string, body: string, extra: Partial<DocumentNode> = {}): DocumentNode => ({
  id, projectId: "p", title: id, kind: "document", body, sortOrder: Number(id.slice(1)),
  createdAt: "", updatedAt: "", ...extra,
});

describe("Change point of view", () => {
  beforeEach(() => {
    calls.length = 0;
    localStorage.clear();
    resetSnapshotStoreForTests();
    const data = emptyStoryBibleData();
    data.characters = [{ id: "t", name: "Tina", role: "Protagonist", species: "human" } as never];
    data.plot.outlineChapters = [{ id: "o1", title: "One", summary: "", documentId: "c1", pov: "Third", tense: "past" }];
    useBibleStore.setState({ projectId: "p", data, setData: (d: never) => useBibleStore.setState({ data: d }), persist: async () => undefined } as never);
    useProjectStore.setState({
      activeProjectId: "p",
      activeDocumentId: null,
      documents: [
        doc("c1", "<p>Tina ran to the shore. “Tina!” Sam yelled.</p><p>Tina laughed.</p>"),
        doc("c2", "<p>Tina slept.</p>"),
        doc("c3", "<p>Tina secret.</p>", { excludeFromAi: true }),
        doc("c4", "<p>Tina trashed.</p>", { deletedAt: "x" }),
      ],
      setDocumentBodyLocal: (id: string, body: string) =>
        useProjectStore.setState((s) => ({ documents: s.documents.map((d) => (d.id === id ? { ...d, body } : d)) })),
      persistDocumentBody: async () => true,
    } as never);
  });
  afterEach(() => cleanup());

  it("defaults to the protagonist, estimates cost, samples, converts, applies with snapshot, undo restores", async () => {
    render(<ChangePovDialog onClose={() => undefined} />);
    expect((screen.getByLabelText("Character") as HTMLInputElement).value).toBe("Tina");
    await waitFor(() => expect(screen.getByTestId("pov-estimate").textContent).toMatch(/Anthropic/));
    expect(screen.getByTestId("pov-estimate").textContent).toMatch(/2 chapters/);

    fireEvent.click(screen.getByRole("button", { name: "Show a sample" }));
    await screen.findByTestId("pov-preview");
    expect(calls.length).toBe(1);
    expect(screen.getByTestId("pov-preview").textContent).toContain("I ran to the shore.");

    fireEvent.click(screen.getByRole("button", { name: "Looks good, convert the story" }));
    await screen.findByTestId("pov-review");
    expect(calls.some((c) => c.prompt.includes("secret") || c.prompt.includes("trashed"))).toBe(false);
    expect(useProjectStore.getState().documents[0]!.body).toContain("Tina ran"); // staged only

    fireEvent.click(screen.getByRole("button", { name: "Apply to my story" }));
    await screen.findByTestId("pov-applied");
    const body = useProjectStore.getState().documents[0]!.body;
    expect(body).toContain("I ran to the shore.");
    expect(body).toContain("“Tina!”");
    expect(screen.getByText(/outline chapter/)).toBeTruthy();
    expect(useBibleStore.getState().data.plot.outlineChapters[0]!.pov).toBe("Third"); // proposed, not applied

    fireEvent.click(screen.getByRole("button", { name: "Undo POV change" }));
    await waitFor(() => expect(useProjectStore.getState().documents[0]!.body).toContain("Tina ran"));
  });
});
