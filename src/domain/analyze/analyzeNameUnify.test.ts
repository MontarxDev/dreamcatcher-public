import { describe, expect, it } from "vitest";
import { buildProposalFromMemory } from "@/domain/analyze/buildProposalFromMemory";
import {
  mergeChunkIntoMemory,
  seedMemoryFromBible,
} from "@/domain/analyze/entityMemory";
import {
  mergeBibleProposal,
  needsNameDecision,
  selectImportAutoApplyRows,
} from "@/domain/analyze/mergeBibleProposal";
import { useAnalyzeStore } from "@/stores/analyzeStore";
import { matchName, normalizeName } from "@/domain/analyze/normalizeName";
import {
  DEFAULT_ANALYZE_SURFACES_DEEP,
  emptyChunkExtract,
  type CharacterPayload,
  type ExtractCharacter,
  type ProposalRow,
} from "@/domain/analyze/types";
import { emptyStoryBibleData, newEmptyCharacter, type StoryBibleData } from "@/domain/bible/types";
import type { KnownNameSource } from "@/domain/bibleSync/names";

function ch(name: string, extra: Partial<ExtractCharacter> = {}): ExtractCharacter {
  return {
    name,
    aliases: [],
    role: "Supporting",
    species: "",
    humanoidForm: null,
    personality: "",
    appearance: "",
    relationships: [],
    ...extra,
  };
}

function propose(
  bible: StoryBibleData,
  chars: ExtractCharacter[],
  locs: Array<{ name: string; notes: string }> = [],
  series: KnownNameSource | null = null,
) {
  let mem = seedMemoryFromBible(bible);
  const ex = emptyChunkExtract();
  ex.characters.push(...chars);
  ex.locations.push(...locs);
  mem = mergeChunkIntoMemory(mem, ex);
  return buildProposalFromMemory({
    memory: mem,
    bible,
    canvasCards: [],
    draftScenes: [],
    draftExtra: "",
    depth: "quick",
    surfaces: { ...DEFAULT_ANALYZE_SURFACES_DEEP, canvas: false, draft: false, worldMap: false },
    series,
  });
}

function bibleWith(names: string[], locs: string[] = []): StoryBibleData {
  const b = emptyStoryBibleData();
  b.characters = names.map((n, i) =>
    newEmptyCharacter({ id: `c${i + 1}`, name: n, role: "Protagonist", personality: "known" }),
  );
  b.world.locations = locs.map((n, i) => ({ id: `l${i + 1}`, name: n, notes: "" }));
  return b;
}

const charRows = (rows: ProposalRow[]) => rows.filter((r) => r.kind === "character");

describe("Analyze uses the shared name normalizer", () => {
  it("normalizeName folds accents, apostrophes and whitespace", () => {
    expect(normalizeName("  Zoë  O’Brien ")).toBe("zoe o'brien");
    expect(matchName("Zoe", [{ id: "a", name: "Zoë" }])?.id).toBe("a");
    expect(matchName("O'Brien", [{ id: "b", name: "O’Brien" }])?.id).toBe("b");
  });

  it("a fragment of one existing card is an UNticked merge suggestion (target pre-chosen)", () => {
    const bible = bibleWith(["Mara Voss"]);
    const rows = charRows(propose(bible, [ch("Mara", { personality: "brave" })]).rows);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ action: "merge", selected: false, title: "Mara" });
    const p = rows[0]!.payload as CharacterPayload;
    expect(p.mergeInto).toEqual({ id: "c1", name: "Mara Voss" });
    expect(p.mergeCandidates).toEqual([{ id: "c1", name: "Mara Voss" }]);
    // No human decision → import / cleanup auto-apply never merges it.
    expect(selectImportAutoApplyRows(rows)).toEqual([]);

    // The user ticks it: merges into the pre-chosen card.
    const next = mergeBibleProposal(bible, [{ ...rows[0]!, selected: true }]);
    expect(next.characters.map((c) => c.name)).toEqual(["Mara Voss"]);
    expect(next.characters[0]!.aliases).toContain("Mara");
    expect(next.characters[0]!.personality).toContain("brave");
  });

  it("an overlap with several cards is an unselected choice; 'keep as new' creates a card", () => {
    const bible = bibleWith(["Mara Voss", "Mara Kell"]);
    const rows = charRows(propose(bible, [ch("Mara")]).rows);
    expect(rows[0]).toMatchObject({ action: "merge", selected: false });
    const p = rows[0]!.payload as CharacterPayload;
    expect(p.mergeInto).toBeNull();
    expect(p.mergeCandidates?.map((c) => c.name)).toEqual(["Mara Voss", "Mara Kell"]);
    expect(selectImportAutoApplyRows(rows)).toEqual([]);
    // User explicitly keeps it as a new card.
    const next = mergeBibleProposal(bible, [{ ...rows[0]!, selected: true }]);
    expect(next.characters.map((c) => c.name)).toEqual(["Mara Voss", "Mara Kell", "Mara"]);
  });

  it("accent / apostrophe variants update the existing card", () => {
    const bible = bibleWith(["Zoë O’Brien"]);
    const rows = charRows(propose(bible, [ch("Zoe O'Brien", { appearance: "tall" })]).rows);
    expect(rows[0]).toMatchObject({ action: "update" });
    const next = mergeBibleProposal(bible, rows);
    expect(next.characters).toHaveLength(1);
    expect(next.characters[0]!.appearance).toBe("tall");
  });

  it("per-kind place-head rule: person 'Victoria' vs place 'Victoria Station' is a plain create", () => {
    const bible = bibleWith([], ["Victoria Station"]);
    const rows = charRows(propose(bible, [ch("Victoria")]).rows);
    expect(rows[0]).toMatchObject({ action: "create", selected: true });
  });

  it("in-batch fragments merge into the fuller new name (after it is created)", () => {
    const bible = bibleWith([]);
    const proposal = propose(bible, [ch("Mara", { appearance: "scar" }), ch("Mara Voss")]);
    const rows = charRows(proposal.rows);
    const frag = rows.find((r) => r.title === "Mara")!;
    expect(frag).toMatchObject({ action: "merge", selected: false });
    expect((frag.payload as CharacterPayload).mergeInto).toEqual({ id: "", name: "Mara Voss" });
    const next = mergeBibleProposal(
      bible,
      rows.map((r) => (r === frag ? { ...r, selected: true } : r)),
    );
    expect(next.characters.map((c) => c.name)).toEqual(["Mara Voss"]);
    expect(next.characters[0]!.aliases).toEqual(["Mara"]);
    expect(next.characters[0]!.appearance).toBe("scar");
  });

  it("series Codex names are unselected with a note (and skipped by import auto-apply)", () => {
    const bible = bibleWith([]);
    const series: KnownNameSource = {
      characters: [{ id: "series:k", name: "Kael Dorn" }],
      locations: [],
    };
    const rows = charRows(propose(bible, [ch("Kael")], [], series).rows);
    expect(rows[0]).toMatchObject({ selected: false });
    expect(rows[0]!.summary).toMatch(/Series Codex/);
    expect(selectImportAutoApplyRows(rows)).toEqual([]);
  });

  it("location fragments suggest a merge and add a location alias", () => {
    const bible = bibleWith([], ["Rivermark Keep"]);
    const rows = propose(bible, [], [{ name: "Rivermark", notes: "river fort" }]).rows.filter(
      (r) => r.kind === "location",
    );
    expect(rows[0]).toMatchObject({ action: "merge", selected: false });
    const next = mergeBibleProposal(bible, [{ ...rows[0]!, selected: true }]);
    expect(next.world.locations).toHaveLength(1);
    expect(next.world.locations[0]!.aliases).toEqual(["Rivermark"]);
    expect(next.world.locations[0]!.notes).toBe("river fort");
  });

  it("apply time: a plain create that now collides with exactly one card merges instead", () => {
    const bible = bibleWith(["Mara Voss"]);
    const row: ProposalRow = {
      proposalId: "char:mara",
      kind: "character",
      title: "Mara",
      summary: "new character",
      action: "create",
      selected: true,
      payload: {
        name: "Mara",
        aliases: [],
        role: "Supporting",
        species: "",
        humanoidForm: null,
        personality: "",
        appearance: "",
        relationships: [],
      },
    };
    const next = mergeBibleProposal(bible, [row]);
    expect(next.characters.map((c) => c.name)).toEqual(["Mara Voss"]);
    expect(next.characters[0]!.aliases).toEqual(["Mara"]);
  });

  it("relationship targets resolve through fragments ('Voss' → 'Mara Voss')", () => {
    const bible = bibleWith(["Mara Voss", "Kael"]);
    const rows = charRows(
      propose(bible, [ch("Kael", { relationships: [{ targetName: "Voss", note: "rival" }] })]).rows,
    );
    const next = mergeBibleProposal(bible, rows);
    const kael = next.characters.find((c) => c.name === "Kael")!;
    expect(kael.relationshipLinks).toEqual([
      expect.objectContaining({ targetId: "c1", note: "rival" }),
    ]);
  });
});

describe("series Codex merge uses the shared normalizer", async () => {
  const { mergeSeriesCodexIntoBible } = await import("@/domain/series/mergeSeriesCodex");
  it("skips series entries matching project names or aliases (accent / apostrophe folded)", () => {
    const project = emptyStoryBibleData();
    project.characters = [
      newEmptyCharacter({ id: "p1", name: "Zoe", aliases: ["The Hawk"] }),
    ];
    project.world.locations = [{ id: "pl", name: "O'Brien Hall", notes: "" }];
    const codex = {
      characters: [
        newEmptyCharacter({ id: "s1", name: "Zoë" }),
        newEmptyCharacter({ id: "s2", name: "the hawk" }),
        newEmptyCharacter({ id: "s3", name: "Kael" }),
      ],
      world: {
        locations: [
          { id: "sl", name: "O’Brien Hall", notes: "" },
          { id: "sl2", name: "Dock", notes: "", aliases: ["obrien"] },
        ],
        magicRules: "",
        timeline: "",
      },
      customCharacterRoles: [],
    };
    const merged = mergeSeriesCodexIntoBible(project, codex as never);
    expect(merged.characters.map((c) => c.name)).toEqual(["Zoe", "Kael"]);
    expect(merged.world.locations.map((l) => l.name)).toEqual(["O'Brien Hall", "Dock"]);
  });
});

describe("review fixes: Analyze merge defaults (I1, I2, M5)", () => {
  it("an explicit merge choice (mergeChosen) lets auto-apply select the row", () => {
    const bible = bibleWith(["Mara Voss"]);
    const rows = charRows(propose(bible, [ch("Mara")]).rows);
    const chosen: ProposalRow = {
      ...rows[0]!,
      selected: true,
      payload: { ...(rows[0]!.payload as object), mergeChosen: true } as CharacterPayload,
    };
    expect(needsNameDecision(rows[0]!)).toBe(true);
    expect(needsNameDecision(chosen)).toBe(false);
    expect(selectImportAutoApplyRows([chosen])).toHaveLength(1);
  });

  it("title variants in one batch: the bare form suggests the titled card, unticked", () => {
    const rows = charRows(propose(bibleWith([]), [ch("Captain Hook"), ch("Hook")]).rows);
    const titled = rows.find((r) => r.title === "Captain Hook")!;
    const bare = rows.find((r) => r.title === "Hook")!;
    expect(titled).toMatchObject({ action: "create", selected: true });
    expect(bare).toMatchObject({ action: "merge", selected: false });
    expect((bare.payload as CharacterPayload).mergeInto).toEqual({ id: "", name: "Captain Hook" });
  });

  it("Mrs. next to an existing Mr. with the same surname is a plain new card", () => {
    const rows = charRows(propose(bibleWith(["Mr. Bennet"]), [ch("Mrs. Bennet")]).rows);
    expect(rows[0]).toMatchObject({ action: "create", selected: true });
  });

  it("select-all skips rows that need a name decision (no duplicate 'keep as new')", () => {
    useAnalyzeStore.setState({
      proposal: {
        rows: [
          {
            proposalId: "a",
            kind: "character",
            title: "Mara",
            summary: "",
            action: "merge",
            selected: false,
            payload: { name: "Mara", mergeCandidates: [{ id: "c1", name: "Mara Voss" }, { id: "c2", name: "Mara Kell" }], mergeInto: null },
          },
          {
            proposalId: "b",
            kind: "character",
            title: "Kael",
            summary: "",
            action: "create",
            selected: false,
            payload: { name: "Kael", codexNote: "In Series Codex" },
          },
          {
            proposalId: "c",
            kind: "character",
            title: "Brin",
            summary: "",
            action: "create",
            selected: false,
            payload: { name: "Brin" },
          },
        ],
      } as never,
    });
    useAnalyzeStore.getState().setTabSelected(["character"], true);
    const sel = useAnalyzeStore.getState().proposal!.rows.map((r) => [r.proposalId, r.selected]);
    expect(sel).toEqual([
      ["a", false],
      ["b", false],
      ["c", true],
    ]);
    // Choosing a target is an explicit decision: selected + mergeChosen.
    useAnalyzeStore.getState().setRowMergeInto("a", { id: "c1", name: "Mara Voss" });
    const a = useAnalyzeStore.getState().proposal!.rows[0]!;
    expect(a.selected).toBe(true);
    expect((a.payload as CharacterPayload).mergeChosen).toBe(true);
    useAnalyzeStore.setState({ proposal: null });
  });
});
