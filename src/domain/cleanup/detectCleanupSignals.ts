/**
 * Cheap, offline "does this manuscript need a cleanup pass?" check, run
 * before the first-time "Clean up manuscript?" offer after import
 * (heuristics first: a clean, already-edited file skips the dialog — and the
 * AI cost — entirely). It looks for what that cleanup fixes: dictation
 * artifacts, common misspellings and missing apostrophes, lowercase "i",
 * lowercase sentence starts, doubled words, stray spaces before punctuation,
 * and long unpunctuated runs. The writer can still run the cleanup any time
 * from the command palette ("Clean up manuscript…").
 */

export type CleanupSignal = {
  kind:
    | "dictation"
    | "misspelling"
    | "lowercase-i"
    | "lowercase-start"
    | "doubled-word"
    | "space-before-punct"
    | "double-space"
    | "run-on";
  sample: string;
};

export const MISSPELLINGS = new Set(
  (
    "teh recieve recieved alot definately definatly seperate occured untill wierd thier beleive " +
    "goverment tommorow tomorow accomodate arguement begining calender embarass existance foriegn " +
    "freind happend independant knowlege neccessary occurence persistant posession refered " +
    "succesful truely wich becuase becasue dont didnt doesnt isnt wasnt werent couldnt wouldnt " +
    "shouldnt hasnt havent youre theyre ive youve weve theyve hes shes whats thats wheres " +
    "arent aint im"
  ).split(" "),
);

/** Doubles that are often intentional ("that that", "had had", "no no"). */
const OK_DOUBLES = new Set(
  "that had is was no yes very so oh ha ah go come now there well bye knock tick tsk hush run please never".split(
    " ",
  ),
);

const DICTATION = /\b(new paragraph|new line|open quote|close quote|end quote|question mark|exclamation point)\b|\b(comma|period)\s*$/i;

function clip(s: string, at: number): string {
  const a = Math.max(0, at - 20);
  return s.slice(a, at + 25).replace(/\s+/g, " ").trim();
}

/** Signals found in prose paragraphs (headings excluded by the caller). */
export function detectCleanupSignals(paragraphs: string[], max = 20): CleanupSignal[] {
  const out: CleanupSignal[] = [];
  const add = (kind: CleanupSignal["kind"], p: string, at: number) => {
    if (out.length < max) out.push({ kind, sample: clip(p, at) });
  };
  for (const raw of paragraphs) {
    if (out.length >= max) break;
    const p = raw.replace(/\u00a0/g, " ");
    const text = p.trim();
    if (!text) continue;
    let m: RegExpExecArray | null;

    if ((m = DICTATION.exec(text))) add("dictation", text, m.index);

    for (const w of text.matchAll(/\b[a-z]+\b/g)) {
      if (MISSPELLINGS.has(w[0])) {
        add("misspelling", text, w.index ?? 0);
        break;
      }
    }

    if ((m = /(^|[\s"“(])i(?=[\s,.;:!?'’]|$)/.exec(text))) add("lowercase-i", text, m.index);

    // Paragraph or sentence starting lowercase (not after an ellipsis / abbreviation).
    if (/^["“(]?[a-z]/.test(text)) add("lowercase-start", text, 0);
    else if ((m = /(?<![.\s][a-z]|\.\.|…|\b(?:Mr|Mrs|Ms|Dr|St|vs|etc|e\.g|i\.e))[.!?]["”’)]?\s+[a-z]/.exec(text))) {
      add("lowercase-start", text, m.index);
    }

    for (const d of text.matchAll(/\b([A-Za-z]+)\s+\1\b/gi)) {
      if (!OK_DOUBLES.has(d[1]!.toLowerCase())) {
        add("doubled-word", text, d.index ?? 0);
        break;
      }
    }

    if ((m = /\w\s+[,;:!?](\s|$)|\w\s+\.(?!\.)(\s|$)/.exec(text))) add("space-before-punct", text, m.index);
    if ((m = /\S {2,}\S/.exec(text))) add("double-space", text, m.index);

    const words = text.split(/\s+/).length;
    if (words >= 60 && !/[.!?…]/.test(text)) add("run-on", text, 0);
  }
  return out;
}

/** Plain paragraphs of an HTML chapter body (headings dropped). */
export function proseParagraphsFromHtml(html: string): string[] {
  if (!html.trim()) return [];
  if (!/<[a-z][\s\S]*>/i.test(html)) return html.split(/\n{2,}/);
  const doc = new DOMParser().parseFromString(html, "text/html");
  const out: string[] = [];
  doc.body.querySelectorAll("p, li, blockquote").forEach((el) => {
    if (el.tagName === "BLOCKQUOTE" && el.querySelector("p")) return;
    out.push(el.textContent ?? "");
  });
  if (out.length === 0) out.push(doc.body.textContent ?? "");
  return out;
}

/** Heuristics first: offer the AI cleanup only when there is something to clean. */
export function manuscriptNeedsCleanup(bodies: string[]): {
  needed: boolean;
  signals: CleanupSignal[];
} {
  const signals = detectCleanupSignals(bodies.flatMap(proseParagraphsFromHtml));
  return { needed: signals.length > 0, signals };
}
