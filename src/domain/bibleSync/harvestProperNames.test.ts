import { describe, expect, it } from "vitest";
import {
  harvestProperNames,
  formatUnlistedNamesLine,
} from "@/domain/bibleSync/harvestProperNames";

describe("harvestProperNames", () => {
  it("excludes names already in Bible set", () => {
    const text = "Mara and Kael entered Rivermark before dawn.";
    const known = new Set(["mara", "kael"]);
    const found = harvestProperNames(text, known, { max: 8 });
    const names = found.map((c) => c.name.toLowerCase());
    expect(names).not.toContain("mara");
    expect(names).not.toContain("kael");
    expect(names).toContain("rivermark");
  });

  it("caps results", () => {
    const text =
      "Ada Bea Cyd Dee Eve Fay Gus Hal Ian Joy Kim Leo Max Ned Ola Pip";
    const found = harvestProperNames(text, new Set(), { max: 5 });
    expect(found.length).toBeLessThanOrEqual(5);
  });

  it("formatUnlistedNamesLine is unstructured list", () => {
    const line = formatUnlistedNamesLine([
      { name: "Rivermark", kind: "location" },
    ]);
    expect(line).toMatch(/Names seen nearby/);
    expect(line).toContain("Rivermark");
  });
});

import {
  harvestNameEvidence,
  isSentenceInitial,
  knownNamesFromBible,
} from "@/domain/bibleSync/harvestProperNames";

describe("harvestNameEvidence (N-C1 / N-I1)", () => {
  const names = (text: string, known: string[] = []) =>
    harvestNameEvidence(text, new Set(known)).map((e) => e.name);

  it("keeps hyphenated and apostrophe names whole", () => {
    expect(
      names("Then Mary-Jane met O'Brien and O’Neill near the well."),
    ).toEqual(["Mary-Jane", "O'Brien", "O’Neill"]);
    expect(names("She saw McAllister and D'Artagnan.")).toEqual([
      "McAllister",
      "D'Artagnan",
    ]);
  });

  it("drops possessives / contractions and never splits Mary-Jane into Mary / Jane", () => {
    expect(names("She took Pip's knife. She said Pip'll come.")).toEqual(["Pip"]);
    const got = names("She met Mary-Jane twice; Mary-Jane smiled.");
    expect(got).toEqual(["Mary-Jane"]);
  });

  it("rereview probe: no Mara/Voss fragments beyond evidence, no Mary/Jane/Brien/Suddenly", () => {
    const known = knownNamesFromBible({
      characters: [
        { name: "Mara Voss" },
        { name: "Mary-Jane" },
        { name: "O'Brien" },
      ],
      world: { locations: [] },
    });
    const ev = harvestNameEvidence(
      "Mara drew her blade. Suddenly, Voss laughed. Mary-Jane took the key from O’Brien…",
      known,
    );
    // PR40 M1: sentence-initial-only "Mara" (no speech verb / possessive
    // after it) is no longer a candidate at all.
    expect(ev.map((e) => e.name)).toEqual(["Voss"]);
    expect(ev[0]).toMatchObject({ total: 1, nonInitial: 1 });
  });

  it("strips sentence-starter stop words and skips months/days/time words", () => {
    expect(
      names(
        "Suddenly the door opened. Later Mara ran. Nothing moved. Someone laughed. " +
          "Everyone, Maybe, Perhaps, Meanwhile, Tomorrow, Yesterday. " +
          "They met in March on Monday and left in December.",
      ),
    ).toEqual(["Mara"]);
  });

  it("drops a lone God but keeps multi-word names containing it", () => {
    expect(names("She prayed. God help us, said the God Emperor.")).toEqual([
      "God Emperor",
    ]);
  });

  it("counts non-sentence-initial occurrences", () => {
    const ev = harvestNameEvidence(
      'Pip ran. Mara saw Pip. "Run," Pip said. "Stop!" Pip froze.\nPip sat.',
      new Set(["mara"]),
    );
    expect(ev.find((e) => e.name === "Pip")).toMatchObject({
      total: 5,
      nonInitial: 2,
    });
    // Dialogue word after an opening quote: sentence-initial only, no name
    // cue → not a candidate (PR40 M1).
    expect(ev.find((e) => e.name === "Run")).toBeUndefined();
  });

  it("classifies location only when every mention follows a place preposition", () => {
    const ev = harvestNameEvidence(
      "They rode toward Rivermark. A gift from Pip. Pip smiled at them.",
      new Set(),
    );
    expect(ev.find((e) => e.name === "Rivermark")).toMatchObject({
      kind: "location",
      preposition: "toward",
    });
    expect(ev.find((e) => e.name === "Pip")?.kind).toBe("character");
  });

  it("isSentenceInitial", () => {
    const t = 'Pip ran. saw Pip "Run," Pip said "Go!" Pip\nPip';
    const at = (n: number) => {
      let idx = -1;
      for (let i = 0; i < n; i += 1) idx = t.indexOf("Pip", idx + 1);
      return isSentenceInitial(t, idx);
    };
    expect([1, 2, 3, 4, 5].map(at)).toEqual([true, false, false, true, true]);
  });

  it("folds curly apostrophes and accents against known names", () => {
    expect(names("They met O’Brien and Zoe there.", ["o'brien", "zoë"])).toEqual(
      [],
    );
  });

  it("chips harvest skips fragments of known multi-word names", () => {
    const found = harvestProperNames(
      "Later that day Voss and Mara met Kael.",
      new Set(["mara voss"]),
    );
    expect(found.map((c) => c.name)).toEqual(["Kael"]);
  });
});

describe("harvestNameEvidence round 3 (N2-I1, N2-I2, N2-I3)", () => {
  const names = (text: string, known: string[] = [], skipFragments = false) =>
    harvestNameEvidence(text, new Set(known), { skipFragments }).map((e) => e.name);

  it("has no 12-name pre-gate cap by default", () => {
    const list = Array.from({ length: 20 }, (_, i) => `Zed${String.fromCharCode(97 + i)}x`);
    const text = list.map((n) => `She met ${n} there.`).join(" ");
    expect(names(text)).toHaveLength(20);
  });

  it("known-name fragments never consume slots under a cap (checked once per name)", () => {
    const found = harvestProperNames(
      "She saw Mara, then Mara, then Voss and Mara again. Later Kael came.",
      new Set(["mara voss"]),
      { max: 1 },
    );
    expect(found.map((c) => c.name)).toEqual(["Kael"]);
  });

  it("keeps name-like stop words mid-sentence before another capitalized word", () => {
    expect(names("She sailed with Will Turner and met May Parker.")).toEqual([
      "Will Turner",
      "May Parker",
    ]);
    // Sentence-initial "Will" is trimmed, and the fragment folds into the full name.
    const ev = harvestNameEvidence(
      "Will Turner came. The crew feared Will Turner.",
      new Set(),
    );
    expect(ev.map((e) => e.name)).toEqual(["Will Turner"]);
    expect(ev[0]).toMatchObject({ total: 2 });
    // Alone they are still stop words.
    expect(names("She will go. It may rain in May.")).toEqual([]);
  });

  it("keeps honorifics in the name as written (title hint set) and never harvests them alone", () => {
    const ev = harvestNameEvidence(
      "She waved at Mrs. Hale. Later she thanked Mrs. Hale. Mrs Hale smiled. Prof. Lind and Sgt. Rook left.",
      new Set(),
    );
    // Unified title rule: the name keeps the honorific as first written.
    expect(ev.map((e) => e.name)).toEqual(["Mrs. Hale", "Prof. Lind", "Sgt. Rook"]);
    expect(ev[0]).toMatchObject({ total: 3, nonInitial: 3, title: "Mrs." });
    expect(ev[1]).toMatchObject({ title: "Prof." });
    expect(names("Mr. Dr. Mrs. Ms. Prof. Sgt. Capt. Lt. Col. Rev.")).toEqual([]);
  });

  it("keeps St./Mt. place prefixes as part of the name", () => {
    expect(names("They sailed to St. Petersburg and climbed Mt. Doom.")).toEqual([
      "St. Petersburg",
      "Mt. Doom",
    ]);
  });

  it("skips holidays and languages/demonyms (whole run)", () => {
    expect(
      names(
        "They spent Christmas there; on Christmas Eve she spoke French, some German and English. " +
          "Easter Sunday came. The French Quarter was loud.",
      ),
      // Follow-up: multi-word demonym runs are judged whole; "Quarter" is a place head.
    ).toEqual(["French Quarter"]);
  });

  it("skips holiday phrases but keeps the same word as a real name", () => {
    expect(
      names(
        "After New Year she left. On New Year's Eve they sang. On Good Friday they fasted. " +
          "St. Patrick's Day came, then Valentine's Day.",
      ),
    ).toEqual([]);
    expect(names("She met Valentine and later thanked Valentine.")).toEqual(["Valentine"]);
  });

  it("skips new sentence-opening prepositions / number words", () => {
    expect(
      names("Inside it was warm. Behind the wall dogs barked. Three crows watched. Without warning it rained."),
    ).toEqual([]);
  });

  it("isSentenceInitial: a dot after an honorific is not a sentence end", () => {
    const t = "She saw Mrs. Hale. Hale ran.";
    expect(isSentenceInitial(t, t.indexOf("Hale"))).toBe(false);
    expect(isSentenceInitial(t, t.lastIndexOf("Hale"))).toBe(true);
  });

  it("with skipFragments, fragments of known names are recognized as known", () => {
    expect(names("She rode with Mara and Voss.", ["mara voss"], true)).toEqual([]);
  });
});

describe("harvestNameEvidence round 4 (N3-I1)", () => {
  const ev = (text: string) =>
    harvestNameEvidence(text, new Set(), { skipFragments: true }).map(
      (e) => `${e.name}:${e.kind}:${e.total}`,
    );

  it("never folds a person into a place-headed or prepositional name", () => {
    expect(ev("She met Tobias there. She hugged Tobias at Tobias Mill.")).toEqual([
      "Tobias:character:2",
      "Tobias Mill:location:1",
    ]);
    expect(ev("She waited for Victoria and walked to Victoria Station.")).toEqual([
      "Victoria:character:1",
      "Victoria Station:location:1",
    ]);
    // Prepositional-only superset without a place head word: no fold either.
    expect(ev("She saw Aldo there. She met Aldo and rode toward Aldo Crossing.")).toEqual([
      "Aldo:character:2",
      "Aldo Crossing:location:1",
    ]);
    // A superset with any broader place-preposition hit is not a fold target.
    expect(ev("She met Kit there and Kit again. They went through Kit Varga.")).toEqual([
      "Kit:character:2",
      "Kit Varga:character:1",
    ]);
  });

  it("still folds character into character", () => {
    expect(ev("She met Tom Crane. She thanked Crane and Tom Crane.")).toEqual([
      "Tom Crane:character:3",
    ]);
  });
});

describe("harvest: sentence-initial common words (PR40 M1)", () => {
  const names = (t: string) =>
    harvestProperNames(t, new Set(), { max: 10 }).map((c) => c.name);

  it("never offers sentence-start adverbs/determiners such as Much / Twice", () => {
    expect(names("She waited. Much later the truck died. The end came.")).not.toContain("Much");
    expect(names("She waited. Twice she checked the wire. The end came.")).not.toContain("Twice");
    for (const w of ["Thrice", "Somehow", "Slowly", "Any", "Enough", "Hours", "Quite"]) {
      expect(names(`She waited. ${w} the lamp hissed. The end came.`), w).not.toContain(w);
    }
  });

  it("drops a single word that only ever appears sentence-initially with no name cue", () => {
    expect(names("Halloran watched the road. The truck died.")).not.toContain("Halloran");
    expect(names("Brightly the sun rose. Brightly it set.")).not.toContain("Brightly");
  });

  it("keeps a sentence-initial single word followed by a speech verb", () => {
    expect(names("Halloran said nothing. The truck died.")).toContain("Halloran");
    expect(names("The truck died. “Go,” she said. Halloran whispered back.")).toContain("Halloran");
  });

  it("keeps a sentence-initial single word followed by a possessive", () => {
    expect(names("Halloran's truck died at the dock.")).toContain("Halloran");
    expect(names("Halloran’s truck died at the dock.")).toContain("Halloran");
  });

  it("keeps a sentence-initial single word that also appears capitalized mid-sentence", () => {
    expect(names("Halloran waited. Later she saw Halloran again.")).toContain("Halloran");
  });

  it("still keeps sentence-initial multi-word names and mid-sentence names", () => {
    expect(names("Orrin Vale watched the reeds.")).toContain("Orrin Vale");
    expect(names("The truck died and old Halloran spat.")).toContain("Halloran");
  });

  it("evidence-level: the cue rule applies to harvestNameEvidence too", () => {
    const ev = harvestNameEvidence("Much later it rained. Pip said no. Twice more.", new Set());
    const got = ev.map((e) => e.name);
    expect(got).not.toContain("Much");
    expect(got).not.toContain("Twice");
    expect(got).toContain("Pip");
  });
});
