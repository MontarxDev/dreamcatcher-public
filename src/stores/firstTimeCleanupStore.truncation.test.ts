/** @vitest-environment happy-dom */
/**
 * Store-level pass/fail: a 5,000-word chapter whose model reply is cut at
 * ~1000 tokens must come back status failed, and the saved body must stay
 * the original. Accept must not be offered a truncated chapter.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockCallAI = vi.hoisted(() => vi.fn());

vi.mock("@/ai/router", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/ai/router")>();
  return { ...actual, callAI: (...args: unknown[]) => mockCallAI(...args) };
});

import { countPlainWords, htmlToPlain } from "@/domain/analyze/htmlToPlain";
import { projectsApi } from "@/domain/projects/api";
import { useFirstTimeCleanupStore } from "@/stores/firstTimeCleanupStore";
import { useOllamaStatusStore } from "@/stores/ollamaStatusStore";
import { useSettingsStore } from "@/stores/settingsStore";

const FINAL = "The lantern stayed lit at the end of the road.";

function chapterHtml(n: number): string {
  const paras: string[] = [];
  const tokens = Array.from({ length: n }, (_, i) => `word${i}`);
  tokens[tokens.length - 8] = FINAL;
  for (let i = 0; i < tokens.length; i += 40) {
    paras.push(`<p>${tokens.slice(i, i + 40).join(" ")}</p>`);
  }
  return paras.join("");
}

describe("first-time cleanup rejects a truncated long chapter", () => {
  beforeEach(() => {
    localStorage.clear();
    mockCallAI.mockReset();
    useSettingsStore.setState({ aiMode: "local", ollamaModel: "llama3.1" });
    useOllamaStatusStore.setState({ connected: true, models: ["llama3.1"] });
    useFirstTimeCleanupStore.getState().reset();
  });

  it("marks the chapter failed and leaves the document body unchanged", async () => {
    const truncated = Array.from({ length: 750 }, (_, i) => `cut${i}`).join(" ");
    mockCallAI.mockResolvedValue({ kind: "text", text: truncated });

    const html = chapterHtml(5000);
    const project = await projectsApi.createProject("Long dictated");
    const [doc] = await projectsApi.listDocuments(project.id);
    await projectsApi.updateDocumentBody(doc!.id, html);
    await projectsApi.renameDocument(doc!.id, "Chapter");

    useFirstTimeCleanupStore.getState().offer(project.id);
    await useFirstTimeCleanupStore.getState().start({ aiSecondPass: true });

    const entries = useFirstTimeCleanupStore.getState().entries;
    expect(entries).toHaveLength(1);
    expect(entries[0]?.status).toBe("failed");
    expect(entries[0]?.afterHtml).toBe(html);
    expect(entries[0]?.error).toMatch(/kept original/i);
    expect(countPlainWords(htmlToPlain(entries[0]!.afterHtml))).toBeGreaterThan(4500);

    const saved = await projectsApi.getDocument(doc.id);
    expect(saved.body).toBe(html);
    expect(htmlToPlain(saved.body ?? "")).toContain(FINAL);
  });
});
