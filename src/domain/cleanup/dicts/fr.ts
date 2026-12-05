// French word list: dictionary-fr 3.0.0 (Grammalecte / Dicollecte, MPL-2.0).
// The package only exports a Node file loader, so the aff/dic bytes are
// imported here and this module is loaded on first French spell-check.
import aff from "../../../../node_modules/dictionary-fr/index.aff?raw";
import dic from "../../../../node_modules/dictionary-fr/index.dic?raw";
import nspell from "nspell";
import type { Speller } from "@/domain/cleanup/spellEngine";

export function createSpeller(): Speller {
  return nspell(aff, dic);
}
