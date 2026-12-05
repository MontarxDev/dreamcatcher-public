/** @vitest-environment happy-dom */
import { afterEach, describe, expect, it } from "vitest";
import { installNativeContextMenuGuard, shouldAllowNativeContextMenu } from "./nativeContextMenuGuard";

function fire(target: Element): boolean {
  const ev = new MouseEvent("contextmenu", { bubbles: true, cancelable: true, button: 2 });
  target.dispatchEvent(ev);
  return ev.defaultPrevented;
}

describe("native context menu guard", () => {
  let off = () => {};
  afterEach(() => {
    off();
    document.body.innerHTML = "";
    window.getSelection()?.removeAllRanges();
  });

  it("suppresses the browser menu (Back/Reload) on plain UI", () => {
    off = installNativeContextMenuGuard(document);
    document.body.innerHTML = '<div id="home"><button id="b">New</button></div>';
    expect(fire(document.getElementById("b")!)).toBe(true);
    expect(fire(document.getElementById("home")!)).toBe(true);
  });

  it("keeps the native menu in inputs and textareas", () => {
    off = installNativeContextMenuGuard(document);
    document.body.innerHTML = '<input id="i"><textarea id="t"></textarea>';
    for (const id of ["i", "t"]) expect(fire(document.getElementById(id)!)).toBe(false);
  });

  it("suppresses the native menu inside the manuscript, even over selected text (in-app menu instead)", () => {
    off = installNativeContextMenuGuard(document);
    document.body.innerHTML =
      '<div class="ProseMirror" contenteditable="true"><p id="p">hello world</p></div>';
    expect(fire(document.getElementById("p")!)).toBe(true);
    expect(shouldAllowNativeContextMenu(document.getElementById("p"), true)).toBe(false);
  });

  it("keeps it for a text field inside a floating panel", () => {
    off = installNativeContextMenuGuard(document);
    document.body.innerHTML = '<div data-floating-layer=""><textarea id="q"></textarea></div>';
    expect(fire(document.getElementById("q")!)).toBe(false);
  });

  it("suppresses it over our floating menus too", () => {
    off = installNativeContextMenuGuard(document);
    document.body.innerHTML = '<div data-floating-layer=""><button id="b">Copy</button></div>';
    expect(fire(document.getElementById("b")!)).toBe(true);
  });

  it("keeps it over selected text (Copy) but not over a collapsed selection", () => {
    document.body.innerHTML = '<p id="p">hello world</p>';
    expect(shouldAllowNativeContextMenu(document.getElementById("p"), true)).toBe(true);
    expect(shouldAllowNativeContextMenu(document.getElementById("p"), false)).toBe(false);
  });

  it("stops suppressing after uninstall", () => {
    off = installNativeContextMenuGuard(document);
    off();
    document.body.innerHTML = '<button id="b">x</button>';
    expect(fire(document.getElementById("b")!)).toBe(false);
  });
});
