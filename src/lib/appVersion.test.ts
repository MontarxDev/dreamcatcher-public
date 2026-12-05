import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { APP_VERSION } from "./appVersion";

describe("APP_VERSION", () => {
  it("matches package.json, tauri.conf.json and Cargo.toml", () => {
    const tauri = JSON.parse(readFileSync("src-tauri/tauri.conf.json", "utf8"));
    const cargo = readFileSync("src-tauri/Cargo.toml", "utf8");
    const m = /^version\s*=\s*"([^"]+)"/m.exec(cargo);
    expect(APP_VERSION).toMatch(/^\d+\.\d+\.\d+/);
    expect(tauri.version).toBe(APP_VERSION);
    if (m) expect(m[1]).toBe(APP_VERSION);
  });
});
