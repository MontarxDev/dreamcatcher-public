/**
 * Review fix I5: offline junk-name filters (found by running the harvester
 * over a technical PDF and a fiction sample). Offline creates must be
 * genuinely new people; these cut capitalized common nouns, "the X"
 * institutions, organisations, role phrases, languages and -man demonyms.
 */
import { describe, expect, it } from "vitest";
import { harvestNameEvidence } from "@/domain/bibleSync/harvestProperNames";
import { heuristicActionsFromPlain } from "@/domain/bibleSync/chapterSync";

const ev = (text: string) =>
  harvestNameEvidence(text, new Set(), { skipFragments: true }).map((e) => `${e.name}:${e.kind}`);
/** Names past the weak-evidence cut sync and the idle gate apply (one sentence-initial hit). */
const names = (text: string) =>
  harvestNameEvidence(text, new Set(), { skipFragments: true })
    .filter((e) => !(e.total <= 1 && e.nonInitial === 0))
    .map((e) => e.name);

describe("offline junk filters", () => {
  it("a capitalized word the text also uses in lowercase needs a name-like context", () => {
    const doc =
      "Adding Documents\nEach document has a Type Name. The Type Name must match the type name " +
      "of the cabinet. Document Management handles management of every Document.";
    expect(names(doc)).toEqual([]);
    // Real names survive with context even when the word is also common.
    expect(names("She rose from the chair. Rose smiled. Later Rose's brother waved.")).toEqual([
      "Rose",
    ]);
  });

  it("a title word before a common-word heading is not a titled person", () => {
    const doc =
      "Check the version information first. General Version Information\nThe information " +
      "lists the version. See General Version Information for details.";
    expect(names(doc)).toEqual([]);
    // A heading "General Information" must not lend a title to "Version Information".
    const toc =
      "General Information and more\nRequesting Version Information\n" +
      "The version information lists general information.\nGeneral Information\nMore here.";
    expect(names(toc)).toEqual([]);
    // A real titled person is unaffected, also when the surname is a common word.
    expect(names("General Hook frowned. The hook hung there. Later General Hook left.")).toEqual([
      "General Hook",
    ]);
  });

  it("a lone word that always follows 'the' is not a person; a longer one is at most a place", () => {
    expect(names("The Council met. Later the Council voted and the Empire fell. The Senate agreed.")).toEqual(
      [],
    );
    expect(ev("Somewhere beyond the Western Reach, ships burned. Nobody crossed the Western Reach.")).toEqual([
      "Western Reach:location",
    ]);
    // Even with a person verb ("the Senate agreed"): the AI handles "the Hawk" nicknames.
    expect(names("Later the Senate agreed.")).toEqual([]);
  });

  it("organisation names are dropped", () => {
    expect(
      names("Printed by Jack Henry & Associates, Inc. for the bank. Later Acme Corp shipped it."),
    ).toEqual([]);
  });

  it("role phrases, language names and -man demonyms are dropped", () => {
    expect(
      names(
        "Later the Prime Minister called. The Vice President sighed. She studied Ancient Greek " +
          "and Old English. Still, the Englishman drank his tea.",
      ),
    ).toEqual([]);
    // A person whose surname is a demonym is still a person.
    expect(names("She laughed with Dawn French at the party.")).toEqual(["Dawn French"]);
  });

  it("a possessive place keeps its St./Mt. prefix", () => {
    expect(ev("Every Sunday she walked to St. Mary's Church.")).toEqual([
      "St. Mary's Church:location",
    ]);
  });

  it("a technical manual auto-creates no characters offline", () => {
    const manual =
      "Synergy Enterprise Content Management\nRelease 2025.1\n© Jack Henry & Associates, Inc.\n" +
      "The Document Module stores each document. Use the Report Module to find a report. " +
      "The Output Parameters list the output parameters. Each Type Name maps to a type name. " +
      "Contact Management for management approval. The Document Storage keeps document storage.";
    const created = heuristicActionsFromPlain(manual, new Set(), { aiAnswered: false })
      .filter((a) => a.type === "create" && !(a as { reviewReason?: string }).reviewReason)
      .map((a) => (a as { name: string }).name);
    expect(created).toEqual([]);
  });
});
