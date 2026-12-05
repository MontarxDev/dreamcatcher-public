/** @vitest-environment happy-dom */
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useEscapeToClose } from "./useEscapeToClose";

function Host({ open, close }: { open: boolean; close: () => void }) {
  useEscapeToClose(open, close);
  return null;
}

afterEach(cleanup);

describe("useEscapeToClose (audit F13)", () => {
  it("closes on Escape while open", () => {
    const close = vi.fn();
    render(<Host open close={close} />);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(close).toHaveBeenCalledTimes(1);
  });
  it("does nothing when closed", () => {
    const close = vi.fn();
    render(<Host open={false} close={close} />);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(close).not.toHaveBeenCalled();
  });
  it("yields to an open modal dialog so one Esc closes only the top-most thing", () => {
    const close = vi.fn();
    const dlg = document.createElement("div");
    dlg.setAttribute("role", "dialog");
    dlg.setAttribute("aria-modal", "true");
    document.body.appendChild(dlg);
    render(<Host open close={close} />);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(close).not.toHaveBeenCalled();
    dlg.remove();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(close).toHaveBeenCalledTimes(1);
  });
});
