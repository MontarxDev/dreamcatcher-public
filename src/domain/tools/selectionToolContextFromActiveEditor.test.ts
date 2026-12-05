/** @vitest-environment happy-dom */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { emptyStoryBibleData, newEmptyCharacter } from "@/domain/bible/types";
import { createEmptySeries } from "@/domain/series/types";
import { selectionToolContextFromActiveEditor } from "@/domain/tools/buildSelectionToolContext";
import { GENRE_WORLD_GUARD_LINE } from "@/domain/tools/genreWorldGuard";
import { registerActiveEditor } from "@/lib/editorRegistry";
import { useBibleStore } from "@/stores/bibleStore";
import { useProjectStore } from "@/stores/projectStore";
import { useSeriesStore } from "@/stores/seriesStore";

let editor: Editor | null = null;

const NEEDLE = "Mara drew the blade slowly.";

function setup(opts: { excludeFromAi?: boolean; bibleEnabled?: boolean } = {}) {
  const paras: string[] = [];
  for (let i = 1; i <= 70; i++) {
    paras.push(
      i === 60
        ? `<p>Tobias Crane waited at Rivermark. ${NEEDLE} Then Kestrel Vane arrived.</p>`
        : `<p>Para ${i} words here.</p>`,
    );
  }
  editor = new Editor({ extensions: [StarterKit], content: paras.join("") });
  registerActiveEditor(editor as never);
  let from = -1;
  editor.state.doc.descendants((node, pos) => {
    if (from >= 0 || !node.isText) return;
    const idx = node.text!.indexOf(NEEDLE);
    if (idx >= 0) from = pos + idx;
  });
  useProjectStore.setState({
    activeProjectId: "p1",
    activeDocumentId: "d1",
    documents: [
      {
        id: "d1",
        projectId: "p1",
        title: "The Gate",
        kind: "document",
        body: "",
        sortOrder: 0,
        createdAt: "",
        updatedAt: "",
        excludeFromAi: opts.excludeFromAi ?? false,
      },
    ] as never,
  });
  const data = emptyStoryBibleData();
  data.overview.genre = "Fantasy";
  data.world.magicRules = "Magic costs blood. ".repeat(60);
  useBibleStore.setState({
    projectId: "p1",
    enabled: opts.bibleEnabled ?? true,
    data,
  });
  return { from };
}

beforeEach(() => {
  editor = null;
});
afterEach(() => {
  useSeriesStore.setState({ seriesById: {}, projectToSeriesId: {} });
  registerActiveEditor(null);
  editor?.destroy();
});

describe("selectionToolContextFromActiveEditor", () => {
  it("lookback comes from the PM doc before `from`: never the selection or text after it", () => {
    const { from } = setup();
    const ctx = selectionToolContextFromActiveEditor({
      selectionText: NEEDLE,
      from,
    });
    const block = ctx.continuityBlock;
    expect(block).toContain("Chapter: The Gate");
    expect(block).toContain("Tobias Crane waited at Rivermark.");
    expect(block).toContain("Para 59 words here.");
    expect(block).not.toContain("Mara");
    expect(block).not.toContain("Kestrel");
    expect(block).not.toContain("Para 61");
    // Harvest sees lookback + selection, not the text after.
    const names = ctx.harvest.map((h) => h.name).join("|");
    expect(names).not.toContain("Kestrel");
  });

  it("excludeFromAi chapter: no lookback, no chapter chip, no harvest", () => {
    const { from } = setup({ excludeFromAi: true });
    const ctx = selectionToolContextFromActiveEditor({
      selectionText: NEEDLE,
      from,
    });
    expect(ctx.lookback).toBe("");
    expect(ctx.continuityBlock).toBe("");
    expect(ctx.harvest).toEqual([]);
    expect(ctx.unlistedLine).toBe("");
    expect(ctx.promptPrefix).not.toContain("Tobias");
  });

  it("Bible off: guard line only (no Genre / World rules), no Bible block", () => {
    const { from } = setup({ bibleEnabled: false });
    const ctx = selectionToolContextFromActiveEditor({
      selectionText: NEEDLE,
      from,
      formatBible: (contextText) =>
        useBibleStore
          .getState()
          .formatForPromptDetailed(undefined, { contextText }),
    });
    expect(ctx.genreGuard).toBe(GENRE_WORLD_GUARD_LINE);
    expect(ctx.promptPrefix).not.toContain("Fantasy");
    expect(ctx.promptPrefix).not.toContain("Magic costs blood");
    expect(ctx.bibleFormatted.block).toBe("");
  });

  it("Bible on: Genre/World already in the Bible block are not duplicated", () => {
    const { from } = setup();
    const ctx = selectionToolContextFromActiveEditor({
      selectionText: NEEDLE,
      from,
      formatBible: (contextText) =>
        useBibleStore
          .getState()
          .formatForPromptDetailed(undefined, { contextText }),
    });
    expect(ctx.bibleFormatted.block).toContain("Genre: Fantasy");
    expect(ctx.genreGuard).toBe(GENRE_WORLD_GUARD_LINE);
    const all = `${ctx.bibleFormatted.block}\n${ctx.promptPrefix}`;
    expect(all.match(/Genre: Fantasy/g)).toHaveLength(1);
    expect(all.match(/World rules: /g)).toHaveLength(1);
  });

  it("Bible on but caller sends no Bible block: capped Genre/World in guard", () => {
    const { from } = setup();
    const ctx = selectionToolContextFromActiveEditor({
      selectionText: NEEDLE,
      from,
    });
    expect(ctx.genreGuard).toContain("Genre: Fantasy");
    const line = ctx.genreGuard
      .split("\n")
      .find((l) => l.startsWith("World rules: "))!;
    expect(line.length).toBeLessThanOrEqual("World rules: ".length + 360);
  });

  it("bibleOn=false override (Restyle with Story Bible toggle off) drops Genre/World", () => {
    const { from } = setup();
    const ctx = selectionToolContextFromActiveEditor({
      selectionText: NEEDLE,
      from,
      bibleOn: false,
    });
    expect(ctx.genreGuard).toBe(GENRE_WORLD_GUARD_LINE);
    expect(ctx.harvest).toEqual([]);
  });

  it("M2: series Codex names are known to the harvest even when Codex injection is off", () => {
    const { from } = setup();
    const prev = useSeriesStore.getState();
    useSeriesStore.setState({
      seriesById: {
        s1: {
          id: "s1",
          name: "Saga",
          memberProjectIds: ["p1"],
          injectCodex: false,
          codex: {
            characters: [{ id: "k", name: "Tobias Crane", aliases: [] }],
            world: { locations: [], magicRules: "", timeline: "" },
            customCharacterRoles: [],
          },
        },
      } as never,
      projectToSeriesId: { p1: "s1" },
    });
    try {
      const ctx = selectionToolContextFromActiveEditor({ selectionText: NEEDLE, from });
      const names = ctx.harvest.map((h) => h.name);
      expect(names).not.toContain("Tobias Crane");
      expect(names).toContain("Rivermark");
    } finally {
      useSeriesStore.setState({
        seriesById: prev.seriesById,
        projectToSeriesId: prev.projectToSeriesId,
      });
    }
  });

  it("M2: Codex names stay out of the harvest and the unlisted-names line (injection off)", () => {
    const { from } = setup();
    const baseline = selectionToolContextFromActiveEditor({ selectionText: NEEDLE, from });
    expect(baseline.harvest.map((h) => h.name)).toContain("Tobias Crane");

    const series = createEmptySeries("Saga", { id: "s1", memberProjectIds: ["p1"] });
    series.codex.characters = [newEmptyCharacter({ id: "c1", name: "Tobias Crane" })];
    series.injectCodex = false;
    useSeriesStore.setState({
      seriesById: { s1: series },
      projectToSeriesId: { p1: "s1" },
    });
    const ctx = selectionToolContextFromActiveEditor({ selectionText: NEEDLE, from });
    expect(ctx.harvest.map((h) => h.name)).not.toContain("Tobias Crane");
    expect(ctx.unlistedLine).not.toContain("Tobias");
  });
});
