/** @vitest-environment happy-dom */
import { describe, expect, it, vi } from "vitest";
const chain = { focus: vi.fn(() => chain), undo: vi.fn(() => chain), redo: vi.fn(() => chain), run: vi.fn() };
vi.mock("@/lib/editorRegistry", () => ({ getActiveEditor: () => ({ isDestroyed: false, chain: () => chain }) }));
vi.mock("@tauri-apps/api/event", () => ({ listen: vi.fn() }));
import { runEditHistory } from "@/lib/useMenuBridge";

describe("Edit → Undo/Redo menu (QA r4)", () => {
  it("undoes in the manuscript editor", () => {
    runEditHistory("undo");
    expect(chain.undo).toHaveBeenCalled();
    runEditHistory("redo");
    expect(chain.redo).toHaveBeenCalled();
  });
  it("uses the focused text field's own undo instead", () => {
    const input = document.createElement("input"); document.body.appendChild(input); input.focus();
    const exec = vi.fn(); (document as unknown as { execCommand: unknown }).execCommand = exec;
    chain.undo.mockClear();
    runEditHistory("undo");
    expect(exec).toHaveBeenCalledWith("undo");
    expect(chain.undo).not.toHaveBeenCalled();
  });
});
