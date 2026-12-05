import { describe, expect, it } from "vitest";
import { parseJourneyFromText } from "@/domain/worldmap/parseJourneyFromText";

describe("parseJourneyFromText", () => {
  it("parses numbered stops and title", () => {
    const text = `Journey title: The Long Road
1. London
2. Dover
3. Calais — by ferry
`;
    const r = parseJourneyFromText(text);
    expect(r.title).toBe("The Long Road");
    expect(r.names).toEqual(["London", "Dover", "Calais"]);
  });

  it("parses bullet lists", () => {
    const r = parseJourneyFromText(`- Castle
- Forest
- Peak`);
    expect(r.names).toEqual(["Castle", "Forest", "Peak"]);
  });
});
