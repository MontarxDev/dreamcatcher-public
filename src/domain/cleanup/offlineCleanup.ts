import { htmlToPlain } from "@/domain/analyze/htmlToPlain";
import {
  CLEANUP_KEPT_ORIGINAL,
  cleanupDrifted,
} from "@/domain/cleanup/cleanupLengthGuard";
import { indexProtectedNames } from "@/domain/cleanup/protectedNames";
import type { CleanupChapterResult } from "@/domain/cleanup/cleanupChapterWithAi";
import { plainToHtml } from "@/domain/import/plainToHtml";
import { cleanDisfluencies } from "@/domain/stt/disfluency";

function escapeReg(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function maskPhrases(
  text: string,
  phrases: string[],
): { text: string; placeholders: string[]; originals: string[] } {
  const originals: string[] = [];
  const placeholders: string[] = [];
  let out = text;
  const sorted = [...new Set(phrases.map((p) => p.trim()).filter((p) => /\s/.test(p)))].sort(
    (a, b) => b.length - a.length,
  );
  for (const phrase of sorted) {
    const pattern = phrase.split(/\s+/).map(escapeReg).join("\\s+");
    out = out.replace(new RegExp(pattern, "gi"), (match) => {
      const token = `⟦${originals.length}⟧`;
      originals.push(match);
      placeholders.push(token);
      return token;
    });
  }
  return { text: out, placeholders, originals };
}

function unmask(text: string, originals: string[]): string {
  return text.replace(/⟦(\d+)⟧/g, (match, index: string) => originals[Number(index)] ?? match);
}

function cleanProse(
  text: string,
  names: string[],
  spell: (prose: string, protectedTokens: Set<string>) => string,
): string {
  const { tokens, phrases } = indexProtectedNames(names);
  const masked = maskPhrases(text, phrases);
  const disfluent = cleanDisfluencies(masked.text, {
    level: "light",
    keepWords: [...tokens, ...masked.placeholders],
  });
  const spelled = spell(disfluent, tokens);
  return unmask(spelled, masked.originals);
}

function rewriteHtml(
  html: string,
  names: string[],
  spell: (prose: string, protectedTokens: Set<string>) => string,
): string {
  const rewrite = (text: string) => cleanProse(text, names, spell);
  if (!/<[a-z][\s\S]*>/i.test(html)) return plainToHtml(rewrite(html));
  if (typeof DOMParser === "undefined") return plainToHtml(rewrite(htmlToPlain(html)));

  const doc = new DOMParser().parseFromString(html, "text/html");
  const blocks = [...doc.body.querySelectorAll("p, li")];
  if (blocks.length === 0) return plainToHtml(rewrite(htmlToPlain(html)));
  for (const el of blocks) {
    if (el.closest("h1, h2, h3, h4, h5, h6")) continue;
    const original = el.textContent ?? "";
    const next = rewrite(original);
    if (next !== original) el.textContent = next;
  }
  return doc.body.innerHTML;
}

/**
 * Offline manuscript cleanup: light disfluency (fillers, stutters, repeated
 * words) plus clear misspellings. No model and no network. Story Bible names
 * passed in `protectedNames` are not changed. The same ±10% / ending guard as
 * the AI path keeps the original when the edit drifts too far.
 */
export async function cleanupChapterOffline(
  html: string,
  protectedNames: string[] = [],
): Promise<CleanupChapterResult> {
  const before = htmlToPlain(html);
  if (!before.trim()) return { html, changed: false };

  // nspell and the dictionary load with this pass, not with the app shell.
  const { applyClearMisspellings } = await import("@/domain/cleanup/spellcheck");
  const nextHtml = rewriteHtml(html, protectedNames, applyClearMisspellings);
  const after = htmlToPlain(nextHtml);
  if (after.replace(/\s+/g, " ").trim() === before.replace(/\s+/g, " ").trim()) {
    return { html, changed: false };
  }
  if (cleanupDrifted(before, after)) {
    return { html, changed: false, error: CLEANUP_KEPT_ORIGINAL };
  }
  return { html: nextHtml, changed: true };
}
