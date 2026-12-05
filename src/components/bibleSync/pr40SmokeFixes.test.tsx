/** @vitest-environment happy-dom */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/domain/bible/api", () => ({
  bibleApi: {
    saveStoryBible: vi.fn(async () => undefined),
    getStoryBible: vi.fn(),
    parse: vi.fn(),
  },
}));
const canAi = { value: true };
vi.mock("@/ai/canUseAi", async (orig) => ({
  ...(await orig<typeof import("@/ai/canUseAi")>()),
  canUseAi: () => canAi.value,
  useCanUseAi: () => canAi.value,
  aiOfflineHint: () => "Install or start Ollama in Settings → AI.",
}));
const singleFlight = vi.fn();
vi.mock("@/domain/bibleSync/idleChapterSync", () => ({
  runChapterBibleSyncSingleFlight: (...a: unknown[]) => singleFlight(...a),
  isManualBibleSyncInFlight: () => false,
  subscribeBibleSyncInFlight: () => () => undefined,
}));
vi.mock("@/lib/editorRegistry", () => ({
  clearRewritePreview: () => undefined,
  copyText: async () => undefined,
  getEditorRangeText: () => null,
  getRecentEditorText: () => "",
  getRecentEditorProseText: () => "",
  insertAfterRange: () => true,
  insertImageIntoEditor: () => true,
  insertIntoEditor: () => true,
  isRewritePreviewActive: () => false,
  previewRewriteInEditor: () => true,
  replaceRangeInEditor: () => true,
}));

import { AnalyzePanel } from "@/components/analyze/AnalyzePanel";
import { BibleModal } from "@/components/bible/BibleModal";
import { UpdateBibleFromChapterButton } from "@/components/bibleSync/UpdateBibleFromChapterButton";
import { emptyStoryBibleData, newEmptyCharacter } from "@/domain/bible/types";
import type { SyncAction } from "@/domain/bibleSync/applyPolicy";
import { syncActionsToReviewItems } from "@/domain/bibleSync/reviewQueue";
import { useBibleStore } from "@/stores/bibleStore";
import { useBibleSyncStore } from "@/stores/bibleSyncStore";
import { useProjectStore } from "@/stores/projectStore";

const here = dirname(fileURLToPath(import.meta.url));
const INK = "text-[var(--dc-ink)]";
const btnName = /Update Bible from this chapter/i;

beforeEach(() => {
  localStorage.clear();
  canAi.value = true;
  singleFlight.mockReset();
  const data = emptyStoryBibleData();
  data.characters.push(newEmptyCharacter({ id: "c-t", name: "Tina Marlow", role: "Protagonist" }));
  useBibleStore.setState({
    projectId: "p1",
    hydrated: true,
    enabled: true,
    data,
    modalOpen: true,
    modalTab: "characters",
  });
  useProjectStore.setState({
    activeProjectId: "p1",
    activeDocumentId: "d1",
    documents: [
      {
        id: "d1",
        projectId: "p1",
        title: "Chapter One",
        kind: "document",
        body: "<p>Tina waited by the lake.</p>",
        sortOrder: 0,
        createdAt: "",
        updatedAt: "",
      },
    ],
  } as never);
  useBibleSyncStore.setState({ reviewQueue: [], dismissedKeys: {}, reviewPanelOpen: false });
});

afterEach(() => {
  cleanup();
  useBibleStore.setState({ modalOpen: false });
});

describe("Story Bible modal dark-theme text (PR40 V1)", () => {
  it("sets theme ink on the dialog panel so all inherited text follows the theme", () => {
    render(<BibleModal />);
    expect(screen.getByRole("dialog").className).toContain(INK);
  });

  it("relies on the app-wide theme cascade, not a dialog-scoped token patch (outline buttons)", () => {
    render(<BibleModal />);
    // The PR40 `.dc-theme-scope` workaround is gone: index.css shadcn defaults are
    // zero-specificity, so the dark themes' own tokens reach the portaled dialog.
    expect(screen.getByRole("dialog").className).not.toMatch(/\bdc-theme-scope\b/);
    const themes = readFileSync(join(here, "..", "..", "styles", "themes.css"), "utf8");
    expect(themes).not.toMatch(/\.dc-theme-scope\s*\{/);
    const index = readFileSync(join(here, "..", "..", "index.css"), "utf8");
    expect(index).toMatch(/:where\(:root\)\s*\{[^}]*--background:/);
    expect(index).not.toMatch(/(^|\n):root\s*\{/);
  });

  it("gives the Review toggle, Import, title and the active tab explicit theme ink", () => {
    const action: SyncAction = { type: "other", reason: "world rule" };
    useBibleSyncStore
      .getState()
      .enqueue(syncActionsToReviewItems([action], { documentId: "d1", projectId: "p1" }));
    render(<BibleModal />);
    const review = screen.getByRole("button", { name: /^Review/ });
    expect(review.className).toContain(INK);
    // Design #6: Import lives in the Bible actions menu (a menu item, themed ink).
    fireEvent.click(screen.getByTestId("bible-actions-trigger"));
    const imports = screen.getAllByRole("menuitem", { name: /^Import/ });
    expect(imports.map((item) => item.textContent)).toEqual(["Import JSON…", "Import entries…"]);
    for (const item of imports) expect(item.className).toContain(INK);
    fireEvent.keyDown(screen.getByRole("menu", { name: "Bible actions" }), { key: "Escape" });
    expect(screen.getByRole("heading", { name: "Story Bible" }).className).toContain(INK);
    const activeTab = screen.getByRole("button", { name: "Characters" });
    expect(activeTab.className).toContain(INK);
  });

  it("review queue items use the panel token without a hard-coded #fff fallback", () => {
    const src = readFileSync(join(here, "BibleSyncReviewQueue.tsx"), "utf8");
    expect(src).not.toMatch(/#fff/i);
  });
});

describe("Story Bible review list height (PR40 M2)", () => {
  it("reserves a minimum height for the open review list", () => {
    useBibleSyncStore.setState({ reviewPanelOpen: true });
    render(<BibleModal />);
    const section = document.getElementById("dc-bible-review")!;
    expect(section.className).toMatch(/\bmin-h-\[/);
    // It may shrink down to that floor (so the footer stays in view), not below.
    expect(section.className).not.toMatch(/\bshrink-0\b/);
  });
});

describe("UpdateBibleFromChapterButton layout + offline hint (PR40 M4 / N1)", () => {
  it("keeps its width while Updating… by reserving the idle label (nowrap)", async () => {
    let resolve!: (v: unknown) => void;
    singleFlight.mockReturnValue(new Promise((r) => (resolve = r)));
    render(<UpdateBibleFromChapterButton />);
    const idle = screen.getByRole("button", { name: btnName });
    expect(idle.className).toContain("whitespace-nowrap");
    fireEvent.click(idle);
    const busy = await screen.findByRole("button", { name: /Updating…/ });
    expect(busy.className).toContain("whitespace-nowrap");
    const reserve = busy.querySelector('[aria-hidden="true"][data-width-reserve]');
    expect(reserve?.textContent).toBe("Update Bible from this chapter");
    resolve({ status: "synced", result: {} });
    await screen.findByRole("button", { name: btnName });
  });

  it("shows the offline reason as visible inline text (not only a tooltip)", () => {
    canAi.value = false;
    render(<UpdateBibleFromChapterButton />);
    const btn = screen.getByRole("button", { name: btnName });
    const hintId = btn.getAttribute("aria-describedby");
    expect(hintId).toBeTruthy();
    const hint = document.getElementById(hintId!)!;
    expect(hint.textContent).toBe("Install or start Ollama in Settings → AI.");
    expect(hint.className).not.toContain("sr-only");
  });

  it("shows no inline hint when the button is usable", async () => {
    render(<UpdateBibleFromChapterButton />);
    const btn = screen.getByRole("button", { name: btnName });
    expect(btn.getAttribute("aria-describedby")).toBeNull();
    await waitFor(() => expect(screen.queryByText(/Install or start Ollama/)).toBeNull());
  });
});

describe("Analyze panel Quick update placement (PR40 M3)", () => {
  it("renders the Quick update block above the Scope picker and Start", () => {
    render(<AnalyzePanel />);
    const quick = screen.getByText(/Quick update/);
    const scope = screen.getByText("Scope");
    const start = screen.getByRole("button", { name: "Start" });
    const before = (a: Node, b: Node) =>
      Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(before(quick, scope)).toBe(true);
    expect(before(quick, start)).toBe(true);
  });
});

describe("Analyze host height (PR40 M3)", () => {
  it("uses an unlayered data-tall rule so the taller Analyze cap actually applies", () => {
    const css = readFileSync(join(here, "..", "..", "index.css"), "utf8");
    expect(css).toMatch(/\.dc-anchored-menu\[data-tall="true"\]\s*\{[^}]*max-height:\s*min\(90vh,\s*40rem\)/);
    const toolbar = readFileSync(join(here, "..", "shell", "ToolBar.tsx"), "utf8");
    expect(toolbar).toMatch(/data-tall=\{moreToolsSection === "analyze"/);
    // The old Tailwind utility lost to the unlayered rule; it must not come back.
    expect(toolbar).not.toContain("max-h-[min(85vh,36rem)]");
  });
});
