/**
 * Live-test regression (7236200): heading text (the chapter title H1 and a
 * literal "## Chapter 2: …" paragraph) was fed into name harvesting — the
 * Rewrite card suggested "+ Harbor Bell", chapter Update bible queued
 * 'Location guessed from place name "Harbor Bell"', and Analyze made a
 * character "Woman in the Green Cloak". In the prose it is only lowercase
 * "harbor bell". Names must come from capitalized mentions in prose.
 */
import { describe, expect, it } from "vitest";
import { htmlToProsePlain } from "@/domain/analyze/htmlToPlain";
import { collectSourceText } from "@/domain/analyze/collectSourceText";
import { chapterSyncPlain } from "@/domain/bibleSync/chapterSyncText";
import { heuristicActionsFromPlain } from "@/domain/bibleSync/chapterSync";

const LIVE_BODY =
  "<h1>The Harbor Bell</h1>" +
  "<p>The harbor bell of Port Ashen rang twice before dawn, and Mara Voss was already on the pier.</p>" +
  "<p>Captain Reyes found her there. Reyes said nothing to Mara.</p>" +
  "<p>## Chapter 2: The Woman in the Green Cloak</p>" +
  "<p>The stranger arrived on the noon ferry. Mara watched from Port Ashen.</p>";

describe("prose-only plain text (headings excluded)", () => {
  it("drops heading elements and literal markdown heading lines", () => {
    const plain = htmlToProsePlain(LIVE_BODY);
    expect(plain).not.toContain("Harbor Bell");
    expect(plain).not.toContain("Chapter 2");
    expect(plain).not.toContain("Green Cloak");
    expect(plain).toContain("The harbor bell of Port Ashen");
    expect(plain).toContain("The stranger arrived");
  });

  it("chapter sync text/heuristics never see heading names", () => {
    const plain = chapterSyncPlain(LIVE_BODY);
    expect(plain).not.toContain("Harbor Bell");
    const actions = heuristicActionsFromPlain(plain, new Set());
    const names = actions.map((a) => JSON.stringify(a));
    expect(names.join(" ")).not.toContain("Harbor Bell");
    expect(names.join(" ")).not.toContain("Green Cloak");
    expect(names.join(" ")).toContain("Port Ashen");
  });

  it("Analyze corpus excludes in-body headings (doc title stays the chunk label)", () => {
    const corpus = collectSourceText({
      scope: "project",
      documents: [
        {
          id: "d1",
          title: "Chapter 1: The Harbor Bell",
          body: LIVE_BODY,
          kind: "document",
        } as never,
      ],
    } as never);
    expect(corpus.chapters[0]!.title).toBe("Chapter 1: The Harbor Bell");
    expect(corpus.chapters[0]!.text).not.toContain("Harbor Bell");
    expect(corpus.chapters[0]!.text).not.toContain("Green Cloak");
  });
});

import { buildPassAPrompt } from "@/domain/analyze/buildAnalyzePrompt";

describe("Analyze pass A prompt", () => {
  it("marks the chapter title as a label, not name evidence", () => {
    const { user } = buildPassAPrompt({
      depth: "quick",
      surfaces: { bible: true, style: false, canvas: false, draft: false, worldMap: false },
      entityBrief: "",
      digestBrief: "",
      chunkTitle: "Chapter 2: The Woman in the Green Cloak",
      chunkText: "The stranger arrived.",
    } as never);
    expect(user).toContain("Chapter/chunk: Chapter 2: The Woman in the Green Cloak");
    expect(user).toMatch(/title is a label only/i);
  });
});

import { dropTitleOnlyNames, isTitleOnlyName } from "@/domain/analyze/titleGrounding";
import { emptyChunkExtract } from "@/domain/analyze/types";

describe("Analyze title grounding", () => {
  const title = "Chapter 2: The Woman in the Green Cloak";
  const text =
    "The stranger arrived on the noon ferry. She wore a green cloak. Mara Voss watched from the Gilded Heron. Isolde Marr gave her name at last.";

  it("flags names built only from title words and absent from the text", () => {
    expect(isTitleOnlyName("Woman in the Green Cloak", title, text)).toBe(true);
    expect(isTitleOnlyName("The Green Cloak", title, text)).toBe(false); // "green cloak" is in the text
    expect(isTitleOnlyName("Mara Voss", title, text)).toBe(false);
    expect(isTitleOnlyName("Isolde Marr", title, text)).toBe(false);
  });

  it("drops title-only characters/locations, promotes a grounded alias", () => {
    const base = emptyChunkExtract();
    const ch = (name: string, aliases: string[] = []) => ({
      name,
      aliases,
      role: "",
      species: "",
      humanoidForm: null,
      personality: "",
      appearance: "",
      relationships: [],
    });
    const { extract, dropped } = dropTitleOnlyNames(
      {
        ...base,
        characters: [ch("Woman in the Green Cloak", ["Isolde Marr"]), ch("Mara Voss"), ch("Woman Cloak")],
        locations: [{ name: "Green Cloak Woman", notes: "" }, { name: "Gilded Heron", notes: "" }],
      },
      title,
      text,
    );
    expect(extract.characters.map((c) => c.name)).toEqual(["Isolde Marr", "Mara Voss"]);
    expect(extract.locations.map((l) => l.name)).toEqual(["Gilded Heron"]);
    expect(dropped).toEqual(["Woman in the Green Cloak", "Woman Cloak", "Green Cloak Woman"]);
  });
});
