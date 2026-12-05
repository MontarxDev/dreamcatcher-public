/** @vitest-environment happy-dom */
import { beforeEach, describe, expect, it } from "vitest";
import type { HistoryCard } from "@/domain/history/types";
import { useHistoryStore } from "@/stores/historyStore";

const card = (id: string, patch: Partial<HistoryCard> = {}): HistoryCard => ({
  id,
  projectId: "p1",
  tool: "rewrite",
  label: "Rewrite",
  promptSummary: "",
  content: `option ${id}`,
  status: "complete",
  chiclets: [],
  removedChicletIds: [],
  createdAt: new Date(Date.UTC(2026, 0, 1, 0, 0, Number(id.replace(/\D/g, "")) || 0)).toISOString(),
  sourceFrom: 10,
  sourceTo: 40,
  ...patch,
});

describe("History tidy-up (tester round, item 15)", () => {
  beforeEach(() => useHistoryStore.setState({ cards: [] }));

  it("using one option keeps it (marked used) and drops the other untouched options from that run", () => {
    useHistoryStore.setState({
      cards: [
        card("c1"),
        card("c2"),
        card("c3", { pinned: true }),
        card("c4", { sourceFrom: 99, sourceTo: 120 }),
        card("c5", { tool: "expand" }),
      ],
    });
    const dropped = useHistoryStore.getState().markApplied("c1");
    expect(dropped.map((c) => c.id)).toEqual(["c2"]);
    const ids = useHistoryStore.getState().cards.map((c) => c.id);
    expect(ids).toEqual(["c1", "c3", "c4", "c5"]);
    expect(useHistoryStore.getState().cards[0]!.appliedAt).toBeTruthy();
    useHistoryStore.getState().restoreCards(dropped);
    expect(useHistoryStore.getState().cards.map((c) => c.id).sort()).toEqual(["c1", "c2", "c3", "c4", "c5"]);
  });

  it("Clear all keeps used cards, Keepers, running cards and other projects", () => {
    useHistoryStore.setState({
      cards: [
        card("a1", { appliedAt: "2026-01-01T00:00:00Z" }),
        card("a2"),
        card("a3", { status: "pending", content: "" }),
        card("a4", { tool: "brainstorm", brainstormCategory: "plot", thumbs: "up", pinned: true }),
        card("a5", { projectId: "other" }),
      ],
    });
    const dropped = useHistoryStore.getState().clearUnapplied("p1");
    expect(dropped.map((c) => c.id)).toEqual(["a2"]);
    expect(useHistoryStore.getState().cards.map((c) => c.id)).toEqual(["a1", "a3", "a4", "a5"]);
  });
});
