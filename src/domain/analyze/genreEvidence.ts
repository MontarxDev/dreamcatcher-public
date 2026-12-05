/**
 * Analyze must not label a story with a genre the text gives no evidence for
 * (a lighthouse mystery came back "Fantasy"). Known genre labels need at least a
 * couple of telltale words in the analysed text; otherwise the label is dropped
 * (left blank for the author) instead of guessed. Unknown/niche labels pass through
 * only for the subgenre-free case where the model named something we cannot judge.
 */

type Rule = { match: RegExp; evidence: RegExp; min: number };

const RULES: Rule[] = [
  {
    match: /\bfantasy\b/i,
    evidence:
      /\b(magic(?:al|ian)?|wizards?|witch(?:es)?|sorcer\w*|spells?|enchant\w*|dragons?|elves|elf|dwarves|dwarf|orcs?|goblins?|necromanc\w*|wands?|mages?|gods? and goddesses|prophecy|enchanted|incantation|runes?)\b/gi,
    min: 2,
  },
  {
    match: /\b(science[ -]?fiction|sci[ -]?fi|space opera|cyberpunk|dystopi\w*)\b/i,
    evidence:
      /\b(spaceships?|starships?|starship|androids?|robots?|aliens?|galax\w*|planets?|lasers?|cyborgs?|faster[- ]than[- ]light|hyperspace|interstellar|orbit|colony|artificial intelligence|neural|quantum|warp drive)\b/gi,
    min: 2,
  },
  {
    match: /\bhorror\b/i,
    evidence:
      /\b(blood|scream\w*|corpse|ghosts?|haunt\w*|demons?|monstrous|nightmare|terror|dread|undead|zombies?|possessed|slaughter\w*|gore|shriek\w*)\b/gi,
    min: 3,
  },
  {
    match: /\b(romance|romantic)\b/i,
    evidence:
      /\b(kiss\w*|love[sd]?|lover|beloved|heart (?:raced|pounded|ached)|embrace[ds]?|desire|passion\w*|longing|courtship|affection)\b/gi,
    min: 3,
  },
  {
    match: /\bwestern\b/i,
    evidence: /\b(cowboys?|saloon|sheriff|outlaws?|revolver|horseback|ranch|frontier|stagecoach|gunslinger|posse)\b/gi,
    min: 2,
  },
  {
    match: /\b(historical)\b/i,
    evidence: /\b(century|king|queen|empire|regiment|duke|parliament|carriage|the war|monarch|colonel|lord)\b/gi,
    min: 2,
  },
  {
    match: /\b(mystery|detective|whodunit|crime)\b/i,
    evidence:
      /\b(murder\w*|detective|inspector|clues?|suspects?|investigat\w*|alibi|corpse|body was found|smuggl\w*|theft|stolen|missing|ledger|forged|evidence|witness|secret|disappear\w*)\b/gi,
    min: 2,
  },
  {
    match: /\bthriller\b/i,
    evidence: /\b(chase[ds]?|assassin\w*|bomb|hostage|spy|agent|conspiracy|fugitive|ambush|danger|killer|pursued)\b/gi,
    min: 2,
  },
];

/** Count distinct-enough hits (all occurrences, capped) of an evidence pattern. */
function hits(text: string, re: RegExp): number {
  const m = text.match(re);
  return m ? m.length : 0;
}

/** True when the genre label is supported by the text (or we cannot judge it). */
export function genreHasEvidence(label: string, text: string): boolean {
  const g = label.trim();
  if (!g) return false;
  const rules = RULES.filter((r) => r.match.test(g));
  if (rules.length === 0) return true; // a label we have no rule for: trust the author's text/model
  return rules.every((r) => hits(text, r.evidence) >= r.min);
}

/** The label if it has evidence in `text`, else "" (left blank for the author). */
export function evidencedGenre(label: string, text: string): string {
  return genreHasEvidence(label, text) ? label.trim() : "";
}

type GenreHolder = {
  overviewHints: { genre: string; subgenre: string };
  synthesis: { genre: string; subgenre: string } | null;
};

/** Blank any genre/subgenre the analysed text does not support (returns a new object). */
export function dropUnevidencedGenre<T extends GenreHolder>(memory: T, text: string): T {
  return {
    ...memory,
    overviewHints: {
      ...memory.overviewHints,
      genre: evidencedGenre(memory.overviewHints.genre, text),
      subgenre: evidencedGenre(memory.overviewHints.subgenre, text),
    },
    synthesis: memory.synthesis
      ? {
          ...memory.synthesis,
          genre: evidencedGenre(memory.synthesis.genre, text),
          subgenre: evidencedGenre(memory.synthesis.subgenre, text),
        }
      : null,
  };
}

/**
 * Analyze role for a named person: the model's role if it gave a real one; "Other" or
 * nothing becomes "Supporting" (a named character who appears in the story is at least
 * that — the harbormaster and the daughter are not "Other"). Never invents Protagonist /
 * Antagonist etc. without the model saying so.
 */
export function analyzedCharacterRole(role: string): string {
  const r = role.trim();
  if (!r || r.toLowerCase() === "other") return "Supporting";
  return r;
}
