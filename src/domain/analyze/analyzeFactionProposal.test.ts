import { describe, expect, it } from "vitest";
import { buildProposalFromMemory } from "@/domain/analyze/buildProposalFromMemory";
import { emptyEntityMemory, type EntityMemory } from "@/domain/analyze/entityMemory";
import {
  mergeBibleProposal,
  needsNameDecision,
  selectBibleRowsForApply,
  selectImportAutoApplyRows,
} from "@/domain/analyze/mergeBibleProposal";
import {
  DEFAULT_ANALYZE_SURFACES_DEEP,
  type FactionPayload,
  type ProposalRow,
} from "@/domain/analyze/types";
import {
  emptyStoryBibleData,
  newEmptyCharacter,
  newEmptyFaction,
  type StoryBibleData,
} from "@/domain/bible/types";

function build(memory: EntityMemory, bible: StoryBibleData) {
  return buildProposalFromMemory({
    memory,
    bible,
    canvasCards: [],
    draftScenes: [],
    draftExtra: "",
    depth: "deep",
    surfaces: DEFAULT_ANALYZE_SURFACES_DEEP,
  });
}

const fac = (name: string, patch: Partial<FactionPayload> = {}) => ({
  name,
  aliases: [],
  type: "",
  notes: "",
  members: [],
  ...patch,
});

function factionRows(rows: ProposalRow[]) {
  return rows.filter((r) => r.kind === "faction");
}

describe("Analyze proposal: factions", () => {
  it("proposes a new Faction card (selected) and never a character / canvas card for it", () => {
    const mem = emptyEntityMemory();
    mem.factions.push(fac("Iron Company", { type: "company", notes: "sellswords", members: ["Mara"] }));
    const rows = build(mem, emptyStoryBibleData()).rows;
    const f = factionRows(rows);
    expect(f).toHaveLength(1);
    expect(f[0]).toMatchObject({ title: "Iron Company", action: "create", selected: true });
    expect((f[0]!.payload as FactionPayload).members).toEqual(["Mara"]);
    expect(rows.some((r) => r.kind === "character" || r.kind === "location")).toBe(false);
    expect(rows.some((r) => r.kind === "canvasCard" && r.title.includes("Iron"))).toBe(false);
  });

  it("updates an existing faction only with real deltas", () => {
    const bible = emptyStoryBibleData();
    const mara = newEmptyCharacter({ name: "Mara" });
    bible.characters.push(mara);
    bible.factions.push(
      newEmptyFaction({ name: "Iron Company", type: "company", description: "sellswords", memberIds: [mara.id] }),
    );
    const same = emptyEntityMemory();
    same.factions.push(fac("Iron Company", { type: "company", notes: "sellswords", members: ["Mara"] }));
    expect(factionRows(build(same, bible).rows)).toEqual([]);

    const more = emptyEntityMemory();
    more.factions.push(fac("the Iron Company", { notes: "paid in iron", members: ["Mara", "Tobin"], aliases: ["the Company"] }));
    more.characters.push({ name: "Tobin", aliases: [], role: "Supporting", species: "", humanoidForm: null, personality: "", appearance: "", relationships: [] });
    const rows = factionRows(build(more, bible).rows);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.action).toBe("update");
    expect(rows[0]!.summary).toMatch(/description\+=/);
    expect(rows[0]!.summary).toMatch(/members/);
    expect(rows[0]!.summary).toMatch(/aliases/);

    // "the" alone is not a new alias; an unknown member name is not a delta.
    const articleOnly = emptyEntityMemory();
    articleOnly.factions.push(fac("The Iron Company", { members: ["Stranger"] }));
    expect(factionRows(build(articleOnly, bible).rows)).toEqual([]);
  });

  it("an overlapping name becomes an unticked merge suggestion", () => {
    const bible = emptyStoryBibleData();
    const existing = newEmptyFaction({ name: "Order of the Heron" });
    bible.factions.push(existing);
    const mem = emptyEntityMemory();
    mem.factions.push(fac("Heron Order"));
    mem.factions.push(fac("Heron"));
    const rows = factionRows(build(mem, bible).rows);
    const heron = rows.find((r) => r.title === "Heron")!;
    expect(heron.action).toBe("merge");
    expect(heron.selected).toBe(false);
    expect((heron.payload as FactionPayload).mergeInto).toEqual({ id: existing.id, name: existing.name });
    expect(needsNameDecision(heron)).toBe(true);
  });

  it("a faction named like an existing Character card starts unticked and points to Move to Factions", () => {
    const bible = emptyStoryBibleData();
    bible.characters.push(newEmptyCharacter({ name: "Old Guild" }));
    const mem = emptyEntityMemory();
    mem.factions.push(fac("Old Guild", { notes: "ledger keepers" }));
    const [row] = factionRows(build(mem, bible).rows);
    expect(row!.selected).toBe(false);
    expect(row!.summary).toMatch(/Character card “Old Guild”/);
    expect(row!.summary).toMatch(/Move to Factions/);
    expect(needsNameDecision(row!)).toBe(true);
    expect(selectBibleRowsForApply([row!])).toEqual([]);
    expect(selectImportAutoApplyRows([row!])).toEqual([]);
  });
});

function frow(payload: FactionPayload, patch: Partial<ProposalRow> = {}): ProposalRow {
  return {
    proposalId: `faction:${payload.name}`,
    kind: "faction",
    title: payload.name,
    summary: "",
    action: "create",
    selected: true,
    payload,
    ...patch,
  };
}

describe("mergeBibleProposal: factions", () => {
  it("creates a Faction card with members linked to existing and same-batch characters", () => {
    const bible = emptyStoryBibleData();
    const mara = newEmptyCharacter({ name: "Mara Voss", aliases: ["Mara"] });
    bible.characters.push(mara);
    const next = mergeBibleProposal(bible, [
      frow(fac("Iron Company", { type: "company", notes: "sellswords", aliases: ["the Company"], members: ["Mara", "Tobin", "Nobody"] })),
      {
        proposalId: "char:tobin",
        kind: "character",
        title: "Tobin",
        summary: "",
        action: "create",
        selected: true,
        payload: { name: "Tobin", aliases: [], role: "Supporting", species: "", humanoidForm: null, personality: "", appearance: "", relationships: [] },
      },
    ]);
    expect(next.factions).toHaveLength(1);
    const f = next.factions[0]!;
    expect(f).toMatchObject({ name: "Iron Company", type: "company", description: "sellswords", aliases: ["the Company"] });
    const tobin = next.characters.find((c) => c.name === "Tobin")!;
    expect(f.memberIds).toEqual([mara.id, tobin.id]);
    expect(next.world.locations).toEqual([]);
  });

  it("updates fill-empty / append only and merges into a chosen target as an alias", () => {
    const bible = emptyStoryBibleData();
    const heron = newEmptyFaction({ name: "Order of the Heron", type: "order", description: "monks", goals: "keep the flame" });
    bible.factions.push(heron);
    const next = mergeBibleProposal(bible, [
      frow(fac("Order of the Heron", { type: "church", notes: "they hoard maps" }), { action: "update" }),
      frow(fac("Herons", { notes: "monks" }), {
        action: "merge",
        payload: { ...fac("Herons", { notes: "monks" }), mergeInto: { id: heron.id, name: heron.name }, mergeChosen: true },
      }),
    ]);
    expect(next.factions).toHaveLength(1);
    const f = next.factions[0]!;
    expect(f.type).toBe("order");
    expect(f.goals).toBe("keep the flame");
    expect(f.description).toContain("monks");
    expect(f.description).toContain("they hoard maps");
    expect(f.aliases).toEqual(["Herons"]);
  });

  it("bulk selection includes decided faction rows", () => {
    const r = frow(fac("Iron Company"), { selected: false });
    expect(selectBibleRowsForApply([r]).map((x) => x.selected)).toEqual([true]);
    expect(selectImportAutoApplyRows([r])).toHaveLength(1);
  });
});

describe("Analyze review: Select creates only", () => {
  it("never ticks creates that need a name decision (Codex / Character-card name)", async () => {
    const { useAnalyzeStore } = await import("@/stores/analyzeStore");
    const base = { summary: "", selected: false } as const;
    useAnalyzeStore.setState({
      proposal: {
        depth: "quick",
        surfaces: DEFAULT_ANALYZE_SURFACES_DEEP,
        rows: [
          { ...base, proposalId: "a", kind: "faction", title: "Iron Company", action: "create", payload: fac("Iron Company") },
          { ...base, proposalId: "b", kind: "faction", title: "Old Guild", action: "create", payload: { ...fac("Old Guild"), characterCardNote: "x" } },
          { ...base, proposalId: "c", kind: "faction", title: "Heron", action: "update", selected: true, payload: fac("Heron") },
        ],
      },
    });
    useAnalyzeStore.getState().selectCreatesOnly(["faction"]);
    expect(useAnalyzeStore.getState().proposal!.rows.map((r) => [r.proposalId, r.selected])).toEqual([
      ["a", true],
      ["b", false],
      ["c", false],
    ]);
    useAnalyzeStore.setState({ proposal: null });
  });
});
