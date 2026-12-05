/** @vitest-environment happy-dom */
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ChangeDiff, changeSummary } from "@/components/ui/ChangeDiff";

afterEach(cleanup);

const before = "Tom um stood at teh edge.\n\nHis mother watched.";
const after = "Tom stood at the edge.\n\nHis mother watched.";

describe("ChangeDiff (tester: highlight what changed in Before/After)", () => {
  it("marks removed words on the Before side and added words on the After side", () => {
    render(
      <>
        <ChangeDiff before={before} after={after} side="before" />
        <ChangeDiff before={before} after={after} side="after" />
      </>,
    );
    const del = [...screen.getByTestId("change-diff-before").querySelectorAll("del")].map((e) => e.textContent);
    const ins = [...screen.getByTestId("change-diff-after").querySelectorAll("ins")].map((e) => e.textContent);
    expect(del).toEqual(["um", "teh"]);
    expect(ins).toEqual(["the"]);
    // Unchanged paragraph shows on both sides, unmarked.
    expect(screen.getByTestId("change-diff-after").textContent).toContain("His mother watched.");
    expect(screen.getByTestId("change-diff-after").querySelectorAll(".dc-change-ins")).toHaveLength(1);
  });

  it("summarises the size of the change", () => {
    expect(changeSummary(before, after)).toBe("2 words out · 1 in");
    expect(changeSummary("Same.", "Same.")).toBe("No changes");
  });
});

describe("ChangeDiff on a cleanup that touches every paragraph", () => {
  it("pairs paragraphs so only the changed words are marked", () => {
    const b = ["One um two.", "Three teh four.", "Five six."].join("\n\n");
    const a = ["One two.", "Three the four.", "Five six!"].join("\n\n");
    expect(changeSummary(b, a)).toBe("3 words out · 2 in");
  });
});
