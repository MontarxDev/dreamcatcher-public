/** @vitest-environment happy-dom */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { LookedAtChiclets } from "@/components/bible/LookedAtChiclets";
import type { BibleChiclet } from "@/domain/bible/types";

function chips(n: number): BibleChiclet[] {
  return Array.from({ length: n }, (_, i) => ({
    id: `c${i}`,
    label: `Tag ${i}`,
    kind: "character" as const,
  }));
}

describe("LookedAtChiclets", () => {
  afterEach(() => cleanup());

  it("renders all chips when count is 3 or fewer", () => {
    render(<LookedAtChiclets chiclets={chips(3)} />);
    expect(screen.getByText("Looked at:")).toBeTruthy();
    expect(screen.getByText("Tag 0 ✓")).toBeTruthy();
    expect(screen.getByText("Tag 2 ✓")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Looked at: 3/i })).toBeNull();
  });

  it("collapses to Looked at: N when more than 3, expands on click", () => {
    render(<LookedAtChiclets chiclets={chips(5)} />);
    const summary = screen.getByRole("button", { name: /Looked at: 5/i });
    expect(summary).toBeTruthy();
    expect(screen.queryByText("Tag 0 ✓")).toBeNull();

    fireEvent.click(summary);
    expect(screen.getByText("Tag 0 ✓")).toBeTruthy();
    expect(screen.getByText("Tag 4 ✓")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Collapse/i }));
    expect(screen.getByRole("button", { name: /Looked at: 5/i })).toBeTruthy();
    expect(screen.queryByText("Tag 0 ✓")).toBeNull();
  });
});
