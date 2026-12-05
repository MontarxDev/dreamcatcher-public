/**
 * Style-match prompt-capture harness (test-only).
 *
 * Runs the REAL feature code -> real router -> real OpenAI-compatible adapter,
 * and replaces only `fetch` with a recorder that returns canned SSE text.
 * Every request body the app would have sent to a model is captured, so a
 * test can assert what style text actually leaves the app.
 */
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { vi } from "vitest";
import { setAiSettings } from "@/ai/router";
import { setSecretKey } from "@/ai/secrets";
import { DEFAULT_AI_SETTINGS } from "@/ai/types";
import {
  emptyStoryBibleData,
  newEmptyCharacter,
  type StoryBibleData,
} from "@/domain/bible/types";
import { registerActiveEditor } from "@/lib/editorRegistry";
import { useBibleStore } from "@/stores/bibleStore";
import { useCloudKeyStatusStore } from "@/stores/cloudKeyStatusStore";
import { useHistoryStore } from "@/stores/historyStore";
import { useProjectStore } from "@/stores/projectStore";
import { useSettingsStore } from "@/stores/settingsStore";

/** Distinctive, unmistakable markers (never occur in prose fixtures). */
export const STYLE_DESC_MARK = "ZQSTYLEDESC";
export const STYLE_EXCERPT_MARK = "ZQEXCERPT";
export const FAR_MANUSCRIPT_MARK = "ZQFARMANUSCRIPT";

/** A style profile: a description plus sample excerpts, markers at the start. */
export function makeStyleProfile(tag = "A"): string {
  return (
    `${STYLE_DESC_MARK}${tag} Terse noir narration, present tense, clipped fragments, ` +
    `no adverbs, dry gallows humor. ` +
    `${STYLE_EXCERPT_MARK}${tag}: "Rain again. The city held its breath. She lit a cigarette she did not want." ` +
    `"He lied the way other men breathe."`
  );
}

export type Captured = {
  url: string;
  tool?: string;
  model?: string;
  system: string;
  user: string;
  /** system + user, what a model would see. */
  all: string;
  words: number;
  raw: unknown;
};

export const captured: Captured[] = [];

function sseResponse(text: string): Response {
  const enc = new TextEncoder();
  const chunks = [
    enc.encode(
      `data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}\n\n`,
    ),
    enc.encode("data: [DONE]\n\n"),
  ];
  let i = 0;
  // Minimal Response-like object: independent of the test env's Response impl.
  return {
    ok: true,
    status: 200,
    body: {
      getReader: () => ({
        read: async () =>
          i < chunks.length
            ? { done: false as const, value: chunks[i++]! }
            : { done: true as const, value: undefined },
      }),
    },
    text: async () => text,
    json: async () => ({}),
  } as unknown as Response;
}

function jsonResponse(payload: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    body: null,
    text: async () => JSON.stringify(payload),
    json: async () => payload,
  } as unknown as Response;
}

export type Canned = string | ((c: Captured) => string);
let canned: Canned = "CANNED-REPLY";
export function setCanned(c: Canned): void {
  canned = c;
}

function countWords(s: string): number {
  return s.split(/\s+/).filter(Boolean).length;
}

/** Install the recorder as global fetch. Returns restore(). */
export function installFakeModelServer(): () => void {
  const original = globalThis.fetch;
  captured.length = 0;
  canned = "CANNED-REPLY";
  const fake = vi.fn(async (input: unknown, init?: RequestInit) => {
    const url = typeof input === "string" ? input : String((input as Request).url);
    if (!/\/chat\/completions$/.test(url)) {
      return jsonResponse({}, 404);
    }
    const body = JSON.parse(String(init?.body ?? "{}")) as {
      model?: string;
      stream?: boolean;
      messages?: Array<{ role: string; content: string }>;
    };
    const msgs = body.messages ?? [];
    const system = msgs.filter((m) => m.role === "system").map((m) => m.content).join("\n");
    const user = msgs.filter((m) => m.role === "user").map((m) => m.content).join("\n");
    const rec: Captured = {
      url,
      model: body.model,
      system,
      user,
      all: `${system}\n${user}`,
      words: countWords(system) + countWords(user),
      raw: body,
    };
    captured.push(rec);
    const text = typeof canned === "function" ? canned(rec) : canned;
    if (body.stream === false) {
      return jsonResponse({ choices: [{ message: { content: text } }] });
    }
    return sseResponse(text);
  });
  globalThis.fetch = fake as unknown as typeof fetch;
  return () => {
    globalThis.fetch = original;
  };
}

/** Point the app at the fake server via the Custom (OpenAI-compatible) provider. */
export async function useCustomProvider(): Promise<void> {
  setAiSettings({
    ...DEFAULT_AI_SETTINGS,
    mode: "cloud",
    cloudProvider: "custom",
    customBaseUrl: "http://127.0.0.1:59999/v1",
    customModel: "mock-model",
    bibleBackgroundModel: "same",
  });
  useSettingsStore.setState({
    aiMode: "cloud",
    cloudProvider: "custom",
    customBaseUrl: "http://127.0.0.1:59999/v1",
    customModel: "mock-model",
  } as never);
  await setSecretKey("custom", "test-key");
  // The Cleanup flow forces Grok; give it a (fake) key too.
  await setSecretKey("grok", "test-key");
  useCloudKeyStatusStore.setState({
    byProvider: { custom: true, grok: true },
    present: true,
    forProvider: "custom",
  });
}

export function words(n: number, prefix: string): string {
  return Array.from({ length: n }, (_, i) => `${prefix}${i}`).join(" ");
}

export type SeedOptions = {
  projectId?: string;
  style?: string;
  bibleEnabled?: boolean;
  /** Manuscript sentinel far from the caret (must never be sent). */
  chapterWords?: number;
};

export const SELECTION_TEXT =
  "Mara drew the blade slowly and watched the harbor lights tremble on the black water while Tobias Crane counted the seconds aloud.";

/** Seed Bible + project + a real TipTap editor with a selected passage. */
export function seedStory(opts: SeedOptions = {}): {
  editor: Editor;
  from: number;
  to: number;
  projectId: string;
  destroy: () => void;
} {
  const projectId = opts.projectId ?? "p1";
  const data: StoryBibleData = emptyStoryBibleData();
  data.overview.genre = "Noir";
  data.overview.styleSample = opts.style ?? "";
  data.overview.braindump = "A harbor city where every debt is collected at dawn.";
  data.plot.synopsis = "Mara hunts the man who sank her father's boat.";
  data.world.magicRules = "No magic. Guns are rare and rationed.";
  const mara = newEmptyCharacter();
  mara.id = "c-mara";
  mara.name = "Mara Voss";
  mara.role = "Protagonist";
  mara.alwaysInclude = true;
  const tobias = newEmptyCharacter();
  tobias.id = "c-tobias";
  tobias.name = "Tobias Crane";
  tobias.role = "Antagonist";
  tobias.alwaysInclude = true;
  data.characters = [mara, tobias];
  data.world.locations = [
    { id: "l1", name: "Port Ashen", aliases: [], notes: "harbor city" } as never,
  ];
  data.plot.outlineChapters = [
    { id: "och-1", title: "Harbor", summary: "", pov: "Mara", tense: "Past", documentId: "d1" },
  ];
  useBibleStore.setState({
    projectId,
    enabled: opts.bibleEnabled ?? true,
    data,
    hydrated: true,
  });

  const chapterWords = opts.chapterWords ?? 3000;
  const paras: string[] = [];
  // far-away sentinel at the very START of the chapter (outside every lookback)
  paras.push(`<p>${FAR_MANUSCRIPT_MARK} ${words(40, "opening")}.</p>`);
  for (let i = 0; i < Math.floor(chapterWords / 30); i++) {
    paras.push(`<p>${words(30, `filler${i}x`)}.</p>`);
  }
  paras.push(`<p>Tobias Crane waited. ${SELECTION_TEXT} The tide turned.</p>`);
  const html = paras.join("");
  const editor = new Editor({ extensions: [StarterKit], content: html });
  registerActiveEditor(editor as never);
  let from = -1;
  editor.state.doc.descendants((node, pos) => {
    if (from >= 0 || !node.isText) return;
    const idx = node.text!.indexOf(SELECTION_TEXT);
    if (idx >= 0) from = pos + idx;
  });
  const to = from + SELECTION_TEXT.length;
  editor.commands.setTextSelection({ from, to });

  useProjectStore.setState({
    activeProjectId: projectId,
    activeDocumentId: "d1",
    projects: [
      { id: projectId, name: "The Gate", createdAt: "", updatedAt: "", wordCount: 0 },
    ] as never,
    documents: [
      {
        id: "d1",
        projectId,
        title: "Harbor",
        kind: "document",
        body: html,
        sortOrder: 0,
        createdAt: "",
        updatedAt: "",
        excludeFromAi: false,
      },
      {
        id: "d2",
        projectId,
        title: "Second chapter",
        kind: "document",
        body: `<p>${words(1500, "second")} ${FAR_MANUSCRIPT_MARK}2.</p>`,
        sortOrder: 1,
        createdAt: "",
        updatedAt: "",
        excludeFromAi: false,
      },
    ] as never,
  });
  useHistoryStore.setState({ cards: [] } as never);
  return {
    editor,
    from,
    to,
    projectId,
    destroy: () => {
      registerActiveEditor(null);
      editor.destroy();
    },
  };
}

/** Requests whose text carries the given marker. */
export function withMarker(marker: string): Captured[] {
  return captured.filter((c) => c.all.includes(marker));
}

/** The "You are writing in the style of: ..." segment of a request, or "". */
export function styleSegment(c: Captured): string {
  const m = c.all.match(/You are writing in the style of: ([\s\S]*?)(?:\n[A-Z][A-Za-z ]+: |\nContext|\n\n|$)/);
  return m ? m[1]! : "";
}
