// Spanish word list: dictionary-es 4.0.0 (LibreOffice es_ES, GPL-3.0 OR LGPL-3.0 OR MPL-1.1).
// Loaded on first Spanish spell-check, not with the app shell.
import aff from "../../../../node_modules/dictionary-es/index.aff?raw";
import dic from "../../../../node_modules/dictionary-es/index.dic?raw";
import nspell from "nspell";
import type { Speller } from "@/domain/cleanup/spellEngine";

export function createSpeller(): Speller {
  return nspell(aff, dic);
}
