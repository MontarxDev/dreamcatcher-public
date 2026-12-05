import { describe, expect, it, vi } from "vitest";
import {
  createBookFromNextIdea,
  sanitizeBookTitle,
} from "@/domain/series/createBookFromNextIdea";
import type { SeriesNextBookIdea } from "@/domain/series/runSeriesNextBookBrainstorm";

const idea: SeriesNextBookIdea = {
  title: "The Lie Hearer",
  premise: "Someone who hears every lie as a chord.",
  howItFits: "Ability-of-the-week continues.",
  hook: "Truth tastes metallic.",
};

describe("sanitizeBookTitle", () => {
  it("trims; empty → Untitled book", () => {
    expect(sanitizeBookTitle("  Hello  ")).toBe("Hello");
    expect(sanitizeBookTitle("")).toBe("Untitled book");
    expect(sanitizeBookTitle("   ")).toBe("Untitled book");
  });
});

describe("createBookFromNextIdea", () => {
  it("creates project, adds to series, sets synopsis from premise", async () => {
    const createProject = vi.fn().mockResolvedValue({
      id: "proj-new",
      name: "The Lie Hearer",
    });
    const addProjectToSeries = vi.fn();
    const setBookSynopsis = vi.fn();

    const result = await createBookFromNextIdea(
      { seriesId: "series-1", idea },
      { createProject, addProjectToSeries, setBookSynopsis },
    );

    expect(result.projectId).toBe("proj-new");
    expect(createProject).toHaveBeenCalledWith("The Lie Hearer");
    expect(addProjectToSeries).toHaveBeenCalledWith("series-1", "proj-new");
    expect(setBookSynopsis).toHaveBeenCalledWith(
      "series-1",
      "proj-new",
      idea.premise,
    );
  });

  it("sanitizes empty title before create", async () => {
    const createProject = vi.fn().mockResolvedValue({ id: "p2", name: "Untitled book" });
    const addProjectToSeries = vi.fn();
    const setBookSynopsis = vi.fn();

    await createBookFromNextIdea(
      {
        seriesId: "s",
        idea: { title: "  ", premise: "P", howItFits: "F" },
      },
      { createProject, addProjectToSeries, setBookSynopsis },
    );

    expect(createProject).toHaveBeenCalledWith("Untitled book");
  });
});
