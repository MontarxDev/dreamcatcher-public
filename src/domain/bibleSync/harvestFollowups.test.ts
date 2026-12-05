import { describe, expect, it } from "vitest";
import {
  harvestNameEvidence,
  isSentenceInitial,
} from "@/domain/bibleSync/harvestProperNames";
import { heuristicActionsFromPlain } from "@/domain/bibleSync/chapterSync";
import { NameIndex, nameTokens } from "@/domain/bibleSync/names";
import { applySafeCreates } from "@/domain/bibleSync/applyPolicy";
import { emptyStoryBibleData } from "@/domain/bible/types";

const ev = (text: string, known: string[] = []) =>
  harvestNameEvidence(text, new Set(known), { skipFragments: true }).map(
    (e) => `${e.name}:${e.kind}`,
  );
const names = (text: string, known: string[] = []) =>
  harvestNameEvidence(text, new Set(known), { skipFragments: true }).map((e) => e.name);

describe("followups: demonym / holiday runs are evaluated whole", () => {
  it("keeps 'Dawn French' (person) and 'Irish Sea' (place)", () => {
    expect(ev("She laughed with Dawn French at the party.")).toEqual([
      "Dawn French:character",
    ]);
    expect(ev("They sailed across the Irish Sea at night.")).toEqual([
      "Irish Sea:location",
    ]);
    expect(ev("The French Quarter was loud.")).toEqual(["French Quarter:location"]);
  });

  it("still skips lone demonyms, holiday phrases and demonym + event nouns", () => {
    expect(
      names(
        "She spoke French and some German. On Christmas Eve they sang. Easter Sunday came. " +
          "They studied the French Revolution and the Spanish Empire.",
      ),
    ).toEqual([]);
  });

  it("a holiday word with a place head is a place ('Easter Island')", () => {
    expect(ev("They flew to Easter Island.")).toEqual(["Easter Island:location"]);
  });
});

describe("followups: one rule for honorifics and titles", () => {
  it("keeps leading titles (Captain/King/Chief Inspector) in the name as written, with a title hint", () => {
    const list = harvestNameEvidence(
      "She saluted Captain Reyes. Later Captain Reyes nodded. King Arthur ruled. " +
        "Everyone feared Chief Inspector Morse.",
      new Set(),
    );
    expect(list.map((e) => [e.name, e.title])).toEqual([
      ["Captain Reyes", "Captain"],
      ["King Arthur", "King"],
      ["Chief Inspector Morse", "Chief Inspector"],
    ]);
  });

  it("titles are part of the name only when not leading, or for places", () => {
    expect(names("She read Stephen King all night.")).toEqual(["Stephen King"]);
    expect(ev("They walked down King Street.")).toEqual(["King Street:location"]);
    expect(names("The Captain laughed. The King slept.")).toEqual([]);
  });

  it("a titled card name needs no 'Addressed as' note; a title seen only later is noted", () => {
    const actions = heuristicActionsFromPlain(
      "She saluted Captain Reyes and later thanked Captain Reyes.",
      new Set(),
    );
    expect(actions).toEqual([expect.objectContaining({ name: "Captain Reyes" })]);
    expect((actions[0] as { note?: string }).note).toBeUndefined();
    const later = heuristicActionsFromPlain(
      "Everyone liked Reyes, and she thanked Reyes. Later she saluted Captain Reyes.",
      new Set(),
    );
    expect(later).toEqual([
      expect.objectContaining({ name: "Reyes", note: "Addressed as Captain Reyes" }),
    ]);
  });

  it("matching ignores a leading title either way ('Captain Reyes' ~ 'Reyes')", () => {
    expect([...nameTokens("Captain Reyes")]).toEqual(["reyes"]);
    expect([...nameTokens("Stephen King")]).toEqual(["stephen", "king"]);
    const idx = new NameIndex([
      { characters: [{ id: "c1", name: "Reyes" }], locations: [] },
    ]);
    expect(idx.collisions("Captain Reyes").map((e) => e.id)).toEqual(["c1"]);
    // Known titled name hides the bare surname in the harvester too.
    expect(names("She thanked Reyes and Reyes smiled.", ["captain reyes"])).toEqual([]);
  });
});

describe("followups: St. sentence boundaries", () => {
  it("'St.' after a street name or before a sentence starter ends the sentence", () => {
    const t = "He lived on Baker St. She left. He lived on Baker St. Mara waved.";
    expect(isSentenceInitial(t, t.indexOf("She"))).toBe(true);
    expect(isSentenceInitial(t, t.indexOf("Mara"))).toBe(true);
  });

  it("a double space or newline after 'St.' ends the sentence", () => {
    const t = "They stopped near the old St.  Mara waved.";
    expect(isSentenceInitial(t, t.indexOf("Mara"))).toBe(true);
    const n = "They stopped near the old St.\nMara waved.";
    expect(isSentenceInitial(n, n.indexOf("Mara"))).toBe(true);
  });

  it("a Saint/Mount prefix before a place word does not end the sentence", () => {
    const t = "They sailed to St. Petersburg and climbed Mt. Doom.";
    expect(isSentenceInitial(t, t.indexOf("Petersburg"))).toBe(false);
    expect(isSentenceInitial(t, t.indexOf("Doom"))).toBe(false);
    const s = "Visit St. Louis soon.";
    expect(isSentenceInitial(s, s.indexOf("Louis"))).toBe(false);
  });

  it("harvest: 'Baker St' is a place and the next sentence's name is not glued to it", () => {
    expect(ev("He lived on Baker St. Mara visited him, and Mara stayed.")).toEqual([
      "Baker St:location",
      "Mara:character",
    ]);
  });
});

describe("followups: common-word names in name-like contexts", () => {
  it("accepts Will / May / June / Dawn after said/asked/told, with a possessive, or before a person verb", () => {
    expect(names("Everyone froze, said Will. Will's horse bolted.")).toEqual(["Will"]);
    expect(names("Everyone waited. May nodded slowly.")).toEqual(["May"]);
    expect(names("She told June everything.")).toEqual(["June"]);
    expect(names("She waited for Dawn and then for Dawn again.")).toEqual(["Dawn"]);
  });

  it("modal / month / time uses are not names", () => {
    expect(
      names("Will you come? May I sit? It rained in May. By June it was dry. Dawn broke."),
    ).toEqual([]);
  });

  it("Hope / Grace / Mark at a sentence start count when followed by a person verb", () => {
    const actions = heuristicActionsFromPlain("Hope smiled at the crowd.", new Set());
    expect(actions.map((a) => (a.type === "create" ? a.name : a.type))).toEqual(["Hope"]);
    expect(heuristicActionsFromPlain("Hope faded quickly.", new Set())).toEqual([]);
  });

  it("an AI-proposed common-word name is confirmed by chapter context, else reviewed (never dropped)", () => {
    const data = emptyStoryBibleData();
    const confirmed = applySafeCreates(data, [
      { type: "create", entity: "character", role: "Supporting", name: "Will", source: "ai", nameContext: true },
    ]);
    expect(confirmed.addedCharacters).toBe(1);
    const unconfirmed = applySafeCreates(data, [
      { type: "create", entity: "character", role: "Supporting", name: "Will", source: "ai" },
    ]);
    expect(unconfirmed.addedCharacters).toBe(0);
    expect(unconfirmed.reviewActions).toEqual([
      expect.objectContaining({ type: "ambiguous", reason: expect.stringMatching(/common word/) }),
    ]);
  });
});

describe("followups: N4 minors", () => {
  it("N4-M1: 'to' no longer blocks folding a first name into the full name", () => {
    const list = harvestNameEvidence(
      "She talked to Kit Varga. Kit smiled and Kit waved.",
      new Set(),
    );
    expect(list.map((e) => `${e.name}:${e.kind}:${e.total}`)).toEqual([
      "Kit Varga:character:3",
    ]);
  });

  it("N4-M2: place-word surnames after a first name are people unless a place preposition says otherwise", () => {
    expect(ev("Lois Lane typed while Clark watched Lois Lane.")).toEqual([
      "Lois Lane:character",
      "Clark:character",
    ]);
    expect(ev("Jae Park said hello; later Jae laughed.")).toEqual(["Jae Park:character"]);
    expect(ev("Hyde Park was crowded.")).toEqual(["Hyde Park:location"]);
    expect(ev("They strolled through Jae Park.")).toEqual(["Jae Park:location"]);
  });

  it("N4-M4: offline person 'Victoria' is proposed even when the place 'Victoria Station' is known", () => {
    expect(names("She waited for Victoria and hugged Victoria.", ["victoria station"])).toEqual([
      "Victoria",
    ]);
    // Same-kind fragments stay known.
    expect(names("She rode with Mara.", ["mara voss"])).toEqual([]);
  });

  it("lone generic place nouns are not queued; possessive places stay whole", () => {
    expect(ev("They drank at Jack's Tavern. The Tavern was loud, the Inn quiet.")).toEqual([
      "Jack's Tavern:location",
    ]);
  });
});
