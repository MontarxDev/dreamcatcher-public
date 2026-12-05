/**
 * A chapter cleanup that comes back short or long must not replace the
 * manuscript. The old path sent the whole chapter with maxTokens 1000, so a
 * long chapter could return cut off and still be offered as Accept.
 */
import { describe, expect, it, vi } from "vitest";
import { countPlainWords, htmlToPlain } from "@/domain/analyze/htmlToPlain";
import { cleanupChapterWithAi } from "@/domain/cleanup/cleanupChapterWithAi";

const FINAL = "The lantern stayed lit at the end of the road.";

function words(n: number, token = "word"): string[] {
  return Array.from({ length: n }, (_, i) => `${token}${i}`);
}

/** ~40-word paragraphs so a long chapter is many paragraph groups. */
function chapterHtml(tokens: string[]): string {
  const paras: string[] = [];
  for (let i = 0; i < tokens.length; i += 40) {
    paras.push(`<p>${tokens.slice(i, i + 40).join(" ")}</p>`);
  }
  return paras.join("");
}

type AiReq = { prompt: string; options?: { maxTokens?: number; forceProvider?: string } };

function bodyOf(req: AiReq): string {
  return req.prompt.split("Chapter body:\n")[1] ?? "";
}

describe("cleanup truncation guard", () => {
  it("keeps a 5,000-word chapter when the model reply is cut at 1000 tokens", async () => {
    const tokens = words(5000);
    tokens[tokens.length - 8] = FINAL;
    const html = chapterHtml(tokens);
    // ~1000 tokens is about 750 words. A capped model emits that prefix and stops.
    const truncated = tokens.slice(0, 750).join(" ");
    const callAi = vi.fn(async () => ({
      kind: "text" as const,
      text: truncated,
    }));

    const result = await cleanupChapterWithAi({
      html,
      title: "Dictated",
      callAi: callAi as never,
    });

    expect(result.changed).toBe(false);
    expect(result.html).toBe(html);
    expect(result.error).toMatch(/kept original/i);
    expect(countPlainWords(htmlToPlain(result.html))).toBeGreaterThan(4500);
    expect(htmlToPlain(result.html)).toContain(FINAL);
  });

  it("cleans a 5,000-word chapter in a few-hundred-word chunks and keeps the ending", async () => {
    const tokens = words(5000);
    tokens[12] = "teh";
    tokens[tokens.length - 8] = FINAL;
    const html = chapterHtml(tokens);
    const callAi = vi.fn(async (req: AiReq) => ({
      kind: "text" as const,
      text: bodyOf(req).replace(/\bteh\b/, "the"),
    }));

    const result = await cleanupChapterWithAi({
      html,
      title: "Dictated",
      callAi: callAi as never,
    });

    expect(callAi.mock.calls.length).toBeGreaterThan(1);
    for (const call of callAi.mock.calls) {
      const body = bodyOf(call[0] as AiReq);
      expect(countPlainWords(body)).toBeLessThanOrEqual(450);
      expect(countPlainWords(body)).toBeGreaterThan(0);
    }
    const plain = htmlToPlain(result.html);
    const originalWords = countPlainWords(htmlToPlain(html));
    const nextWords = countPlainWords(plain);
    expect(nextWords).toBeGreaterThan(originalWords * 0.9);
    expect(nextWords).toBeLessThan(originalWords * 1.1);
    expect(plain).toContain(FINAL);
    expect(plain).toContain("the");
    expect(plain).not.toMatch(/\bteh\b/);
    expect(result.changed).toBe(true);
    expect(result.error).toBeUndefined();
  });

  it("keeps the original text of a chunk whose word count drifts, and still cleans the rest", async () => {
    const head = words(360, "alpha");
    head[3] = "CHUNK-A-MARK";
    const tail = words(360, "beta");
    tail[4] = "teh";
    tail[tail.length - 6] = FINAL;
    const html = `${chapterHtml(head)}${chapterHtml(tail)}`;
    const callAi = vi.fn(async (req: AiReq) => {
      const body = bodyOf(req);
      if (body.includes("CHUNK-A-MARK")) {
        return { kind: "text" as const, text: "too short to be this passage" };
      }
      return { kind: "text" as const, text: body.replace(/\bteh\b/, "the") };
    });

    const result = await cleanupChapterWithAi({
      html,
      title: "Dictated",
      callAi: callAi as never,
    });

    const plain = htmlToPlain(result.html);
    expect(plain).toContain("CHUNK-A-MARK");
    expect(plain).not.toContain("too short to be this passage");
    expect(plain).toContain(FINAL);
    expect(plain).not.toMatch(/\bteh\b/);
    expect(result.changed).toBe(true);
  });

  it("keeps the original when the reply drops the last paragraph but stays a similar length", async () => {
    const head = words(80, "alpha").join(" ");
    const tail = `${words(70, "beta").join(" ")} zzlanternfinal stays.`;
    const html = `<p>${head}</p><p>${tail}</p>`;
    const padded = `${head}\n\n${head}`;
    const callAi = vi.fn(async () => ({
      kind: "text" as const,
      text: padded,
    }));

    const result = await cleanupChapterWithAi({
      html,
      title: "Ending",
      callAi: callAi as never,
    });

    expect(result.changed).toBe(false);
    expect(result.html).toBe(html);
    expect(result.error).toMatch(/kept original/i);
    expect(htmlToPlain(result.html)).toContain("zzlanternfinal");
  });
});
