/** @vitest-environment happy-dom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";

const mockCallAI = vi.fn();
const mockOllama = vi.fn();
vi.mock("@/ai/router", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/ai/router")>();
  return { ...actual, callAI: (...a: unknown[]) => mockCallAI(...a) };
});
vi.mock("@/ai/ollama", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/ai/ollama")>();
  return { ...actual, ollamaChat: (...a: unknown[]) => mockOllama(...a) };
});

import { runGeneration } from "@/domain/history/runGeneration";
import { emptyStoryBibleData } from "@/domain/bible/types";
import { useBibleStore } from "@/stores/bibleStore";
import { useHistoryStore } from "@/stores/historyStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { useOllamaStatusStore } from "@/stores/ollamaStatusStore";
import { promptFor, usePromptLogStore, PROMPT_LOG_MAX } from "@/stores/promptLogStore";
import { parseLocalCanon, useLocalCanonStore } from "@/domain/canon/localCanonCheck";
import { WhyAiButton } from "@/components/sidebar-right/WhyAiDialog";
import { CanonWarnings } from "@/components/sidebar-right/CanonWarnings";

const flush = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  mockCallAI.mockReset().mockResolvedValue({ kind: "text", text: "Tom wore golden robes." });
  mockOllama.mockReset().mockResolvedValue({ kind: "text", text: '{"issues":["Tom only has the Speedo, not robes."]}' });
  useBibleStore.setState({ enabled: true, data: { ...emptyStoryBibleData(), keyDetails: "Tom only owns a red Speedo" } });
  useHistoryStore.setState({ cards: [] });
  usePromptLogStore.setState({ entries: {} });
  useLocalCanonStore.setState({ results: {} });
  useOllamaStatusStore.setState({ models: ["gemma4:12b"] });
  useSettingsStore.setState({ localCanonCheck: false });
});
afterEach(cleanup);

describe("Why did the AI write this? (extras 4)", () => {
  it("records exactly what was sent and shows it on the card", async () => {
    const id = await runGeneration({ tool: "rewrite", label: "Rewrite", userPrompt: "Rewrite: Tom stood up." });
    const sent = mockCallAI.mock.calls[0]![0] as { prompt: string; system: string };
    const entry = promptFor(id)!;
    expect(entry.prompt).toBe(sent.prompt);
    expect(entry.system).toBe(sent.system);
    expect(entry.bibleBlock).toContain("Tom only owns a red Speedo");
    expect(entry.request).toBe("Rewrite: Tom stood up.");
    const card = useHistoryStore.getState().cards.find((c) => c.id === id)!;
    render(<WhyAiButton card={card} />);
    fireEvent.click(screen.getByTestId("why-ai"));
    expect(screen.getByRole("dialog").textContent).toMatch(/Why did the AI write this\?/);
    expect(screen.getByTestId("why-ai-bible").textContent).toContain("Tom only owns a red Speedo");
    expect(screen.getByTestId("why-ai-request").textContent).toBe("Rewrite: Tom stood up.");
  });

  it("older cards (from before this session) explain that only the facts are known", () => {
    const card = { id: "old", projectId: null, tool: "rewrite", label: "Rewrite", promptSummary: "", content: "x", status: "complete" as const, chiclets: [{ id: "key-details:0", label: "Tom only owns a red Speedo", kind: "keyDetail" as const }], removedChicletIds: [], createdAt: "" };
    render(<WhyAiButton card={card} />);
    fireEvent.click(screen.getByTestId("why-ai"));
    expect(screen.getByTestId("why-ai-missing")).toBeTruthy();
    expect(screen.getByRole("dialog").textContent).toContain("Tom only owns a red Speedo");
  });

  it("the session log is capped", () => {
    for (let i = 0; i < PROMPT_LOG_MAX + 5; i++) usePromptLogStore.getState().record(`c${i}`, { system: "", prompt: "", bibleBlock: "", request: "" });
    expect(Object.keys(usePromptLogStore.getState().entries)).toHaveLength(PROMPT_LOG_MAX);
  });
});

describe("local-model canon check (extras 6)", () => {
  it("is off by default: no local call", async () => {
    await runGeneration({ tool: "rewrite", label: "Rewrite", userPrompt: "Rewrite: Tom stood up." });
    await flush();
    expect(mockOllama).not.toHaveBeenCalled();
  });

  it("when on, asks ONLY the local Ollama model (never callAI/cloud) and flags issues on the card", async () => {
    useSettingsStore.setState({ localCanonCheck: true });
    const id = await runGeneration({ tool: "rewrite", label: "Rewrite", userPrompt: "Rewrite: Tom stood up." });
    await flush();
    await flush();
    expect(mockCallAI).toHaveBeenCalledTimes(1); // the suggestion itself only
    expect(mockOllama).toHaveBeenCalledTimes(1);
    const [, model, input] = mockOllama.mock.calls[0]! as [string, string, { prompt: string; options: { jsonFormat: boolean } }];
    expect(model).toBe("gemma4:12b");
    expect(input.options.jsonFormat).toBe(true);
    expect(input.prompt).toContain("Tom only owns a red Speedo");
    expect(input.prompt).toContain("Tom wore golden robes.");
    const card = useHistoryStore.getState().cards.find((c) => c.id === id)!;
    render(<CanonWarnings card={card} />);
    expect(screen.getByTestId("canon-warning").textContent).toContain("Local AI: Tom only has the Speedo, not robes.");
  });

  it("local model offline: the suggestion still completes and nothing is flagged", async () => {
    useSettingsStore.setState({ localCanonCheck: true });
    mockOllama.mockRejectedValue(new Error("connection refused"));
    const id = await runGeneration({ tool: "rewrite", label: "Rewrite", userPrompt: "Rewrite: Tom stood up." });
    await flush();
    await flush();
    expect(useHistoryStore.getState().cards.find((c) => c.id === id)!.status).toBe("complete");
    expect(useLocalCanonStore.getState().results[id]).toEqual([]);
    expect(mockCallAI).toHaveBeenCalledTimes(1);
  });

  it("parses fenced or chatty JSON and ignores junk", () => {
    expect(parseLocalCanon('```json\n{"issues":["Robes contradict canon."]}\n```')).toEqual(["Robes contradict canon."]);
    expect(parseLocalCanon("nothing")).toEqual([]);
    expect(parseLocalCanon('{"issues":[1,"Robes again"," "]}')).toEqual(["Robes again"]);
  });
});
