import { describe, expect, it } from "vitest";
import {
  applyBibleMatches,
  applyBibleMatchesCounted,
  applyDocumentMatches,
  buildFindRegex,
  collectBibleMatches,
  collectDocumentMatches,
  countSelected,
  escapeRegExp,
  expandReplacement,
  findInHtml,
  findInPlainText,
  getByPath,
  isValidFindPattern,
  listBibleSearchFields,
  makeSnippet,
  matchLocationLabel,
  matchTextFullyMatchesFind,
  replaceAtIndices,
  setAllMatchesSelected,
  setByPath,
  setMatchSelected,
  type FindMatch,
} from "./findReplace";

describe("escapeRegExp / buildFindRegex", () => {
  it("escapes special chars", () => {
    expect(escapeRegExp("a.b*c")).toBe("a\\.b\\*c");
  });

  it("returns null for empty query", () => {
    expect(buildFindRegex("", { caseSensitive: false, wholeWord: false })).toBeNull();
  });

  it("matches case-insensitively by default", () => {
    const re = buildFindRegex("Foo", { caseSensitive: false, wholeWord: false })!;
    expect("xxFOOyy".match(re)?.[0]).toBe("FOO");
  });

  it("wholeWord respects boundaries", () => {
    const hits = findInPlainText("cat catalog cat", "cat", {
      caseSensitive: false,
      wholeWord: true,
    });
    expect(hits.map((h) => h.index)).toEqual([0, 12]);
  });

  it("literal mode still escapes metacharacters", () => {
    const hits = findInPlainText("a.b aXb", "a.b", {
      caseSensitive: true,
      wholeWord: false,
      useRegex: false,
    });
    expect(hits).toHaveLength(1);
    expect(hits[0]!.matchText).toBe("a.b");
  });

  it("regex mode treats pattern as RegExp", () => {
    const hits = findInPlainText("cat cot cut", "c.t", {
      caseSensitive: true,
      wholeWord: false,
      useRegex: true,
    });
    expect(hits.map((h) => h.matchText)).toEqual(["cat", "cot", "cut"]);
  });

  it("regex mode returns null for invalid pattern", () => {
    expect(
      buildFindRegex("(", { caseSensitive: false, wholeWord: false, useRegex: true }),
    ).toBeNull();
    expect(
      findInPlainText("abc", "(", {
        caseSensitive: false,
        wholeWord: false,
        useRegex: true,
      }),
    ).toEqual([]);
  });

  it("regex + wholeWord wraps pattern safely", () => {
    const hits = findInPlainText("cat catalog cat", "ca[t]", {
      caseSensitive: true,
      wholeWord: true,
      useRegex: true,
    });
    expect(hits.map((h) => h.index)).toEqual([0, 12]);
  });

  it("isValidFindPattern rejects invalid regex only in regex mode", () => {
    expect(
      isValidFindPattern("(", { caseSensitive: false, wholeWord: false, useRegex: true }),
    ).toBe(false);
    expect(
      isValidFindPattern("(", { caseSensitive: false, wholeWord: false, useRegex: false }),
    ).toBe(true);
    expect(
      isValidFindPattern("", { caseSensitive: false, wholeWord: false, useRegex: true }),
    ).toBe(false);
  });
});

describe("expandReplacement", () => {
  it("returns literal replacement when not regex", () => {
    expect(
      expandReplacement("Alice", "Bob", {
        query: "Alice",
        caseSensitive: true,
        wholeWord: false,
        useRegex: false,
      }),
    ).toBe("Bob");
  });

  it("expands $1 capture groups in regex mode", () => {
    expect(
      expandReplacement("Dr. Smith", "$1", {
        query: "Dr\\.\\s+(\\w+)",
        caseSensitive: true,
        wholeWord: false,
        useRegex: true,
      }),
    ).toBe("Smith");
  });

  it("supports $& whole-match in regex mode", () => {
    expect(
      expandReplacement("foo", "[$&]", {
        query: "f.o",
        caseSensitive: true,
        wholeWord: false,
        useRegex: true,
      }),
    ).toBe("[foo]");
  });

  it("does not partially re-expand $n against stale matchText (Alice→[A]lice)", () => {
    // Simulated: Find all matched "Alice"; user shortened query to "A" with [$&]
    expect(
      matchTextFullyMatchesFind("Alice", {
        query: "A",
        caseSensitive: true,
        wholeWord: false,
        useRegex: true,
      }),
    ).toBe(false);
    expect(
      expandReplacement("Alice", "[$&]", {
        query: "A",
        caseSensitive: true,
        wholeWord: false,
        useRegex: true,
      }),
    ).toBe("[$&]"); // literal fallback — never "[A]lice"
  });

  it("still expands when pattern fully matches stored matchText", () => {
    expect(
      matchTextFullyMatchesFind("Alice", {
        query: "A(.*)",
        caseSensitive: true,
        wholeWord: false,
        useRegex: true,
      }),
    ).toBe(true);
    expect(
      expandReplacement("Alice", "[$1]", {
        query: "A(.*)",
        caseSensitive: true,
        wholeWord: false,
        useRegex: true,
      }),
    ).toBe("[lice]");
  });
});

describe("stale criteria apply safety", () => {
  it("applyDocumentMatches skips ops when expand pattern no longer fits matchText", () => {
    const docs = [
      {
        id: "d1",
        title: "T",
        body: "<p>Hello Alice there</p>",
        kind: "document",
      },
    ];
    // Hit as if found under query "Alice"
    const aliceHit: FindMatch = {
      id: "m1",
      source: {
        kind: "document",
        documentId: "d1",
        field: "body",
        documentTitle: "T",
      },
      match: { index: 9, length: 5, matchText: "Alice" },
      snippet: "«Alice»",
      selected: true,
    };
    // Stale: apply with shortened regex query "A" + [$&] must not yield [A]lice
    const patches = applyDocumentMatches(
      docs,
      [aliceHit],
      "[$&]",
      {
        query: "A",
        caseSensitive: true,
        wholeWord: false,
        useRegex: true,
      },
    );
    expect(patches).toEqual([]);
  });

  it("applyDocumentMatches expands when pattern still fully matches", () => {
    const docs = [
      {
        id: "d1",
        title: "T",
        body: "<p>Hello Alice there</p>",
        kind: "document",
      },
    ];
    const aliceHit: FindMatch = {
      id: "m1",
      source: {
        kind: "document",
        documentId: "d1",
        field: "body",
        documentTitle: "T",
      },
      match: { index: 9, length: 5, matchText: "Alice" },
      snippet: "«Alice»",
      selected: true,
    };
    const patches = applyDocumentMatches(
      docs,
      [aliceHit],
      "[$&]",
      {
        query: "Alice",
        caseSensitive: true,
        wholeWord: false,
        useRegex: true,
      },
    );
    expect(patches).toHaveLength(1);
    expect(patches[0]!.body).toBe("<p>Hello [Alice] there</p>");
  });

  it("applyBibleMatches skips stale partial regex re-expand", () => {
    const data = {
      overview: {
        braindump: "Alice is here",
        genre: "",
        subgenre: "",
        styleSample: "",
      },
      characters: [] as Array<{
        id: string;
        name: string;
        aliases?: string[];
        role: string;
        species: string;
        personality: string;
        appearance: string;
        relationshipLinks: Array<{ targetId: string; note: string }>;
      }>,
      world: {
        locations: [] as Array<{ id: string; name: string; notes: string }>,
        magicRules: "",
        timeline: "",
      },
      plot: {
        synopsis: "",
        beats: [] as Array<{ id: string; title: string; summary?: string }>,
        scenes: [] as Array<{
          id: string;
          title: string;
          pov: string;
          tense: string;
          location: string;
          beat: string;
        }>,
        outlineChapters: [] as Array<{
          id: string;
          title: string;
          summary: string;
          pov: string;
          tense: string;
        }>,
      },
      keyDetails: "",
    };
    const hit: FindMatch = {
      id: "b1",
      source: {
        kind: "bible",
        path: "overview.braindump",
        label: "Overview · Braindump",
      },
      match: { index: 0, length: 5, matchText: "Alice" },
      snippet: "«Alice»",
      selected: true,
    };
    const next = applyBibleMatches(data, [hit], "[$&]", {
      query: "A",
      caseSensitive: true,
      wholeWord: false,
      useRegex: true,
    });
    expect(next.overview.braindump).toBe("Alice is here");
  });

  it("naive String.replace would corrupt Alice→[A]lice; guarded path does not", () => {
    // Document the exact skeptic failure mode without guards:
    expect("Alice".replace(/A/, "[$&]")).toBe("[A]lice");
    // With full-match guard + skip in applyDocumentMatches:
    const docs = [
      {
        id: "d1",
        title: "T",
        body: "<p>Alice</p>",
        kind: "document",
      },
    ];
    const hit: FindMatch = {
      id: "m1",
      source: {
        kind: "document",
        documentId: "d1",
        field: "body",
        documentTitle: "T",
      },
      match: { index: 3, length: 5, matchText: "Alice" },
      snippet: "«Alice»",
      selected: true,
    };
    const patches = applyDocumentMatches(docs, [hit], "[$&]", {
      query: "A",
      caseSensitive: true,
      wholeWord: false,
      useRegex: true,
    });
    expect(patches).toEqual([]);
    expect(docs[0]!.body).toBe("<p>Alice</p>");
  });
});

describe("findInPlainText", () => {
  it("finds all occurrences", () => {
    const hits = findInPlainText("aaa", "aa", {
      caseSensitive: true,
      wholeWord: false,
    });
    // Non-overlapping: first "aa" at 0, then remaining "a" — only one full match
    // With /g, second search starts after first match → index 2 has length 1 only
    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({ index: 0, length: 2, matchText: "aa" });
  });

  it("finds disjoint hits", () => {
    const hits = findInPlainText("red red red", "red", {
      caseSensitive: true,
      wholeWord: false,
    });
    expect(hits).toHaveLength(3);
    expect(hits.map((h) => h.index)).toEqual([0, 4, 8]);
  });
});

describe("findInHtml", () => {
  it("matches only in text nodes, not tags/attrs", () => {
    const html = '<p class="red">red</p><span data-x="red">blue</span>';
    const hits = findInHtml(html, "red", {
      caseSensitive: true,
      wholeWord: false,
    });
    expect(hits).toHaveLength(1);
    expect(hits[0]!.matchText).toBe("red");
    expect(html.slice(hits[0]!.index, hits[0]!.index + hits[0]!.length)).toBe(
      "red",
    );
  });

  it("finds across multiple paragraphs", () => {
    const html = "<p>Hello Alice</p><p>Alice again</p>";
    const hits = findInHtml(html, "Alice", {
      caseSensitive: true,
      wholeWord: false,
    });
    expect(hits).toHaveLength(2);
  });

  it("does not match split across tags", () => {
    const html = "<p>Al<em>ice</em></p>";
    const hits = findInHtml(html, "Alice", {
      caseSensitive: true,
      wholeWord: false,
    });
    expect(hits).toHaveLength(0);
  });
});

describe("replaceAtIndices", () => {
  it("replaces right-to-left preserving earlier indices", () => {
    const text = "aa bb aa";
    const next = replaceAtIndices(
      text,
      [
        { index: 0, length: 2 },
        { index: 6, length: 2 },
      ],
      "XX",
    );
    expect(next).toBe("XX bb XX");
  });

  it("no-ops empty ops", () => {
    expect(replaceAtIndices("hello", [], "x")).toBe("hello");
  });

  it("skips an op whose text no longer matches (stale offsets after an edit)", () => {
    // Search saw "Bob met Bob"; the user then typed "Hi " at the start.
    const text = "Hi Bob met Bob";
    const next = replaceAtIndices(
      text,
      [
        { index: 0, length: 3, expect: "Bob" },
        { index: 8, length: 3, expect: "Bob" },
      ],
      "Carol",
    );
    // Offset 0 now holds "Hi " (skipped); offset 8 is " Bo" (skipped too).
    expect(next).toBe(text);
  });

  it("applyDocumentMatches never corrupts a body edited since the search", () => {
    const hits = collectDocumentMatches(
      [{ id: "d", title: "", body: "<p>Bob here</p>", kind: "document" }],
      { query: "Bob", caseSensitive: true, wholeWord: false, useRegex: false },
    );
    const patches = applyDocumentMatches(
      [{ id: "d", title: "", body: "<p>Oh, Bob here</p>", kind: "document" }],
      hits,
      "Carol",
    );
    expect(patches).toEqual([]);
  });

  it("honors per-op replacement when provided", () => {
    const text = "aa bb cc";
    const next = replaceAtIndices(
      text,
      [
        { index: 0, length: 2, replacement: "11" },
        { index: 6, length: 2, replacement: "22" },
      ],
      "DEFAULT",
    );
    expect(next).toBe("11 bb 22");
  });
});

describe("makeSnippet", () => {
  it("wraps match with guillemets", () => {
    const s = makeSnippet("hello world", { index: 6, length: 5, matchText: "world" }, 10);
    expect(s).toContain("«world»");
  });
});

describe("collectDocumentMatches", () => {
  const docs = [
    {
      id: "d1",
      title: "Chapter One",
      body: "<p>The dragon roared.</p>",
      kind: "document",
    },
    {
      id: "d2",
      title: "Folder",
      body: "",
      kind: "folder",
    },
    {
      id: "d3",
      title: "Trashed",
      body: "<p>dragon</p>",
      kind: "document",
      deletedAt: "2026-01-01",
    },
  ];

  it("skips folders and soft-deleted", () => {
    const hits = collectDocumentMatches(docs, {
      query: "dragon",
      caseSensitive: false,
      wholeWord: false,
    });
    expect(hits).toHaveLength(1);
    expect(hits[0]!.source).toMatchObject({
      kind: "document",
      documentId: "d1",
      field: "body",
    });
  });

  it("includes titles when enabled", () => {
    const hits = collectDocumentMatches(docs, {
      query: "Chapter",
      caseSensitive: false,
      wholeWord: false,
      includeTitles: true,
    });
    expect(hits.some((h) => h.source.kind === "document" && h.source.field === "title")).toBe(
      true,
    );
  });

  it("empty query yields no matches", () => {
    expect(
      collectDocumentMatches(docs, {
        query: "   ",
        caseSensitive: false,
        wholeWord: false,
      }),
    ).toHaveLength(0);
  });
});

describe("applyDocumentMatches", () => {
  it("patches only selected body ranges", () => {
    const docs = [
      {
        id: "d1",
        title: "T",
        body: "<p>foo bar foo</p>",
        kind: "document",
      },
    ];
    const all = collectDocumentMatches(docs, {
      query: "foo",
      caseSensitive: true,
      wholeWord: false,
    });
    expect(all).toHaveLength(2);
    const selected = [all[0]!]; // first foo only
    const patches = applyDocumentMatches(docs, selected, "baz");
    expect(patches).toEqual([
      { documentId: "d1", body: "<p>baz bar foo</p>", applied: 1 },
    ]);
  });

  it("can rename titles", () => {
    const docs = [
      { id: "d1", title: "Old Name", body: "", kind: "document" },
    ];
    const all = collectDocumentMatches(docs, {
      query: "Old",
      caseSensitive: true,
      wholeWord: false,
    });
    const patches = applyDocumentMatches(docs, all, "New");
    expect(patches[0]).toEqual({ documentId: "d1", title: "New Name", applied: 1 });
  });

  it("regex mode collects pattern matches in HTML text nodes", () => {
    const docs = [
      {
        id: "d1",
        title: "T",
        body: "<p>cat cot cut</p>",
        kind: "document",
      },
    ];
    const hits = collectDocumentMatches(docs, {
      query: "c.t",
      caseSensitive: true,
      wholeWord: false,
      useRegex: true,
    });
    expect(hits).toHaveLength(3);
    expect(hits.map((h) => h.match.matchText)).toEqual(["cat", "cot", "cut"]);
  });

  it("regex apply expands per-match capture replacements", () => {
    const docs = [
      {
        id: "d1",
        title: "T",
        body: "<p>Dr. Smith met Dr. Jones</p>",
        kind: "document",
      },
    ];
    const all = collectDocumentMatches(docs, {
      query: "Dr\\.\\s+(\\w+)",
      caseSensitive: true,
      wholeWord: false,
      useRegex: true,
    });
    expect(all).toHaveLength(2);
    const patches = applyDocumentMatches(docs, all, "$1", {
      query: "Dr\\.\\s+(\\w+)",
      caseSensitive: true,
      wholeWord: false,
      useRegex: true,
    });
    expect(patches).toEqual([
      { documentId: "d1", body: "<p>Smith met Jones</p>", applied: 2 },
    ]);
  });

  it("literal apply ignores useRegex when omitted (backward compatible)", () => {
    const docs = [
      { id: "d1", title: "T", body: "<p>a.b</p>", kind: "document" },
    ];
    const all = collectDocumentMatches(docs, {
      query: "a.b",
      caseSensitive: true,
      wholeWord: false,
    });
    expect(all).toHaveLength(1);
    const patches = applyDocumentMatches(docs, all, "X");
    expect(patches[0]!.body).toBe("<p>X</p>");
  });
});

const sampleBible = {
  overview: {
    braindump: "Story about Alice and Bob",
    genre: "Fantasy",
    subgenre: "",
    styleSample: "",
  },
  characters: [
    {
      id: "c1",
      name: "Alice",
      aliases: ["Ally"],
      role: "Protagonist",
      species: "human",
      personality: "brave",
      appearance: "red hair",
      relationshipLinks: [{ targetId: "c2", note: "loves Bob" }],
    },
  ],
  world: {
    locations: [{ id: "l1", name: "Riverton", notes: "by the Alice river" }],
    magicRules: "",
    timeline: "",
  },
  plot: {
    synopsis: "Alice leaves home",
    beats: [{ id: "b1", title: "Call", summary: "Alice hears call" }],
    scenes: [],
    outlineChapters: [
      {
        id: "o1",
        title: "Ch1",
        summary: "Alice intro",
        pov: "Alice",
        tense: "past",
      },
    ],
  },
  keyDetails: "Alice is key",
};

describe("listBibleSearchFields / collectBibleMatches", () => {
  it("lists safe fields and finds Alice", () => {
    const fields = listBibleSearchFields(sampleBible);
    expect(fields.some((f) => f.path === "characters.0.name")).toBe(true);
    expect(fields.every((f) => !f.path.includes("trash"))).toBe(true);

    const hits = collectBibleMatches(sampleBible, {
      query: "Alice",
      caseSensitive: true,
      wholeWord: false,
    });
    expect(hits.length).toBeGreaterThan(3);
    expect(hits.every((h) => h.source.kind === "bible")).toBe(true);
  });
});

describe("applyBibleMatches", () => {
  it("replaces only selected paths/indices", () => {
    const hits = collectBibleMatches(sampleBible, {
      query: "Alice",
      caseSensitive: true,
      wholeWord: false,
    });
    const nameHit = hits.find(
      (h) => h.source.kind === "bible" && h.source.path === "characters.0.name",
    )!;
    const next = applyBibleMatches(sampleBible, [nameHit], "Alicia");
    expect(next.characters[0]!.name).toBe("Alicia");
    // Unselected braindump still has Alice
    expect(next.overview.braindump).toContain("Alice");
  });

  it("does not mutate original", () => {
    const hits = collectBibleMatches(sampleBible, {
      query: "Alice",
      caseSensitive: true,
      wholeWord: false,
    });
    const before = sampleBible.characters[0]!.name;
    applyBibleMatches(sampleBible, hits, "X");
    expect(sampleBible.characters[0]!.name).toBe(before);
  });

  it("regex apply expands capture groups in bible fields", () => {
    const hits = collectBibleMatches(sampleBible, {
      query: "(Ali)(ce)",
      caseSensitive: true,
      wholeWord: false,
      useRegex: true,
    });
    const nameHit = hits.find(
      (h) => h.source.kind === "bible" && h.source.path === "characters.0.name",
    )!;
    const next = applyBibleMatches(sampleBible, [nameHit], "$2$1", {
      query: "(Ali)(ce)",
      caseSensitive: true,
      wholeWord: false,
      useRegex: true,
    });
    expect(next.characters[0]!.name).toBe("ceAli");
  });
});

describe("path helpers", () => {
  it("get/set by path", () => {
    const obj = { a: { b: [{ c: "x" }] } };
    expect(getByPath(obj, "a.b.0.c")).toBe("x");
    setByPath(obj, "a.b.0.c", "y");
    expect(obj.a.b[0]!.c).toBe("y");
  });
});

describe("selection helpers", () => {
  const base: FindMatch[] = [
    {
      id: "1",
      source: {
        kind: "document",
        documentId: "d",
        field: "body",
        documentTitle: "T",
      },
      match: { index: 0, length: 1, matchText: "a" },
      snippet: "a",
      selected: true,
    },
    {
      id: "2",
      source: {
        kind: "document",
        documentId: "d",
        field: "body",
        documentTitle: "T",
      },
      match: { index: 2, length: 1, matchText: "b" },
      snippet: "b",
      selected: true,
    },
  ];

  it("toggles and counts", () => {
    const one = setMatchSelected(base, "1", false);
    expect(countSelected(one)).toBe(1);
    expect(countSelected(setAllMatchesSelected(base, false))).toBe(0);
  });

  it("matchLocationLabel", () => {
    expect(matchLocationLabel(base[0]!)).toContain("Doc");
  });
});

describe("HTML entities and plain-text bodies (I5)", () => {
  const doc = (body: string) => [{ id: "d", title: "", body, kind: "document" }];
  const find = (
    body: string,
    query: string,
    extra: Partial<{ caseSensitive: boolean; wholeWord: boolean; useRegex: boolean }> = {},
  ) =>
    collectDocumentMatches(doc(body), {
      query,
      caseSensitive: true,
      wholeWord: false,
      includeTitles: false,
      ...extra,
    });

  it("matches text across an entity and inserts an escaped replacement", () => {
    const m = find("<p>Tom &amp; Jerry ran.</p>", "Tom & Jerry");
    expect(m).toHaveLength(1);
    expect(m[0]!.match.matchText).toBe("Tom & Jerry");
    const [p] = applyDocumentMatches(doc("<p>Tom &amp; Jerry ran.</p>"), m, "A & <B>");
    expect(p!.body).toBe("<p>A &amp; &lt;B&gt; ran.</p>");
  });

  it("never matches inside an entity", () => {
    expect(find("<p>R&amp;D</p>", "amp")).toEqual([]);
    expect(find("<p>a &lt; b</p>", "lt")).toEqual([]);
    expect(find("<p>a&nbsp;b</p>", "nbsp")).toEqual([]);
  });

  it("numeric entities are searched as the characters they stand for", () => {
    const m = find("<p>it&#39;s here</p>", "it's");
    expect(m).toHaveLength(1);
    const [p] = applyDocumentMatches(doc("<p>it&#39;s here</p>"), m, "it is");
    expect(p!.body).toBe("<p>it is here</p>");
  });

  it("regex $n expansion uses the decoded text and is escaped", () => {
    const opts = { query: "(\\w+) & (\\w+)", caseSensitive: true, wholeWord: false, useRegex: true };
    const m = find("<p>Tom &amp; Jerry</p>", opts.query, { useRegex: true });
    expect(m).toHaveLength(1);
    const [p] = applyDocumentMatches(doc("<p>Tom &amp; Jerry</p>"), m, "$2 & $1", opts);
    expect(p!.body).toBe("<p>Jerry &amp; Tom</p>");
  });

  it("a legacy plain-text body is searched as text (a literal '<' hides nothing)", () => {
    const m = find("a < b and Bob", "Bob");
    expect(m).toHaveLength(1);
    const [p] = applyDocumentMatches(doc("a < b and Bob"), m, "<Carol>");
    // Plain bodies stay plain (the editor escapes them when loading).
    expect(p!.body).toBe("a < b and <Carol>");
  });
});

describe("replaceAtIndices duplicates (M7)", () => {
  it("applies an op once even if it is selected twice", () => {
    expect(
      replaceAtIndices(
        "a cat",
        [
          { index: 2, length: 3, expect: "cat" },
          { index: 2, length: 3, expect: "cat" },
        ],
        "cats",
      ),
    ).toBe("a cats");
  });
});

describe("applied counts exclude stale matches (M5)", () => {
  it("reports how many replacements were really made", () => {
    const m = collectDocumentMatches(
      [{ id: "d", title: "", body: "<p>Bob and Bob</p>", kind: "document" }],
      { query: "Bob", caseSensitive: true, wholeWord: true, includeTitles: false },
    );
    expect(m).toHaveLength(2);
    // The second Bob was edited since the search.
    const [p] = applyDocumentMatches(
      [{ id: "d", title: "", body: "<p>Bob and Rob</p>", kind: "document" }],
      m,
      "Carol",
    );
    expect(p!.body).toBe("<p>Carol and Rob</p>");
    expect(p!.applied).toBe(1);
  });
});

describe("alias expansion (aliasTerms)", () => {
  const base = { caseSensitive: false, wholeWord: false, useRegex: false };
  const heron = { ...base, query: "Gilded Heron", aliasTerms: ["the Heron"] };

  it("matches the typed term and every alias", () => {
    const hits = findInPlainText(
      "The Gilded Heron was loud. Later the Heron went quiet.",
      heron.query,
      heron,
    );
    expect(hits.map((h) => h.matchText)).toEqual(["Gilded Heron", "the Heron"]);
  });

  it("aliases are whole-word (shared token boundaries), even with Whole word off", () => {
    const hits = findInPlainText(
      "the Heronry and the Heron's nest; xthe Heron",
      heron.query,
      heron,
    );
    expect(hits.map((h) => [h.index, h.matchText])).toEqual([[16, "the Heron"]]);
  });

  it("aliases follow the Case sensitive option", () => {
    const text = "THE HERON and the Heron";
    expect(findInPlainText(text, heron.query, heron)).toHaveLength(2);
    expect(
      findInPlainText(text, heron.query, { ...heron, caseSensitive: true }),
    ).toHaveLength(1);
  });

  it("alias apostrophes/whitespace match their variants", () => {
    const hits = findInPlainText("Ask O’Brien\u00a0Hall or O'Brien  Hall.", "Seo", {
      ...base,
      aliasTerms: ["O'Brien Hall"],
    });
    expect(hits.map((h) => h.matchText)).toEqual([
      "O’Brien\u00a0Hall",
      "O'Brien  Hall",
    ]);
  });

  it("prefers the longer name where names overlap (no nested matches)", () => {
    const hits = findInPlainText("Gilded Heron and Heron", "Heron", {
      ...base,
      wholeWord: true,
      aliasTerms: ["Gilded Heron"],
    });
    expect(hits.map((h) => h.matchText)).toEqual(["Gilded Heron", "Heron"]);
  });

  it("aliases are ignored in regex mode", () => {
    const hits = findInPlainText("Gilded Heron / the Heron", "Gilded\\s\\w+", {
      ...heron,
      useRegex: true,
    });
    expect(hits.map((h) => h.matchText)).toEqual(["Gilded Heron"]);
  });

  it("HTML bodies: collect + apply replaces each hit with the replacement text", () => {
    const docs = [
      {
        id: "d1",
        title: "At the Heron",
        body: "<p>The <em>Gilded Heron</em> glowed; the Heron &amp; co.</p>",
        kind: "document",
      },
    ];
    const hits = collectDocumentMatches(docs, heron);
    expect(hits.map((h) => [h.source.kind === "document" && h.source.field, h.match.matchText])).toEqual([
      ["title", "the Heron"],
      ["body", "Gilded Heron"],
      ["body", "the Heron"],
    ]);
    const patches = applyDocumentMatches(docs, hits, "Silver Stag", heron);
    expect(patches).toEqual([
      {
        documentId: "d1",
        title: "At Silver Stag",
        body: "<p>The <em>Silver Stag</em> glowed; Silver Stag &amp; co.</p>",
        applied: 3,
      },
    ]);
  });

  it("stale guard: alias hits are valid for the same terms, dropped without them", () => {
    expect(matchTextFullyMatchesFind("the Heron", heron)).toBe(true);
    expect(
      matchTextFullyMatchesFind("the Heron", { ...heron, aliasTerms: [] }),
    ).toBe(false);
  });

  it("Bible search fields include location aliases (like character aliases)", () => {
    const withAlias = {
      ...sampleBible,
      world: {
        ...sampleBible.world,
        locations: [
          { id: "l1", name: "Riverton", aliases: ["the Ford"], notes: "" },
        ],
      },
    };
    const fields = listBibleSearchFields(withAlias);
    expect(fields).toContainEqual({
      path: "world.locations.0.aliases.0",
      label: "Riverton · Alias",
      value: "the Ford",
    });
    const hits = collectBibleMatches(withAlias, {
      ...base,
      query: "Riverton",
      aliasTerms: ["the Ford"],
    });
    expect(hits.map((h) => h.match.matchText)).toEqual(["Riverton", "the Ford"]);
    const next = applyBibleMatches(withAlias, hits, "Stonebridge", {
      ...base,
      query: "Riverton",
      aliasTerms: ["the Ford"],
    });
    // Name and alias both became "Stonebridge" → the duplicate alias is dropped.
    expect(next.world.locations[0]).toEqual({ id: "l1", name: "Stonebridge", notes: "" });
  });
});

describe("alias tidy after Bible apply", () => {
  const base = { caseSensitive: false, wholeWord: false, useRegex: false };
  const bibleWith = (
    locations: Array<{ id: string; name: string; aliases?: string[]; notes: string }>,
    characters = sampleBible.characters,
  ) => ({
    ...sampleBible,
    characters,
    world: { ...sampleBible.world, locations },
  });

  it("drops a location alias that became identical to the name; keeps others", () => {
    const data = bibleWith([
      { id: "l1", name: "Gilded Heron", aliases: ["the Heron", "Old Bird"], notes: "" },
    ]);
    const opts = { ...base, query: "Gilded Heron", aliasTerms: ["the Heron"] };
    const hits = collectBibleMatches(data, opts);
    const r = applyBibleMatchesCounted(data, hits, "Silver Stag", opts);
    expect(r.applied).toBe(2);
    expect(r.data.world.locations[0]).toEqual({
      id: "l1",
      name: "Silver Stag",
      aliases: ["Old Bird"],
      notes: "",
    });
  });

  it("removes the aliases key of a location left without aliases", () => {
    const data = bibleWith([
      { id: "l1", name: "Gilded Heron", aliases: ["the Heron"], notes: "" },
    ]);
    const opts = { ...base, query: "Gilded Heron", aliasTerms: ["the Heron"] };
    const next = applyBibleMatches(data, collectBibleMatches(data, opts), "Silver Stag", opts);
    expect(next.world.locations[0]).toEqual({ id: "l1", name: "Silver Stag", notes: "" });
  });

  it("character aliases: drops ones equal to the name (folded) and duplicates of each other", () => {
    const data = bibleWith([], [
      { ...sampleBible.characters[0]!, name: "Alice", aliases: ["Ally", "Al", "Ali"] },
    ]);
    // "Ali" → "Al" duplicates "Al"; "Alice" → "ally" equals alias "Ally" (folded).
    const hits = collectBibleMatches(data, { ...base, wholeWord: true, query: "Ali" });
    const next = applyBibleMatches(data, hits, "Al");
    expect(next.characters[0]!.aliases).toEqual(["Ally", "Al"]);
    const nameHits = collectBibleMatches(next, { ...base, wholeWord: true, query: "Alice" })
      .filter((h) => h.source.kind === "bible" && h.source.path === "characters.0.name");
    const renamed = applyBibleMatches(next, nameHits, "ally");
    expect(renamed.characters[0]!.name).toBe("ally");
    expect(renamed.characters[0]!.aliases).toEqual(["Al"]);
  });

  it("an alias replaced with empty text is dropped", () => {
    const data = bibleWith([
      { id: "l1", name: "Riverton", aliases: ["the Ford", "Ford Town"], notes: "" },
    ]);
    const hits = collectBibleMatches(data, { ...base, wholeWord: true, query: "the Ford" });
    const next = applyBibleMatches(data, hits, "");
    expect(next.world.locations[0]!.aliases).toEqual(["Ford Town"]);
  });

  it("entries not touched by the replace are left as they are", () => {
    const data = bibleWith([
      { id: "l1", name: "Riverton", aliases: ["riverton"], notes: "" },
      { id: "l2", name: "Gilded Heron", aliases: ["the Heron"], notes: "" },
    ]);
    const hits = collectBibleMatches(data, { ...base, query: "Heron" });
    const next = applyBibleMatches(data, hits, "Stag");
    expect(next.world.locations[0]!.aliases).toEqual(["riverton"]);
    expect(next.world.locations[1]).toMatchObject({ name: "Gilded Stag", aliases: ["the Stag"] });
  });
});

describe("snippets are plain text", () => {
  const opts = { caseSensitive: false, wholeWord: false };
  const doc = (body: string) => [{ id: "d1", title: "T", body, kind: "document" }];

  it("strips tags, decodes entities, collapses whitespace; highlight stays on the match", () => {
    const hits = collectDocumentMatches(
      doc("<p>Tom &amp; Jerry met at the <em>Gilded Heron</em>.</p>\n<p>Later&nbsp;&nbsp;on</p>"),
      { ...opts, query: "Heron" },
    ).filter((h) => h.source.kind === "document" && h.source.field === "body");
    expect(hits).toHaveLength(1);
    expect(hits[0]!.snippet).toBe("Tom & Jerry met at the Gilded «Heron». Later on");
  });

  it("a match containing an entity is highlighted as decoded text", () => {
    const [hit] = collectDocumentMatches(doc("<p>Hello Tom &amp; Jerry!</p>"), {
      ...opts,
      query: "Tom & Jerry",
      includeTitles: false,
    });
    expect(hit!.snippet).toBe("Hello «Tom & Jerry»!");
  });

  it("inline tags inside a word do not split it; block tags separate words", () => {
    const [hit] = collectDocumentMatches(
      doc("<h1>Title</h1><p>Gil<strong>ded</strong> Heron</p>"),
      { ...opts, query: "Heron", includeTitles: false },
    );
    expect(hit!.snippet).toBe("Title Gilded «Heron»");
  });

  it("long bodies are clipped around the match with ellipses", () => {
    const long = "word ".repeat(40);
    const [hit] = collectDocumentMatches(doc(`<p>${long}<b>Heron</b> ${long}</p>`), {
      ...opts,
      query: "Heron",
      includeTitles: false,
    });
    expect(hit!.snippet.startsWith("…")).toBe(true);
    expect(hit!.snippet.endsWith("…")).toBe(true);
    expect(hit!.snippet).toContain("word «Heron» word");
    expect(hit!.snippet).not.toMatch(/[<>]/);
    expect(hit!.snippet).not.toMatch(/^… | …$/);
  });

  it("legacy plain-text bodies keep the plain snippet", () => {
    const [hit] = collectDocumentMatches(doc("Plain  Heron text"), {
      ...opts,
      query: "Heron",
      includeTitles: false,
    });
    expect(hit!.snippet).toBe("Plain «Heron» text");
  });
});

describe("live-pass 6648a8a: snippets don't start or end mid-word", () => {
  const text =
    "Orrin knew the town. They walked back along the quay toward the Gilded Heron, the tavern where the pilots drank their breakfast.";
  const index = text.indexOf("Gilded Heron");

  it("trims the cut-off word at each ellipsis ('…lked back' → '…back')", () => {
    const s = makeSnippet(text, { index, length: 12, matchText: "Gilded Heron" });
    expect(s).toMatch(/^…back along the quay toward the «Gilded Heron», the tavern where the pilots drank…$/);
    expect(s).not.toContain("lked");
  });

  it("keeps the whole context when the cut already falls on a space", () => {
    const short = "at the Gilded Heron today";
    const s = makeSnippet(short, { index: 7, length: 12, matchText: "Gilded Heron" });
    expect(s).toBe("at the «Gilded Heron» today");
  });
});

describe("Find & Replace covers Faction cards", () => {
  const base = { caseSensitive: false, wholeWord: false, useRegex: false };
  const withFactions = () => ({
    ...sampleBible,
    factions: [
      {
        id: "f1",
        name: "Iron Company",
        aliases: ["the Company"],
        type: "company",
        description: "Sellswords of the Iron Company",
        goals: "Hold the pass",
        memberIds: [],
        allyIds: [],
        rivalIds: [],
      },
    ],
  });

  it("lists faction name, aliases, type, description and goals", () => {
    const fields = listBibleSearchFields(withFactions());
    expect(fields.filter((f) => f.path.startsWith("factions."))).toEqual([
      { path: "factions.0.name", label: "Iron Company · Name", value: "Iron Company" },
      { path: "factions.0.aliases.0", label: "Iron Company · Alias", value: "the Company" },
      { path: "factions.0.type", label: "Iron Company · Type", value: "company" },
      { path: "factions.0.description", label: "Iron Company · Description", value: "Sellswords of the Iron Company" },
      { path: "factions.0.goals", label: "Iron Company · Goals", value: "Hold the pass" },
    ]);
  });

  it("renames a faction and tidies an alias equal to the new name", () => {
    const data = withFactions();
    const opts = { ...base, query: "Iron Company", aliasTerms: ["the Company"] };
    const next = applyBibleMatches(data, collectBibleMatches(data, opts), "Salt Crew", opts);
    expect(next.factions[0]).toMatchObject({
      name: "Salt Crew",
      description: "Sellswords of the Salt Crew",
    });
    // Like locations, a faction left without aliases loses the key.
    expect(next.factions[0]).not.toHaveProperty("aliases");
  });

  it("older Bible shapes without factions still work", () => {
    expect(() => listBibleSearchFields(sampleBible)).not.toThrow();
  });
});
