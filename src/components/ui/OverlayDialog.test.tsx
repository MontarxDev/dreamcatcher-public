/** @vitest-environment happy-dom */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { OverlayDialog } from "@/components/ui/OverlayDialog";

describe("OverlayDialog", () => {
  afterEach(() => cleanup());

  it("exposes dialog semantics and closes on Escape", () => {
    const onClose = vi.fn();
    render(
      <OverlayDialog open onClose={onClose} titleId="dlg-title">
        <h2 id="dlg-title">Settings</h2>
        <button type="button">Inside</button>
      </OverlayDialog>,
    );
    expect(screen.getByRole("dialog", { name: "Settings" })).toBeTruthy();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalled();
  });

  it("leaves Escape to an image lightbox opened above it", () => {
    const onClose = vi.fn();
    render(
      <OverlayDialog open onClose={onClose} titleId="dlg-title">
        <h2 id="dlg-title">Story Bible</h2>
      </OverlayDialog>,
    );
    const lightbox = document.createElement("div");
    lightbox.setAttribute("data-overlay-above", "");
    document.body.appendChild(lightbox);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).not.toHaveBeenCalled();
    lightbox.remove();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("portals to document.body with the theme scrim token", () => {
    render(
      <OverlayDialog open onClose={() => {}} titleId="dlg-title">
        <h2 id="dlg-title">Pane</h2>
      </OverlayDialog>,
    );
    const dialog = screen.getByRole("dialog", { name: "Pane" });
    expect(dialog.parentElement?.className).toMatch(/dc-scrim/);
    expect(dialog.parentElement?.parentElement).toBe(document.body);
  });

  it("only the topmost nested overlay closes on Escape", () => {
    const closeOuter = vi.fn();
    const closeInner = vi.fn();
    render(
      <>
        <OverlayDialog open onClose={closeOuter} titleId="outer-title">
          <h2 id="outer-title">Outer</h2>
        </OverlayDialog>
        <OverlayDialog
          open
          onClose={closeInner}
          titleId="inner-title"
          zClass="z-[var(--dc-z-modal)]"
        >
          <h2 id="inner-title">Inner</h2>
          <button type="button">Inner action</button>
        </OverlayDialog>
      </>,
    );
    fireEvent.keyDown(window, { key: "Escape" });
    expect(closeInner).toHaveBeenCalledTimes(1);
    expect(closeOuter).not.toHaveBeenCalled();
  });

  it("Escape inside an anchored menu does not close the dialog", () => {
    const onClose = vi.fn();
    render(
      <OverlayDialog open onClose={onClose} titleId="dlg-title">
        <h2 id="dlg-title">Story Bible</h2>
      </OverlayDialog>,
    );
    const menu = document.createElement("div");
    menu.setAttribute("data-anchored-menu", "");
    const item = document.createElement("button");
    item.textContent = "Protect";
    menu.appendChild(item);
    document.body.appendChild(menu);
    item.focus();
    fireEvent.keyDown(item, { key: "Escape" });
    expect(onClose).not.toHaveBeenCalled();
    menu.remove();
  });
});
