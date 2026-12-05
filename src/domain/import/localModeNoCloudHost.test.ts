/** @vitest-environment happy-dom */
/**
 * Local mode must not send manuscript text to a cloud host, even when an
 * xAI key is saved on this computer. The cloud client is mocked: a fake
 * in-memory key stands in for a saved key. No real API key is read.
 *
 * Import split, Story Bible / style fill, chapter cleanup, and the Bible
 * refresh after cleanup are all exercised. Any fetch whose host is not
 * loopback fails the test.
 */
import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearAllSecrets, setSecretKey } from "@/ai/secrets";
import { cleanupChapterWithAi } from "@/domain/cleanup/cleanupChapterWithAi";
import { refreshBibleForChapters } from "@/domain/cleanup/refreshBibleForChapters";
import { importManuscriptFile } from "@/domain/import/importManuscript";
import { projectsApi } from "@/domain/projects/api";
import { useBibleStore } from "@/stores/bibleStore";
import { useCloudKeyStatusStore } from "@/stores/cloudKeyStatusStore";
import { useOllamaStatusStore } from "@/stores/ollamaStatusStore";
import { useProjectStore } from "@/stores/projectStore";
import { useSettingsStore } from "@/stores/settingsStore";

const fetched: string[] = [];

function isLoopback(raw: string): boolean {
  try {
    const host = new URL(raw).hostname;
    return host === "127.0.0.1" || host === "localhost" || host === "::1";
  } catch {
    return false;
  }
}

function ndjson(text: string): Response {
  const line = `${JSON.stringify({ message: { content: text }, done: true })}\n`;
  const stream = new ReadableStream({
    start(controller) {
      controller.enqueue(new TextEncoder().encode(line));
      controller.close();
    },
  });
  return new Response(stream, { status: 200 });
}

function replyFor(messages: Array<{ role?: string; content?: string }>): string {
  const system = messages.find((m) => m.role === "system")?.content ?? "";
  const user = messages.find((m) => m.role === "user")?.content ?? "";
  if (system.includes("structure spoken") || user.includes("Paragraph index")) {
    const ids = [...user.matchAll(/^\[(\d+)\]/gm)].map((m) => Number(m[1]));
    const last = ids.length ? Math.max(...ids) : 1;
    const mid = Math.max(0, Math.floor(last / 2));
    return JSON.stringify([
      { title: "Arrival", startPara: 0, endPara: mid },
      { title: "Departure", startPara: Math.min(last, mid + 1), endPara: last },
    ]);
  }
  if (user.includes("Chapter body:")) {
    return user.split("Chapter body:\n")[1] ?? "";
  }
  if (system.includes("synthesizing") || user.includes("styleSample")) {
    return JSON.stringify({
      styleSample: "terse third-person prose with short sentences",
      genre: "",
      subgenre: "",
      synopsis: "Mara Voss waits for the tide.",
      braindump: "",
      keyDetails: [],
      magicRules: "",
      timeline: "",
      draftExtraInstructions: "",
      suggestedTones: ["terse"],
    });
  }
  return JSON.stringify({
    characters: [
      {
        name: "Mara Voss",
        aliases: [],
        role: "Protagonist",
        species: "",
        humanoidForm: null,
        personality: "wary",
        appearance: "",
        relationships: [],
      },
    ],
    locations: [],
    factions: [],
    beats: [],
    scenes: [],
    overviewHints: {
      genre: "",
      subgenre: "",
      synopsisBeat: "",
      braindumpBeat: "",
      keyDetails: [],
    },
    worldHints: { magicRulesHint: "", timelineHint: "" },
    geography: { travels: [], journeyStops: [] },
    themes: [],
    imagePrompts: [],
    styleNotes: ["terse"],
    chunkSummary: "Mara Voss waits by the harbor.",
  });
}

function installFetchSpy() {
  const fake = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.toString() : input.url;
    fetched.push(url);
    if (!isLoopback(url)) {
      return new Response("cloud host blocked by test", { status: 599 });
    }
    const raw = typeof init?.body === "string" ? init.body : "";
    let messages: Array<{ role?: string; content?: string }> = [];
    try {
      const body = JSON.parse(raw) as { messages?: Array<{ role?: string; content?: string }> };
      messages = body.messages ?? [];
    } catch {
      messages = [];
    }
    return ndjson(replyFor(messages));
  });
  vi.stubGlobal("fetch", fake);
  return fake;
}

function unmarkedManuscript(): File {
  const para = (sentence: string) => Array.from({ length: 28 }, () => sentence).join(" ");
  const text = [
    para("Mara Voss waited by the harbor while the tide pulled at the pilings."),
    para("The lamp on the quay smoked in the wind and nobody called her name."),
    para("She counted the boats the way Elias had taught her, one dark hull at a time."),
    para("A gull cried once and then the water went flat and silver."),
    para("Mara Voss kept the note in her pocket and did not open it."),
    para("By dusk the harbor was empty and the lamp was the only light left."),
  ].join("\n\n");
  return new File([text], "harbor-notes.txt", { type: "text/plain" });
}

describe("Local mode AI paths stay on loopback", () => {
  beforeEach(async () => {
    localStorage.clear();
    fetched.length = 0;
    await clearAllSecrets();
    useSettingsStore.setState({
      aiMode: "local",
      cloudProvider: "grok",
      ollamaModel: "llama3.1",
      ollamaBaseUrl: "http://127.0.0.1:11434",
      grokModel: "grok-3-mini",
    });
    useSettingsStore.getState().applyAiRuntime();
    useOllamaStatusStore.setState({ connected: true, models: ["llama3.1"] });
    useCloudKeyStatusStore.setState({
      byProvider: { grok: true, openai: true, anthropic: true, gemini: true, custom: true },
      present: true,
      forProvider: "grok",
    });
    // Presence only. This is not an xAI key and is not read from the environment.
    await setSecretKey("grok", "test-fixture-not-a-real-key");
    await setSecretKey("openai", "test-fixture-not-a-real-key");
    await setSecretKey("anthropic", "test-fixture-not-a-real-key");
    await setSecretKey("gemini", "test-fixture-not-a-real-key");
    await setSecretKey("custom", "test-fixture-not-a-real-key");
    installFetchSpy();
  });

  afterEach(async () => {
    vi.unstubAllGlobals();
    await clearAllSecrets();
  });

  function expectLoopbackOnly() {
    expect(fetched.length, fetched.join("\n")).toBeGreaterThan(0);
    const leaked = fetched.filter((url) => !isLoopback(url));
    expect(leaked, leaked.join("\n")).toEqual([]);
  }

  it("import split and Story Bible fill never call a cloud host", async () => {
    const confirm = vi.fn(async () => true);
    const result = await importManuscriptFile(unmarkedManuscript(), {
      confirmCloudAnalyze: confirm,
    });

    expect(confirm).not.toHaveBeenCalled();
    expect(result.usedAiSplit).toBe(true);
    expect(result.chapterCount).toBeGreaterThanOrEqual(2);
    expect(result.analyzeDeclined).toBeFalsy();
    expect(result.analyzeRan).toBe(true);
    expect(result.analyzeError).toBeUndefined();
    expect(result.bibleEntriesApplied ?? 0).toBeGreaterThanOrEqual(1);
    expect(useBibleStore.getState().data.overview.styleSample.trim().length).toBeGreaterThan(0);
    expect(useBibleStore.getState().data.characters.some((c) => /mara voss/i.test(c.name))).toBe(
      true,
    );
    expectLoopbackOnly();
  });

  it("cleanup and the Bible refresh never call a cloud host", async () => {
    const project = await projectsApi.createProject("Local cleanup");
    const doc = await projectsApi.createDocument(project.id, "Quay", "document", null);
    const html = "<p>Mara Voss waited by teh harbor until dusk.</p>";
    await projectsApi.updateDocumentBody(doc.id, html);
    await useProjectStore.getState().openProject(project.id);

    const cleaned = await cleanupChapterWithAi({ html, title: "Quay" });
    expect(cleaned.error).toBeUndefined();

    await refreshBibleForChapters([{ docId: doc.id, title: "Quay", html: cleaned.html }]);
    expectLoopbackOnly();
  });

  it("a clear 7-chapter manuscript is not sent to a model for splitting", async () => {
    const md = fs.readFileSync(
      path.resolve(__dirname, "__fixtures__/greywater-point-7ch.md"),
      "utf8",
    );
    const file = new File([md], "greywater-point-7ch.md", { type: "text/markdown" });
    fetched.length = 0;
    const result = await importManuscriptFile(file, { autoAnalyzeBible: false });
    expect(result.chapterCount).toBe(7);
    expect(result.usedAiSplit).toBe(false);
    expect(fetched, fetched.join("\n")).toEqual([]);
  });
});
