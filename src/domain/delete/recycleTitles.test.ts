import { describe, expect, it } from "vitest";
import {
  isGenericLabel,
  titleFromCanvasCard,
  titleFromDocumentFields,
  rowDisplayTitle,
} from "@/domain/delete/recycleTitles";
import type { RecycleBinRow } from "@/domain/delete/trashTypes";

describe("recycleTitles", () => {
  it("treats Untitled and kind labels as generic", () => {
    expect(isGenericLabel("document", "Untitled")).toBe(true);
    expect(isGenericLabel("canvas_card", "Character")).toBe(true);
    expect(isGenericLabel("canvas_card", "Mira Vale")).toBe(false);
    expect(isGenericLabel("character", "Unnamed character")).toBe(true);
  });

  it("prefers document title, then heading, then body snippet", () => {
    expect(titleFromDocumentFields("Chapter 3", "<p>ignored</p>")).toBe(
      "Chapter 3",
    );
    expect(
      titleFromDocumentFields(
        "Untitled",
        "<h2>The Crossing</h2><p>Rain on the glass.</p>",
      ),
    ).toBe("The Crossing");
    expect(
      titleFromDocumentFields(
        "Untitled",
        "<p>Rain on the glass. She waited.</p>",
      ),
    ).toBe("Rain on the glass. She waited.");
  });

  it("uses canvas body when title is a kind label", () => {
    expect(
      titleFromCanvasCard({
        title: "Character",
        body: "Captain Lys of the Night Watch",
        kind: "character",
      }),
    ).toBe("Captain Lys of the Night Watch");
    expect(
      titleFromCanvasCard({
        title: "Mira",
        body: "ignored",
        kind: "character",
      }),
    ).toBe("Mira");
  });

  it("rowDisplayTitle prefers enriched doc titles over Untitled", () => {
    const row: RecycleBinRow = {
      id: "document:1",
      kind: "document",
      title: "Untitled",
      deletedAt: new Date().toISOString(),
      refId: "1",
    };
    expect(
      rowDisplayTitle(row, [], { "document:1": "Rain on the glass." }, []),
    ).toBe("Rain on the glass.");
  });
});

describe("recycleTitles factions", () => {
  it("names a binned faction from its card (description when unnamed)", () => {
    const row: RecycleBinRow = { id: "bible:p1:t1", kind: "faction", title: "Unnamed faction", deletedAt: "2026-01-01", projectId: "p1", refId: "t1" };
    const trash = [{ id: "t1", title: "Unnamed faction", payload: { name: "", description: "Sellswords from the south" } }];
    expect(isGenericLabel("faction", "Unnamed faction")).toBe(true);
    expect(rowDisplayTitle(row, [], {}, trash)).toBe("Sellswords from the south");
  });
});
