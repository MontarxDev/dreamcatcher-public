/** @vitest-environment happy-dom */
/**
 * Journey rec #6: AI replies in Chat and History cards render markdown (bold,
 * italic, lists) instead of showing raw ** marks — and never inject HTML.
 */
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { HistoryCard } from "@/domain/history/types";
import { useChatStore } from "@/stores/chatStore";
import { useHistoryStore } from "@/stores/historyStore";

vi.mock("@/lib/editorRegistry", () => ({
  clearRewritePreview: () => undefined,
  copyText: async () => undefined,
  getEditorRangeText: () => null,
  findUniqueSnippetRange: () => null,
  resolveHistoryAnchor: () => ({ ok: false, reason: "missing" }),
  insertAfterRange: () => true,
  insertImageIntoEditor: () => true,
  insertIntoEditor: () => true,
  isRewritePreviewActive: () => false,
  previewRewriteInEditor: () => true,
  replaceRangeInEditor: () => true,
}));

import { ChatPanel } from "@/components/sidebar-right/ChatPanel";
import { HistoryCardView } from "@/components/sidebar-right/HistoryCardView";

const CRITIQUE =
  "Here is feedback:\n\n1. **Pacing:** the middle drags.\n2. **Voice:** *strong* throughout.\n\n- keep the lamp\n- cut the fog";

const card = (over: Partial<HistoryCard>): HistoryCard =>
  ({
    id: "c1",
    projectId: "p1",
    tool: "feedback",
    label: "Feedback",
    promptSummary: "",
    content: CRITIQUE,
    status: "complete",
    chiclets: [],
    removedChicletIds: [],
    createdAt: new Date().toISOString(),
    ...over,
  }) as HistoryCard;

afterEach(() => {
  cleanup();
  useHistoryStore.setState({ cards: [], activeAbort: null });
  useChatStore.setState({ threads: [], activeThreadId: null } as never);
});

describe("History card renders markdown", () => {
  it("bold / italic / lists become elements, no raw **", () => {
    const c = card({});
    useHistoryStore.setState({ cards: [c], activeAbort: null });
    const { container } = render(<HistoryCardView card={c} />);
    expect(container.textContent).not.toContain("**");
    expect(container.querySelectorAll("ol > li")).toHaveLength(2);
    expect(container.querySelectorAll("ul > li")).toHaveLength(2);
    expect(container.querySelector("li strong")?.textContent).toBe("Pacing:");
    expect(container.querySelector("li em")?.textContent).toBe("strong");
  });

  it("a streaming (pending) card renders markdown too", () => {
    const c = card({ status: "pending", content: "so far **bold" + " done**" });
    useHistoryStore.setState({ cards: [c], activeAbort: null });
    const { container } = render(<HistoryCardView card={c} />);
    expect(container.querySelector("strong")?.textContent).toBe("bold done");
  });

  it("HTML in a card is shown as text, never injected", () => {
    const c = card({ content: '<img src=x onerror="alert(1)"> **ok** <script>1</script>' });
    useHistoryStore.setState({ cards: [c], activeAbort: null });
    const { container } = render(<HistoryCardView card={c} />);
    expect(container.querySelector("img")).toBeNull();
    expect(container.querySelector("script")).toBeNull();
    expect(container.textContent).toContain('<img src=x onerror="alert(1)">');
  });
});

describe("Chat renders markdown", () => {
  const seed = (assistant: string) => {
    const st = useChatStore.getState();
    const id = st.ensureThread(null);
    st.addMessage(id, "user", "**not rendered** (my own text stays literal)");
    st.addMessage(id, "assistant", assistant);
  };

  it("assistant bold/italic/lists render; the user's own text stays literal", () => {
    seed(CRITIQUE);
    const { container } = render(<ChatPanel />);
    expect(container.querySelectorAll("ol > li")).toHaveLength(2);
    expect(container.querySelector("li strong")?.textContent).toBe("Pacing:");
    expect(container.textContent).toContain("**not rendered**");
    expect(container.textContent).not.toMatch(/\*\*Pacing/);
  });

  it("HTML in an assistant reply is shown as text", () => {
    seed('<img src=x onerror="alert(1)"> hello');
    const { container } = render(<ChatPanel />);
    expect(container.querySelector("img")).toBeNull();
    expect(container.textContent).toContain("<img src=x");
  });
});
