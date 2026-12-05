import { describe, expect, it } from "vitest";
import {
  parseChunkExtract,
  parseJsonLoose,
  parseSynthesisExtract,
} from "@/domain/analyze/parseExtractJson";

describe("parseExtractJson", () => {
  it("parses fenced JSON", () => {
    const raw = `Here you go:\n\`\`\`json\n{"characters":[{"name":"Ada","aliases":[],"role":"Protagonist","species":"","humanoidForm":null,"personality":"x","appearance":"","relationships":[]}],"locations":[],"beats":[],"scenes":[],"overviewHints":{"genre":"","subgenre":"","synopsisBeat":"","braindumpBeat":"","keyDetails":[]},"worldHints":{"magicRulesHint":"","timelineHint":""},"geography":{"travels":[],"journeyStops":[]},"themes":[],"imagePrompts":[],"styleNotes":["clipped"],"chunkSummary":"Ada appears"}\n\`\`\``;
    const ex = parseChunkExtract(raw);
    expect(ex.characters[0].name).toBe("Ada");
    expect(ex.styleNotes).toContain("clipped");
    expect(ex.chunkSummary).toBe("Ada appears");
  });

  it("returns empty on garbage", () => {
    const ex = parseChunkExtract("not json at all");
    expect(ex.characters).toEqual([]);
  });

  it("parses synthesis", () => {
    const s = parseSynthesisExtract(
      JSON.stringify({
        styleSample: "wry",
        genre: "mystery",
        subgenre: "",
        synopsis: "A plot",
        braindump: "",
        keyDetails: ["clock"],
        magicRules: "",
        timeline: "",
        draftExtraInstructions: "past tense",
        suggestedTones: ["Witty"],
      }),
    );
    expect(s.styleSample).toBe("wry");
    expect(s.genre).toBe("mystery");
    expect(s.suggestedTones).toContain("Witty");
  });
});

describe("truncated model replies (real-AI finding: Pass A hit its token cap mid-JSON)", () => {
  // Shape of a real grok reply that stopped at max_tokens: valid up to the cut.
  const TRUNCATED =
    '{\n  "characters": [\n    {"name":"Elias Varga","aliases":[],"role":"Protagonist","species":"human","humanoidForm":null,"personality":"dutiful","appearance":"","relationships":[]},\n' +
    '    {"name":"Harbormaster Pell","aliases":["Mister Pell"],"role":"Supporting","species":"","humanoidForm":null,"personality":"","appearance":"","relationships":[]},\n' +
    '    {"name":"Tamsin","aliases":[],"role":"Supporting","species":"","humanoidForm":null,"personality":"observant","appearance":"nine years old","relationships":[]}\n  ],\n' +
    '  "locations": [{"name":"Greywater lighthouse","notes":"112 steps"}],\n' +
    '  "beats": [{"title":"Evening Lamp","summary":"Elias lights the lamp at dusk."}],\n' +
    '  "overviewHints": {"genre":"","keyDetails":["Nineteen years of service","Three slow lantern swin';

  it("parseJsonLoose recovers the complete part of a reply cut off mid-value", () => {
    const o = parseJsonLoose(TRUNCATED) as { characters: Array<{ name: string }>; locations: unknown[] };
    expect(o.characters.map((c) => c.name)).toEqual(["Elias Varga", "Harbormaster Pell", "Tamsin"]);
    expect(o.locations).toHaveLength(1);
  });

  it("parseChunkExtract keeps the characters (Pell and Tamsin stay Supporting) from a truncated reply", () => {
    const ex = parseChunkExtract(TRUNCATED);
    expect(ex.characters.map((c) => [c.name, c.role])).toEqual([
      ["Elias Varga", "Protagonist"],
      ["Harbormaster Pell", "Supporting"],
      ["Tamsin", "Supporting"],
    ]);
    expect(ex.beats[0]?.title).toBe("Evening Lamp");
  });

  it("drops a dangling half-written key instead of inventing a value", () => {
    const o = parseJsonLoose('{"a":[1,2],"b":"x","c":') as Record<string, unknown>;
    expect(o).toEqual({ a: [1, 2], b: "x" });
  });

  it("still throws on text with no JSON at all, and never repairs valid JSON differently", () => {
    expect(() => parseJsonLoose("sorry, I can't do that")).toThrow();
    expect(parseJsonLoose('{"a":1}')).toEqual({ a: 1 });
  });
});

describe("malformed model JSON", () => {
  it("repairs trailing commas", () => {
    expect(parseJsonLoose('{"a":1,"b":[2,],}')).toEqual({ a: 1, b: [2] });
  });

  it("repairs unquoted keys", () => {
    expect(parseJsonLoose('{name: "Ada", role: "Protagonist"}')).toEqual({
      name: "Ada",
      role: "Protagonist",
    });
  });

  it("repairs a reply cut off mid-string", () => {
    const o = parseJsonLoose('{"title":"Lamp","notes":"Three slow lantern swin') as {
      title: string;
    };
    expect(o.title).toBe("Lamp");
    expect(o).not.toHaveProperty("notes");
  });

  it("repairs malformed JSON inside a code fence", () => {
    const raw = "Here you go:\n```json\n{name: \"Ada\", beats: [1,],}\n```\n";
    expect(parseJsonLoose(raw)).toEqual({ name: "Ada", beats: [1] });
  });
});
