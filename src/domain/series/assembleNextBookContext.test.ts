import { describe, expect, it } from "vitest";
import {
  emptyStoryBibleData,
  newEmptyCharacter,
} from "@/domain/bible/types";
import { createEmptySeries } from "@/domain/series/types";
import {
  assembleNextBookContext,
  DEFAULT_NEXT_BOOK_BIBLE_CHARS_TOTAL,
  DEFAULT_NEXT_BOOK_CODEX_CHARS,
  formatLightBibleSnippet,
  perBookBibleCharBudget,
} from "@/domain/series/assembleNextBookContext";

describe("assembleNextBookContext", () => {
  it("returns empty members when series has none", () => {
    const series = createEmptySeries("Empty Arc");
    const ctx = assembleNextBookContext({
      series,
      projectNameById: {},
    });
    expect(ctx.seriesId).toBe(series.id);
    expect(ctx.seriesName).toBe("Empty Arc");
    expect(ctx.members).toEqual([]);
    expect(ctx.codexSnippet).toBe("");
  });

  it("orders members by memberProjectIds", () => {
    const series = createEmptySeries("Powers", {
      memberProjectIds: ["c", "a", "b"],
    });
    series.bookSynopses = {
      a: "Walks through time",
      b: "Jumps locations",
      c: "Sees all possibilities",
    };
    const ctx = assembleNextBookContext({
      series,
      projectNameById: {
        a: "Book A",
        b: "Book B",
        c: "Book C",
      },
    });
    expect(ctx.members.map((m) => m.projectId)).toEqual(["c", "a", "b"]);
    expect(ctx.members.map((m) => m.title)).toEqual([
      "Book C",
      "Book A",
      "Book B",
    ]);
    expect(ctx.members.map((m) => m.synopsis)).toEqual([
      "Sees all possibilities",
      "Walks through time",
      "Jumps locations",
    ]);
    expect(ctx.members.every((m) => m.bibleSnippet === "")).toBe(true);
  });

  it("falls back synopsis: bookSynopses → blurb → empty", () => {
    const series = createEmptySeries("Fallback", {
      memberProjectIds: ["with-syn", "with-blurb", "title-only"],
    });
    series.bookSynopses = { "with-syn": "  Real synopsis  " };
    const ctx = assembleNextBookContext({
      series,
      projectNameById: {
        "with-syn": "Syn Book",
        "with-blurb": "Blurb Book",
        "title-only": "Title Book",
      },
      projectBlurbById: {
        "with-syn": "ignored blurb",
        "with-blurb": "Short blurb",
      },
    });
    expect(ctx.members[0]!.synopsis).toBe("Real synopsis");
    expect(ctx.members[1]!.synopsis).toBe("Short blurb");
    expect(ctx.members[2]!.synopsis).toBe("");
    expect(ctx.members[2]!.title).toBe("Title Book");
  });

  it("uses project id slice when name missing", () => {
    const series = createEmptySeries("Nameless", {
      memberProjectIds: ["abcdefghij"],
    });
    const ctx = assembleNextBookContext({
      series,
      projectNameById: {},
    });
    expect(ctx.members[0]!.title).toBe("abcdefgh");
  });

  it("truncates Codex snippet under cap", () => {
    const series = createEmptySeries("Worldy", {
      memberProjectIds: ["p1"],
    });
    series.codex.characters = [
      newEmptyCharacter({
        name: "Hero",
        role: "Protagonist",
        personality: "brave",
      }),
    ];
    series.codex.world.locations = [
      { id: "l1", name: "Capital", notes: "big city" },
    ];
    series.codex.world.magicRules = "Magic costs blood. ".repeat(80);
    series.codex.world.timeline = "Year 1 … Year 99. ".repeat(40);

    const ctx = assembleNextBookContext({
      series,
      projectNameById: { p1: "Book 1" },
      maxCodexChars: 200,
    });
    expect(ctx.codexSnippet.length).toBeLessThanOrEqual(200);
    expect(ctx.codexSnippet).toContain("Hero");
  });

  it("exposes default Codex char budget", () => {
    expect(DEFAULT_NEXT_BOOK_CODEX_CHARS).toBeGreaterThan(200);
  });

  it("attaches capped Story Bible snippets for each member", () => {
    const series = createEmptySeries("Arc", {
      memberProjectIds: ["p1", "p2"],
    });
    const b1 = emptyStoryBibleData();
    b1.characters = [
      newEmptyCharacter({
        name: "Mira",
        role: "Protagonist",
        personality: "curious",
      }),
    ];
    b1.world.locations = [{ id: "l1", name: "Harbor", notes: "foggy" }];
    b1.world.magicRules = "Tide magic only at dusk.";
    b1.keyDetails = "Tone: lyrical noir";

    const b2 = emptyStoryBibleData();
    b2.characters = [
      newEmptyCharacter({
        name: "Mira",
        role: "Protagonist",
        personality: "older, weary",
      }),
      newEmptyCharacter({ name: "Kai", role: "Antagonist" }),
    ];
    b2.world.magicRules = "Tide magic; blood costs double.";

    const ctx = assembleNextBookContext({
      series,
      projectNameById: { p1: "Book 1", p2: "Book 2" },
      bibleByProjectId: { p1: b1, p2: b2 },
      maxBibleCharsTotal: 600,
    });

    expect(ctx.members[0]!.bibleSnippet).toContain("Mira");
    expect(ctx.members[0]!.bibleSnippet).toContain("Harbor");
    expect(ctx.members[0]!.bibleSnippet).toContain("Tide magic");
    expect(ctx.members[0]!.bibleSnippet).toContain("lyrical noir");
    expect(ctx.members[1]!.bibleSnippet).toContain("Kai");
    expect(ctx.members[1]!.bibleSnippet).toContain("blood costs");

    const budget = perBookBibleCharBudget(2, 600);
    expect(ctx.members[0]!.bibleSnippet.length).toBeLessThanOrEqual(budget);
    expect(ctx.members[1]!.bibleSnippet.length).toBeLessThanOrEqual(budget);
  });

  it("tolerates empty / missing bibles", () => {
    const series = createEmptySeries("Sparse", {
      memberProjectIds: ["empty", "missing"],
    });
    const ctx = assembleNextBookContext({
      series,
      projectNameById: { empty: "E", missing: "M" },
      bibleByProjectId: { empty: emptyStoryBibleData() },
    });
    expect(ctx.members[0]!.bibleSnippet).toBe("");
    expect(ctx.members[1]!.bibleSnippet).toBe("");
  });

  it("enforces total bible budget fairly across many books", () => {
    const ids = ["a", "b", "c", "d"];
    const series = createEmptySeries("Many", { memberProjectIds: ids });
    const fat = emptyStoryBibleData();
    fat.characters = [
      newEmptyCharacter({
        name: "Hero With A Very Long Name And Longer Personality",
        role: "Protagonist",
        personality: "x".repeat(400),
      }),
    ];
    fat.world.magicRules = "Rule. ".repeat(200);
    fat.keyDetails = "Fact. ".repeat(200);
    const bibleByProjectId = Object.fromEntries(
      ids.map((id) => [id, structuredClone(fat)]),
    );

    const total = 800;
    const ctx = assembleNextBookContext({
      series,
      projectNameById: Object.fromEntries(ids.map((id) => [id, id])),
      bibleByProjectId,
      maxBibleCharsTotal: total,
    });
    const per = perBookBibleCharBudget(ids.length, total);
    for (const m of ctx.members) {
      expect(m.bibleSnippet.length).toBeGreaterThan(0);
      expect(m.bibleSnippet.length).toBeLessThanOrEqual(per);
    }
    const sum = ctx.members.reduce((n, m) => n + m.bibleSnippet.length, 0);
    expect(sum).toBeLessThanOrEqual(total + ids.length); // tiny … slack
  });
});

describe("formatLightBibleSnippet", () => {
  it("returns empty for empty bible", () => {
    expect(formatLightBibleSnippet(emptyStoryBibleData(), 500)).toBe("");
  });

  it("truncates under maxChars", () => {
    const data = emptyStoryBibleData();
    data.world.magicRules = "A".repeat(500);
    const snip = formatLightBibleSnippet(data, 80);
    expect(snip.length).toBeLessThanOrEqual(80);
    expect(snip).toContain("…");
  });
});

describe("perBookBibleCharBudget", () => {
  it("splits total across members and respects max", () => {
    expect(perBookBibleCharBudget(2, 2400)).toBe(1000); // capped
    expect(perBookBibleCharBudget(4, 800)).toBe(200);
    expect(perBookBibleCharBudget(0, 800)).toBe(0);
    expect(DEFAULT_NEXT_BOOK_BIBLE_CHARS_TOTAL).toBeGreaterThan(500);
  });
});
