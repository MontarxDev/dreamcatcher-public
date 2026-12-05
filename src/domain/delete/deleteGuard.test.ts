import { describe, expect, it } from "vitest";
import { assertCanDelete, isDeleteLocked } from "@/domain/delete/deleteGuard";

describe("deleteGuard", () => {
  it("treats missing/false as unlocked", () => {
    expect(isDeleteLocked(undefined)).toBe(false);
    expect(isDeleteLocked(false)).toBe(false);
    expect(assertCanDelete(false).ok).toBe(true);
  });

  it("locks when protected", () => {
    expect(isDeleteLocked(true)).toBe(true);
    const r = assertCanDelete(true, "Bailey");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toContain("Bailey");
  });
});
