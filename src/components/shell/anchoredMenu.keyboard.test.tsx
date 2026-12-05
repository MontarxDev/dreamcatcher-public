/** @vitest-environment happy-dom */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { useRef } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AnchoredMenu } from "@/components/shell/anchoredMenu";

afterEach(cleanup);

function Harness({
  onEscape = () => {},
  focusFirst = false,
  open = true,
}: {
  onEscape?: () => void;
  focusFirst?: boolean;
  open?: boolean;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  return (
    <div ref={ref}>
      <button type="button" data-testid="toggle">
        Toggle
      </button>
      {open && (
        <AnchoredMenu anchorRef={ref} role="menu" aria-label="Test menu" focusFirst={focusFirst} onEscape={onEscape}>
          <button role="menuitem" data-testid="a">A</button>
          <button role="menuitem" data-testid="b">B</button>
          <button role="menuitem" data-testid="c">C</button>
        </AnchoredMenu>
      )}
    </div>
  );
}

describe("AnchoredMenu opened by a mouse click on its toggle", () => {
  it("ArrowDown on the toggle moves into the menu; arrows/Home/End/Enter then work", () => {
    render(<Harness />);
    const toggle = screen.getByTestId("toggle");
    toggle.focus();
    fireEvent.keyDown(toggle, { key: "ArrowDown" });
    expect(document.activeElement).toBe(screen.getByTestId("a"));
    fireEvent.keyDown(document.activeElement!, { key: "ArrowDown" });
    expect(document.activeElement).toBe(screen.getByTestId("b"));
    fireEvent.keyDown(document.activeElement!, { key: "End" });
    expect(document.activeElement).toBe(screen.getByTestId("c"));
    fireEvent.keyDown(document.activeElement!, { key: "Home" });
    expect(document.activeElement).toBe(screen.getByTestId("a"));
  });

  it("ArrowUp / End on the toggle go to the last item", () => {
    render(<Harness />);
    const toggle = screen.getByTestId("toggle");
    toggle.focus();
    fireEvent.keyDown(toggle, { key: "ArrowUp" });
    expect(document.activeElement).toBe(screen.getByTestId("c"));
    toggle.focus();
    fireEvent.keyDown(toggle, { key: "End" });
    expect(document.activeElement).toBe(screen.getByTestId("c"));
  });

  it("Escape on the toggle closes via onEscape", () => {
    const onEscape = vi.fn();
    render(<Harness onEscape={onEscape} />);
    const toggle = screen.getByTestId("toggle");
    toggle.focus();
    fireEvent.keyDown(toggle, { key: "Escape" });
    expect(onEscape).toHaveBeenCalledTimes(1);
  });

  it("Escape inside the menu still calls onEscape exactly once", () => {
    const onEscape = vi.fn();
    render(<Harness onEscape={onEscape} focusFirst />);
    fireEvent.keyDown(screen.getByTestId("a"), { key: "Escape" });
    expect(onEscape).toHaveBeenCalledTimes(1);
  });

  it("mouse-opened with focus left on <body> (toggle blocks mousedown focus): arrows/Home/End still enter the menu", () => {
    render(<Harness />);
    (document.activeElement as HTMLElement | null)?.blur();
    expect(document.activeElement).toBe(document.body);
    fireEvent.keyDown(document.body, { key: "ArrowDown" });
    expect(document.activeElement).toBe(screen.getByTestId("a"));
    (document.activeElement as HTMLElement).blur();
    fireEvent.keyDown(document.body, { key: "End" });
    expect(document.activeElement).toBe(screen.getByTestId("c"));
    (document.activeElement as HTMLElement).blur();
    fireEvent.keyDown(document.body, { key: "ArrowUp" });
    expect(document.activeElement).toBe(screen.getByTestId("c"));
  });

  it("does not steal arrows while the caret is in an editable field elsewhere", () => {
    render(
      <>
        <div contentEditable suppressContentEditableWarning data-testid="ed" tabIndex={0} />
        <Harness />
      </>,
    );
    const ed = screen.getByTestId("ed");
    ed.focus();
    fireEvent.keyDown(ed, { key: "ArrowDown" });
    expect(document.activeElement).toBe(ed);
  });

  it("does nothing when the menu is closed", () => {
    render(<Harness open={false} />);
    const toggle = screen.getByTestId("toggle");
    toggle.focus();
    fireEvent.keyDown(toggle, { key: "ArrowDown" });
    expect(document.activeElement).toBe(toggle);
  });
});
