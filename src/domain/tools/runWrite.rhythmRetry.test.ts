/** @vitest-environment happy-dom */
import { beforeEach, describe, expect, it, vi } from "vitest";

const gate = vi.hoisted(() => ({
  output: "",
  retryOutput: "",
  failRetry: false,
  prompts: [] as string[],
}));

vi.mock("@/domain/history/runGeneration", () => ({
  runGeneration: vi.fn(async (input: { userPrompt: string; intoCardId?: string }) => {
    const { useHistoryStore } = await import("@/stores/historyStore");
    gate.prompts.push(input.userPrompt);
    const history = useHistoryStore.getState();
    if (input.intoCardId) {
      if (gate.failRetry) throw new Error("retry unavailable");
      history.updateCard(input.intoCardId, {
        content: gate.retryOutput,
        status: "complete",
      });
      return input.intoCardId;
    }
    const id = history.addPending({
      projectId: "p",
      tool: "write",
      label: "Write",
      promptSummary: input.userPrompt.slice(0, 160),
    });
    history.completeCard(id, gate.output);
    return id;
  }),
}));

import { emptyStoryBibleData } from "@/domain/bible/types";
import { runWrite } from "@/domain/tools/runWrite";
import { buildProfileFromSamples } from "@/domain/style/fromSamples";
import { newStyleSample } from "@/domain/style/profile";
import { useBibleStore } from "@/stores/bibleStore";
import { useHistoryStore } from "@/stores/historyStore";
import { useWriteSettings } from "@/stores/writeSettings";

const SAMPLE =
  "Go. The harbor lights stayed on through the long wet evening while boats knocked. Stop.";
const EVEN =
  "The harbor stayed dark tonight. The harbor stayed dark tonight. The harbor stayed dark tonight.";

beforeEach(() => {
  gate.output = "";
  gate.retryOutput = SAMPLE;
  gate.failRetry = false;
  gate.prompts = [];
  useHistoryStore.setState({ cards: [], activeAbort: null });
  useWriteSettings.setState({ cardCount: 1, useStoryBible: false });
  const data = emptyStoryBibleData();
  data.styleProfile = buildProfileFromSamples([
    newStyleSample({ title: "Harbor", source: "paste", text: SAMPLE }),
  ]);
  useBibleStore.setState({ data, enabled: true });
});

describe("write rhythm retry", () => {
  it("retries once on the same card when the spread is far off", async () => {
    gate.output = EVEN;
    const ids = await runWrite({ mode: "auto" });
    expect(gate.prompts).toHaveLength(2);
    expect(ids).toEqual([ids[0]]);
    expect(gate.prompts[1]!.startsWith(gate.prompts[0]!)).toBe(true);
    expect(gate.prompts[1]!.trimEnd().endsWith("Keep the same story.")).toBe(true);
    const card = useHistoryStore.getState().cards.find((item) => item.id === ids[0]);
    expect(card?.promptSummary).toBe(gate.prompts[0]!.slice(0, 160));
    expect(card?.promptSummary).not.toContain("missed the sample");
    expect(card?.content).toBe(SAMPLE);
  });

  it("keeps the first draft when the retry is no closer", async () => {
    gate.output = EVEN;
    gate.retryOutput =
      "The night stayed quiet. The night stayed quiet. The night stayed quiet.";
    const ids = await runWrite({ mode: "auto" });
    expect(gate.prompts).toHaveLength(2);
    const card = useHistoryStore.getState().cards.find((item) => item.id === ids[0]);
    expect(card?.content).toBe(EVEN);
  });

  it("does not retry an empty draft", async () => {
    gate.output = "";
    await runWrite({ mode: "auto" });
    expect(gate.prompts).toHaveLength(1);
  });

  it("keeps the first draft when the retry fails", async () => {
    gate.output = EVEN;
    gate.failRetry = true;
    const ids = await runWrite({ mode: "auto" });
    expect(gate.prompts).toHaveLength(2);
    const card = useHistoryStore.getState().cards.find((item) => item.id === ids[0]);
    expect(card?.content).toBe(EVEN);
    expect(card?.status).toBe("complete");
  });
});
