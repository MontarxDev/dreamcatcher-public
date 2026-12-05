// German word list: dictionary-de 3.0.0 (igerman98, GPL-2.0 OR GPL-3.0).
// Loaded on first German spell-check, not with the app shell.
import aff from "../../../../node_modules/dictionary-de/index.aff?raw";
import dic from "../../../../node_modules/dictionary-de/index.dic?raw";
import nspell from "nspell";
import type { Speller } from "@/domain/cleanup/spellEngine";

export function createSpeller(): Speller {
  return nspell(aff, dic);
}
