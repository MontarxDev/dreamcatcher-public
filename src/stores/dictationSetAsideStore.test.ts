/** @vitest-environment happy-dom */
import { beforeEach, describe, expect, it } from "vitest";
import {
  SET_ASIDE_MAX,
  useDictationSetAsideStore,
} from "@/stores/dictationSetAsideStore";

beforeEach(() => {
  localStorage.clear();
  useDictationSetAsideStore.setState({ items: [] });
});

describe("dictationSetAsideStore", () => {
  it("adds items newest first with reason and timestamp", () => {
    const s = useDictationSetAsideStore.getState();
    s.add([{ text: "Buy milk.", reason: "off-topic" }]);
    s.add([{ text: "I need the key.", reason: "repeat" }]);
    const items = useDictationSetAsideStore.getState().items;
    expect(items.map((i) => i.text)).toEqual(["I need the key.", "Buy milk."]);
    expect(items[0]!.reason).toBe("repeat");
    expect(items[0]!.ts).toBeGreaterThan(0);
    expect(new Set(items.map((i) => i.id)).size).toBe(2);
  });
  it("ignores blank text", () => {
    useDictationSetAsideStore.getState().add([{ text: "   ", reason: "unsure" }]);
    expect(useDictationSetAsideStore.getState().items).toHaveLength(0);
  });
  it("removes one and clears all", () => {
    const s = useDictationSetAsideStore.getState();
    s.add([
      { text: "A a a a.", reason: "off-topic" },
      { text: "B b b b.", reason: "unsure" },
    ]);
    const id = useDictationSetAsideStore.getState().items[0]!.id;
    s.remove(id);
    expect(useDictationSetAsideStore.getState().items).toHaveLength(1);
    s.clear();
    expect(useDictationSetAsideStore.getState().items).toHaveLength(0);
  });
  it("keeps only the newest SET_ASIDE_MAX items", () => {
    const s = useDictationSetAsideStore.getState();
    for (let i = 0; i < SET_ASIDE_MAX + 10; i++) {
      s.add([{ text: `Item ${i} here.`, reason: "off-topic" }]);
    }
    const items = useDictationSetAsideStore.getState().items;
    expect(items).toHaveLength(SET_ASIDE_MAX);
    expect(items[0]!.text).toBe(`Item ${SET_ASIDE_MAX + 9} here.`);
  });
  it("persists to localStorage and survives a reload", async () => {
    useDictationSetAsideStore.getState().add([{ text: "Keep me safe.", reason: "unsure" }]);
    const raw = localStorage.getItem("dreamcatcher.stt.setAside");
    expect(raw).toContain("Keep me safe.");
    useDictationSetAsideStore.setState({ items: [] });
    useDictationSetAsideStore.getState().hydrate();
    expect(useDictationSetAsideStore.getState().items[0]!.text).toBe("Keep me safe.");
  });
  it("hydrate ignores corrupt storage", () => {
    localStorage.setItem("dreamcatcher.stt.setAside", "{not json");
    useDictationSetAsideStore.getState().hydrate();
    expect(useDictationSetAsideStore.getState().items).toEqual([]);
  });
});
