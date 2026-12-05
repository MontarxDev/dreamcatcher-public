/** @vitest-environment happy-dom */
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ToastHost } from "@/components/shell/ToastHost";
import { useToastStore, toast } from "@/stores/toastStore";

beforeEach(() => useToastStore.setState({ toasts: [] }));
afterEach(cleanup);

describe("ToastHost (tester round: readable, noticeable, shows progress)", () => {
  it("info notices are tinted with the accent, never white on white, and flash for attention", () => {
    render(<ToastHost />);
    act(() => void toast("Waiting for your OK to use cloud AI…", "info", { ttlMs: 60000 }));
    const t = screen.getByTestId("toast");
    expect(t.className).toContain("bg-[var(--dc-toast-info-bg)]");
    expect(t.className).toContain("border-[var(--dc-accent-text)]");
    expect(t.className).toContain("dc-toast-flash");
    expect(t.className).not.toMatch(/\bbg-white\b/);
  });

  it("a long AI job shows a real progress bar that updates in place", () => {
    render(<ToastHost />);
    act(() => void toast("Filling the Story Bible — Pass A 2/9", "info", { id: "job", ttlMs: 60000, progress: 0.4 }));
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("40");
    act(() => void toast("Filling the Story Bible — Pass A 5/9", "info", { id: "job", ttlMs: 60000, progress: 0.6 }));
    expect(screen.getAllByTestId("toast")).toHaveLength(1);
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("60");
  });
});
