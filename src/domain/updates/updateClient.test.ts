import { describe, expect, it } from "vitest";
import { isReleasePage } from "@/domain/updates/updateClient";

describe("release page links", () => {
  it("allows the release page and refuses a download", () => {
    expect(
      isReleasePage("https://github.com/MontarxDev/DreamCatcher-releases/releases/tag/v0.3.0"),
    ).toBe(true);
    expect(
      isReleasePage(
        "https://github.com/MontarxDev/DreamCatcher-releases/releases/download/v0.3.0/DreamCatcher.AppImage",
      ),
    ).toBe(false);
    expect(isReleasePage("https://example.com/releases/tag/v0.3.0")).toBe(false);
  });
});
