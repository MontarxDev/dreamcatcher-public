import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

function source(path: string): string {
  return readFileSync(new URL(path, import.meta.url), "utf8");
}

describe("startup split", () => {
  it("keeps the spellcheck dictionary out of the module graph until cleanup runs", () => {
    const spell = source("../domain/cleanup/spellcheck.ts");
    expect(spell).toContain('from "nspell"');
    const cleanup = source("../domain/cleanup/offlineCleanup.ts");
    expect(cleanup).not.toMatch(/^import .*spellcheck/m);
    expect(cleanup).toContain('import("@/domain/cleanup/spellcheck")');
    expect(spell).not.toContain("dictionary-fr");
    expect(spell).not.toContain("dictionary-es");
    expect(spell).not.toContain("dictionary-de");
    const session = source("../domain/cleanup/spellSession.ts");
    expect(session).toContain('import("./dicts/fr")');
    expect(session).toContain('import("./dicts/es")');
    expect(session).toContain('import("./dicts/de")');
    expect(session).not.toMatch(/^import .*dicts\/fr/m);
    const live = source("../components/editor/LiveSpellExtension.ts");
    expect(live).not.toContain("dictionary-fr");
    expect(live).not.toContain('from "@/domain/cleanup/spellcheck"');
    expect(live).toContain("loadSpeller");
  });

  it("keeps prose measurement off the manuscript prompt path", () => {
    const profile = source("../domain/style/profile.ts");
    expect(profile).not.toContain("measureProse");
    expect(profile).not.toContain("fromSamples");
  });

  it("lazy-loads dialogs that are closed at first paint", () => {
    const app = source("../App.tsx");
    expect(app).not.toContain('from "@/components/AboutDialog"');
    expect(app).not.toContain('from "@/components/HelpDialog"');
    expect(app).not.toContain('from "@/components/WhatsNewDialog"');
    expect(app).not.toContain('from "@/components/FirstTimeCleanupModal"');
    expect(app).toContain("afterFirstPaint");
  });
});
