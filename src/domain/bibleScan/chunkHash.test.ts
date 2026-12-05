import { describe, expect, it } from "vitest";
import { CHUNK_HASH_VERSION, chunkHash, djb2 } from "@/domain/bibleScan/chunkHash";

describe("chunkHash", () => {
  it("is versioned and carries two 32-bit hashes", () => {
    const h = chunkHash("Mara Voss climbed the pier.");
    expect(h.startsWith(`${CHUNK_HASH_VERSION}:`)).toBe(true);
    expect(h).toMatch(/^v1:[0-9a-f]{1,8}:[0-9a-f]{1,8}$/);
  });

  it("ignores whitespace-only differences", () => {
    expect(chunkHash("  Mara   Voss\n\nclimbed the pier. ")).toBe(
      chunkHash("Mara Voss climbed the pier."),
    );
  });

  it("changes on any word edit", () => {
    expect(chunkHash("Mara Voss climbed the pier.")).not.toBe(
      chunkHash("Mara Voss climbed the dock."),
    );
  });

  it("djb2 is a stable unsigned 32-bit number", () => {
    expect(djb2("abc")).toBe(djb2("abc"));
    expect(djb2("abc")).toBeGreaterThanOrEqual(0);
    expect(djb2("abc")).toBeLessThan(2 ** 32);
  });
});
