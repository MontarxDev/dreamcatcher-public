import { describe, expect, it } from "vitest";
import {
  emptyBinConfirm,
  restoreDestination,
  restoreToastMessage,
  revealBibleTab,
} from "@/domain/delete/restoreFeedback";

describe("restore feedback", () => {
  it("names the place a chapter returns to", () => {
    expect(restoreToastMessage("Chapter 3", "document")).toBe(
      "Restored “Chapter 3” to Chapters",
    );
    expect(restoreDestination("character")).toBe("Characters");
    expect(revealBibleTab("location")).toBe("world");
    expect(revealBibleTab("document")).toBeNull();
  });

  it("empty-bin confirm names the count and is the permanent action", () => {
    expect(emptyBinConfirm(4).title).toBe("Permanently remove 4 items?");
    expect(emptyBinConfirm(1).description).toBe(
      "This item leaves the Recycling Bin and cannot be restored.",
    );
    expect(emptyBinConfirm(1).description).not.toBe(emptyBinConfirm(1).title);
    expect(emptyBinConfirm(4).title).not.toMatch(/delete forever/i);
  });
});
