import { beforeEach, describe, expect, it, vi } from "vitest";
import type { EditorSelectionSnapshot } from "@/lib/editorRegistry";

const exactMock = vi.fn((): EditorSelectionSnapshot | null => null);
const rewriteMock = vi.fn((): EditorSelectionSnapshot | null => null);

vi.mock("@/lib/editorRegistry", () => ({
  getExactEditorSelection: () => exactMock(),
  getRewriteSourceText: () => rewriteMock(),
  getRecentEditorText: () => "",
}));

import { useSparkSettings } from "@/stores/sparkSettings";
import { ensureSparkPendingSource } from "./runStoryTools";

describe("ensureSparkPendingSource (P2-15 freeze)", () => {
  beforeEach(() => {
    exactMock.mockReturnValue(null);
    rewriteMock.mockReturnValue(null);
    useSparkSettings.setState({ pendingSource: null });
  });

  it("freezes live selection into pendingSource", () => {
    exactMock.mockReturnValue({
      text: "the selected sentence",
      from: 10,
      to: 31,
    });
    const got = ensureSparkPendingSource();
    expect(got).toEqual({
      text: "the selected sentence",
      from: 10,
      to: 31,
    });
    expect(useSparkSettings.getState().pendingSource).toEqual(got);
  });

  it("refreshes stale pending when a new live selection exists", () => {
    useSparkSettings.setState({
      pendingSource: { text: "old freeze", from: 1, to: 10 },
    });
    exactMock.mockReturnValue({ text: "new highlight", from: 40, to: 53 });
    const got = ensureSparkPendingSource();
    expect(got).toEqual({ text: "new highlight", from: 40, to: 53 });
    expect(useSparkSettings.getState().pendingSource).toEqual(got);
  });

  it("keeps pending when live selection is already gone (More Tools blur)", () => {
    useSparkSettings.setState({
      pendingSource: {
        text: "frozen before menu focus steal",
        from: 5,
        to: 35,
      },
    });
    exactMock.mockReturnValue(null);
    rewriteMock.mockReturnValue({ text: "cursor expand", from: 0, to: 12 });
    const got = ensureSparkPendingSource();
    expect(got).toEqual({
      text: "frozen before menu focus steal",
      from: 5,
      to: 35,
    });
  });

  it("falls back to cursor expand when nothing is pending or selected", () => {
    rewriteMock.mockReturnValue({ text: "near cursor", from: 2, to: 13 });
    const got = ensureSparkPendingSource();
    expect(got).toEqual({ text: "near cursor", from: 2, to: 13 });
    expect(useSparkSettings.getState().pendingSource).toEqual(got);
  });

  it("returns null when editor has no usable source", () => {
    expect(ensureSparkPendingSource()).toBeNull();
    expect(useSparkSettings.getState().pendingSource).toBeNull();
  });
});
