/** @vitest-environment happy-dom */
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { describe, expect, it } from "vitest";
import { LiveSpellExtension } from "@/components/editor/LiveSpellExtension";

function chapterHtml(words: number): string {
  const sentence = "The harbor bell rang and Mara turned toward the fog. ";
  const one = sentence.trim().split(/\s+/).length;
  const paragraph = `<p>${sentence.repeat(Math.ceil(80 / one))}</p>`;
  const paraWords = paragraph.replace(/<[^>]+>/g, " ").trim().split(/\s+/).length;
  return paragraph.repeat(Math.ceil(words / paraWords));
}

describe("live spell-check typing budget", () => {
  it("keeps a 150k-word chapter keystroke under 45 ms at p95", () => {
    const editor = new Editor({
      extensions: [
        StarterKit,
        LiveSpellExtension.configure({
          language: () => "en",
          customWords: () => [],
        }),
      ],
      content: chapterHtml(150_000),
    });
    editor.commands.focus("end");
    const samples: number[] = [];
    for (let i = 0; i < 21; i++) {
      const start = performance.now();
      editor.commands.insertContent("a");
      samples.push(performance.now() - start);
    }
    editor.destroy();
    const measured = samples.slice(1).sort((a, b) => a - b);
    const p95 = measured[Math.min(measured.length - 1, Math.ceil(measured.length * 0.95) - 1)]!;
    console.info(
      `live spell typing p95 ${p95.toFixed(2)} ms (n=${measured.length}, max ${measured[measured.length - 1]!.toFixed(2)} ms)`,
    );
    expect(p95, `typing p95 ${p95.toFixed(2)} ms`).toBeLessThan(45);
  }, 60_000);
});