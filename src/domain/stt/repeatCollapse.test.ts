import { describe, expect, it } from "vitest";
import {
  collapseRepeats,
  sentenceSimilarity,
  splitSentences,
} from "@/domain/stt/repeatCollapse";

const on = (t: string) => collapseRepeats(t, { level: "on" });

describe("splitSentences", () => {
  it("keeps terminators and rejoins losslessly", () => {
    const t = "He ran. She stayed! Why? Because.";
    const s = splitSentences(t);
    expect(s.map((x) => x.text)).toEqual(["He ran.", "She stayed!", "Why?", "Because."]);
    expect(s.map((x) => x.text + x.gap).join("")).toBe(t);
  });
  it("does not split on abbreviations or decimals", () => {
    expect(splitSentences("Mr. Orsk paid 3.5 coins. He left.").map((x) => x.text)).toEqual([
      "Mr. Orsk paid 3.5 coins.",
      "He left.",
    ]);
  });
});

describe("sentenceSimilarity", () => {
  it("is 1 for identical text ignoring case and punctuation", () => {
    expect(sentenceSimilarity("I need the key!", "i need the key")).toBe(1);
  });
  it("is low for unrelated sentences", () => {
    expect(sentenceSimilarity("The harbor lay quiet.", "She laughed at the storm clouds.")).toBeLessThan(0.4);
  });
});

describe("collapseRepeats: off", () => {
  it("returns the text untouched", () => {
    const t = "I need to find the key. I need to find the key.";
    expect(collapseRepeats(t, { level: "off" })).toEqual({ text: t, removed: [] });
  });
});

describe("collapseRepeats: duplicate sentences", () => {
  it("removes an immediate exact repeat and reports it", () => {
    const r = on("I need to find the key. I need to find the key. Then I left.");
    expect(r.text).toBe("I need to find the key. Then I left.");
    expect(r.removed).toHaveLength(1);
    expect(r.removed[0]!.kind).toBe("duplicate");
    expect(r.removed[0]!.text).toBe("I need to find the key.");
  });
  it("removes a repeat a few sentences later (re-said after a pause)", () => {
    const r = on("She opened the door slowly. He waited by the fire. The rain kept falling. She opened the door slowly.");
    expect(r.text).toBe("She opened the door slowly. He waited by the fire. The rain kept falling.");
  });
  it("is case and punctuation insensitive", () => {
    const r = on("We should leave before the tide turns. we should leave before the tide turns!");
    expect(r.removed).toHaveLength(1);
  });
  it("keeps the most complete version of a restated sentence", () => {
    const r = on(
      "She walked to the old market before noon. Then he sang. She walked to the old market before noon and bought bread for the keeper.",
    );
    expect(r.text).toBe("Then he sang. She walked to the old market before noon and bought bread for the keeper.");
    expect(r.removed[0]!.kind).toBe("near-duplicate");
    expect(r.removed[0]!.text).toBe("She walked to the old market before noon.");
  });
  it("keeps the first of two equally complete near-duplicates", () => {
    const r = on("The old lighthouse keeper whispered a name nobody remembered. The old lighthouse keeper whispered a name that nobody remembered.");
    expect(r.removed).toHaveLength(1);
    expect(r.text.startsWith("The old lighthouse keeper whispered a name")).toBe(true);
  });
  it("collapses a run of three identical sentences to one", () => {
    const r = on("We have to go now. We have to go now. We have to go now. Hurry up.");
    expect(r.text).toBe("We have to go now. Hurry up.");
    expect(r.removed.length).toBeGreaterThanOrEqual(1);
  });
});

describe("collapseRepeats: never removes intentional repetition", () => {
  it("keeps short emphatic repeats", () => {
    const t = "No. No. No. It was over. It was over. Run, run, run!";
    expect(on(t).text).toBe(t);
  });
  it("keeps repeated quoted speech", () => {
    const t = `"I will not go," she said. "I will not go," she said.`;
    expect(on(t).text).toBe(t);
  });
  it("keeps similar but different sentences (parallel structure)", () => {
    const t = "We shall fight on the beaches. We shall fight on the landing grounds. We shall never surrender.";
    expect(on(t).text).toBe(t);
  });
  it("keeps real double words and short stutter-like phrases", () => {
    const t = "It was very very cold and she had had enough. Bye bye bye now.";
    expect(on(t).text).toBe(t);
  });
  it("keeps three-times rhetorical phrases that are not connectives", () => {
    const t = "Go away, go away, go away from here.";
    expect(on(t).text).toBe(t);
  });
  it("does not touch repeats far apart (a refrain at chapter scale)", () => {
    const filler = Array.from({ length: 12 }, (_, i) => `Sentence number ${i} is about something else entirely.`).join(" ");
    const t = `The bells rang over the harbor again. ${filler} The bells rang over the harbor again.`;
    expect(on(t).text).toBe(t);
  });
});

describe("collapseRepeats: loops", () => {
  it("collapses 'and then' runs", () => {
    const r = on("We went to the pier and then we went to the pier and then we went to the pier and then we sat down.");
    expect(r.text).toBe("We went to the pier and then we sat down.");
    expect(r.removed[0]!.kind).toBe("loop");
  });
  it("collapses 'and then, and then, and then'", () => {
    expect(on("And then, and then, and then I left.").text).toBe("And then I left.");
  });
  it("collapses engine hallucination word loops", () => {
    const r = on("He said the the the the the the the the door was open.");
    expect(r.text).toBe("He said the door was open.");
    expect(r.removed[0]!.kind).toBe("loop");
  });
  it("collapses long phrase loops (>=4) even when not connectives", () => {
    const r = on("She whispered thank you so much thank you so much thank you so much thank you so much and left.");
    expect(r.text).toBe("She whispered thank you so much and left.");
  });
  it("leaves a loop inside quotes alone", () => {
    const t = `He sang, "and then and then and then and then", and stopped.`;
    expect(on(t).text).toBe(t);
  });
});

describe("collapseRepeats: robustness", () => {
  it("empty and whitespace", () => {
    expect(on("").text).toBe("");
    expect(on("   ").text).toBe("   ");
  });
  it("is idempotent", () => {
    const once = on("I need to find the key. I need to find the key. And then, and then, and then I left.");
    expect(on(once.text).text).toBe(once.text);
    expect(on(once.text).removed).toHaveLength(0);
  });
  it("removed entries let the caller rebuild what was dropped", () => {
    const r = on("I need to find the key. I need to find the key.");
    expect(r.removed.map((x) => x.text)).toEqual(["I need to find the key."]);
  });
});

describe("collapseRepeats: adversarial legitimate repetition", () => {
  const same = (t: string) => expect(on(t).text).toBe(t);

  it("never turns a negation flip into a 'repeat'", () => {
    same("I did not take the money from the safe. I did take the money from the safe.");
    same("She would never forgive him for the lie. She would forgive him for the lie.");
  });
  it("never merges sentences that differ in a number", () => {
    same("The caravan carried three barrels of salt to the harbor. The caravan carried four barrels of salt to the harbor.");
    same("He arrived at the station at 6 in the morning today. He arrived at the station at 7 in the morning today.");
  });
  it("never merges sentences that differ in a name or noun (substitution)", () => {
    same("Mara walked to the old market before noon and bought some bread. Tess walked to the old market before noon and bought some bread.");
    same("He carried the silver lantern down to the cellar and set it on the shelf. He carried the broken lantern down to the cellar and set it on the shelf.");
  });
  it("keeps laughter, interjections and spelled digits", () => {
    same("He laughed, ha ha ha ha ha ha ha, and wiped his eyes.");
    same("She counted: five five five five five five and then stopped.");
    same("Knock knock knock knock knock knock on the door.");
  });
  it("keeps grammatical doubles", () => {
    same("The fact that that was true surprised him. James, while John had had a better answer, was wrong.");
  });
  it("keeps short dramatic one-liners and call-and-answer", () => {
    same("Hello? Hello? Is anybody there? Nobody answered. Hello?");
    same("He waited. And waited. And waited. Nothing came.");
  });
  it("keeps a repeat that is far apart even if identical", () => {
    const mid = Array.from({ length: 10 }, (_, i) => `Another line number ${i} about the weather today.`).join(" ");
    same(`I will see you at the old bridge tonight. ${mid} I will see you at the old bridge tonight.`);
  });
  it("keeps a repeated line when either copy sits inside quote marks", () => {
    same(`He said I need to find the key now. "I need to find the key now," he said again.`);
  });
  it("keeps dialogue-like call and response with a different speaker verb", () => {
    same("We go at dawn, said the captain. We go at dawn, repeated the crew.");
  });
});

describe("collapseRepeats: real dictation repeat patterns", () => {
  it("collapses the classic recognizer outro loop", () => {
    const r = on("That was the end of it. Thank you. Thank you. Thank you. Thank you. Thank you. Thank you.");
    expect(r.text).toBe("That was the end of it. Thank you.");
  });
  it("collapses a speaker restarting a sentence twice then finishing it", () => {
    const r = on(
      "The dragon circled the tower. The dragon circled the tower and breathed fire. The dragon circled the tower and breathed fire on the roof.",
    );
    expect(r.text).toBe("The dragon circled the tower and breathed fire on the roof.");
    expect(r.removed).toHaveLength(2);
  });
  it("collapses a repeat that differs only by an article / filler word", () => {
    const r = on("She picked up the key from the table by the door. She picked up a key from the table by the door.");
    expect(r.removed).toHaveLength(1);
  });
  it("reports exactly what was removed so nothing is lost", () => {
    const src = "We went to the pier and then we went to the pier and then we went to the pier and then we sat down.";
    const r = on(src);
    expect(r.removed.map((x) => x.text).join("|")).toContain("and then we went to the pier");
  });
});

describe("collapseRepeats: scale and stability", () => {
  it("handles a 4-hour-sized transcript quickly and leaves distinct prose alone", () => {
    const vocab = ["harbor", "lantern", "winter", "copper", "river", "ash", "tower", "violin", "salt", "moth"];
    const sentences: string[] = [];
    for (let i = 0; i < 6000; i++) {
      sentences.push(
        `The ${vocab[i % 10]} near ${vocab[(i * 3 + 1) % 10]} number ${i} held ${vocab[(i * 7 + 2) % 10]} until morning ${i * 13}.`,
      );
    }
    const text = sentences.join(" ");
    const t0 = Date.now();
    const r = on(text);
    expect(Date.now() - t0).toBeLessThan(5000);
    expect(r.removed).toHaveLength(0);
    expect(r.text).toBe(text);
  });
  it("output never contains less than the kept text plus what was reported removed (word accounting)", () => {
    const src = "I need to find the key. I need to find the key. Then I left. And then, and then, and then I ran home.";
    const r = on(src);
    const words = (t: string) => (t.toLowerCase().match(/[a-z']+/g) ?? []).length;
    const removedWords = r.removed.reduce((n, x) => n + words(x.text), 0);
    expect(words(r.text) + removedWords).toBe(words(src));
  });
});

describe("collapseRepeats: ASR variants of a repeated sentence (fuzzy words)", () => {
  it("collapses a repeat where Whisper changed 'the'->'a' and 'spiral'->'spirals'", () => {
    const t =
      "Elias climbed the spiral stairs of the lighthouse. Elias climbed the spirals stairs of a lighthouse. Then he opened the heavy door.";
    const r = on(t);
    expect(r.removed).toHaveLength(1);
    expect(r.text).toBe("Elias climbed the spiral stairs of the lighthouse. Then he opened the heavy door.");
  });
  it("collapses plural / suffix variants of 5+ letter words", () => {
    const r = on("The dragon circled the tower above the village. The dragons circled the towers above the village.");
    expect(r.removed).toHaveLength(1);
  });
  it("collapses a single-letter ASR slip inside a long word", () => {
    const r = on("She whispered the forgotten lullaby to the sleeping child. She whispered the forgoten lullaby to the sleeping child.");
    expect(r.removed).toHaveLength(1);
  });
  it("keeps the longer wording when the variant copy is the longer one", () => {
    const r = on("He crossed the frozen river at dawn. He crossed the frozen rivers at dawn and waited.");
    expect(r.text).toBe("He crossed the frozen rivers at dawn and waited.");
  });
  it("never fuzzes words under 5 letters", () => {
    expect(on("The boat reached the shore at dawn. The boot reached the shore at dawn.").removed).toHaveLength(0);
  });
  it("does not treat a first-letter substitution as the same word (wooden vs golden)", () => {
    expect(on("The harbor master counted the wooden boats. The harbor master counted the golden boats.").removed).toHaveLength(0);
  });
  it("does not merge 5-letter substitutions (horse vs house)", () => {
    expect(on("She walked past the old horse near the gate. She walked past the old house near the gate.").removed).toHaveLength(0);
  });
  it("negation and number words stay exact even when one letter apart", () => {
    expect(on("She cannot carry the heavy lantern alone tonight. She cannon carry the heavy lantern alone tonight.").removed).toHaveLength(0);
    expect(on("He did not open the heavy door at midnight. He did now open the heavy door at midnight.").removed).toHaveLength(0);
    expect(on("He carried seven heavy lanterns up the stairs. He carried eleven heavy lanterns up the stairs.").removed).toHaveLength(0);
    expect(on("They found nobody inside the lighthouse tower. They found nobodys inside the lighthouse tower.").removed).toHaveLength(0);
  });
  it("still keeps genuinely different sentences with similar length", () => {
    const t = "The keeper lit the lantern before the storm arrived. The sailors lowered the anchor before the storm arrived.";
    expect(on(t).removed).toHaveLength(0);
  });
  it("exact repeats are still reported as duplicates, variants as near-duplicates", () => {
    expect(on("The tide was rising fast now. The tide was rising fast now.").removed[0]!.kind).toBe("duplicate");
    expect(
      on("The tidal waters were rising quickly. The tidal water were rising quickly.").removed[0]!.kind,
    ).toBe("near-duplicate");
  });
  it("0 false removals on a clean multi-sentence story with similar-looking lines", () => {
    const clean =
      "Elias climbed the stairs. The lamp was burning low. The storm shook the old windows. Mirelle held the lantern near the door. " +
      "Orsk Thorne watched the cliff path from the garden. Orsk Thorne watched the harbor from the garden wall. " +
      "She wore the grey coat. She wore the green coat. The lighthouse keeper locked the iron door. The lighthouse keeper locked the iron gate.";
    expect(on(clean).removed).toHaveLength(0);
  });
});
