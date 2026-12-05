/** @vitest-environment happy-dom */
/**
 * Follow-up to journey rec #5: when "Use" is disabled (AI not ready, or another AI task
 * is running) the reason must be VISIBLE in the modal. A disabled button's title tooltip
 * never shows (pointer-events-none), so a silent grey/dim button looked like a bug.
 */
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const ai = vi.hoisted(() => ({ ready: true }));
vi.mock("@/domain/tools/runStoryTools", () => ({ runStoryTool: vi.fn(async () => "ok") }));
vi.mock("@/ai/canUseAi", () => ({
  useCanUseAi: () => ai.ready,
  aiOfflineHint: () => "Install or start Ollama in Settings → AI.",
}));

import { StoryToolsPanel } from "@/components/storyTools/StoryToolsPanel";
import { useHistoryStore } from "@/stores/historyStore";
import { useStoryToolsStore } from "@/stores/storyToolsStore";

beforeEach(() => {
  ai.ready = true;
  useHistoryStore.setState({ activeAbort: null } as never);
  useStoryToolsStore.setState({ panelOpen: true });
});
afterEach(() => cleanup());

const firstUse = () => within(screen.getAllByRole("article")[0]!).getByRole("button", { name: "Use" });

describe("Story Tools — disabled Use is explained", () => {
  it("ready: Use is enabled and no disabled note is shown", () => {
    render(<StoryToolsPanel />);
    expect((firstUse() as HTMLButtonElement).disabled).toBe(false);
    expect(screen.queryByTestId("story-tools-disabled-note")).toBeNull();
  });

  it("AI not ready: Use is disabled AND a visible note says why and where to fix it", () => {
    ai.ready = false;
    render(<StoryToolsPanel />);
    expect((firstUse() as HTMLButtonElement).disabled).toBe(true);
    const note = screen.getByTestId("story-tools-disabled-note");
    expect(note.textContent).toMatch(/AI isn.t ready/i);
    expect(note.textContent).toMatch(/Settings → AI/);
    expect(note.getAttribute("role")).toBe("status");
  });

  it("another AI task running: Use is disabled AND the note says to wait or cancel", () => {
    useHistoryStore.setState({ activeAbort: new AbortController() } as never);
    render(<StoryToolsPanel />);
    expect((firstUse() as HTMLButtonElement).disabled).toBe(true);
    const note = screen.getByTestId("story-tools-disabled-note");
    expect(note.textContent).toMatch(/another AI task is running/i);
  });
});
