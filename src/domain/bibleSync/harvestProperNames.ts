import type { HarvestCandidate } from "@/domain/bibleSync/types";
import {
  ABBREV_NO_SENTENCE_END,
  COMMON_FIRST_NAMES,
  DAYS,
  DEMONYMS,
  DEMONYM_EVENT_HEADS,
  HOLIDAYS,
  HOLIDAY_PHRASES,
  HONORIFICS,
  LANGUAGE_MODIFIERS,
  LONE_STOP_WORDS,
  MONTHS,
  NAME_LIKE_STOP_WORDS,
  NAME_PREFIX_ABBREVS,
  NAME_PARTICLES,
  NON_NAME_WORDS,
  NameIndex,
  ORG_SUFFIXES,
  PERSON_RANK_TITLES,
  PERSON_VERBS,
  PLACE_HEAD_WORDS,
  ROLE_MODIFIERS,
  ROLE_NOUNS,
  SENTENCE_START_WORDS,
  SPEECH_VERBS_BEFORE,
  STOP_WORDS,
  SURNAME_PLACE_WORDS,
  TITLE_WORDS,
  foldName,
  hasPlaceHead,
  nameTokens,
  titleGender,
  titlesConflict,
} from "@/domain/bibleSync/names";
import { groupNameHead } from "@/domain/bibleSync/groupNames";

/**
 * One capitalized name word. Hyphens and apostrophes stay inside the word
 * (Mary-Jane, O'Brien, D'Artagnan, McAllister); a trailing possessive or
 * contraction ("Pip's", "Pip'll") is not part of the name.
 */
const WORD =
  "\\p{Lu}[\\p{Ll}\\p{M}]*(?:\\p{Lu}[\\p{Ll}\\p{M}]+)*" +
  "(?:(?:-\\p{L}|['’]\\p{Lu})[\\p{Ll}\\p{M}]*(?:\\p{Lu}[\\p{Ll}\\p{M}]+)*)*";
/** Up to three capitalized words on one line (never across a line break). */
const NAME_RE = new RegExp(
  `(?<![\\p{L}\\p{M}\\p{N}-])(?<![\\p{L}\\p{M}]['’])(${WORD}(?:[ \\t]+${WORD}){0,2})(?![\\p{L}\\p{M}\\p{N}])`,
  "gu",
);
const PREPOSITION_RE = /(?:^|[^\p{L}])(at|in|near|toward|towards|from)$/iu;
/**
 * Broader place prepositions: any hit blocks folding a name into this one
 * (N3-I1). N4-M1: "to" is not one of them — "talked to Kit Varga" is a person.
 */
const PLACE_PREP_RE =
  /(?:^|[^\p{L}])(at|in|near|from|toward|towards|across|through|outside|inside|into|onto)$/iu;
/** Month context before a common-word name ("in May", "by June", "last April"). */
const MONTH_BEFORE_RE =
  /(?:^|[^\p{L}])(in|by|of|since|until|till|during|last|next|early|late|mid|this|every|each|from)[ \t]*$/iu;
/** "Jack's " right before a place head ("Jack's Tavern"). */
const POSSESSOR_BEFORE_RE = /(?<![\p{L}\p{M}'’-])(\p{Lu}[\p{L}\p{M}-]*['’]s)[ \t]+$/u;
/** "'s Tavern" right after a possessor run. */
const POSSESSIVE_PLACE_AFTER_RE = /^['’]s[ \t]+(\p{Lu}[\p{Ll}\p{M}]+)(?![\p{L}\p{M}])/u;
/** "the " right before a name. */
const ARTICLE_BEFORE_RE = /(?:^|[^\p{L}\p{M}])the[ \t]+$/iu;
/** ", Inc." / "& Associates" right after a run: an organisation name. */
const ORG_AFTER_RE =
  /^[ \t]*(?:,[ \t]*)?(?:&[ \t]*|and[ \t]+)?(?:Inc|Incorporated|Ltd|LLC|LLP|PLC|Corp|Co|Associates|GmbH|Limited)(?![\p{L}])/u;
/** Lowercase-initial words (for the capitalized-common-noun check). */
const LOWER_WORD_RE = /(?<![\p{L}\p{M}'’-])\p{Ll}[\p{Ll}\p{M}'’-]*/gu;

export type NameEvidence = {
  name: string;
  /**
   * "location" only when every occurrence follows at/in/near/toward/from;
   * "faction" for group names ("Old Guild", "Iron Company").
   */
  kind: "character" | "location" | "faction";
  /** Occurrences in the text window. */
  total: number;
  /** Occurrences not at a sentence/line start (not after . ! ? " or newline). */
  nonInitial: number;
  /** Occurrences right after a place preposition. */
  prepositional: number;
  /** Occurrences after any broader place preposition (to/across/through/…). */
  placeHits?: number;
  /** Preposition seen before the first prepositional occurrence. */
  preposition?: string;
  /** Honorific / title seen before the name ("Mrs.", "Captain"), for the note hint. */
  title?: string;
  /**
   * Occurrences directly followed by a name cue: a speech verb
   * ("Halloran said") or a possessive ("Halloran's").
   */
  cueHits?: number;
  /**
   * Occurrences that are strong name evidence: not sentence-initial, or in a
   * name-like context (after said/asked/told, possessive, title, or before a
   * person verb such as "nodded"). Defaults to `nonInitial` when absent.
   */
  strong?: number;
  /** Occurrences in a name-like context. */
  context?: number;
  /**
   * Word that is also a common word ("Will", "May", "Dawn"): only harvested
   * from name-like contexts; the policy accepts it as a name only with this
   * confirmation.
   */
  commonWord?: boolean;
  /** Place-head surname judged a person ("Lois Lane", N4-M2). */
  placeSurname?: boolean;
  /** Text offset of the first occurrence (the name as first written wins). */
  firstAt?: number;
  /**
   * Every word of the name also appears lowercase in the same text
   * ("Management" / "management"): a capitalized common noun unless a
   * name-like context confirms it.
   */
  lowercaseSeen?: boolean;
  /** Occurrences right after "the" ("the Council", "the Western Reach"). */
  articleHits?: number;
};

/**
 * PR40 M1: right after a name, a possessive or a speech verb marks it as a
 * name even at a sentence start ("Halloran said…", "Halloran's truck…").
 */
const NAME_CUE_AFTER_RE = new RegExp(
  "^(?:['’]s(?![\\p{L}\\p{M}])|[ \\t]+(?:said|says|asked|asks|replied|replies|answered|answers|" +
    "whispered|whispers|shouted|shouts|muttered|mutters|murmured|murmurs|called|calls|yelled|yells|" +
    "cried|cries|told|tells|laughed|laughs|sighed|sighs|snapped|snaps|added|adds|spoke|speaks|" +
    "insisted|insists|explained|explains|agreed|agrees|warned|warns|growled|growls|hissed|hisses|" +
    "grinned|nodded|nods|shrugged|shrugs)(?![\\p{L}\\p{M}]))",
  "u",
);

/** Default evidence cap (distinct accepted names); generous — memory is trivial. */
export const EVIDENCE_MAX_DEFAULT = 200;

/** Word ending right before `end` (letters only), or "". */
function wordBefore(text: string, end: number): string {
  let j = end - 1;
  while (j >= 0 && /[\p{L}\p{M}]/u.test(text[j]!)) j -= 1;
  return text.slice(j + 1, end);
}

/** Capitalized word starting at `idx` (letters only), or "". */
function wordAt(text: string, idx: number): string {
  let j = idx;
  while (j < text.length && /[\p{L}\p{M}]/u.test(text[j]!)) j += 1;
  return text.slice(idx, j);
}

/**
 * "St." / "Mt." / "Ft." before `idx` (the dot at `dot`): a Saint/Mount
 * prefix unless it ends the sentence. It ends the sentence when
 * - followed by a double space (or a newline, handled by the caller);
 * - it is a street suffix: right after a capitalized word that is not
 *   itself sentence-initial ("on Baker St. Mara waved");
 * - the next word is a sentence starter / pronoun ("St. She left").
 */
function prefixAbbrevEndsSentence(text: string, dot: number, idx: number, abbrev: string): boolean {
  if (/[ \t]{2,}/.test(text.slice(dot + 1, idx))) return true;
  const next = foldName(wordAt(text, idx));
  if (next && STOP_WORDS.has(next) && !NAME_PREFIX_ABBREVS.has(next)) return true;
  const abStart = dot - abbrev.length;
  let k = abStart - 1;
  while (k >= 0 && (text[k] === " " || text[k] === "\t")) k -= 1;
  if (k < 0 || k === abStart - 1) return false;
  const prev = wordBefore(text, k + 1);
  if (!prev || !/^\p{Lu}/u.test(prev)) return false;
  return !isSentenceInitial(text, k + 1 - prev.length);
}

/**
 * True when `idx` starts a sentence or line: preceded (ignoring spaces) by
 * text start, a newline, . ! ? …, or an opening quote/bracket. A closing
 * quote counts as a sentence boundary too, except dialogue attribution
 * after a comma/dash ("Run," Pip said). Honorific dots ("Mrs.") never end
 * a sentence; "St."/"Mt." follow `prefixAbbrevEndsSentence`.
 */
export function isSentenceInitial(text: string, idx: number): boolean {
  let i = idx - 1;
  while (i >= 0 && (text[i] === " " || text[i] === "\t")) i -= 1;
  if (i < 0) return true;
  const ch = text[i]!;
  if (ch === "\n" || ch === "\r") return true;
  if (ch === ".") {
    const raw = wordBefore(text, i);
    const w = foldName(raw);
    if (!ABBREV_NO_SENTENCE_END.has(w)) return true;
    if (NAME_PREFIX_ABBREVS.has(w)) return prefixAbbrevEndsSentence(text, i, idx, raw);
    return false; // N2-I3: "Mrs." / "Dr." do not end a sentence.
  }
  if ("!?…".includes(ch)) return true;
  if ("“‘([{".includes(ch)) return true;
  if (ch === '"' || ch === "'" || ch === "”" || ch === "’") {
    const prev = i > 0 ? text[i - 1]! : "";
    if (!prev || /\s/.test(prev)) return true; // opening quote
    if (",—–-".includes(prev)) return false; // "Run," Pip said
    return true;
  }
  return false;
}

/**
 * Name-like context around one occurrence (`name` at `idx`): a title before
 * it, a speech verb before it ("said Will", "told June"), a possessive
 * after it ("Will's"), or a person verb after it ("May nodded").
 */
export function nameContextAt(
  text: string,
  idx: number,
  length: number,
  hasTitle = false,
): boolean {
  if (hasTitle) return true;
  const before = text.slice(Math.max(0, idx - 24), idx);
  const bm = /([\p{L}]+)[ \t]*,?[ \t]*$/u.exec(before);
  if (bm && SPEECH_VERBS_BEFORE.has(bm[1]!.toLowerCase())) return true;
  const after = text.slice(idx + length, idx + length + 24);
  if (/^['’]s(?![\p{L}])/u.test(after)) return true;
  const am = /^,?[ \t]+(\p{Ll}+)(?![\p{L}])/u.exec(after);
  return Boolean(am && PERSON_VERBS.has(am[1]!));
}

/**
 * Stop word trimmed from the ends of a run. Holiday / demonym words are
 * kept so the run can be judged whole ("Dawn French", "Irish Sea").
 */
function isTrimmable(word: string): boolean {
  const f = foldName(word);
  return STOP_WORDS.has(f) && !DEMONYMS.has(f) && !HOLIDAYS.has(f);
}

/** Dotted abbreviation right before `idx` ("Mrs. ", "St. "), if any. */
function abbrevBefore(
  text: string,
  idx: number,
): { word: string; start: number; raw: string } | null {
  let i = idx - 1;
  while (i >= 0 && (text[i] === " " || text[i] === "\t")) i -= 1;
  if (i === idx - 1 || text[i] !== ".") return null;
  const w = wordBefore(text, i);
  if (!w || !/^\p{Lu}/u.test(w)) return null;
  const start = i - w.length;
  if (start > 0 && /[\p{L}\p{M}\p{N}'’.-]/u.test(text[start - 1]!)) return null;
  return { word: foldName(w), start, raw: text.slice(start, i + 1) };
}

const HOLIDAY_TAIL_RE = /^['’]s[ \t]+(?:Day|Eve|Night)(?![\p{L}\p{M}])/u;
const HOLIDAY_HEAD_RE = /\p{Lu}[\p{L}\p{M}]*['’]s[ \t]+$/u;

/**
 * Holiday phrases: "New Year", "Good Friday", and possessive forms such as
 * "Valentine's Day" / "New Year's Eve" / "St. Patrick's Day" (both the
 * possessor run and the trailing Day/Eve/Night run are skipped).
 */
function isHolidayPhrase(
  text: string,
  runStart: number,
  run: string,
  folded: string[],
): boolean {
  const joined = folded.join(" ");
  if (HOLIDAY_PHRASES.some((p) => joined === p || joined.startsWith(`${p} `) || joined.endsWith(` ${p}`))) {
    return true;
  }
  const after = text.slice(runStart + run.length, runStart + run.length + 12);
  if (HOLIDAY_TAIL_RE.test(after)) return true;
  if (folded.length === 1 && /^(?:day|eve|night)$/.test(folded[0]!)) {
    const before = text.slice(Math.max(0, runStart - 40), runStart);
    if (HOLIDAY_HEAD_RE.test(before)) return true;
  }
  return false;
}

function mergeEvidence(into: NameEvidence, from: NameEvidence): void {
  into.total += from.total;
  into.nonInitial += from.nonInitial;
  into.strong = (into.strong ?? into.nonInitial - from.nonInitial) + (from.strong ?? from.nonInitial);
  into.context = (into.context ?? 0) + (from.context ?? 0);
  into.prepositional += from.prepositional;
  into.placeHits = (into.placeHits ?? 0) + (from.placeHits ?? 0);
  into.preposition ??= from.preposition;
  into.title ??= from.title;
  into.articleHits = (into.articleHits ?? 0) + (from.articleHits ?? 0);
  into.lowercaseSeen = Boolean(into.lowercaseSeen && from.lowercaseSeen);
  if (from.firstAt !== undefined && (into.firstAt === undefined || from.firstAt < into.firstAt)) {
    into.firstAt = from.firstAt;
  }
}

/**
 * N4-M2: "Lois Lane" / "Jae Park" — a place-word surname after a known or
 * likely first name, with a title or a name-like context, and never after a
 * place preposition, is a person.
 */
function isPlaceSurnamePerson(ev: NameEvidence, firstNames: Set<string>): boolean {
  if (ev.prepositional > 0 || (ev.placeHits ?? 0) > 0) return false;
  const ws = ev.name.split(/\s+/).map((w) => foldName(w).replace(/[.,]+$/, ""));
  if (ws.length < 2) return false;
  if (!SURNAME_PLACE_WORDS.has(ws[ws.length - 1]!)) return false;
  if (ws.slice(0, -1).some((w) => PLACE_HEAD_WORDS.has(w))) return false;
  return (
    Boolean(ev.title) ||
    firstNames.has(ws[0]!) ||
    COMMON_FIRST_NAMES.has(ws[0]!)
  );
}

/** Location when every hit follows at/in/near/toward/from, or a place head word. */
function evidenceKind(ev: NameEvidence, firstNames: Set<string>): NameEvidence["kind"] {
  // Live-pass r2: "Old Guild" / "Iron Company" are groups, never people.
  if (!ev.title && groupNameHead(ev.name) !== null) return "faction";
  if (ev.prepositional > 0 && ev.prepositional === ev.total) return "location";
  // "the Western Reach" / "the Jolly Roger": a named place or thing, not a person.
  if (!ev.title && ev.name.includes(" ") && (ev.articleHits ?? 0) === ev.total && !(ev.context ?? 0)) {
    return "location";
  }
  if (!hasPlaceHead(ev.name)) return "character";
  ev.placeSurname = isPlaceSurnamePerson(ev, firstNames);
  return ev.placeSurname ? "character" : "location";
}

/** A place-free character name another character name may fold into (N3-I1). */
function isFoldTarget(ev: NameEvidence): boolean {
  return (
    ev.kind === "character" &&
    ev.prepositional === 0 &&
    (ev.placeHits ?? 0) === 0 &&
    (!hasPlaceHead(ev.name) || ev.placeSurname === true)
  );
}

/**
 * N2-I2: fold evidence whose tokens are a strict subset of exactly one
 * maximal longer harvested name ("Turner" → "Will Turner", "Mara" →
 * "Mara Voss") so one person yields one candidate. Ambiguous fragments
 * (two different supersets) are left alone.
 * N3-I1: character into character only — never into a name with any
 * place-preposition hit or a place head word ("Tobias" stays separate from
 * "at Tobias Mill").
 */
function foldFragmentEvidence(list: NameEvidence[]): NameEvidence[] {
  const toks = new Map(list.map((e) => [e, nameTokens(e.name)] as const));
  const strictSubset = (a: Set<string>, b: Set<string>) =>
    a.size > 0 && a.size < b.size && [...a].every((t) => b.has(t));
  const sameTokens = (a: Set<string>, b: Set<string>) =>
    a.size > 0 && a.size === b.size && [...a].every((t) => b.has(t));
  const dropped = new Set<NameEvidence>();
  // Title variants: a bare "Hale" folds into the one gendered "Mrs. Hale"
  // (never when "Mr. Hale" is also seen); the form written first names it.
  for (const e of list) {
    if (e.kind !== "character" || titleGender(e.name) !== null) continue;
    const te = toks.get(e)!;
    const titled = list.filter(
      (o) =>
        o !== e &&
        !dropped.has(o) &&
        o.kind === "character" &&
        titleGender(o.name) !== null &&
        sameTokens(te, toks.get(o)!),
    );
    if (titled.length !== 1) continue;
    const into = titled[0]!;
    const firstName =
      (e.firstAt ?? Infinity) < (into.firstAt ?? Infinity) ? e.name : into.name;
    mergeEvidence(into, e);
    into.name = firstName;
    toks.set(into, nameTokens(firstName));
    dropped.add(e);
  }
  const order = [...list].sort((a, b) => toks.get(a)!.size - toks.get(b)!.size);
  for (const e of order) {
    if (e.kind !== "character" || dropped.has(e)) continue;
    const te = toks.get(e)!;
    // "Mrs. Hale" next to "Mr. Hale": neither folds into "Eleanor Hale".
    if (
      list.some(
        (o) => o !== e && !dropped.has(o) && sameTokens(te, toks.get(o)!) && titlesConflict(e.name, o.name),
      )
    ) {
      continue;
    }
    const supers = list.filter(
      (o) =>
        o !== e &&
        !dropped.has(o) &&
        isFoldTarget(o) &&
        !titlesConflict(e.name, o.name) &&
        strictSubset(te, toks.get(o)!),
    );
    const maximal = supers.filter(
      (o) => !supers.some((p) => p !== o && strictSubset(toks.get(o)!, toks.get(p)!)),
    );
    if (maximal.length !== 1) continue;
    mergeEvidence(maximal[0]!, e);
    dropped.add(e);
  }
  return list.filter((e) => !dropped.has(e));
}

/**
 * Harvest capitalized runs with occurrence evidence.
 * - Leading/trailing stop words are trimmed ("Later Mara" → "Mara"), except a
 *   name-like stop word ("Will", "May") leading a mid-sentence multi-word run
 *   ("Will Turner" stays whole). Lone stop words, months and days are skipped.
 * - Common-word names alone ("Will", "May", "Dawn") count only in name-like
 *   contexts (said/asked/told X, X's, X nodded, a title) or when capitalized
 *   mid-sentence ≥2× outside month phrases ("in May").
 * - Holiday / demonym words: a run made only of them is skipped; longer runs
 *   are judged whole ("Dawn French" person, "Irish Sea" place), except
 *   holiday runs without a place head ("Christmas Eve") and demonym + event
 *   noun ("French Revolution").
 * - Unified title rule (review C1): a leading honorific or title ("Mrs.",
 *   "Dr", "Captain", "King", "Chief Inspector") stays in the name as first
 *   written ("Captain Hook", "Mrs. Hale"); `title` is set and the title-free
 *   form ("Hook") counts as the same person. Gendered titles keep people
 *   apart ("Mr. Hale" and "Mrs. Hale" are two entries); a bare "Hale" folds
 *   into a titled form only when exactly one gendered form exists. A neutral
 *   title shares the bare form's entry, which is named as first written.
 *   Titles stay inside place names ("King Street"); "St."/"Mt." prefixes stay
 *   part of the name unless the dot ends the sentence; a trailing "St" is a
 *   street ("Baker St").
 * - Junk filters (review I5): a capitalized word also used lowercase in the
 *   text needs a name context; a word always after "the" is not a person;
 *   organisation suffixes ("Inc", "Associates"), role phrases ("Prime
 *   Minister") and language phrases ("Ancient Greek") are skipped.
 * - Lone place nouns ("the Tavern") are skipped; "Jack's Tavern" is one place.
 * - Names in `knownNames` (folded exact) are skipped; with `skipFragments`,
 *   names whose tokens overlap a known name are skipped too (checked once
 *   per unique name), per kind: a person inside a known place-headed name
 *   ("Victoria" vs "Victoria Station") is not a fragment (N4-M4). Pass
 *   `knownIndex` for exact entity kinds.
 * - `max` caps distinct accepted names (after the known/fragment filter).
 * - Fragments of a single longer harvested name fold into it.
 */
export function harvestNameEvidence(
  text: string,
  knownNames: Set<string>,
  opts?: { max?: number; skipFragments?: boolean; knownIndex?: NameIndex },
): NameEvidence[] {
  const max = opts?.max ?? EVIDENCE_MAX_DEFAULT;
  const known = new Set([...knownNames].map((n) => foldName(n)));
  let fragmentIndex: NameIndex | null = null;
  if (opts?.skipFragments) {
    fragmentIndex = opts.knownIndex ?? null;
    if (!fragmentIndex) {
      const list = [...knownNames];
      fragmentIndex = new NameIndex([
        {
          characters: list
            .filter((n) => !hasPlaceHead(n))
            .map((n, i) => ({ id: `k${i}`, name: n })),
          locations: list
            .filter((n) => hasPlaceHead(n))
            .map((n, i) => ({ id: `kl${i}`, name: n })),
        },
      ]);
    } else {
      for (const n of knownNames) {
        if (fragmentIndex.exact(n).length === 0) {
          fragmentIndex.add(n, {
            entity: hasPlaceHead(n) ? "location" : "character",
            id: `k:${foldName(n)}`,
          });
        }
      }
    }
  }
  const byKey = new Map<string, NameEvidence>();
  const rejected = new Set<string>();
  // Words this text also uses in lowercase ("management", "rose").
  const lowerWords = new Set<string>();
  for (const lm of text.matchAll(LOWER_WORD_RE)) lowerWords.add(foldName(lm[0]));

  for (const m of text.matchAll(NAME_RE)) {
    const runStart = m.index ?? 0;
    const run = m[1]!;
    const parts = run.split(/([ \t]+)/);
    // parts: [word, sep, word, sep, word]
    const folded = parts.filter((_, i) => i % 2 === 0).map((w) => foldName(w));
    if (isHolidayPhrase(text, runStart, run, folded)) continue;
    // "Jack" of "Jack's Tavern": the place run takes it.
    {
      const pm = POSSESSIVE_PLACE_AFTER_RE.exec(
        text.slice(runStart + run.length, runStart + run.length + 40),
      );
      if (pm && PLACE_HEAD_WORDS.has(foldName(pm[1]!))) continue;
    }
    const runInitial = isSentenceInitial(text, runStart);
    const runPlace = hasPlaceHead(run);
    const lastRunWord = folded[folded.length - 1] ?? "";
    // "Captain Park" / "Sergeant Wood": a person-rank title before a
    // place-word surname still leads a person name.
    const rankBeforeSurname = (w: string) =>
      PERSON_RANK_TITLES.has(w) && SURNAME_PLACE_WORDS.has(lastRunWord);
    // "General Version Information": a title word before ≥2 words this text
    // also uses in lowercase is a heading, not a titled person.
    const commonPhraseAfter = (titleAt: number) => {
      const rest = folded
        .slice(titleAt / 2 + 1)
        .map((w) => w.replace(/['’]s$/, "").replace(/\.$/, ""))
        .filter(Boolean);
      return rest.length >= 2 && rest.every((w) => lowerWords.has(w));
    };
    let startPart = 0;
    let endPart = parts.length - 1;
    let titleParts: string[] = [];
    while (startPart <= endPart) {
      const p = parts[startPart]!;
      const w = foldName(p);
      const hasMore = startPart + 2 <= endPart;
      if (isTrimmable(p)) {
        const keepNameLike =
          startPart === 0 &&
          !runInitial &&
          NAME_LIKE_STOP_WORDS.has(w) &&
          hasMore &&
          !isTrimmable(parts[startPart + 2]!);
        if (keepNameLike) break;
        // "St Petersburg" / "Mt Doom": prefix stays part of the name.
        if (NAME_PREFIX_ABBREVS.has(w) && hasMore) break;
        if (HONORIFICS.has(w)) titleParts.push(p);
        else titleParts = [];
        startPart += 2;
        continue;
      }
      if (
        TITLE_WORDS.has(w) &&
        hasMore &&
        (!runPlace || rankBeforeSurname(w)) &&
        !commonPhraseAfter(startPart)
      ) {
        titleParts.push(p);
        startPart += 2;
        continue;
      }
      break;
    }
    while (endPart >= startPart && isTrimmable(parts[endPart]!)) {
      // "Baker St": a trailing street abbreviation stays with its name.
      if (NAME_PREFIX_ABBREVS.has(foldName(parts[endPart]!)) && endPart > startPart) break;
      endPart -= 2;
    }
    let commonWord = false;
    if (startPart > endPart) {
      // Everything trimmed: a lone common-word name ("Will", "Then May")
      // may still be a name in context.
      const last = parts.length - 1;
      if (!NAME_LIKE_STOP_WORDS.has(folded[folded.length - 1]!)) continue;
      startPart = last;
      endPart = last;
      commonWord = true;
    }
    const keptFolded = parts
      .slice(startPart, endPart + 1)
      .filter((_, i) => i % 2 === 0)
      .map((w) => foldName(w));
    if (!commonWord) {
      if (keptFolded.every((w) => NON_NAME_WORDS.has(w))) continue;
      const runName = parts.slice(startPart, endPart + 1).join("");
      if (keptFolded.some((w) => HOLIDAYS.has(w)) && !hasPlaceHead(runName)) continue;
      const lastKept = keptFolded[keptFolded.length - 1]!;
      if (keptFolded.some((w) => DEMONYMS.has(w)) && DEMONYM_EVENT_HEADS.has(lastKept)) {
        continue;
      }
      // "Ancient Greek", "Old English": a language, not a name.
      if (
        keptFolded.length > 1 &&
        DEMONYMS.has(lastKept) &&
        keptFolded.slice(0, -1).every((w) => LANGUAGE_MODIFIERS.has(w))
      ) {
        continue;
      }
      // "Prime Minister", "Vice President", "Attorney General": a role.
      if (
        keptFolded.length > 1 &&
        titleParts.length === 0 &&
        ROLE_MODIFIERS.has(keptFolded[0]!) &&
        ROLE_NOUNS.has(lastKept)
      ) {
        continue;
      }
      // "Associates", "Acme Corp", "Jack Henry & Associates, Inc.": an organisation.
      if (
        ORG_SUFFIXES.has(lastKept.replace(/\.$/, "")) ||
        ORG_AFTER_RE.test(text.slice(runStart + run.length, runStart + run.length + 24))
      ) {
        continue;
      }
    }
    let name = parts.slice(startPart, endPart + 1).join("").replace(/[ \t]+/g, " ");
    const offset = parts.slice(0, startPart).join("").length;
    let idx = runStart + offset;

    if (startPart === 0) {
      // "Mrs. Hale" / "St. Petersburg": dotted abbreviation before the run.
      const ab = abbrevBefore(text, idx);
      if (ab && HONORIFICS.has(ab.word)) {
        titleParts = [ab.raw];
      } else if (
        ab &&
        NAME_PREFIX_ABBREVS.has(ab.word) &&
        !isSentenceInitial(text, idx)
      ) {
        name = `${ab.raw} ${name}`;
        idx = ab.start;
      }
    }
    const title = titleParts.length ? titleParts.join(" ") : undefined;

    // Lone place noun: "Jack's Tavern" is a place; "the Tavern" is nothing.
    if (!commonWord && keptFolded.length === 1 && PLACE_HEAD_WORDS.has(keptFolded[0]!) && !title) {
      const winStart = Math.max(0, idx - 40);
      const pm = POSSESSOR_BEFORE_RE.exec(text.slice(winStart, idx));
      if (!pm) continue;
      name = `${pm[1]!} ${name}`;
      idx = winStart + pm.index;
      // "St. Mary's Church": keep the Saint / Mount prefix.
      const ab = abbrevBefore(text, idx);
      if (ab && NAME_PREFIX_ABBREVS.has(ab.word)) {
        name = `${ab.raw} ${name}`;
        idx = ab.start;
      }
    }

    // Unified title rule: the card name keeps the title as written
    // ("Captain Hook", "Mrs. Hale"); evidence groups on the title-free
    // name, split by title gender ("Mr. Hale" ≠ "Mrs. Hale"). Statistics and
    // context use the title-free occurrence (`idx`, `name`).
    const display = title ? `${title} ${name}` : name;
    const restKey = foldName(name);
    const gender = title ? titleGender(display) : null;
    const key = gender ? `${restKey}|${gender}` : restKey;
    if (display.length < 3) continue;
    if (rejected.has(key)) continue;
    // PR40 M1: a lone sentence-start adverb/determiner ("Much later…",
    // "Twice she…") is never a name.
    if (!title && !name.includes(" ") && SENTENCE_START_WORDS.has(restKey)) continue;

    const initial = isSentenceInitial(text, idx);
    const before = text.slice(Math.max(0, idx - 12), idx).replace(/[ \t]+$/, "");
    const restWords = name
      .split(" ")
      .filter((w) => !(w === w.toLowerCase() && NAME_PARTICLES.has(w)))
      .map((w) => foldName(w).replace(/['’]s$/, "").replace(/\.$/, ""))
      .filter(Boolean);
    const restLower = restWords.length > 0 && restWords.every((w) => lowerWords.has(w));
    // "General Information" as a heading: a title word (not an honorific
    // like "Mrs.") at a sentence/line start before a common word isn't
    // evidence of a person by itself.
    const weakTitle =
      Boolean(title) &&
      restLower &&
      !HONORIFICS.has(foldName(title!.split(" ")[0]!).replace(/\.$/, "")) &&
      isSentenceInitial(text, Math.max(0, idx - title!.length - 1));
    const context = nameContextAt(text, idx, name.length, Boolean(title) && !weakTitle);
    if (commonWord && !context) {
      // "Will you…", "in May", "May 3": not a name occurrence.
      if (initial) continue;
      if (MONTH_BEFORE_RE.test(text.slice(Math.max(0, idx - 12), idx))) continue;
      if (/^[ \t]*\d/.test(text.slice(idx + name.length, idx + name.length + 4))) continue;
    }

    let ev = byKey.get(key);
    if (!ev) {
      if (!title && !name.includes(" ") && (LONE_STOP_WORDS.has(restKey) || TITLE_WORDS.has(restKey))) {
        continue;
      }
      if (!commonWord && (MONTHS.has(restKey) || DAYS.has(restKey))) continue;
      if (known.has(foldName(display)) || known.has(restKey)) continue;
      if (byKey.size >= max) continue;
      if (
        fragmentIndex &&
        fragmentIndex.collisions(display, hasPlaceHead(display) && !title ? "location" : "character")
          .length > 0
      ) {
        rejected.add(key);
        continue;
      }
      ev = {
        name: display,
        kind: "character",
        total: 0,
        nonInitial: 0,
        prepositional: 0,
        placeHits: 0,
        strong: 0,
        context: 0,
        cueHits: 0,
        articleHits: 0,
        firstAt: title ? idx - title.length - 1 : idx,
        ...(commonWord ? { commonWord: true } : {}),
        // Titled names too ("General Information"); a real title in a
        // name-like position still counts as context below.
        ...(!commonWord && restLower ? { lowercaseSeen: true } : {}),
      };
      byKey.set(key, ev);
    }

    const prep = PREPOSITION_RE.exec(before)?.[1]?.toLowerCase();

    ev.total += 1;
    if (PLACE_PREP_RE.test(before)) ev.placeHits = (ev.placeHits ?? 0) + 1;
    if (!initial) ev.nonInitial += 1;
    if (!initial || context) ev.strong = (ev.strong ?? 0) + 1;
    if (context) ev.context = (ev.context ?? 0) + 1;
    if (!title && ARTICLE_BEFORE_RE.test(text.slice(Math.max(0, idx - 8), idx))) {
      ev.articleHits = (ev.articleHits ?? 0) + 1;
    }
    if (prep) {
      ev.prepositional += 1;
      ev.preposition ??= prep;
    }
    if (title) ev.title ??= title;
    const nameEnd = runStart + parts.slice(0, endPart + 1).join("").length;
    if (NAME_CUE_AFTER_RE.test(text.slice(nameEnd, nameEnd + 16))) {
      ev.cueHits = (ev.cueHits ?? 0) + 1;
    }
  }

  // PR40 M1: a single word seen only at sentence starts ("Much",
  // "Brightly") is a candidate only with a name cue (speech verb /
  // possessive after it, or another name-like context). Words also
  // capitalized mid-sentence, multi-word runs and place-prepositional hits
  // are unaffected. Applied after fragment folding, so a sentence-start
  // "Mara" still counts toward a unique "Mara Voss" seen elsewhere.
  const cueOk = (e: NameEvidence) =>
    e.name.includes(" ") ||
    e.nonInitial > 0 ||
    e.prepositional > 0 ||
    (e.cueHits ?? 0) > 0 ||
    (e.context ?? 0) > 0;
  const all = [...byKey.values()].filter(
    (e) =>
      // Common-word names need a name-like context or ≥2 mid-sentence uses.
      (!e.commonWord || (e.context ?? 0) > 0 || e.nonInitial >= 2) &&
      // Capitalized common nouns ("Management", "Type Name") need context
      // (places after a preposition stay, held for review).
      (!e.lowercaseSeen || (e.context ?? 0) > 0 || e.prepositional > 0) &&
      // "the Council agreed" / "the Empire": a lone word that always
      // follows "the" is an institution or thing, not a person's name.
      !(!e.title && !e.name.includes(" ") && (e.articleHits ?? 0) === e.total),
  );
  // First-name hints for N4-M2: single-word names seen here + known people.
  const firstNames = new Set<string>();
  for (const e of all) {
    if (!cueOk(e)) continue;
    if (!e.name.includes(" ") && !hasPlaceHead(e.name)) firstNames.add(foldName(e.name));
  }
  for (const n of knownNames) {
    if (hasPlaceHead(n)) continue;
    const first = foldName(n).split(" ")[0];
    if (first && n.includes(" ")) firstNames.add(first);
  }
  // Kind first, so folding can be restricted to character → character.
  for (const ev of all) ev.kind = evidenceKind(ev, firstNames);
  const out = foldFragmentEvidence(all).filter(cueOk);
  for (const ev of out) ev.kind = evidenceKind(ev, firstNames);
  return out;
}

/**
 * Unlisted proper names for prompt chips. Known names — including fragments
 * of known multi-word names ("Mara" when the Bible has "Mara Voss") — are
 * excluded.
 */
export function harvestProperNames(
  text: string,
  knownNames: Set<string>,
  opts?: { max?: number },
): HarvestCandidate[] {
  const max = opts?.max ?? 6;
  return harvestNameEvidence(text, knownNames, { max, skipFragments: true })
    .slice(0, max)
    .map((e) => ({ name: e.name, kind: e.kind }));
}

export function formatUnlistedNamesLine(
  candidates: HarvestCandidate[],
): string {
  if (candidates.length === 0) return "";
  return `Names seen nearby (not in Bible): ${candidates.map((c) => c.name).join(", ")}`;
}

export function knownNamesFromBible(data: {
  characters: { name: string; aliases?: string[] }[];
  world: { locations: { name: string; aliases?: string[] }[] };
  factions?: { name: string; aliases?: string[] }[];
}): Set<string> {
  const s = new Set<string>();
  const add = (n: string | undefined) => {
    const f = foldName(n ?? "");
    if (f) s.add(f);
  };
  for (const c of data.characters) {
    add(c.name);
    for (const a of c.aliases ?? []) add(a);
  }
  for (const loc of data.world.locations) {
    add(loc.name);
    for (const a of loc.aliases ?? []) add(a);
  }
  for (const f of data.factions ?? []) {
    add(f.name);
    for (const a of f.aliases ?? []) add(a);
  }
  return s;
}
