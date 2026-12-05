import { describe, expect, it } from "vitest";
import { unwrapBogusAutolinks } from "@/lib/bogusAutolinks";
import { bodyToEditorHtml } from "@/lib/wordCount";

/**
 * Live-pass r2 item 4: before #46, typing "stern." then a new paragraph
 * "At dawn…" saved a bogus autolink. Load-time cleanup unwraps such links
 * (keeps the text) and never touches real URLs.
 */
const STERN =
  '<p>The pilot looked stern.</p><p>At dawn the bell rang.</p>'.replace(
    "stern.",
    '<a target="_blank" rel="noopener noreferrer nofollow" href="http://stern.At">stern.</a>',
  );

describe("unwrapBogusAutolinks", () => {
  it("unwraps the exact stern.At case from the live test", () => {
    expect(STERN).toContain('href="http://stern.At"');
    expect(unwrapBogusAutolinks(STERN)).toBe(
      "<p>The pilot looked stern.</p><p>At dawn the bell rang.</p>",
    );
  });

  it("unwraps a glued sentence end inside one paragraph (end.The)", () => {
    const html =
      '<p>It was the <a target="_blank" rel="noopener noreferrer nofollow" href="http://end.The">end.The</a> tide turned.</p>';
    expect(unwrapBogusAutolinks(html)).toBe("<p>It was the end.The tide turned.</p>");
  });

  it("handles attribute order / single quotes and several links", () => {
    const html =
      "<p><a href='http://calm.Then' rel=\"nofollow\">calm.</a> x <a href=\"http://stern.At\" target=\"_blank\">stern.</a></p>";
    expect(unwrapBogusAutolinks(html)).toBe("<p>calm. x stern.</p>");
  });

  it("is idempotent", () => {
    const once = unwrapBogusAutolinks(STERN);
    expect(unwrapBogusAutolinks(once)).toBe(once);
  });

  it.each([
    ["https URL", '<p><a href="https://stern.at">stern.at</a></p>'],
    ["bare domain the user typed", '<p><a href="http://example.com">example.com</a></p>'],
    ["lowercase TLD after a period", '<p><a href="http://notes.md">notes.md</a></p>'],
    ["www link", '<p><a href="http://www.stern.At">www.stern.At</a></p>'],
    ["explicit scheme in text", '<p><a href="http://stern.At">http://stern.At</a></p>'],
    ["URL with a path", '<p><a href="http://stern.at/docs">stern.</a></p>'],
    ["link text unrelated to host", '<p><a href="http://stern.At">click here</a></p>'],
    ["subdomain URL", '<p><a href="http://docs.python.org">docs.python.org</a></p>'],
    ["mailto", '<p><a href="mailto:mara@port.ashen">Mara</a></p>'],
    ["https with prose-like host", '<p><a href="https://stern.At">stern.</a></p>'],
    ["host with port", '<p><a href="http://stern.At:8080">stern.</a></p>'],
    ["nested markup inside the link", '<p><a href="http://stern.At"><strong>stern.</strong></a></p>'],
    ["non-letter tail", '<p><a href="http://stern.At2">stern.</a></p>'],
  ])("never unwraps a real / non-matching link: %s", (_label, html) => {
    expect(unwrapBogusAutolinks(html)).toBe(html);
  });

  it("leaves bodies without links (and plain text) untouched", () => {
    expect(unwrapBogusAutolinks("<p>No links here.</p>")).toBe("<p>No links here.</p>");
    expect(unwrapBogusAutolinks("plain stern.At text")).toBe("plain stern.At text");
    expect(unwrapBogusAutolinks("")).toBe("");
  });
});

describe("bodyToEditorHtml applies the cleanup at load", () => {
  it("unwraps the stern.At autolink when a saved body loads", () => {
    expect(bodyToEditorHtml(STERN)).toBe(
      "<p>The pilot looked stern.</p><p>At dawn the bell rang.</p>",
    );
  });

  it("keeps real links", () => {
    const html = '<p>See <a href="https://example.com/a">https://example.com/a</a></p>';
    expect(bodyToEditorHtml(html)).toBe(html);
  });
});
