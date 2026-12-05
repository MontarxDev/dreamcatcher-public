import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * End-to-end over real HTTP against a local MOCK model (Ollama /api/chat and
 * OpenAI-style /v1/chat/completions). The mock labels by keywords, so these
 * tests prove the plumbing, prompt size/contents and fail-safe behavior — NOT
 * how accurate a real model is.
 */

let settings = {
  mode: "local" as "local" | "cloud" | "hybrid",
  cloudProvider: "grok",
  ollamaBaseUrl: "http://127.0.0.1:0",
  ollamaModel: "mock-model",
};
vi.mock("@/ai/router", () => ({
  callAI: vi.fn(async () => {
    throw new Error("cloud must not be used");
  }),
  getAiSettings: () => settings,
}));

import { classifyRambles, splitKept, type RambleContext } from "@/domain/stt/rambleFilter";
import { makeRambleChat } from "@/domain/voiceAi/rambleChat";

const OFF_WORDS = /\b(taxes|insurance|recipe|football|groceries|dentist|mortgage|tires|garage|laundry|wifi)\b/i;
const MAYBE_WORDS = /\b(i guess|whatever|not sure)\b/i;

type Seen = { url: string; body: { messages: Array<{ role: string; content: string }>; options?: { num_predict?: number } } };
let seen: Seen[] = [];
let mode: "ok" | "truncate" | "garbage" | "fail" | "wrongcount" | "failsingle" = "ok";
let server: http.Server;

function answer(prompt: string): string {
  const segs = [...prompt.matchAll(/^\[(\d+)\] (.*)$/gm)].map((m) => ({ id: Number(m[1]), text: m[2]! }));
  const arr = segs.map((s) => ({
    id: s.id,
    label: OFF_WORDS.test(s.text) ? "off" : MAYBE_WORDS.test(s.text) ? "unsure" : "on",
  }));
  const json = JSON.stringify(arr);
  if (mode === "truncate") return json.slice(0, Math.max(10, Math.floor(json.length * 0.55)));
  if (mode === "garbage") return "Sorry, I can't help with that.";
  return json;
}

beforeAll(async () => {
  server = http.createServer((req, res) => {
    let raw = "";
    req.on("data", (c) => (raw += c));
    req.on("end", () => {
      const body = JSON.parse(raw || "{}") as Seen["body"];
      seen.push({ url: req.url ?? "", body });
      if (mode === "fail") {
        res.writeHead(500);
        return res.end("boom");
      }
      const user = body.messages.find((m) => m.role === "user")?.content ?? "";
      const single = (user.match(/^\[\d+\] /gm) ?? []).length === 1;
      if (mode === "failsingle" && single) {
        res.writeHead(500);
        return res.end("boom");
      }
      let text = answer(user);
      if (mode === "wrongcount" && !single) text = '["on"]';
      if ((mode === "wrongcount" || mode === "failsingle") && single) {
        text = OFF_WORDS.test(user) ? "off" : MAYBE_WORDS.test(user) ? "unsure" : "on";
      }
      res.writeHead(200, { "Content-Type": "application/json" });
      if (req.url === "/api/chat") return res.end(JSON.stringify({ message: { role: "assistant", content: text } }));
      return res.end(JSON.stringify({ choices: [{ message: { role: "assistant", content: text } }] }));
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  settings = { ...settings, ollamaBaseUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}` };
});
afterAll(() => new Promise<void>((r) => server.close(() => r())));
beforeEach(() => {
  seen = [];
  mode = "ok";
});

const ctx: RambleContext = {
  title: "The Greywater Lamp",
  genre: "gothic mystery",
  names: ["Elias Pell", "Mara", "Greywater Point", "Tamsin"],
  summary: "Elias returns to the lighthouse at Greywater Point and finds the lamp lit by day.",
};

const STORY_NAMED = "Elias climbed the spiral stairs of the lighthouse while Mara waited below in the dark.";
const STORY_VOCAB = "The lighthouse lamp flickered twice and then burned steady, though nobody had lit it that morning.";
const STORY_PLAIN =
  "He looked out across the grey water and felt the old fear returning to his chest like a tide.";
const RAMBLE_1 = "Anyway I really need to pay my taxes before Friday and also renew the car insurance.";
const RAMBLE_2 = "Oh and the football game last night was ridiculous, we should find a good recipe for the party.";
const RAMBLE_3 = "I should call the dentist about the appointment and check the laundry before we leave.";
const MAYBE = "I guess it could be about something else, whatever, I am not sure about this part.";

const transcript = [STORY_NAMED, RAMBLE_1, STORY_VOCAB, STORY_PLAIN, RAMBLE_2, RAMBLE_3, MAYBE].join(" ");

describe("ramble filter against a local mock model (real HTTP)", () => {
  it("holds out rambles and unsure text, keeps the story, sends only what the heuristic can't vouch for", async () => {
    const res = await classifyRambles(transcript, ctx, { chat: makeRambleChat(), maxWords: 20 });
    const { kept, setAside } = splitKept(res.segments);
    expect(kept).toContain("Elias climbed");
    expect(kept).toContain("The lighthouse lamp flickered");
    expect(kept).toContain("felt the old fear");
    expect(kept).not.toMatch(/taxes|football|dentist/);
    const aside = setAside.map((s) => s.text).join(" ");
    expect(aside).toContain("taxes");
    expect(aside).toContain("football");
    expect(aside).toContain("dentist");
    expect(res.segments.some((s) => s.label === "unsure" && !s.keep)).toBe(true);
    expect(res.error).toBeUndefined();
    // nothing lost: every word of the transcript is in either kept or set-aside
    const words = (t: string) => t.split(/\s+/).filter(Boolean).length;
    expect(words(kept) + setAside.reduce((n, s) => n + words(s.text), 0)).toBe(words(transcript));
  });

  it("never sends text the heuristic already vouched for, and never more than tiny context", async () => {
    await classifyRambles(transcript, ctx, { chat: makeRambleChat(), maxWords: 20 });
    expect(seen.length).toBeGreaterThan(0);
    for (const r of seen) {
      expect(r.url).toBe("/api/chat");
      const prompt = r.body.messages.map((m) => m.content).join("\n");
      expect(prompt).not.toContain("Elias climbed the spiral stairs");
      expect(prompt).not.toContain("The lighthouse lamp flickered twice");
      expect(prompt).toContain("The Greywater Lamp");
      expect(prompt).toContain("Greywater Point");
      expect(prompt.length).toBeLessThan(2500);
    }
  });

  it("an all-story dictation makes zero model calls", async () => {
    const res = await classifyRambles([STORY_NAMED, STORY_VOCAB].join(" "), ctx, { chat: makeRambleChat() });
    expect(res.aiCalls).toBe(0);
    expect(seen).toHaveLength(0);
    expect(res.segments.every((s) => s.keep)).toBe(true);
  });

  it("a reply cut off by the token cap keeps what was answered and holds the rest as unsure (nothing deleted)", async () => {
    mode = "truncate";
    const res = await classifyRambles(transcript, ctx, { chat: makeRambleChat(), maxWords: 20, batchSize: 8 });
    const { kept, setAside } = splitKept(res.segments);
    const all = (kept + " " + setAside.map((s) => s.text).join(" ")).split(/\s+/).filter(Boolean).length;
    expect(all).toBe(transcript.split(/\s+/).length);
    expect(res.segments.some((s) => s.label === "unsure")).toBe(true);
    expect(res.error).toBeUndefined();
  });

  it("garbage replies hold everything the model was asked about as unsure — not silently kept as on-topic", async () => {
    mode = "garbage";
    const res = await classifyRambles(transcript, ctx, { chat: makeRambleChat(), maxWords: 20 });
    const asked = res.segments.filter((s) => s.source === "ai");
    expect(asked.length).toBeGreaterThan(0);
    expect(asked.every((s) => s.label === "unsure" && !s.keep)).toBe(true);
  });

  it("server errors: nothing is held out and the error is reported", async () => {
    mode = "fail";
    const res = await classifyRambles(transcript, ctx, { chat: makeRambleChat(), maxWords: 20 });
    expect(res.error).toBeTruthy();
    expect(res.segments.every((s) => s.keep)).toBe(true);
  });

  it("local mode never calls the cloud router", async () => {
    const { callAI } = await import("@/ai/router");
    await classifyRambles(transcript, ctx, { chat: makeRambleChat(), maxWords: 20 });
    expect(callAI).not.toHaveBeenCalled();
  });
});

describe("one-at-a-time recheck against a local mock model (real HTTP)", () => {
  const isSingle = (r: Seen) => (r.body.messages.map((m) => m.content).join("\n").match(/^\[\d+\] /gm) ?? []).length === 1;

  it("a wrong-count batch answer is repaired by asking each unsure segment alone", async () => {
    mode = "wrongcount";
    const res = await classifyRambles(transcript, ctx, { chat: makeRambleChat(), maxWords: 20 });
    const { kept, setAside } = splitKept(res.segments);
    expect(res.error).toBeUndefined();
    expect(res.recheck.asked).toBeGreaterThan(0);
    expect(res.recheck.asked).toBeLessThanOrEqual(8);
    expect(kept).toContain("felt the old fear");
    expect(kept).not.toMatch(/taxes|football|dentist/);
    const aside = setAside.map((s) => s.text).join(" ");
    expect(aside).toMatch(/taxes/);
    expect(aside).toMatch(/football/);
    // the mock is unsure about MAYBE text even alone: it stays held, never removed
    const maybe = res.segments.find((s) => s.text.includes("I guess"));
    expect(maybe).toMatchObject({ label: "unsure", keep: false });
    const words = (t: string) => t.split(/\s+/).filter(Boolean).length;
    expect(words(kept) + setAside.reduce((n, s) => n + words(s.text), 0)).toBe(words(transcript));
  });

  it("re-check requests are tiny: one segment, same context, 12-token cap; batches keep 600", async () => {
    mode = "wrongcount";
    await classifyRambles(transcript, ctx, { chat: makeRambleChat(), maxWords: 20 });
    const singles = seen.filter(isSingle);
    const batches = seen.filter((r) => !isSingle(r));
    expect(singles.length).toBeGreaterThan(0);
    for (const r of singles) {
      expect(r.body.options?.num_predict).toBe(12);
      const prompt = r.body.messages.map((m) => m.content).join("\n");
      expect(prompt).toContain("The Greywater Lamp");
      expect(prompt).not.toContain("Elias climbed the spiral stairs");
      expect(prompt.length).toBeLessThan(1500);
    }
    for (const r of batches) expect(r.body.options?.num_predict).toBe(600);
  });

  it("the cap holds over HTTP: never more than 8 extra requests", async () => {
    mode = "wrongcount";
    const many = Array.from({ length: 15 }, (_, i) => `${RAMBLE_1} Part ${i} of the long aside continues here.`).join(" ");
    const res = await classifyRambles(many, ctx, { chat: makeRambleChat(), maxWords: 20 });
    expect(seen.filter(isSingle).length).toBe(8);
    expect(res.recheck.skipped).toBeGreaterThan(0);
    const left = res.segments.filter((s) => s.source === "ai" && !s.rechecked);
    expect(left.length).toBe(res.recheck.skipped);
    expect(left.every((s) => s.label === "unsure" && !s.keep)).toBe(true);
  });

  it("if the re-check calls fail, segments stay held (not inserted, not removed) and no error is raised", async () => {
    mode = "failsingle";
    const res = await classifyRambles(transcript, ctx, { chat: makeRambleChat(), maxWords: 20 });
    expect(res.error).toBeUndefined();
    expect(res.recheck.failed).toBe(true);
    expect(seen.filter(isSingle)).toHaveLength(1); // stopped after the first failure
  });

  it("local mode never calls the cloud router during a re-check either", async () => {
    mode = "wrongcount";
    const { callAI } = await import("@/ai/router");
    (callAI as unknown as { mockClear: () => void }).mockClear();
    await classifyRambles(transcript, ctx, { chat: makeRambleChat(), maxWords: 20 });
    expect(callAI).not.toHaveBeenCalled();
  });
});
