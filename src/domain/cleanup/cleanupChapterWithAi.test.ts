import { describe, expect, it, vi } from "vitest";
import { cleanupChapterWithAi } from "@/domain/cleanup/cleanupChapterWithAi";

describe("cleanupChapterWithAi", () => {
  it("returns cleaned HTML when the model returns cleaned plain text", async () => {
    const html = "<h1>Shop</h1><p>Bryan walked into teh store.</p>";
    const callAi = vi.fn(async () => ({
      kind: "text" as const,
      text: "Bryan walked into the store.",
    }));

    const result = await cleanupChapterWithAi({
      html,
      title: "Shop",
      callAi: callAi as never,
    });

    expect(result.changed).toBe(true);
    expect(result.error).toBeUndefined();
    expect(result.html).toContain("the store");
    expect(result.html).not.toContain("teh");
    expect(result.html).toContain("<h1>");
    expect(callAi).toHaveBeenCalledOnce();
    const firstCall = (callAi.mock.calls as unknown as Array<
      [{ tool: string; options?: { forceProvider?: string } }]
    >)[0];
    expect(firstCall?.[0]?.tool).toBe("import-chapter-cleanup");
    expect(firstCall?.[0]?.options?.forceProvider).toBe("grok");
  });

  it("returns the original unchanged on empty model output", async () => {
    const html = "<p>Keep me.</p>";
    const callAi = vi.fn(async () => ({
      kind: "text" as const,
      text: "   ",
    }));

    const result = await cleanupChapterWithAi({
      html,
      title: "Ch1",
      callAi: callAi as never,
    });

    expect(result.changed).toBe(false);
    expect(result.html).toBe(html);
    expect(result.error).toMatch(/empty/i);
  });

  it("returns the original unchanged on non-text model result", async () => {
    const html = "<p>Brian said hi.</p>";
    const callAi = vi.fn(async () => ({
      kind: "image" as const,
      url: "x",
    }));

    const result = await cleanupChapterWithAi({
      html,
      title: "Ch1",
      callAi: callAi as never,
    });

    expect(result.changed).toBe(false);
    expect(result.html).toBe(html);
    expect(result.error).toBeTruthy();
  });

  it("returns unchanged when cleaned text matches the original", async () => {
    const html = "<p>Already clean prose.</p>";
    const callAi = vi.fn(async () => ({
      kind: "text" as const,
      text: "Already clean prose.",
    }));

    const result = await cleanupChapterWithAi({
      html,
      title: "Ch1",
      callAi: callAi as never,
    });

    expect(result.changed).toBe(false);
    expect(result.html).toBe(html);
    expect(result.error).toBeUndefined();
  });

  it("never adds a title H1 the chapter didn't have (doc title shows it)", async () => {
    const html = "<p>Bryan walked into teh store.</p>";
    const callAi = vi.fn(async () => ({
      kind: "text" as const,
      text: "Bryan walked into the store.",
    }));
    const result = await cleanupChapterWithAi({
      html,
      title: "Shop",
      callAi: callAi as never,
    });
    expect(result.changed).toBe(true);
    expect(result.html).toBe("<p>Bryan walked into the store.</p>");
  });

  it("keeps an existing leading H1 verbatim and does not send it as body", async () => {
    const html = "<h1>Shop</h1><p>Bryan walked into teh store.</p>";
    const callAi = vi.fn(async (_req: { prompt: string }) => ({
      kind: "text" as const,
      text: "Bryan walked into the store.",
    }));
    const result = await cleanupChapterWithAi({
      html,
      title: "Shop",
      callAi: callAi as never,
    });
    expect(result.html).toBe("<h1>Shop</h1><p>Bryan walked into the store.</p>");
    const prompt = callAi.mock.calls[0]![0].prompt;
    expect(prompt.split("Chapter body:\n")[1]!.startsWith("Bryan")).toBe(true);
  });
});
