/** @vitest-environment happy-dom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { toast, useToastStore } from "@/stores/toastStore";

describe("toastStore — stable id updates one toast in place", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    useToastStore.setState({ toasts: [] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("same id replaces message/kind instead of stacking", () => {
    toast("Reading file…", "info", { id: "imp", ttlMs: 60000 });
    toast("Found 2 clear chapter markers", "info", { id: "imp", ttlMs: 60000 });
    toast("Pass A 1/2 · Chapter 1", "info", { id: "imp", ttlMs: 60000 });
    toast("Imported “Book” (2 chapters)", "success", { id: "imp", ttlMs: 10000 });
    const { toasts } = useToastStore.getState();
    expect(toasts).toHaveLength(1);
    expect(toasts[0]).toMatchObject({ id: "imp", kind: "success", message: "Imported “Book” (2 chapters)" });
  });

  it("an update resets the TTL (the old timer doesn't dismiss the result)", () => {
    toast("step", "info", { id: "imp", ttlMs: 1000 });
    vi.advanceTimersByTime(900);
    toast("done", "success", { id: "imp", ttlMs: 5000 });
    vi.advanceTimersByTime(200); // first timer would have fired here
    expect(useToastStore.getState().toasts.map((t) => t.message)).toEqual(["done"]);
    vi.advanceTimersByTime(5000);
    expect(useToastStore.getState().toasts).toHaveLength(0);
  });

  it("an error toast stays until it is dismissed", () => {
    toast("Tesseract is installed but could not start", "error");
    vi.advanceTimersByTime(10_000);
    expect(useToastStore.getState().toasts).toHaveLength(1);
    useToastStore.getState().dismiss(useToastStore.getState().toasts[0]!.id);
    expect(useToastStore.getState().toasts).toHaveLength(0);
  });

  it("toasts without an id still stack", () => {
    toast("a");
    toast("b");
    expect(useToastStore.getState().toasts.map((t) => t.message)).toEqual(["a", "b"]);
  });
});
