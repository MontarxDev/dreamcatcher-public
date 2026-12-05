/** @vitest-environment happy-dom */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { AiProgress, parseStepProgress } from "@/components/ui/AiProgress";

afterEach(cleanup);

describe("parseStepProgress", () => {
  it("reads the step counts the AI jobs report", () => {
    expect(parseStepProgress("Analyze Story • Pass A 5/9 · Crown Jewel")).toEqual({ done: 5, total: 9 });
    expect(parseStepProgress("Cleaning chapter 2 of 7…")).toEqual({ done: 2, total: 7 });
    expect(parseStepProgress("Rewriting…")).toBeNull();
    expect(parseStepProgress("12/3")).toBeNull();
  });
});

describe("AiProgress", () => {
  it("is a determinate bar when the label carries a step count (5 of 9 is not 'stuck')", () => {
    render(<AiProgress label="Pass A 5/9" />);
    const bar = screen.getByRole("progressbar");
    expect(bar.getAttribute("aria-valuenow")).toBe("50");
    expect(screen.getByTestId("ai-progress-detail").textContent).toContain("Step 5 of 9");
  });

  it("uses an explicit fraction", () => {
    render(<AiProgress label="Importing" fraction={0.25} />);
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBe("25");
  });

  it("shows a moving bar and elapsed time when there is no step count", () => {
    render(<AiProgress label="Rewriting…" startedAt={Date.now() - 12_000} />);
    expect(screen.getByRole("progressbar").getAttribute("aria-valuenow")).toBeNull();
    expect(screen.getByTestId("ai-progress-detail").textContent).toMatch(/Working · 1[12] s/);
  });
});
