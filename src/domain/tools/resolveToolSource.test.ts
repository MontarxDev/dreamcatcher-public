import { beforeEach, describe, expect, it, vi } from "vitest";
import type { EditorSelectionSnapshot } from "@/lib/editorRegistry";
import {
  hasValidSourceRange,
  resolveToolSource,
} from "./resolveToolSource";

const exactMock = vi.fn((): EditorSelectionSnapshot | null => null);
const rewriteMock = vi.fn((): EditorSelectionSnapshot | null => null);

vi.mock("@/lib/editorRegistry", () => ({
  getExactEditorSelection: () => exactMock(),
  getRewriteSourceText: () => rewriteMock(),
}));

describe("resolveToolSource", () => {
  beforeEach(() => {
    exactMock.mockReturnValue(null);
    rewriteMock.mockReturnValue(null);
  });

  it("prefers override text over live selection and pending", () => {
    exactMock.mockReturnValue({ text: "exact", from: 1, to: 6 });
    const result = resolveToolSource({
      override: { text: "override", from: 10, to: 18 },
      pending: { text: "pending", from: 2, to: 9 },
    });
    expect(result).toEqual({ text: "override", from: 10, to: 18 });
  });

  it("prefers exact selection over pending and cursor expand", () => {
    exactMock.mockReturnValue({ text: "selected", from: 5, to: 13 });
    rewriteMock.mockReturnValue({ text: "expanded", from: 0, to: 40 });
    const result = resolveToolSource({
      pending: { text: "pending", from: 1, to: 8 },
    });
    expect(result).toEqual({ text: "selected", from: 5, to: 13 });
  });

  it("uses pending when selection was dismissed (no exact)", () => {
    rewriteMock.mockReturnValue({ text: "cursor sentence", from: 0, to: 15 });
    const result = resolveToolSource({
      pending: { text: "highlighted pass", from: 20, to: 36 },
      // Prefer pending over accidental cursor expand for spark tools
      allowCursorExpand: false,
    });
    expect(result).toEqual({ text: "highlighted pass", from: 20, to: 36 });
  });

  it("falls back to pending before cursor expand when allowCursorExpand", () => {
    rewriteMock.mockReturnValue({ text: "cursor sentence", from: 0, to: 15 });
    const result = resolveToolSource({
      pending: { text: "highlighted pass", from: 20, to: 36 },
      allowCursorExpand: true,
    });
    expect(result).toEqual({ text: "highlighted pass", from: 20, to: 36 });
  });

  it("uses cursor expand when nothing else is available", () => {
    rewriteMock.mockReturnValue({ text: "near cursor", from: 3, to: 14 });
    const result = resolveToolSource({});
    expect(result).toEqual({ text: "near cursor", from: 3, to: 14 });
  });

  it("returns null when empty", () => {
    expect(resolveToolSource({ allowCursorExpand: false })).toBeNull();
    expect(resolveToolSource({ pending: { text: "  ", from: 0, to: 0 } })).toBeNull();
  });

  it("omits range when ranges are invalid (never synthesizes 0…len)", () => {
    const result = resolveToolSource({
      override: { text: "hello", from: 0, to: 0 },
    });
    expect(result).toEqual({ text: "hello" });
    expect(result?.from).toBeUndefined();
    expect(result?.to).toBeUndefined();
  });

  it("override text without range does not borrow exact/expanded range", () => {
    exactMock.mockReturnValue({ text: "exact pick", from: 4, to: 14 });
    rewriteMock.mockReturnValue({ text: "expanded", from: 0, to: 40 });
    // Override wins for text; its missing range must not pick up exact/expanded.
    const result = resolveToolSource({
      override: { text: "override only" },
    });
    expect(result).toEqual({ text: "override only" });
  });

  it("pending text-only does not borrow cursor-expanded range", () => {
    rewriteMock.mockReturnValue({ text: "cursor sentence", from: 0, to: 15 });
    const result = resolveToolSource({
      pending: { text: "highlighted pass" },
      allowCursorExpand: true,
    });
    expect(result).toEqual({ text: "highlighted pass" });
    expect(result?.from).toBeUndefined();
  });

  it("hasValidSourceRange requires to > from", () => {
    expect(hasValidSourceRange({ from: 0, to: 0 })).toBe(false);
    expect(hasValidSourceRange({ from: 5, to: 5 })).toBe(false);
    expect(hasValidSourceRange({ from: 5, to: 10 })).toBe(true);
    expect(hasValidSourceRange({ sourceFrom: 1, sourceTo: 8 })).toBe(true);
    expect(hasValidSourceRange({})).toBe(false);
  });

  it("Related Words path: full ToolSource override keeps word range for Replace", () => {
    // Word menu freezes pending then passes override { text, from, to }.
    // Text-only override must not be used (would drop range).
    exactMock.mockReturnValue(null);
    const full = resolveToolSource({
      override: { text: "whisper", from: 42, to: 49 },
      pending: { text: "whisper", from: 42, to: 49 },
    });
    expect(full).toEqual({ text: "whisper", from: 42, to: 49 });
    expect(hasValidSourceRange(full!)).toBe(true);

    const textOnly = resolveToolSource({
      override: { text: "whisper" },
      pending: { text: "whisper", from: 42, to: 49 },
    });
    // Override wins without range — does not borrow pending (documented hazard).
    expect(textOnly).toEqual({ text: "whisper" });
    expect(hasValidSourceRange(textOnly!)).toBe(false);
  });
});
