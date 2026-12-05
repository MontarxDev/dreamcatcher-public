/** @vitest-environment happy-dom */
/**
 * Live-test regression (7236200): chapter 2 ended up hidden from AI without a
 * conscious toggle. Nothing but the sidebar eye sets `excludeFromAi` (import,
 * AI split and typing never do — see importManuscript.test), but the eye sat
 * between the title and the hover-only controls (↑ ↓ ✨ 🗑, `hidden
 * group-hover:inline`). Hovering a row revealed those controls to the eye's
 * right, shoving the eye ~80px left into the space where a long, truncated
 * title had been — a click aimed at the title hit the eye.
 */
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { DocumentNode } from "@/domain/projects/types";
import { useProjectStore } from "@/stores/projectStore";
import { useToastStore } from "@/stores/toastStore";
import { LeftSidebar } from "@/components/sidebar-left/LeftSidebar";

function doc(id: string, title: string, patch: Partial<DocumentNode> = {}): DocumentNode {
  return {
    id,
    projectId: "p1",
    title,
    kind: "document",
    body: "",
    sortOrder: 0,
    createdAt: "",
    updatedAt: "",
    ...patch,
  };
}

const setDocumentExcludeFromAi = vi.fn(async () => undefined);
const selectDocument = vi.fn(async () => undefined);
const reorderDocuments = vi.fn(async (_ids: string[]) => undefined);

beforeEach(() => {
  useProjectStore.setState({
    projects: [
      { id: "p1", name: "Lanterns", createdAt: "", updatedAt: "", wordCount: 0 },
    ],
    activeProjectId: "p1",
    documents: [
      doc("d1", "Chapter 1: The Harbor Bell"),
      doc("d2", "Chapter 2: The Woman in the Green Cloak", { excludeFromAi: true }),
    ],
    activeDocumentId: "d1",
    setDocumentExcludeFromAi,
    selectDocument,
    reorderDocuments,
  });
  useToastStore.setState({ toasts: [] });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function rowFor(title: string): HTMLElement {
  return screen.getByRole("button", { name: title }).parentElement as HTMLElement;
}

describe("LeftSidebar — hide-from-AI eye", () => {
  it("has explicit Hide from AI / Show to AI tooltips and pressed state", () => {
    render(<LeftSidebar />);
    const shown = within(rowFor("Chapter 1: The Harbor Bell")).getByRole("button", {
      name: "Hide from AI",
    });
    expect(shown.getAttribute("aria-pressed")).toBe("false");
    expect(
      within(rowFor("Chapter 1: The Harbor Bell")).getByRole("tooltip").textContent,
    ).toBe("Hide from AI");
    const hidden = within(
      rowFor("Chapter 2: The Woman in the Green Cloak"),
    ).getByRole("button", { name: "Show to AI" });
    expect(hidden.getAttribute("aria-pressed")).toBe("true");
    expect(
      within(rowFor("Chapter 2: The Woman in the Green Cloak")).getByRole("tooltip")
        .textContent,
    ).toBe("Show to AI");
  });

  it("live-pass 6648a8a: the tooltip follows the state (no stale native title)", () => {
    // WebKitGTK keeps a native `title` tooltip on screen after a click, so a
    // visible chapter still read "Show to AI" after hide → show.
    render(<LeftSidebar />);
    const eye = within(rowFor("Chapter 1: The Harbor Bell")).getByRole("button", {
      name: "Hide from AI",
    });
    expect(eye.hasAttribute("title")).toBe(false);
    act(() => {
      useProjectStore.setState({
        documents: [
          doc("d1", "Chapter 1: The Harbor Bell", { excludeFromAi: true }),
          doc("d2", "Chapter 2: The Woman in the Green Cloak", { excludeFromAi: true }),
        ],
      });
    });
    expect(
      within(rowFor("Chapter 1: The Harbor Bell")).getByRole("tooltip").textContent,
    ).toBe("Show to AI");
  });

  it("is the last control in the row, so hover-revealed controls never shift it", () => {
    render(<LeftSidebar />);
    const row = rowFor("Chapter 1: The Harbor Bell");
    const controls = Array.from(row.querySelectorAll("button"));
    expect(controls[controls.length - 1]!.getAttribute("aria-label")).toBe("Hide from AI");
    // Hover-only controls sit between the title and the eye.
    const idxEye = controls.findIndex((b) => b.getAttribute("aria-label") === "Hide from AI");
    const idxSpark = controls.findIndex((b) =>
      (b.getAttribute("aria-label") ?? "").startsWith("Suggest titles for"),
    );
    expect(idxSpark).toBeGreaterThan(0);
    expect(idxSpark).toBeLessThan(idxEye);
  });

  it("clicking the chapter title only opens it — never toggles hidden", () => {
    render(<LeftSidebar />);
    act(() => {
      fireEvent.click(screen.getByRole("button", { name: "Chapter 1: The Harbor Bell" }));
    });
    expect(selectDocument).toHaveBeenCalledWith("d1");
    expect(setDocumentExcludeFromAi).not.toHaveBeenCalled();
  });

  it("clicking the eye toggles exactly that chapter", () => {
    render(<LeftSidebar />);
    act(() => {
      fireEvent.click(
        within(rowFor("Chapter 1: The Harbor Bell")).getByRole("button", {
          name: "Hide from AI",
        }),
      );
    });
    expect(setDocumentExcludeFromAi).toHaveBeenCalledWith("d1", true);
    expect(selectDocument).not.toHaveBeenCalled();
  });
});

/**
 * Live-pass r2: Chapter 2 ended up sorted before Chapter 1. Reordering used to
 * be hover-revealed arrows (a click aimed at a title could land on "Move up"),
 * then an explicit "Reorder" mode. Design #2 replaces the mode with an
 * always-visible grip at the row's left edge: drag it, or focus it and press
 * ↑ / ↓. Clicking a title, or a plain click on the grip, never reorders.
 */
describe("LeftSidebar — reorder safety", () => {
  it("has no hover-revealed Move up / Move down buttons and no Reorder toggle", () => {
    render(<LeftSidebar />);
    expect(screen.queryAllByRole("button", { name: /^Move .* (up|down)$/ })).toHaveLength(0);
    expect(screen.queryByRole("button", { name: "Reorder chapters" })).toBeNull();
  });

  it("hover-only row controls keep their space (no layout shift under the pointer)", () => {
    render(<LeftSidebar />);
    const row = rowFor("Chapter 2: The Woman in the Green Cloak");
    const hoverOnly = Array.from(row.querySelectorAll("button")).filter((b) =>
      /^(Suggest titles for|Move .* to Recycling Bin)/.test(b.getAttribute("aria-label") ?? ""),
    );
    expect(hoverOnly).toHaveLength(2);
    for (const b of hoverOnly) {
      const cls = b.className.split(/\s+/);
      expect(cls).not.toContain("hidden");
      expect(cls).toContain("invisible");
    }
  });

  it("clicking a title never reorders", () => {
    render(<LeftSidebar />);
    act(() => {
      fireEvent.click(screen.getByRole("button", { name: "Chapter 2: The Woman in the Green Cloak" }));
    });
    expect(reorderDocuments).not.toHaveBeenCalled();
  });

  it("a plain click on the grip does nothing", () => {
    render(<LeftSidebar />);
    const grip = screen.getByRole("button", { name: "Reorder Chapter 2: The Woman in the Green Cloak" });
    fireEvent.pointerDown(grip, { button: 0, clientY: 100, pointerId: 1 });
    fireEvent.pointerUp(grip, { button: 0, clientY: 100, pointerId: 1 });
    fireEvent.click(grip);
    expect(reorderDocuments).not.toHaveBeenCalled();
    expect(selectDocument).not.toHaveBeenCalled();
  });

  it("the grip is keyboard-reachable: ↑ moves a chapter up and the toast offers Undo", async () => {
    render(<LeftSidebar />);
    const grip = screen.getByRole("button", { name: "Reorder Chapter 2: The Woman in the Green Cloak" });
    expect(grip.getAttribute("aria-roledescription")).toBe("draggable chapter");
    await act(async () => {
      fireEvent.keyDown(grip, { key: "ArrowUp" });
    });
    expect(reorderDocuments).toHaveBeenCalledWith(["d2", "d1"]);
    const t = useToastStore.getState().toasts.slice(-1)[0];
    expect(t?.message).toMatch(/Moved .*Chapter 2.* to position 1 of 2/);
    expect(t?.action?.label).toBe("Undo");
    await act(async () => {
      t!.action!.onClick();
    });
    expect(reorderDocuments).toHaveBeenLastCalledWith(["d1", "d2"]);
  });

  it("↓ on the last chapter and ↑ on the first are no-ops (nothing persisted)", async () => {
    render(<LeftSidebar />);
    await act(async () => {
      fireEvent.keyDown(screen.getByRole("button", { name: "Reorder Chapter 1: The Harbor Bell" }), {
        key: "ArrowUp",
      });
      fireEvent.keyDown(
        screen.getByRole("button", { name: "Reorder Chapter 2: The Woman in the Green Cloak" }),
        { key: "ArrowDown" },
      );
    });
    expect(reorderDocuments).not.toHaveBeenCalled();
  });

  it("Home / End send a chapter to the top / bottom", async () => {
    useProjectStore.setState({
      documents: [doc("d1", "One"), doc("d2", "Two"), doc("d3", "Three")],
    });
    render(<LeftSidebar />);
    await act(async () => {
      fireEvent.keyDown(screen.getByRole("button", { name: "Reorder One" }), { key: "End" });
    });
    expect(reorderDocuments).toHaveBeenLastCalledWith(["d2", "d3", "d1"]);
    await act(async () => {
      fireEvent.keyDown(screen.getByRole("button", { name: "Reorder Three" }), { key: "Home" });
    });
    expect(reorderDocuments).toHaveBeenLastCalledWith(["d3", "d1", "d2"]);
  });

  it("a single chapter has no grip", () => {
    useProjectStore.setState({ documents: [doc("d1", "Only")] });
    render(<LeftSidebar />);
    expect(screen.queryByRole("button", { name: /^Reorder / })).toBeNull();
  });
});

describe("LeftSidebar — drag to reorder", () => {
  function layoutRows() {
    // happy-dom has no layout: give each row a 40px box.
    document.querySelectorAll<HTMLElement>("[data-chapter-row]").forEach((el, i) => {
      el.getBoundingClientRect = () =>
        ({ top: i * 40, bottom: i * 40 + 40, left: 0, right: 200, width: 200, height: 40, x: 0, y: i * 40, toJSON() {} }) as DOMRect;
    });
  }

  it("dragging a grip past the next row's midpoint and releasing persists the new order", async () => {
    useProjectStore.setState({ documents: [doc("d1", "One"), doc("d2", "Two"), doc("d3", "Three")] });
    render(<LeftSidebar />);
    layoutRows();
    const grip = screen.getByRole("button", { name: "Reorder One" });
    await act(async () => {
      fireEvent.pointerDown(grip, { button: 0, clientY: 20, pointerId: 1 });
      fireEvent.pointerMove(grip, { clientY: 70, pointerId: 1 });
    });
    expect(screen.getAllByTestId("chapter-drop-indicator")).toHaveLength(1);
    await act(async () => {
      fireEvent.pointerUp(grip, { button: 0, clientY: 70, pointerId: 1 });
    });
    expect(reorderDocuments).toHaveBeenCalledWith(["d2", "d1", "d3"]);
    expect(screen.queryByTestId("chapter-drop-indicator")).toBeNull();
    // The click that follows a drag must not open the chapter.
    fireEvent.click(screen.getByRole("button", { name: "One" }));
    expect(selectDocument).not.toHaveBeenCalled();
  });

  it("dropping below the last row moves it to the end", async () => {
    useProjectStore.setState({ documents: [doc("d1", "One"), doc("d2", "Two"), doc("d3", "Three")] });
    render(<LeftSidebar />);
    layoutRows();
    const grip = screen.getByRole("button", { name: "Reorder One" });
    await act(async () => {
      fireEvent.pointerDown(grip, { button: 0, clientY: 20, pointerId: 1 });
      fireEvent.pointerMove(grip, { clientY: 200, pointerId: 1 });
      fireEvent.pointerUp(grip, { button: 0, clientY: 200, pointerId: 1 });
    });
    expect(reorderDocuments).toHaveBeenCalledWith(["d2", "d3", "d1"]);
  });

  it("movement under the threshold is not a drag; dropping where it started changes nothing", async () => {
    useProjectStore.setState({ documents: [doc("d1", "One"), doc("d2", "Two")] });
    render(<LeftSidebar />);
    layoutRows();
    const grip = screen.getByRole("button", { name: "Reorder One" });
    await act(async () => {
      fireEvent.pointerDown(grip, { button: 0, clientY: 20, pointerId: 1 });
      fireEvent.pointerMove(grip, { clientY: 22, pointerId: 1 });
      fireEvent.pointerUp(grip, { button: 0, clientY: 22, pointerId: 1 });
    });
    expect(reorderDocuments).not.toHaveBeenCalled();
    await act(async () => {
      fireEvent.pointerDown(grip, { button: 0, clientY: 20, pointerId: 1 });
      fireEvent.pointerMove(grip, { clientY: 30, pointerId: 1 });
      fireEvent.pointerUp(grip, { button: 0, clientY: 30, pointerId: 1 });
    });
    expect(reorderDocuments).not.toHaveBeenCalled();
  });

  it("Escape cancels an in-flight drag", async () => {
    useProjectStore.setState({ documents: [doc("d1", "One"), doc("d2", "Two"), doc("d3", "Three")] });
    render(<LeftSidebar />);
    layoutRows();
    const grip = screen.getByRole("button", { name: "Reorder One" });
    await act(async () => {
      fireEvent.pointerDown(grip, { button: 0, clientY: 20, pointerId: 1 });
      fireEvent.pointerMove(grip, { clientY: 100, pointerId: 1 });
    });
    expect(screen.getAllByTestId("chapter-drop-indicator").length).toBeGreaterThan(0);
    await act(async () => {
      fireEvent.keyDown(window, { key: "Escape" });
    });
    expect(screen.queryByTestId("chapter-drop-indicator")).toBeNull();
    await act(async () => {
      fireEvent.pointerUp(grip, { button: 0, clientY: 100, pointerId: 1 });
    });
    expect(reorderDocuments).not.toHaveBeenCalled();
  });
});

describe("LeftSidebar — word counts", () => {
  it("shows each chapter's words and a project total; the open chapter follows live typing", () => {
    useProjectStore.setState({
      documents: [
        doc("d1", "One", { body: "<p>alpha beta gamma</p>" }),
        doc("d2", "Two", { body: "<p>one</p>" }),
      ],
      activeDocumentId: "d1",
      liveWordCount: 5,
    });
    render(<LeftSidebar />);
    const words = screen.getAllByTestId("chapter-words").map((n) => n.textContent);
    expect(words).toEqual(["5 words", "1 word"]);
    expect(screen.getByTestId("chapter-totals").textContent).toContain("2 chapters");
    expect(screen.getByTestId("chapter-totals").textContent).toContain("6 words");
    act(() => {
      useProjectStore.setState({ liveWordCount: 1234 });
    });
    expect(screen.getAllByTestId("chapter-words")[0]!.textContent).toBe("1,234 words");
  });

  it("counts an empty chapter honestly as 0 words", () => {
    useProjectStore.setState({
      documents: [doc("d1", "One", { body: "" }), doc("d2", "Two", { body: "<p></p>" })],
      activeDocumentId: "d2",
      liveWordCount: 0,
    });
    render(<LeftSidebar />);
    expect(screen.getAllByTestId("chapter-words").map((n) => n.textContent)).toEqual([
      "0 words",
      "0 words",
    ]);
  });
});

/** Audit F09/F01/F21: one Tab stop for the list, whole-word titles, no duplicate project name. */
describe("LeftSidebar — keyboard and layout (UI polish audit)", () => {
  it("the chapter list is one Tab stop; arrows move between chapters", () => {
    render(<LeftSidebar />);
    const open1 = screen.getByRole("button", { name: "Chapter 1: The Harbor Bell" });
    const open2 = screen.getByRole("button", { name: "Chapter 2: The Woman in the Green Cloak" });
    // Only the open chapter is tabbable; every row control is out of the Tab order.
    expect(open1.tabIndex).toBe(0);
    expect(open2.tabIndex).toBe(-1);
    const rowControls = [
      ...screen.getAllByRole("button", { name: /^Reorder / }),
      ...screen.getAllByRole("button", { name: /^Suggest titles for / }),
      ...screen.getAllByRole("button", { name: /^Move .* to Recycling Bin$/ }),
      ...screen.getAllByRole("button", { name: /(Hide from|Show to) AI$/ }),
    ];
    expect(rowControls.every((b) => b.tabIndex === -1)).toBe(true);

    open1.focus();
    fireEvent.keyDown(open1, { key: "ArrowDown" });
    expect(document.activeElement).toBe(open2);
    expect(open2.tabIndex).toBe(0);
    fireEvent.keyDown(open2, { key: "ArrowUp" });
    expect(document.activeElement).toBe(open1);
  });

  it("a focused row's own controls join the Tab order", () => {
    render(<LeftSidebar />);
    const open1 = screen.getByRole("button", { name: "Chapter 1: The Harbor Bell" });
    act(() => {
      open1.focus();
    });
    const eye = within(rowFor("Chapter 1: The Harbor Bell")).getByRole("button", {
      name: "Hide from AI",
    });
    expect(eye.tabIndex).toBe(0);
  });

  it("does not repeat the project name (the top bar owns it)", () => {
    render(<LeftSidebar />);
    expect(screen.queryByRole("textbox", { name: "Project name" })).toBeNull();
    expect(screen.getByRole("heading", { name: "Chapters" })).toBeTruthy();
  });

  it("title wraps on whole words; the hover actions never sit over the title", () => {
    render(<LeftSidebar />);
    const open1 = screen.getByRole("button", { name: "Chapter 1: The Harbor Bell" });
    expect(open1.querySelector("svg")).toBeNull(); // no filler file icon eating width
    const suggest = screen.getAllByRole("button", { name: /^Suggest titles for / })[0]!;
    expect(suggest.className).toContain("absolute");
  });
});
