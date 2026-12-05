import { describe, expect, it, vi } from "vitest";
import {
  buildRamblePrompt,
  classifyRambles,
  heuristicOnTopic,
  parseRambleResponse,
  planRambleProvider,
  segmentTranscript,
  splitKept,
  type RambleContext,
} from "@/domain/stt/rambleFilter";

const ctx: RambleContext = {
  title: "The Greywater Light",
  genre: "gothic mystery",
  names: ["Elias", "Mirelle", "Tamsin", "Orsk Thorne", "Greywater Point"],
  summary:
    "Elias, the new lighthouse keeper, discovers that Mirelle has been hiding letters about the drowned ship.",
};

/** On-topic story speech (what the author is dictating). */
const ON = [
  "Elias climbed the spiral stairs to the lantern room and found the lamp already burning.",
  "Mirelle stood at the window with the letters clutched against her coat.",
  "The storm rolled in over Greywater Point and the old lighthouse keeper locked the door.",
  "Tamsin said the drowned ship had never carried any cargo at all.",
  "Orsk Thorne watched them from the cliff path, saying nothing.",
  "In the morning the letter still lay unopened on the table and the lamp was cold.",
];

/** Unrelated rambling a confused / distracted speaker might produce. */
const OFF = [
  "So anyway my sister's car needs new tires and I have to call the garage tomorrow.",
  "Did I remember to buy milk and some bread at the grocery store this afternoon?",
  "I think the football game starts at seven and I forgot to charge my phone.",
  "Honestly the internet bill went up again and I need to ask about the discount.",
  "Remind me to book the dentist and also water the plants on the balcony.",
];

describe("segmentTranscript", () => {
  it("groups sentences into small numbered chunks", () => {
    const text = ON.join(" ");
    const segs = segmentTranscript(text, 30);
    expect(segs.length).toBeGreaterThan(1);
    expect(segs.map((s) => s.id)).toEqual(segs.map((_, i) => i + 1));
    expect(segs.map((s) => s.text).join(" ")).toBe(text);
    for (const s of segs) expect(s.text.split(/\s+/).length).toBeLessThanOrEqual(45);
  });
  it("never splits mid-sentence and keeps one long sentence whole", () => {
    const long = Array.from({ length: 70 }, (_, i) => `word${i}`).join(" ") + ".";
    const segs = segmentTranscript(`Short one. ${long} Another short.`, 30);
    expect(segs.some((s) => s.text === long)).toBe(true);
  });
  it("empty text gives no segments", () => {
    expect(segmentTranscript("   ", 30)).toEqual([]);
  });
});

describe("heuristicOnTopic (no AI)", () => {
  it("accepts story sentences that mention Story Bible names or story vocabulary", () => {
    for (const s of ON) expect(heuristicOnTopic(s, ctx), s).toBe(true);
  });
  it("never accepts the unrelated rambles", () => {
    for (const s of OFF) expect(heuristicOnTopic(s, ctx), s).toBe(false);
  });
  it("matches names case-insensitively on whole words only", () => {
    expect(heuristicOnTopic("then elias laughed softly at the whole thing again", ctx)).toBe(true);
    expect(heuristicOnTopic("the eliasberg report was filed under taxes and fees", ctx)).toBe(false);
  });
  it("very short snippets are treated as on-topic (not worth a model call)", () => {
    expect(heuristicOnTopic("Okay then.", ctx)).toBe(true);
  });
});

describe("buildRamblePrompt", () => {
  it("is small, includes only light story context and the numbered segments", () => {
    const segs = segmentTranscript(ON.join(" ") + " " + OFF.join(" "), 30);
    const p = buildRamblePrompt(segs, ctx);
    expect(p.system).toMatch(/on|off/i);
    expect(p.prompt).toContain("The Greywater Light");
    expect(p.prompt).toContain("gothic mystery");
    expect(p.prompt).toContain("Mirelle");
    expect(p.prompt).toMatch(/\[1\]/);
    expect(p.prompt.length).toBeLessThan(4000);
  });
  it("caps the summary and the name list", () => {
    const big: RambleContext = {
      ...ctx,
      summary: "x".repeat(5000),
      names: Array.from({ length: 200 }, (_, i) => `Name${i}`),
    };
    const p = buildRamblePrompt([{ id: 1, text: "Hello there." }], big);
    expect(p.prompt.length).toBeLessThan(3000);
    expect(p.prompt).not.toContain("Name150");
  });
});

describe("parseRambleResponse", () => {
  it("reads a JSON array", () => {
    const m = parseRambleResponse('[{"id":1,"label":"on"},{"id":2,"label":"off"},{"id":3,"label":"unsure"}]', [1, 2, 3]);
    expect(m).toEqual({ 1: "on", 2: "off", 3: "unsure" });
  });
  it("tolerates fences, prose around it and synonyms", () => {
    const raw = 'Sure!\n```json\n[{"id":1,"label":"on-topic"},{"id":2,"label":"Off-topic"}]\n```';
    expect(parseRambleResponse(raw, [1, 2])).toEqual({ 1: "on", 2: "off" });
  });
  it("accepts an id->label object", () => {
    expect(parseRambleResponse('{"1":"off","2":"on"}', [1, 2])).toEqual({ 1: "off", 2: "on" });
  });
  it("anything missing or garbled becomes unsure (never silently on)", () => {
    expect(parseRambleResponse("I cannot do that", [1, 2])).toEqual({ 1: "unsure", 2: "unsure" });
    expect(parseRambleResponse('[{"id":1,"label":"banana"}]', [1, 2])).toEqual({ 1: "unsure", 2: "unsure" });
    expect(parseRambleResponse('[{"id":9,"label":"off"}]', [1])).toEqual({ 1: "unsure" });
  });
  it("salvages complete answers from a reply cut off mid-array (token cap)", () => {
    const cut = '[{"id":1,"label":"on"},{"id":2,"label":"off"},{"id":3,"lab';
    expect(parseRambleResponse(cut, [1, 2, 3, 4])).toEqual({ 1: "on", 2: "off", 3: "unsure", 4: "unsure" });
  });
  it("salvages from fenced, cut-off and reordered-key replies", () => {
    expect(parseRambleResponse('```json\n[{"label":"off","id":1},{"id":2,"label":"on"', [1, 2])).toEqual({ 1: "off", 2: "on" });
  });
  it("small models: a bare array of labels maps by position when the count matches", () => {
    expect(parseRambleResponse('["off", "unsure", "on"]', [4, 5, 9])).toEqual({ 4: "off", 5: "unsure", 9: "on" });
    expect(parseRambleResponse('[{"label":"on"},{"label":"Off-topic"}]', [1, 2])).toEqual({ 1: "on", 2: "off" });
  });
  it("small models: [id,\"label\"] pairs, one per line (real llama3.2:3b reply)", () => {
    expect(parseRambleResponse('[2,"off"]\n[3,"on"]', [2, 3])).toEqual({ 2: "off", 3: "on" });
    expect(parseRambleResponse('[[2,"off"],[3,"on"]]', [2, 3])).toEqual({ 2: "off", 3: "on" });
  });
  it("a bare label array of the wrong length is not guessed at", () => {
    expect(parseRambleResponse('["off","on"]', [1, 2, 3])).toEqual({ 1: "unsure", 2: "unsure", 3: "unsure" });
    expect(parseRambleResponse('["off","on","on","on"]', [1, 2, 3])).toEqual({ 1: "unsure", 2: "unsure", 3: "unsure" });
  });
  it("a bare array with an unknown word stays unsure for that slot", () => {
    expect(parseRambleResponse('["off","banana"]', [1, 2])).toEqual({ 1: "off", 2: "unsure" });
  });
  it("a salvaged 'off' is never invented from prose", () => {
    expect(parseRambleResponse("Segment 1 is off topic, segment 2 is fine.", [1, 2])).toEqual({ 1: "unsure", 2: "unsure" });
  });
});

describe("planRambleProvider", () => {
  it("local and hybrid stay on this computer (Ollama)", () => {
    for (const mode of ["local", "hybrid"] as const) {
      const p = planRambleProvider({ mode, cloudProvider: "grok", ollamaModel: "llama3.1" });
      expect(p.provider).toBe("local");
      expect(p.leavesComputer).toBe(false);
      expect(p.label).toMatch(/stays on this computer/i);
    }
  });
  it("only an explicit cloud choice leaves the computer, and says so", () => {
    const p = planRambleProvider({ mode: "cloud", cloudProvider: "openai", ollamaModel: "llama3.1" });
    expect(p.provider).toBe("cloud");
    expect(p.leavesComputer).toBe(true);
    expect(p.label).toMatch(/sent to openai/i);
    expect(p.label).toMatch(/leaves this computer/i);
  });
});

describe("classifyRambles", () => {
  const chatFor = (offWords: string[]) =>
    vi.fn(async (_system: string, prompt: string) => {
      const items = [...prompt.matchAll(/\[(\d+)\]\s*([^\n]+)/g)].map((m) => ({
        id: Number(m[1]),
        label: offWords.some((w) => m[2]!.toLowerCase().includes(w)) ? "off" : "on",
      }));
      return JSON.stringify(items);
    });

  it("skips the model entirely when everything is clearly on-topic", async () => {
    const chat = chatFor(["tires"]);
    const r = await classifyRambles(ON.join(" "), ctx, { chat });
    expect(chat).not.toHaveBeenCalled();
    expect(r.skippedAi).toBe(true);
    expect(r.segments.every((s) => s.label === "on" && s.keep)).toBe(true);
  });

  it("asks the model only about segments the heuristic could not vouch for", async () => {
    const chat = chatFor(["tires", "milk", "football", "internet", "dentist"]);
    const text = [ON[0], OFF[0], ON[1], OFF[1]].join(" ");
    const r = await classifyRambles(text, ctx, { chat });
    expect(chat).toHaveBeenCalledTimes(1);
    const prompt = chat.mock.calls[0]![1];
    expect(prompt).not.toContain("lantern room"); // on-topic text is not sent
    expect(prompt).toContain("tires");
    const off = r.segments.filter((s) => s.label === "off");
    expect(off.length).toBeGreaterThanOrEqual(1);
    for (const s of off) expect(s.keep).toBe(false);
    for (const s of r.segments.filter((x) => x.label === "on")) expect(s.keep).toBe(true);
  });

  it("holds out 'unsure' by default too", async () => {
    const chat = vi.fn(async () => '[{"id":1,"label":"unsure"}]');
    const r = await classifyRambles("My sister's car needs new tires again.", ctx, { chat, minWords: 3 });
    expect(r.segments[0]!.label).toBe("unsure");
    expect(r.segments[0]!.keep).toBe(false);
  });

  it("a model failure inserts everything (never loses or hides text) and reports it", async () => {
    const chat = vi.fn(async () => {
      throw new Error("Ollama is not running");
    });
    const r = await classifyRambles(OFF[0]!, ctx, { chat, minWords: 3 });
    expect(r.error).toMatch(/not running/);
    expect(r.segments.every((s) => s.keep)).toBe(true);
  });

  it("batches large transcripts into several small prompts", async () => {
    const chat = chatFor(["tires"]);
    const text = Array.from({ length: 20 }, () => OFF[0]).join(" ");
    await classifyRambles(text, ctx, { chat, batchSize: 5 });
    expect(chat.mock.calls.length).toBeGreaterThan(1);
    for (const c of chat.mock.calls) expect(c[1].length).toBeLessThan(4000);
  });
});

describe("splitKept", () => {
  it("joins kept segments and returns the rest for the Set aside list", () => {
    const { kept, setAside } = splitKept([
      { id: 1, text: "Elias climbed the stairs.", label: "on", source: "heuristic", keep: true },
      { id: 2, text: "Buy milk.", label: "off", source: "ai", keep: false },
      { id: 3, text: "Mirelle waited.", label: "on", source: "heuristic", keep: true },
    ]);
    expect(kept).toBe("Elias climbed the stairs. Mirelle waited.");
    expect(setAside.map((s) => s.text)).toEqual(["Buy milk."]);
  });
  it("respects a user override (off-topic segment toggled to Keep)", () => {
    const { kept } = splitKept([
      { id: 1, text: "A.", label: "off", source: "ai", keep: true },
    ]);
    expect(kept).toBe("A.");
  });
});

/** What Whisper really returned for a clip with no pauses (one comma-joined sentence). */
const GLUED =
  "Elias climbed the spiral stairs of the lighthouse at Greywater Point, anyway I really need to pay my taxes before Friday and renew the car insurance, Mirelle waited below holding the lantern.";

describe("long sentences: single name hit does not vouch (heuristicOnTopic)", () => {
  it("does not vouch a long sentence that only names one Story Bible entry", () => {
    const t =
      "Elias said that after the long drive he really needed to pay the taxes and renew the car insurance and call the garage about the tires tomorrow morning.";
    expect(t.split(" ").length).toBeGreaterThan(24);
    expect(heuristicOnTopic(t, ctx)).toBe(false);
    expect(heuristicOnTopic("Elias said he needed to pay the taxes and renew the car insurance.", ctx)).toBe(true);
  });
  it("still vouches a short sentence on one name hit", () => {
    expect(heuristicOnTopic("Elias laughed and then told me about the taxes.", ctx)).toBe(true);
  });
  it("vouches a long sentence that names two different entries", () => {
    const t =
      "Elias climbed the spiral stairs of the lighthouse and Mirelle waited below holding the lantern while the storm shook every single window in the tower.";
    expect(heuristicOnTopic(t, ctx)).toBe(true);
  });
  it("vouches a long sentence with a name plus strong story vocabulary", () => {
    const t =
      "Elias carried the lamp up the stairs and kept thinking about the drowned ship and the letters Mirelle had hidden in the old chest for years.";
    expect(heuristicOnTopic(t, ctx)).toBe(true);
  });
});

describe("segmentTranscript with clauses", () => {
  it("splits one long comma-joined sentence into clause segments (text preserved)", () => {
    const segs = segmentTranscript(GLUED, 20, { clauses: true });
    expect(segs.length).toBeGreaterThanOrEqual(3);
    expect(segs.map((s) => s.text).join(" ")).toBe(GLUED);
    expect(segs.some((s) => s.text.includes("taxes") && !s.text.includes("Greywater"))).toBe(true);
  });
  it("never leaves a clause under six words (small bits are merged)", () => {
    const t =
      "Elias climbed the spiral stairs of the lighthouse at Greywater Point, yes, and then, well, the lamp was already burning brightly in the lantern room.";
    for (const s of segmentTranscript(t, 20, { clauses: true })) {
      expect(s.text.split(/\s+/).length).toBeGreaterThanOrEqual(6);
    }
  });
  it("tiny sentences are grouped exactly as without the option", () => {
    const text = "Okay then. Fine. Yes. Right.";
    expect(segmentTranscript(text, 30, { clauses: true })).toEqual(segmentTranscript(text, 30));
  });
  it("splits before 'anyway' and 'by the way' when there is no comma", () => {
    const t =
      "Elias climbed the spiral stairs of the lighthouse at Greywater Point anyway I really need to pay my taxes before Friday by the way Mirelle waited below holding the lantern";
    const segs = segmentTranscript(t, 20, { clauses: true });
    expect(segs.map((s) => s.text).join(" ")).toBe(t);
    expect(segs.length).toBeGreaterThanOrEqual(3);
  });
  it("a long sentence with no split points stays whole", () => {
    const long = Array.from({ length: 40 }, (_, i) => `word${i}`).join(" ") + ".";
    const segs = segmentTranscript(long, 20, { clauses: true });
    expect(segs).toHaveLength(1);
  });
});

describe("classifyRambles: ramble glued into one long sentence", () => {
  it("holds out only the taxes clause and keeps the story clauses", async () => {
    const chat = vi.fn(async (_s: string, prompt: string) =>
      JSON.stringify(
        [...prompt.matchAll(/\[(\d+)\]\s*([^\n]+)/g)].map((m) => ({
          id: Number(m[1]),
          label: /taxes|insurance/i.test(m[2]!) ? "off" : "on",
        })),
      ),
    );
    const r = await classifyRambles(GLUED, ctx, { chat });
    expect(chat).toHaveBeenCalledTimes(1);
    const sent = chat.mock.calls[0]![1];
    expect(sent).toContain("taxes");
    expect(sent).not.toContain("lantern"); // Mirelle clause vouched by name
    expect(sent).not.toContain("spiral");
    const off = r.segments.filter((s) => !s.keep);
    expect(off.map((s) => s.text).join(" ")).toMatch(/taxes/);
    const { kept, setAside } = splitKept(r.segments);
    expect(kept).toContain("Greywater Point");
    expect(kept).toContain("Mirelle waited below holding the lantern.");
    expect(kept).not.toContain("taxes");
    expect(setAside.length).toBeGreaterThanOrEqual(1);
  });
  it("without a model nothing is lost: all clauses are kept and rejoin to the original", async () => {
    const chat = vi.fn(async () => {
      throw new Error("Ollama is not running");
    });
    const r = await classifyRambles(GLUED, ctx, { chat });
    expect(r.error).toBeTruthy();
    expect(splitKept(r.segments).kept).toBe(GLUED);
  });
  it("a legit long story sentence with names in every clause is never sent", async () => {
    const chat = vi.fn(async () => "[]");
    const t =
      "Elias climbed the spiral stairs of the lighthouse at Greywater Point, Mirelle waited below holding the lantern, and Tamsin watched the drowned ship from the cliff.";
    const r = await classifyRambles(t, ctx, { chat });
    expect(chat).not.toHaveBeenCalled();
    expect(r.skippedAi).toBe(true);
  });
});

describe("segmentTranscript with clauses: one sentence per segment", () => {
  it("a ramble next to a story sentence is never in the same segment", () => {
    const a = "She ran to the market before noon.";
    const b = "Remind me to buy groceries and fix the wifi router.";
    const c = "He closed the door behind him.";
    const segs = segmentTranscript(`${a} ${b} ${c}`, 20, { clauses: true });
    expect(segs.map((s) => s.text)).toEqual([a, b, c]);
  });
  it("tiny sentences (under 6 words) still group with a neighbour", () => {
    const segs = segmentTranscript("Okay then. Fine. Elias climbed the spiral stairs of the lighthouse.", 20, { clauses: true });
    expect(segs.map((s) => s.text)).toEqual(["Okay then. Fine.", "Elias climbed the spiral stairs of the lighthouse."]);
  });
  it("without the option, sentences still group as before", () => {
    expect(segmentTranscript(`${ON[0]} ${ON[1]}`, 60)).toHaveLength(1);
  });
  it("classifyRambles holds only the ramble sentence between two story sentences", async () => {
    const chat = vi.fn(async (_s: string, prompt: string) =>
      JSON.stringify([...prompt.matchAll(/\[(\d+)\]\s*([^\n]+)/g)].map((m) => ({ id: Number(m[1]), label: /tires/.test(m[2]!) ? "off" : "on" }))),
    );
    const r = await classifyRambles(`${ON[2]} ${OFF[0]} ${ON[3]}`, ctx, { chat });
    const { kept, setAside } = splitKept(r.segments);
    expect(setAside.map((s) => s.text)).toEqual([OFF[0]]);
    expect(kept).toBe(`${ON[2]} ${ON[3]}`);
  });
});

describe("recheck of unsure segments, one at a time", () => {
  const SEGS = [OFF[0]!, OFF[1]!, OFF[2]!, OFF[3]!, OFF[4]!].join(" ");
  /** Batch calls (several "[n]" lines) answer with `batch`; single-segment calls with `single(text)`. */
  const fake = (batch: (ids: number[]) => string, single: (text: string, id: number) => string) =>
    vi.fn(async (_s: string, prompt: string, _o?: { maxTokens?: number }) => {
      const segs = [...prompt.matchAll(/^\[(\d+)\] (.*)$/gm)].map((m) => ({ id: Number(m[1]), text: m[2]! }));
      return segs.length === 1 ? single(segs[0]!.text, segs[0]!.id) : batch(segs.map((s) => s.id));
    });
  const allUnsure = (ids: number[]) => JSON.stringify(ids.map((id) => ({ id, label: "unsure" })));

  it("re-asks every unsure segment alone and takes a settled label", async () => {
    const chat = fake(allUnsure, (t) => (/tires|dentist/.test(t) ? "off" : "on"));
    const r = await classifyRambles(SEGS, ctx, { chat, minWords: 3 });
    const single = chat.mock.calls.filter((c) => (c[1].match(/^\[\d+\]/gm) ?? []).length === 1);
    expect(single).toHaveLength(5);
    expect(r.recheck).toMatchObject({ asked: 5, resolved: 5, stillUnsure: 0, skipped: 0, failed: false });
    for (const s of r.segments) {
      expect(s.rechecked).toBe(true);
      expect(s.keep).toBe(s.label === "on");
      expect(["on", "off"]).toContain(s.label);
    }
    expect(r.segments.some((s) => s.label === "off" && !s.keep)).toBe(true);
    expect(r.segments.some((s) => s.label === "on" && s.keep)).toBe(true);
  });

  it("uses the same tiny context, only that segment, and a tiny token cap", async () => {
    const chat = fake(allUnsure, () => "off");
    await classifyRambles(OFF[0]!, ctx, { chat, minWords: 3 });
    // first call is the batch of one segment; the recheck is the second call
    expect(chat).toHaveBeenCalledTimes(2);
    const [system, prompt, opts] = chat.mock.calls[1]!;
    expect(prompt).toContain("Story title: The Greywater Light");
    expect(prompt).toContain("Characters and places:");
    expect(prompt).toContain(OFF[0]!);
    expect((prompt.match(/^\[\d+\]/gm) ?? []).length).toBe(1);
    expect(system).toMatch(/ONE word/i);
    expect(opts?.maxTokens).toBeLessThanOrEqual(16);
    expect(chat.mock.calls[0]![2]?.maxTokens).toBeUndefined();
  });

  it("wrong-count batch fallbacks are re-asked too", async () => {
    const chat = fake(() => '["off"]', (t) => (/tires|milk/.test(t) ? "off" : "on"));
    const r = await classifyRambles(SEGS, ctx, { chat, minWords: 3 });
    expect(r.recheck?.asked).toBe(5);
    expect(r.segments.every((s) => s.rechecked && s.label !== "unsure")).toBe(true);
  });

  it("hard cap: at most 8 extra calls by default; the rest stay held as unsure", async () => {
    const text = Array.from({ length: 12 }, (_, i) => `${OFF[i % 5]} Number ${i} please.`).join(" ");
    const chat = fake(allUnsure, () => "on");
    const r = await classifyRambles(text, ctx, { chat, minWords: 3, maxWords: 1 });
    const unsureBefore = r.segments.filter((s) => s.source === "ai").length;
    const singles = chat.mock.calls.filter((c) => (c[1].match(/^\[\d+\]/gm) ?? []).length === 1).length;
    expect(unsureBefore).toBeGreaterThan(8);
    expect(singles).toBe(8);
    expect(r.recheck).toMatchObject({ asked: 8, resolved: 8, skipped: unsureBefore - 8 });
    const left = r.segments.filter((s) => s.source === "ai" && !s.rechecked);
    expect(left).toHaveLength(unsureBefore - 8);
    for (const s of left) expect([s.label, s.keep]).toEqual(["unsure", false]);
  });

  it("recheckMax is respected and 0 turns the recheck off", async () => {
    const chat = fake(allUnsure, () => "on");
    const r2 = await classifyRambles(SEGS, ctx, { chat, minWords: 3, recheckMax: 2 });
    expect(r2.recheck).toMatchObject({ asked: 2, skipped: 3 });
    const chat0 = fake(allUnsure, () => "on");
    const r0 = await classifyRambles(SEGS, ctx, { chat: chat0, minWords: 3, recheckMax: 0 });
    expect(r0.recheck).toMatchObject({ asked: 0 });
    expect(r0.segments.every((s) => s.label === "unsure" && !s.keep && !s.rechecked)).toBe(true);
  });

  it("all still unsure: everything stays held for review, nothing is auto-removed or deleted", async () => {
    const chat = fake(allUnsure, () => "unsure");
    const r = await classifyRambles(SEGS, ctx, { chat, minWords: 3 });
    expect(r.recheck).toMatchObject({ asked: 5, resolved: 0, stillUnsure: 5 });
    expect(r.segments.every((s) => s.label === "unsure" && !s.keep)).toBe(true);
    const { kept, setAside } = splitKept(r.segments);
    expect(kept).toBe("");
    expect(setAside.map((s) => s.text).join(" ")).toBe(SEGS);
  });

  it("a failed call stops the recheck; earlier answers stand, the rest stay held", async () => {
    let n = 0;
    const chat = fake(allUnsure, () => {
      n++;
      if (n === 3) throw new Error("Ollama died");
      return "on";
    });
    const r = await classifyRambles(SEGS, ctx, { chat, minWords: 3 });
    expect(r.error).toBeUndefined();
    expect(r.recheck).toMatchObject({ asked: 3, resolved: 2, failed: true });
    expect(r.segments.filter((s) => s.label === "on" && s.keep)).toHaveLength(2);
    const held = r.segments.filter((s) => s.label === "unsure");
    expect(held).toHaveLength(3);
    expect(held.every((s) => !s.keep)).toBe(true);
    expect(n).toBe(3); // did not keep hammering a dead model
  });

  it("reads one word, a quoted word, 'off-topic', or a JSON array; prose is never taken as a label", async () => {
    const replies = ['"off".', "On-topic", '[{"id":3,"label":"off"}]', "On the other hand I cannot tell.", ""];
    let i = 0;
    const chat = fake(allUnsure, () => replies[i++]!);
    const r = await classifyRambles(SEGS, ctx, { chat, minWords: 3 });
    expect(r.segments.map((s) => s.label)).toEqual(["off", "on", "off", "unsure", "unsure"]);
    expect(r.segments[3]!.label).toBe("unsure");
    expect(r.segments[4]!.label).toBe("unsure");
    expect(r.segments[0]!.keep).toBe(false);
    expect(r.segments[1]!.keep).toBe(true);
  });

  it("segments the batch already settled (on/off) are never re-asked or changed", async () => {
    const chat = fake(
      (ids) => JSON.stringify(ids.map((id, k) => ({ id, label: k === 0 ? "on" : k === 1 ? "off" : "unsure" }))),
      () => "on",
    );
    const r = await classifyRambles(SEGS, ctx, { chat, minWords: 3, batchSize: 8 });
    expect(r.recheck?.asked).toBe(3);
    expect(r.segments[0]).toMatchObject({ label: "on", keep: true });
    expect(r.segments[0]!.rechecked).toBeFalsy();
    expect(r.segments[1]).toMatchObject({ label: "off", keep: false });
    expect(r.segments[1]!.rechecked).toBeFalsy();
  });

  it("empty text and an all-on-topic dictation make no calls at all", async () => {
    const chat = fake(allUnsure, () => "on");
    const e = await classifyRambles("   ", ctx, { chat });
    expect(e.segments).toEqual([]);
    expect(e.recheck).toMatchObject({ asked: 0 });
    const a = await classifyRambles(ON.join(" "), ctx, { chat });
    expect(a.recheck).toMatchObject({ asked: 0 });
    expect(chat).not.toHaveBeenCalled();
  });

  it("when the batch itself fails there is no recheck (everything is inserted, as before)", async () => {
    const chat = vi.fn(async () => {
      throw new Error("Ollama is not running");
    });
    const r = await classifyRambles(SEGS, ctx, { chat, minWords: 3 });
    expect(r.error).toMatch(/not running/);
    expect(chat).toHaveBeenCalledTimes(1);
    expect(r.recheck).toMatchObject({ asked: 0 });
    expect(r.segments.every((s) => s.keep)).toBe(true);
  });
});
