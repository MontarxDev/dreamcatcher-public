/** @vitest-environment happy-dom */
/**
 * Live-test regression: explicit markdown chapter headings must win and skip
 * the AI chapter split entirely (heuristics first — no cost, no invented splits).
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const smartSplitWithAi = vi.fn();
vi.mock("@/domain/import/smartSplitWithAi", () => ({
  smartSplitWithAi: (...args: unknown[]) => smartSplitWithAi(...args),
}));
vi.mock("@/ai/canUseAi", () => ({ canUseAi: () => true }));
vi.mock("@/lib/navigationHistory", () => ({ openEditorWithHistory: () => undefined }));

import FIXTURE from "./__fixtures__/lanterns-of-port-ashen.md?raw";
import { importManuscriptFile } from "@/domain/import/importManuscript";
import { projectsApi } from "@/domain/projects/api";
import { useCloudKeyStatusStore } from "@/stores/cloudKeyStatusStore";
import { useOllamaStatusStore } from "@/stores/ollamaStatusStore";
import { useSettingsStore } from "@/stores/settingsStore";


beforeEach(() => {
  localStorage.clear();
  smartSplitWithAi.mockReset();
});

describe("importManuscriptFile — explicit headings skip AI split", () => {
  it("imports the live-test markdown as 2 chapters without calling the AI splitter", async () => {
    const file = new File([FIXTURE], "lanterns-of-port-ashen.md", {
      type: "text/markdown",
    });
    const result = await importManuscriptFile(file, { autoAnalyzeBible: false });
    expect(smartSplitWithAi).not.toHaveBeenCalled();
    expect(result.usedAiSplit).toBe(false);
    expect(result.chapterCount).toBe(2);
    expect(result.projectName).toBe("The Lanterns of Port Ashen");

    const [project] = await projectsApi.listProjects();
    const docs = await projectsApi.listDocuments(project!.id);
    expect(docs.map((d) => d.title)).toEqual([
      "Chapter 1: The Harbor Bell",
      "Chapter 2: The Woman in the Green Cloak",
    ]);
    expect(docs.every((d) => !d.excludeFromAi)).toBe(true);
    expect(docs[1]!.body).not.toContain("##");
  });

  it("a single explicit `## Chapter` heading still skips the AI split", async () => {
    const body = "Some prose that goes on for a while. ".repeat(20);
    const file = new File([`# Book\n\n## Chapter 1: Only\n\n${body}`], "b.md", {
      type: "text/markdown",
    });
    const result = await importManuscriptFile(file, { autoAnalyzeBible: false });
    expect(smartSplitWithAi).not.toHaveBeenCalled();
    expect(result.chapterCount).toBe(1);
  });

  it("still offers the AI split for unmarked prose (no headings)", async () => {
    useSettingsStore.setState({ aiMode: "cloud", cloudProvider: "grok" });
    useCloudKeyStatusStore.setState({ byProvider: { grok: true } } as never);
    smartSplitWithAi.mockResolvedValue({ chapters: [], promptChars: 0, rawModelText: "" });
    const body = "Some prose that goes on for a while. ".repeat(20);
    const file = new File([`${body}\n\n${body}`], "blob.md", { type: "text/markdown" });
    await importManuscriptFile(file, { autoAnalyzeBible: false });
    expect(smartSplitWithAi).toHaveBeenCalledTimes(1);
    const opts = smartSplitWithAi.mock.calls[0]![1] as {
      markdown?: boolean;
      forceProvider?: string;
    };
    expect(opts.markdown).toBe(true);
    expect(opts.forceProvider).toBe("grok");
  });

  it("Local mode with Ollama down never sends the manuscript to a cloud chapter splitter without an OK", async () => {
    useSettingsStore.setState({ aiMode: "local", cloudProvider: "grok" });
    useOllamaStatusStore.setState({ connected: false, models: [], lastCheckedAt: "x" });
    useCloudKeyStatusStore.setState({ byProvider: { grok: true } } as never);
    const body = "Some prose that goes on for a while. ".repeat(20);
    const file = new File([`${body}\n\n${body}`], "blob.md", { type: "text/markdown" });
    const confirm = vi.fn(async () => false);
    await importManuscriptFile(file, { autoAnalyzeBible: false, confirmCloudAnalyze: confirm });
    expect(confirm).toHaveBeenCalledTimes(1);
    expect(smartSplitWithAi).not.toHaveBeenCalled();
  });

  it("Hybrid with no cloud key splits on Ollama when it is connected", async () => {
    useSettingsStore.setState({ aiMode: "hybrid", ollamaModel: "llama3.1", cloudProvider: "grok" });
    useOllamaStatusStore.setState({ connected: true, models: ["llama3.1"] });
    useCloudKeyStatusStore.setState({ byProvider: { grok: false } } as never);
    smartSplitWithAi.mockResolvedValue({ chapters: [], promptChars: 0, rawModelText: "" });
    const body = "Some prose that goes on for a while. ".repeat(20);
    const file = new File([`${body}\n\n${body}`], "blob.md", { type: "text/markdown" });
    await importManuscriptFile(file, { autoAnalyzeBible: false });
    expect(smartSplitWithAi).toHaveBeenCalledTimes(1);
    const opts = smartSplitWithAi.mock.calls[0]![1] as { forceProvider?: string };
    expect(opts.forceProvider).toBe("ollama");
  });

  it("Local mode with Ollama up splits on this computer, not on Grok", async () => {
    useSettingsStore.setState({ aiMode: "local", ollamaModel: "llama3.1", cloudProvider: "grok" });
    useOllamaStatusStore.setState({ connected: true, models: ["llama3.1"] });
    useCloudKeyStatusStore.setState({ byProvider: { grok: true } } as never);
    smartSplitWithAi.mockResolvedValue({ chapters: [], promptChars: 0, rawModelText: "" });
    const body = "Some prose that goes on for a while. ".repeat(20);
    const file = new File([`${body}\n\n${body}`], "blob.md", { type: "text/markdown" });
    await importManuscriptFile(file, { autoAnalyzeBible: false });
    expect(smartSplitWithAi).toHaveBeenCalledTimes(1);
    const opts = smartSplitWithAi.mock.calls[0]![1] as { forceProvider?: string };
    expect(opts.forceProvider).toBe("ollama");
  });
});
