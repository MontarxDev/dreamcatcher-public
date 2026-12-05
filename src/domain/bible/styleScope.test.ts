/** @vitest-environment happy-dom */
/**
 * Where the user's Style/Voice lives: per project, persisted with the Bible,
 * never shared between stories, never overwritten by the Series Codex merge.
 */
import { describe, expect, it } from "vitest";
import { bibleApi } from "@/domain/bible/api";
import { emptyStoryBibleData } from "@/domain/bible/types";
import { mergeSeriesCodexIntoBible } from "@/domain/series/mergeSeriesCodex";
import { formatBibleForPrompt } from "@/domain/prompt/formatBibleForPrompt";
import { useBibleStore } from "@/stores/bibleStore";

async function saveStyle(projectId: string, style: string, enabled = true) {
  const data = emptyStoryBibleData();
  data.overview.styleSample = style;
  await bibleApi.saveStoryBible(projectId, enabled, data);
}

describe("style scope + persistence", () => {
  it("round-trips through storage (what a restart reads back)", async () => {
    await saveStyle("scope-a", "ZQSCOPE-A terse noir");
    const rec = await bibleApi.getStoryBible("scope-a");
    expect(bibleApi.parse(rec).overview.styleSample).toBe("ZQSCOPE-A terse noir");
  });

  it("survives a full store reset + reload (simulated restart)", async () => {
    await saveStyle("scope-r", "ZQSCOPE-R lush baroque");
    useBibleStore.setState({ projectId: null, hydrated: false, data: emptyStoryBibleData() });
    await useBibleStore.getState().loadForProject("scope-r");
    expect(useBibleStore.getState().data.overview.styleSample).toBe("ZQSCOPE-R lush baroque");
  });

  it("is per story: loading story B never shows story A's style, and back again", async () => {
    await saveStyle("story-a", "ZQSCOPE-A voice");
    await saveStyle("story-b", "ZQSCOPE-B voice");
    const st = useBibleStore.getState();
    await st.loadForProject("story-a");
    expect(useBibleStore.getState().data.overview.styleSample).toBe("ZQSCOPE-A voice");
    await st.loadForProject("story-b");
    expect(useBibleStore.getState().data.overview.styleSample).toBe("ZQSCOPE-B voice");
    expect(formatBibleForPrompt(useBibleStore.getState().data)).not.toContain("ZQSCOPE-A");
    await st.loadForProject("story-a");
    expect(useBibleStore.getState().data.overview.styleSample).toBe("ZQSCOPE-A voice");
  });

  it("a brand-new story has no style (nothing inherited from the previous one)", async () => {
    await saveStyle("story-old", "ZQSCOPE-OLD voice");
    await useBibleStore.getState().loadForProject("story-old");
    await useBibleStore.getState().loadForProject("story-fresh");
    expect(useBibleStore.getState().data.overview.styleSample).toBe("");
    expect(formatBibleForPrompt(useBibleStore.getState().data)).not.toContain("writing in the style");
  });

  it("the per-project Bible on/off flag persists with it", async () => {
    await saveStyle("story-off", "ZQSCOPE-OFF voice", false);
    await useBibleStore.getState().loadForProject("story-off");
    expect(useBibleStore.getState().enabled).toBe(false);
  });

  it("the Series Codex merge never replaces or blanks the project style", () => {
    const project = emptyStoryBibleData();
    project.overview.styleSample = "ZQSCOPE-MERGE keep me";
    const merged = mergeSeriesCodexIntoBible(project, {
      characters: [],
      customCharacterRoles: [],
      world: { locations: [], magicRules: "x", timeline: "" },
    } as never);
    expect(merged.overview.styleSample).toBe("ZQSCOPE-MERGE keep me");
  });
});
