/** @vitest-environment happy-dom */
import { describe, expect, it, vi } from "vitest";
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { BeatNote, stripBeatNotes } from "@/components/editor/BeatNote";
import { beatInstruction, installBeatRunner } from "./runBeat";
import { htmlToProsePlain } from "@/domain/analyze/htmlToPlain";
import { chaptersForExport } from "@/domain/export/exportManuscript";

describe("/beat → Write", () => {
  it("typing /beat turns the line into a beat; Enter runs Write (Guided) with the beat, folds it, and puts the caret after it", () => {
    const run = vi.fn(async () => []);
    const off = installBeatRunner(run as never);
    const ed = new Editor({ extensions: [StarterKit, BeatNote], content: "<p>She waited.</p><p></p>" });
    const end = ed.state.doc.content.size - 1;
    ed.commands.setTextSelection(end);
    // Simulate the input rule.
    ed.commands.setNode("beatNote");
    ed.commands.insertContent("Tom arrives soaked and angry");
    ed.view.dom.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    const html = ed.getHTML();
    expect(html).toContain('data-beat=""');
    expect(html).toContain('data-collapsed="true"');
    expect(run).toHaveBeenCalledWith({ mode: "guided", instruction: beatInstruction("Tom arrives soaked and angry") });
    expect(ed.state.selection.$from.parent.type.name).toBe("paragraph");
    ed.destroy();
    off();
  });

  it("beat notes never reach export or AI prose", () => {
    const body = '<p>One.</p><div data-beat="" class="dc-beat" data-collapsed="true">Tom arrives</div><p>Two.</p>';
    expect(stripBeatNotes(body)).toBe("<p>One.</p><p>Two.</p>");
    expect(htmlToProsePlain(body)).not.toContain("Tom arrives");
    const out = chaptersForExport([{ id: "d", projectId: "p", title: "Ch", kind: "document", body, sortOrder: 0, createdAt: "", updatedAt: "" }], "p");
    expect(out[0]!.body).not.toContain("Tom arrives");
  });
});
