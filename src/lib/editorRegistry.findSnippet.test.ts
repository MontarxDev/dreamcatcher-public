/** @vitest-environment happy-dom */
import { afterEach, describe, expect, it } from "vitest";
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import {
  findUniqueSnippetRange,
  getEditorRangeText,
  getRecentEditorProseText,
  registerActiveEditor,
} from "@/lib/editorRegistry";

let editor: Editor | null = null;
afterEach(() => {
  registerActiveEditor(null);
  editor?.destroy();
  editor = null;
});

function mount(html: string) {
  editor = new Editor({ extensions: [StarterKit], content: html });
  registerActiveEditor(editor as never);
  return editor;
}

describe("findUniqueSnippetRange", () => {
  it("finds a unique snippet and returns PM positions matching the live text", () => {
    mount("<p>First para.</p><ul><li><p>Item</p></li></ul><p>Mara drew the old blade slowly.</p>");
    const r = findUniqueSnippetRange("the old blade")!;
    expect(r).not.toBeNull();
    expect(getEditorRangeText(r.from, r.to)).toBe("the old blade");
  });

  it("tolerates whitespace differences", () => {
    mount("<p>Mara drew the old</p><p>blade here.</p>");
    const r = findUniqueSnippetRange("the old  blade")!;
    // Spans a block boundary; live text uses "\n" between blocks.
    expect(getEditorRangeText(r.from, r.to)).toBe("the old\nblade");
  });

  it("returns null when ambiguous or missing", () => {
    mount("<p>blade one</p><p>blade two</p>");
    expect(findUniqueSnippetRange("blade")).toBeNull();
    expect(findUniqueSnippetRange("sword")).toBeNull();
    expect(findUniqueSnippetRange("   ")).toBeNull();
  });
});

describe("getRecentEditorProseText", () => {
  it("drops heading nodes (Analyze live text must not treat titles as prose)", () => {
    mount("<h1>The Woman in the Green Cloak</h1><p>The stranger arrived.</p><h2>Later</h2><p>Mara left.</p>");
    expect(getRecentEditorProseText()).toBe("The stranger arrived. Mara left.");
    expect(getRecentEditorProseText(2)).toBe("Mara left.");
  });
});
