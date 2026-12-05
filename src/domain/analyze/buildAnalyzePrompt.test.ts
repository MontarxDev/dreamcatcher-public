import { describe, expect, it } from "vitest";
import {
  buildPassAPrompt,
  buildPassBPrompt,
  CHUNK_SCHEMA_ABBREV,
  CHUNK_SCHEMA_HINT,
  PASS_A_SYSTEM,
} from "@/domain/analyze/buildAnalyzePrompt";
import { DEFAULT_ANALYZE_SURFACES_DEEP } from "@/domain/analyze/types";

describe("buildAnalyzePrompt", () => {
  it("includes chunk and entity brief", () => {
    const { system, user } = buildPassAPrompt({
      depth: "deep",
      surfaces: DEFAULT_ANALYZE_SURFACES_DEEP,
      entityBrief: "Known entities:\n- Char: Ada",
      digestBrief: "Prior digest:\nAda arrives",
      chunkTitle: "Ch1",
      chunkText: "Ada walked into London.",
    });
    expect(system).toBe(PASS_A_SYSTEM);
    expect(user).toContain("Ada walked");
    expect(user).toContain("Known entities");
    expect(user).toContain("Return JSON only");
  });

  it("defaults to full CHUNK_SCHEMA_HINT (chunk 0 / repair path)", () => {
    const { user } = buildPassAPrompt({
      depth: "deep",
      surfaces: DEFAULT_ANALYZE_SURFACES_DEEP,
      entityBrief: "",
      digestBrief: "",
      chunkTitle: "Ch1",
      chunkText: "Ada walked.",
    });
    expect(user).toContain(CHUNK_SCHEMA_HINT);
    expect(user).not.toContain(CHUNK_SCHEMA_ABBREV);
  });

  it("uses abbreviated field roster on later chunks (schemaDetail: abbrev)", () => {
    const { user } = buildPassAPrompt({
      depth: "deep",
      surfaces: DEFAULT_ANALYZE_SURFACES_DEEP,
      entityBrief: "Known entities:\n- Char: Ada",
      digestBrief: "",
      chunkTitle: "Ch2",
      chunkText: "Bob left the castle.",
      schemaDetail: "abbrev",
    });
    expect(user).toContain(CHUNK_SCHEMA_ABBREV);
    expect(user).not.toContain('"characters": [{"name":""');
    expect(user.length).toBeLessThan(
      buildPassAPrompt({
        depth: "deep",
        surfaces: DEFAULT_ANALYZE_SURFACES_DEEP,
        entityBrief: "Known entities:\n- Char: Ada",
        digestBrief: "",
        chunkTitle: "Ch2",
        chunkText: "Bob left the castle.",
        schemaDetail: "full",
      }).user.length,
    );
  });

  it("pass B includes excerpts", () => {
    const { user } = buildPassBPrompt({
      entityBrief: "Known entities:",
      styleNotes: ["clipped"],
      excerptsBlock: "Excerpt 1:\nHello",
      surfaces: DEFAULT_ANALYZE_SURFACES_DEEP,
    });
    expect(user).toContain("clipped");
    expect(user).toContain("Excerpt 1");
  });
});
