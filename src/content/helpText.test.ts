import { describe, expect, it } from "vitest";
import { ALL_SELECTION_ACTION_IDS } from "@/domain/shell/selectionActions";
import { BRAINSTORM_CATEGORIES, DESCRIBE_PRESETS, EXPAND_PRESETS } from "@/stores/sparkSettings";
import { BUILTIN_REWRITE_PRESETS } from "@/stores/rewriteSettings";
import { ACTION_HELP, BRAINSTORM_HELP, DESCRIBE_HELP, EXPAND_HELP, REWRITE_HELP } from "@/content/helpText";

/** Tester: hovering an option (e.g. "Slow the scene") must explain what it does. */
describe("hover help covers every AI option", () => {
  const plain = (s: string | undefined) => {
    expect(s, "missing help").toBeTruthy();
    expect(s!.length).toBeGreaterThan(30);
  };
  it("selection / right-click actions", () => ALL_SELECTION_ACTION_IDS.forEach((id) => plain(ACTION_HELP[id])));
  it("Expand, Rewrite, Describe and Brainstorm options", () => {
    EXPAND_PRESETS.forEach((p) => plain(EXPAND_HELP[p.id]));
    BUILTIN_REWRITE_PRESETS.forEach((p) => plain(REWRITE_HELP[p.id]));
    DESCRIBE_PRESETS.forEach((p) => plain(DESCRIBE_HELP[p.id]));
    BRAINSTORM_CATEGORIES.forEach((c) => plain(BRAINSTORM_HELP[c.id]));
  });
  it("'Slow the scene' explains it slows/fleshes out the moment", () => {
    expect(EXPAND_HELP["slow-scene"]).toMatch(/slow/i);
  });
});
