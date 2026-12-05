/** @vitest-environment happy-dom */
import { describe, expect, it } from "vitest";
import { useSettingsStore } from "@/stores/settingsStore";

describe("settingsStore editorFont", () => {
  it("defaults to the sans face and tags the document", () => {
    expect(useSettingsStore.getInitialState().editorFont).toBe("sans");
    useSettingsStore.getState().applyDocumentCss();
    expect(document.documentElement.dataset.editorFont).toBe("sans");
  });

  it("switches to serif, tags the document and persists", async () => {
    useSettingsStore.getState().setEditorFont("serif");
    expect(document.documentElement.dataset.editorFont).toBe("serif");
    const saved = JSON.parse(localStorage.getItem("dreamcatcher.settings") ?? "{}");
    expect(saved.state.editorFont).toBe("serif");
    useSettingsStore.setState({ editorFont: "sans" });
    localStorage.setItem("dreamcatcher.settings", JSON.stringify(saved));
    await useSettingsStore.persist.rehydrate();
    expect(useSettingsStore.getState().editorFont).toBe("serif");
    useSettingsStore.getState().setEditorFont("sans");
  });

  it("ignores junk and older saves without the key", async () => {
    localStorage.setItem(
      "dreamcatcher.settings",
      JSON.stringify({ state: { fontSize: 1.1, editorFont: "comic" }, version: 0 }),
    );
    await useSettingsStore.persist.rehydrate();
    expect(useSettingsStore.getState().editorFont).toBe("sans");
  });
});
