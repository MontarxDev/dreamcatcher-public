/** @vitest-environment happy-dom */
import { beforeEach, describe, expect, it, vi } from "vitest";

const transcribe = vi.fn();
vi.mock("@/domain/stt/capture", () => ({
  startMicCapture: async () => ({
    getLevel: () => 0,
    pause: async () => {},
    resume: async () => {},
    cancel: () => {},
    stop: async () => ({ kind: "memory", audio: new Float32Array(16000) }),
  }),
  cleanupSession: async () => {},
}));
vi.mock("@/domain/stt/sttClient", () => ({
  transcribeCaptureResult: (...a: unknown[]) => transcribe(...a),
}));
vi.mock("@tauri-apps/api/event", () => ({ listen: async () => () => {} }));
const ollamaChat = vi.fn();
vi.mock("@/ai/ollama", () => ({ ollamaChat: (...a: unknown[]) => ollamaChat(...a) }));
vi.mock("@/ai/router", () => ({
  callAI: vi.fn(async () => {
    throw new Error("cloud must not be used");
  }),
  getAiSettings: () => ({
    mode: "local",
    cloudProvider: "grok",
    ollamaBaseUrl: "http://127.0.0.1:11434",
    ollamaModel: "llama3.1",
  }),
}));

import { useDictationReviewStore } from "@/stores/dictationReviewStore";
import { useDictationSetAsideStore } from "@/stores/dictationSetAsideStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { useSttStore } from "@/stores/sttStore";
import type { InsertTarget } from "@/domain/stt/types";

function makeTarget(initial = "") {
  const box = { value: initial };
  const target: InsertTarget = {
    kind: "textarea",
    getEl: () => null,
    getValue: () => box.value,
    setValue: (v: string) => {
      box.value = v;
    },
  };
  return { box, target };
}

async function dictate(target: InsertTarget) {
  await useSttStore.getState().startForField("f1", target);
  await useSttStore.getState().stop();
}

beforeEach(() => {
  localStorage.clear();
  transcribe.mockReset();
  ollamaChat.mockReset();
  useDictationReviewStore.setState({ pending: null, note: null });
  useDictationSetAsideStore.setState({ items: [] });
  useSttStore.setState({ status: "idle", error: undefined });
  useSettingsStore.setState({ sttDisfluency: "light", sttRepeats: "on", sttRambleFilter: false });
});

describe("sttStore post-processing", () => {
  it("collapses a repeated sentence, inserts once, and shows the repeat note with working Undo", async () => {
    transcribe.mockResolvedValue({
      text: "Um, I need to find the key now. I need to find the key now. Then I left.",
    });
    const { box, target } = makeTarget();
    await dictate(target);
    expect(box.value).toBe("I need to find the key now. Then I left.");
    const note = useDictationReviewStore.getState().note;
    expect(note?.removed).toHaveLength(1);
    expect(useDictationReviewStore.getState().runUndo()).toBe(true);
    expect(box.value).toContain("I need to find the key now. I need to find the key now.");
  });

  it("verbatim repeats setting keeps both sentences and shows no note", async () => {
    useSettingsStore.setState({ sttRepeats: "off" });
    transcribe.mockResolvedValue({ text: "We have to go now please. We have to go now please." });
    const { box, target } = makeTarget();
    await dictate(target);
    expect(box.value).toBe("We have to go now please. We have to go now please.");
    expect(useDictationReviewStore.getState().note).toBeNull();
  });

  it("ramble filter OFF (default) never calls a model", async () => {
    transcribe.mockResolvedValue({ text: "So anyway my sister's car needs new tires and I must call the garage." });
    const { box, target } = makeTarget();
    await dictate(target);
    expect(ollamaChat).not.toHaveBeenCalled();
    expect(box.value).toContain("tires");
  });

  it("ramble filter ON: off-topic text opens the review and is NOT inserted until confirmed", async () => {
    useSettingsStore.setState({ sttRambleFilter: true });
    transcribe.mockResolvedValue({
      text: "The lighthouse keeper climbed the spiral stairs slowly at night. So anyway my sister's car needs new tires and I must call the garage tomorrow.",
    });
    ollamaChat.mockImplementation(async (_b: string, _m: string, input: { prompt: string }) => ({
      kind: "text",
      text: JSON.stringify([...input.prompt.matchAll(/\[(\d+)\]/g)].map((m) => ({ id: Number(m[1]), label: "off" }))),
    }));
    const { box, target } = makeTarget("Start. ");
    await dictate(target);
    const pending = useDictationReviewStore.getState().pending;
    expect(pending).not.toBeNull();
    expect(box.value).toBe("Start. "); // nothing inserted yet
    expect(pending!.plan.leavesComputer).toBe(false);
    await useDictationReviewStore.getState().insertAll();
    expect(box.value).toContain("tires");
  });

  it("ramble filter ON + user confirms: only kept text inserted, rest saved to Set aside", async () => {
    useSettingsStore.setState({ sttRambleFilter: true });
    transcribe.mockResolvedValue({
      text: "My sister's car needs new tires and I must call the garage tomorrow morning.",
    });
    ollamaChat.mockResolvedValue({ kind: "text", text: '[{"id":1,"label":"off"}]' });
    const { box, target } = makeTarget();
    await dictate(target);
    // everything was off-topic: nothing kept
    await useDictationReviewStore.getState().confirm();
    expect(box.value).toBe("");
    expect(useDictationSetAsideStore.getState().items[0]!.text).toContain("tires");
  });

  it("model down: inserts everything and does not touch the cloud", async () => {
    useSettingsStore.setState({ sttRambleFilter: true });
    transcribe.mockResolvedValue({ text: "My sister's car needs new tires and I must call the garage tomorrow morning." });
    ollamaChat.mockRejectedValue(new Error("Ollama unreachable"));
    const { box, target } = makeTarget();
    await dictate(target);
    expect(box.value).toContain("tires");
    expect(useDictationReviewStore.getState().pending).toBeNull();
  });

  it("while the model runs the tray says so honestly, then clears", async () => {
    useSettingsStore.setState({ sttRambleFilter: true });
    transcribe.mockResolvedValue({
      text: "My sister's car needs new tires and I must call the garage tomorrow morning.",
    });
    let during: { label: string; detail: string } | null | undefined;
    ollamaChat.mockImplementation(async () => {
      during = useSttStore.getState().phaseNote;
      return { kind: "text", text: '[{"id":1,"label":"off"}]' };
    });
    const { target } = makeTarget();
    await dictate(target);
    expect(during?.label).toMatch(/off-topic/i);
    expect(during?.detail).toMatch(/stays on this computer/i);
    expect(useSttStore.getState().phaseNote).toBeNull();
  });

  it("after the off-topic review, the repeats note has no Undo but the text is in Set aside", async () => {
    useSettingsStore.setState({ sttRambleFilter: true });
    transcribe.mockResolvedValue({
      text: "The lighthouse keeper climbed the spiral stairs slowly at night. The lighthouse keeper climbed the spiral stairs slowly at night. My sister's car needs new tires and I must call the garage tomorrow morning.",
    });
    ollamaChat.mockImplementation(async (_b: string, _m: string, input: { prompt: string }) => ({
      kind: "text",
      text: JSON.stringify([...input.prompt.matchAll(/\[(\d+)\]/g)].map((m) => ({ id: Number(m[1]), label: "off" }))),
    }));
    const { box, target } = makeTarget();
    await dictate(target);
    await useDictationReviewStore.getState().insertAll();
    expect(box.value).toContain("tires");
    const note = useDictationReviewStore.getState().note;
    expect(note?.removed).toHaveLength(1);
    expect(note?.undo).toBeUndefined();
  });
});
