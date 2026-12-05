/** @vitest-environment happy-dom */
/**
 * After an import the cloud AI (Analyze + the background Bible sync's AI tier) is
 * only used after the user agrees; the local tier still runs. Honest wording.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const runAnalyzeStory = vi.fn();
vi.mock("@/domain/analyze/runAnalyzeStory", () => ({
  runAnalyzeStory: (...a: unknown[]) => runAnalyzeStory(...a),
}));
vi.mock("@/domain/import/smartSplitWithAi", () => ({ smartSplitWithAi: vi.fn() }));
vi.mock("@/ai/canUseAi", () => ({ canUseAi: () => true }));
vi.mock("@/lib/navigationHistory", () => ({ openEditorWithHistory: () => undefined }));

import {
  cloudAnalyzeConfirmText,
  estimateImportAnalyze,
  importManuscriptFile,
} from "@/domain/import/importManuscript";
import { importSuccessMessage } from "@/domain/import/importAnyFile";
import { scanStateApi, __setScanStateForTests, createMemoryScanState } from "@/domain/bibleScan/scanState";
import { projectsApi } from "@/domain/projects/api";
import { getAiSettings } from "@/ai/router";
import { useCloudKeyStatusStore } from "@/stores/cloudKeyStatusStore";
import { useConfirmStore } from "@/stores/confirmStore";
import { useOllamaStatusStore } from "@/stores/ollamaStatusStore";
import { useSettingsStore } from "@/stores/settingsStore";

const BOOK = `# Book\n\n## Chapter 1: One\n\n${"The lamp burned low. ".repeat(40)}\n\n## Chapter 2: Two\n\n${"The sea was grey. ".repeat(40)}`;
const file = () => new File([BOOK], "book.md", { type: "text/markdown" });

beforeEach(() => {
  localStorage.clear();
  // Cloud-capable mode with a saved key: the only case an import may offer cloud AI.
  useSettingsStore.setState({ aiMode: "cloud", cloudProvider: "grok" });
  useCloudKeyStatusStore.setState({ byProvider: { grok: true } } as never);
  useOllamaStatusStore.setState({ connected: false, models: [] });
  runAnalyzeStory.mockReset();
  runAnalyzeStory.mockResolvedValue({ proposal: { rows: [] } });
  __setScanStateForTests(createMemoryScanState());
  useConfirmStore.setState({ request: null });
});

async function projectId() {
  const [p] = await projectsApi.listProjects();
  return p!.id;
}

describe("import → cloud AI consent", () => {
  it("'Not now': no cloud Analyze call, AI tier held for the project, honest message", async () => {
    const confirm = vi.fn(async () => false);
    const result = await importManuscriptFile(file(), { confirmCloudAnalyze: confirm });
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(runAnalyzeStory).not.toHaveBeenCalled();
    expect(result.analyzeDeclined).toBe(true);
    expect(result.analyzeRan).toBeFalsy();
    expect((await scanStateApi().prefsGet(await projectId())).aiHold).toBe(true);
    expect(importSuccessMessage(result)).toMatch(/No cloud AI was used/);
  });

  it("'Use cloud AI': Analyze runs once and the hold is released", async () => {
    const result = await importManuscriptFile(file(), { confirmCloudAnalyze: async () => true });
    expect(runAnalyzeStory).toHaveBeenCalledTimes(1);
    expect(result.analyzeRan).toBe(true);
    expect(result.analyzeDeclined).toBeFalsy();
    expect((await scanStateApi().prefsGet(await projectId())).aiHold).toBeFalsy();
  });

  it("default prompt is a real confirm dialog with honest, specific copy and a 'Not now' choice", async () => {
    const run = importManuscriptFile(file());
    await vi.waitFor(() => expect(useConfirmStore.getState().request).not.toBeNull());
    const req = useConfirmStore.getState().request!;
    expect(req.title).toBe("Fill the Story Bible with cloud AI?");
    expect(req.cancelLabel).toBe("Not now");
    expect(req.confirmLabel).toBe("Use cloud AI");
    expect(req.description).toMatch(/sends your manuscript text/);
    expect(req.description).toMatch(/about \d+ requests/);
    expect(req.description).toMatch(/nothing is sent to the cloud/i);
    expect(runAnalyzeStory).not.toHaveBeenCalled();
    useConfirmStore.getState().respond(false);
    const result = await run;
    expect(result.analyzeDeclined).toBe(true);
    expect(runAnalyzeStory).not.toHaveBeenCalled();
  });

  it("autoAnalyzeBible:false never asks and never calls", async () => {
    const confirm = vi.fn(async () => true);
    await importManuscriptFile(file(), { autoAnalyzeBible: false, confirmCloudAnalyze: confirm });
    expect(confirm).not.toHaveBeenCalled();
    expect(runAnalyzeStory).not.toHaveBeenCalled();
  });

  it("Local mode, no local model, cloud key saved: asks first; 'Not now' sends nothing", async () => {
    // Changed on purpose (first-run bug): before, this silently did nothing.
    useSettingsStore.setState({ aiMode: "local" });
    useCloudKeyStatusStore.setState({ byProvider: { grok: true } } as never);
    useOllamaStatusStore.setState({ connected: false, models: [], lastCheckedAt: "x" });
    const confirm = vi.fn(async () => false);
    const result = await importManuscriptFile(file(), { confirmCloudAnalyze: confirm });
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(runAnalyzeStory).not.toHaveBeenCalled();
    expect(result.analyzeDeclined).toBe(true);
    expect(result.analyzeRan).toBeFalsy();
  });

  it("Local mode, no local model, cloud key saved: 'Use cloud AI' fills the Bible", async () => {
    useSettingsStore.setState({ aiMode: "local" });
    useCloudKeyStatusStore.setState({ byProvider: { grok: true } } as never);
    useOllamaStatusStore.setState({ connected: false, models: [], lastCheckedAt: "x" });
    const result = await importManuscriptFile(file(), { confirmCloudAnalyze: async () => true });
    expect(runAnalyzeStory).toHaveBeenCalledTimes(1);
    expect(result.analyzeRan).toBe(true);
  });

  it("cloud mode without a saved key: no prompt either", async () => {
    useCloudKeyStatusStore.setState({ byProvider: { grok: false } } as never);
    const confirm = vi.fn(async () => true);
    await importManuscriptFile(file(), { confirmCloudAnalyze: confirm });
    expect(confirm).not.toHaveBeenCalled();
    expect(runAnalyzeStory).not.toHaveBeenCalled();
  });

  it("Local mode with Ollama fills the Story Bible on this computer and never flips to cloud", async () => {
    useSettingsStore.setState({ aiMode: "local", ollamaModel: "llama3.1", cloudProvider: "grok" });
    useSettingsStore.getState().applyAiRuntime();
    useOllamaStatusStore.setState({ connected: true, models: ["llama3.1"] });
    useCloudKeyStatusStore.setState({ byProvider: { grok: true } } as never);
    const confirm = vi.fn(async () => true);
    runAnalyzeStory.mockImplementation(async (opts: { forceProvider?: string }) => {
      expect(getAiSettings().mode).toBe("local");
      expect(opts?.forceProvider).toBe("ollama");
      return { proposal: { rows: [] } };
    });
    const stages: string[] = [];
    const result = await importManuscriptFile(file(), {
      confirmCloudAnalyze: confirm,
      onStage: (stage, detail) => stages.push(`${stage}:${detail ?? ""}`),
    });
    expect(confirm).not.toHaveBeenCalled();
    expect(useConfirmStore.getState().request).toBeNull();
    expect(runAnalyzeStory).toHaveBeenCalledTimes(1);
    expect(result.analyzeRan).toBe(true);
    expect(result.analyzeDeclined).toBeFalsy();
    expect(stages.some((s) => /this computer/i.test(s))).toBe(true);
    expect(stages.some((s) => /cloud AI/i.test(s))).toBe(false);
    expect(getAiSettings().mode).toBe("local");
  });

  it("estimate: words, chapters and a request count from 1,800-word chunks", () => {
    const html = (n: number) => `<p>${"word ".repeat(n)}</p>`;
    const e = estimateImportAnalyze([{ html: html(1000) }, { html: html(4000) }]);
    expect(e).toMatchObject({ chapters: 2, words: 5000, requests: 1 + 3 + 2 });
    expect(cloudAnalyzeConfirmText(e).description).toContain("5,000 words");
  });
});
