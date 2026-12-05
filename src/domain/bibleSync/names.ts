/**
 * Name lexicon + normalization shared by the harvester and the apply policy.
 *
 * - `foldName`: lowercase, NFKD accent-strip, curly/straight apostrophes and
 *   hyphen variants unified; hyphens/apostrophes stay part of the name.
 * - `nameTokens`: significant tokens for fragment matching (particles/suffixes
 *   dropped, hyphen/apostrophe parts added so "Brien" hits "O'Brien").
 * - `parseSyncName`: validates model/harvest names (particles, prefixes,
 *   suffixes, trailing parentheticals) and separates hard junk from soft rejects.
 * - `NameIndex`: exact + token subset/superset collision lookup.
 */

export const SYNC_NAME_MAX = 60;

const APOSTROPHES = /[’‘ʼ`´′]/g;
const HYPHENS = /[‐‑‒–]/g;

/** Unify apostrophe / hyphen variants without changing case or accents. */
export function unifyNamePunctuation(s: string): string {
  return s.replace(APOSTROPHES, "'").replace(HYPHENS, "-");
}

/** Case/accent/apostrophe-insensitive, whitespace-collapsed key. */
export function foldName(name: string): string {
  return unifyNamePunctuation(name ?? "")
    .normalize("NFKD")
    .replace(/\p{M}+/gu, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function words(list: string): string[] {
  return list.split(/\s+/).filter(Boolean);
}

export const MONTHS = new Set(
  words(
    "january february march april may june july august september october november december",
  ),
);
export const DAYS = new Set(
  words("monday tuesday wednesday thursday friday saturday sunday"),
);

/**
 * Honorifics / titles (N2-I3). Never a name alone; the `.` after the short
 * forms ("Mrs.", "Dr.") is not a sentence end. The card keeps the name as
 * first written ("Mrs. Holloway"); the title-free form ("Holloway") is only
 * matched as an alias/fragment of that card (see `titleFreeVariant`). Dropped
 * from matching tokens so "Mrs. Holloway" ~ "Holloway" ~ "Eleanor Holloway",
 * except that gendered titles never merge ("Mr. Hale" ≠ "Mrs. Hale",
 * `titlesConflict`).
 */
export const HONORIFICS = new Set(
  words(
    "mr mrs ms mx miss dr prof sgt capt lt col gen maj cpl pvt cmdr adm rev fr insp det supt",
  ),
);
/** Place/saint prefixes kept as part of the name ("St. Petersburg", "Mt. Doom"). */
export const NAME_PREFIX_ABBREVS = new Set(words("st mt ft"));
/** Abbreviations whose trailing `.` never ends a sentence. */
export const ABBREV_NO_SENTENCE_END = new Set([
  ...HONORIFICS,
  ...NAME_PREFIX_ABBREVS,
]);

/** Holidays (N2-I3): runs containing one are never names ("Christmas Eve"). */
export const HOLIDAYS = new Set(
  words(
    "christmas xmas easter halloween thanksgiving hanukkah chanukah diwali ramadan eid passover " +
      "yule yuletide lent advent pentecost epiphany midsummer michaelmas candlemas samhain beltane " +
      "valentines kwanzaa",
  ),
);

/** Languages / nationalities / demonyms (N2-I3): never character names. */
export const DEMONYMS = new Set(
  words(
    "english french spanish german italian chinese japanese russian american british irish scottish " +
      "scots welsh canadian australian mexican indian arabic arab greek latin dutch portuguese polish " +
      "swedish norwegian danish finnish icelandic korean vietnamese thai turkish persian hebrew yiddish " +
      "jewish muslim catholic protestant hindu buddhist african european asian egyptian " +
      "norse viking celtic gaelic swiss austrian belgian hungarian czech ukrainian brazilian argentine " +
      "argentinian cuban filipino indonesian israeli iranian iraqi pakistani nigerian kenyan hindi urdu " +
      "bengali swahili mandarin cantonese mongolian tibetan slavic serbian croatian romanian " +
      "bulgarian peruvian chilean colombian venezuelan jamaican haitian moroccan syrian lebanese saudi " +
      "afghan nepali bavarian prussian parisian londoner texan californian " +
      // -man / -woman demonyms ("the Englishman").
      "englishman englishmen englishwoman englishwomen frenchman frenchmen frenchwoman " +
      "frenchwomen scotsman scotsmen scotswoman irishman irishmen irishwoman welshman welshmen " +
      "welshwoman dutchman dutchmen dutchwoman cornishman manxman",
  ),
);

/** Multi-word holidays (folded) skipped whole by the harvester. */
export const HOLIDAY_PHRASES = [
  "new year",
  "new years",
  "all hallows",
  "all saints",
  "boxing day",
  "labor day",
  "labour day",
  "memorial day",
  "independence day",
  "mother's day",
  "father's day",
  "good friday",
  "ash wednesday",
  "palm sunday",
  "may day",
  "guy fawkes",
  "bonfire night",
];

/**
 * Place-y head words (N3-I1). A multi-word name containing one ("Tobias
 * Mill", "Fort Aldric", "Lake Anna", "Victoria Station") is treated as a
 * place: the harvester classifies it as a location and never folds a
 * person's name into it, and a person and a place-headed superset of their
 * name don't block each other ("Victoria" vs "Victoria Station").
 */
export const PLACE_HEAD_WORDS = new Set(
  words(
    "station mill lake fort street st road lane avenue castle river mountain mount mt bay " +
      "harbor harbour hall tower inn tavern forest wood woods bridge square park valley isle " +
      "island sea port keep manor abbey church market gate quarter district channel strait " +
      "ocean coast",
  ),
);

/** Multi-word name with a place head word ("Tobias Mill", "Fort Aldric"). */
export function hasPlaceHead(name: string): boolean {
  const ws = unifyNamePunctuation(name ?? "")
    .split(/\s+/)
    .map((w) => foldName(w).replace(/[.,;:]+$/, ""))
    .filter(Boolean);
  if (ws.length < 2) return false;
  return ws.some((w) => PLACE_HEAD_WORDS.has(w));
}

/**
 * Holiday / demonym words. A run made only of these (plus stop words) is
 * skipped; a longer run is evaluated whole ("Dawn French" person, "Irish
 * Sea" place), except holiday runs without a place head ("Christmas Eve")
 * and demonym + event noun ("French Revolution").
 */
export const NON_NAME_WORDS = new Set([...HOLIDAYS, ...DEMONYMS]);

/** Heads that make a demonym run an event/thing, not a name ("French Revolution"). */
export const DEMONYM_EVENT_HEADS = new Set(
  words(
    "revolution revolutions war wars empire empires army armies navy fleet legion legions " +
      "language languages dialect cuisine food wine wines government republic kingdom " +
      "shepherd poodle bulldog terrier toast fries dressing",
  ),
);

/** Language-period modifiers: "Ancient Greek", "Old English" are languages, not names. */
export const LANGUAGE_MODIFIERS = new Set(
  words("ancient old middle modern classical early late high low proto medieval archaic"),
);

/** Organisation suffixes: "Jack Henry & Associates, Inc." — never a person. */
export const ORG_SUFFIXES = new Set(
  words(
    "inc incorporated ltd llc llp plc corp corporation co company gmbh associates holdings " +
      "limited group",
  ),
);

/**
 * Role phrases that are not names: a role modifier before a role noun
 * ("Prime Minister", "Vice President", "Attorney General", "High Priest").
 */
export const ROLE_MODIFIERS = new Set(
  words("prime vice deputy attorney surgeon high grand acting assistant under head crown first"),
);
export const ROLE_NOUNS = new Set(
  words(
    "minister president general secretary chancellor priest priestess mayor governor sheriff " +
      "ambassador justice commissioner inquisitor lord lady king queen marshal officer",
  ),
);

/**
 * Leading titles (unified title rule). A leading title stays part of the
 * card name as written ("Captain Hook", "Mrs. Hale", "Chief Inspector
 * Morse"); matching ignores it, so the title-free form ("Hook", "Hale") is
 * an alias/fragment of the same card. Titles of conflicting gender
 * ("Mr. Hale" vs "Mrs. Hale") never match each other. A title word inside a
 * place name ("King Street") or not leading ("Stephen King") is just a word.
 */
export const TITLE_WORDS = new Set(
  words(
    "captain lord lady sir dame king queen prince princess duke duchess earl count countess " +
      "baron baroness emperor empress general colonel major lieutenant sergeant commander " +
      "admiral inspector detective professor doctor father mother brother sister aunt auntie " +
      "uncle madam mister master officer judge senator president chancellor bishop cardinal chief",
  ),
);

/**
 * Titles that only ever address a person, so they lead a person name even
 * before a place-word surname ("Captain Park", "Mrs. Lane", "Sergeant
 * Wood") — unlike "King Street" / "Queen Street".
 */
export const PERSON_RANK_TITLES = new Set([
  ...HONORIFICS,
  ...words(
    "captain colonel major lieutenant sergeant commander admiral inspector detective " +
      "professor doctor officer judge senator mister madam aunt auntie uncle",
  ),
]);

/** Male / female forms: two names led by conflicting ones are different people. */
const MALE_TITLES = new Set(
  words(
    "mr mister sir lord king prince duke earl count baron emperor father brother uncle master",
  ),
);
const FEMALE_TITLES = new Set(
  words(
    "mrs ms miss madam lady dame queen princess duchess countess baroness empress mother " +
      "sister aunt auntie",
  ),
);

function titleKey(word: string): string {
  return foldName(word).replace(/\.$/, "");
}

/** Honorific ("Mrs", "Dr.") or title ("Captain") word. */
export function isTitleWord(word: string): boolean {
  const f = titleKey(word);
  return HONORIFICS.has(f) || TITLE_WORDS.has(f);
}

/**
 * Number of leading title words of a person name (0 when none, when the
 * name is only a title, or for a place name such as "King Street"; a
 * person-rank title before a place-word surname — "Captain Park" — counts).
 */
function leadingTitleCount(ws: string[]): number {
  if (ws.length < 2) return 0;
  const joined = ws.join(" ");
  if (hasPlaceHead(joined)) {
    const last = titleKey(ws[ws.length - 1]!);
    if (!PERSON_RANK_TITLES.has(titleKey(ws[0]!)) || !SURNAME_PLACE_WORDS.has(last)) return 0;
  }
  let i = 0;
  while (i < ws.length - 1 && isTitleWord(ws[i]!)) i += 1;
  return i;
}

/**
 * Split a leading title off a person name ("Mrs. Hale" → title "Mrs.",
 * rest "Hale"; "Chief Inspector Morse" → "Chief Inspector" / "Morse").
 * Place names and names that are only a title are left alone.
 */
export function splitLeadingTitle(
  name: string,
): { title: string; rest: string } | null {
  const ws = (name ?? "").trim().split(/\s+/).filter(Boolean);
  const i = leadingTitleCount(ws);
  if (i === 0) return null;
  return { title: ws.slice(0, i).join(" "), rest: ws.slice(i).join(" ") };
}

/** "m" / "f" when a leading title is gendered ("Mrs. Hale" → "f"), else null. */
export function titleGender(name: string): "m" | "f" | null {
  const split = splitLeadingTitle(name);
  if (!split) return null;
  for (const w of split.title.split(/\s+/)) {
    const k = titleKey(w);
    if (MALE_TITLES.has(k)) return "m";
    if (FEMALE_TITLES.has(k)) return "f";
  }
  return null;
}

/** Both names carry gendered titles that differ ("Mr. Hale" vs "Mrs. Hale"). */
export function titlesConflict(a: string, b: string): boolean {
  const ga = titleGender(a);
  const gb = titleGender(b);
  return ga !== null && gb !== null && ga !== gb;
}

/**
 * Title-free form of a titled person name ("Captain Hook" → "Hook"), for
 * matching the bare form as an alias of the same card; null when untitled
 * or when the rest is too short / a stop word.
 */
export function titleFreeVariant(name: string): string | null {
  const split = splitLeadingTitle(name);
  if (!split) return null;
  const rest = split.rest.trim();
  if (rest.length < 2 || isStopName(rest)) return null;
  return rest;
}

/**
 * Place head words that are also common surnames (N4-M2): "Lois Lane",
 * "Jae Park", "Natalie Wood" are people when the first word is a known /
 * likely first name and no place preposition is used.
 */
export const SURNAME_PLACE_WORDS = new Set(
  words("park hall lane wood woods church street ford brook brooks hill field fields wells bridge gate"),
);

/** Common given names (hint for N4-M2 "first name + place-word surname"). */
export const COMMON_FIRST_NAMES = new Set(
  words(
    "james john robert michael william david richard joseph thomas charles christopher daniel " +
      "matthew anthony mark donald steven paul andrew joshua kenneth kevin brian george timothy " +
      "ronald edward jason jeffrey ryan jacob gary nicholas eric jonathan stephen larry justin " +
      "scott brandon benjamin samuel frank gregory raymond alexander patrick jack dennis jerry " +
      "tyler aaron henry adam peter nathan zachary walter kyle harold carl jeremy keith roger " +
      "noah ethan arthur lawrence sean christian albert joe juan ralph roy louis eugene russell " +
      "bobby philip johnny harry fred tom tim ben sam max leo alex nick jim bill bob ted ned " +
      "mary patricia jennifer linda elizabeth barbara susan jessica sarah karen lisa nancy betty " +
      "sandra margaret ashley kimberly emily donna michelle carol amanda melissa deborah " +
      "stephanie dorothy rebecca sharon laura cynthia amy kathleen angela shirley brenda emma " +
      "anna pamela nicole samantha katherine christine helen debra rachel carolyn janet maria " +
      "catherine heather diane olivia julie joyce victoria ruth virginia lauren kelly christina " +
      "joan evelyn judith andrea hannah megan cheryl jacqueline martha madison teresa gloria " +
      "sara janice ann kathryn abigail sophia frances jean alice judy isabella julia grace amber " +
      "denise danielle marilyn beverly charlotte natalie theresa diana brittany doris kayla " +
      "alexis lori marie lois clara ellen jane kate lucy molly nora rose sophie ella ava mia " +
      "jae min ji hana yuki kenji hiro wei li mei",
  ),
);

/** Verbs after a name that mark a person subject ("Hope smiled", "May nodded"). */
export const PERSON_VERBS = new Set(
  words(
    "said asked replied answered nodded smiled laughed shrugged sighed grinned frowned whispered " +
      "shouted muttered winked blinked glanced stared cried yelled exclaimed murmured chuckled " +
      "giggled snapped hissed wept blushed scowled insisted agreed admitted added",
  ),
);

/** Verbs before a name that mark a person object ("said Will", "told June"). */
export const SPEECH_VERBS_BEFORE = new Set(
  words(
    "said asked told replied answered whispered shouted called cried muttered yelled thanked " +
      "greeted hugged kissed warned begged urged introduced named married",
  ),
);

/**
 * Stop words that double as given names (N2-I2). Not trimmed when the run is
 * mid-sentence and the word is followed by another capitalized word, so
 * "Will Turner" / "May Parker" stay whole.
 */
export const NAME_LIKE_STOP_WORDS = new Set(
  words("will may june april august dawn"),
);

/**
 * Words that are never a name when they lead a capitalized run (sentence
 * starters, pronouns, function words, time words). Stripped from the front
 * of harvested runs ("Later Mara" → "Mara") and rejected when alone.
 */
export const STOP_WORDS = new Set([
  ...words(
    "the a an he she they it we i you his her hers him them their theirs its our ours my mine your yours " +
      "me us this that these those then when where what who whom whose which why how but and or nor so if as " +
      "at in on of to from with into onto upon by for about over under after before while during until since " +
      "there here yes no not now just still even maybe perhaps well oh ah okay ok hey hi hello please thanks sorry " +
      "suddenly later nothing someone something everyone everything anyone anything nobody noone none somebody everybody " +
      "meanwhile tomorrow yesterday today tonight once instead again also although though because unless whatever " +
      "whoever whenever wherever however therefore thus hence besides otherwise sometimes somewhere everywhere nowhere " +
      "anyway indeed actually really only almost always never often usually soon finally eventually afterward afterwards " +
      "first next last every each both all some many most few other another such let lets can could would should will " +
      "shall might must did does do had has have was were is are am be been being myself yourself himself herself itself " +
      "ourselves themselves morning evening night noon midnight dawn dusk chapter part book prologue epilogue " +
      "good great fine sure right wait look listen come go stop no-one don't didn't can't won't i'm i'd i'll " +
      // N2-I1: prepositions / number words that often open sentences.
      "inside outside behind beyond across through throughout around without within beneath below above " +
      "near toward towards against along among amid between beside besides past down up out off " +
      "one two three four five six seven eight nine ten eleven twelve twenty thirty hundred thousand " +
      "half several",
  ),
  ...MONTHS,
  ...DAYS,
  ...HONORIFICS,
  ...NAME_PREFIX_ABBREVS,
  ...HOLIDAYS,
  ...DEMONYMS,
]);

/** Rejected only as a lone word ("God", "Lord"); fine inside a longer name. */
export const LONE_STOP_WORDS = new Set(
  words(
    "god gods lord lady sir dame madam king queen prince princess captain mister master " +
      "mom mum dad mommy mummy daddy mama papa grandma grandpa granny gran nana aunt auntie uncle",
  ),
);

/**
 * PR40 M1: common adverbs / determiners / quantity words that open sentences
 * ("Much later…", "Twice she…", "Hours passed"). Never a name on their own,
 * so a lone one is rejected (harvest + name validation). Kept separate from
 * STOP_WORDS so they are not trimmed off the edges of longer names; words
 * that double as surnames (Long, Far, Young) are deliberately absent.
 */
export const SENTENCE_START_WORDS = new Set(
  words(
    "much more less least twice thrice any enough neither either whichever own too very rather quite " +
      "somehow slowly quickly carefully gently quietly softly silently barely hardly scarcely nearly " +
      "already yet together alone ahead back away elsewhere nearby upstairs downstairs overhead " +
      "simply merely luckily fortunately unfortunately hopefully clearly obviously apparently " +
      "certainly surely probably possibly definitely honestly frankly seriously basically generally " +
      "mostly partly briefly abruptly immediately instantly gradually slightly suddenly " +
      "hours minutes seconds moments days weeks months years decades centuries " +
      "whatever whenever somewhere anywhere someday sometime",
  ),
);

export function isStopName(name: string): boolean {
  const f = foldName(name);
  return STOP_WORDS.has(f) || LONE_STOP_WORDS.has(f) || SENTENCE_START_WORDS.has(f);
}

/** Lowercase connector words allowed inside names ("de la Cruz", "Castle on the Hill"). */
export const NAME_PARTICLES = new Set(
  words(
    "de la le les van von der den da dos das do di du del della des bin ibn ben bint al el " +
      "upon on the of at and y e zu ter ten",
  ),
);
/** Particles dropped from matching tokens regardless of case ("The Hawk" ~ "Hawk"). */
const ALWAYS_DROP_TOKENS = new Set(words("the of a an"));
/** Generational suffixes (optionally dotted). */
const NAME_SUFFIXES = new Set(words("jr sr ii iii iv v"));
/** Lowercase in-word prefixes: d'Artagnan, l'Estrange, al-Rashid, el-Amin. */
const LOWER_PREFIX_WORD = /^(?:d'|l'|al-|el-|ibn-|bin-|ben-)\p{Lu}[\p{L}\p{M}'-]*$/u;
/** Capitalized or caseless-script (CJK etc.) word. */
const CAP_WORD = /^[\p{Lu}\p{Lt}\p{Lo}][\p{L}\p{M}'-]*$/u;
const INITIAL_WORD = /^\p{Lu}\.$/u;

/**
 * Significant tokens of a name, folded. Lowercase particles and suffixes are
 * dropped; hyphen/apostrophe parts (≥3 chars) are added so fragments match.
 */
export function nameTokens(name: string): Set<string> {
  const out = new Set<string>();
  const raw = unifyNamePunctuation(name ?? "")
    .split(/\s+/)
    .map((w) => w.replace(/^[.,;:()"[\]]+|[.,;:()"[\]]+$/g, ""))
    .filter(Boolean);
  // Unified title rule: a leading title ("Captain", "Mrs.", "Chief
  // Inspector") never counts for matching, so "Captain Reyes" ~ "Reyes".
  const lead = leadingTitleCount(raw);
  for (const w of raw.slice(lead)) {
    const isLower = w === w.toLowerCase();
    const f = foldName(w).replace(/'s$/, "").replace(/\.$/, "");
    if (!f) continue;
    if (ALWAYS_DROP_TOKENS.has(f)) continue;
    if (isLower && NAME_PARTICLES.has(f)) continue;
    if (NAME_SUFFIXES.has(f)) continue;
    if (HONORIFICS.has(f)) continue;
    out.add(f);
    for (const part of f.split(/['-]/)) {
      if (part.length >= 3 && part !== f && !NAME_PARTICLES.has(part)) {
        out.add(part);
      }
    }
  }
  if (out.size === 0) {
    for (const w of raw) {
      const f = foldName(w);
      if (f) out.add(f);
    }
  }
  return out;
}

/** First non-empty line, markdown/quote noise stripped, whitespace collapsed. */
export function cleanSyncNameLine(raw: string): string {
  const firstLine = (raw ?? "").split(/\r?\n/).find((l) => l.trim()) ?? "";
  return firstLine
    .replace(/[*_`#>~[\]]+/g, "")
    .replace(/^["'“”‘’\s-]+|["'“”‘’\s]+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export type ParsedSyncName =
  | { ok: true; name: string; paren?: string }
  | {
      ok: false;
      /** Cleaned (not validated) text, for display in review. */
      cleaned: string;
      /** Hard junk (empty / no letters): drop. Soft rejects may be reviewed. */
      hard: boolean;
      reason: string;
    };

/** Clip to `max` chars with an ellipsis (one line). */
export function clipText(text: string, max: number): string {
  const line = (text ?? "").replace(/\s+/g, " ").trim();
  if (line.length <= max) return line;
  return `${line.slice(0, Math.max(1, max - 1)).trimEnd()}…`;
}

/**
 * Validate a proposed name. Accepts particle-led / prefixed names
 * (de la Cruz, van Helsing, d'Artagnan, al-Rashid, Kingston upon Hull),
 * generational suffixes (John Smith Jr.) and strips a trailing
 * parenthetical ("Mara (the scout)") into `paren` for the note.
 */
export function parseSyncName(raw: string): ParsedSyncName {
  let cleaned = cleanSyncNameLine(raw);
  let paren: string | undefined;
  const pm = /^(.*\S)\s*\(([^()]*)\)\s*$/u.exec(cleaned);
  if (pm) {
    cleaned = pm[1]!.trim();
    paren = pm[2]!.trim() || undefined;
  }
  // "John Smith, Jr." → "John Smith Jr."
  cleaned = cleaned.replace(/,\s*(Jr|Sr|II|III|IV)\.?$/u, (_m, s: string) =>
    /^(Jr|Sr)$/.test(s) ? ` ${s}.` : ` ${s}`,
  );
  // N2-M3: appositive after a comma ("Mara Voss, the scout") → note.
  {
    const am = /^([^,]*\S),\s*(\p{Ll}[^]*)$/u.exec(cleaned);
    if (am) {
      cleaned = am[1]!.trim();
      const tail = am[2]!.trim();
      paren = [paren, tail].filter(Boolean).join(" — ") || undefined;
    }
  }
  // A stray full stop after a plain name ("Pip.") is punctuation, not part of
  // the name; keep it for initials and Jr./Sr.
  {
    const lastWord = cleaned.split(" ").pop() ?? "";
    if (
      /\.$/.test(lastWord) &&
      !INITIAL_WORD.test(lastWord) &&
      !/^(Jr|Sr)\.$/.test(lastWord)
    ) {
      cleaned = cleaned.replace(/\.+$/, "").trim();
    }
  }
  const reject = (hard: boolean, reason: string): ParsedSyncName => ({
    ok: false,
    cleaned,
    hard,
    reason,
  });
  if (!cleaned || !/\p{L}/u.test(cleaned)) return reject(true, "empty");
  if (cleaned.length > SYNC_NAME_MAX) return reject(false, "too long");
  if (!/^[\p{L}\p{M}'’. -]+$/u.test(cleaned)) {
    return reject(false, "unexpected characters");
  }
  const ws = cleaned.split(" ");
  if (ws.length > 6) return reject(false, "too many words");
  let capitalized = 0;
  for (let i = 0; i < ws.length; i += 1) {
    const w = unifyNamePunctuation(ws[i]!);
    const last = i === ws.length - 1;
    const f = w.toLowerCase().replace(/\.$/, "");
    if (i > 0 && NAME_SUFFIXES.has(f) && (last || f !== "v")) {
      if (/^(jr|sr)$/.test(f) || w === w.toUpperCase()) continue;
    }
    if (INITIAL_WORD.test(w)) {
      capitalized += 1;
      continue;
    }
    if (w.endsWith(".")) {
      // Abbreviations inside a name: "St. Petersburg", "Mt. Doom".
      if (!last && /^\p{Lu}\p{Ll}{0,3}\.$/u.test(w)) {
        capitalized += 1;
        continue;
      }
      return reject(false, "sentence-like");
    }
    if (LOWER_PREFIX_WORD.test(w)) {
      capitalized += 1;
      continue;
    }
    if (CAP_WORD.test(w)) {
      capitalized += 1;
      continue;
    }
    if (NAME_PARTICLES.has(w) && !last) continue;
    return reject(false, "lowercase word");
  }
  if (capitalized === 0) return reject(false, "no capitalized word");
  if (ws.length === 1 && isStopName(cleaned)) return reject(false, "common word");
  return { ok: true, name: cleaned, ...(paren ? { paren } : {}) };
}

export type KnownEntry = { entity: "character" | "location" | "faction"; id: string };

type IndexedName = {
  key: string;
  name: string;
  tokens: Set<string>;
  entry: KnownEntry;
  /** Insertion order (keeps collision results stable). */
  ord: number;
};

export type KnownNameSource = {
  characters: { id: string; name: string; aliases?: string[] }[];
  locations: { id: string; name: string; aliases?: string[] }[];
  /** Story Bible Factions (series Codex has none). */
  factions?: { id: string; name: string; aliases?: string[] }[];
};

function isSubset(a: Set<string>, b: Set<string>): boolean {
  if (a.size === 0) return false;
  for (const t of a) if (!b.has(t)) return false;
  return true;
}

/**
 * Normalized index over existing names/aliases (+ optional series Codex).
 * `exact` = folded full-string match; `collisions` also matches fragments:
 * candidate tokens ⊆ or ⊇ an existing name's tokens ("Mara" ~ "Mara Voss",
 * "Brien" ~ "O'Brien", "Mara Voss Jr." ~ "Mara Voss").
 */
export class NameIndex {
  private readonly exactMap = new Map<string, KnownEntry[]>();
  private readonly names: IndexedName[] = [];
  /** token → names containing it; any subset/superset hit shares a token. */
  private readonly byToken = new Map<string, IndexedName[]>();

  constructor(sources: KnownNameSource[] = []) {
    for (const src of sources) {
      for (const c of src.characters) {
        this.add(c.name, { entity: "character", id: c.id });
        for (const a of c.aliases ?? []) {
          this.add(a, { entity: "character", id: c.id });
        }
      }
      for (const l of src.locations) {
        this.add(l.name, { entity: "location", id: l.id });
        for (const a of l.aliases ?? []) {
          this.add(a, { entity: "location", id: l.id });
        }
      }
      for (const f of src.factions ?? []) {
        this.add(f.name, { entity: "faction", id: f.id });
        for (const a of f.aliases ?? []) {
          this.add(a, { entity: "faction", id: f.id });
        }
      }
    }
  }

  add(name: string | undefined, entry: KnownEntry): void {
    const key = foldName(name ?? "");
    if (!key) return;
    const list = this.exactMap.get(key) ?? [];
    if (!list.some((e) => e.id === entry.id)) list.push(entry);
    this.exactMap.set(key, list);
    const indexed: IndexedName = {
      key,
      name: name ?? "",
      tokens: nameTokens(name ?? ""),
      entry,
      ord: this.names.length,
    };
    this.names.push(indexed);
    for (const t of indexed.tokens) {
      const bucket = this.byToken.get(t);
      if (bucket) bucket.push(indexed);
      else this.byToken.set(t, [indexed]);
    }
  }

  exact(name: string): KnownEntry[] {
    return this.exactMap.get(foldName(name)) ?? [];
  }

  /**
   * Existing entries this name may refer to. With `entity`, collisions are
   * per kind for place-headed supersets (N3-I1): a strict token superset
   * that is a *location* with a place head word ("Victoria Station") does
   * not collide with a *character* subset ("Victoria"), in either
   * direction. Without `entity` (harvester, update resolution) matching
   * stays strict (any token subset/superset). Exact names always collide.
   */
  collisions(name: string, entity?: KnownEntry["entity"]): KnownEntry[] {
    const key = foldName(name);
    if (!key) return [];
    const tokens = nameTokens(name);
    const out: KnownEntry[] = [];
    const push = (e: KnownEntry) => {
      if (!out.some((o) => o.id === e.id)) out.push(e);
    };
    for (const e of this.exact(name)) push(e);
    // Candidates share at least one token with the name (both subset
    // directions imply a shared token for non-empty sets), in insertion order.
    const seen = new Set<IndexedName>();
    for (const t of tokens) {
      for (const n of this.byToken.get(t) ?? []) seen.add(n);
    }
    const candPlace = hasPlaceHead(name);
    for (const n of [...seen].sort((a, b) => a.ord - b.ord)) {
      if (n.key === key) {
        push(n.entry);
        continue;
      }
      // "Mr. Hale" and "Mrs. Hale" are different people.
      if (titlesConflict(name, n.name)) continue;
      const candInside = isSubset(tokens, n.tokens) && tokens.size < n.tokens.size;
      const indexedInside = isSubset(n.tokens, tokens) && n.tokens.size < tokens.size;
      const equalTokens = isSubset(tokens, n.tokens) && tokens.size === n.tokens.size;
      if (!candInside && !indexedInside && !equalTokens) continue;
      if (entity !== undefined && entity !== n.entry.entity) {
        // Character ⊂ place-headed location, or place-headed location ⊃ character.
        if (candInside && n.entry.entity === "location" && hasPlaceHead(n.name)) continue;
        if (indexedInside && entity === "location" && candPlace) continue;
      }
      push(n.entry);
    }
    return out;
  }
}

/**
 * A place-headed name that strictly contains another name's tokens is a
 * distinct place inside / near it ("Ashfall Mill" vs "Ashfall"), never an
 * alias of it.
 */
export function isDistinctPlace(name: string, containerName: string): boolean {
  if (!hasPlaceHead(name)) return false;
  const a = nameTokens(containerName);
  const b = nameTokens(name);
  if (a.size === 0 || a.size >= b.size) return false;
  for (const t of a) if (!b.has(t)) return false;
  return true;
}

/** Real (resolvable) ids only: drops in-batch `pending:` placeholders. */
export function resolvableMatchIds(entries: KnownEntry[]): string[] {
  return [...new Set(entries.map((e) => e.id).filter((id) => !id.startsWith("pending:")))];
}
