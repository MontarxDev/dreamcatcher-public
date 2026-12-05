import { beforeEach, describe, expect, it, vi } from "vitest";

const replaceVerifiedRange = vi.fn(() => true);
let editor: unknown = null;
vi.mock("@/lib/editorRegistry", () => ({
  getActiveEditor: () => editor,
  replaceVerifiedRange: (...a: unknown[]) => (replaceVerifiedRange as (...x: unknown[]) => boolean)(...a),
}));

import { replaceOnce, undoDictationInsert } from "@/domain/stt/undoInsert";

beforeEach(() => {
  replaceVerifiedRange.mockClear();
  editor = null;
});

describe("replaceOnce", () => {
  it("replaces the first occurrence only", () => {
    expect(replaceOnce("a X b X c", "X", "Y")).toBe("a Y b X c");
  });
  it("returns null when the needle is gone (text was edited)", () => {
    expect(replaceOnce("nothing here", "X", "Y")).toBeNull();
  });
  it("refuses an empty needle", () => {
    expect(replaceOnce("abc", "", "Y")).toBeNull();
  });
});

describe("undoDictationInsert", () => {
  it("textarea: swaps the inserted text back for the original", () => {
    let value = "Hello. A b c d. Bye.";
    const target = { kind: "textarea" as const, getEl: () => null, getValue: () => value, setValue: (v: string) => (value = v) };
    expect(undoDictationInsert(target, "A b c d.", "A b c d. A b c d.")).toBe(true);
    expect(value).toBe("Hello. A b c d. A b c d. Bye.");
  });
  it("textarea: false and untouched when the user edited the inserted text", () => {
    let value = "Hello. Totally different. Bye.";
    const target = { kind: "textarea" as const, getEl: () => null, getValue: () => value, setValue: (v: string) => (value = v) };
    expect(undoDictationInsert(target, "A b c d.", "orig")).toBe(false);
    expect(value).toBe("Hello. Totally different. Bye.");
  });
  it("chat draft works the same way", () => {
    let draft = "x A b c d. y";
    const target = { kind: "chat" as const, getDraft: () => draft, setDraft: (v: string) => (draft = v) };
    expect(undoDictationInsert(target, "A b c d.", "ORIG")).toBe(true);
    expect(draft).toBe("x ORIG y");
  });
  it("tiptap: finds the text node and replaces exactly that range", () => {
    editor = {
      isDestroyed: false,
      state: {
        doc: {
          descendants: (cb: (n: unknown, pos: number) => boolean | void) => {
            cb({ isText: true, text: "Start. A b c d. End" }, 10);
          },
        },
      },
    };
    const target = { kind: "tiptap" as const };
    expect(undoDictationInsert(target, "A b c d.", "ORIG")).toBe(true);
    expect(replaceVerifiedRange).toHaveBeenCalledWith(17, 25, "ORIG");
  });
  it("tiptap: false when the text cannot be found", () => {
    editor = { isDestroyed: false, state: { doc: { descendants: () => {} } } };
    expect(undoDictationInsert({ kind: "tiptap" }, "A b c d.", "ORIG")).toBe(false);
    expect(replaceVerifiedRange).not.toHaveBeenCalled();
  });
});
