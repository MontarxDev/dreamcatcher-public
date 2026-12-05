// Edge smoke: selection tools, submenus, and toolbar menus stay on screen.
// Env: DC_URL or DC_BASE (Vite dev server). DC_PROD_PORT is not used — this
// drives the dev server, not vite preview. Screenshots land in DC_SHOT_DIR.
// Native context menu: the app does not preventDefault contextmenu (see
// SelectionMenuTriggers). Headless Chromium does not show a second menu on
// top of ours; WebKitGTK was not launched (AppImage stays closed).
import fs from "fs";
import { chromium } from "playwright-core";

const BASE = process.env.DC_URL || process.env.DC_BASE || "http://127.0.0.1:5173";
const OUT =
  process.env.DC_SHOT_DIR ||
  "/home/davis/.grok/worktrees/dreamcatcher-handoff-run/screenshots";
fs.mkdirSync(OUT, { recursive: true });

const CHROME = [
  process.env.DC_CHROME,
  "/usr/bin/google-chrome",
  "/home/davis/.cache/ms-playwright/chromium-1234/chrome-linux64/chrome",
].find((p) => p && fs.existsSync(p));
if (!CHROME) {
  console.error("No Chrome binary");
  process.exit(1);
}

const VPS = (process.env.DC_VPS || "1280x800,1024x640,800x600,1280x500")
  .split(",")
  .map((s) => {
    const [width, height] = s.split("x").map(Number);
    return { width, height };
  });
const THEMES = (process.env.DC_THEMES || "blossom,lavender-fog,midnight-ink").split(",");
const MARGIN = 4;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = [];
const pageErrors = [];

const LONG = Array.from(
  { length: 48 },
  (_, i) =>
    `<p>Paragraph ${i + 1}: Tina Marlow dragged the bolt-box across the gravel toward Lake Eufaula while Dell Pruitt watched from the rusted crane cab.</p>`,
).join("");

function rec(row) {
  results.push(row);
  const tag = row.ok ? "PASS" : "FAIL";
  if (!row.ok) console.log(`${tag} ${row.id} :: ${(row.problems || []).join(" | ").slice(0, 400)}`);
}

const browser = await chromium.launch({
  executablePath: CHROME,
  headless: true,
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
});
const context = await browser.newContext({ viewport: VPS[0] });
await context.route("**/*", (route) => {
  const u = route.request().url();
  if (/:11434\//.test(u)) return route.abort("connectionrefused");
  if (!/^https?:\/\/(127\.0\.0\.1|localhost)/.test(u) && !/^(data|blob):/.test(u)) return route.abort();
  return route.continue();
});
const page = await context.newPage();
page.on("pageerror", (e) => pageErrors.push(String(e)));

await page.goto(BASE + "/", { waitUntil: "domcontentloaded" });
await page.evaluate(() => {
  localStorage.clear();
  sessionStorage.clear();
});
await page.reload({ waitUntil: "domcontentloaded" });
await page.waitForFunction(() => window.__DC__?.useProjectStore && window.__DC__?.useBibleStore, null, {
  timeout: 30000,
});
await sleep(600);
await page.evaluate(async (html) => {
  const DC = window.__DC__;
  const P = () => DC.useProjectStore.getState();
  const project = await P().createProject("Edge Menus — Lake Eufaula");
  await P().openProject(project.id);
  let docs = P().documents.filter((d) => d.kind === "document" && !d.deletedAt);
  while (docs.length < 2) {
    await P().createDocument("Untitled", "document");
    docs = P().documents.filter((d) => d.kind === "document" && !d.deletedAt);
  }
  await P().renameDocument(docs[0].id, "Chapter 1 — The Burn Pile");
  await P().persistDocumentBody(docs[0].id, html);
  await P().renameDocument(docs[1].id, "Chapter 2 — Short");
  await P().persistDocumentBody(docs[1].id, "<p>Short chapter with Tina Marlow.</p>");
  await P().selectDocument(docs[0].id);
  DC.useShellStore.getState().openEditor();
  DC.useShellStore.getState().setLeftSidebarCollapsed(false);
  DC.useShellStore.getState().setRightSidebarCollapsed(false);
  DC.useShellStore.getState().setRightSidebarTab("history");
  DC.useShellStore.getState().setFocusMode(false);
}, LONG);
await page.waitForSelector(".ProseMirror", { timeout: 15000 });
await sleep(500);

async function shot(name) {
  const file = `${OUT}/${name.replace(/[^\w.-]+/g, "_").slice(0, 140)}.png`;
  await page.screenshot({ path: file });
  return file;
}

const MEASURE = (sel) => {
  const M = 4;
  const els = [...document.querySelectorAll(sel)].filter((e) => e.getClientRects().length);
  const el = els[els.length - 1];
  if (!el) return { missing: true, problems: ["missing"] };
  const r = el.getBoundingClientRect();
  const problems = [];
  if (r.left < M - 0.5 || r.top < M - 0.5 || r.right > innerWidth - M + 0.5 || r.bottom > innerHeight - M + 0.5) {
    problems.push(
      `box ${Math.round(r.left)},${Math.round(r.top)}-${Math.round(r.right)},${Math.round(r.bottom)} outside ${innerWidth}x${innerHeight} margin ${M}`,
    );
  }
  const cs = getComputedStyle(el);
  if (r.height > innerHeight - 2 * M + 1 && !/(auto|scroll)/.test(cs.overflowY)) {
    problems.push("taller than the viewport without an internal scroll");
  }
  let node = el.parentElement;
  while (node && node !== document.body) {
    const s = getComputedStyle(node);
    if (/(hidden|clip)/.test(s.overflow + s.overflowY + s.overflowX)) {
      const cr = node.getBoundingClientRect();
      if (r.left < cr.left - 1 || r.top < cr.top - 1 || r.right > cr.right + 1 || r.bottom > cr.bottom + 1) {
        problems.push(`clipped by overflow:hidden ${node.tagName}.${String(node.className).slice(0, 40)}`);
        break;
      }
    }
    node = node.parentElement;
  }
  const reveal = (item) => {
    let e = item.parentElement;
    while (e && e !== document.body) {
      const s = getComputedStyle(e);
      if (/(auto|scroll)/.test(s.overflowY) && e.scrollHeight > e.clientHeight + 2) {
        const er = e.getBoundingClientRect();
        const ir = item.getBoundingClientRect();
        if (ir.top < er.top + 1) e.scrollTop -= er.top + 1 - ir.top;
        else if (ir.bottom > er.bottom - 1) e.scrollTop += ir.bottom - (er.bottom - 1);
      }
      e = e.parentElement;
    }
  };
  const items = [...el.querySelectorAll("button, [role=menuitem], a[href]")].filter((b) => {
    const st = getComputedStyle(b);
    return b.getClientRects().length && st.visibility !== "hidden" && st.display !== "none";
  });
  const hidden = [];
  for (const b of items) {
    reveal(b);
    const br = b.getBoundingClientRect();
    if (br.width < 2 || br.height < 2) {
      hidden.push((b.innerText || b.getAttribute("aria-label") || "item").trim().slice(0, 24) + " (zero box)");
      continue;
    }
    const disabled = b.disabled || b.getAttribute("aria-disabled") === "true";
    if (disabled) {
      const mr = el.getBoundingClientRect();
      const inside =
        br.top >= mr.top - 1 &&
        br.bottom <= mr.bottom + 1 &&
        br.left >= M - 1 &&
        br.right <= innerWidth - M + 1 &&
        br.top >= M - 1;
      if (!inside) hidden.push((b.innerText || "item").trim().slice(0, 24) + " (disabled, clipped)");
      continue;
    }
    const cx = br.left + br.width / 2;
    const cy = br.top + br.height / 2;
    if (cx < M - 0.5 || cy < M - 0.5 || cx > innerWidth - M + 0.5 || cy > innerHeight - M + 0.5) {
      hidden.push((b.innerText || "item").trim().slice(0, 24) + " (off screen)");
      continue;
    }
    const hit = document.elementFromPoint(cx, cy);
    if (!hit || !(hit === b || b.contains(hit))) {
      hidden.push(
        (b.innerText || b.getAttribute("aria-label") || "item").trim().slice(0, 24) +
          ` (covered by ${hit.tagName}.${String(hit.className || "").slice(0, 24)})`,
      );
    }
  }
  if (hidden.length) problems.push(`${hidden.length}/${items.length} items not clickable: ${hidden.slice(0, 6).join(", ")}`);
  const last = items[items.length - 1];
  return {
    problems,
    items: items.length,
    side: el.dataset.side || "",
    rect: { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom) },
    last: last ? (last.innerText || last.getAttribute("aria-label") || "").trim().slice(0, 40) : "",
  };
};

async function closeAll() {
  for (let i = 0; i < 3; i++) {
    await page.keyboard.press("Escape");
    await sleep(40);
  }
  await page.evaluate(async () => {
    const s = window.__DC__.useShellStore.getState();
    s.setOpenTool(null);
    try {
      const m = await import("/src/stores/analyzeStore.ts");
      m.useAnalyzeStore.getState().closePanel?.();
    } catch {
      /* ignore */
    }
    try {
      const t = await import("/src/stores/toastStore.ts");
      t.useToastStore.setState({ toasts: [] });
    } catch {
      /* ignore */
    }
    const ed = (await import("/src/lib/editorRegistry.ts")).getActiveEditor();
    if (ed && !ed.isDestroyed) {
      ed.commands.setTextSelection(1);
      ed.commands.focus();
    }
  });
  await sleep(80);
}

async function theme(id) {
  await page.evaluate((id) => window.__DC__.useSettingsStore.getState().setThemeId(id), id);
  await sleep(80);
}

async function words(scroll) {
  return page.evaluate((scroll) => {
    const pm = document.querySelector(".ProseMirror");
    const frame = pm?.closest(".dc-prose-frame") || pm?.parentElement;
    if (!pm || !frame) return null;
    if (scroll === "top") frame.scrollTop = 0;
    else if (scroll === "bottom") frame.scrollTop = frame.scrollHeight;
    const C = frame.getBoundingClientRect();
    const words = [];
    const walker = document.createTreeWalker(pm, NodeFilter.SHOW_TEXT);
    let n;
    while ((n = walker.nextNode())) {
      const re = /[A-Za-z][A-Za-z']{2,}/g;
      let m;
      while ((m = re.exec(n.data))) {
        const rg = document.createRange();
        rg.setStart(n, m.index);
        rg.setEnd(n, m.index + m[0].length);
        const rs = rg.getClientRects();
        if (rs.length !== 1) continue;
        const r = rs[0];
        if (r.top >= C.top + 2 && r.bottom <= C.bottom - 2 && r.left >= C.left && r.right <= C.right && r.width > 4) {
          words.push({
            w: m[0],
            x: r.left + r.width / 2,
            y: r.top + r.height / 2,
            l: r.left,
            r: r.right,
            t: r.top,
            b: r.bottom,
          });
        }
      }
    }
    if (!words.length) return null;
    const minT = Math.min(...words.map((w) => w.t));
    const maxB = Math.max(...words.map((w) => w.b));
    const top = words.filter((w) => Math.abs(w.t - minT) < 4);
    const bot = words.filter((w) => Math.abs(w.b - maxB) < 4);
    const midY = (minT + maxB) / 2;
    const midWord = words.reduce((a, b) => (Math.abs(b.y - midY) < Math.abs(a.y - midY) ? b : a));
    const mid = words.filter((w) => Math.abs(w.y - midWord.y) < 4);
    const pick = (arr, f) => arr.reduce((a, b) => (f(b) < f(a) ? b : a));
    const center = (arr) =>
      arr.reduce((a, b) =>
        Math.abs(b.x - (C.left + C.right) / 2) < Math.abs(a.x - (C.left + C.right) / 2) ? b : a,
      );
    const withAlt = (w) => {
      const up = w.y > (C.top + C.bottom) / 2;
      const cands = words.filter((x) => (up ? x.b <= w.t + 1 : x.t >= w.b - 1));
      if (!cands.length) return w;
      const lineY = up ? Math.max(...cands.map((x) => x.y)) : Math.min(...cands.map((x) => x.y));
      const line = cands.filter((x) => Math.abs(x.y - lineY) < 4);
      w.alt = up ? pick(line, (x) => x.l) : pick(line, (x) => -x.r);
      return w;
    };
    const named = {
      "page-tl": withAlt(pick(top, (w) => w.l)),
      "page-tr": withAlt(pick(top, (w) => -w.r)),
      "page-bl": withAlt(pick(bot, (w) => w.l)),
      "page-br": withAlt(pick(bot, (w) => -w.r)),
      "edge-left": withAlt(pick(mid, (w) => w.l)),
      "edge-right": withAlt(pick(mid, (w) => -w.r)),
      "first-line": withAlt({ ...center(top) }),
      "last-line": withAlt({ ...center(bot) }),
      "beside-sidebar": withAlt(pick(mid, (w) => w.l)),
      "beside-history": withAlt(pick(mid, (w) => -w.r)),
    };
    return { named, frame: { l: C.left, t: C.top, r: C.right, b: C.bottom } };
  }, scroll);
}

async function rightClick(w) {
  await page.mouse.click(w.x, w.y, { button: "right" });
}

async function dragSelect(w) {
  const a = w.alt;
  const up = a ? a.y < w.y : true;
  const x1 = up ? w.r - 1 : w.l + 1;
  const y1 = w.y;
  const x2 = a ? (up ? a.l + 1 : a.r - 1) : w.x;
  const y2 = a ? a.y : w.y - 18;
  await page.mouse.move(x1, y1);
  await page.mouse.down();
  await page.mouse.move(x2, y2, { steps: 6 });
  await page.mouse.up();
}

async function checkOpen(id, selector, { escape = true } = {}) {
  await sleep(180);
  const m = await page.evaluate(MEASURE, selector);
  const problems = [...(m.problems || [])];
  if (m.missing) problems.push(`${selector} did not open`);
  let shotPath = null;
  if (problems.length) shotPath = await shot(id);
  let closed = true;
  if (escape && !m.missing) {
    await page.keyboard.press("Escape");
    await sleep(140);
    const left = await page.locator(selector).count();
    closed = left === 0;
    if (!closed) problems.push("Escape did not close the menu");
  }
  const row = { id, ok: problems.length === 0, problems, rect: m.rect, items: m.items, last: m.last, side: m.side };
  if (!row.ok) row.shot = shotPath || (await shot(id));
  rec(row);
  if (!closed) await closeAll();
  return row.ok;
}

const ITEM_EFFECT = {
  Comment: async () => page.evaluate(() => window.__DC__.useShellStore.getState().rightSidebarTab === "chat"),
  Describe: async () => (await page.locator("[data-spark-panel]").count()) > 0,
  Brainstorm: async () => (await page.locator("[data-spark-panel]").count()) > 0,
  Expand: async () => (await page.locator("[data-spark-panel]").count()) > 0,
  Rewrite: async () => (await page.locator("[data-rewrite-panel]").count()) > 0,
  "Quick Edit": async () => page.evaluate(() => window.__DC__.useShellStore.getState().openTool === "more" || window.__DC__.useShellStore.getState().openTool === "quickEdit"),
  Visualize: async () => page.evaluate(() => window.__DC__.useShellStore.getState().openTool === "visualize"),
  Feedback: async () => page.evaluate(() => window.__DC__.useShellStore.getState().openTool === "feedback"),
  Analyze: async () =>
    page.evaluate(async () => {
      const m = await import("/src/stores/analyzeStore.ts");
      return !!m.useAnalyzeStore.getState().panelOpen;
    }),
  "Related Words": async () =>
    page.evaluate(() =>
      /offline|Settings → AI|Ollama|AI is|failed|error/i.test(
        [...document.querySelectorAll("[role=status],[role=alert]")].map((e) => e.innerText).join(" "),
      ),
    ),
  Continuity: async () =>
    page.evaluate(() =>
      /offline|Settings → AI|Ollama|AI is|Continuity/i.test(
        [...document.querySelectorAll("[role=status],[role=alert]")].map((e) => e.innerText).join(" "),
      ),
    ),
};

async function exercise(id, openFn) {
  await openFn();
  await sleep(200);
  const tb = page.locator("[data-selection-mode]");
  if (!(await tb.count())) {
    const row = { id, ok: false, problems: ["toolbar did not open for item checks"] };
    row.shot = await shot(id);
    rec(row);
    return;
  }
  const more = tb.locator("button[aria-haspopup='menu']");
  if (await more.count()) {
    await more.first().click();
    await sleep(120);
  }
  const labels = (await tb.locator("button").allInnerTexts()).map((t) => t.replace(/\s+/g, " ").trim()).filter(Boolean);
  const subLabels = (await page.locator("[data-submenu='selection-more'] button").allInnerTexts()).map((t) => t.trim());
  const all = [...labels.filter((l) => l !== "More"), ...subLabels];
  await closeAll();
  const problems = [];
  for (const label of all) {
    if (!ITEM_EFFECT[label]) {
      problems.push(`unknown item ${label}`);
      continue;
    }
    await openFn();
    await sleep(180);
    let btn = page.locator("[data-selection-mode]").getByRole("button", { name: label, exact: true });
    if (!(await btn.count())) {
      const moreBtn = page.locator("[data-selection-mode] button[aria-haspopup='menu']");
      if (await moreBtn.count()) await moreBtn.click();
      await sleep(100);
      btn = page.locator("[data-submenu='selection-more']").getByRole("button", { name: label, exact: true });
    }
    const box = await btn.first().boundingBox().catch(() => null);
    if (!box) {
      problems.push(`${label}: not visible`);
      await closeAll();
      continue;
    }
    const hit = await page.evaluate(({ x, y }) => {
      const el = document.elementFromPoint(x, y);
      return el ? el.closest("button")?.innerText?.trim() : "";
    }, { x: box.x + box.width / 2, y: box.y + box.height / 2 });
    if (!hit || !hit.includes(label)) problems.push(`${label}: elementFromPoint missed (${hit})`);
    try {
      await btn.first().click({ timeout: 2000 });
    } catch (e) {
      problems.push(`${label}: click failed`);
      await closeAll();
      continue;
    }
    await sleep(280);
    if (!(await ITEM_EFFECT[label]())) {
      const extra = await page.evaluate(() => window.__DC__.useShellStore.getState().openTool);
      problems.push(`${label}: no effect (openTool=${extra})`);
    }
    for (const sel of ["[data-spark-panel]", "[data-rewrite-panel]", ".dc-anchored-menu"]) {
      if (await page.locator(sel).count()) {
        const m = await page.evaluate(MEASURE, sel);
        if (m.problems?.length) problems.push(`${label} panel: ${m.problems.join("; ")}`);
      }
    }
    await closeAll();
  }
  const row = { id, ok: !problems.length, problems, items: all };
  if (!row.ok) row.shot = await shot(id);
  rec(row);
}

async function keyboard(id, w) {
  const problems = [];
  await page.mouse.click(w.x, w.y);
  await sleep(80);
  await page.keyboard.press("Shift+F10");
  await sleep(220);
  const st = await page.evaluate(() => {
    const tb = document.querySelector("[data-selection-mode]");
    return {
      open: !!tb,
      focusIn: !!tb && tb.contains(document.activeElement),
      label: document.activeElement?.innerText?.replace(/\s+/g, " ").trim() || "",
    };
  });
  if (!st.open) problems.push("Shift+F10 did not open the tools");
  else {
    if (!st.focusIn) problems.push("Shift+F10 did not move focus into the menu");
    const m = await page.evaluate(MEASURE, "[data-selection-mode]");
    if (m.problems?.length) problems.push(m.problems.join("; "));
    await page.keyboard.press("ArrowRight");
    await sleep(60);
    const next = await page.evaluate(() => document.activeElement?.innerText?.replace(/\s+/g, " ").trim() || "");
    if (!next || next === st.label) problems.push(`ArrowRight did not move (${st.label} -> ${next})`);
    await page.keyboard.press("ArrowLeft");
    await sleep(40);
    await page.keyboard.press("Escape");
    await sleep(150);
    const after = await page.evaluate(() => ({
      open: !!document.querySelector("[data-selection-mode]"),
      editor: !!document.activeElement?.closest?.(".ProseMirror"),
    }));
    if (after.open) problems.push("Escape did not close");
    if (!after.editor) problems.push("Escape did not return focus to the editor");
    await page.keyboard.press("Shift+F10");
    await sleep(200);
    await page.keyboard.press("Enter");
    await sleep(250);
    const chat = await page.evaluate(() => window.__DC__.useShellStore.getState().rightSidebarTab === "chat");
    if (!chat) problems.push("Enter did not activate the focused item");
  }
  const row = { id, ok: !problems.length, problems };
  if (!row.ok) row.shot = await shot(id);
  rec(row);
  await closeAll();
  await page.evaluate(() => window.__DC__.useShellStore.getState().setRightSidebarTab("history"));
}

const TOOLBAR = [
  { id: "write", open: () => page.getByRole("button", { name: "Write options", exact: true }).click() },
  { id: "rewrite", open: () => page.getByRole("button", { name: "Rewrite options", exact: true }).click() },
  { id: "describe", open: () => page.getByRole("button", { name: "Describe options", exact: true }).click() },
  {
    id: "brainstorm",
    open: async () => {
      const btn = page.getByRole("button", { name: "Brainstorm" });
      if (await btn.isDisabled()) {
        await page.evaluate(() => window.__DC__.useShellStore.getState().setOpenTool("brainstorm"));
      } else {
        await btn.click();
      }
    },
  },
  { id: "more", open: () => page.getByRole("button", { name: "More Tools" }).click() },
];

for (const vp of VPS) {
  await page.setViewportSize(vp);
  await sleep(200);
  const vps = `${vp.width}x${vp.height}`;
  for (const [ti, th] of THEMES.entries()) {
    await closeAll();
    await theme(th);
    await page.evaluate(() => {
      const s = window.__DC__.useShellStore.getState();
      s.setLeftSidebarCollapsed(false);
      s.setRightSidebarCollapsed(false);
      s.setRightSidebarTab("history");
      s.setFocusMode(false);
    });
    const top = await words("top");
    const bot = await words("bottom");
    if (!top || !bot) {
      rec({ id: `${vps}/${th}/words`, ok: false, problems: ["no visible words"] });
      continue;
    }
    const positions = [
      ["first-line", top, "first-line"],
      ["page-tl", top, "page-tl"],
      ["page-tr", top, "page-tr"],
      ["edge-left", top, "edge-left"],
      ["edge-right", top, "edge-right"],
      ["beside-sidebar", top, "beside-sidebar"],
      ["beside-history", top, "beside-history"],
      ["page-bl", bot, "page-bl"],
      ["page-br", bot, "page-br"],
      ["last-line", bot, "last-line"],
    ];
    for (const [name, bag, key] of positions) {
      const w = bag.named[key];
      await closeAll();
      if (bag === bot) await words("bottom");
      else await words("top");
      await rightClick(w);
      await checkOpen(`${vps}/${th}/${name}/right-click`, "[data-selection-mode]");
      if (/page-|first-line|last-line/.test(name)) {
        await closeAll();
        if (bag === bot) await words("bottom");
        else await words("top");
        await dragSelect(w);
        await sleep(160);
        const opened = await page.locator("[data-selection-mode]").count();
        if (!opened) {
          const row = { id: `${vps}/${th}/${name}/drag`, ok: false, problems: ["drag-select did not open the tools"] };
          row.shot = await shot(row.id);
          rec(row);
        } else {
          const more = page.locator("[data-selection-mode] button[aria-haspopup='menu']");
          if (await more.count()) {
            await more.click();
            await sleep(120);
            await checkOpen(`${vps}/${th}/${name}/drag-submenu`, "[data-submenu='selection-more']", { escape: false });
          }
          await checkOpen(`${vps}/${th}/${name}/drag`, "[data-selection-mode]");
        }
      }
    }
    if (ti === 0) {
      await closeAll();
      await words("bottom");
      await keyboard(`${vps}/${th}/page-br/keyboard`, bot.named["page-br"]);
      await exercise(`${vps}/${th}/page-br/word-items`, async () => {
        await words("bottom");
        await rightClick(bot.named["page-br"]);
      });
      await exercise(`${vps}/${th}/page-tl/sentence-items`, async () => {
        await words("top");
        await dragSelect(top.named["page-tl"]);
      });
      for (const [label, sel] of [
        ["Rewrite", "[data-rewrite-panel]"],
        ["Describe", "[data-spark-panel]"],
        ["Expand", "[data-spark-panel]"],
        ["Brainstorm", "[data-spark-panel]"],
      ]) {
        await closeAll();
        await words("bottom");
        await dragSelect(bot.named["page-br"]);
        await sleep(180);
        const b = page.locator("[data-selection-mode]").getByRole("button", { name: label, exact: true });
        if (!(await b.count())) {
          rec({ id: `${vps}/${th}/panel-${label}`, ok: false, problems: ["button missing"] });
          continue;
        }
        await b.click();
        await checkOpen(`${vps}/${th}/panel-${label}`, sel);
      }
    }
    for (const tool of TOOLBAR) {
      await closeAll();
      try {
        await tool.open();
      } catch (e) {
        const row = { id: `${vps}/${th}/toolbar-${tool.id}`, ok: false, problems: [`open failed ${String(e).split("\n")[0].slice(0, 120)}`] };
        row.shot = await shot(row.id);
        rec(row);
        continue;
      }
      await checkOpen(`${vps}/${th}/toolbar-${tool.id}`, "[data-anchored-menu], [data-floating-layer]");
    }
    if (ti === 0) {
      await closeAll();
      try {
        await page.getByRole("button", { name: "Write options", exact: true }).click();
        await sleep(150);
        const settings = page.locator("[data-anchored-menu]").getByRole("button", { name: "Write settings" });
        await settings.click({ timeout: 3000 });
        await sleep(200);
        const shown = await page.getByRole("dialog").count();
        const row = {
          id: `${vps}/${th}/toolbar-write-settings`,
          ok: shown > 0,
          problems: shown ? [] : ["Write settings did not open"],
        };
        if (!row.ok) row.shot = await shot(row.id);
        rec(row);
        await page.keyboard.press("Escape");
        await sleep(80);
      } catch (e) {
        const row = {
          id: `${vps}/${th}/toolbar-write-settings`,
          ok: false,
          problems: [String(e).split("\n")[0].slice(0, 180)],
        };
        row.shot = await shot(row.id);
        rec(row);
      }
    }
  }
}

await browser.close();
if (pageErrors.length) {
  rec({ id: "page-errors", ok: false, problems: pageErrors.slice(0, 8) });
}
const bad = results.filter((r) => !r.ok);
const summary = `${results.length - bad.length}/${results.length} passed, ${bad.length} failed, pageErrors=${pageErrors.length}`;
console.log(summary);
fs.writeFileSync(`${OUT}/ctxmenu-edge-results.json`, JSON.stringify({ base: BASE, summary, failing: bad, pageErrors }, null, 2));
process.exit(bad.length ? 1 : 0);
