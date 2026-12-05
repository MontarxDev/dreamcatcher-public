import { describe, expect, it } from "vitest";
import { CONTINUITY_SYSTEM, buildContinuityPrompt } from "@/domain/tools/buildContinuityPrompt";

describe("Continuity Coach: no style/time-of-day false flags (journey: 'daytime lamp vs Daily dusk lighting')", () => {
  it("tells the model style/mood notes are not facts and time-of-day needs two explicit statements", () => {
    expect(CONTINUITY_SYSTEM).toMatch(/EXPLICITLY states/);
    expect(CONTINUITY_SYSTEM).toMatch(/dusk lighting/);
    expect(CONTINUITY_SYSTEM).toMatch(/never flag a scene for not matching them/i);
    expect(CONTINUITY_SYSTEM).toMatch(/lamp lit vs unlit/);
    expect(CONTINUITY_SYSTEM).toMatch(/Do not report subjective style or voice differences/);
    expect(CONTINUITY_SYSTEM).toMatch(/"Author asks" as a question/);
  });

  it("keeps the required section headings and the clean-lead rule", () => {
    for (const h of ["## Contradictions", "## Continuity flags", "## Open questions", "## Author asks"]) {
      expect(CONTINUITY_SYSTEM).toContain(h);
    }
    expect(CONTINUITY_SYSTEM).toContain('Lead with "No continuity issues found."');
    expect(buildContinuityPrompt("The lamp is unlit by day.", { hasBibleHint: true })).toContain("unlit by day");
  });
});
