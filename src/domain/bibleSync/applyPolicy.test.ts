import { describe, expect, it } from "vitest";
import {
  classifySyncAction,
  applySafeCreates,
  type SyncAction,
} from "@/domain/bibleSync/applyPolicy";
import { parseSyncName } from "@/domain/bibleSync/names";

const sanitizeSyncName = (raw: string): string | null => {
  const parsed = parseSyncName(raw);
  return parsed.ok ? parsed.name : null;
};
import { emptyStoryBibleData, newEmptyCharacter } from "@/domain/bible/types";

describe("applyPolicy", () => {
  it("auto-creates only supporting character and location", () => {
    expect(
      classifySyncAction({
        type: "create",
        entity: "character",
        role: "Supporting",
        name: "Pip",
      }),
    ).toBe("auto-create");
    expect(
      classifySyncAction({
        type: "create",
        entity: "location",
        name: "Rivermark",
      }),
    ).toBe("auto-create");
    expect(
      classifySyncAction({
        type: "update",
        entity: "character",
        id: "c1",
        patch: {},
      }),
    ).toBe("review");
    expect(
      classifySyncAction({
        type: "create",
        entity: "character",
        role: "Protagonist",
        name: "Mara",
      }),
    ).toBe("review");
    expect(
      classifySyncAction({ type: "other", reason: "ambiguous merge" }),
    ).toBe("review");
  });

  it("applySafeCreates adds supporting names without touching existing notes", () => {
    const base = emptyStoryBibleData();
    base.characters = [
      newEmptyCharacter({
        id: "c1",
        name: "Mara",
        role: "Protagonist",
        personality: "keep me",
      }),
    ];
    const actions: SyncAction[] = [
      {
        type: "create",
        entity: "character",
        role: "Supporting",
        name: "Pip",
        note: "scout",
      },
      {
        type: "create",
        entity: "location",
        name: "Rivermark",
        note: "river town",
      },
      {
        type: "update",
        entity: "character",
        id: "c1",
        patch: { personality: "overwrite" },
      },
    ];
    const { data, addedCharacters, addedLocations, reviewActions } =
      applySafeCreates(base, actions);
    expect(addedCharacters).toBe(1);
    expect(addedLocations).toBe(1);
    expect(data.characters.find((c) => c.name === "Mara")?.personality).toBe(
      "keep me",
    );
    expect(data.characters.some((c) => c.name === "Pip")).toBe(true);
    expect(data.characters.find((c) => c.name === "Pip")?.personality).toBe(
      "scout",
    );
    expect(data.world.locations.some((l) => l.name === "Rivermark")).toBe(true);
    expect(data.world.locations.find((l) => l.name === "Rivermark")?.notes).toBe(
      "river town",
    );
    expect(reviewActions).toHaveLength(1);
    expect(reviewActions[0]?.type).toBe("update");
  });

  it("does not auto-create relationship / world / delete style others", () => {
    expect(
      classifySyncAction({ type: "other", reason: "relationship link" }),
    ).toBe("review");
    expect(
      classifySyncAction({ type: "other", reason: "world rules" }),
    ).toBe("review");
    expect(
      classifySyncAction({ type: "other", reason: "delete character" }),
    ).toBe("review");
  });
});

describe("applySafeCreates collision guard (C2)", () => {
  function baseBible() {
    const base = emptyStoryBibleData();
    base.characters = [
      newEmptyCharacter({
        id: "c1",
        name: "Mara",
        role: "Protagonist",
        aliases: ["The Hawk"],
      }),
    ];
    base.world.locations = [{ id: "l1", name: "Rivermark", notes: "keep" }];
    return base;
  }

  it("skips a create matching an existing character name exactly (PR40 M5: no dup, no review)", () => {
    const { data, addedCharacters, reviewActions, skippedExisting } = applySafeCreates(
      baseBible(),
      [{ type: "create", entity: "character", role: "Supporting", name: "  mara " }],
    );
    expect(addedCharacters).toBe(0);
    expect(data.characters).toHaveLength(1);
    expect(reviewActions).toHaveLength(0);
    expect(skippedExisting).toEqual([{ name: "mara", entity: "character", id: "c1" }]);
  });

  it("skips a create matching an existing alias exactly (PR40 M5)", () => {
    const { addedCharacters, reviewActions, skippedExisting } = applySafeCreates(baseBible(), [
      { type: "create", entity: "character", role: "Supporting", name: "the hawk" },
    ]);
    expect(addedCharacters).toBe(0);
    expect(reviewActions).toHaveLength(0);
    expect(skippedExisting.map((s) => s.id)).toEqual(["c1"]);
  });

  it("routes cross-entity collisions to review", () => {
    const { addedCharacters, addedLocations, reviewActions } = applySafeCreates(
      baseBible(),
      [
        { type: "create", entity: "location", name: "Mara" },
        { type: "create", entity: "character", role: "Supporting", name: "RIVERMARK" },
      ],
    );
    expect(addedCharacters).toBe(0);
    expect(addedLocations).toBe(0);
    expect(reviewActions.map((a) => a.type)).toEqual(["ambiguous", "ambiguous"]);
  });

  it("does not create the same name twice within one batch", () => {
    const { data, addedCharacters, addedLocations, reviewActions } =
      applySafeCreates(baseBible(), [
        { type: "create", entity: "character", role: "Supporting", name: "Pip" },
        { type: "create", entity: "character", role: "Supporting", name: "pip" },
        { type: "create", entity: "location", name: "Pip" },
      ]);
    expect(addedCharacters).toBe(1);
    expect(addedLocations).toBe(0);
    expect(data.characters.filter((c) => c.name.toLowerCase() === "pip")).toHaveLength(1);
    // PR40 M5: the exact same-kind repeat is skipped; the cross-kind "Pip"
    // location still needs a decision.
    expect(reviewActions).toHaveLength(1);
    expect(reviewActions.every((a) => a.type === "ambiguous")).toBe(true);
  });

  it("skips a non-Supporting create for an existing exact name too (PR40 M5)", () => {
    const { reviewActions, skippedExisting } = applySafeCreates(baseBible(), [
      { type: "create", entity: "character", role: "Protagonist", name: "Mara" },
    ]);
    expect(reviewActions).toHaveLength(0);
    expect(skippedExisting).toHaveLength(1);
  });
});

describe("applySafeCreates sanitizing (I1) and missing role (M4)", () => {
  it("collapses notes to one capped line", () => {
    const longNote = `Line one\n\nline two ${"x".repeat(400)}`;
    const { data } = applySafeCreates(emptyStoryBibleData(), [
      { type: "create", entity: "character", role: "Supporting", name: "Pip", note: longNote },
      { type: "create", entity: "location", name: "Rivermark", note: "a\nb\r\nc" },
    ]);
    const pip = data.characters.find((c) => c.name === "Pip");
    expect(pip?.personality).not.toMatch(/\n/);
    expect(pip?.personality.startsWith("Line one line two")).toBe(true);
    expect(pip?.personality.length).toBeLessThanOrEqual(160);
    expect(data.world.locations[0]?.notes).toBe("a b c");
  });

  it("rejects junk / sentence names and over-long names", () => {
    const { data, addedCharacters, addedLocations, reviewActions } =
      applySafeCreates(emptyStoryBibleData(), [
        {
          type: "create",
          entity: "character",
          role: "Supporting",
          name: "He walked into the room and said hello.",
        },
        { type: "create", entity: "character", role: "Supporting", name: "A".repeat(80) },
        { type: "create", entity: "location", name: "**Rivermark**\nmore" },
        { type: "create", entity: "location", name: "12345" },
        { type: "create", entity: "character", role: "Supporting", name: "lowercase guy" },
      ]);
    expect(addedCharacters).toBe(0);
    expect(addedLocations).toBe(1);
    expect(data.world.locations[0]?.name).toBe("Rivermark");
    // N-I2: AI names the filter rejects go to review ("unrecognized name");
    // only letter-less strings ("12345") are dropped outright.
    expect(reviewActions).toHaveLength(3);
    for (const a of reviewActions) {
      expect(a.type).toBe("ambiguous");
      if (a.type !== "ambiguous") continue;
      expect(a.reason).toMatch(/unrecognized name/);
      expect(a.candidate.type === "create" && a.candidate.name.length).toBeLessThanOrEqual(60);
    }
  });

  it("drops rejected names from the local harvest instead of reviewing them", () => {
    const { addedCharacters, reviewActions } = applySafeCreates(
      emptyStoryBibleData(),
      [
        {
          type: "create",
          entity: "character",
          role: "Supporting",
          name: "Suddenly",
          source: "heuristic",
        },
      ],
    );
    expect(addedCharacters).toBe(0);
    expect(reviewActions).toHaveLength(0);
  });

  it("keeps multi-word place names with particles", () => {
    const { addedLocations, data } = applySafeCreates(emptyStoryBibleData(), [
      { type: "create", entity: "location", name: "Tower of the Winds" },
    ]);
    expect(addedLocations).toBe(1);
    expect(data.world.locations[0]?.name).toBe("Tower of the Winds");
  });

  it("sends a character create with missing role to review", () => {
    expect(
      classifySyncAction({ type: "create", entity: "character", role: "", name: "Pip" }),
    ).toBe("review");
    const { addedCharacters, reviewActions } = applySafeCreates(
      emptyStoryBibleData(),
      [{ type: "create", entity: "character", role: "  ", name: "Pip" }],
    );
    expect(addedCharacters).toBe(0);
    expect(reviewActions).toHaveLength(1);
  });
});

function sup(name: string, extra: Partial<SyncAction> = {}): SyncAction {
  return {
    type: "create",
    entity: "character",
    role: "Supporting",
    name,
    ...extra,
  } as SyncAction;
}

describe("applySafeCreates name fragments (N-C1)", () => {
  function probeBible() {
    const base = emptyStoryBibleData();
    base.characters = [
      newEmptyCharacter({ id: "c-mv", name: "Mara Voss", role: "Protagonist" }),
      newEmptyCharacter({ id: "c-mj", name: "Mary-Jane", role: "Supporting" }),
      newEmptyCharacter({ id: "c-ob", name: "O'Brien", role: "Supporting" }),
      newEmptyCharacter({ id: "c-zo", name: "Zoë", role: "Supporting" }),
    ];
    base.world.locations = [
      { id: "l-cot", name: "Castle on the Hill", notes: "" },
    ];
    return base;
  }

  it("routes first-name, surname, hyphen and apostrophe fragments to review", () => {
    const { data, addedCharacters, reviewActions, skippedExisting } = applySafeCreates(
      probeBible(),
      ["Mara", "Voss", "Mary", "Jane", "Brien", "O’Brien", "Zoe", "Mara Voss Jr."].map(
        (n) => sup(n),
      ),
    );
    expect(addedCharacters).toBe(0);
    expect(data.characters).toHaveLength(4);
    // PR40 M5: "O’Brien" and "Zoe" fold to the exact existing names
    // (apostrophe / accent normalization), so they are skipped, not reviewed.
    expect(skippedExisting.map((x) => x.id)).toEqual(["c-ob", "c-zo"]);
    expect(reviewActions).toHaveLength(6);
    const ids = reviewActions.map((a) =>
      a.type === "ambiguous" ? a.matchIds : undefined,
    );
    expect(ids).toEqual([
      ["c-mv"],
      ["c-mv"],
      ["c-mj"],
      ["c-mj"],
      ["c-ob"],
      ["c-mv"],
    ]);
  });

  it("matches location tokens across entities and superset names", () => {
    const { addedCharacters, addedLocations, reviewActions } = applySafeCreates(
      probeBible(),
      [
        { type: "create", entity: "location", name: "The Hill" },
        // No place head word: cross-kind superset still collides.
        { type: "create", entity: "location", name: "Mara Voss Crossing" },
        // Same kind: a character superset still collides.
        sup("Mara Voss Keep"),
      ],
    );
    expect(addedCharacters + addedLocations).toBe(0);
    expect(reviewActions.map((a) => a.type)).toEqual([
      "ambiguous",
      "ambiguous",
      "ambiguous",
    ]);
  });

  it("N3-I1: a place-headed location superset of a character is per-kind (no collision)", () => {
    const { data, addedLocations, reviewActions } = applySafeCreates(probeBible(), [
      { type: "create", entity: "location", name: "Mara Voss Keep" },
    ]);
    expect(addedLocations).toBe(1);
    expect(reviewActions).toHaveLength(0);
    expect(data.world.locations.map((l) => l.name)).toContain("Mara Voss Keep");
  });

  it("N3-I1: a character subset of a place-headed location is per-kind; exact names still collide", () => {
    const base = emptyStoryBibleData();
    base.world.locations = [{ id: "l-vs", name: "Victoria Station", notes: "" }];
    const r = applySafeCreates(base, [
      sup("Victoria"),
      sup("Victoria Station"),
      { type: "create", entity: "location", name: "Victoria" },
    ]);
    expect(r.addedCharacters).toBe(1);
    expect(r.data.characters.map((c) => c.name)).toEqual(["Victoria"]);
    // Exact cross-kind name and the location ⊂ location fragment → review.
    expect(r.reviewActions).toHaveLength(2);
  });

  it("still creates genuinely new names that share no tokens", () => {
    const { addedCharacters, reviewActions } = applySafeCreates(probeBible(), [
      sup("Kael"),
      sup("Marek Stone"),
    ]);
    expect(addedCharacters).toBe(2);
    expect(reviewActions).toHaveLength(0);
  });

  it("treats series Codex names as known (N-M5)", () => {
    const { addedCharacters, reviewActions } = applySafeCreates(
      emptyStoryBibleData(),
      [sup("Kael"), sup("Kael Dorn")],
      {
        knownExtra: [
          {
            characters: [{ id: "series:k1", name: "Kael" }],
            locations: [],
          },
        ],
      },
    );
    expect(addedCharacters).toBe(0);
    expect(
      reviewActions.map((a) => (a.type === "ambiguous" ? a.matchIds : null)),
    ).toEqual([["series:k1"], ["series:k1"]]);
  });

  it("never puts pending: placeholder ids in matchIds (N-M6)", () => {
    const { addedCharacters, reviewActions } = applySafeCreates(
      emptyStoryBibleData(),
      [sup("Kael", { role: "Protagonist" } as Partial<SyncAction>), sup("Kael")],
    );
    expect(addedCharacters).toBe(0);
    expect(reviewActions).toHaveLength(2);
    const second = reviewActions[1]!;
    expect(second.type).toBe("ambiguous");
    if (second.type === "ambiguous") {
      expect(second.matchIds).toEqual([]);
      expect(second.reason).toMatch(/duplicates another proposal/);
    }
    expect(JSON.stringify(reviewActions)).not.toContain("pending:");
  });

  it("holds creates that carry a reviewReason (weak heuristic evidence)", () => {
    const { addedCharacters, reviewActions } = applySafeCreates(
      emptyStoryBibleData(),
      [sup("Pip", { source: "heuristic", reviewReason: "weak evidence" } as Partial<SyncAction>)],
    );
    expect(addedCharacters).toBe(0);
    expect(reviewActions[0]).toMatchObject({
      type: "ambiguous",
      reason: "weak evidence",
    });
    const cand = reviewActions[0]?.type === "ambiguous" ? reviewActions[0].candidate : null;
    expect(cand && "reviewReason" in cand).toBe(false);
  });
});

describe("name filter (N-I2)", () => {
  const accepted = [
    "de la Cruz",
    "Maria de la Cruz",
    "van Helsing",
    "d'Artagnan",
    "Charles d’Artagnan",
    "al-Rashid",
    "Harun al-Rashid",
    "João dos Santos",
    "dos Santos",
    "ibn Battuta",
    "Mohammed bin Salman",
    "Kingston upon Hull",
    "Castle on the Hill",
    "Inn at the Crossroads",
    "Tower of the Winds",
    "John Smith Jr.",
    "Henry Ford II",
    "Louis III",
    "Mary-Jane",
    "O'Brien",
    "Jean-Luc Picard",
    "Zoë",
    "李白",
    "Pip",
    "St. Petersburg",
    "J. R. Hale",
  ];
  it.each(accepted)("accepts %s", (n) => {
    expect(sanitizeSyncName(n)).toBe(n);
  });

  it("normalizes a comma before Jr. and a stray trailing full stop", () => {
    expect(sanitizeSyncName("John Smith, Jr.")).toBe("John Smith Jr.");
    expect(sanitizeSyncName("Pip.")).toBe("Pip");
  });

  it("strips a trailing parenthetical into the note", () => {
    expect(parseSyncName("Mara (the scout)")).toEqual({
      ok: true,
      name: "Mara",
      paren: "the scout",
    });
    const { data } = applySafeCreates(emptyStoryBibleData(), [
      sup("Mara (the scout)", { note: "quiet" } as Partial<SyncAction>),
    ]);
    expect(data.characters[0]?.name).toBe("Mara");
    expect(data.characters[0]?.personality).toBe("quiet — the scout");
  });

  it.each([
    ["He walked into the room and said hello.", false],
    ["lowercase guy", false],
    ["the", false],
    ["Tower of", false],
    ["Suddenly", false],
    ["12345", true],
    ["", true],
  ])("rejects %s (hard=%s)", (n, hard) => {
    const r = parseSyncName(n);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.hard).toBe(hard);
  });

  it("reviews AI names the filter still rejects", () => {
    const { addedCharacters, reviewActions } = applySafeCreates(
      emptyStoryBibleData(),
      [sup("the old scout")],
    );
    expect(addedCharacters).toBe(0);
    expect(reviewActions[0]).toMatchObject({ type: "ambiguous" });
    expect(
      reviewActions[0]?.type === "ambiguous" && reviewActions[0].reason,
    ).toMatch(/unrecognized name/);
  });

  it("auto-creates particle / prefixed names as new cards", () => {
    const { addedCharacters, addedLocations } = applySafeCreates(
      emptyStoryBibleData(),
      [
        sup("de la Cruz"),
        sup("van Helsing"),
        sup("Charles d'Artagnan"),
        sup("Harun al-Rashid"),
        sup("João dos Santos"),
        sup("ibn Battuta"),
        sup("John Smith Jr."),
        { type: "create", entity: "location", name: "Kingston upon Hull" },
        { type: "create", entity: "location", name: "Castle on the Hill" },
      ],
    );
    expect(addedCharacters).toBe(7);
    expect(addedLocations).toBe(2);
  });
});

describe("applySafeCreates round 3 (N2-I2, N2-M1)", () => {
  it("drops a heuristic name that only overlaps another in-batch proposal (fold, no review)", () => {
    const { data, addedCharacters, reviewActions } = applySafeCreates(
      emptyStoryBibleData(),
      [sup("Mara Voss", { source: "ai" } as Partial<SyncAction>), sup("Mara", { source: "heuristic" } as Partial<SyncAction>)],
    );
    expect(addedCharacters).toBe(1);
    expect(data.characters.map((c) => c.name)).toEqual(["Mara Voss"]);
    expect(reviewActions).toHaveLength(0);
  });

  it("an AI name overlapping an in-batch proposal still goes to review", () => {
    const { addedCharacters, reviewActions } = applySafeCreates(
      emptyStoryBibleData(),
      [sup("Mara Voss"), sup("Mara")],
    );
    expect(addedCharacters).toBe(1);
    expect(reviewActions[0]).toMatchObject({ type: "ambiguous" });
  });

  it("ambiguous candidates reserve their name regardless of order", () => {
    const { addedCharacters, reviewActions } = applySafeCreates(
      emptyStoryBibleData(),
      [
        sup("Tobias Crane"),
        {
          type: "ambiguous",
          reason: '"Tobias" role unclear (Supporting vs Protagonist)',
          candidate: sup("Tobias", { role: "Protagonist" } as Partial<SyncAction>),
        },
      ],
    );
    expect(addedCharacters).toBe(0);
    expect(reviewActions).toHaveLength(2);
    expect(reviewActions[0]).toMatchObject({ type: "ambiguous" });
    expect(JSON.stringify(reviewActions)).not.toContain("pending:");
  });
});

describe("applySafeCreates exact existing names (PR40 M5)", () => {
  function bible() {
    const base = emptyStoryBibleData();
    base.characters = [
      newEmptyCharacter({ id: "c-mk", name: "Marisol Keene", role: "Supporting" }),
      newEmptyCharacter({ id: "c-tm", name: "Tina Marlow", role: "Protagonist", aliases: ["Tee"] }),
    ];
    base.world.locations = [{ id: "l-le", name: "Lake Eufaula", notes: "" }];
    return base;
  }

  it("skips an AI create for an exact existing character name (no card, no review)", () => {
    const r = applySafeCreates(bible(), [sup("Marisol Keene", { source: "ai" })]);
    expect(r.addedCharacters).toBe(0);
    expect(r.reviewActions).toEqual([]);
    expect(r.data.characters.filter((c) => c.name === "Marisol Keene")).toHaveLength(1);
    expect(r.skippedExisting).toEqual([
      { name: "Marisol Keene", entity: "character", id: "c-mk" },
    ]);
  });

  it("normalizes case, accents and apostrophes for the exact check", () => {
    const r = applySafeCreates(bible(), [
      sup("marisol  keene"),
      sup("TINA MARLOW", { role: "Antagonist" }),
      sup("Tee"),
      { type: "create", entity: "location", name: "lake eufaula" },
    ]);
    expect(r.addedCharacters + r.addedLocations).toBe(0);
    expect(r.reviewActions).toEqual([]);
    expect(r.skippedExisting.map((s) => s.id)).toEqual(["c-mk", "c-tm", "c-tm", "l-le"]);
  });

  it("skips an exact repeat of a card created earlier in the same batch", () => {
    const r = applySafeCreates(bible(), [sup("Orrin Vale"), sup("orrin vale")]);
    expect(r.addedCharacters).toBe(1);
    expect(r.reviewActions).toEqual([]);
    expect(r.skippedExisting).toHaveLength(1);
  });

  it("still reviews fragments and cross-kind exact names", () => {
    const r = applySafeCreates(bible(), [
      sup("Marisol"),
      { type: "create", entity: "location", name: "Marisol Keene" },
    ]);
    expect(r.skippedExisting).toEqual([]);
    expect(r.reviewActions).toHaveLength(2);
    expect(r.reviewActions.every((a) => a.type === "ambiguous")).toBe(true);
  });

  it("does not skip series Codex exact names (still reviewed)", () => {
    const r = applySafeCreates(emptyStoryBibleData(), [sup("Kael")], {
      knownExtra: [{ characters: [{ id: "series:k1", name: "Kael" }], locations: [] }],
    });
    expect(r.skippedExisting).toEqual([]);
    expect(r.reviewActions).toHaveLength(1);
  });
});
