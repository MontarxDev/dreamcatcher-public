import { describe, expect, it } from "vitest";
import {
  assemblePriorBookContinuity,
  PRIOR_BOOK_CHICLET_PREFIX,
} from "@/domain/series/assemblePriorBookContinuity";

describe("assemblePriorBookContinuity", () => {
  it("returns empty for first book or disabled", () => {
    expect(
      assemblePriorBookContinuity({
        memberProjectIds: ["a", "b"],
        currentProjectId: "a",
        bookSynopses: { a: "first", b: "second" },
      }).block,
    ).toBe("");

    expect(
      assemblePriorBookContinuity({
        memberProjectIds: ["a", "b"],
        currentProjectId: "b",
        bookSynopses: { a: "first" },
        enabled: false,
      }).block,
    ).toBe("");
  });

  it("injects prior book synopsis with chiclets", () => {
    const r = assemblePriorBookContinuity({
      memberProjectIds: ["p1", "p2", "p3"],
      currentProjectId: "p3",
      bookSynopses: {
        p1: "Hero finds the sword.",
        p2: "Hero loses the sword.",
        p3: "ignored current",
      },
      projectNames: { p1: "Book 1", p2: "Book 2", p3: "Book 3" },
    });
    expect(r.block).toContain("Prior books");
    expect(r.block).toContain("Hero finds the sword");
    expect(r.block).toContain("Hero loses the sword");
    expect(r.block).not.toContain("ignored current");
    expect(r.chiclets.map((c) => c.kind)).toEqual(["series", "series"]);
    expect(r.chiclets.some((c) => c.id === `${PRIOR_BOOK_CHICLET_PREFIX}book:p1`)).toBe(
      true,
    );
  });

  it("respects word budget (keeps newest prior)", () => {
    const r = assemblePriorBookContinuity({
      memberProjectIds: ["old", "new", "cur"],
      currentProjectId: "cur",
      bookSynopses: {
        old: Array.from({ length: 50 }, () => "old").join(" "),
        new: Array.from({ length: 50 }, () => "new").join(" "),
      },
      projectNames: { old: "Old", new: "New" },
      maxWords: 40,
    });
    expect(r.truncated).toBe(true);
    // Newest prior should appear; total within budget
    expect(r.totalWords).toBeLessThanOrEqual(40);
    expect(r.block).toContain("New");
  });

  it("honors excludeIds on book chiclets", () => {
    const r = assemblePriorBookContinuity({
      memberProjectIds: ["p1", "p2"],
      currentProjectId: "p2",
      bookSynopses: { p1: "Secret lore" },
      excludeIds: [`${PRIOR_BOOK_CHICLET_PREFIX}book:p1`],
    });
    expect(r.block).toBe("");
  });

  it("includes series timeline for prior books", () => {
    const r = assemblePriorBookContinuity({
      memberProjectIds: ["p1", "p2"],
      currentProjectId: "p2",
      bookSynopses: {},
      timeline: [
        {
          id: "t1",
          title: "Founding",
          summary: "city built",
          projectId: "p1",
          sortOrder: 0,
        },
      ],
      projectNames: { p1: "Origins" },
    });
    expect(r.block).toContain("Series timeline");
    expect(r.block).toContain("Founding");
    expect(r.chiclets.some((c) => c.id === `${PRIOR_BOOK_CHICLET_PREFIX}timeline`)).toBe(
      true,
    );
  });
});
