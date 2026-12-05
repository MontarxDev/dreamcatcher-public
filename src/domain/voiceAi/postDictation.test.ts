import { describe, expect, it, vi } from "vitest";
import { buildRambleContext, postProcessDictation } from "@/domain/voiceAi/postDictation";
import { emptyStoryBibleData } from "@/domain/bible/types";

const ctx = {
  title: "The Greywater Light",
  genre: "gothic mystery",
  names: ["Elias", "Mirelle"],
  summary: "Elias finds the letters.",
};

describe("postProcessDictation", () => {
  it("repeats off + ramble off returns the text unchanged and never calls AI", async () => {
    const chat = vi.fn();
    const t = "I need the key now please. I need the key now please.";
    const r = await postProcessDictation(t, { repeats: "off", ramble: false, ctx, chat });
    expect(r.text).toBe(t);
    expect(r.removedRepeats).toEqual([]);
    expect(r.rambleSegments).toBeNull();
    expect(chat).not.toHaveBeenCalled();
  });

  it("collapses repeats offline and reports them", async () => {
    const r = await postProcessDictation(
      "Elias took the key now please. Elias took the key now please. Then he left.",
      { repeats: "on", ramble: false, ctx, chat: vi.fn() },
    );
    expect(r.text).toBe("Elias took the key now please. Then he left.");
    expect(r.removedRepeats).toHaveLength(1);
  });

  it("ramble ON, everything on-topic: no model call, no review needed", async () => {
    const chat = vi.fn();
    const r = await postProcessDictation(
      "Elias climbed the stairs to the lantern room and found the lamp already burning.",
      { repeats: "on", ramble: true, ctx, chat },
    );
    expect(chat).not.toHaveBeenCalled();
    expect(r.needsReview).toBe(false);
    expect(r.text).toContain("lantern room");
  });

  it("ramble ON with off-topic text: needs review and holds the ramble out of text", async () => {
    const chat = vi.fn(async (_s: string, p: string) =>
      JSON.stringify([...p.matchAll(/\[(\d+)\]/g)].map((m) => ({ id: Number(m[1]), label: "off" }))),
    );
    const r = await postProcessDictation(
      "Elias climbed the stairs to the lantern room and found the lamp already burning. So anyway my sister's car needs new tires and I must call the garage.",
      { repeats: "on", ramble: true, ctx, chat },
    );
    expect(r.needsReview).toBe(true);
    expect(r.text).toContain("lantern room");
    expect(r.text).not.toContain("tires");
    expect(r.rambleSegments!.some((s) => !s.keep && s.text.includes("tires"))).toBe(true);
    expect(r.fullText).toContain("tires");
  });

  it("passes the recheck stats through and uses the same chat (one more call per unsure segment)", async () => {
    const chat = vi.fn(async (_s: string, p: string) =>
      (p.match(/^\[\d+\]/gm) ?? []).length > 1 ? "[]" : "off",
    );
    const r = await postProcessDictation("My sister's car needs new tires again this week. Remind me to buy some milk later today.", {
      repeats: "on",
      ramble: true,
      ctx: { title: "T", genre: "g", names: [], summary: "" },
      chat,
    });
    expect(r.recheck?.asked).toBeGreaterThan(0);
    expect(r.recheck?.resolved).toBe(r.recheck?.asked);
    expect(r.needsReview).toBe(true);
  });
  it("ramble off: no recheck info and no calls", async () => {
    const chat = vi.fn(async () => "off");
    const r = await postProcessDictation("Hello there my friend how are you today.", {
      repeats: "on",
      ramble: false,
      ctx: { title: "", genre: "", names: [], summary: "" },
      chat,
    });
    expect(chat).not.toHaveBeenCalled();
    expect(r.recheck).toBeUndefined();
  });
  it("model failure: inserts everything and reports the error", async () => {
    const chat = vi.fn(async () => {
      throw new Error("Ollama is not running");
    });
    const r = await postProcessDictation(
      "So anyway my sister's car needs new tires and I must call the garage tomorrow.",
      { repeats: "on", ramble: true, ctx, chat },
    );
    expect(r.needsReview).toBe(false);
    expect(r.text).toContain("tires");
    expect(r.rambleError).toMatch(/not running/);
  });
});

describe("buildRambleContext", () => {
  it("uses project name, genre, bible names and the chapter's outline summary", () => {
    const bible = emptyStoryBibleData();
    bible.overview.genre = "gothic";
    bible.overview.subgenre = "mystery";
    bible.characters.push({ name: "Elias", aliases: [] } as never);
    bible.plot.outlineChapters = [
      { id: "o1", title: "Ch1", summary: "Elias arrives.", documentId: "doc1", pov: "", tense: "" },
    ];
    const c = buildRambleContext(bible, "The Greywater Light", "doc1");
    expect(c.title).toBe("The Greywater Light");
    expect(c.genre).toBe("gothic mystery");
    expect(c.names).toContain("Elias");
    expect(c.summary).toBe("Elias arrives.");
  });
  it("falls back to the braindump when the chapter has no outline entry", () => {
    const bible = emptyStoryBibleData();
    bible.overview.braindump = "A keeper and a drowned ship.";
    const c = buildRambleContext(bible, "T", "nope");
    expect(c.summary).toBe("A keeper and a drowned ship.");
  });
});
