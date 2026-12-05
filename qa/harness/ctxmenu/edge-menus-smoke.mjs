// Edge/corner smoke for every right-click / selection menu + click-point popover in DreamCatcher.
// Env: DC_BASE (dev or preview URL), DC_TAG (output name), DC_VPS, DC_THEMES, DC_QUICK=1 (fewer targets)
import fs from 'fs';
import { launch, setup, sleep } from './common.mjs';
const BASE = process.env.DC_BASE || 'http://127.0.0.1:5200';
const TAG = process.env.DC_TAG || 'run';
const OUT = `/workspace/screenshots/ctxmenu-edge/${TAG}`;
fs.mkdirSync(OUT, { recursive: true });
const VPS = (process.env.DC_VPS || '1280x800,1024x640,800x600,1280x500').split(',').map((s) => { const [w, h] = s.split('x').map(Number); return { width: w, height: h }; });
const THEMES = (process.env.DC_THEMES || 'blossom,midnight-ink,forest-night').split(',');
const QUICK = process.env.DC_QUICK === '1';
const MARGIN = 2;
const results = []; let shots = 0;
const rec = (r) => { results.push(r); const tag = r.ok ? 'PASS' : 'FAIL'; if (!r.ok || process.env.DC_VERBOSE) console.log(`${tag} ${r.id} :: ${(r.problems || []).join(' | ').slice(0, 300)}`); };

const { browser, page, errors } = await launch(VPS[0]);
await setup(page, BASE);
await page.evaluate(() => { window.__ctxPrevented = null; document.addEventListener('contextmenu', (e) => { setTimeout(() => {}, 0); window.__ctxPrevented = e.defaultPrevented; }); });

// ---------- in-page helpers ----------
const MEASURE_MENU = (sel) => {
  const els = [...document.querySelectorAll(sel)].filter((e) => e.getClientRects().length);
  const el = els[els.length - 1];
  if (!el) return { missing: true };
  const vw = innerWidth, vh = innerHeight, M = 2;
  const r = el.getBoundingClientRect();
  const problems = [];
  const R = (x) => ({ l: Math.round(x.left), t: Math.round(x.top), r: Math.round(x.right), b: Math.round(x.bottom) });
  if (r.left < M - 0.5 || r.top < M - 0.5 || r.right > vw - M + 0.5 || r.bottom > vh - M + 0.5) problems.push(`menu ${JSON.stringify(R(r))} outside viewport ${vw}x${vh}`);
  // overflow-clipping ancestors (only matter if they are the containing block chain; check geometry anyway)
  let a = el.parentElement; const clipAnc = [];
  while (a && a !== document.body && a !== document.documentElement) { const s = getComputedStyle(a); if (/(hidden|clip|auto|scroll)/.test(s.overflowX + s.overflowY) || s.transform !== 'none' || s.filter !== 'none' || (s.contain && s.contain !== 'none')) clipAnc.push(a); a = a.parentElement; }
  const inPortal = !clipAnc.length;
  const cs = getComputedStyle(el);
  const scrollable = /(auto|scroll)/.test(cs.overflowY);
  const items = [...el.querySelectorAll('button, [role=menuitem], a[href], input:not([type=hidden]):not([type=file]), textarea, select')].filter((b) => b.getClientRects().length && getComputedStyle(b).visibility === 'visible');
  let hidden = 0; const hiddenLabels = [];
  for (const b of items) {
    // reachable: scroll into view inside the menu's own scroller, then hit-test the centre
    const sc = (() => { let e = b.parentElement; while (e && e !== el.parentElement) { if (/(auto|scroll)/.test(getComputedStyle(e).overflowY) && e.scrollHeight > e.clientHeight + 1) return e; e = e.parentElement; } return null; })();
    if (sc) b.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const br = b.getBoundingClientRect();
    const cx = Math.min(Math.max(br.left + br.width / 2, 0), vw - 1), cy = Math.min(Math.max(br.top + br.height / 2, 0), vh - 1);
    const hit = document.elementFromPoint(cx, cy);
    const inside = br.left >= -0.5 && br.top >= -0.5 && br.right <= vw + 0.5 && br.bottom <= vh + 0.5;
    if (!inside || !hit || !(hit === b || b.contains(hit))) { hidden++; hiddenLabels.push(((b.innerText || b.getAttribute('aria-label') || b.tagName).trim().replace(/\s+/g, ' ').slice(0, 24)) + (inside ? '(covered)' : '(offscreen)')); }
  }
  if (hidden) problems.push(`${hidden}/${items.length} items not clickable: ${hiddenLabels.slice(0, 6).join(', ')}`);
  for (const c of clipAnc) { const cr = c.getBoundingClientRect(); if (r.left < cr.left - 0.5 || r.top < cr.top - 0.5 || r.right > cr.right + 0.5 || r.bottom > cr.bottom + 0.5) { const s = getComputedStyle(c); if (s.transform !== 'none' || s.filter !== 'none' || /(hidden|clip|auto|scroll)/.test(s.overflowX + s.overflowY) && cs.position !== 'fixed') { problems.push(`clipped by ancestor ${c.tagName}.${String(c.className).slice(0, 40)}`); break; } } }
  if (r.height > vh - 2 * M + 0.5 && !scrollable) problems.push('taller than viewport without internal scroll');
  return { rect: R(r), items: items.length, inPortal, scrollable, problems };
};

async function openTheme(th) { await page.evaluate((th) => window.__DC__.useSettingsStore.getState().setThemeId(th), th); await sleep(120); }
async function closeAll() {
  for (let i = 0; i < 3; i++) { await page.keyboard.press('Escape'); await sleep(60); }
  await page.evaluate(async () => { const s = window.__DC__.useShellStore.getState(); s.setOpenTool?.(null); const ed = (await import('/src/lib/editorRegistry.ts')).getActiveEditor(); if (ed && !ed.isDestroyed) ed.commands.setTextSelection(1); try { (await import('/src/stores/toastStore.ts')).useToastStore.setState({ toasts: [] }); } catch {} });
  await sleep(80);
}
async function layout(kind) {
  await page.evaluate((kind) => { const s = window.__DC__.useShellStore.getState(); s.setFocusMode(kind === 'focus'); s.setLeftSidebarCollapsed(false); s.setRightSidebarCollapsed(false); s.setOpenTool?.(null); }, kind);
  await sleep(300);
}
async function selectDoc(i) {
  await page.evaluate(async (i) => { const P = window.__DC__.useProjectStore.getState(); const docs = P.documents.filter((d) => d.kind === 'document' && !d.deletedAt); await P.selectDocument(docs[i].id); }, i);
  await page.waitForSelector('.ProseMirror'); await sleep(400);
}
// word targets inside the visible part of the prose scroller
async function targets(scroll) {
  return page.evaluate((scroll) => {
    const pm = document.querySelector('.ProseMirror');
    const frame = pm.closest('.dc-prose-frame') || pm.parentElement;
    if (scroll === 'top') frame.scrollTop = 0; else if (scroll === 'bottom') frame.scrollTop = frame.scrollHeight; else if (scroll === 'middle') frame.scrollTop = (frame.scrollHeight - frame.clientHeight) / 2;
    const C = frame.getBoundingClientRect();
    const words = [];
    const walker = document.createTreeWalker(pm, NodeFilter.SHOW_TEXT);
    let n; while ((n = walker.nextNode())) { const re = /[A-Za-z][A-Za-z']{2,}/g; let m; while ((m = re.exec(n.data))) { const rg = document.createRange(); rg.setStart(n, m.index); rg.setEnd(n, m.index + m[0].length); const rs = rg.getClientRects(); if (rs.length !== 1) continue; const r = rs[0]; if (r.top >= C.top + 1 && r.bottom <= C.bottom - 1 && r.left >= C.left && r.right <= C.right) words.push({ w: m[0], x: r.left + r.width / 2, y: r.top + r.height / 2, l: r.left, r: r.right, t: r.top, b: r.bottom }); } }
    if (!words.length) return null;
    const minT = Math.min(...words.map((w) => w.t)), maxB = Math.max(...words.map((w) => w.b));
    const top = words.filter((w) => Math.abs(w.t - minT) < 4), bot = words.filter((w) => Math.abs(w.b - maxB) < 4);
    const pick = (arr, f) => arr.reduce((a, b) => (f(b) < f(a) ? b : a));
    const midY = (minT + maxB) / 2; const midLine = words.filter((w) => Math.abs(w.y - pick(words, (x) => Math.abs(x.y - midY)).y) < 4);
    const T = { TL: pick(top, (w) => w.l), TR: pick(top, (w) => -w.r), BL: pick(bot, (w) => w.l), BR: pick(bot, (w) => -w.r), ML: pick(midLine, (w) => w.l), MR: pick(midLine, (w) => -w.r) };
    // partner word on the adjacent text line (up for the bottom half, down for the top half),
    // at the far side, so a drag always makes a multi-word selection that includes the edge word
    const midC = (C.top + C.bottom) / 2;
    for (const k of Object.keys(T)) {
      const w = T[k]; const up = w.y > midC;
      const cands = words.filter((x) => (up ? x.b <= w.t + 1 : x.t >= w.b - 1));
      if (!cands.length) continue;
      const lineY = up ? Math.max(...cands.map((x) => x.y)) : Math.min(...cands.map((x) => x.y));
      const line = cands.filter((x) => Math.abs(x.y - lineY) < 4);
      w.alt = up ? pick(line, (x) => x.l) : pick(line, (x) => -x.r);
    }
    return { ...T, frame: { l: C.left, t: C.top, r: C.right, b: C.bottom } };
  }, scroll);
}
const selRect = () => page.evaluate(() => { const s = getSelection(); if (!s.rangeCount || s.isCollapsed) return null; const r = s.getRangeAt(0).getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; });
const overlap = (a, b) => a && b && a.l < b.r - 1 && a.r > b.l + 1 && a.t < b.b - 1 && a.b > b.t + 1;
async function shot(name, force = false) { if (!force && shots > 160) return null; shots++; const p = `${OUT}/${name.replace(/[^\w.-]+/g, '_')}.png`; await page.screenshot({ path: p }); return p; }

async function checkToolbar(id, { expectWordMode, expandMore, wantShot }) {
  await sleep(200);
  const tb = page.locator('[data-selection-mode]');
  if (!(await tb.count())) { rec({ id, ok: false, problems: ['selection toolbar did not open'], shot: await shot(id) }); return false; }
  let moreErr = null;
  if (expandMore) { const more = tb.locator('button[aria-expanded]'); if (await more.count()) { try { await more.first().click({ timeout: 2000 }); } catch (e) { moreErr = `More not clickable: ${String(e).split('\n')[0].slice(0, 60)}`; } await sleep(150); } }
  const m = await page.evaluate(MEASURE_MENU, '[data-selection-mode]');
  const problems = [...(m.problems || [])];
  if (moreErr) problems.push(moreErr);
  const sr = await selRect();
  const vh = page.viewportSize().height;
  if (vh >= 500 && overlap(m.rect && { l: m.rect.l, t: m.rect.t, r: m.rect.r, b: m.rect.b }, sr)) problems.push(`toolbar covers the selection ${JSON.stringify(sr && { t: Math.round(sr.t), b: Math.round(sr.b) })}`);
  if (expectWordMode !== undefined) { const mode = await tb.getAttribute('data-selection-mode'); if ((mode === 'word') !== expectWordMode) problems.push(`mode ${mode}`); }
  const r = { id, ok: !problems.length, problems, rect: m.rect, inPortal: m.inPortal };
  if (!r.ok || wantShot) r.shot = await shot(id);
  rec(r); return true;
}
// In-app editor context menu (right-click / Shift+F10): Cut/Copy/Paste/Select all + AI actions.
const CTX = '[data-editor-context-menu]';
async function checkContextMenu(id, { expectWordMode, expandMore, wantShot }) {
  await sleep(200);
  const cm = page.locator(CTX);
  if (!(await cm.count())) { rec({ id, ok: false, problems: ['context menu did not open'], shot: await shot(id) }); return false; }
  const problems = [];
  if (await page.locator('[data-selection-mode]').count()) problems.push('selection pill open at the same time (two menus)');
  const items = await cm.locator('[role=menuitem]').allInnerTexts();
  for (const need of ['Cut', 'Copy', 'Paste', 'Select all']) if (!items.some((t) => t.trim().startsWith(need))) problems.push(`missing ${need}`);
  if (expandMore) { const more = cm.locator('button[aria-expanded]'); if (await more.count()) { try { await more.first().click({ timeout: 2000 }); } catch (e) { problems.push(`More not clickable: ${String(e).split('\n')[0].slice(0, 60)}`); } await sleep(150); } }
  const m = await page.evaluate(MEASURE_MENU, CTX);
  problems.push(...(m.problems || []));
  if (m.inPortal === false) problems.push('context menu is not in a portal');
  if (expandMore && await page.locator('[data-submenu="selection-more"]').count()) { const sm = await page.evaluate(MEASURE_MENU, '[data-submenu="selection-more"]'); problems.push(...(sm.problems || []).map((p) => `submenu: ${p}`)); }
  if (expectWordMode !== undefined) { const mode = await cm.getAttribute('data-menu-mode'); if ((mode === 'word') !== expectWordMode) problems.push(`mode ${mode}`); }
  const native = await page.evaluate(() => window.__ctxPrevented);
  if (native === false) problems.push('native contextmenu event was NOT prevented (native menu would show too)');
  const r = { id, ok: !problems.length, problems, rect: m.rect, inPortal: m.inPortal };
  if (!r.ok || wantShot) r.shot = await shot(id);
  rec(r); return true;
}
async function checkPanel(id, sel, wantShot) {
  await sleep(250);
  const m = await page.evaluate(MEASURE_MENU, sel);
  if (m.missing) { rec({ id, ok: false, problems: [`${sel} did not open`], shot: await shot(id) }); return; }
  const problems = [...m.problems];
  // Internal scrolling must stick (re-placing must not snap it back to the top).
  const box = await page.locator(sel).last().boundingBox();
  const canScroll = await page.evaluate((sel) => { const e = [...document.querySelectorAll(sel)].pop(); const sc = [e, ...e.querySelectorAll('*')].filter((c) => /(auto|scroll)/.test(getComputedStyle(c).overflowY) && c.scrollHeight > c.clientHeight + 4); sc.forEach((c) => { c.scrollTop = 0; }); return sc.length ? Math.max(...sc.map((c) => c.scrollHeight - c.clientHeight)) : 0; }, sel);
  if (canScroll && box) {
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2); await page.mouse.wheel(0, 120); await sleep(350);
    const st = await page.evaluate((sel) => { const e = [...document.querySelectorAll(sel)].pop(); return Math.max(...[e, ...e.querySelectorAll('*')].map((c) => c.scrollTop)); }, sel);
    if (st < Math.min(20, canScroll - 1)) problems.push(`internal scroll did not stick (scrollTop ${st} of ${canScroll})`);
  }
  const r = { id, ok: !problems.length, problems, rect: m.rect, inPortal: m.inPortal, canScroll };
  if (!r.ok || wantShot) r.shot = await shot(id);
  rec(r);
}

async function rightClickWord(w) { await page.evaluate(() => { window.__ctxPrevented = null; }); await sleep(550); /* no accidental triple-click after a dblclick on the same word */ await page.mouse.click(w.x, w.y); await sleep(60); await page.mouse.click(w.x, w.y, { button: 'right' }); }
async function dblWord(w) { await sleep(550); await page.mouse.dblclick(w.x, w.y); }
async function dragSentence(w, fr) {
  // Multi-word selection that includes the edge word in every paper width:
  // from the edge word to a word on the adjacent line (found in targets()).
  const a = w.alt;
  const up = a ? a.y < w.y : w.y > (fr.t + fr.b) / 2;
  const [x1, y1] = up ? [w.r - 1, w.y] : [w.l + 1, w.y];
  const [x2, y2] = a ? (up ? [a.l + 1, a.y] : [a.r - 1, a.y]) : [up ? fr.l + 12 : fr.r - 12, w.y];
  await page.mouse.move(x1, y1); await page.mouse.down(); await page.mouse.move(x2, y2, { steps: 6 }); await page.mouse.up();
}

const ITEM_EFFECT = {
  Comment: async () => page.evaluate(() => window.__DC__.useShellStore.getState().rightSidebarTab === 'chat'),
  Describe: async () => (await page.locator('[data-spark-panel]').count()) > 0,
  Brainstorm: async () => (await page.locator('[data-spark-panel]').count()) > 0,
  Expand: async () => (await page.locator('[data-spark-panel]').count()) > 0,
  Rewrite: async () => (await page.locator('[data-rewrite-panel]').count()) > 0,
  'Quick Edit': async () => page.evaluate(() => { const s = window.__DC__.useShellStore.getState(); return s.openTool === 'more'; }),
  Visualize: async () => page.evaluate(() => window.__DC__.useShellStore.getState().openTool === 'visualize'),
  Feedback: async () => page.evaluate(() => window.__DC__.useShellStore.getState().openTool === 'feedback'),
  Analyze: async () => page.evaluate(async () => { const m = await import('/src/stores/analyzeStore.ts'); const s = m.useAnalyzeStore.getState(); return !!(s.panelOpen ?? s.open ?? (s.phase && s.phase !== 'idle')); }),
  'Related Words': async () => page.evaluate(() => /offline|Settings → AI|AI is|Ollama/i.test([...document.querySelectorAll('[role=status],[role=alert],[aria-live]')].map((e) => e.innerText).join(' '))),
  Continuity: async () => page.evaluate(() => /offline|Settings → AI|AI is|Ollama/i.test([...document.querySelectorAll('[role=status],[role=alert],[aria-live]')].map((e) => e.innerText).join(' '))),
};
async function itemClicks(id, openFn, mode) {
  const SEL = '[data-selection-mode], [data-editor-context-menu]';
  const AI = Object.keys(ITEM_EFFECT);
  const labels = await (async () => { await openFn(); await sleep(200); const tb = page.locator(SEL); if (!(await tb.count())) return null; const more = tb.locator('button[aria-expanded]'); if (await more.count()) { await more.first().click(); await sleep(120); } const all = await page.locator(`${SEL}, [data-submenu="selection-more"]`).locator('button:not([aria-expanded])').allInnerTexts(); return all.map((t) => t.replace(/Ctrl\+\w/, '').trim()).filter((t) => AI.includes(t)); })();
  if (!labels) { rec({ id: `${id}/items`, ok: false, problems: ['menu did not open'] }); return; }
  await closeAll();
  const problems = [];
  for (const raw of labels) {
    const label = raw.trim();
    await layoutKeep(); await openFn(); await sleep(200);
    const tb = page.locator(SEL);
    if (!(await tb.count())) { problems.push(`${label}: menu did not open`); continue; }
    const pick = () => page.locator(`${SEL}, [data-submenu="selection-more"]`).locator('button', { hasText: new RegExp(`^\\s*${label}\\s*$`) });
    let btn = pick();
    if (!(await btn.count())) { const more = tb.locator('button[aria-expanded]'); if (await more.count()) { await more.first().click(); await sleep(120); } btn = pick(); }
    try { await btn.first().click({ timeout: 2000 }); } catch (e) { problems.push(`${label}: click failed ${String(e).split('\n')[0].slice(0, 80)}`); continue; }
    await sleep(350);
    if (!(await ITEM_EFFECT[label]())) problems.push(`${label}: no effect`);
    for (const sel of ['[data-spark-panel]', '[data-rewrite-panel]']) if (await page.locator(sel).count()) { const m = await page.evaluate(MEASURE_MENU, sel); if (m.problems?.length) problems.push(`${label} panel: ${m.problems.join('; ')}`); }
    await closeAll();
    await page.evaluate(() => { const s = window.__DC__.useShellStore.getState(); s.setRightSidebarTab('history'); s.setOpenTool?.(null); });
    await page.evaluate(async () => { try { const m = await import('/src/stores/analyzeStore.ts'); m.useAnalyzeStore.getState().closePanel?.(); } catch {} });
    await sleep(100);
  }
  const r = { id: `${id}/items`, ok: !problems.length, problems, items: labels.map((x) => x.trim()) };
  if (!r.ok) r.shot = await shot(r.id);
  rec(r);
}
let CUR_LAYOUT = 'normal';
async function layoutKeep() { const fm = await page.evaluate(() => window.__DC__.useShellStore.getState().focusMode); if (fm !== (CUR_LAYOUT === 'focus')) await layout(CUR_LAYOUT); }

async function keyboardChecks(id, w) {
  const problems = [];
  const CM = '[data-editor-context-menu]';
  await dblWord(w); await sleep(200);
  await page.keyboard.press('Escape'); await sleep(150);
  const stillSel = await page.evaluate(() => !getSelection().isCollapsed);
  if (!stillSel) { await dblWord(w); await sleep(150); await page.keyboard.press('Escape'); await sleep(150); }
  const lab = () => page.evaluate(() => document.activeElement?.innerText?.replace(/Ctrl\+\w/, '').trim());
  for (const combo of ['Shift+F10', 'ContextMenu']) {
    await page.keyboard.press(combo); await sleep(250);
    const st = await page.evaluate((CM) => { const tb = document.querySelector(CM); return { open: !!tb, focusIn: !!tb && tb.contains(document.activeElement), pill: !!document.querySelector('[data-selection-mode]:not([data-editor-context-menu])') }; }, CM);
    if (!st.open) { problems.push(`${combo}: context menu did not open`); continue; }
    if (!st.focusIn) problems.push(`${combo}: focus not moved into menu`);
    if (st.pill) problems.push(`${combo}: selection pill open too (two menus)`);
    const first = await lab();
    if (first !== 'Cut') problems.push(`${combo}: first focused item is "${first}", expected Cut`);
    const m = await page.evaluate(MEASURE_MENU, CM); if (m.problems.length) problems.push(`${combo}: ${m.problems.join('; ')}`);
    if (combo === 'Shift+F10') {
      await page.keyboard.press('ArrowDown'); await sleep(80);
      const l2 = await lab(); if (l2 !== 'Copy') problems.push(`ArrowDown did not move Cut -> Copy (${l2})`);
      await page.keyboard.press('ArrowUp'); await sleep(80);
      const l3 = await lab(); if (l3 !== first) problems.push(`ArrowUp did not return (${l3})`);
      await page.keyboard.press('ArrowUp'); await sleep(60);
      const wrapUp = await lab(); if (wrapUp === first) problems.push('ArrowUp from first should wrap to last');
      await page.keyboard.press('Home'); await sleep(60);
      const home = await lab(); if (home !== first) problems.push(`Home did not go to first (${home})`);
    }
    await page.keyboard.press('Escape'); await sleep(200);
    const after = await page.evaluate((CM) => ({ open: !!document.querySelector(CM), editorFocused: !!document.activeElement?.closest('.ProseMirror'), sel: !getSelection().isCollapsed }), CM);
    if (after.open) problems.push(`${combo}: Escape did not close`);
    if (!after.editorFocused) problems.push(`${combo}: focus not returned to editor after Escape`);
    if (!after.sel) problems.push(`${combo}: selection lost after Escape`);
  }
  // Enter on "Comment" (5th item: Cut, Copy, Paste, Select all, Comment) activates it
  await page.keyboard.press('Shift+F10'); await sleep(200);
  if (await page.locator(CM).count()) { for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter'); await sleep(300); if (!(await ITEM_EFFECT.Comment())) problems.push('Enter on Comment did nothing'); }
  await closeAll(); await page.evaluate(() => window.__DC__.useShellStore.getState().setRightSidebarTab('history'));
  const r = { id, ok: !problems.length, problems };
  if (!r.ok) r.shot = await shot(id);
  rec(r);
}

async function reselectCheck(id, w, fr) {
  // Escape, then pick the very same word again: the selection does not change,
  // so only the mouseup trigger can bring the tools back.
  const problems = [];
  await dblWord(w); await sleep(200);
  if (!(await page.locator('[data-selection-mode]').count())) problems.push('toolbar did not open on first double-click');
  await page.keyboard.press('Escape'); await sleep(150);
  if (await page.locator('[data-selection-mode]').count()) problems.push('Escape did not close');
  await dblWord(w); await sleep(250);
  if (!(await page.locator('[data-selection-mode]').count())) problems.push('double-clicking the same word after Escape did not reopen the toolbar');
  await closeAll();
  const r = { id, ok: !problems.length, problems }; if (!r.ok) r.shot = await shot(id); rec(r);
}

async function resizeScrollChecks(id, w) {
  const problems = [];
  const CM = '[data-editor-context-menu]';
  await rightClickWord(w); await sleep(250);
  if (!(await page.locator(CM).count())) { rec({ id, ok: false, problems: ['context menu did not open'] }); return; }
  const vp = page.viewportSize();
  await page.setViewportSize({ width: Math.max(700, vp.width - 260), height: Math.max(420, vp.height - 160) }); await sleep(350);
  let m = await page.evaluate(MEASURE_MENU, CM);
  if (!m.missing && m.problems.length) problems.push(`after resize: ${m.problems.join('; ')}`);
  await page.setViewportSize(vp); await sleep(300);
  await page.evaluate(() => { const f = document.querySelector('.dc-prose-frame'); f.scrollTop += 400; }); await sleep(300);
  m = await page.evaluate(MEASURE_MENU, CM);
  // A point-anchored context menu closes on scroll rather than drifting off its click point.
  if (!m.missing) problems.push('context menu stayed open after the page scrolled');
  await closeAll();
  // The selection pill (mouse selection) still follows its selection on scroll.
  await targets('top'); await dragSentence(w, (await targets('top')).frame); await sleep(300);
  if (await page.locator('[data-selection-mode]').count()) {
    await page.evaluate(() => { const f = document.querySelector('.dc-prose-frame'); f.scrollTop += 400; }); await sleep(300);
    m = await page.evaluate(MEASURE_MENU, '[data-selection-mode]');
    if (!m.missing) {
      if (m.problems.length) problems.push(`pill after scroll: ${m.problems.join('; ')}`);
      const sr = await selRect(); const fr = await page.evaluate(() => document.querySelector('.dc-prose-frame').getBoundingClientRect().toJSON());
      const selVisible = sr && sr.b > fr.top && sr.t < fr.bottom;
      if (!selVisible) problems.push('pill stayed open although its selection scrolled out of view');
      else { const gap = Math.min(Math.abs(m.rect.t - sr.b), Math.abs(sr.t - m.rect.b)); if (gap > 60) problems.push(`pill did not follow the selection on scroll (gap ${Math.round(gap)}px)`); }
    }
  }
  await closeAll();
  const r = { id, ok: !problems.length, problems };
  if (!r.ok) r.shot = await shot(id);
  rec(r);
}

// ---------- toolbar dropdowns + other custom menus ----------
async function chromeMenus(prefix, wantShot) {
  const toggles = [
    { name: 'write-menu', open: async () => page.locator('button[aria-haspopup]').filter({ hasText: /^$/ }).first().click() },
  ];
  // Write/Rewrite/Describe split chevrons + Brainstorm + More Tools: open by aria-haspopup / aria-expanded buttons in the tool bar
  const bar = await page.evaluate(() => [...document.querySelectorAll('button[aria-expanded]')].filter((b) => b.closest('[class*="dc-tool"], .dc-pill, [role=toolbar]') && !b.closest('[data-selection-mode]')).map((b, i) => ({ i, label: (b.innerText || b.getAttribute('aria-label') || '').trim().slice(0, 30), top: b.getBoundingClientRect().top })).filter((b) => b.top < 140));
  for (const b of bar) {
    await closeAll();
    const loc = page.locator('button[aria-expanded]').filter({ hasNot: page.locator('[data-selection-mode]') });
    await page.evaluate((i) => { const btns = [...document.querySelectorAll('button[aria-expanded]')].filter((b) => b.closest('[class*="dc-tool"], .dc-pill, [role=toolbar]') && !b.closest('[data-selection-mode]')); btns[i]?.click(); }, b.i);
    await sleep(300);
    const m = await page.evaluate(MEASURE_MENU, '.dc-anchored-menu');
    if (m.missing) continue;
    const id = `${prefix}/toolbar-menu:${b.label || 'chevron' + b.i}`;
    const r = { id, ok: !m.problems.length, problems: m.problems, rect: m.rect };
    if (!r.ok || wantShot) r.shot = await shot(id);
    rec(r);
  }
  await closeAll();
  // status "…" menu (bottom-left)
  const so = page.locator('[data-testid="status-overflow"]');
  if (await so.count()) { await so.click(); await sleep(200); const m = await page.evaluate(MEASURE_MENU, '[role=menu]'); const id = `${prefix}/status-menu`; if (!m.missing) { const r = { id, ok: !m.problems.length, problems: m.problems, rect: m.rect }; if (!r.ok || wantShot) r.shot = await shot(id); rec(r); } await so.click().catch(() => {}); await sleep(100); }
  await closeAll();
}

// ---------- main loop ----------
const LAYOUTS = QUICK ? ['normal'] : ['normal', 'focus'];
const SCROLLS = QUICK ? ['top', 'bottom'] : ['top', 'middle', 'bottom'];
for (const vp of VPS) {
  await page.setViewportSize(vp); await sleep(300);
  const vps = `${vp.width}x${vp.height}`;
  for (const [ti, th] of THEMES.entries()) {
    await openTheme(th);
    for (const lay of LAYOUTS) {
      if (ti > 0 && lay !== 'normal') continue; // extra themes: normal layout only
      CUR_LAYOUT = lay; await layout(lay); await selectDoc(0);
      for (const sc of SCROLLS) {
        if (ti > 0 && sc === 'middle') continue;
        const T = await targets(sc);
        if (!T) { rec({ id: `${vps}/${th}/${lay}/${sc}`, ok: false, problems: ['no visible words'] }); continue; }
        for (const pos of ['TL', 'TR', 'BL', 'BR', 'ML', 'MR']) {
          if ((QUICK || ti > 0) && /M/.test(pos)) continue;
          const w = T[pos]; const base = `${vps}/${th}/${lay}/${sc}-${pos}`;
          const want = ti === 0 && lay === 'normal' && /TL|BR/.test(pos);
          await closeAll(); await targets(sc);
          await rightClickWord(w); await checkContextMenu(`${base}/rightclick-word`, { expectWordMode: true, wantShot: want });
          await closeAll(); await targets(sc);
          await dragSentence(w, T.frame); await sleep(150); await page.mouse.click(w.x, w.y, { button: 'right' }); await sleep(100); await checkContextMenu(`${base}/rightclick-sentence`, { expectWordMode: false, expandMore: true, wantShot: false });
          await closeAll(); await targets(sc);
          await dragSentence(w, T.frame); await checkToolbar(`${base}/sentence+more`, { expectWordMode: false, expandMore: true, wantShot: want });
          if (ti === 0) {
            await closeAll(); await targets(sc);
            await dblWord(w); await checkToolbar(`${base}/dblclick-word`, { expectWordMode: true });
            if (/TL|TR|BL|BR/.test(pos)) {
              for (const [label, sel] of [['Rewrite', '[data-rewrite-panel]'], ['Expand', '[data-spark-panel]'], ['Describe', '[data-spark-panel]'], ['Brainstorm', '[data-spark-panel]']]) {
                await closeAll(); await targets(sc);
                await dragSentence(w, T.frame); await sleep(200);
                const b = page.locator('[data-selection-mode]').getByRole('button', { name: label, exact: true });
                if (!(await b.count())) { rec({ id: `${base}/panel-${label}`, ok: false, problems: ['toolbar/button missing'] }); continue; }
                try { await b.first().click({ timeout: 2000 }); } catch (e) { rec({ id: `${base}/panel-${label}`, ok: false, problems: [`button not clickable: ${String(e).split('\n')[0].slice(0, 90)}`], shot: await shot(`${base}/panel-${label}`) }); continue; }
                await checkPanel(`${base}/panel-${label}`, sel, want && label === 'Rewrite');
              }
            }
          }
        }
        // item actions + keyboard + resize/scroll at the extreme corners, first theme
        if (ti === 0) {
          const tr = T.TR, bl = T.BL;
          if (sc !== 'middle') {
            await closeAll(); await itemClicks(`${vps}/${lay}/${sc}-TR/word`, async () => { await targets(sc); await rightClickWord(tr); }, 'word');
            await closeAll(); await itemClicks(`${vps}/${lay}/${sc}-BL/sentence`, async () => { await targets(sc); await dragSentence(bl, T.frame); }, 'sentence');
            await closeAll(); await targets(sc); await keyboardChecks(`${vps}/${lay}/${sc}-BR/keyboard`, T.BR);
          }
          if (sc === 'top') { await closeAll(); await targets(sc); await reselectCheck(`${vps}/${lay}/${sc}-ML/reselect`, T.ML, T.frame); }
          if (sc === 'top') { await closeAll(); await targets(sc); await resizeScrollChecks(`${vps}/${lay}/${sc}-BR/resize-scroll`, T.BR); }
        }
      }
    }
    CUR_LAYOUT = 'normal'; await layout('normal');
    await chromeMenus(`${vps}/${th}`, ti === 0);
  }
}
await browser.close();
const bad = results.filter((r) => !r.ok);
fs.writeFileSync(`${OUT}/results.json`, JSON.stringify({ base: BASE, tag: TAG, total: results.length, failing: bad.length, results, pageErrors: errors }, null, 2));
const byKind = {};
for (const r of results) { const k = r.id.split('/').slice(-1)[0].replace(/:.*/, ''); byKind[k] = byKind[k] || { ok: 0, bad: 0 }; r.ok ? byKind[k].ok++ : byKind[k].bad++; }
for (const [k, v] of Object.entries(byKind)) console.log(`${v.bad ? 'FAIL' : 'ok  '} ${k.padEnd(18)} ok=${v.ok} bad=${v.bad}`);
console.log(`TOTAL ${results.length} checks, ${bad.length} failing; pageErrors=${errors.length}; screenshots ${OUT}`);
process.exit(bad.length ? 1 : 0);
