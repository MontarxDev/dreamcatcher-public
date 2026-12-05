import { describe, expect, it } from "vitest";
import {
  cleanDisfluencies,
  stripNonSpeechTags,
  type DisfluencyLevel,
} from "@/domain/stt/disfluency";

const light = (t: string, extra = {}) =>
  cleanDisfluencies(t, { level: "light", ...extra });
const full = (t: string, extra = {}) =>
  cleanDisfluencies(t, { level: "full", ...extra });

describe("verbatim / off", () => {
  it("returns the text untouched when off", () => {
    const t = "Um, I I I want to, uh, b-b-but the the door.";
    expect(cleanDisfluencies(t, { level: "off" })).toBe(t);
  });
  it("never changes an empty string", () => {
    expect(light("")).toBe("");
    expect(light("   ")).toBe("");
  });
});

describe("non-speech tags (always removed, even verbatim)", () => {
  it("strips [Music], (music), *music*, [BLANK_AUDIO]", () => {
    expect(stripNonSpeechTags("[Music] Hello there.")).toBe("Hello there.");
    expect(stripNonSpeechTags("Hello (music) there")).toBe("Hello there");
    expect(stripNonSpeechTags("*Music* He left.")).toBe("He left.");
    expect(stripNonSpeechTags("[BLANK_AUDIO]")).toBe("");
  });
  it("keeps real parentheticals", () => {
    expect(stripNonSpeechTags("He (the tall one) left.")).toBe(
      "He (the tall one) left.",
    );
  });
  it("is applied by cleanDisfluencies at every level incl. off", () => {
    expect(cleanDisfluencies("[Music] Hi.", { level: "off" })).toBe("Hi.");
  });
});

describe("fillers", () => {
  it.each([
    ["Um, the harbor lay quiet under the, uh, grey morning light.", "The harbor lay quiet under the grey morning light."],
    ["Elias, um, walked slowly along the pier and, uh, counted the boats.", "Elias walked slowly along the pier and counted the boats."],
    ["So, uh, she had not slept in two days.", "So, she had not slept in two days."],
    ["Er, the keeper whispered a, um, a name nobody remembered.", "The keeper whispered a name nobody remembered."],
    ["Hmm, I think the storm would pass before dawn.", "I think the storm would pass before dawn."],
    ["Uh, um, so the ship, uh, left at midnight.", "So the ship left at midnight."],
    ["He left, uh.", "He left."],
    ["She said umm that it was erm over, and uhh nothing more.", "She said that it was over, and nothing more."],
  ])("%s", (input, expected) => {
    expect(light(input)).toBe(expected);
  });

  it("removes fillers wrapped in quotes by the recognizer", () => {
    expect(light('The keeper whispered a "um, a name nobody remembered.')).toBe(
      "The keeper whispered a name nobody remembered.",
    );
  });
  it("removes hyphen-chained fillers", () => {
    expect(light("Uh-uh-um, so the ship left.")).toBe("So the ship left.");
  });
  it("removes mid-sentence 'ah' but keeps a sentence-initial 'Ah,'", () => {
    expect(light("The ship, ah, left at midnight.")).toBe(
      "The ship left at midnight.",
    );
    expect(light("Ah, I see what you mean.")).toBe("Ah, I see what you mean.");
  });
  it("removes 'you know' only when set off as a filler", () => {
    expect(light("He opened the door, you know, and stepped inside.")).toBe(
      "He opened the door and stepped inside.",
    );
    expect(light("You know the man who lives by the pier.")).toBe(
      "You know the man who lives by the pier.",
    );
    expect(light("Do you know where she went?")).toBe(
      "Do you know where she went?",
    );
  });
  it("removes 'like' only when set off by commas on both sides", () => {
    expect(light("Mirelle was, like, really tired after the voyage.")).toBe(
      "Mirelle was really tired after the voyage.",
    );
    expect(light("I like the sea, and I like the mountains.")).toBe(
      "I like the sea, and I like the mountains.",
    );
    expect(light("It was like a dream, like nothing she had known.")).toBe(
      "It was like a dream, like nothing she had known.",
    );
    expect(light("She looked like her mother.")).toBe(
      "She looked like her mother.",
    );
  });
  it("does not eat words that merely contain filler letters", () => {
    expect(light("The hummingbird and the umbrella were in her bedroom.")).toBe(
      "The hummingbird and the umbrella were in her bedroom.",
    );
    expect(light("Her era was over; he erred once.")).toBe(
      "Her era was over; he erred once.",
    );
  });
});

describe("stutters", () => {
  it.each([
    ["I I I want to open the door.", "I want to open the door."],
    ["He pushed the the the door open.", "He pushed the door open."],
    ["We we we should go before the tide turns.", "We should go before the tide turns."],
    ["He he he never came back from the harbor.", "He never came back from the harbor."],
    ["Tamsin said that that the letter was gone.", "Tamsin said that the letter was gone."],
    ["I, I, I want to go.", "I want to go."],
    ["I'm, I'm going home.", "I'm going home."],
  ])("%s", (input, expected) => {
    expect(light(input)).toBe(expected);
  });

  it("collapses hyphenated partial-word stutters", () => {
    expect(light("She was b-b-but she could not leave.")).toBe(
      "She was but she could not leave.",
    );
    expect(light("The cap-cap-captain looked at the sea.")).toBe(
      "The captain looked at the sea.",
    );
    expect(light("I w-w-want to see the lighthouse.")).toBe(
      "I want to see the lighthouse.",
    );
    expect(light("T-t-tell me the truth.")).toBe("Tell me the truth.");
  });
  it("collapses spaced partial fragments 'w- want'", () => {
    expect(light("I w- want to see it.")).toBe("I want to see it.");
    expect(light("The c- captain left.")).toBe("The captain left.");
  });
  it("collapses short repeated phrases", () => {
    expect(light("I want to I want to go home.")).toBe("I want to go home.");
    // a comma between two-word copies is left alone (could be deliberate)
    expect(light("She was going to, going to leave.")).toBe(
      "She was going to, going to leave.",
    );
    expect(light("She was going to going to leave.")).toBe(
      "She was going to leave.",
    );
  });
  it("keeps real hyphenated words", () => {
    expect(light("It was a so-so day with a well-known bye-bye.")).toBe(
      "It was a so-so day with a well-known bye-bye.",
    );
    expect(light("A twenty-one-year-old man.")).toBe("A twenty-one-year-old man.");
    expect(light("The mother-in-law arrived.")).toBe("The mother-in-law arrived.");
  });
});

describe("legitimate repeats are preserved", () => {
  it.each([
    "She was very very tired after the long climb.",
    "He said that that was the last time he would go.",
    "She had had enough of the cold.",
    "They walked and walked and walked until night.",
    "The bell rang, ring after ring after ring.",
    "No, no, no, don't go.",
    "Well, well, well, look who it is.",
    "Knock knock, said the wind.",
    "It was very very very cold.",
    "She said bye bye to the harbor.",
    "He was going, going, gone.",
    "Day after day after day she waited.",
    "The more the merrier.",
    "What is is not what was.",
  ])("%s", (t) => {
    expect(light(t)).toBe(t);
  });

  it("does not collapse across a sentence boundary", () => {
    expect(light("He knew it. It was over.")).toBe("He knew it. It was over.");
    expect(light("Go. Go now.")).toBe("Go. Go now.");
  });
});

describe("false starts and self-corrections (full level only)", () => {
  it("is not applied at the light level", () => {
    const t = "He opened the, no wait, he closed the door.";
    expect(light(t)).toBe(t);
  });
  it.each([
    ["He opened the, no wait, he closed the door behind him.", "He closed the door behind him."],
    ["The light was red, sorry, the light was green when she crossed.", "The light was green when she crossed."],
    ["The ship left on Tuesday, I mean Wednesday, at dawn.", "The ship left on Wednesday, at dawn."],
    ["She walked to the, she ran to the market before noon.", "She ran to the market before noon."],
    ["Elias was going to, he decided to wait until morning.", "He decided to wait until morning."],
    ["I will meet you at five, scratch that, at six.", "I will meet you at six."],
  ])("%s", (input, expected) => {
    expect(full(input)).toBe(expected);
  });

  it("leaves ambiguous cases alone", () => {
    const t = "He said to, among others, the king.";
    expect(full(t)).toBe(t);
    const t2 = "I told him to, but he never listened.";
    expect(full(t2)).toBe(t2);
    const t3 = "I mean what I say.";
    expect(full(t3)).toBe(t3);
    const t4 = "Sorry, I did not hear you.";
    expect(full(t4)).toBe(t4);
  });
  it("does not delete content when a cue has no confident anchor", () => {
    const t = "She ran, I mean she really ran very fast across the field.";
    // cue present but the replacement is long and restarts with 'she':
    // restart anchor exists, so this IS a restart — verify exact result.
    expect(full(t)).toBe("She really ran very fast across the field.");
    const t2 = "They argued about the plan, no wait for the others.";
    expect(full(t2)).toBe(t2);
  });
});

describe("custom keep / remove lists", () => {
  it("never removes words on the keep list", () => {
    expect(light("Uh, hmm, we go.", { keepWords: ["hmm"] })).toBe("Hmm, we go.");
  });
  it("removes extra words on the remove list", () => {
    expect(light("Well basically we go.", { removeWords: ["basically"] })).toBe(
      "Well we go.",
    );
  });
  it("keep list also protects stutter-collapse targets", () => {
    expect(light("Go go go now.", { keepWords: ["go"] })).toBe("Go go go now.");
  });
  it("keep wins over remove", () => {
    expect(
      light("Um okay.", { keepWords: ["um"], removeWords: ["um"] }),
    ).toBe("Um okay.");
  });
});

describe("punctuation and capitalization after cleanup", () => {
  it("capitalizes the new first word and after sentence ends", () => {
    expect(light("um the ship left. uh the sea was calm.")).toBe(
      "The ship left. The sea was calm.",
    );
  });
  it("does not leave doubled punctuation or stray commas", () => {
    expect(light("She left, um, .")).toBe("She left.");
    expect(light("Well, uh, , okay.")).toBe("Well, okay.");
    expect(light("It was, um, cold, uh, very cold.")).toBe(
      "It was cold very cold.",
    );
  });
  it("collapses whitespace", () => {
    expect(light("The   ship  um   left")).toBe("The ship left");
  });
  it("returns empty when only fillers were spoken", () => {
    expect(light("Um, uh, hmm.")).toBe("");
    expect(light("[Music] uh")).toBe("");
  });
});

describe("meaning is preserved on clean prose (controls)", () => {
  const controls = [
    "The harbor lay quiet under the grey morning light.",
    "Elias walked slowly along the pier and counted the boats.",
    "She had not slept in two days, and the letter still lay unopened on the table.",
    "Mirelle laughed and said that the storm would pass before dawn.",
    "He opened the door and stepped into the cold hallway.",
    "The old lighthouse keeper whispered a name nobody remembered.",
    "\"I don't know,\" she said. \"Maybe tomorrow.\"",
    "It cost fifteen dollars, or maybe sixteen.",
    "He was, after all, the harbormaster.",
  ];
  for (const level of ["light", "full"] as DisfluencyLevel[]) {
    it.each(controls)(`unchanged at level ${level}: %s`, (t) => {
      expect(cleanDisfluencies(t, { level })).toBe(t);
    });
  }
});

describe("idempotence", () => {
  it("cleaning twice equals cleaning once", () => {
    const t =
      "Um, I I I want to, uh, b-b-but the the door, you know, was, like, shut.";
    const once = full(t);
    expect(full(once)).toBe(once);
  });
});
