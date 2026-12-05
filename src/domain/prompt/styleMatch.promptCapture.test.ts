/** @vitest-environment happy-dom */
/**
 * "Match my writing style" — prompt-capture proof.
 *
 * Runs each AI feature for real (feature code -> router -> openai-compat adapter)
 * with only `fetch` replaced by a recorder. Asserts that the request bodies that
 * leave the app carry the user's Style/Voice profile when it is on, that the
 * carried style is bounded, and that nothing style-related is sent when it is off.
 */
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { MANUSCRIPT_CONTEXT_MAX_WORDS } from "@/domain/tools/manuscriptContext";

const MANUSCRIPT_BLOCK_HEAD = "Established details from elsewhere in the manuscript";
import {
  FAR_MANUSCRIPT_MARK,
  SELECTION_TEXT,
  STYLE_DESC_MARK,
  STYLE_EXCERPT_MARK,
  captured,
  installFakeModelServer,
  makeStyleProfile,
  seedStory,
  setCanned,
  useCustomProvider,
  words,
  type Captured,
} from "@/test-utils/styleMatchHarness";
import { runRewrite } from "@/domain/tools/runRewrite";
import { runWrite, runToneRestyle } from "@/domain/tools/runWrite";
import {
  runBrainstorm,
  runDescribe,
  runExpand,
  runRelatedWords,
} from "@/domain/tools/runSpark";
import {
  generateCanvasTwist,
  generateFullChapter,
  generateOutlineFromCanvas,
  generateScenesFromOutline,
  runFeedback,
  runQuickEdit,
  runSensoryRewrite,
  runShrinkRay,
  runStoryTool,
} from "@/domain/tools/runStoryTools";
import { runContinuityCoach } from "@/domain/tools/runContinuityCoach";
import { suggestChapterTitles } from "@/domain/tools/suggestChapterTitles";
import { suggestBibleField } from "@/domain/bible/suggestBibleField";
import { sendChatMessage } from "@/domain/chat/sendChatMessage";
import { resetChatBibleCachesForTests } from "@/domain/chat/chatBibleContext";
import { BUILTIN_STORY_TOOLS } from "@/domain/storyTools/builtin";
import { BUILTIN_REWRITE_PRESETS, useRewriteSettings } from "@/stores/rewriteSettings";
import { useWriteSettings } from "@/stores/writeSettings";
import { useSparkSettings } from "@/stores/sparkSettings";
import { useBibleStore } from "@/stores/bibleStore";
import { useChatStore } from "@/stores/chatStore";
import { useDraftStore } from "@/stores/draftStore";
import { useCanvasStore } from "@/stores/canvasStore";
import { useProjectStore } from "@/stores/projectStore";
import { useHistoryStore } from "@/stores/historyStore";

let restore: () => void;
let seed: ReturnType<typeof seedStory>;

beforeAll(async () => {
  restore = installFakeModelServer();
  await useCustomProvider();
});
afterAll(() => restore());

function reset(style: string, bibleEnabled = true) {
  captured.length = 0;
  setCanned("CANNED-REPLY");
  resetChatBibleCachesForTests();
  seed?.destroy();
  seed = seedStory({ style, bibleEnabled });
  useRewriteSettings.setState({ cardCount: 1 } as never);
  useWriteSettings.setState({ cardCount: 1, useStoryBible: true } as never);
  useSparkSettings.setState({
    describeCardCount: 1,
    expandCardCount: 1,
    brainstormCardCount: 1,
  } as never);
}
afterEach(() => {
  seed?.destroy();
});

const STYLE_LINE = "You are writing in the style of:";

/** A prose-generating feature: how to run it. */
type Feature = {
  id: string;
  /** Exempt features carry no style by design (documented in the audit). */
  run: () => Promise<unknown>;
  /** Extra setup after reset() and before run(). */
  prep?: () => void;
};

function selArgs() {
  return { sourceText: SELECTION_TEXT, sourceFrom: seed.from, sourceTo: seed.to };
}

/** Real store path (what the "Clean up my chapters" button runs). */
async function runCleanupViaStore(): Promise<void> {
  const { projectsApi } = await import("@/domain/projects/api");
  const { useFirstTimeCleanupStore } = await import("@/stores/firstTimeCleanupStore");
  const proj = await projectsApi.createProject("Cleanup style");
  const d = await projectsApi.createDocument(proj.id, "Ch", "document", null);
  await projectsApi.updateDocumentBody(d.id, "<p>mara drew the blade slowly and wached the harbor</p>");
  useFirstTimeCleanupStore.setState({ phase: "offer", projectId: proj.id, entries: [] } as never);
  await useFirstTimeCleanupStore.getState().start({ aiSecondPass: true });
  useFirstTimeCleanupStore.getState().reset();
}

const FEATURES: Feature[] = [
  { id: "write-auto", run: () => runWrite({ mode: "auto" }) },
  { id: "write-guided", run: () => runWrite({ mode: "guided", instruction: "she hesitates" }) },
  { id: "write-continue-in-tone", run: () => runWrite({ mode: "toneShift", tones: ["Darker"] }) },
  { id: "tone-restyle", run: () => runToneRestyle({ ...selArgs(), }) },
  {
    id: "rewrite",
    run: () => runRewrite({ preset: BUILTIN_REWRITE_PRESETS[0]!, ...selArgs() }),
  },
  { id: "describe", run: () => runDescribe({ presetId: "five-senses", ...selArgs() }) },
  { id: "expand", run: () => runExpand({ ...selArgs() }) },
  { id: "brainstorm", run: () => runBrainstorm({ categoryId: "dialogue", sourceText: SELECTION_TEXT }) },
  { id: "sensory-rewrite", run: () => runSensoryRewrite() },
  { id: "quick-edit", run: () => runQuickEdit("make it punchier") },
  { id: "feedback", run: () => runFeedback() },
  { id: "shrink-ray", run: () => runShrinkRay() },
  { id: "continuity-coach", run: () => runContinuityCoach() },
  {
    id: "chat",
    run: () => sendChatMessage("Write me a short paragraph of Mara at the pier.", { allowEdits: true }),
  },
  {
    id: "draft-generate-scenes",
    run: () => generateScenesFromOutline(),
  },
  {
    id: "draft-full-chapter",
    prep: () => {
      const pid = seed.projectId;
      useDraftStore.getState().addScene(pid, { title: "Pier", beat: "Mara meets Tobias" });
    },
    run: () => generateFullChapter(),
  },
  {
    id: "canvas-outline",
    prep: () => {
      useCanvasStore.getState().addCard(seed.projectId, "beat", { title: "Dawn debt", body: "collector arrives" });
    },
    run: () => generateOutlineFromCanvas(),
  },
  {
    id: "canvas-twist",
    prep: () => {
      useCanvasStore.getState().addCard(seed.projectId, "beat", { title: "Dawn debt", body: "collector arrives" });
    },
    run: () => generateCanvasTwist(),
  },
  ...BUILTIN_STORY_TOOLS.map((t) => ({
    id: `story-tool:${t.id}`,
    run: () => runStoryTool(t.id),
  })),
  {
    id: "bible-suggest-timeline",
    run: () => suggestBibleField({ kind: "timeline" }),
  },
  { id: "related-words", run: () => runRelatedWords({ text: SELECTION_TEXT, from: seed.from, to: seed.to }) },
  {
    id: "bible-suggest-location-notes",
    run: () => suggestBibleField({ kind: "locationNotes", locationId: "l1" }),
  },
  {
    id: "bible-suggest-relationships",
    run: () =>
      suggestBibleField({ kind: "characterRelationships", characterId: "c-mara" }),
  },
  {
    id: "chapter-titles",
    run: () => suggestChapterTitles("d1"),
  },
  {
    id: "first-time-cleanup",
    run: () => runCleanupViaStore(),
  },
];

/** Features that legitimately produce word lists / analysis, not user-voice prose. */
const STYLE_EXEMPT: Record<string, string> = {};

async function runFeature(f: Feature): Promise<Captured[]> {
  f.prep?.();
  captured.length = 0;
  await f.run().catch(() => undefined);
  return [...captured];
}

describe("style ON: every prose-generating request carries the style profile", () => {
  for (const f of FEATURES) {
    it(f.id, async () => {
      reset(makeStyleProfile("A"));
      const reqs = await runFeature(f);
      expect(reqs.length, `${f.id} sent no model request`).toBeGreaterThan(0);
      for (const r of reqs) {
        expect(r.all, `${f.id}: style description missing`).toContain(`${STYLE_DESC_MARK}A`);
        expect(r.all, `${f.id}: style excerpt missing`).toContain(`${STYLE_EXCERPT_MARK}A`);
      }
    });
  }
});

describe("style ON: what is sent is bounded (never the manuscript)", () => {
  for (const f of FEATURES) {
    it(f.id, async () => {
      reset(makeStyleProfile("A"));
      const reqs = await runFeature(f);
      for (const r of reqs) {
        // Chapter titles intentionally read the opening ~2500 chars of ONE chapter.
        if (f.id !== "chapter-titles") {
          // Rewrite-class tools may carry a bounded "Established details"
          // block of related passages (Harvest fix); nothing else may.
          const parts = r.all.split(MANUSCRIPT_BLOCK_HEAD);
          const rest = [parts[0]!, ...parts.slice(1).map((p) => p.split("\n\n").slice(1).join("\n\n"))].join("");
          expect(rest, `${f.id} leaked far manuscript`).not.toContain(FAR_MANUSCRIPT_MARK);
          for (const p of parts.slice(1)) {
            const blockWords = p.split("\n\n")[0]!.split(/\s+/).filter(Boolean).length;
            expect(blockWords, `${f.id} manuscript block too large`).toBeLessThanOrEqual(
              MANUSCRIPT_CONTEXT_MAX_WORDS + 60,
            );
          }
        }
        // 3000-word chapter + 1500-word chapter exist; a prompt must stay far below.
        expect(r.words, `${f.id} prompt too large: ${r.words}w`).toBeLessThan(6500);
      }
    });
  }
});

describe("style OFF (Story Bible off): nothing style-related is sent", () => {
  for (const f of FEATURES) {
    it(f.id, async () => {
      reset(makeStyleProfile("A"), false);
      const reqs = await runFeature(f);
      for (const r of reqs) {
        expect(r.all).not.toContain(STYLE_DESC_MARK);
        expect(r.all).not.toContain(STYLE_EXCERPT_MARK);
        expect(r.all).not.toContain(STYLE_LINE);
      }
    });
  }
});

describe("style OFF (Write 'Use Story Bible' off)", () => {
  for (const mode of ["auto", "guided", "toneShift"] as const) {
    it(`write ${mode}`, async () => {
      reset(makeStyleProfile("A"));
      useWriteSettings.setState({ useStoryBible: false } as never);
      captured.length = 0;
      await runWrite({ mode, instruction: "x", tones: ["Darker"] }).catch(() => undefined);
      expect(captured.length).toBeGreaterThan(0);
      for (const r of captured) {
        expect(r.all).not.toContain(STYLE_DESC_MARK);
        expect(r.all).not.toContain(STYLE_LINE);
      }
    });
  }
  it("tone restyle", async () => {
    reset(makeStyleProfile("A"));
    useWriteSettings.setState({ useStoryBible: false } as never);
    captured.length = 0;
    await runToneRestyle({ ...selArgs() }).catch(() => undefined);
    expect(captured.length).toBeGreaterThan(0);
    for (const r of captured) expect(r.all).not.toContain(STYLE_DESC_MARK);
  });
});

describe("generic style words are only claimed when a style is actually sent", () => {
  it("Rewrite does not tell the model to use a Story Bible style sample when Bible is off", async () => {
    reset(makeStyleProfile("A"), false);
    const reqs = await runFeature(FEATURES.find((f) => f.id === "rewrite")!);
    for (const r of reqs) expect(r.all).not.toMatch(/Story Bible style sample/i);
  });
  it("Rewrite (Bible on but no style written) does not claim a style sample", async () => {
    reset("");
    const reqs = await runFeature(FEATURES.find((f) => f.id === "rewrite")!);
    for (const r of reqs) expect(r.all).not.toMatch(/Story Bible style sample/i);
  });
});

describe("Chat is told to apply the style to prose it writes", () => {
  it("ON: system prompt has an explicit instruction next to the style", async () => {
    reset(makeStyleProfile("A"));
    await sendChatMessage("Write me a paragraph.", { allowEdits: true });
    const r = captured[captured.length - 1]!;
    expect(r.system).toMatch(/match (that|the) style/i);
  });
  it("OFF: no such instruction", async () => {
    reset(makeStyleProfile("A"), false);
    await sendChatMessage("Write me a paragraph.", { allowEdits: true });
    expect(captured[captured.length - 1]!.system).not.toMatch(/match (that|the) style/i);
  });
});

describe("empty style is handled gracefully", () => {
  for (const f of FEATURES) {
    it(f.id, async () => {
      reset("   ");
      const reqs = await runFeature(f);
      expect(reqs.length).toBeGreaterThan(0);
      for (const r of reqs) {
        expect(r.all).not.toContain(STYLE_LINE);
        expect(r.all).not.toContain("undefined");
        expect(r.all).not.toMatch(/style of:\s*(\n|$)/);
      }
    });
  }
});

describe("very long style samples are truncated", () => {
  const long = `${makeStyleProfile("L")} ${words(2500, "longsample")} ZQTAILEND`;
  it("Write (full Bible) clips the sample to <= 400 words + ellipsis, tail never sent", async () => {
    reset(long);
    const r = (await runFeature(FEATURES.find((f) => f.id === "write-auto")!))[0]!;
    expect(r.all).toContain(`${STYLE_DESC_MARK}L`);
    expect(r.all).not.toContain("ZQTAILEND");
    expect(r.all).not.toContain("longsample2000");
    const seg = r.all.split(STYLE_LINE)[1]!.split("\n")[0]!;
    expect(seg.split(/\s+/).filter(Boolean).length).toBeLessThanOrEqual(402);
    expect(seg.trimEnd().endsWith("…")).toBe(true);
  });
  for (const id of ["rewrite", "describe", "brainstorm", "chat", "quick-edit", "feedback"]) {
    it(`${id} never sends more than ~400 style words`, async () => {
      reset(long);
      const reqs = await runFeature(FEATURES.find((f) => f.id === id)!);
      for (const r of reqs) {
        expect(r.all).not.toContain("ZQTAILEND");
        expect(r.all).not.toContain("longsample1000");
      }
    });
  }
  it("every feature's style segment is <= 400 words (100 when slim)", async () => {
    reset(long);
    const seen: Record<string, number> = {};
    for (const f of FEATURES) {
      reset(long);
      const reqs = await runFeature(f);
      for (const r of reqs) {
        const m = r.all.split(STYLE_LINE)[1];
        if (!m) continue;
        const n = m.split("\n")[0]!.split(/\s+/).filter(Boolean).length;
        seen[f.id] = Math.max(seen[f.id] ?? 0, n);
        expect(n, `${f.id} style words`).toBeLessThanOrEqual(402);
      }
    }
    if (process.env.DC_STYLE_TABLE) {
      const fs = await import("node:fs");
      fs.writeFileSync(process.env.DC_STYLE_TABLE, JSON.stringify(seen, null, 1));
    }
  });
  it("first-time cleanup clips the style hint to 240 chars", async () => {
    reset(long);
    const reqs = await runFeature(FEATURES.find((f) => f.id === "first-time-cleanup")!);
    expect(reqs.length).toBeGreaterThan(0);
    expect(reqs[0]!.system).toContain(`${STYLE_DESC_MARK}L`);
    expect(reqs[0]!.system).not.toContain("longsample5");
  });
});

describe("style scope and switching", () => {
  it("a different story's style replaces the previous one (no leak)", async () => {
    reset(makeStyleProfile("A"));
    let reqs = await runFeature(FEATURES.find((f) => f.id === "rewrite")!);
    expect(reqs[0]!.all).toContain(`${STYLE_DESC_MARK}A`);

    // switch to story B
    seed.destroy();
    seed = seedStory({ style: makeStyleProfile("B"), projectId: "p2" });
    captured.length = 0;
    await runRewrite({ preset: BUILTIN_REWRITE_PRESETS[0]!, ...selArgs() });
    expect(captured.length).toBeGreaterThan(0);
    for (const r of captured) {
      expect(r.all).toContain(`${STYLE_DESC_MARK}B`);
      expect(r.all).not.toContain(`${STYLE_DESC_MARK}A`);
    }
  });

  it("switching to a story with no style sends no style (does not reuse the old one)", async () => {
    reset(makeStyleProfile("A"));
    seed.destroy();
    seed = seedStory({ style: "", projectId: "p3" });
    captured.length = 0;
    await runRewrite({ preset: BUILTIN_REWRITE_PRESETS[0]!, ...selArgs() });
    for (const r of captured) expect(r.all).not.toContain(STYLE_DESC_MARK);
  });

  it("Chat picks up an edited Style immediately (format cache keyed on data)", async () => {
    reset(makeStyleProfile("A"));
    await sendChatMessage("hello there", {});
    expect(captured[captured.length - 1]!.all).toContain(`${STYLE_DESC_MARK}A`);
    const data = structuredClone(useBibleStore.getState().data);
    data.overview.styleSample = makeStyleProfile("C");
    useBibleStore.setState({ data });
    captured.length = 0;
    await sendChatMessage("and now?", {});
    const last = captured[captured.length - 1]!;
    expect(last.all).toContain(`${STYLE_DESC_MARK}C`);
    expect(last.all).not.toContain(`${STYLE_DESC_MARK}A`);
  });
});

void STYLE_EXEMPT;
void useProjectStore;
void useHistoryStore;
void useChatStore;
