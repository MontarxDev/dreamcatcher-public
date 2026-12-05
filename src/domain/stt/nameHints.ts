/**
 * Offline "vocabulary hinting" for dictation: after transcription, fix
 * near-miss spellings of Story Bible names (characters, places, …).
 *
 * Transformers.js 2.17 Whisper has no prompt/vocabulary biasing, so this is a
 * deterministic post-correction. It only touches a Capitalised word that is
 * very close (edit distance / sound) to a known name and never rewrites
 * lowercase words or words that are themselves a known name.
 */

function norm(s: string): string {
  return s.toLowerCase().replace(/[^a-z]/g, "");
}

/** Cheap phonetic key: collapses common English sound-alike letters. */
export function soundKey(word: string): string {
  let s = norm(word);
  if (!s) return "";
  s = s
    .replace(/ph/g, "f")
    .replace(/ck/g, "k")
    .replace(/c(?=[eiy])/g, "s")
    .replace(/c/g, "k")
    .replace(/q/g, "k")
    .replace(/z/g, "s")
    .replace(/x/g, "ks")
    .replace(/w/g, "v")
    .replace(/(.)\1+/g, "$1")
    .replace(/[aeiouy]+/g, "a");
  return s;
}

function lev(a: string, b: string, cap = 3): number {
  if (Math.abs(a.length - b.length) > cap) return cap + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(
        prev[j]! + 1,
        cur[j - 1]! + 1,
        prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    prev = cur;
  }
  return prev[b.length]!;
}

function closeEnough(heard: string, name: string): boolean {
  const h = norm(heard);
  const n = norm(name);
  if (h.length < 5 || n.length < 5) return false;
  if (h === n) return false;
  // "Thorn" vs "Thorne", "Mira" vs "Mirage": a prefix is almost always a real word, not a mishearing.
  if (h.startsWith(n) || n.startsWith(h)) return false;
  if (h[0] !== n[0] && soundKey(h)[0] !== soundKey(n)[0]) return false;
  const d = lev(h, n);
  const limit = n.length >= 7 ? 2 : 1;
  if (d <= limit) return true;
  return soundKey(h) === soundKey(n) && d <= 2;
}

type Token = { text: string; lead: string; core: string; trail: string };

function split(text: string): Token[] {
  return text.split(/(\s+)/).map((raw) => {
    const m = raw.match(/^([("“‘]*)(.*?)([,.;:!?…)"”’]*)$/s);
    const [, lead = "", core = raw, trail = ""] = m ?? [];
    return { text: raw, lead, core, trail };
  });
}

/**
 * Correct near-miss spellings of known names. `names` are full Bible names
 * ("Elias Varga", "Greywater Point"); both the full name and each word of it
 * are candidates.
 */
export function correctNamesFromBible(text: string, names: string[]): string {
  if (!text || names.length === 0) return text;
  const exact = new Set<string>();
  const singles = new Set<string>();
  const multis: string[][] = [];
  for (const full of names) {
    const parts = full.trim().split(/\s+/).filter(Boolean);
    if (parts.length === 0) continue;
    exact.add(norm(full));
    for (const p of parts) exact.add(norm(p));
    if (parts.length === 1) singles.add(parts[0]!);
    else {
      multis.push(parts);
      for (const p of parts) if (norm(p).length >= 4) singles.add(p);
    }
  }

  const toks = split(text);
  const wordIdx: number[] = [];
  toks.forEach((t, i) => {
    if (!/^\s+$/.test(t.text) && t.core) wordIdx.push(i);
  });

  // 1. multi-word names split/spelled differently: "Gray Water Point"
  for (const parts of multis) {
    const joined = norm(parts.join(""));
    for (let w = 0; w < wordIdx.length; w++) {
      for (let span = 2; span <= parts.length + 1 && w + span <= wordIdx.length; span++) {
        const idxs = wordIdx.slice(w, w + span);
        const heard = idxs.map((i) => toks[i]!.core);
        if (!heard.every((h) => /^[A-Z]/.test(h))) continue;
        if (idxs.slice(0, -1).some((i) => toks[i]!.trail)) continue;
        const heardJoined = norm(heard.join(""));
        if (heardJoined === joined) {
          if (heard.join(" ") === parts.join(" ")) continue;
        } else if (!(heardJoined.length >= 6 && lev(heardJoined, joined, 2) <= 1)) {
          continue;
        }
        const first = toks[idxs[0]!]!;
        const last = toks[idxs[idxs.length - 1]!]!;
        first.core = parts.join(" ");
        first.text = first.lead + first.core + (span === 1 ? first.trail : "");
        last.text = last.core ? "" : last.text;
        for (const i of idxs.slice(1)) {
          const t = toks[i]!;
          t.core = "";
          t.text = i === idxs[idxs.length - 1] ? t.trail : "";
          t.lead = "";
        }
        // whitespace tokens between the merged words become empty
        for (let k = idxs[0]! + 1; k < idxs[idxs.length - 1]!; k++) {
          if (/^\s+$/.test(toks[k]!.text)) toks[k]!.text = "";
        }
        // trailing punctuation of the last word moves onto the merged token
        first.text = first.lead + first.core + last.trail;
        w += span - 1;
        break;
      }
    }
  }

  // 2. single capitalised words close to one known name word
  const cands = [...singles];
  for (const i of wordIdx) {
    const t = toks[i]!;
    if (!t.core || !/^[A-Z]/.test(t.core)) continue;
    if (exact.has(norm(t.core))) continue;
    let best: string | null = null;
    for (const c of cands) {
      if (closeEnough(t.core, c)) {
        if (best && best !== c) {
          best = null;
          break;
        }
        best = c;
      }
    }
    if (best) {
      // never turn a word that is another known name's near-twin into this one
      t.core = best;
      t.text = t.lead + t.core + t.trail;
    }
  }
  return toks.map((t) => t.text).join("");
}
