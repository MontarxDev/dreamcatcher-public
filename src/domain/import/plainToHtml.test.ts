import { describe, expect, it } from "vitest";
import {
  markdownToHtml,
  plainToHtml,
  rtfToHtml,
} from "@/domain/import/plainToHtml";

describe("plainToHtml", () => {
  it("escapes and wraps paragraphs", () => {
    const html = plainToHtml("A < B\n\nC & D");
    expect(html).toContain("&lt;");
    expect(html).toContain("&amp;");
    expect(html.match(/<p>/g)?.length).toBe(2);
  });

  it("handles light markdown headings", () => {
    const html = markdownToHtml("# Title\n\nBody text");
    expect(html).toContain("<h1>Title</h1>");
    expect(html).toContain("<p>Body text</p>");
  });

  it("renders inline emphasis instead of literal asterisks", () => {
    const html = markdownToHtml(
      "If the *Kestrel* sails, **stop** her. ***Now***, _quietly_ — snake_case stays.",
    );
    expect(html).toContain("<em>Kestrel</em>");
    expect(html).toContain("<strong>stop</strong>");
    expect(html).toContain("<strong><em>Now</em></strong>");
    expect(html).toContain("<em>quietly</em>");
    expect(html).toContain("snake_case");
    expect(html).not.toContain("*");
  });

  it("leaves lone asterisks / math-ish text alone", () => {
    const html = markdownToHtml("2 * 3 * 4 = 24 and a star*");
    expect(html).toContain("2 * 3 * 4 = 24 and a star*");
  });

  it("parses headings that are not separated by a blank line", () => {
    const html = markdownToHtml("## Chapter 2: Cloak\nThe stranger arrived.");
    expect(html).toContain("<h2>Chapter 2: Cloak</h2>");
    expect(html).toContain("<p>The stranger arrived.</p>");
    expect(html).not.toContain("##");
  });

  it("turns scene-break rules into <hr> and quotes into blockquotes", () => {
    const html = markdownToHtml("One.\n\n* * *\n\n> A quote\n\nTwo.");
    expect(html).toContain("<hr>");
    expect(html).toContain("<blockquote><p>A quote</p></blockquote>");
  });

  it("strips rtf junk", () => {
    const html = rtfToHtml("{\\rtf1\\ansi Hello world}");
    expect(html.toLowerCase()).toContain("hello");
  });
});
