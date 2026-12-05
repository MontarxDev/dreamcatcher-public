import { describe, expect, it } from "vitest";
import { measureProse } from "@/domain/style/measure";
import {
  addStyleSample,
  buildProfileFromSamples,
  removeStyleSample,
  scorePassage,
} from "@/domain/style/fromSamples";
import {
  describeProfile,
  formatCloseness,
  formatStyleBrief,
  newStyleSample,
  normalizeStyleProfile,
} from "@/domain/style/profile";

const sample = () =>
  newStyleSample({
    title: "Harbor",
    source: "paste",
    text: "I walked home. I walked home. The harbor stayed dark. The harbor stayed dark.",
  });

describe("style profile", () => {
  it("builds plain words from the measured sample", () => {
    const profile = buildProfileFromSamples([sample()]);
    const metrics = measureProse(sample().text);
    expect(profile.pov).toBe(metrics.pov);
    expect(profile.avgSentenceWords).toBe(Math.round(metrics.avgSentenceWords * 10) / 10);
    expect(profile.signatureWords).toEqual(expect.arrayContaining(["harbor", "walked"]));
    expect(profile.summary).toBe(describeProfile(profile));
    expect(profile.summary).toContain("first person");
    expect(profile.summary).toContain(`${profile.avgSentenceWords}`);
    expect(profile.enabled).toBe(true);
    expect(profile.tools.write).toBe(true);
  });

  it("keeps at most five samples", () => {
    let profile = buildProfileFromSamples([]);
    for (let i = 0; i < 5; i++) {
      profile = addStyleSample(profile, newStyleSample({
        title: `S${i}`,
        source: "paste",
        text: "I walked home. I walked home.",
      })).profile;
    }
    const sixth = addStyleSample(profile, newStyleSample({
      title: "S6",
      source: "chapter",
      text: "I walked home. I walked home.",
    }));
    expect(sixth.error).toMatch(/5 samples/);
    expect(sixth.profile.samples).toHaveLength(5);
  });

  it("rebuilds measurements when a sample is removed", () => {
    const first = sample();
    const second = newStyleSample({
      title: "Now",
      source: "paste",
      text: "I walk home. I walk home. I walk home now.",
    });
    const both = buildProfileFromSamples([first, second]);
    const left = removeStyleSample(both, second.id);
    expect(left.samples).toHaveLength(1);
    expect(left.tense).toBe(measureProse(first.text).tense);
  });

  it("keeps paragraph breaks, so paragraph length is not the whole sample", () => {
    const text = [
      "Alpha beta gamma delta.",
      "",
      "Epsilon zeta eta theta.",
      "",
      "Iota kappa lambda mu.",
      "",
      "Nu xi omicron pi.",
    ].join("\n");
    const stored = newStyleSample({ title: "Paras", source: "paste", text });
    expect(stored.text).toBe(text.trim());
    const profile = buildProfileFromSamples([stored]);
    expect(profile.avgParagraphWords).toBe(4);
    expect(measureProse(text).avgParagraphWords).toBe(4);
  });

  it("feeds a wide sentence-length spread into the brief", () => {
    const text =
      "Go. The harbor lights stayed on through the long wet evening while boats knocked. Stop. She counted every window twice before she trusted the dark street.";
    const profile = buildProfileFromSamples([
      newStyleSample({ title: "Mix", source: "paste", text }),
    ]);
    const brief = formatStyleBrief(profile);
    expect(brief).toContain("1, 13, 1, 11");
    expect(brief).toContain("Do not level every sentence");
    expect(brief).not.toContain("sentences sit around");
  });

  it("guides rhythm and tone without a reading-grade target or a word quota", () => {
    const profile = buildProfileFromSamples([sample()]);
    const brief = formatStyleBrief(profile);
    expect(brief).toContain("Sentence lengths in the sample, in order: 3, 3, 4, 4");
    expect(brief).toContain("steadier length");
    expect(brief).toContain("harbor");
    expect(brief).toMatch(/only where they fit naturally/i);
    expect(brief).toMatch(/never force/i);
    expect(brief).not.toMatch(/reading grade/i);
    expect(brief).not.toMatch(/TODO|lorem/i);
  });

  it("keeps a writer-edited summary and still prints the measured line", () => {
    const profile = buildProfileFromSamples([sample()]);
    profile.summary = "Keep the sentences short and salty.";
    profile.summaryEdited = true;
    const brief = formatStyleBrief(profile);
    expect(brief.startsWith("Keep the sentences short and salty.")).toBe(true);
    expect(brief).toContain("Sentence lengths in the sample, in order: 3, 3, 4, 4");
  });

  it("reports the passage's own counts, not a made-up score", () => {
    const profile = buildProfileFromSamples([sample()]);
    const passage = 'She said, "Go home now." She walked.';
    const report = scorePassage(passage, profile);
    const measured = measureProse(passage);
    expect(report.passage.wordCount).toBe(measured.wordCount);
    expect(report.passage.dialogueWords).toBe(measured.dialogueWords);
    expect(report.passage.avgSentenceWords).toBe(measured.avgSentenceWords);
    const lines = formatCloseness(report).join("\n");
    expect(lines).toContain(`measured ${Math.round(measured.avgSentenceWords * 10) / 10} words`);
    expect(lines).toContain(`measured ${measured.dialogueWords} of ${measured.wordCount} words`);
    expect(lines).toContain(`Words counted: ${measured.wordCount}`);
    expect(lines).not.toMatch(/closeness score|match score|% match/i);
  });

  it("round-trips through normalize and drops a sixth sample", () => {
    const profile = buildProfileFromSamples([sample()]);
    const raw = {
      ...profile,
      samples: [
        ...profile.samples,
        { id: "a", title: "A", text: "One two three four.", source: "paste" },
        { id: "b", title: "B", text: "One two three four.", source: "paste" },
        { id: "c", title: "C", text: "One two three four.", source: "paste" },
        { id: "d", title: "D", text: "One two three four.", source: "paste" },
        { id: "e", title: "E", text: "One two three four.", source: "paste" },
      ],
    };
    const back = normalizeStyleProfile(raw);
    expect(back?.samples).toHaveLength(5);
    expect(back?.pov).toBe(profile.pov);
    expect(normalizeStyleProfile(null)).toBeNull();
    expect(normalizeStyleProfile({ enabled: "yes" })?.enabled).toBe(false);
  });
});
