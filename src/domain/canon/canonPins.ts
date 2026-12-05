/**
 * Canon pins (extras round): one click turns a manuscript sentence into a
 * Story Bible Key Detail tagged with its chapter, e.g.
 *   "Ch 3: They gave him a red Speedo and nothing else."
 * Key Details always go into AI requests, so this is the strongest, cheapest
 * guard for the facts that matter most. Never edits the manuscript.
 */
import { manuscriptOrder } from "@/domain/bible/progressionWiring";
import { useBibleStore } from "@/stores/bibleStore";
import { useProjectStore } from "@/stores/projectStore";
import { toast } from "@/stores/toastStore";

export const PIN_MAX_CHARS = 140;

/** One Key Detail line: "Ch N: sentence". `;` would split the line, so it becomes ",". */
export function canonPinLine(text: string, chapterNumber: number | null): string {
  let t = text.replace(/\s+/g, " ").replace(/;/g, ",").trim();
  if (t.length > PIN_MAX_CHARS) t = `${t.slice(0, PIN_MAX_CHARS - 1).trimEnd()}…`;
  return chapterNumber ? `Ch ${chapterNumber}: ${t}` : t;
}

/** Append a line to Key Details unless the same fact is already there. */
export function addCanonPin(keyDetails: string, line: string): { keyDetails: string; added: boolean } {
  const norm = (s: string) => s.toLowerCase().replace(/^ch \d+:\s*/, "").replace(/[^a-z0-9]+/g, " ").trim();
  const want = norm(line);
  if (!want) return { keyDetails, added: false };
  const lines = keyDetails.split(/\n|;/).map((l) => l.trim()).filter(Boolean);
  if (lines.some((l) => norm(l) === want)) return { keyDetails, added: false };
  const base = keyDetails.replace(/\s+$/, "");
  return { keyDetails: base ? `${base}\n${line}` : line, added: true };
}

/** The sentence around a character offset in plain text (for "pin" with no selection). */
export function sentenceAt(text: string, offset: number): string {
  if (!text.trim()) return "";
  const at = Math.max(0, Math.min(offset, text.length));
  const before = text.slice(0, at);
  const after = text.slice(at);
  let start = 0;
  for (const m of before.matchAll(/[.!?…]["”’)]*\s+|\n/g)) start = (m.index ?? 0) + m[0].length;
  const endM = after.match(/[.!?…]["”’)]*(?=\s|$)|\n/);
  const end = endM ? at + (endM.index ?? 0) + (endM[0] === "\n" ? 0 : endM[0].length) : text.length;
  return text.slice(start, end).trim();
}

/** Pin `text` (from the open chapter) as canon. Returns the line pinned, or null. */
export function pinAsCanon(text: string): string | null {
  const t = text.trim();
  if (!t) {
    toast("Select a sentence (or click inside one) to pin it as canon.", "info");
    return null;
  }
  const bible = useBibleStore.getState();
  const docId = useProjectStore.getState().activeDocumentId;
  const idx = manuscriptOrder().findIndex((d) => d.id === docId);
  const line = canonPinLine(t, idx >= 0 ? idx + 1 : null);
  const res = addCanonPin(bible.data.keyDetails, line);
  if (!res.added) {
    toast("That fact is already pinned in Key Details.", "info");
    return null;
  }
  bible.pushBibleUndo("Pin as canon");
  bible.setData({ ...bible.data, keyDetails: res.keyDetails });
  toast(`Pinned as canon: “${line}”. The AI will always keep to it.`, "success", {
    action: {
      label: "Undo",
      onClick: () => {
        useBibleStore.getState().undoBible();
      },
    },
  });
  return line;
}
