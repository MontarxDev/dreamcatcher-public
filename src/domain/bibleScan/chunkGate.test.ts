import { describe, expect, it } from "vitest";
import { chunkGate } from "@/domain/bibleScan/chunkGate";
import { partSketch } from "@/domain/bibleScan/sketch";

const known = new Set(["mara voss", "mara", "voss"]);
const TEXT_NEW = "Mara Voss climbed the pier. Later, said Tobias Crane quietly, and Tobias Crane waved.";
const TEXT_KNOWN = "Mara Voss climbed the pier. Mara Voss waved at the boats and the gulls.";
const base = { known, dismissed: new Set<string>(), prevSketch: null, backfill: "newNames" as const, editedThisSession: false };

describe("chunkGate (per-part idle gate)", () => {
  it("unlisted names → unclear (first-time check allowed by 'only parts with new names')", () => {
    const g = chunkGate({ ...base, text: TEXT_NEW });
    expect(g).toMatchObject({ unclear: true, why: "new_names" });
    expect(g.newNames).toContain("Tobias Crane");
  });

  it("only known names, never AI-checked, backfill newNames → clear (local check is enough)", () => {
    expect(chunkGate({ ...base, text: TEXT_KNOWN })).toMatchObject({ unclear: false, why: "clear" });
  });

  it("backfill 'all' → a never-checked part gets one AI check", () => {
    expect(chunkGate({ ...base, text: TEXT_KNOWN, backfill: "all" })).toMatchObject({ unclear: true, why: "backfill_all" });
  });

  it("backfill 'none' blocks first-time checks of existing text, but not new writing", () => {
    expect(chunkGate({ ...base, text: TEXT_NEW, backfill: "none" })).toMatchObject({ unclear: false, why: "backfill_off" });
    expect(chunkGate({ ...base, text: TEXT_NEW, backfill: "none", editedThisSession: true })).toMatchObject({ unclear: true, why: "new_names" });
  });

  it("dismissed review names are not 'new'", () => {
    const g = chunkGate({ ...base, text: TEXT_NEW, dismissed: new Set(["tobias crane"]) });
    expect(g.unclear).toBe(false);
  });

  it("≥ 150 changed words vs the part's last AI sketch → unclear; small edits → clear", () => {
    const words = (n: number, w: string) => Array.from({ length: n }, (_, i) => `${w}${i % 50}`).join(" ");
    const before = `${TEXT_KNOWN} ${words(300, "alpha")}`;
    const small = `${before} ${words(20, "beta")}`;
    const big = `${before} ${words(200, "gamma")}`;
    const prevSketch = partSketch(before);
    expect(chunkGate({ ...base, text: small, prevSketch })).toMatchObject({ unclear: false });
    const g = chunkGate({ ...base, text: big, prevSketch });
    expect(g).toMatchObject({ unclear: true, why: "changed" });
    expect(g.changedWords!).toBeGreaterThanOrEqual(150);
  });

  it("Re-check all forces the AI", () => {
    expect(chunkGate({ ...base, text: TEXT_KNOWN, forceAi: true })).toMatchObject({ unclear: true, why: "recheck" });
  });
});
