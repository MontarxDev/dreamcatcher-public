/**
 * Motion regression pass.
 *   DC_BASE=http://127.0.0.1:5173 node tests/e2e/motion.spec.mjs
 *
 * Uses playwright-core (already on the QA box, or /tmp/pw). No API keys.
 * Checks: dialogs / sidebar / toasts finish within the motion tokens,
 * nothing transitions width or height, reduced motion does not travel.
 */
import { createRequire } from "node:module";
import { existsSync } from "node:fs";

const require = createRequire(import.meta.url);
function loadPlaywright() {
  const candidates = [
    "playwright-core",
    "/usr/local/lib/node_modules/playwright-core",
    "/tmp/pw/node_modules/playwright-core",
  ];
  for (const id of candidates) {
    try {
      return require(id);
    } catch {
      /* try the next location */
    }
  }
  throw new Error("playwright-core not found (npm install --prefix /tmp/pw playwright-core)");
}

const { chromium } = loadPlaywright();
const BASE = process.env.DC_BASE || "http://127.0.0.1:5173";
const CHROME = [
  process.env.CHROME_PATH,
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
].find((p) => p && existsSync(p));

const TOKEN_MS = { fast: 150, enter: 180, base: 240, exit: 168, swap: 160 };
const fail = [];
const pass = [];
function check(name, ok, detail = "") {
  (ok ? pass : fail).push(detail ? `${name} — ${detail}` : name);
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
}

async function boot(page) {
  await page.goto(BASE, { waitUntil: "domcontentloaded" });
  await page.waitForFunction(
    () => window.__DC__?.useProjectStore && window.__DC__?.useSettingsStore,
    null,
    { timeout: 30000 },
  );
  await page.evaluate(async () => {
    const dc = window.__DC__;
    dc.useSettingsStore.getState().setHomeAmbient(false);
    dc.useSettingsStore.setState({ tutorialCompleted: true });
    const project = await dc.useProjectStore.getState().createProject("Motion pass");
    dc.useShellStore.getState().openEditor();
    return project.id;
  });
  await page.waitForSelector("[data-testid='editor-header']", { timeout: 15000 });
}

function scanSizeTransitions() {
  function maxDurationMs(dur) {
    return Math.max(
      0,
      ...String(dur)
        .split(",")
        .map((part) => {
          const n = Number.parseFloat(part);
          if (!Number.isFinite(n)) return 0;
          return part.includes("ms") ? n : n * 1000;
        }),
    );
  }
  const hits = [];
  for (const el of document.querySelectorAll("*")) {
    const style = getComputedStyle(el);
    const prop = style.transitionProperty || "";
    const dur = style.transitionDuration || "";
    // 0.01ms is the reduced-motion clamp (computes as 1e-05s). Initial
    // transition-property is "all", which is not an authored size animation.
    if (prop === "none" || prop === "" || maxDurationMs(dur) < 1) continue;
    const sizes = prop === "all" || /\b(width|height)\b/.test(prop);
    if (sizes) {
      const cls = typeof el.className === "string" ? el.className : "";
      hits.push(`${el.tagName}.${cls.slice(0, 80)} → ${prop} ${dur}`);
    }
  }
  return hits;
}

async function main() {
  const browser = await chromium.launch({
    executablePath: CHROME,
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await context.route("**/*", (route) => {
    const url = route.request().url();
    let host = "";
    try {
      host = new URL(url).host;
    } catch {
      /* ignore */
    }
    const local =
      /^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host) ||
      url.startsWith("data:") ||
      url.startsWith("blob:");
    if (!local) return route.abort();
    return route.continue();
  });
  const page = await context.newPage();
  const errors = [];
  page.on("pageerror", (err) => errors.push(String(err)));
  await boot(page);

  // Sidebar collapse snaps the manuscript width (no per-frame reflow).
  const samples = await page.evaluate(async () => {
    const main = document.querySelector("[data-testid='manuscript-main']");
    const widths = [];
    const start = performance.now();
    window.__DC__.useShellStore.getState().toggleLeftSidebar();
    while (performance.now() - start < 260) {
      widths.push(Math.round(main.getBoundingClientRect().width));
      await new Promise((r) => requestAnimationFrame(r));
    }
    return widths;
  });
  const unique = [...new Set(samples)];
  check(
    "sidebar collapse does not animate manuscript width",
    unique.length <= 2,
    `distinct widths ${unique.join(",")}`,
  );
  const asideMotion = await page.evaluate(() => {
    const style = getComputedStyle(document.querySelector("[data-testid='left-sidebar-aside']"));
    return { prop: style.transitionProperty, dur: style.transitionDuration };
  });
  const asideAnimatesSize =
    asideMotion.dur !== "0s" &&
    (asideMotion.prop === "all" || /\bwidth\b/.test(asideMotion.prop));
  check(
    "sidebar aside does not transition width",
    !asideAnimatesSize,
    `${asideMotion.prop} ${asideMotion.dur}`,
  );

  // Dialog enter uses the token duration (computed style, so a finished animation still counts).
  await page.evaluate(() => window.__DC__.useSettingsStore.getState().openTo("appearance"));
  await page.waitForSelector("[data-testid='dc-overlay-panel']");
  const dialogAnim = await page.evaluate(() => {
    const panel = document.querySelector("[data-testid='dc-overlay-panel']");
    const style = getComputedStyle(panel);
    return { name: style.animationName, dur: style.animationDuration };
  });
  const dialogMs = Number.parseFloat(dialogAnim.dur) * (String(dialogAnim.dur).endsWith("ms") ? 1 : 1000);
  check(
    "settings dialog animation is within the base token",
    dialogAnim.name.includes("dc-dialog") && dialogMs > 0 && dialogMs <= TOKEN_MS.base + 20,
    `${dialogAnim.name} ${dialogAnim.dur}`,
  );

  const sizeHits = await page.evaluate(scanSizeTransitions);
  check("no mounted element transitions width or height", sizeHits.length === 0, sizeHits.slice(0, 4).join(" | "));

  await page.evaluate(() => window.__DC__.useSettingsStore.getState().setOpen(false));
  await page.waitForSelector("[data-testid='dc-overlay-panel']", { state: "detached" });

  const toastInfo = await page.evaluate(async () => {
    window.__DC__.toast("Motion check");
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const toast = document.querySelector(".dc-toast-in");
    if (!toast) return { name: "", dur: "" };
    const style = getComputedStyle(toast);
    return { name: style.animationName, dur: style.animationDuration };
  });
  const toastMs = Number.parseFloat(toastInfo.dur) * (toastInfo.dur.endsWith("ms") ? 1 : 1000);
  check(
    "toast uses the base motion token",
    toastInfo.name.includes("dc-toast") && toastMs > 0 && toastMs <= TOKEN_MS.base + 20,
    `${toastInfo.name} ${toastInfo.dur}`,
  );

  // Word count stays put during a burst, then settles after typing pauses.
  const editor = page.locator(".ProseMirror");
  await editor.click();
  const beforeType = await page.locator("[data-testid='word-count']").innerText();
  await editor.pressSequentially("hello world", { delay: 15 });
  const midType = await page.locator("[data-testid='word-count']").innerText();
  await page.waitForTimeout(750);
  const afterType = await page.locator("[data-testid='word-count']").innerText();
  check(
    "word count ignores a keystroke until typing pauses",
    midType === beforeType && afterType.includes("2") && afterType !== beforeType,
    JSON.stringify({ beforeType, midType, afterType }),
  );

  await page.evaluate(() => window.__DC__.useSettingsStore.getState().setOpen(false));
  check("page errors", errors.length === 0, errors.slice(0, 3).join(" | "));

  await context.close();

  // Reduced motion: dialog does not travel.
  const reduced = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    reducedMotion: "reduce",
  });
  await reduced.route("**/*", (route) => {
    const url = route.request().url();
    let host = "";
    try {
      host = new URL(url).host;
    } catch {
      /* ignore */
    }
    const local =
      /^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host) ||
      url.startsWith("data:") ||
      url.startsWith("blob:");
    if (!local) return route.abort();
    return route.continue();
  });
  const rpage = await reduced.newPage();
  await boot(rpage);
  await rpage.evaluate(() => window.__DC__.useSettingsStore.getState().openTo("voice"));
  await rpage.waitForSelector("[data-testid='dc-overlay-panel']");
  const travel = await rpage.evaluate(async () => {
    const panel = document.querySelector("[data-testid='dc-overlay-panel']");
    const a = panel.getBoundingClientRect();
    const anim = getComputedStyle(panel).animationName;
    await new Promise((r) => setTimeout(r, 120));
    const b = panel.getBoundingClientRect();
    const dx = Math.abs(a.x - b.x) + Math.abs(a.y - b.y) + Math.abs(a.width - b.width);
    const meter = [];
    for (const el of document.querySelectorAll("*")) {
      const style = getComputedStyle(el);
      const prop = style.transitionProperty || "";
      const dur = style.transitionDuration || "";
      const ms = Math.max(
        0,
        ...String(dur)
          .split(",")
          .map((part) => {
            const n = Number.parseFloat(part);
            if (!Number.isFinite(n)) return 0;
            return part.includes("ms") ? n : n * 1000;
          }),
      );
      if (ms < 1 || prop === "none" || prop === "") continue;
      if (prop === "all" || /\b(width|height)\b/.test(prop)) {
        const cls = typeof el.className === "string" ? el.className : "";
        meter.push(`${el.tagName}.${cls.slice(0, 100)} → ${prop} ${dur}`);
      }
    }
    return { dx, anim, meter };
  });
  check("reduced motion dialog does not travel", travel.dx < 0.5, `dx ${travel.dx} anim ${travel.anim}`);
  check(
    "reduced motion has no width/height transitions",
    travel.meter.length === 0,
    travel.meter.slice(0, 6).join(" | "),
  );

  await browser.close();
  console.log(`\n${pass.length} passed, ${fail.length} failed`);
  if (fail.length) {
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
