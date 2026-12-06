import { afterEach, describe, expect, it } from "vitest";
import { isTauri } from "@/lib/tauri";

describe("isTauri", () => {
  const originalWindow = globalThis.window;

  afterEach(() => {
    globalThis.window = originalWindow;
  });

  it("is false when window is undefined", () => {
    // @ts-expect-error -- simulating non-browser runtime
    globalThis.window = undefined;
    expect(isTauri()).toBe(false);
  });

  it("is false without __TAURI_INTERNALS__", () => {
    // @ts-expect-error -- minimal window stub
    globalThis.window = {};
    expect(isTauri()).toBe(false);
  });

  it("is true when __TAURI_INTERNALS__ is present", () => {
    // @ts-expect-error -- minimal window stub
    globalThis.window = { __TAURI_INTERNALS__: {} };
    expect(isTauri()).toBe(true);
  });
});
