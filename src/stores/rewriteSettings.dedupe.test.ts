/** @vitest-environment happy-dom */
import { describe, expect, it } from "vitest";
import { BUILTIN_REWRITE_PRESETS, REMOVED_REWRITE_PRESET_IDS, useRewriteSettings } from "@/stores/rewriteSettings";
import { EXPAND_PRESETS } from "@/stores/sparkSettings";

describe("Rewrite vs Expand do not overlap (tester round, item 13)", () => {
  it("Rewrite keeps same-length rewording; lengthening options live only in Expand", () => {
    const ids = BUILTIN_REWRITE_PRESETS.map((p) => p.id);
    for (const gone of REMOVED_REWRITE_PRESET_IDS) expect(ids).not.toContain(gone);
    const labels = (xs: { label: string }[]) => xs.map((x) => x.label.toLowerCase().replace(/[^a-z]/g, ""));
    const rewrite = new Set(labels(BUILTIN_REWRITE_PRESETS));
    for (const l of labels(EXPAND_PRESETS)) expect(rewrite.has(l)).toBe(false);
  });

  it("an old save pointing at a moved preset or the Longer length falls back safely", async () => {
    localStorage.setItem(
      "dreamcatcher.rewrite-settings",
      JSON.stringify({ state: { lastPresetId: "sensory-focus", lengthMode: "longer", cardCount: 2 }, version: 0 }),
    );
    await useRewriteSettings.persist.rehydrate();
    const s = useRewriteSettings.getState();
    expect(s.lastPresetId).toBe("rephrase");
    expect(s.lengthMode).toBe("same");
    expect(s.cardCount).toBe(2);
  });
});
