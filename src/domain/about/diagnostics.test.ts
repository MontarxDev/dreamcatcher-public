import { describe, expect, it } from "vitest";
import { APP_VERSION } from "@/lib/appVersion";
import { browserOsLabel, diagnosticsText } from "@/domain/about/diagnostics";

describe("diagnostics text", () => {
  it("copies the version, the OS, and whether local AI is detected", () => {
    const text = diagnosticsText({
      version: APP_VERSION,
      os: "linux x86_64",
      localAi: "detected",
    });
    expect(text).toBe(
      `DreamCatcher ${APP_VERSION}\nOS: linux x86_64\nLocal AI: detected`,
    );
    expect(text.split("\n")).toHaveLength(3);
  });

  it("does not include manuscript text, paths, or secrets", () => {
    const text = diagnosticsText({
      version: "0.2.0",
      os: "Linux",
      localAi: "not detected",
    });
    expect(text).not.toMatch(/chapter|secret|api[_ ]?key|Bearer|sk-|~/i);
  });

  it("names the OS without the rest of the user agent", () => {
    expect(browserOsLabel("Mozilla/5.0 (X11; Linux x86_64)")).toBe("Linux");
    expect(browserOsLabel("something else")).toBe("unknown");
  });
});
