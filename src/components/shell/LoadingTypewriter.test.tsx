/** @vitest-environment happy-dom */
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  LOADING_TYPEWRITER_DEFAULT_LABEL,
  LOADING_TYPEWRITER_DOT_STEPS,
  LoadingTypewriter,
  typewriterFrame,
} from "@/components/shell/LoadingTypewriter";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe("typewriterFrame", () => {
  it("default label is Writing…", () => {
    expect(LOADING_TYPEWRITER_DEFAULT_LABEL).toBe("Writing…");
  });

  it("cycles ASCII dots 0..DOT_STEPS-1", () => {
    expect(LOADING_TYPEWRITER_DOT_STEPS).toBe(4);
    expect(typewriterFrame("Writing", 0)).toBe("Writing");
    expect(typewriterFrame("Writing", 1)).toBe("Writing.");
    expect(typewriterFrame("Writing", 2)).toBe("Writing..");
    expect(typewriterFrame("Writing", 3)).toBe("Writing...");
  });

  it("wraps step modulo DOT_STEPS and handles negative steps", () => {
    expect(typewriterFrame("Hi", 4)).toBe("Hi");
    expect(typewriterFrame("Hi", 5)).toBe("Hi.");
    expect(typewriterFrame("Hi", -1)).toBe("Hi...");
  });

  it("supports action-specific labels (e.g. Imagining)", () => {
    expect(typewriterFrame("Imagining", 2)).toBe("Imagining..");
  });
});

describe("LoadingTypewriter", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  it("renders the shared Writing… thinking state", () => {
    render(<LoadingTypewriter />);
    expect(screen.getByRole("status").textContent).toContain("Writing…");
  });

  it("keeps an action-specific verb and adds the ellipsis", () => {
    render(<LoadingTypewriter label="Imagining" />);
    expect(screen.getByRole("status").textContent).toContain("Imagining…");
  });

  it("does not cycle dots on an interval", () => {
    render(<LoadingTypewriter label="Writing…" />);
    expect(screen.getByRole("status").textContent).toContain("Writing…");
    act(() => {
      vi.advanceTimersByTime(420);
    });
    expect(screen.getByRole("status").textContent).toContain("Writing…");
    expect(screen.queryByText(/^Writing\.$/)).toBeNull();
  });
});
