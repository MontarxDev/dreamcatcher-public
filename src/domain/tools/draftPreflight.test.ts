import { describe, expect, it } from "vitest";
import {
  buildOutlineHintForScenes,
  buildQuickStartScenesFromBible,
  defaultGenerateScenesChapterId,
  estimateChapterWords,
  fullChapterMaxTokens,
  parseDraftScenesFromContent,
  planDraftSceneSeedApply,
  planFullChapterPreflight,
  planGenerateScenesOutlineContext,
  resolveOutlineChapterForScenes,
  resolveSceneApplyMode,
  sceneApplyNeedsConfirm,
  type OutlineChapterForScenes,
} from "@/domain/tools/runStoryTools";

function och(
  id: string,
  title: string,
  patch: Partial<OutlineChapterForScenes & { documentId?: string }> = {},
): OutlineChapterForScenes & { documentId?: string } {
  return {
    id,
    title,
    summary: patch.summary ?? `${title} summary`,
    pov: patch.pov ?? "Ava",
    tense: patch.tense ?? "Past",
    documentId: patch.documentId,
  };
}

describe("draft preflight", () => {
  it("estimates more words for more scenes", () => {
    expect(estimateChapterWords(1, 0)).toBe(700);
    expect(estimateChapterWords(3, 0)).toBe(2100);
    expect(estimateChapterWords(3, 400)).toBeGreaterThan(2100);
  });

  it("caps estimate to fullChapterMaxTokens budget (honest preflight)", () => {
    // 9 scenes raw = min(6000, 6300) = 6000 → maxTokens 6000 → ~3000 words
    expect(estimateChapterWords(9, 0)).toBe(3000);
    expect(fullChapterMaxTokens(6000)).toBe(6000);
    expect(fullChapterMaxTokens(700)).toBe(4000);
    expect(fullChapterMaxTokens(2100)).toBe(4200);
  });

  it("planFullChapterPreflight exposes chips: bible, scenes, words, continuity", () => {
    const outline = [
      och("ch1", "Harbor", { documentId: "d1", summary: "arrive" }),
      och("ch2", "Betrayal", { documentId: "d2", summary: "turn" }),
      och("ch3", "Escape"),
    ];
    const docs = [
      { id: "d1", title: "One", body: "<p>alpha beta gamma</p>" },
      { id: "d2", title: "Two", body: "<p>delta epsilon</p>" },
    ];
    const mid = planFullChapterPreflight({
      sceneCount: 3,
      extraLen: 0,
      bibleEnabled: true,
      activeOutlineChapterId: "ch3",
      outlineChapters: outline,
      documents: docs,
    });
    expect(mid.bibleOn).toBe(true);
    expect(mid.sceneCount).toBe(3);
    expect(mid.wordEstimate).toBe(2100);
    expect(mid.maxTokens).toBe(4200);
    expect(mid.continuitySourceCount).toBe(2);
    expect(mid.activeChapterTitle).toBe("Escape");

    const first = planFullChapterPreflight({
      sceneCount: 1,
      extraLen: 0,
      bibleEnabled: false,
      activeOutlineChapterId: "ch1",
      outlineChapters: outline,
      documents: docs,
    });
    expect(first.bibleOn).toBe(false);
    expect(first.continuitySourceCount).toBe(0);
    expect(first.activeChapterTitle).toBe("Harbor");
  });
});

describe("scene apply preflight (Q3)", () => {
  it("empty draft does not need confirm (fill OK)", () => {
    expect(sceneApplyNeedsConfirm(0)).toBe(false);
    expect(resolveSceneApplyMode(0, "auto")).toBe("replace");
  });

  it("existing scenes need confirm under auto", () => {
    expect(sceneApplyNeedsConfirm(1)).toBe(true);
    expect(sceneApplyNeedsConfirm(3)).toBe(true);
    expect(resolveSceneApplyMode(2, "auto")).toBe("needs-confirm");
  });

  it("explicit replace/append skips confirm", () => {
    expect(resolveSceneApplyMode(5, "replace")).toBe("replace");
    expect(resolveSceneApplyMode(5, "append")).toBe("append");
    expect(resolveSceneApplyMode(0, "append")).toBe("append");
  });

  it("parses proposed scenes from generation JSON", () => {
    const content = `Here you go:\n{"scenes":[{"title":"Opening","pov":"Ava","tense":"Past","location":"Harbor","beat":"Arrival"},{"title":"  ","pov":"x"},{"title":"Turn","beat":"Choice"}]}\n`;
    const scenes = parseDraftScenesFromContent(content, {
      pov: "Default",
      tense: "Present",
    });
    expect(scenes).toHaveLength(2);
    expect(scenes[0]).toEqual({
      title: "Opening",
      pov: "Ava",
      tense: "Past",
      location: "Harbor",
      beat: "Arrival",
    });
    expect(scenes[1]).toEqual({
      title: "Turn",
      pov: "Default",
      tense: "Present",
      location: "",
      beat: "Choice",
    });
  });

  it("returns empty list on unparseable content", () => {
    expect(parseDraftScenesFromContent("no json here")).toEqual([]);
    expect(parseDraftScenesFromContent("{not valid")).toEqual([]);
  });
});

describe("Quick Start / Fill First Chapter seed (trust residual)", () => {
  it("prefers plot scenes over beats", () => {
    const scenes = buildQuickStartScenesFromBible({
      scenes: [
        {
          title: "Harbor",
          pov: "Ava",
          tense: "Past",
          location: "Dock",
          beat: "Arrive",
        },
      ],
      beats: [{ title: "Should not use" }],
      characters: [{ name: "X" }],
      locations: [{ name: "Y" }],
    });
    expect(scenes).toHaveLength(1);
    expect(scenes[0]).toEqual({
      title: "Harbor",
      pov: "Ava",
      tense: "Past",
      location: "Dock",
      beat: "Arrive",
    });
  });

  it("falls back to beats then Opening/triple with bible defaults", () => {
    const fromBeats = buildQuickStartScenesFromBible({
      scenes: [],
      beats: [{ title: "Hook" }, { title: "Turn" }],
      characters: [{ name: "Mara" }],
      locations: [{ name: "Keep" }],
    });
    expect(fromBeats).toHaveLength(2);
    expect(fromBeats[0]).toMatchObject({
      title: "Hook",
      pov: "Mara",
      location: "Keep",
      beat: "Hook",
    });

    const opening = buildQuickStartScenesFromBible({
      scenes: [],
      beats: [],
      characters: [{ name: "Mara" }],
      locations: [{ name: "Keep" }],
      braindump: "A lost crown and a stubborn thief",
    });
    expect(opening).toHaveLength(1);
    expect(opening[0].title).toBe("Opening");
    expect(opening[0].pov).toBe("Mara");
    expect(opening[0].beat).toContain("lost crown");

    const triple = buildQuickStartScenesFromBible(
      { scenes: [], beats: [] },
      { emptyFallback: "triple" },
    );
    expect(triple.map((s) => s.title)).toEqual([
      "Opening",
      "Complication",
      "Turn",
    ]);
  });

  it("does not silently cap scenes/beats (Fill First Chapter default)", () => {
    const many = Array.from({ length: 8 }, (_, i) => ({
      title: `S${i + 1}`,
    }));
    // No maxScenes → keep all (Bible Fill First Chapter path)
    expect(buildQuickStartScenesFromBible({ scenes: many })).toHaveLength(8);
    expect(
      buildQuickStartScenesFromBible(
        { scenes: many },
        { emptyFallback: "opening" },
      ),
    ).toHaveLength(8);
    const manyBeats = Array.from({ length: 7 }, (_, i) => ({
      title: `B${i + 1}`,
    }));
    expect(
      buildQuickStartScenesFromBible(
        { scenes: [], beats: manyBeats },
        { emptyFallback: "opening" },
      ),
    ).toHaveLength(7);
  });

  it("caps scene count only when maxScenes is set (Draft Quick Start)", () => {
    const many = Array.from({ length: 8 }, (_, i) => ({
      title: `S${i + 1}`,
    }));
    expect(
      buildQuickStartScenesFromBible(
        { scenes: many },
        { maxScenes: 5, emptyFallback: "triple" },
      ),
    ).toHaveLength(5);
    expect(
      buildQuickStartScenesFromBible({ scenes: many }, { maxScenes: 3 }),
    ).toHaveLength(3);
    // Non-positive maxScenes is ignored (no silent drop-to-zero)
    expect(
      buildQuickStartScenesFromBible({ scenes: many }, { maxScenes: 0 }),
    ).toHaveLength(8);
  });

  it("planDraftSceneSeedApply never silent-mutates non-empty draft under auto", () => {
    const seed = buildQuickStartScenesFromBible({
      scenes: [{ title: "A" }, { title: "B" }],
    });
    const empty = planDraftSceneSeedApply(0, seed, "auto");
    expect(empty.needsConfirm).toBe(false);
    expect(empty.applyMode).toBe("replace");

    const existing = planDraftSceneSeedApply(2, seed, "auto");
    expect(existing.needsConfirm).toBe(true);
    expect(existing.applyMode).toBeNull();
    expect(existing.scenes).toHaveLength(2);

    const forced = planDraftSceneSeedApply(2, seed, "append");
    expect(forced.needsConfirm).toBe(false);
    expect(forced.applyMode).toBe("append");
  });
});

describe("Generate Scenes chapter picker → chapterId path", () => {
  const chapters = [
    och("ch1", "Harbor Arrival", { pov: "Ava", tense: "Past" }),
    och("ch2", "The Betrayal", {
      summary: "Marcus turns",
      pov: "Marcus",
      tense: "Present",
    }),
    och("ch3", "Dawn Escape", { summary: "" }),
  ];

  it("defaults to first chapter id (and that id when only one)", () => {
    expect(defaultGenerateScenesChapterId(chapters)).toBe("ch1");
    expect(defaultGenerateScenesChapterId([chapters[0]])).toBe("ch1");
    expect(defaultGenerateScenesChapterId([])).toBeNull();
    expect(defaultGenerateScenesChapterId(undefined)).toBeNull();
    expect(defaultGenerateScenesChapterId(null)).toBeNull();
  });

  it("resolves explicit chapterId to that chapter", () => {
    const ch = resolveOutlineChapterForScenes(chapters, "ch2");
    expect(ch?.id).toBe("ch2");
    expect(ch?.title).toBe("The Betrayal");
    expect(ch?.pov).toBe("Marcus");
  });

  it("falls back to first chapter when chapterId omitted or invalid", () => {
    expect(resolveOutlineChapterForScenes(chapters)?.id).toBe("ch1");
    expect(resolveOutlineChapterForScenes(chapters, null)?.id).toBe("ch1");
    expect(resolveOutlineChapterForScenes(chapters, "")?.id).toBe("ch1");
    expect(resolveOutlineChapterForScenes(chapters, "missing")?.id).toBe("ch1");
  });

  it("returns undefined when outline is empty (synopsis path)", () => {
    expect(resolveOutlineChapterForScenes([], "ch1")).toBeUndefined();
    expect(resolveOutlineChapterForScenes(undefined)).toBeUndefined();
  });

  it("builds chapter hint with title/summary/pov/tense", () => {
    const hint = buildOutlineHintForScenes({ chapter: chapters[1] });
    expect(hint).toContain("Chapter: The Betrayal");
    expect(hint).toContain("Summary: Marcus turns");
    expect(hint).toContain("POV: Marcus");
    expect(hint).toContain("Tense: Present");
    expect(hint).not.toContain("Synopsis:");
  });

  it("builds synopsis/beats hint when no chapter (empty outline)", () => {
    const hint = buildOutlineHintForScenes({
      synopsis: "A heist gone wrong",
      beats: [{ title: "Setup" }, { title: "Twist" }],
    });
    expect(hint).toContain("Synopsis: A heist gone wrong");
    expect(hint).toContain("Setup; Twist");
    expect(hint).not.toContain("Chapter:");
  });

  it("empty synopsis/beats still produces a clear fallback hint", () => {
    const hint = buildOutlineHintForScenes({});
    expect(hint).toContain("Synopsis: (empty)");
    expect(hint).toContain("Beats: (none)");
  });

  it("planGenerateScenesOutlineContext wires picker chapterId into prompt hint", () => {
    const planned = planGenerateScenesOutlineContext({
      outlineChapters: chapters,
      chapterId: "ch2",
      synopsis: "should not appear",
      beats: [{ title: "ignored" }],
    });
    expect(planned.source).toBe("chapter");
    expect(planned.resolvedChapterId).toBe("ch2");
    expect(planned.chapter?.title).toBe("The Betrayal");
    expect(planned.outlineHint).toContain("The Betrayal");
    expect(planned.outlineHint).toContain("Marcus turns");
    expect(planned.outlineHint).not.toContain("should not appear");
  });

  it("plan defaults first chapter when UI omits chapterId", () => {
    const planned = planGenerateScenesOutlineContext({
      outlineChapters: chapters,
    });
    expect(planned.resolvedChapterId).toBe("ch1");
    expect(planned.outlineHint).toContain("Harbor Arrival");
  });

  it("plan uses synopsis path when outline empty (History still gets clear context)", () => {
    const planned = planGenerateScenesOutlineContext({
      outlineChapters: [],
      chapterId: "ch1",
      synopsis: "Lonely lighthouse",
      beats: [{ title: "Storm" }],
    });
    expect(planned.source).toBe("synopsis");
    expect(planned.resolvedChapterId).toBeNull();
    expect(planned.chapter).toBeUndefined();
    expect(planned.outlineHint).toContain("Lonely lighthouse");
    expect(planned.outlineHint).toContain("Storm");
  });

  it("chapter POV/tense become parse defaults for proposed scenes", () => {
    const planned = planGenerateScenesOutlineContext({
      outlineChapters: chapters,
      chapterId: "ch2",
    });
    const content =
      '{"scenes":[{"title":"Reveal","location":"Dock","beat":"Truth"}]}';
    const scenes = parseDraftScenesFromContent(content, {
      pov: planned.chapter?.pov,
      tense: planned.chapter?.tense,
    });
    expect(scenes).toEqual([
      {
        title: "Reveal",
        pov: "Marcus",
        tense: "Present",
        location: "Dock",
        beat: "Truth",
      },
    ]);
  });

  it("existing scenes still need confirm regardless of chapterId path", () => {
    // Trust lock: chapter picker must not bypass Replace/Append/Cancel.
    expect(resolveSceneApplyMode(2, "auto")).toBe("needs-confirm");
    const planned = planGenerateScenesOutlineContext({
      outlineChapters: chapters,
      chapterId: "ch3",
    });
    expect(planned.resolvedChapterId).toBe("ch3");
    expect(sceneApplyNeedsConfirm(1)).toBe(true);
  });
});
