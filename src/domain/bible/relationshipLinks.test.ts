import { describe, expect, it } from "vitest";
import {
  addRelationshipLink,
  listRelationshipLinksForDisplay,
  moveRelationshipLink,
  removeRelationshipLink,
  reorderRelationshipLinks,
  sanitizeRelationshipLinks,
  updateRelationshipNote,
} from "@/domain/bible/relationshipLinks";

describe("sanitizeRelationshipLinks", () => {
  it("drops empty General rows but keeps General with notes", () => {
    expect(
      sanitizeRelationshipLinks([
        { targetId: "", note: "" },
        { targetId: "", note: "  " },
        { targetId: "", note: "legacy" },
        { targetId: "b", note: "" },
      ]),
    ).toEqual([
      { targetId: "", note: "legacy" },
      { targetId: "b", note: "" },
    ]);
  });

  it("keeps only the first General with notes", () => {
    expect(
      sanitizeRelationshipLinks([
        { targetId: "", note: "one" },
        { targetId: "b", note: "" },
        { targetId: "", note: "two" },
      ]),
    ).toEqual([
      { targetId: "", note: "one" },
      { targetId: "b", note: "" },
    ]);
  });
});

describe("addRelationshipLink", () => {
  it("appends a named link and refuses duplicates", () => {
    const once = addRelationshipLink([], "b");
    expect(once).toEqual([{ targetId: "b", note: "" }]);
    expect(addRelationshipLink(once, "b")).toEqual(once);
    expect(addRelationshipLink(once, "c")).toEqual([
      { targetId: "b", note: "" },
      { targetId: "c", note: "" },
    ]);
  });

  it("ignores empty target ids", () => {
    expect(addRelationshipLink([], "")).toEqual([]);
    expect(addRelationshipLink([], "  ")).toEqual([]);
  });
});

describe("listRelationshipLinksForDisplay", () => {
  it("preserves array order without A–Z sort", () => {
    const listed = listRelationshipLinksForDisplay([
      { targetId: "a", note: "knows Zed" },
      { targetId: "", note: "misc" },
      { targetId: "b", note: "loves Ada" },
      { targetId: "", note: "" },
    ]);
    expect(listed.map((l) => l.targetId)).toEqual(["a", "", "b"]);
  });
});

describe("reorderRelationshipLinks", () => {
  it("moves an item to a new index", () => {
    const links = [
      { targetId: "a", note: "" },
      { targetId: "b", note: "" },
      { targetId: "c", note: "" },
    ];
    expect(
      reorderRelationshipLinks(links, 2, 0).map((l) => l.targetId),
    ).toEqual(["c", "a", "b"]);
  });
});

describe("moveRelationshipLink", () => {
  it("moves by direction and no-ops at edges", () => {
    const links = [
      { targetId: "a", note: "" },
      { targetId: "b", note: "" },
      { targetId: "c", note: "" },
    ];
    expect(moveRelationshipLink(links, "b", -1).map((l) => l.targetId)).toEqual(
      ["b", "a", "c"],
    );
    expect(moveRelationshipLink(links, "a", -1).map((l) => l.targetId)).toEqual(
      ["a", "b", "c"],
    );
    expect(moveRelationshipLink(links, "c", 1).map((l) => l.targetId)).toEqual([
      "a",
      "b",
      "c",
    ]);
  });
});

describe("update and remove", () => {
  it("updates notes and removes by targetId", () => {
    let links = addRelationshipLink([], "b");
    links = addRelationshipLink(links, "c");
    links = updateRelationshipNote(links, "b", "allies");
    expect(links.find((l) => l.targetId === "b")?.note).toBe("allies");
    links = removeRelationshipLink(links, "b");
    expect(links.map((l) => l.targetId)).toEqual(["c"]);
  });

  it("clearing a General note drops the row", () => {
    const links = updateRelationshipNote(
      [{ targetId: "", note: "legacy" }],
      "",
      "   ",
    );
    expect(links).toEqual([]);
  });
});
