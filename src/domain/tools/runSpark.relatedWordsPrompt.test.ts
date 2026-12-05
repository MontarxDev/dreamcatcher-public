/** @vitest-environment happy-dom */
/**
 * Related Words thrift (review M4 follow-up): a micro thesaurus call carries
 * a short lookback and the relevant story names only — no guard / world
 * rules / cast descriptions (plus only a 30-word style clip) / unlisted-names line.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";

type Captured = {
  userPrompt: string;
  presetId?: string;
  bibleContext?: string;
  system?: string;
  lookedAtChiclets?: { id: string; kind: string }[];
};
const calls: Captured[] = [];
vi.mock("@/domain/history/runGeneration", () => ({
  runGeneration: vi.fn(async (input: Captured) => {
    calls.push(input);
    return `card-${calls.length}`;
  }),
}));

import { emptyStoryBibleData } from "@/domain/bible/types";
import { runRelatedWords } from "@/domain/tools/runSpark";
import { registerActiveEditor } from "@/lib/editorRegistry";
import { useBibleStore } from "@/stores/bibleStore";
import { useProjectStore } from "@/stores/projectStore";

let editor: Editor | null = null;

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

/** Selects the word "blade" in paragraph 70 ("Tobias Crane … Quenlan …"). */
function setupEditor() {
  const paras: string[] = [];
  for (let i = 1; i <= 80; i++) {
    paras.push(
      i === 70
        ? `<p>Tobias Crane met Quenlan Ashby at dusk. Mara drew the blade slowly.</p>`
        : `<p>Para ${i} lorem ipsum dolor sit.</p>`,
    );
  }
  editor = new Editor({ extensions: [StarterKit], content: paras.join("") });
  registerActiveEditor(editor as never);
  let from = -1;
  editor.state.doc.descendants((node, pos) => {
    if (from >= 0 || !node.isText) return;
    const idx = node.text!.indexOf("blade");
    if (idx >= 0) from = pos + idx;
  });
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
      },
    ] as never,
  });
  return { from, to: from + "blade".length };
}

function promptWords(c: Captured) {
  const full = [c.system ?? "", c.bibleContext ?? "", c.userPrompt].join("\n\n");
  return full.split(/\s+/).filter(Boolean).length;
}

beforeEach(() => {
  calls.length = 0;
});
afterEach(() => {
  registerActiveEditor(null);
  editor?.destroy();
  editor = null;
});

describe("Related Words prompt thrift", () => {
  it("sends a short lookback + relevant names only", async () => {
    setupBible();
    const { from, to } = setupEditor();
    await runRelatedWords({ text: "blade", from, to });
    expect(calls).toHaveLength(1);
    const c = calls[0]!;
    const all = `${c.system}\n${c.bibleContext ?? ""}\n${c.userPrompt}`;
    if (process.env.DC_PROMPT_SIZE) {
      const n = promptWords(c);
      console.log(`[prompt-size] related-words words=${n} (~${Math.round(n * 1.33)} tokens)`);
    }
    // Short lookback is kept (immediate context for sense/register).
    expect(c.userPrompt).toContain("Mara drew the");
    expect(c.userPrompt).toContain('"""\nblade\n"""');
    expect(c.userPrompt).not.toContain("Chapter: The Gate");
    // No duplicated guard / world / style / cast dump for a thesaurus call.
    expect(all).not.toMatch(/anachronistic/);
    expect(all).not.toMatch(/World rules/);
    expect(all).not.toContain("rule0");
    expect(all).toContain("style0"); // tiny (30-word) style clip only
    expect(all).not.toContain("style30");
    expect(all).not.toContain("premise0");
    expect(all).not.toContain("syn0");
    expect(all).not.toMatch(/p1_0|a1_0/);
    expect(all).not.toMatch(/not in the Story Bible|Unlisted/i);
    // Names that appear in the passage are listed (spelling), others aren't.
    expect(all).toContain("Tobias Crane");
    expect(all).not.toContain("Doran Pike");
    expect(promptWords(c)).toBeLessThan(200); // was 170 before the 30-word style clip
    expect(c.lookedAtChiclets?.some((x) => x.id === "character:c1")).toBe(true);
    // Card keeps the preset id so History routing never depends on the label.
    expect(c.presetId).toBe("related-words");
  });

  it("Bible off: no names line at all", async () => {
    setupBible(false);
    const { from, to } = setupEditor();
    await runRelatedWords({ text: "blade", from, to });
    const c = calls[0]!;
    expect(c.userPrompt).not.toMatch(/Story names/);
    expect(c.bibleContext ?? "").toBe("");
  });
});
