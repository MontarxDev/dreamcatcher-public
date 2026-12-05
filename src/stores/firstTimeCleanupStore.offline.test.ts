/** @vitest-environment happy-dom */
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockCallAI = vi.hoisted(() => vi.fn());

vi.mock("@/ai/router", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/ai/router")>();
  return { ...actual, callAI: (...args: unknown[]) => mockCallAI(...args) };
});

import { htmlToPlain } from "@/domain/analyze/htmlToPlain";
import { emptyStoryBibleData, newEmptyCharacter, newEmptyFaction } from "@/domain/bible/types";
import { projectsApi } from "@/domain/projects/api";
import { useBibleStore } from "@/stores/bibleStore";
import { useCloudKeyStatusStore } from "@/stores/cloudKeyStatusStore";
import { useFirstTimeCleanupStore } from "@/stores/firstTimeCleanupStore";
import { useOllamaStatusStore } from "@/stores/ollamaStatusStore";
import { useSettingsStore } from "@/stores/settingsStore";

const ENDING = "The lantern stayed lit at the end of the road and nobody moved it.";

function body(): string {
  const pad = Array.from({ length: 8 }, () =>
    "The harbor stayed quiet after dark and the bell did not ring again.",
  ).join(" ");
  const dictated =
    "Um uh I I I dont know what teh plan is. She will recieve the letter because it is necesary. " +
    "Kael stood in Wierd Harbor with the Freind banner while tommorrow waited.";
  return `<p>${dictated}</p><p>${pad} ${ENDING}</p>`;
}

function seedBible(): void {
  const data = emptyStoryBibleData();
  data.characters = [
    newEmptyCharacter({ name: "Kael" }),
    newEmptyCharacter({ name: "Tommorrow" }),
  ];
  data.world.locations = [{ id: "loc-wierd", name: "Wierd Harbor", notes: "" }];
  data.factions = [newEmptyFaction({ name: "Freind" })];
  useBibleStore.setState({ enabled: true, data });
}

describe("first-time cleanup offline pre-pass", () => {
  beforeEach(() => {
    mockCallAI.mockReset();
    useSettingsStore.setState({ aiMode: "local", ollamaModel: "llama3.1", cloudProvider: "grok" });
    useOllamaStatusStore.setState({ connected: false, models: [] });
    useCloudKeyStatusStore.setState({ byProvider: {}, present: false, forProvider: null });
    useFirstTimeCleanupStore.getState().reset();
    seedBible();
  });

  it("reviews a dictated chapter with Ollama stopped and no key, and does not call AI", async () => {
    const calls: string[] = [];
    const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation((input) => {
      calls.push(String(input));
      return Promise.reject(new Error("network"));
    });
    try {
      const project = await projectsApi.createProject("Spoken draft");
      const [doc] = await projectsApi.listDocuments(project.id);
      await projectsApi.updateDocumentBody(doc!.id, body());
      useFirstTimeCleanupStore.getState().offer(project.id);
      expect(useFirstTimeCleanupStore.getState().phase).toBe("offer");
      await useFirstTimeCleanupStore.getState().start();
      const entries = useFirstTimeCleanupStore.getState().entries;
      expect(entries).toHaveLength(1);
      expect(entries[0]?.status).toBe("pending");
      const after = htmlToPlain(entries[0]!.afterHtml);
      expect(after).toContain("I don't know what the plan is.");
      expect(after).toContain("receive");
      expect(after).toContain("necessary");
      expect(after).toContain("Kael");
      expect(after).toContain("Wierd Harbor");
      expect(after).toContain("Freind");
      expect(after).toContain("tommorrow");
      expect(after).toContain(ENDING);
      expect(mockCallAI).not.toHaveBeenCalled();
      expect(calls).toEqual([]);
    } finally {
      fetchSpy.mockRestore();
    }
  });

  it("runs AI only when the writer opts into the second pass", async () => {
    mockCallAI.mockImplementation(async (input: { prompt?: string }) => {
      const prompt = input.prompt ?? "";
      const text = prompt.split("Chapter body:\n").pop() ?? "";
      return { kind: "text", text };
    });
    useOllamaStatusStore.setState({ connected: true, models: ["llama3.1"] });
    const project = await projectsApi.createProject("Second pass");
    const [doc] = await projectsApi.listDocuments(project.id);
    await projectsApi.updateDocumentBody(doc!.id, body());

    useFirstTimeCleanupStore.getState().offer(project.id);
    await useFirstTimeCleanupStore.getState().start();
    expect(mockCallAI).not.toHaveBeenCalled();

    useFirstTimeCleanupStore.getState().reset();
    useFirstTimeCleanupStore.getState().offer(project.id);
    await useFirstTimeCleanupStore.getState().start({ aiSecondPass: true });
    expect(mockCallAI).toHaveBeenCalled();
  });
});
