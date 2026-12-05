#!/usr/bin/env node
/**
 * Guard the production bundle. Run after `vite build` (the AppImage job does).
 * Budgets sit under the measured baseline (entry 2,165,008 bytes, plus the
 * non-SIMD ONNX wasm). Raise one only with a new before/after measurement.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const dist = new URL("../dist/", import.meta.url);
const html = readFileSync(new URL("index.html", dist), "utf8");
const entryName = html.match(/assets\/(index-[^"]+\.js)/)?.[1];
if (!entryName) {
  console.error("bundle budget: dist/index.html has no entry script");
  process.exit(1);
}

const entry = statSync(new URL(`assets/${entryName}`, dist)).size;
const ENTRY_BUDGET = 1_750_000;
if (entry > ENTRY_BUDGET) {
  console.error(`bundle budget: entry ${entryName} is ${entry} bytes (limit ${ENTRY_BUDGET})`);
  process.exit(1);
}

const maps = [];
function walk(dir) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    const info = statSync(path);
    if (info.isDirectory()) walk(path);
    else if (name.endsWith(".map")) maps.push(path);
  }
}
walk(dist.pathname);
if (maps.length > 0) {
  console.error(`bundle budget: source maps shipped: ${maps.join(", ")}`);
  process.exit(1);
}

const plainWasm = join(dist.pathname, "ort/ort-wasm.wasm");
try {
  statSync(plainWasm);
  console.error("bundle budget: non-SIMD ort-wasm.wasm is still in dist");
  process.exit(1);
} catch {
  // Absent, which is what we want.
}

const entryText = readFileSync(new URL(`assets/${entryName}`, dist), "utf8");
if (entryText.includes("aardvark/SM") || entryText.includes("Hunspell/M")) {
  console.error("bundle budget: the spellcheck dictionary is inside the entry chunk");
  process.exit(1);
}

console.log(`bundle budget ok: entry ${entry} bytes`);
