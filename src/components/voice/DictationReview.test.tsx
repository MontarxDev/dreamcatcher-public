/** @vitest-environment happy-dom */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DictationReviewDialog } from "@/components/voice/DictationReviewDialog";
import { useDictationReviewStore } from "@/stores/dictationReviewStore";
import { useDictationSetAsideStore } from "@/stores/dictationSetAsideStore";

beforeEach(() => {
  localStorage.clear();
  useDictationSetAsideStore.setState({ items: [] });
  useDictationReviewStore.setState({ pending: null, note: null });
});
afterEach(() => cleanup());

function openReview(commit = vi.fn(async () => {}), leaves = false, recheck?: { asked: number; resolved: number; stillUnsure: number; skipped: number; failed: boolean }) {
  useDictationReviewStore.getState().open({
    segments: [
      { id: 1, text: "Elias climbed the stairs.", label: "on", source: "heuristic", keep: true },
      { id: 2, text: "Buy milk and bread.", label: "off", source: "ai", keep: false },
    ],
    plan: { provider: leaves ? "cloud" : "local", leavesComputer: leaves, label: leaves ? "Transcript text (not audio) will be sent to OpenAI (cloud) — it leaves this computer." : "Uses your local model (Ollama: llama3.1) — text stays on this computer." },
    fullText: "Elias climbed the stairs. Buy milk and bread.",
    removedRepeats: [],
    recheck,
    commit,
  });
  return commit;
}

describe("DictationReviewDialog", () => {
  it("renders nothing without a pending review", () => {
    const { container } = render(<DictationReviewDialog />);
    expect(container.textContent).toBe("");
  });

  it("says honestly how many held parts were re-checked one at a time", () => {
    openReview(undefined, false, { asked: 3, resolved: 2, stillUnsure: 1, skipped: 0, failed: false });
    render(<DictationReviewDialog />);
    const note = screen.getByTestId("ramble-recheck").textContent ?? "";
    expect(note).toMatch(/3 unclear parts were re-checked one at a time/);
    expect(note).toMatch(/2 settled/);
    expect(note).toMatch(/1 still unclear/);
  });
  it("notes a stopped or capped recheck and stays silent when none was made", () => {
    openReview(undefined, false, { asked: 8, resolved: 5, stillUnsure: 3, skipped: 4, failed: true });
    const { unmount } = render(<DictationReviewDialog />);
    expect(screen.getByTestId("ramble-recheck").textContent).toMatch(/4 not re-checked/);
    expect(screen.getByTestId("ramble-recheck").textContent).toMatch(/stopped/);
    unmount();
    cleanup();
    useDictationReviewStore.setState({ pending: null });
    openReview(undefined, false, { asked: 0, resolved: 0, stillUnsure: 0, skipped: 0, failed: false });
    render(<DictationReviewDialog />);
    expect(screen.queryByTestId("ramble-recheck")).toBeNull();
  });
  it("shows segments, labels, the honest model line, and per-segment toggles", () => {
    openReview();
    render(<DictationReviewDialog />);
    expect(screen.getByRole("dialog", { name: /review your dictation/i })).toBeTruthy();
    expect(screen.getByText("On topic")).toBeTruthy();
    expect(screen.getByText("Off topic")).toBeTruthy();
    expect(screen.getByTestId("ramble-plan").textContent).toMatch(/stays on this computer/);
    const rows = screen.getByTestId("ramble-segments").querySelectorAll("li");
    expect(rows[0]!.getAttribute("data-keep")).toBe("true");
    expect(rows[1]!.getAttribute("data-keep")).toBe("false");
    const row2 = () => screen.getByTestId("ramble-segments").querySelectorAll("li")[1]!;
    const keep2 = row2().querySelector('button[aria-label^="Keep"]') as HTMLElement;
    const remove2 = row2().querySelector('button[aria-label^="Remove"]') as HTMLElement;
    expect(keep2.getAttribute("aria-pressed")).toBe("false");
    expect(remove2.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(keep2);
    expect(row2().getAttribute("data-keep")).toBe("true");
    fireEvent.click(remove2);
    expect(row2().getAttribute("data-keep")).toBe("false");
  });

  it("highlights off-topic and unsure segments and greys held-out text", () => {
    openReview();
    render(<DictationReviewDialog />);
    const rows = screen.getByTestId("ramble-segments").querySelectorAll("li");
    expect(rows[0]!.getAttribute("data-label")).toBe("on");
    expect(rows[1]!.getAttribute("data-label")).toBe("off");
    expect(rows[1]!.className).toMatch(/dc-ramble-off/);
    expect(rows[0]!.className).not.toMatch(/dc-ramble-off/);
  });

  it("warns plainly when text would leave the computer", () => {
    openReview(vi.fn(), true);
    render(<DictationReviewDialog />);
    expect(screen.getByTestId("ramble-plan").textContent).toMatch(/leaves this computer/);
  });

  it("Insert kept text commits only kept text and sets the rest aside", async () => {
    const commit = openReview();
    render(<DictationReviewDialog />);
    fireEvent.click(screen.getByRole("button", { name: /insert kept text \(1\)/i }));
    await Promise.resolve();
    expect(commit).toHaveBeenCalledWith("Elias climbed the stairs.");
    expect(useDictationSetAsideStore.getState().items.map((i) => i.text)).toEqual(["Buy milk and bread."]);
  });

  it("Escape cancels and saves everything to Set aside", () => {
    const commit = openReview();
    render(<DictationReviewDialog />);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(commit).not.toHaveBeenCalled();
    expect(useDictationSetAsideStore.getState().items).toHaveLength(1);
  });
});
