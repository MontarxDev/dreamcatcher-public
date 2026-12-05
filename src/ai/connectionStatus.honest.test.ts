import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { formatAiStatusLabel, isConnectedState, type ConnectivityState } from "@/ai/connectionStatus";

const MODES = ["local", "cloud", "hybrid"] as const;

describe("honest connectivity status (typed ConnectivityState)", () => {
  it("connected always equals isConnectedState(state), for every input", () => {
    for (const mode of MODES)
      for (const ollamaConnected of [true, false])
        for (const cloudKeyPresent of [true, false])
          for (const checking of [true, false]) {
            const s = formatAiStatusLabel({ mode, cloudProvider: "grok", ollamaConnected, cloudKeyPresent, checking });
            expect(s.connected).toBe(isConnectedState(s.state));
          }
  });

  it("a cloud key on file is never described as online, synced or connected", () => {
    for (const mode of MODES) {
      const s = formatAiStatusLabel({ mode, cloudProvider: "grok", ollamaConnected: false, cloudKeyPresent: true, allowCloudFallback: true });
      expect(s.state).toBe<ConnectivityState>("cloud-key");
      expect(`${s.pill} ${s.footer}`).not.toMatch(/\b(online|synced|connected)\b/i);
    }
  });

  it("offline is never labelled ready", () => {
    const s = formatAiStatusLabel({ mode: "local", cloudProvider: "grok", ollamaConnected: false, cloudKeyPresent: false });
    expect(s.state).toBe("offline");
    expect(s.pill).not.toMatch(/ready|connected|online/i);
  });

  it("components never hard-code a bare Online/Offline/Synced/Connected status label", () => {
    const root = join(process.cwd(), "src/components");
    const files: string[] = [];
    const walk = (d: string) => {
      for (const f of readdirSync(d)) {
        const p = join(d, f);
        if (statSync(p).isDirectory()) walk(p);
        else if (/\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f)) files.push(p);
      }
    };
    walk(root);
    const bare = /(["'`>])\s*(Online|Offline|Synced|Connected)\s*(["'`<])/;
    const hits = files.flatMap((f) =>
      readFileSync(f, "utf8")
        .split("\n")
        .map((line, i) => (bare.test(line) ? `${f.slice(process.cwd().length + 1)}:${i + 1}: ${line.trim()}` : null))
        .filter((x): x is string => !!x),
    );
    expect(hits, "derive status text from ConnectivityState in src/ai/connectionStatus.ts").toEqual([]);
  });
});
