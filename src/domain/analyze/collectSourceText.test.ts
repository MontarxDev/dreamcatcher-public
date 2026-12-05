import { describe, expect, it } from "vitest";
import { collectSourceText } from "@/domain/analyze/collectSourceText";

const docs = [
  {
    id: "1",
    title: "Ch1",
    kind: "document",
    body: "<p>Hello world from chapter one</p>",
  },
  {
    id: "2",
    title: "Ch2",
    kind: "document",
    body: "<p>Second chapter text here</p>",
  },
  {
    id: "f",
    title: "Folder",
    kind: "folder",
    body: "",
  },
];

describe("collectSourceText", () => {
  it("collects project documents", () => {
    const c = collectSourceText({ scope: "project", documents: docs });
    expect(c.chapters).toHaveLength(2);
    expect(c.totalWords).toBeGreaterThan(0);
  });

  it("skips documents flagged excludeFromAi", () => {
    const withFlag = [
      ...docs,
      {
        id: "research",
        title: "Research notes",
        kind: "document",
        body: "<p>Secret lore dump never for AI</p>",
        excludeFromAi: true,
      },
    ];
    const c = collectSourceText({ scope: "project", documents: withFlag });
    expect(c.chapters.map((ch) => ch.documentId)).toEqual(["1", "2"]);
    expect(c.chapters.every((ch) => !ch.text.includes("Secret lore"))).toBe(
      true,
    );

    const single = collectSourceText({
      scope: "document",
      documents: withFlag,
      activeDocumentId: "research",
    });
    expect(single.chapters).toHaveLength(0);
  });

  it("uses selection", () => {
    const c = collectSourceText({
      scope: "selection",
      documents: docs,
      selectionText: "only this",
    });
    expect(c.chapters).toHaveLength(1);
    expect(c.chapters[0].text).toBe("only this");
  });

  it("uses live editor text for active doc", () => {
    const c = collectSourceText({
      scope: "document",
      documents: docs,
      activeDocumentId: "1",
      liveEditorText: "live override text here",
    });
    expect(c.chapters[0].text).toContain("live override");
  });
});
