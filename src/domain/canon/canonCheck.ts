import type { BibleItem, StoryBibleData } from "@/domain/bible/types";
import { itemStateAt } from "@/domain/bible/chapterGates";
import type { ChapterPosition } from "@/domain/bible/progressions";
import { isEntityMentioned } from "@/domain/prompt/mentionMatch";

/**
 * Cheap canon check (tester round, items 12 + 19). Runs on this computer with
 * no AI call, after a suggestion arrives, and only FLAGS — it never edits the
 * text. Three checks:
 *  1. Clothing that contradicts what the story established ("golden robes"
 *     when Tom only has the folded speedo).
 *  2. Romance between characters the Bible lists as family.
 *  3. Spoilers: the suggestion repeats a run of words from text that comes
 *     later (next part / next chapter), i.e. it narrates ahead.
 */
export type CanonWarning = { kind: "clothing" | "family" | "spoiler" | "item" | "local"; message: string };

/** Clothing nouns grouped so "robe" and "robes" count as the same thing. */
const CLOTHING: Record<string, string[]> = {
  speedo: ["speedo", "speedos", "swim trunks", "trunks", "swimsuit", "bathing suit", "bikini"],
  robe: ["robe", "robes", "gown", "gowns", "vestments"],
  cloak: ["cloak", "cloaks", "cape", "capes", "mantle"],
  armor: ["armor", "armour", "breastplate", "chainmail", "mail shirt"],
  suit: ["suit", "tuxedo", "blazer"],
  dress: ["dress", "dresses", "skirt"],
  jeans: ["jeans", "trousers", "pants", "slacks", "overalls"],
  shirt: ["shirt", "t-shirt", "tunic", "blouse"],
  coat: ["coat", "jacket", "parka", "overcoat"],
  uniform: ["uniform", "uniforms"],
  rags: ["rags", "loincloth"],
  naked: ["naked", "nude", "unclothed"],
};

const FAMILY = /\b(mother|father|mom|dad|mum|sister|brother|son|daughter|aunt|uncle|cousin|niece|nephew|grand(?:mother|father|son|daughter)|sibling|twin)\b/i;
const ROMANCE = /\b(kiss(?:ed|es|ing)?|lovers?|romantic|romance|caress(?:ed|es)?|seduc\w*|desire[sd]?|making love|made love|in love with|aroused|embrace[sd]? (?:passionately|hungrily))\b/i;

function clothingGroups(text: string): Map<string, string> {
  const found = new Map<string, string>();
  const lower = ` ${text.toLowerCase()} `;
  for (const [group, words] of Object.entries(CLOTHING)) {
    for (const w of words) {
      if (new RegExp(`[^a-z]${w.replace(/[-\s]/g, "[-\\s]")}[^a-z]`).test(lower)) {
        found.set(group, w);
        break;
      }
    }
  }
  return found;
}

function sentences(text: string): string[] {
  return text.split(/(?<=[.!?…])\s+|\n+/).filter((s) => s.trim());
}

function words(text: string): string[] {
  return text.toLowerCase().match(/[a-z0-9’']+/g) ?? [];
}

/** First run of `min` identical consecutive words shared by a and b. */
export function sharedRun(a: string, b: string, min = 7): string | null {
  const wa = words(a);
  const wb = words(b);
  if (wa.length < min || wb.length < min) return null;
  const grams = new Set<string>();
  for (let i = 0; i + min <= wb.length; i++) grams.add(wb.slice(i, i + min).join(" "));
  for (let i = 0; i + min <= wa.length; i++) {
    const g = wa.slice(i, i + min).join(" ");
    if (grams.has(g)) return g;
  }
  return null;
}

export function canonCheck(opts: {
  /** The AI suggestion. */
  output: string;
  /** What the story established: the selection, its chapter, Bible key facts. */
  established: string;
  bible?: (Pick<StoryBibleData, "characters" | "keyDetails"> & { items?: BibleItem[] }) | null;
  /** Text that comes later (rest of the chapter / next chapter). */
  later?: string;
  /** The writer's selected text (an item named there is fair game). */
  selection?: string;
  /** Chapter being worked on, for the item tracker. */
  chapterPosition?: ChapterPosition | null;
}): CanonWarning[] {
  const out: CanonWarning[] = [];
  const bibleText = opts.bible
    ? [opts.bible.keyDetails, ...opts.bible.characters.map((c) => c.appearance)].join("\n")
    : "";
  const known = clothingGroups(`${opts.established}\n${bibleText}`);
  const said = clothingGroups(opts.output);
  if (known.size > 0) {
    const fresh = [...said].filter(([g]) => !known.has(g)).map(([, w]) => w);
    if (fresh.length > 0) {
      out.push({
        kind: "clothing",
        message: `Mentions ${fresh.map((w) => `“${w}”`).join(", ")}, but the story so far has ${[...known.values()]
          .map((w) => `“${w}”`)
          .join(", ")}. Check the clothing matches your canon.`,
      });
    }
  }

  if (opts.bible) {
    const byId = new Map(opts.bible.characters.map((c) => [c.id, c]));
    const firstName = (n: string) => n.trim().split(/\s+/)[0] ?? n;
    const has = (s: string, n: string) =>
      new RegExp(`\\b${firstName(n).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i").test(s);
    const pairs: [string, string][] = [];
    for (const c of opts.bible.characters) {
      for (const link of c.relationshipLinks ?? []) {
        const other = byId.get(link.targetId);
        if (other && FAMILY.test(link.note)) pairs.push([c.name, other.name]);
      }
    }
    for (const s of sentences(opts.output)) {
      if (!ROMANCE.test(s)) continue;
      const hit = pairs.find(([a, b]) => has(s, a) && has(s, b));
      if (hit) {
        out.push({
          kind: "family",
          message: `Romantic wording between ${hit[0]} and ${hit[1]}, who your Story Bible lists as family.`,
        });
        break;
      }
    }
  }

  // 4. Item tracker: a lost or destroyed item turning up again.
  for (const it of opts.bible?.items ?? []) {
    const st = itemStateAt(it.states, opts.chapterPosition ?? null);
    if (!st || st.state === "active" || !it.name.trim()) continue;
    if (!isEntityMentioned(opts.output, it.name, it.aliases)) continue;
    if (opts.selection && isEntityMentioned(opts.selection, it.name, it.aliases)) continue;
    out.push({
      kind: "item",
      message: `Uses “${it.name.trim()}”, but your item tracker says it is ${st.state} by this chapter${st.note?.trim() ? ` (${st.note.trim()})` : ""}.`,
    });
    break;
  }

  if (opts.later?.trim()) {
    const run = sharedRun(opts.output, opts.later);
    if (run) {
      out.push({
        kind: "spoiler",
        message: `Repeats “${run}…” from a later part of the book — it may give away what happens next.`,
      });
    }
  }
  return out;
}
