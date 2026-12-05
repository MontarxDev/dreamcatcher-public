import { describe, expect, it } from "vitest";
import { buildProposalFromMemory } from "@/domain/analyze/buildProposalFromMemory";
import {
  emptyEntityMemory,
  mergeChunkIntoMemory,
} from "@/domain/analyze/entityMemory";
import {
  ALL_ANALYZE_SURFACES,
  emptyChunkExtract,
  emptySynthesisExtract,
} from "@/domain/analyze/types";
import { emptyStoryBibleData } from "@/domain/bible/types";
import { emptyProjectWorldMap } from "@/domain/worldmap/types";

describe("buildProposalFromMemory", () => {
  it("builds character and style rows", () => {
    let mem = emptyEntityMemory();
    const ex = emptyChunkExtract();
    ex.characters.push({
      name: "Ada",
      aliases: [],
      role: "Protagonist",
      species: "human",
      humanoidForm: null,
      personality: "brilliant",
      appearance: "",
      relationships: [],
    });
    mem = mergeChunkIntoMemory(mem, ex);
    mem.synthesis = {
      ...emptySynthesisExtract(),
      styleSample: "wry prose",
      genre: "mystery",
    };

    const proposal = buildProposalFromMemory({
      memory: mem,
      bible: emptyStoryBibleData(),
      canvasCards: [],
      draftScenes: [],
      draftExtra: "",
      depth: "deep",
      surfaces: ALL_ANALYZE_SURFACES,
    });

    expect(proposal.rows.some((r) => r.kind === "character" && r.title === "Ada")).toBe(
      true,
    );
    expect(
      proposal.rows.some(
        (r) =>
          r.kind === "overviewField" &&
          (r.payload as { field: string }).field === "styleSample",
      ),
    ).toBe(true);
    expect(proposal.rows.some((r) => r.kind === "canvasCard")).toBe(true);
  });

  it("skips pure no-op character and location rows", () => {
    const bible = emptyStoryBibleData();
    bible.characters.push({
      id: "c1",
      name: "Ada",
      aliases: [],
      role: "Protagonist",
      species: "human",
      humanoidForm: false,
      personality: "brilliant",
      appearance: "dark hair",
      relationshipLinks: [],
      alwaysInclude: true,
      protected: false,
      portraitImageIds: [],
    });
    bible.world.locations.push({ id: "l1", name: "London", notes: "foggy" });

    let mem = emptyEntityMemory();
    const ex = emptyChunkExtract();
    ex.characters.push({
      name: "Ada",
      aliases: [],
      role: "Protagonist",
      species: "human",
      humanoidForm: null,
      personality: "brilliant",
      appearance: "dark hair",
      relationships: [],
    });
    ex.locations.push({ name: "London", notes: "foggy" });
    mem = mergeChunkIntoMemory(mem, ex);

    const proposal = buildProposalFromMemory({
      memory: mem,
      bible,
      canvasCards: [],
      draftScenes: [],
      draftExtra: "",
      depth: "quick",
      surfaces: {
        bible: true,
        style: false,
        canvas: false,
        draft: false,
        worldMap: false,
      },
    });

    expect(proposal.rows.some((r) => r.kind === "character")).toBe(false);
    expect(proposal.rows.some((r) => r.kind === "location")).toBe(false);
  });

  it("skips relationship bit when links already exist in Bible", () => {
    const bible = emptyStoryBibleData();
    bible.characters.push(
      {
        id: "c1",
        name: "Ada",
        aliases: [],
        role: "Protagonist",
        species: "human",
        humanoidForm: false,
        personality: "brilliant",
        appearance: "",
        relationshipLinks: [{ targetId: "c2", note: "colleagues" }],
        alwaysInclude: true,
        protected: false,
        portraitImageIds: [],
      },
      {
        id: "c2",
        name: "Charles",
        aliases: [],
        role: "Supporting",
        species: "human",
        humanoidForm: false,
        personality: "",
        appearance: "",
        relationshipLinks: [],
        alwaysInclude: false,
        protected: false,
        portraitImageIds: [],
      },
    );

    let mem = emptyEntityMemory();
    const ex = emptyChunkExtract();
    ex.characters.push({
      name: "Ada",
      aliases: [],
      role: "Protagonist",
      species: "human",
      humanoidForm: null,
      personality: "brilliant",
      appearance: "",
      relationships: [{ targetName: "Charles", note: "colleagues" }],
    });
    mem = mergeChunkIntoMemory(mem, ex);

    const proposal = buildProposalFromMemory({
      memory: mem,
      bible,
      canvasCards: [],
      draftScenes: [],
      draftExtra: "",
      depth: "quick",
      surfaces: {
        bible: true,
        style: false,
        canvas: false,
        draft: false,
        worldMap: false,
      },
    });

    expect(proposal.rows.some((r) => r.kind === "character")).toBe(false);
  });

  it("skips canvas card rows that already exist with no new body", () => {
    let mem = emptyEntityMemory();
    const ex = emptyChunkExtract();
    ex.characters.push({
      name: "Ada",
      aliases: [],
      role: "Protagonist",
      species: "human",
      humanoidForm: null,
      personality: "brilliant",
      appearance: "",
      relationships: [],
    });
    mem = mergeChunkIntoMemory(mem, ex);

    const proposal = buildProposalFromMemory({
      memory: mem,
      bible: emptyStoryBibleData(),
      canvasCards: [
        {
          id: "card1",
          kind: "character",
          title: "Ada",
          body: "Protagonist — brilliant",
          x: 0,
          y: 0,
        },
      ],
      draftScenes: [],
      draftExtra: "",
      depth: "quick",
      surfaces: {
        bible: false,
        style: false,
        canvas: true,
        draft: false,
        worldMap: false,
      },
    });

    expect(proposal.rows.some((r) => r.kind === "canvasCard")).toBe(false);
  });

  it("proposes map edges on quick depth when travels exist", () => {
    let mem = emptyEntityMemory();
    mem.travels.push({
      fromName: "London",
      toName: "Paris",
      kind: "road",
      label: "",
    });
    const proposal = buildProposalFromMemory({
      memory: mem,
      bible: emptyStoryBibleData(),
      canvasCards: [],
      draftScenes: [],
      draftExtra: "",
      depth: "quick",
      surfaces: {
        bible: false,
        style: false,
        canvas: false,
        draft: false,
        worldMap: true,
      },
    });
    expect(proposal.rows.some((r) => r.kind === "mapEdge")).toBe(true);
    // Missing endpoints become explicit location create proposals (no silent auto-add).
    expect(
      proposal.rows.filter((r) => r.kind === "location").map((r) => r.title).sort(),
    ).toEqual(["London", "Paris"]);
  });

  it("skips map edges that already exist on the world map", () => {
    const bible = emptyStoryBibleData();
    bible.world.locations.push(
      { id: "l1", name: "London", notes: "" },
      { id: "l2", name: "Paris", notes: "" },
    );
    const map = emptyProjectWorldMap();
    map.edges.push({
      id: "e1",
      sourceLocationId: "l1",
      targetLocationId: "l2",
      kind: "road",
    });

    let mem = emptyEntityMemory();
    mem.travels.push({
      fromName: "London",
      toName: "Paris",
      kind: "road",
      label: "",
    });

    const proposal = buildProposalFromMemory({
      memory: mem,
      bible,
      canvasCards: [],
      draftScenes: [],
      draftExtra: "",
      depth: "quick",
      surfaces: {
        bible: false,
        style: false,
        canvas: false,
        draft: false,
        worldMap: true,
      },
      worldMap: map,
    });

    expect(proposal.rows.some((r) => r.kind === "mapEdge")).toBe(false);
  });

  it("still fill-empty only for styleSample (does not break fill-empty rules)", () => {
    const bible = emptyStoryBibleData();
    bible.overview.styleSample = "existing style";
    let mem = emptyEntityMemory();
    mem.synthesis = {
      ...emptySynthesisExtract(),
      styleSample: "new style sample that is different",
    };
    const proposal = buildProposalFromMemory({
      memory: mem,
      bible,
      canvasCards: [],
      draftScenes: [],
      draftExtra: "",
      depth: "quick",
      surfaces: {
        bible: true,
        style: true,
        canvas: false,
        draft: false,
        worldMap: false,
      },
    });
    expect(
      proposal.rows.some(
        (r) =>
          r.kind === "overviewField" &&
          (r.payload as { field: string }).field === "styleSample",
      ),
    ).toBe(false);
  });
});
