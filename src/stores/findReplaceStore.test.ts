import { beforeEach, describe, expect, it } from "vitest";
import {
  applyDocumentMatches,
  expandReplacement,
  type FindMatch,
} from "@/domain/findReplace/findReplace";
import {
  findReplaceResultsAreFresh,
  useFindReplaceStore,
} from "@/stores/findReplaceStore";

const sampleMatch = (id = "m1"): FindMatch => ({
  id,
  source: {
    kind: "document",
    documentId: "d1",
    field: "body",
    documentTitle: "Ch1",
  },
  match: { index: 9, length: 5, matchText: "Alice" },
  snippet: "«Alice»",
  selected: true,
});

describe("findReplaceStore stale-results guard", () => {
  beforeEach(() => {
    useFindReplaceStore.setState({
      open: false,
      query: "Alice",
      replacement: "",
      caseSensitive: false,
      wholeWord: false,
      useRegex: false,
      includeBible: true,
      includeTitles: true,
      includeAliases: false,
      resultsAliasTerms: [],
      matches: [],
      searched: false,
      resultsCriteria: null,
      busy: false,
    });
  });

  it("setSearchResults marks searched, stamps criteria, keeps selection", () => {
    const m = sampleMatch();
    useFindReplaceStore.getState().setSearchResults([m]);
    const s = useFindReplaceStore.getState();
    expect(s.searched).toBe(true);
    expect(s.matches).toHaveLength(1);
    expect(s.matches[0]!.selected).toBe(true);
    expect(s.resultsCriteria).toEqual({
      query: "Alice",
      caseSensitive: false,
      wholeWord: false,
      useRegex: false,
      includeBible: true,
      includeTitles: true,
      includeAliases: false,
    });
    expect(findReplaceResultsAreFresh(s)).toBe(true);
  });

  it("setMatches (selection only) does not clear freshness", () => {
    useFindReplaceStore.getState().setSearchResults([sampleMatch()]);
    useFindReplaceStore
      .getState()
      .setMatches(
        useFindReplaceStore.getState().matches.map((m) => ({
          ...m,
          selected: false,
        })),
      );
    const s = useFindReplaceStore.getState();
    expect(s.searched).toBe(true);
    expect(s.resultsCriteria).not.toBeNull();
    expect(s.matches[0]!.selected).toBe(false);
    expect(findReplaceResultsAreFresh(s)).toBe(true);
  });

  it("setQuery clears matches, searched, and resultsCriteria after Find all", () => {
    useFindReplaceStore.getState().setSearchResults([sampleMatch()]);
    useFindReplaceStore.getState().setQuery("A");
    const s = useFindReplaceStore.getState();
    expect(s.query).toBe("A");
    expect(s.searched).toBe(false);
    expect(s.matches).toEqual([]);
    expect(s.resultsCriteria).toBeNull();
    expect(findReplaceResultsAreFresh(s)).toBe(false);
  });

  it("setUseRegex clears matches so Replace cannot use stale hits", () => {
    useFindReplaceStore.getState().setSearchResults([sampleMatch()]);
    useFindReplaceStore.getState().setUseRegex(true);
    const s = useFindReplaceStore.getState();
    expect(s.useRegex).toBe(true);
    expect(s.searched).toBe(false);
    expect(s.matches).toEqual([]);
    expect(s.resultsCriteria).toBeNull();
    expect(findReplaceResultsAreFresh(s)).toBe(false);
  });

  it("setCaseSensitive / setWholeWord clear matches", () => {
    useFindReplaceStore.getState().setSearchResults([sampleMatch()]);
    useFindReplaceStore.getState().setCaseSensitive(true);
    expect(useFindReplaceStore.getState().matches).toEqual([]);
    useFindReplaceStore.getState().setSearchResults([sampleMatch()]);
    useFindReplaceStore.getState().setWholeWord(true);
    expect(useFindReplaceStore.getState().matches).toEqual([]);
    expect(useFindReplaceStore.getState().searched).toBe(false);
    expect(useFindReplaceStore.getState().resultsCriteria).toBeNull();
  });

  it("includeBible / includeTitles clear matches", () => {
    useFindReplaceStore.getState().setSearchResults([sampleMatch()]);
    useFindReplaceStore.getState().setIncludeBible(false);
    expect(useFindReplaceStore.getState().matches).toEqual([]);
    useFindReplaceStore.getState().setSearchResults([sampleMatch()]);
    useFindReplaceStore.getState().setIncludeTitles(false);
    expect(useFindReplaceStore.getState().matches).toEqual([]);
  });

  it("includeAliases clears matches and is part of the freshness fingerprint", () => {
    useFindReplaceStore.getState().setSearchResults([sampleMatch()]);
    useFindReplaceStore.getState().setIncludeAliases(true);
    let s = useFindReplaceStore.getState();
    expect(s.includeAliases).toBe(true);
    expect(s.matches).toEqual([]);
    expect(s.resultsCriteria).toBeNull();

    useFindReplaceStore.getState().setSearchResults([sampleMatch()], ["Ally"]);
    s = useFindReplaceStore.getState();
    expect(s.resultsCriteria?.includeAliases).toBe(true);
    expect(s.resultsAliasTerms).toEqual(["Ally"]);
    expect(findReplaceResultsAreFresh(s)).toBe(true);

    // Forced mismatch (bypassing the setter) is not fresh.
    useFindReplaceStore.setState({ includeAliases: false });
    expect(findReplaceResultsAreFresh(useFindReplaceStore.getState())).toBe(false);
  });

  it("clearing results also clears the alias terms of the last search", () => {
    useFindReplaceStore.getState().setSearchResults([sampleMatch()], ["Ally"]);
    useFindReplaceStore.getState().setQuery("Alicia");
    expect(useFindReplaceStore.getState().resultsAliasTerms).toEqual([]);
  });

  it("setReplacement does not clear matches (preview still valid)", () => {
    useFindReplaceStore.getState().setSearchResults([sampleMatch()]);
    useFindReplaceStore.getState().setReplacement("[$&]");
    const s = useFindReplaceStore.getState();
    expect(s.replacement).toBe("[$&]");
    expect(s.searched).toBe(true);
    expect(s.matches).toHaveLength(1);
    expect(findReplaceResultsAreFresh(s)).toBe(true);
  });

  it("resetResults clears matches, searched, and criteria", () => {
    useFindReplaceStore.getState().setSearchResults([sampleMatch()]);
    useFindReplaceStore.getState().resetResults();
    expect(useFindReplaceStore.getState().matches).toEqual([]);
    expect(useFindReplaceStore.getState().searched).toBe(false);
    expect(useFindReplaceStore.getState().resultsCriteria).toBeNull();
  });

  it("skeptic path: Find all → change query → not fresh; forced stale apply cannot yield [A]lice", () => {
    // 1. Find all with regex Alice
    useFindReplaceStore.setState({ query: "Alice", useRegex: true });
    useFindReplaceStore.getState().setSearchResults([sampleMatch()]);
    expect(findReplaceResultsAreFresh(useFindReplaceStore.getState())).toBe(
      true,
    );

    // 2. User shortens query to "A" (store path) → Replace must disable
    useFindReplaceStore.getState().setQuery("A");
    expect(findReplaceResultsAreFresh(useFindReplaceStore.getState())).toBe(
      false,
    );
    expect(useFindReplaceStore.getState().matches).toEqual([]);

    // 3. Forced stale (bypass): inject old Alice hit + new criteria via setState
    const stale = sampleMatch();
    useFindReplaceStore.setState({
      query: "A",
      useRegex: true,
      replacement: "[$&]",
      matches: [stale],
      searched: true,
      // deliberately omit/mismatch criteria fingerprint
      resultsCriteria: {
        query: "Alice",
        caseSensitive: false,
        wholeWord: false,
        useRegex: true,
        includeBible: true,
        includeTitles: true,
        includeAliases: false,
      },
    });
    expect(findReplaceResultsAreFresh(useFindReplaceStore.getState())).toBe(
      false,
    );

    // 4. Domain must not corrupt even if apply is forced with new pattern
    const expand = expandReplacement("Alice", "[$&]", {
      query: "A",
      caseSensitive: true,
      wholeWord: false,
      useRegex: true,
    });
    expect(expand).not.toBe("[A]lice");

    const docs = [
      {
        id: "d1",
        title: "T",
        body: "<p>Hello Alice there</p>",
        kind: "document",
      },
    ];
    const patches = applyDocumentMatches(docs, [stale], "[$&]", {
      query: "A",
      caseSensitive: true,
      wholeWord: false,
      useRegex: true,
    });
    expect(patches).toEqual([]);
    expect(docs[0]!.body).toBe("<p>Hello Alice there</p>");
  });

  it("resultsFresh is false when setState mutates query without clearing matches", () => {
    useFindReplaceStore.getState().setSearchResults([sampleMatch()]);
    // Bypass setter (simulates accidental partial setState)
    useFindReplaceStore.setState({ query: "A", useRegex: true });
    expect(findReplaceResultsAreFresh(useFindReplaceStore.getState())).toBe(
      false,
    );
  });
});
