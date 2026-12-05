/** @vitest-environment happy-dom */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";

type Captured = { userPrompt: string; bibleContext?: string; system?: string };
const calls: Captured[] = [];
vi.mock("@/domain/history/runGeneration", () => ({
  runGeneration: vi.fn(async (input: Captured) => {
    calls.push(input);
    return `card-${calls.length}`;
  }),
}));

import { emptyStoryBibleData } from "@/domain/bible/types";
import { runRewrite } from "@/domain/tools/runRewrite";
import { runToneRestyle } from "@/domain/tools/runWrite";
import { useWriteSettings } from "@/stores/writeSettings";
import { registerActiveEditor } from "@/lib/editorRegistry";
import { useBibleStore } from "@/stores/bibleStore";
import { useProjectStore } from "@/stores/projectStore";
import { BUILTIN_REWRITE_PRESETS, useRewriteSettings } from "@/stores/rewriteSettings";

let editor: Editor | null = null;

const SELECTION = Array.from(
  { length: 150 },
  (_, i) => (i === 0 ? "Mara" : i === 1 ? "drew" : `sel${i}`),
).join(" ");

function words(n: number, prefix: string) {
  return Array.from({ length: n }, (_, i) => `${prefix}${i}`).join(" ");
}

function setupBible(enabled = true) {
  const data = emptyStoryBibleData();
  data.overview.genre = "Fantasy";
  data.overview.subgenre = "Grimdark";
  data.overview.styleSample = words(120, "style");
  data.overview.braindump = words(150, "premise");
  data.plot.synopsis = words(100, "syn");
  data.world.magicRules = words(300, "rule");
  data.characters = ["Mara Voss", "Tobias Crane", "Ilsa Rhee", "Doran Pike"].map(
    (name, i) =>
      ({
        ...(emptyStoryBibleData().characters[0] ?? {}),
        id: `c${i}`,
        name,
        role: i === 0 ? "Protagonist" : "Supporting",
        personality: words(30, `p${i}_`),
        appearance: words(20, `a${i}_`),
        relationshipLinks: [],
        alwaysInclude: false,
        protected: false,
        portraitImageIds: [],
      }) as never,
  );
  useBibleStore.setState({ projectId: "p1", enabled, data });
}

function setupEditor(excludeFromAi = false) {
  const paras: string[] = [];
  for (let i = 1; i <= 80; i++) {
    paras.push(
      i === 70
        ? `<p>Tobias Crane waited. ${SELECTION} AFTER_SELECTION_TAIL.</p>`
        : `<p>Para ${i} lorem ipsum dolor sit.</p>`,
    );
  }
  editor = new Editor({ extensions: [StarterKit], content: paras.join("") });
  registerActiveEditor(editor as never);
  let from = -1;
  editor.state.doc.descendants((node, pos) => {
    if (from >= 0 || !node.isText) return;
    const idx = node.text!.indexOf("Mara drew");
    if (idx >= 0) from = pos + idx;
  });
  const to = from + SELECTION.length;
  expect(editor.state.doc.textBetween(from, to)).toBe(SELECTION);
  useProjectStore.setState({
    activeProjectId: "p1",
    activeDocumentId: "d1",
    documents: [
      {
        id: "d1",
        projectId: "p1",
        title: "The Gate",
        kind: "document",
        body: "",
        sortOrder: 0,
        createdAt: "",
        updatedAt: "",
        excludeFromAi,
      },
    ] as never,
  });
  return { from, to };
}

beforeEach(() => {
  calls.length = 0;
  useRewriteSettings.setState({ cardCount: 1 } as never);
});
afterEach(() => {
  registerActiveEditor(null);
  editor?.destroy();
  editor = null;
});

function withoutFollowing(prompt: string): string {
  const [head, ...rest] = prompt.split("Text that comes right AFTER this selection");
  return [head!, ...rest.map((r) => r.split("\n\n").slice(1).join("\n\n"))].join("");
}

function promptSize(c: Captured) {
  const full = [c.system ?? "", c.bibleContext ?? "", c.userPrompt].join("\n\n");
  return full.split(/\s+/).filter(Boolean).length;
}

describe("runRewrite selection context (I1/I2/I3/I5)", () => {
  it("lookback never repeats the selection or leaks the text after it; Genre/World sent once", async () => {
    setupBible();
    const { from, to } = setupEditor();
    await runRewrite({
      preset: BUILTIN_REWRITE_PRESETS[0]!,
      sourceText: SELECTION,
      sourceFrom: from,
      sourceTo: to,
    });
    expect(calls).toHaveLength(1);
    const c = calls[0]!;
    if (process.env.DC_PROMPT_SIZE) {
      const n = promptSize(c);
      console.log(`[prompt-size] rewrite card words=${n} (~${Math.round(n * 1.33)} tokens)`);
    }
    const look = withoutFollowing(c.userPrompt).split("Continuity lookback")[1]!.split('Original:\n"""')[0]!;
    expect(look).toContain("Tobias Crane waited.");
    expect(look).not.toContain("sel5");
    expect(look).not.toContain("AFTER_SELECTION_TAIL");
    // Forward context is wanted (owner): the tail may appear ONLY in the
    // "Text that comes right AFTER" block, never in the lookback.
    expect(withoutFollowing(c.userPrompt)).not.toContain("AFTER_SELECTION_TAIL");
    const all = `${c.bibleContext}\n${c.userPrompt}`;
    expect(all.match(/Genre: /g)).toHaveLength(1);
    expect(all.match(/World rules: /g)).toHaveLength(1);
  });

  it("excludeFromAi chapter: no lookback / chapter chip / unlisted names", async () => {
    setupBible();
    const { from, to } = setupEditor(true);
    await runRewrite({
      preset: BUILTIN_REWRITE_PRESETS[0]!,
      sourceText: SELECTION,
      sourceFrom: from,
      sourceTo: to,
    });
    const c = calls[0]!;
    expect(c.userPrompt).not.toContain("Continuity lookback");
    expect(c.userPrompt).not.toContain("Tobias Crane waited");
    expect(c.userPrompt).not.toContain("Chapter: The Gate");
  });

  it("Bible off: no Genre / World rules anywhere", async () => {
    setupBible(false);
    const { from, to } = setupEditor();
    await runRewrite({
      preset: BUILTIN_REWRITE_PRESETS[0]!,
      sourceText: SELECTION,
      sourceFrom: from,
      sourceTo: to,
    });
    const c = calls[0]!;
    expect(`${c.bibleContext ?? ""}\n${c.userPrompt}`).not.toMatch(/Genre: |World rules: /);
  });

  it("Tone Restyle gets the same lookback + guard (and honours its Bible toggle)", async () => {
    setupBible();
    const { from, to } = setupEditor();
    useWriteSettings.setState({ cardCount: 1, useStoryBible: false } as never);
    await runToneRestyle({ sourceText: SELECTION, sourceFrom: from, sourceTo: to });
    const c = calls[0]!;
    expect(c.userPrompt).toContain("Continuity lookback");
    expect(c.userPrompt).toContain("Tobias Crane waited.");
    // Forward context is wanted (owner): the tail may appear ONLY in the
    // "Text that comes right AFTER" block, never in the lookback.
    expect(withoutFollowing(c.userPrompt)).not.toContain("AFTER_SELECTION_TAIL");
    expect(c.userPrompt).toContain("Honor Genre and world rules");
    // Story Bible toggled off for Tone: no Genre / World data.
    expect(c.userPrompt).not.toMatch(/Genre: |World rules: /);
  });
});
