/** @vitest-environment happy-dom */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { CommandPalette, focusNewestSurface } from "@/components/shell/CommandPalette";

describe("CommandPalette a11y (QA round 3)", () => {
  afterEach(() => { cleanup(); document.body.innerHTML = ""; });

  it("uses combobox/listbox semantics with an active descendant", () => {
    render(<CommandPalette open onClose={() => {}} />);
    const input = screen.getByRole("combobox", { name: "Command palette" });
    expect(screen.getByRole("listbox")).toBeTruthy();
    const first = screen.getAllByRole("option")[0];
    expect(first.getAttribute("aria-selected")).toBe("true");
    expect(input.getAttribute("aria-activedescendant")).toBe(first.id);
    fireEvent.keyDown(window, { key: "ArrowDown" });
    const second = screen.getAllByRole("option")[1];
    expect(input.getAttribute("aria-activedescendant")).toBe(second.id);
  });

  it("moves focus into a surface opened by a command", async () => {
    document.body.innerHTML = '<div role="menu"><button disabled>a</button><button id="b">b</button></div>';
    focusNewestSurface(0);
    await new Promise((r) => setTimeout(r, 10));
    expect(document.activeElement?.id).toBe("b");
  });
});

describe("CommandPalette import input (QA r3)", () => {
  afterEach(() => cleanup());
  it("keeps the import file input mounted after the palette closes", () => {
    const { container, rerender } = render(<CommandPalette open onClose={() => {}} />);
    expect(container.ownerDocument.querySelector('input[type="file"]')).toBeTruthy();
    rerender(<CommandPalette open={false} onClose={() => {}} />);
    expect(container.ownerDocument.querySelector('input[type="file"]')).toBeTruthy();
  });
});
