/** @vitest-environment happy-dom */
/**
 * Live-test repro ("Harvest", StormView): the writer highlighted a late
 * section and pressed Expand. The Harvest King's costume — "a red speedo and
 * a cape" — is set up in paragraph 2, far outside the 250-word lookback, so
 * the model invented new clothes. Expand must now carry that detail.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";

type Captured = { userPrompt: string; bibleContext?: string };
const calls: Captured[] = [];
vi.mock("@/domain/history/runGeneration", () => ({
  runGeneration: vi.fn(async (input: Captured) => {
    calls.push(input);
    return `card-${calls.length}`;
  }),
}));

import { emptyStoryBibleData } from "@/domain/bible/types";
import { runExpand } from "@/domain/tools/runSpark";
import { runRewrite } from "@/domain/tools/runRewrite";
import { selectManuscriptContext } from "@/domain/tools/manuscriptContext";
import { registerActiveEditor } from "@/lib/editorRegistry";
import { useBibleStore } from "@/stores/bibleStore";
import { useProjectStore } from "@/stores/projectStore";
import { useSparkSettings } from "@/stores/sparkSettings";
import { BUILTIN_REWRITE_PRESETS, useRewriteSettings } from "@/stores/rewriteSettings";

const HARVEST = readFileSync(
  resolve(__dirname, "../../test-utils/fixtures/harvest.txt"),
  "utf8",
);
const paras = HARVEST.split(/\n+/).map((p) => p.trim()).filter(Boolean).slice(1); // drop title

let editor: Editor | null = null;

function esc(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
}

function setup() {
  editor = new Editor({
    extensions: [StarterKit],
    content: paras.map((p) => `<p>${esc(p)}</p>`).join(""),
  });
  registerActiveEditor(editor as never);
  useBibleStore.setState({ projectId: "p1", enabled: true, data: emptyStoryBibleData() });
  useProjectStore.setState({
    activeProjectId: "p1",
    activeDocumentId: "d1",
    documents: [
      {
        id: "d1",
        projectId: "p1",
        title: "Harvest",
        kind: "document",
        body: "",
        sortOrder: 0,
        createdAt: "",
        updatedAt: "",
      },
    ] as never,
  });
}

/** Doc range covering paragraphs [first, last] (0-based in `paras`). */
function rangeOf(first: number, last: number) {
  const ranges: { from: number; to: number }[] = [];
  editor!.state.doc.forEach((node, offset) => {
    ranges.push({ from: offset + 1, to: offset + 1 + node.content.size });
  });
  const from = ranges[first]!.from;
  const to = ranges[last]!.to;
  return { from, to, text: editor!.state.doc.textBetween(from, to, "\n\n") };
}

beforeEach(() => {
  calls.length = 0;
  useSparkSettings.setState({ expandCardCount: 1 } as never);
  useRewriteSettings.setState({ cardCount: 1 } as never);
});
afterEach(() => {
  registerActiveEditor(null);
  editor?.destroy();
  editor = null;
});

describe("Harvest repro: Expand sees the rest of the manuscript", () => {
  it("the costume from paragraph 2 reaches the Expand prompt for the final section", async () => {
    setup();
    const costumeIdx = paras.findIndex((p) => p.includes("red speedo and a cape"));
    expect(costumeIdx).toBe(1);
    const last = paras.length - 1;
    const sel = rangeOf(last - 1, last);
    expect(sel.text).not.toContain("speedo");
    await runExpand({ sourceText: sel.text, sourceFrom: sel.from, sourceTo: sel.to });
    expect(calls).toHaveLength(1);
    const prompt = calls[0]!.userPrompt;
    expect(prompt).toContain("Established details from elsewhere in the manuscript");
    expect(prompt).toContain("red speedo and a cape");
  });

  it("Rewrite gets the same context, and never repeats the selection as context", async () => {
    setup();
    const sel = rangeOf(paras.length - 2, paras.length - 1);
    await runRewrite({
      preset: BUILTIN_REWRITE_PRESETS[0]!,
      sourceText: sel.text,
      sourceFrom: sel.from,
      sourceTo: sel.to,
    });
    const prompt = calls[0]!.userPrompt;
    expect(prompt).toContain("red speedo and a cape");
    const block = prompt.split("Established details")[1]!.split("\n\n")[0]!;
    expect(block).not.toContain("Knowing that was the final town");
  });

  it("selecting the whole story is refused with a friendly message", async () => {
    setup();
    const all = rangeOf(0, paras.length - 1);
    await expect(
      runExpand({ sourceText: all.text, sourceFrom: all.from, sourceTo: all.to }),
    ).rejects.toThrow(/too much to expand|nearly the whole chapter/);
    await expect(
      runRewrite({
        preset: BUILTIN_REWRITE_PRESETS[0]!,
        sourceText: all.text,
        sourceFrom: all.from,
        sourceTo: all.to,
      }),
    ).rejects.toThrow(/too much to rewrite|nearly the whole chapter/);
    expect(calls).toHaveLength(0);
  });

  it("a normal one-paragraph selection is still allowed", async () => {
    setup();
    const sel = rangeOf(3, 3);
    await runExpand({ sourceText: sel.text, sourceFrom: sel.from, sourceTo: sel.to });
    expect(calls).toHaveLength(1);
  });
});

describe("Harvest repro: Expand sees what comes AFTER (forward context)", () => {
  it("expanding paragraph 1 ('get you into your costume') carries the later reveal: red speedo and cape", async () => {
    setup();
    // Where it really is: paragraph 1 only promises a costume; paragraph 2 reveals it.
    expect(paras[0]).toContain("get you into your costume");
    expect(paras[0]).not.toContain("speedo");
    expect(paras[1]).toContain("Turns out the costume was just a red speedo and a cape");
    const sel = rangeOf(0, 0);
    await runExpand({ sourceText: sel.text, sourceFrom: sel.from, sourceTo: sel.to });
    expect(calls[0]!.userPrompt).toContain("red speedo and a cape");
  });

  it("the reveal in the NEXT chapter reaches Expand on the previous chapter", async () => {
    // Chapter 1 = paragraph 1 only (open in the editor); chapter 2 starts with the reveal.
    editor = new Editor({ extensions: [StarterKit], content: `<p>${esc(paras[0]!)}</p>` });
    registerActiveEditor(editor as never);
    useBibleStore.setState({ projectId: "p1", enabled: true, data: emptyStoryBibleData() });
    const base = { projectId: "p1", kind: "document", createdAt: "", updatedAt: "" };
    useProjectStore.setState({
      activeProjectId: "p1",
      activeDocumentId: "d1",
      documents: [
        { ...base, id: "d1", title: "The Knock", body: "", sortOrder: 0 },
        {
          ...base,
          id: "d2",
          title: "The Costume",
          sortOrder: 1,
          body: paras.slice(1).map((p) => `<p>${esc(p)}</p>`).join(""),
        },
      ] as never,
    });
    const sel = rangeOf(0, 0);
    await runExpand({ sourceText: sel.text, sourceFrom: sel.from, sourceTo: sel.to });
    expect(calls[0]!.userPrompt).toContain("red speedo and a cape");
  });
});

describe("selectManuscriptContext (pure)", () => {
  it("stays inside the word budget and keeps manuscript order", () => {
    const out = selectManuscriptContext({
      selection: paras[paras.length - 1]!,
      sources: [paras.slice(0, -1).join("\n\n")],
      currentIndex: 0,
      maxWords: 300,
    });
    expect(out.split(/\s+/).length).toBeLessThanOrEqual(300 + 10);
    expect(out).toContain("red speedo");
  });
});
