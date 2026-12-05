/** @vitest-environment happy-dom */
/**
 * Journey rec #5: after "Use" the result must not hide behind the modal. The modal
 * closes and the History tab (where the result card appears) is shown.
 */
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const run = vi.hoisted(() => ({ fn: vi.fn(async (_id: string) => "ok") }));
vi.mock("@/domain/tools/runStoryTools", () => ({ runStoryTool: (id: string) => run.fn(id) }));
vi.mock("@/ai/canUseAi", () => ({
  useCanUseAi: () => true,
  aiOfflineHint: () => "offline",
}));

import { StoryToolsPanel } from "@/components/storyTools/StoryToolsPanel";
import { useShellStore } from "@/stores/shellStore";
import { useStoryToolsStore } from "@/stores/storyToolsStore";
import { useToastStore } from "@/stores/toastStore";

beforeEach(() => {
  run.fn.mockClear();
  run.fn.mockImplementation(async () => "ok");
  useToastStore.setState({ toasts: [] });
  useStoryToolsStore.setState({ panelOpen: true });
  useShellStore.setState({ rightSidebarTab: "chat", rightSidebarCollapsed: true } as never);
});
afterEach(() => cleanup());

const firstUse = () => within(screen.getAllByRole("article")[0]!).getByRole("button", { name: "Use" });

describe("Story Tools → Use", () => {
  it("closes the modal, starts the tool, and shows History (expanded) so the result is visible", async () => {
    render(<StoryToolsPanel />);
    await act(async () => {
      fireEvent.click(firstUse());
    });
    expect(run.fn).toHaveBeenCalledTimes(1);
    expect(useStoryToolsStore.getState().panelOpen).toBe(false);
    expect(screen.queryByText("Story Tools")).toBeNull();
    expect(useShellStore.getState().rightSidebarTab).toBe("history");
    expect(useShellStore.getState().rightSidebarCollapsed).toBe(false);
  });

  it("tells you where the result is with a toast (never silent)", async () => {
    render(<StoryToolsPanel />);
    await act(async () => {
      fireEvent.click(firstUse());
    });
    const msgs = useToastStore.getState().toasts.map((t) => t.message);
    expect(msgs.some((m) => /History/.test(m))).toBe(true);
  });

  it("a tool that fails to start is reported in a toast (the modal is already closed)", async () => {
    run.fn.mockRejectedValueOnce(new Error("No text to work on"));
    render(<StoryToolsPanel />);
    await act(async () => {
      fireEvent.click(firstUse());
    });
    const t = useToastStore.getState().toasts.find((x) => x.kind === "error");
    expect(t?.message).toMatch(/No text to work on/);
  });
});
