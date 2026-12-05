/** @vitest-environment happy-dom */
import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { afterEach, describe, expect, it } from "vitest";
import { misspelledWith, suggestionsWith } from "@/domain/cleanup/spellEngine";
import { loadSpeller } from "@/domain/cleanup/spellSession";
import { wordIsMisspelled, spellingSuggestions } from "@/domain/cleanup/spellcheck";
import { misspellingsInBlock } from "@/domain/editor/liveSpell";
import {
  ignoreSpelling,
  normalizeDictionary,
  resetIgnoredSpellings,
  spellLanguageSupported,
} from "@/domain/editor/spellLanguage";

describe("live spell-check", () => {
  afterEach(() => resetIgnoredSpellings());

  it("follows the language setting and the dictionary", () => {
    expect(spellLanguageSupported("en")).toBe(true);
    expect(spellLanguageSupported("en-US")).toBe(true);
    expect(spellLanguageSupported("fr")).toBe(true);
    expect(spellLanguageSupported("es-MX")).toBe(true);
    expect(spellLanguageSupported("de")).toBe(true);
    expect(spellLanguageSupported("it")).toBe(false);
    expect(wordIsMisspelled("teh", new Set())).toBe(true);
    expect(wordIsMisspelled("the", new Set())).toBe(false);
    expect(wordIsMisspelled("teh", new Set(["teh"]))).toBe(false);
    expect(spellingSuggestions("teh", new Set())).toContain("the");
    expect(normalizeDictionary(["Élodie", "café", "1bad", "a"])).toEqual(["élodie", "café"]);
    ignoreSpelling("teh");
    const editor = new Editor({
      extensions: [StarterKit],
      content: "<p>teh boat</p>",
    });
    const block = editor.state.doc.firstChild!;
    const english = misspellingsInBlock(block, 0, 1, "en", (word) => wordIsMisspelled(word, new Set()));
    expect(english.map((hit) => hit.word)).toEqual([]);
    resetIgnoredSpellings();
    const flagged = misspellingsInBlock(block, 0, 1, "en", (word) => wordIsMisspelled(word, new Set()));
    expect(flagged.map((hit) => hit.word)).toEqual(["teh"]);
    const italian = misspellingsInBlock(block, 0, 1, "it", () => true);
    expect(italian).toEqual([]);
    editor.destroy();
  });

  it.each([
    ["fr", "bonjour", "bonjur", "bonjour", "café"],
    ["es", "casa", "casaa", "casa", "niño"],
    ["de", "und", "undd", "und", "Straße"],
  ] as const)(
    "underlines %s typos and suggests the dictionary word",
    async (lang, good, bad, suggestion, accented) => {
      const spell = await loadSpeller(lang);
      expect(spell).not.toBeNull();
      expect(misspelledWith(spell!, good, new Set())).toBe(false);
      expect(misspelledWith(spell!, accented, new Set())).toBe(false);
      expect(misspelledWith(spell!, bad, new Set())).toBe(true);
      expect(suggestionsWith(spell!, bad, new Set())).toContain(suggestion);
      const editor = new Editor({
        extensions: [StarterKit],
        content: `<p>${bad} ${accented}</p>`,
      });
      const block = editor.state.doc.firstChild!;
      const hits = misspellingsInBlock(block, 0, 1, lang, (word) =>
        misspelledWith(spell!, word, new Set()),
      );
      expect(hits.map((hit) => hit.word)).toEqual([bad]);
      editor.destroy();
    },
    // Loading a full dictionary takes ~4 s alone; more under a parallel suite.
    30_000,
  );

  it("suggests accented repairs in French, Spanish, and German", async () => {
    const french = await loadSpeller("fr");
    const spanish = await loadSpeller("es");
    const german = await loadSpeller("de");
    expect(suggestionsWith(french!, "recu", new Set())).toContain("reçu");
    expect(suggestionsWith(spanish!, "espanol", new Set())).toContain("español");
    expect(suggestionsWith(german!, "Schluessel", new Set())).toContain("Schlüssel");
  });
});
