/** @vitest-environment happy-dom */
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import TextAlign from "@tiptap/extension-text-align";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { FormatToolbar } from "@/components/editor/FormatToolbar";
import { useSttStore } from "@/stores/sttStore";

let editor: Editor;
let host: HTMLElement;

function makeEditor(content: string) {
  host = document.createElement("div");
  document.body.appendChild(host);
  editor = new Editor({
    element: host,
    extensions: [StarterKit, TextAlign.configure({ types: ["heading", "paragraph"] })],
    content,
  });
}

beforeEach(() => {
  useSttStore.setState({ status: "idle", activeFieldId: null } as never);
});
afterEach(() => {
  cleanup();
  editor?.destroy();
  host?.remove();
});

const bar = () => screen.getByTestId("format-toolbar");

describe("contextual format bar", () => {
  it("is hidden (and inert) while the writer is not editing", () => {
    makeEditor("<p>Hello world</p>");
    render(<FormatToolbar editor={editor} />);
    expect(bar().getAttribute("data-visible")).toBe("false");
    expect(bar().hasAttribute("inert")).toBe(true);
    expect(bar().className).toContain("opacity-0");
  });

  it("shows when the editor gains focus and hides again on blur", () => {
    makeEditor("<p>Hello world</p>");
    render(<FormatToolbar editor={editor} />);
    act(() => {
      editor.emit("focus", { editor, event: new FocusEvent("focus"), transaction: editor.state.tr } as never);
    });
    expect(bar().getAttribute("data-visible")).toBe("true");
    expect(bar().hasAttribute("inert")).toBe(false);
    expect(screen.getByRole("button", { name: "Bold" })).toBeTruthy();
    act(() => {
      editor.emit("blur", { editor, event: new FocusEvent("blur"), transaction: editor.state.tr } as never);
    });
    expect(bar().getAttribute("data-visible")).toBe("false");
  });

  it("stays visible while the pointer is over it or focus is inside it", () => {
    makeEditor("<p>Hello world</p>");
    render(<FormatToolbar editor={editor} />);
    fireEvent.pointerEnter(bar());
    expect(bar().getAttribute("data-visible")).toBe("true");
    fireEvent.pointerLeave(bar());
    expect(bar().getAttribute("data-visible")).toBe("false");
    // Focus inside the bar (keyboard) keeps it up.
    fireEvent.pointerEnter(bar());
    const bold = screen.getByRole("button", { name: "Bold" });
    fireEvent.pointerLeave(bar());
    fireEvent.focus(bold);
    expect(bar().getAttribute("data-visible")).toBe("true");
    fireEvent.blur(bold, { relatedTarget: document.body });
    expect(bar().getAttribute("data-visible")).toBe("false");
  });

  it("stays visible while dictation is running in the manuscript", () => {
    makeEditor("<p>Hello world</p>");
    render(<FormatToolbar editor={editor} />);
    act(() => {
      useSttStore.setState({ status: "listening", activeFieldId: "document-editor" } as never);
    });
    expect(bar().getAttribute("data-visible")).toBe("true");
  });

  it("shows the format buttons only once there is text or a selection, and never the old hint copy", () => {
    makeEditor("");
    render(<FormatToolbar editor={editor} />);
    expect(bar().getAttribute("data-format-visible")).toBe("false");
    expect(screen.queryByText(/Format tools appear/i)).toBeNull();
    expect(screen.queryByRole("button", { name: "Bold" })).toBeNull();
    // Dictate is always there when the bar shows.
    expect(screen.getByRole("button", { name: "Dictate" })).toBeTruthy();
    act(() => {
      editor.commands.setContent("<p>Some text</p>");
    });
    expect(bar().getAttribute("data-format-visible")).toBe("true");
    expect(screen.getByRole("button", { name: "Bold" })).toBeTruthy();
  });

  it("Bold toggles the mark without moving focus off the manuscript (mousedown is prevented)", () => {
    makeEditor("<p>Hello world</p>");
    render(<FormatToolbar editor={editor} />);
    editor.commands.selectAll();
    const bold = screen.getByRole("button", { name: "Bold" });
    const down = fireEvent.mouseDown(bold);
    expect(down).toBe(false); // preventDefault was called
    fireEvent.click(bold);
    expect(editor.isActive("bold")).toBe(true);
  });

  it("lives in a reserved band outside the scroller: no layout shift, text never scrolls under it", () => {
    makeEditor("<p>Hello</p>");
    render(<FormatToolbar editor={editor} />);
    const band = screen.getByTestId("format-toolbar-band");
    expect(band.className).toContain("min-h-10");
    expect(band.className).not.toContain("absolute");
    expect(band.className).toContain("pointer-events-none");
    // Same box whether the bar is shown or hidden.
    const before = band.className;
    fireEvent.pointerEnter(bar());
    expect(screen.getByTestId("format-toolbar-band").className).toBe(before);
  });
});
