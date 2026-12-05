import { describe, expect, it } from "vitest";
import { localAiStatusLine, shouldAutoStartLocalAi, type LocalAiStatus } from "./localAi";

const base: LocalAiStatus = {
  installed: true,
  running: false,
  baseUrl: null,
  pid: null,
  modelsDir: null,
  installDir: "/home/u/.local/share/DreamCatcher/local-ai/ollama",
  version: "v0.40.17",
  message: "",
};

describe("local AI status line", () => {
  it("says plainly that it stops when DreamCatcher closes", () => {
    expect(localAiStatusLine({ ...base, running: true, baseUrl: "http://127.0.0.1:40123" }, null)).toBe(
      "Local AI: running (stops when you close DreamCatcher)",
    );
    expect(localAiStatusLine(base, null)).toBe("Local AI: stopped");
    expect(localAiStatusLine({ ...base, installed: false }, null)).toBe(
      "Local AI: not installed in DreamCatcher",
    );
    expect(localAiStatusLine(base, "starting")).toBe("Local AI: starting…");
  });
});

describe("auto-start on launch", () => {
  const on = { installed: true, running: false, onlyWhileOpen: true, aiMode: "local" };
  it("starts when installed, setting on, and local AI is in use", () => {
    expect(shouldAutoStartLocalAi(on)).toBe(true);
    expect(shouldAutoStartLocalAi({ ...on, aiMode: "hybrid" })).toBe(true);
  });
  it("does not start when off, not installed, already running, or cloud-only", () => {
    expect(shouldAutoStartLocalAi({ ...on, onlyWhileOpen: false })).toBe(false);
    expect(shouldAutoStartLocalAi({ ...on, installed: false })).toBe(false);
    expect(shouldAutoStartLocalAi({ ...on, running: true })).toBe(false);
    expect(shouldAutoStartLocalAi({ ...on, aiMode: "cloud" })).toBe(false);
  });
});
