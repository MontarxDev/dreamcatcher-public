/** @vitest-environment happy-dom */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BibleEntityUnderlineInput } from "@/components/tools/draft/BibleEntityUnderlineInput";

afterEach(() => cleanup());

describe("BibleEntityUnderlineInput", () => {
  it("underlines known entity spans", () => {
    render(
      <BibleEntityUnderlineInput
        value="Ava at Harbor"
        onChange={() => {}}
        entityNames={["Ava", "Harbor"]}
        aria-label="POV"
      />,
    );
    const hits = screen.getAllByTestId("bible-entity-hit");
    expect(hits.map((h) => h.textContent)).toEqual(["Ava", "Harbor"]);
    expect(hits[0].className).toContain("dc-bible-hit");
  });

  it("does not underline mid-word matches", () => {
    render(
      <BibleEntityUnderlineInput
        value="Annabelle"
        onChange={() => {}}
        entityNames={["Anna"]}
        aria-label="Title"
      />,
    );
    expect(screen.queryByTestId("bible-entity-hit")).toBeNull();
  });

  it("calls onChange when typing", () => {
    const onChange = vi.fn();
    render(
      <BibleEntityUnderlineInput
        value="A"
        onChange={onChange}
        entityNames={["Ava"]}
        aria-label="POV"
      />,
    );
    fireEvent.change(screen.getByLabelText("POV"), {
      target: { value: "Ava" },
    });
    expect(onChange).toHaveBeenCalledWith("Ava");
  });

  it("skips underlines when entityNames empty", () => {
    render(
      <BibleEntityUnderlineInput
        value="Ava"
        onChange={() => {}}
        entityNames={[]}
        aria-label="POV"
      />,
    );
    expect(screen.queryByTestId("bible-entity-hit")).toBeNull();
  });
});
