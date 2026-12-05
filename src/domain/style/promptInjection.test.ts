/** @vitest-environment happy-dom */
import { beforeEach, describe, expect, it, vi } from "vitest";

const calls: { tool: string; userPrompt: string }[] = [];
vi.mock("@/domain/history/runGeneration", () => ({
  runGeneration: vi.fn(async (input: { tool: string; userPrompt: string }) => {
    calls.push({ tool: input.tool, userPrompt: input.userPrompt });
    return `card-${calls.length}`;
  }),
}));

import { emptyStoryBibleData } from "@/domain/bible/types";
import { runRewrite } from "@/domain/tools/runRewrite";
import { runWrite } from "@/domain/tools/runWrite";
import { runBrainstorm, runDescribe, runExpand } from "@/domain/tools/runSpark";
import { STYLE_BRIEF_HEADER } from "@/domain/style/inject";
import { buildProfileFromSamples } from "@/domain/style/fromSamples";
import { newStyleSample } from "@/domain/style/profile";
import { useBibleStore } from "@/stores/bibleStore";
import { BUILTIN_REWRITE_PRESETS, useRewriteSettings } from "@/stores/rewriteSettings";
import { useSparkSettings } from "@/stores/sparkSettings";
import { useWriteSettings } from "@/stores/writeSettings";

const SOURCE = "Mara watched the harbor lights and counted the boats.";

function profile() {
  return buildProfileFromSamples([
    newStyleSample({
      title: "Harbor",
      source: "paste",
      text: "I walked home. I walked home. The harbor stayed dark. The harbor stayed dark.",
    }),
  ]);
}

beforeEach(() => {
  calls.length = 0;
  useWriteSettings.setState({ cardCount: 1, useStoryBible: false });
  useRewriteSettings.setState({ cardCount: 1, pendingSource: null });
  useSparkSettings.setState({
    describeCardCount: 1,
    expandCardCount: 1,
    brainstormCardCount: 1,
    pendingSource: null,
  });
  const data = emptyStoryBibleData();
  data.styleProfile = profile();
  useBibleStore.setState({ data, enabled: true });
});

describe("tool prompts carry the style brief", () => {
  it("injects the measured brief for Write, Rewrite, Expand, Describe, and Brainstorm", async () => {
    const sentence = "Sentence lengths in the sample";
    await runWrite({ mode: "auto" });
    await runRewrite({
      preset: BUILTIN_REWRITE_PRESETS[0]!,
      sourceText: SOURCE,
      sourceFrom: 1,
      sourceTo: 20,
    });
    await runDescribe({ presetId: "five-senses", sourceText: SOURCE, sourceFrom: 1, sourceTo: 20 });
    await runExpand({ sourceText: SOURCE, sourceFrom: 1, sourceTo: 20 });
    await runBrainstorm({ categoryId: "dialogue", sourceText: SOURCE });

    expect(calls.filter((c) => c.tool === "write")).toHaveLength(1);
    const tools = ["write", "rewrite", "describe", "expand", "brainstorm"];
    for (const tool of tools) {
      const hit = calls.find((c) => c.tool === tool);
      expect(hit, tool).toBeTruthy();
      expect(hit!.userPrompt.startsWith(STYLE_BRIEF_HEADER)).toBe(true);
      expect(hit!.userPrompt).toContain(sentence);
      expect(hit!.userPrompt).toContain("harbor");
    }
  });

  it("leaves the prompt alone when that tool's toggle is off", async () => {
    const data = useBibleStore.getState().data;
    data.styleProfile!.tools.write = false;
    useBibleStore.setState({ data });
    await runWrite({ mode: "auto" });
    expect(calls[0]?.userPrompt.startsWith(STYLE_BRIEF_HEADER)).toBe(false);
  });
});
