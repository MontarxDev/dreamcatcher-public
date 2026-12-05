/**
 * Live-test regression (7236200): importing a 2-chapter markdown file with a
 * `#` book title and `## Chapter N: Title` headings produced 6 AI-split docs,
 * literal `##` paragraphs, a duplicated H1 title and literal `*italics*`.
 */
import { describe, expect, it } from "vitest";
import { parseManuscriptFile } from "@/domain/import/parseManuscript";
import FIXTURE from "./__fixtures__/lanterns-of-port-ashen.md?raw";


function mdFile(text: string, name = "lanterns-of-port-ashen.md"): File {
  return new File([text], name, { type: "text/markdown" });
}

describe("markdown import — explicit chapter headings (live test)", () => {
  it("respects `## Chapter N:` headings as the only chapter boundaries", async () => {
    const parsed = await parseManuscriptFile(mdFile(FIXTURE));
    expect(parsed.chapters.map((c) => c.title)).toEqual([
      "Chapter 1: The Harbor Bell",
      "Chapter 2: The Woman in the Green Cloak",
    ]);
    // Clear split → the AI chapter split is never consulted.
    expect(parsed.confidence).toBe("clear");
    expect(parsed.explicitChapterHeadings).toBe(2);
  });

  it("uses the single `#` heading as the project title, not an empty chapter", async () => {
    const parsed = await parseManuscriptFile(mdFile(FIXTURE));
    expect(parsed.projectName).toBe("The Lanterns of Port Ashen");
    expect(parsed.chapters.some((c) => /Lanterns of Port Ashen/.test(c.title))).toBe(false);
  });

  it("parses markdown instead of leaving literal # / ## / *asterisks*", async () => {
    const parsed = await parseManuscriptFile(mdFile(FIXTURE));
    for (const ch of parsed.chapters) {
      expect(ch.html).not.toMatch(/(^|>)\s*#{1,6}\s/);
      expect(ch.html).not.toContain("*Kestrel*");
      expect(ch.html).not.toContain("*Sparrowhawk*");
    }
    expect(parsed.chapters[0]!.html).toContain("<em>Kestrel</em>");
    expect(parsed.chapters[1]!.html).toContain("<em>Sparrowhawk</em>");
  });

  it("does not duplicate the chapter title inside the body (doc title shows it)", async () => {
    const parsed = await parseManuscriptFile(mdFile(FIXTURE));
    const [c1, c2] = parsed.chapters;
    expect(c1!.html).not.toContain("<h1>");
    expect(c1!.html).not.toContain("Harbor Bell</h");
    expect(c1!.html.startsWith("<p>The harbor bell of Port Ashen")).toBe(true);
    expect(c2!.html).not.toContain("Chapter 2");
    expect(c2!.html.startsWith("<p>The stranger arrived")).toBe(true);
  });

  it("keeps every paragraph (no text lost between chapters)", async () => {
    const parsed = await parseManuscriptFile(mdFile(FIXTURE));
    const all = parsed.chapters.map((c) => c.html).join("");
    expect(all).toContain("Orrin Vale was the harbormaster");
    expect(all).toContain("Isolde Marr, envoy of the Tidewardens");
    expect(all).toContain("Mara closed the logbook very gently.");
    expect(parsed.chapters[0]!.html).toContain("burnt coffee.");
    expect(parsed.chapters[0]!.html).not.toContain("noon ferry");
  });

  it("a single explicit chapter heading still counts as explicit (no AI split)", async () => {
    const parsed = await parseManuscriptFile(
      mdFile("# Book\n\n## Chapter 1: Only\n\nSome prose here.\n\nMore prose."),
    );
    expect(parsed.projectName).toBe("Book");
    expect(parsed.chapters.map((c) => c.title)).toEqual(["Chapter 1: Only"]);
    expect(parsed.explicitChapterHeadings).toBe(1);
  });

  it("markdown without chapter headings stays one unclear chapter with parsed body", async () => {
    const parsed = await parseManuscriptFile(
      mdFile("# My Book\n\nFirst *para*.\n\nSecond **para**.", "notes.md"),
    );
    expect(parsed.projectName).toBe("My Book");
    expect(parsed.chapters).toHaveLength(1);
    expect(parsed.explicitChapterHeadings).toBe(0);
    expect(parsed.confidence).toBe("unclear");
    expect(parsed.chapters[0]!.html).toContain("<em>para</em>");
    expect(parsed.chapters[0]!.html).toContain("<strong>para</strong>");
    expect(parsed.chapters[0]!.html).not.toContain("My Book");
    // AI split input is the body only (book title line stripped).
    expect(parsed.plainText).not.toContain("# My Book");
  });
});
