/** @vitest-environment happy-dom */
/**
 * Live-pass 6648a8a (chapter 2): typing after "…a flash of green at its
 * stern." left the text momentarily "stern.At", and TipTap's default Link
 * autolink (bare domains allowed) saved
 * `<a href="http://stern.At">stern.</a>`. In a fiction editor, words glued by
 * a period must never become links; only explicit http(s):// or www. URLs may.
 */
import { afterEach, describe, expect, it } from "vitest";
import { Editor } from "@tiptap/core";
import { buildProseStarterKit, shouldAutoLinkProse } from "@/lib/proseStarterKit";

let editor: Editor | null = null;
afterEach(() => {
  editor?.destroy();
  editor = null;
});

function mount(html: string) {
  editor = new Editor({ extensions: [buildProseStarterKit()], content: html });
  return editor;
}

const PARA = "<p>a boat rowing out toward Gull Rock, a flash of green at its stern.</p>";

function typeAtEnd(ed: Editor, text: string) {
  for (const ch of text) {
    ed.commands.focus("end");
    if (ch === "\n") ed.commands.splitBlock();
    else ed.commands.insertContent(ch);
  }
}

describe("prose autolink", () => {
  it("'stern.At dawn' typed then split never becomes a link", () => {
    const ed = mount(PARA);
    typeAtEnd(ed, "At dawn ");
    // Move the caret between "stern." and "At" and press Enter.
    const text = ed.state.doc.textContent;
    const pos = 1 + text.indexOf("At dawn");
    ed.commands.setTextSelection(pos);
    ed.commands.splitBlock();
    typeAtEnd(ed, "a fisherman found it. ");
    const html = ed.getHTML();
    expect(html).not.toContain("<a");
    expect(html).toContain("at its stern.</p><p>At dawn a fisherman found it.");
  });

  it("'stern.' + Enter + 'At dawn' never becomes a link", () => {
    const ed = mount(PARA);
    typeAtEnd(ed, "\nAt dawn the tide turned. ");
    expect(ed.getHTML()).not.toContain("<a");
  });

  it("bare 'end.The' / 'Mr.Smith' style words are never autolinked", () => {
    const ed = mount("<p>Start</p>");
    typeAtEnd(ed, " the end.The next day Mr.Smith said hi.Then example.com ");
    expect(ed.getHTML()).not.toContain("<a");
  });

  it("explicit https:// and www. URLs still autolink", () => {
    const ed = mount("<p>See</p>");
    typeAtEnd(ed, " https://example.com/page and www.example.org ");
    const html = ed.getHTML();
    expect(html).toContain('href="https://example.com/page"');
    expect(html).toContain('href="http://www.example.org"');
  });

  it("shouldAutoLinkProse only accepts explicit web URLs", () => {
    expect(shouldAutoLinkProse("stern.At")).toBe(false);
    expect(shouldAutoLinkProse("end.The")).toBe(false);
    expect(shouldAutoLinkProse("example.com")).toBe(false);
    expect(shouldAutoLinkProse("mailto:a@b.co")).toBe(false);
    expect(shouldAutoLinkProse("a@b.co")).toBe(false);
    expect(shouldAutoLinkProse("https://example.com")).toBe(true);
    expect(shouldAutoLinkProse("HTTP://example.com")).toBe(true);
    expect(shouldAutoLinkProse("www.example.com")).toBe(true);
  });

  it("existing imported links with explicit hrefs are preserved", () => {
    const ed = mount('<p>Read <a href="https://example.com">this</a>.</p>');
    expect(ed.getHTML()).toContain('href="https://example.com"');
  });

  it("pasting prose with 'stern.At' / bare domains does not create a link", () => {
    const ed = mount("<p></p>");
    ed.commands.focus("end");
    ed.view.pasteText("A flash of green at its stern.At dawn she read notes.md on example.com.");
    expect(ed.getHTML()).not.toContain("<a");
  });

  it("pasting an explicit https:// URL still links it", () => {
    const ed = mount("<p></p>");
    ed.commands.focus("end");
    ed.view.pasteText("Map at https://example.com/port-ashen today.");
    expect(ed.getHTML()).toContain('href="https://example.com/port-ashen"');
  });
});
