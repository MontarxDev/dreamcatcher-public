import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/ai/router", () => ({
  callAI: vi.fn(),
}));

vi.mock("@/stores/toastStore", () => ({
  toast: vi.fn(),
}));

vi.mock("@/stores/bibleStore", () => ({
  useBibleStore: {
    getState: () => ({
      data: {
        overview: { braindump: "", genre: "", subgenre: "", styleSample: "" },
        characters: [],
        customCharacterRoles: [],
        world: { locations: [], magicRules: "", timeline: "" },
        plot: { synopsis: "", beats: [], scenes: [], outlineChapters: [] },
        keyDetails: "",
        trash: [],
      },
    }),
  },
}));

vi.mock("@/stores/canvasStore", () => ({
  useCanvasStore: {
    getState: () => ({ getCards: () => [] }),
  },
}));

vi.mock("@/stores/draftStore", () => ({
  useDraftStore: {
    getState: () => ({
      getDraft: () => ({ scenes: [], extraInstructions: "", proseMode: "muse-1.5" }),
    }),
  },
}));

vi.mock("@/stores/worldMapStore", () => ({
  useWorldMapStore: {
    getState: () => ({
      getMap: () => ({
        nodes: [],
        edges: [],
        viewport: { x: 0, y: 0, zoom: 1 },
        backgroundOpacity: 0.45,
        backgroundLocked: true,
        journeys: [],
        showJourney: true,
      }),
    }),
  },
}));

const projectState = {
  activeProjectId: "p1",
  activeDocumentId: "d1",
  documents: [
    {
      id: "d1",
      title: "Ch1",
      kind: "document",
      body: "<p>" + "Ada walked into London fog. ".repeat(40) + "</p>",
    },
  ] as Array<{ id: string; title: string; kind: string; body: string }>,
};

vi.mock("@/stores/projectStore", () => ({
  useProjectStore: {
    getState: () => projectState,
  },
}));

vi.mock("@/stores/settingsStore", () => ({
  useSettingsStore: {
    getState: () => ({ analyzeChunkWords: 80 }),
  },
}));

const cards: Array<{ id: string; label: string; content: string }> = [];
let addPendingCalls = 0;

vi.mock("@/stores/historyStore", () => ({
  useHistoryStore: {
    getState: () => ({
      addPending: () => {
        addPendingCalls += 1;
        const id = "card1";
        cards.push({ id, label: "", content: "" });
        return id;
      },
      updateCard: (id: string, patch: { label?: string }) => {
        const c = cards.find((x) => x.id === id);
        if (c && patch.label) c.label = patch.label;
      },
      completeCard: (id: string, content: string) => {
        const c = cards.find((x) => x.id === id);
        if (c) c.content = content;
      },
      finishCard: (
        id: string,
        opts: { content: string; label?: string; clearAbort?: boolean },
      ) => {
        const c = cards.find((x) => x.id === id);
        if (c) {
          c.content = opts.content;
          if (opts.label) c.label = opts.label;
        }
      },
      failCard: vi.fn(),
      setAbort: vi.fn(),
    }),
  },
}));

import { callAI } from "@/ai/router";
import { runAnalyzeStory } from "@/domain/analyze/runAnalyzeStory";
import {
  DEFAULT_ANALYZE_SURFACES_QUICK,
  isLargeAnalyzeJob,
  largeAnalyzeWarningMessage,
} from "@/domain/analyze/types";

describe("isLargeAnalyzeJob", () => {
  it("flags high chunk counts or long word counts", () => {
    expect(isLargeAnalyzeJob(16, 1000)).toBe(true);
    expect(isLargeAnalyzeJob(10, 25_001)).toBe(true);
    expect(isLargeAnalyzeJob(15, 25_000)).toBe(false);
    expect(largeAnalyzeWarningMessage(42)).toContain("42 chunks");
  });
});

describe("runAnalyzeStory", () => {
  beforeEach(() => {
    cards.length = 0;
    addPendingCalls = 0;
    vi.mocked(callAI).mockReset();
    vi.mocked(callAI).mockImplementation(async ({ prompt }) => {
      if (String(prompt).includes("styleSample")) {
        return {
          kind: "text" as const,
          text: JSON.stringify({
            styleSample: "wry",
            genre: "mystery",
            subgenre: "",
            synopsis: "Ada investigates",
            braindump: "",
            keyDetails: [],
            magicRules: "",
            timeline: "",
            draftExtraInstructions: "",
            suggestedTones: [],
          }),
        };
      }
      return {
        kind: "text" as const,
        text: JSON.stringify({
          characters: [
            {
              name: "Ada",
              aliases: [],
              role: "Protagonist",
              species: "human",
              humanoidForm: null,
              personality: "curious",
              appearance: "",
              relationships: [],
            },
          ],
          locations: [{ name: "London", notes: "foggy" }],
          beats: [],
          scenes: [],
          overviewHints: {
            genre: "mystery",
            subgenre: "",
            synopsisBeat: "",
            braindumpBeat: "",
            keyDetails: [],
          },
          worldHints: { magicRulesHint: "", timelineHint: "" },
          geography: { travels: [], journeyStops: [] },
          themes: [],
          imagePrompts: [],
          styleNotes: ["clipped"],
          chunkSummary: "Ada in London",
        }),
      };
    });
  });

  it("runs passes and builds a proposal", async () => {
    const result = await runAnalyzeStory({
      scope: "document",
      depth: "quick",
      surfaces: DEFAULT_ANALYZE_SURFACES_QUICK,
    });
    expect(result.proposal.rows.some((r) => r.kind === "character")).toBe(true);
    expect(callAI).toHaveBeenCalled();
    expect(result.historyCardId).toBe("card1");
    expect(result.summary).toContain("Proposal:");
    // finishCard is deferred to analyzeStore settle (React #185)
    expect(cards[0]?.content).toBe("");
    expect(addPendingCalls).toBe(1);
  });

  it("silent mode skips History pending card (domain auto-apply)", async () => {
    const result = await runAnalyzeStory({
      scope: "document",
      depth: "quick",
      surfaces: DEFAULT_ANALYZE_SURFACES_QUICK,
      silent: true,
    });
    expect(result.proposal.rows.some((r) => r.kind === "character")).toBe(true);
    expect(result.historyCardId).toBe("");
    expect(addPendingCalls).toBe(0);
    expect(cards).toHaveLength(0);
  });

  it(
    "hierarchical deep processes every chunk in multi-chunk chapters",
    async () => {
      // Hierarchical when chapters > 25; keep text short but force 2 chunks/chapter.
      projectState.documents = Array.from({ length: 26 }, (_, i) => ({
        id: `d${i}`,
        title: `Ch${i + 1}`,
        kind: "document",
        // ~120 words → 2 chunks at chunkWords=60
        body: "<p>" + `Word${i} alpha beta gamma. `.repeat(30) + "</p>",
      }));

      let passACalls = 0;
      vi.mocked(callAI).mockImplementation(async ({ prompt, system }) => {
        const p = String(prompt);
        const s = String(system ?? "");
        if (p.includes("styleSample") || s.includes("styleSample") || s.includes("style guide")) {
          return {
            kind: "text" as const,
            text: JSON.stringify({
              styleSample: "wry",
              genre: "fantasy",
              subgenre: "",
              synopsis: "",
              braindump: "",
              keyDetails: [],
              magicRules: "",
              timeline: "",
              draftExtraInstructions: "",
              suggestedTones: [],
            }),
          };
        }
        if (p.includes("not valid JSON")) {
          return {
            kind: "text" as const,
            text: JSON.stringify({
              characters: [],
              locations: [],
              beats: [],
              scenes: [],
              overviewHints: {
                genre: "",
                subgenre: "",
                synopsisBeat: "",
                braindumpBeat: "",
                keyDetails: [],
              },
              worldHints: { magicRulesHint: "", timelineHint: "" },
              geography: { travels: [], journeyStops: [] },
              themes: [],
              imagePrompts: [],
              styleNotes: [],
              chunkSummary: "repaired",
            }),
          };
        }
        passACalls += 1;
        return {
          kind: "text" as const,
          text: JSON.stringify({
            characters: [
              {
                name: `Hero${passACalls}`,
                aliases: [],
                role: "Supporting",
                species: "human",
                humanoidForm: null,
                personality: "",
                appearance: "",
                relationships: [],
              },
            ],
            locations: [],
            beats: [],
            scenes: [],
            overviewHints: {
              genre: "",
              subgenre: "",
              synopsisBeat: "",
              braindumpBeat: "",
              keyDetails: [],
            },
            worldHints: { magicRulesHint: "", timelineHint: "" },
            geography: { travels: [], journeyStops: [] },
            themes: [],
            imagePrompts: [],
            styleNotes: [],
            chunkSummary: `chunk ${passACalls}`,
          }),
        };
      });

      const result = await runAnalyzeStory({
        scope: "project",
        depth: "deep",
        surfaces: {
          bible: true,
          style: true,
          canvas: false,
          draft: false,
          worldMap: false,
        },
        chunkWords: 60,
      });

      // Must not collapse to first-chunk-only (would be 26). Expect 2+ per chapter.
      expect(result.chunkCount).toBeGreaterThan(26);
      expect(passACalls).toBe(result.chunkCount);
      expect(passACalls).toBeGreaterThan(26);
    },
    // ~7s alone; timed out at 15s under full-suite parallel load (flaky).
    60000,
  );

  it("retries once when Pass A returns invalid JSON", async () => {
    projectState.documents = [
      {
        id: "d1",
        title: "Ch1",
        kind: "document",
        body: "<p>" + "Ada walked into London fog. ".repeat(40) + "</p>",
      },
    ];
    let n = 0;
    let repairPrompt = "";
    vi.mocked(callAI).mockImplementation(async ({ prompt }) => {
      const p = String(prompt);
      if (p.includes("styleSample")) {
        return {
          kind: "text" as const,
          text: JSON.stringify({
            styleSample: "wry",
            genre: "mystery",
            subgenre: "",
            synopsis: "",
            braindump: "",
            keyDetails: [],
            magicRules: "",
            timeline: "",
            draftExtraInstructions: "",
            suggestedTones: [],
          }),
        };
      }
      n += 1;
      if (n === 1) {
        return { kind: "text" as const, text: "NOT JSON at all {{{" };
      }
      if (p.includes("not valid JSON")) {
        repairPrompt = p;
      }
      return {
        kind: "text" as const,
        text: JSON.stringify({
          characters: [
            {
              name: "Ada",
              aliases: [],
              role: "Protagonist",
              species: "human",
              humanoidForm: null,
              personality: "curious",
              appearance: "",
              relationships: [],
            },
          ],
          locations: [],
          beats: [],
          scenes: [],
          overviewHints: {
            genre: "",
            subgenre: "",
            synopsisBeat: "",
            braindumpBeat: "",
            keyDetails: [],
          },
          worldHints: { magicRulesHint: "", timelineHint: "" },
          geography: { travels: [], journeyStops: [] },
          themes: [],
          imagePrompts: [],
          styleNotes: [],
          chunkSummary: "ok",
        }),
      };
    });

    const result = await runAnalyzeStory({
      scope: "document",
      depth: "quick",
      surfaces: DEFAULT_ANALYZE_SURFACES_QUICK,
    });
    expect(result.proposal.rows.some((r) => r.kind === "character")).toBe(true);
    expect(n).toBeGreaterThanOrEqual(2);
    // Repair must re-include chunk TEXT (not only a truncated user prefix).
    expect(repairPrompt).toMatch(/TEXT:\s*\n/);
    expect(repairPrompt).toMatch(/Ada walked into London fog/);
  });

  it("runs Pass C on deep + worldMap when journeys sparse (canvas off)", async () => {
    projectState.documents = [
      {
        id: "d1",
        title: "Ch1",
        kind: "document",
        body: "<p>" + "Ada walked into London fog. ".repeat(40) + "</p>",
      },
    ];
    let passCCalls = 0;
    vi.mocked(callAI).mockImplementation(async ({ prompt }) => {
      const p = String(prompt);
      // Pass C schema uniquely includes canvasNotes
      if (p.includes("canvasNotes") && p.includes("journeys")) {
        passCCalls += 1;
        return {
          kind: "text" as const,
          text: JSON.stringify({
            themes: ["isolation"],
            canvasNotes: [],
            journeys: [
              {
                title: "Fog route",
                stops: [
                  { locationName: "London", note: "" },
                  { locationName: "Docks", note: "" },
                ],
              },
            ],
          }),
        };
      }
      return {
        kind: "text" as const,
        text: JSON.stringify({
          characters: [],
          locations: [{ name: "London", notes: "" }],
          beats: [],
          scenes: [],
          overviewHints: {
            genre: "",
            subgenre: "",
            synopsisBeat: "",
            braindumpBeat: "",
            keyDetails: [],
          },
          worldHints: { magicRulesHint: "", timelineHint: "" },
          geography: { travels: [], journeyStops: [] },
          themes: [],
          imagePrompts: [],
          styleNotes: [],
          chunkSummary: "ok",
        }),
      };
    });

    await runAnalyzeStory({
      scope: "document",
      depth: "deep",
      surfaces: {
        bible: false,
        style: false,
        canvas: false,
        draft: false,
        worldMap: true,
      },
    });

    expect(passCCalls).toBeGreaterThanOrEqual(1);
  });

  it("skips Pass C when deep but neither canvas nor worldMap", async () => {
    projectState.documents = [
      {
        id: "d1",
        title: "Ch1",
        kind: "document",
        body: "<p>" + "Ada walked into London fog. ".repeat(40) + "</p>",
      },
    ];
    let passCCalls = 0;
    vi.mocked(callAI).mockImplementation(async ({ prompt }) => {
      const p = String(prompt);
      if (p.includes("canvasNotes") && p.includes("journeys")) {
        passCCalls += 1;
      }
      if (p.includes("styleSample") || p.includes("suggestedTones")) {
        return {
          kind: "text" as const,
          text: JSON.stringify({
            styleSample: "wry",
            genre: "mystery",
            subgenre: "",
            synopsis: "",
            braindump: "",
            keyDetails: [],
            magicRules: "",
            timeline: "",
            draftExtraInstructions: "",
            suggestedTones: [],
          }),
        };
      }
      return {
        kind: "text" as const,
        text: JSON.stringify({
          characters: [],
          locations: [],
          beats: [],
          scenes: [],
          overviewHints: {
            genre: "",
            subgenre: "",
            synopsisBeat: "",
            braindumpBeat: "",
            keyDetails: [],
          },
          worldHints: { magicRulesHint: "", timelineHint: "" },
          geography: { travels: [], journeyStops: [] },
          themes: [],
          imagePrompts: [],
          styleNotes: [],
          chunkSummary: "ok",
        }),
      };
    });

    await runAnalyzeStory({
      scope: "document",
      depth: "deep",
      surfaces: {
        bible: true,
        style: true,
        canvas: false,
        draft: false,
        worldMap: false,
      },
    });

    expect(passCCalls).toBe(0);
  });

  it("retries once when Pass B returns invalid JSON", async () => {
    projectState.documents = [
      {
        id: "d1",
        title: "Ch1",
        kind: "document",
        body: "<p>" + "Ada walked into London fog. ".repeat(40) + "</p>",
      },
    ];
    let passBAttempts = 0;
    vi.mocked(callAI).mockImplementation(async ({ prompt }) => {
      const p = String(prompt);
      if (p.includes("styleSample") || p.includes("suggestedTones")) {
        passBAttempts += 1;
        if (passBAttempts === 1) {
          return { kind: "text" as const, text: "SYNTH NOT JSON {{{" };
        }
        return {
          kind: "text" as const,
          text: JSON.stringify({
            styleSample: "wry and clipped",
            genre: "mystery",
            subgenre: "",
            synopsis: "Ada investigates fog",
            braindump: "",
            keyDetails: [],
            magicRules: "",
            timeline: "",
            draftExtraInstructions: "",
            suggestedTones: ["wry"],
          }),
        };
      }
      return {
        kind: "text" as const,
        text: JSON.stringify({
          characters: [
            {
              name: "Ada",
              aliases: [],
              role: "Protagonist",
              species: "human",
              humanoidForm: null,
              personality: "curious",
              appearance: "",
              relationships: [],
            },
          ],
          locations: [],
          beats: [],
          scenes: [],
          overviewHints: {
            genre: "",
            subgenre: "",
            synopsisBeat: "",
            braindumpBeat: "",
            keyDetails: [],
          },
          worldHints: { magicRulesHint: "", timelineHint: "" },
          geography: { travels: [], journeyStops: [] },
          themes: [],
          imagePrompts: [],
          styleNotes: ["clipped"],
          chunkSummary: "ok",
        }),
      };
    });

    const result = await runAnalyzeStory({
      scope: "document",
      depth: "quick",
      surfaces: DEFAULT_ANALYZE_SURFACES_QUICK,
    });
    expect(passBAttempts).toBeGreaterThanOrEqual(2);
    expect(result.chunkCount).toBeGreaterThan(0);
    // Repaired synthesis should land as overview / style-related proposal rows.
    expect(
      result.proposal.rows.some(
        (r) =>
          r.kind === "overviewField" ||
          r.kind === "toneSuggestion" ||
          r.kind === "character",
      ),
    ).toBe(true);
  });
});
