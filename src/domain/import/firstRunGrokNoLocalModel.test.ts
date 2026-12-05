/** @vitest-environment happy-dom */
/**
 * First-run bug (StormView live test, "Harvest"): fresh install = Local mode,
 * a Grok key saved, no local model. Chapter split, Story Bible fill and
 * Match My Style never ran, and there was no Fill button. The cloud side is
 * stubbed here (no real key, no network).
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

const runAnalyzeStory = vi.fn();
vi.mock("@/domain/analyze/runAnalyzeStory", () => ({
  runAnalyzeStory: (...a: unknown[]) => runAnalyzeStory(...a),
}));
const smartSplitWithAi = vi.fn();
vi.mock("@/domain/import/smartSplitWithAi", () => ({
  smartSplitWithAi: (...a: unknown[]) => smartSplitWithAi(...a),
}));
vi.mock("@/lib/navigationHistory", () => ({ openEditorWithHistory: () => undefined }));

import { manuscriptAiRoute } from "@/ai/manuscriptAiRoute";
import { resolveProvider } from "@/ai/resolveProvider";
import { getAiSettings } from "@/ai/router";
import { __setScanStateForTests, createMemoryScanState } from "@/domain/bibleScan/scanState";
import {
  FILL_BIBLE_UNAVAILABLE,
  fillStoryBibleFromManuscript,
  importManuscriptFile,
} from "@/domain/import/importManuscript";
import { useBibleStore } from "@/stores/bibleStore";
import { useCloudKeyStatusStore } from "@/stores/cloudKeyStatusStore";
import { useConfirmStore } from "@/stores/confirmStore";
import { useOllamaStatusStore } from "@/stores/ollamaStatusStore";
import { useSettingsStore } from "@/stores/settingsStore";

const HARVEST = readFileSync(
  resolve(__dirname, "../../test-utils/fixtures/harvest.txt"),
  "utf8",
);

beforeEach(() => {
  localStorage.clear();
  useSettingsStore.setState({ aiMode: "local", cloudProvider: "grok", ollamaModel: "llama3.1" });
  useCloudKeyStatusStore.setState({ byProvider: { grok: true } } as never);
  // Ollama answers but has no model pulled (the StormView case).
  useOllamaStatusStore.setState({
    connected: true,
    models: [],
    lastCheckedAt: new Date().toISOString(),
  });
  runAnalyzeStory.mockReset();
  runAnalyzeStory.mockResolvedValue({
    proposal: {
      rows: [],
      surfaces: { bible: true, style: true, canvas: false, draft: false, worldMap: false },
    },
  });
  smartSplitWithAi.mockReset();
  smartSplitWithAi.mockResolvedValue({ chapters: [], promptChars: 0 });
  __setScanStateForTests(createMemoryScanState());
  useConfirmStore.setState({ request: null });
});

describe("provider choice with a Grok key and no local model", () => {
  it("resolveProvider uses Grok when Ollama is up but has no model", () => {
    const s = {
      ...getAiSettings(),
      mode: "local" as const,
      cloudProvider: "grok" as const,
      allowCloudFallback: true,
    };
    expect(
      resolveProvider(s, { tool: "rewrite", messages: [] } as never, {
        ollamaConnected: true,
        ollamaHasModel: false,
        cloudKeyPresent: true,
      }),
    ).toBe("grok");
    // A real local model still wins in Local mode.
    expect(
      resolveProvider(s, { tool: "rewrite", messages: [] } as never, {
        ollamaConnected: true,
        ollamaHasModel: true,
        cloudKeyPresent: true,
      }),
    ).toBe("ollama");
  });

  it("manuscript route: cloud with a key, unavailable without, local when a model exists", () => {
    expect(manuscriptAiRoute({ allowCloudFallback: true })).toMatchObject({
      kind: "cloud",
      fallback: true,
    });
    // Cleanup and other callers that did not opt in stay on this computer.
    expect(manuscriptAiRoute().kind).toBe("unavailable");
    useCloudKeyStatusStore.setState({ byProvider: { grok: false } } as never);
    expect(manuscriptAiRoute({ allowCloudFallback: true }).kind).toBe("unavailable");
    useOllamaStatusStore.setState({ connected: true, models: ["llama3.1"] });
    expect(manuscriptAiRoute({ allowCloudFallback: true }).kind).toBe("local");
  });
});

describe("first-run import of Harvest (Local mode, Grok key, no local model)", () => {
  it("runs the chapter creator, asks then fills the Story Bible, and builds Match My Style", async () => {
    useSettingsStore.setState({ allowCloudFallback: false });
    const confirm = vi.fn(async () => true);
    const result = await importManuscriptFile(
      new File([HARVEST], "Harvest.txt", { type: "text/plain" }),
      { confirmCloudAnalyze: confirm },
    );
    expect(smartSplitWithAi).toHaveBeenCalledTimes(1);
    expect((smartSplitWithAi.mock.calls[0]![1] as { forceProvider: string }).forceProvider).toBe("grok");
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(runAnalyzeStory).toHaveBeenCalledTimes(1);
    expect(result.analyzeRan).toBe(true);
    expect(result.styleProfileBuilt).toBe(true);
    const profile = useBibleStore.getState().data.styleProfile;
    expect(profile?.enabled).toBe(true);
    expect(profile?.samples.length).toBeGreaterThan(0);
    // Agreeing on the prompt is the explicit opt-in for later tools.
    expect(useSettingsStore.getState().allowCloudFallback).toBe(true);
  });

  it("'Not now' sends nothing: no split, no Analyze (style is still measured locally)", async () => {
    const confirm = vi.fn(async () => false);
    const result = await importManuscriptFile(
      new File([HARVEST], "Harvest.txt", { type: "text/plain" }),
      { confirmCloudAnalyze: confirm },
    );
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(smartSplitWithAi).not.toHaveBeenCalled();
    expect(runAnalyzeStory).not.toHaveBeenCalled();
    expect(result.analyzeDeclined).toBe(true);
    expect(result.styleProfileBuilt).toBe(true);
  });

  it("Match My Style is still built when no AI is available at all", async () => {
    useCloudKeyStatusStore.setState({ byProvider: { grok: false } } as never);
    const result = await importManuscriptFile(
      new File([HARVEST], "Harvest.txt", { type: "text/plain" }),
    );
    expect(smartSplitWithAi).not.toHaveBeenCalled();
    expect(runAnalyzeStory).not.toHaveBeenCalled();
    expect(result.styleProfileBuilt).toBe(true);
  });

  it("manual Fill uses the key; with nothing available it says so honestly", async () => {
    await importManuscriptFile(new File([HARVEST], "Harvest.txt", { type: "text/plain" }), {
      autoAnalyzeBible: false,
      confirmCloudAnalyze: async () => false,
    });
    const pid = useBibleStore.getState().projectId!;
    const out = await fillStoryBibleFromManuscript(pid, { confirmCloudAnalyze: async () => true });
    expect(out.status).toBe("applied");
    expect(runAnalyzeStory).toHaveBeenCalledTimes(1);

    useCloudKeyStatusStore.setState({ byProvider: { grok: false } } as never);
    const none = await fillStoryBibleFromManuscript(pid);
    expect(none).toEqual({ status: "unavailable", message: FILL_BIBLE_UNAVAILABLE });
  });
});
