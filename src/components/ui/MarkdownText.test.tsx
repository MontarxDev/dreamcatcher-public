/** @vitest-environment happy-dom */
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { MarkdownText } from "@/components/ui/MarkdownText";

afterEach(() => cleanup());
const html = (t: string) => render(<MarkdownText text={t} />).container.innerHTML;
const text = (t: string) => render(<MarkdownText text={t} />).container.textContent ?? "";

describe("MarkdownText", () => {
  it("bold and italic become elements, no raw marks", () => {
    const h = html("A **bold** move and *italic* and _also italic_ and __bold2__.");
    expect(h).toContain("<strong>bold</strong>");
    expect(h).toContain("<em>italic</em>");
    expect(h).toContain("<em>also italic</em>");
    expect(h).toContain("<strong>bold2</strong>");
    expect(text("A **bold** move and *italic*")).toBe("A bold move and italic");
  });

  it("the journey's Feedback critique: numbered list with bold lead-ins", () => {
    const src = "1. **Pacing:** the middle drags.\n2. **Voice:** strong.\n\nOverall, *good*.";
    const c = render(<MarkdownText text={src} />).container;
    expect(c.querySelectorAll("ol > li")).toHaveLength(2);
    expect(c.querySelector("li strong")?.textContent).toBe("Pacing:");
    expect(c.textContent).not.toContain("**");
    expect(c.querySelector("p em")?.textContent).toBe("good");
  });

  it("bullet lists (-, *, •) and headings", () => {
    const c = render(<MarkdownText text={"## Notes\n- one\n- two\n* three\n\nafter"} />).container;
    expect(c.querySelectorAll("ul > li")).toHaveLength(3);
    expect(c.textContent).not.toContain("##");
    expect(c.textContent).toContain("Notes");
  });

  it("single newlines stay line breaks; blank lines make paragraphs", () => {
    const c = render(<MarkdownText text={"line one\nline two\n\npara two"} />).container;
    expect(c.querySelectorAll("p")).toHaveLength(2);
    expect(c.querySelectorAll("p")[0]!.querySelectorAll("br")).toHaveLength(1);
  });

  it("leaves prose with stray asterisks / snake_case / math alone", () => {
    expect(text("2 * 3 * 4 and snake_case_name and a*b")).toBe("2 * 3 * 4 and snake_case_name and a*b");
    expect(text("She said \"wait\" - then left.")).toBe('She said "wait" - then left.');
  });

  it("is safe: HTML in the text is literal text, never elements, links are not clickable", () => {
    const evil = '<img src=x onerror="window.__pwned=1"> **hi** <script>window.__pwned=2</script> [click](javascript:alert(1))';
    const c = render(<MarkdownText text={evil} />).container;
    expect(c.querySelector("img")).toBeNull();
    expect(c.querySelector("script")).toBeNull();
    expect(c.querySelector("a")).toBeNull();
    expect(c.textContent).toContain('<img src=x onerror="window.__pwned=1">');
    expect(c.textContent).toContain("<script>window.__pwned=2</script>");
    expect(c.textContent).toContain("click");
    expect(c.textContent).not.toContain("javascript:");
    expect(c.querySelector("strong")?.textContent).toBe("hi");
    expect((window as unknown as { __pwned?: number }).__pwned).toBeUndefined();
  });

  it("unclosed marks while streaming stay literal, nothing throws", () => {
    expect(() => html("**half bold and *half it")).not.toThrow();
    expect(text("**half")).toBe("**half");
  });
});

describe("MarkdownText — fenced code blocks", () => {
  it("```lang fences become <pre><code>, no raw backticks, content literal", () => {
    const c = render(<MarkdownText text={"Before\n\n```js\nconst x = 1 < 2 && \"<b>no</b>\";\n  indented();\n```\n\nAfter **bold**"} />).container;
    const pre = c.querySelector("pre > code");
    expect(pre).not.toBeNull();
    expect(pre!.textContent).toBe('const x = 1 < 2 && "<b>no</b>";\n  indented();');
    expect(c.textContent).not.toContain("```");
    expect(c.textContent).not.toContain("js\nconst");
    expect(c.querySelector("pre b")).toBeNull(); // HTML stays literal text
    expect(c.querySelector("pre strong")).toBeNull();
    expect(c.querySelector("p strong")?.textContent).toBe("bold");
  });

  it("markdown inside a fence is NOT interpreted", () => {
    const c = render(<MarkdownText text={"```\n**not bold**\n- not a list\n```"} />).container;
    expect(c.querySelector("pre code")!.textContent).toBe("**not bold**\n- not a list");
    expect(c.querySelector("strong")).toBeNull();
    expect(c.querySelector("li")).toBeNull();
  });

  it("an unterminated fence (streaming / model forgot to close) still renders as code", () => {
    const c = render(<MarkdownText text={"Intro\n```\nlet a = 1;\nlet b = 2;"} />).container;
    expect(c.querySelector("pre code")!.textContent).toBe("let a = 1;\nlet b = 2;");
    expect(c.textContent).not.toContain("```");
  });

  it("~~~ fences and blank lines inside a fence are kept", () => {
    const c = render(<MarkdownText text={"~~~\na\n\nb\n~~~"} />).container;
    expect(c.querySelector("pre code")!.textContent).toBe("a\n\nb");
  });

  it("an empty fence renders nothing odd and no backticks", () => {
    const c = render(<MarkdownText text={"x\n```\n```\ny"} />).container;
    expect(c.textContent).not.toContain("```");
    expect(c.textContent).toContain("x");
    expect(c.textContent).toContain("y");
  });

  it("inline `code` is unchanged and a 3-backtick span mid-line is not a fence", () => {
    const c = render(<MarkdownText text={"use `x` and ```y``` here"} />).container;
    expect(c.querySelector("pre")).toBeNull();
    expect(c.querySelector("code")!.textContent).toBe("x");
  });
});
