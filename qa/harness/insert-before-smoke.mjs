/**
 * Insert before (feat/insert-before) — real UI smoke against the Vite dev server
 * (DC_BASE, default :5182). Mock Ollama on loopback (no AI key, no network).
 *
 *  R1. Mouse-drag a sentence mid-paragraph → selection toolbar Rewrite → 3 cards.
 *  R2. Card V1 "Insert before" → V1 lands immediately before the sentence (one
 *      space each side, original kept), "Inserted before" flash, card range follows.
 *  R3. Ctrl+Z → document is byte-identical to before (one undo step).
 *  R4. Card V2 "Insert after" still works (lands right after the sentence); Ctrl+Z.
 *  R5. Card V3 "Insert before" then "Replace" → Replace still swaps the ORIGINAL
 *      sentence (range shifted with the insert); Ctrl+Z ×2 restores.
 *      (Card ranges are live: mapped through every edit, feat/sibling-ranges.)
 *  R6. Honest failure: sentence edited → Insert before refuses ("Source changed"),
 *      doc unchanged, Insert at cursor / Copy offered.
 *  R7. After an undone Insert before: Insert before again lands at the original
 *      place (not "moved") and Replace still works on that card.
 *  M1. Sibling cards (same run): Insert before from card A, then Replace from
 *      card B → B swaps exactly the original sentence (B's range followed A's
 *      insert); the Related Words card in paragraph 2 still holds its word.
 *  M2. Ordinary typing above the sentence (real keystrokes) → B's Replace
 *      still swaps exactly the original sentence.
 *  M3. Typing inside B's sentence → B's Replace refuses honestly ("Source
 *      changed", doc unchanged); Ctrl+Z removes the typing → B's Replace works.
 *  Preview is a decoration (feat/preview-decoration): the document keeps the
 *  original (hidden); the rewrite is drawn purple, read-only. (No Escape in
 *  P/V/S: Escape clears the Preview.)
 *  P1. Preview from card B: purple rewrite shown, document text unchanged;
 *      type a sentence above (real keystrokes) → Preview stays; "Clear
 *      preview" → typing + original; B's Replace swaps exactly the original.
 *  P2. Preview from B, type above, then Replace directly (no Clear) → exact.
 *  P3. Preview from B, type right after and right before the purple text →
 *      lands outside it (document and screen agree), Preview stays; Ctrl+Z
 *      undoes the typing, never the Preview; Clear.
 *  V1. Preview is visibly purple (computed colours, >= 4.5:1) in Blossom,
 *      Lavender Fog and Midnight Ink; screenshots.
 *  S3. Autosave timer and Ctrl+S while previewing → disk (the app's
 *      projectsApi) and crash journal hold typing + original, never the rewrite.
 *  S1. Preview, type, switch chapter (sidebar click) → disk holds the
 *      original (+typing), no rewrite; card says the Preview was closed;
 *      back → original shown, no purple, card offers Preview again.
 *  S2. Preview, type, reload the page mid-save → disk + journal never hold the
 *      rewrite; reopened chapter shows the original, no purple.
 *  V2. Multi-paragraph Preview (real drag across paragraphs → Rewrite → card
 *      Preview): the rest of the last paragraph continues on the purple
 *      rewrite's line, middle paragraph hidden, paragraph gap below kept, doc
 *      unchanged; after Replace the text reads exactly as the Preview showed.
 *  L1. Card actions fit inside the card at 1024x640 / 1280x720 / 1440x900.
 *  W1. Drag-select a word → toolbar Related Words → chips → pick → Insert before
 *      lands before the word; Ctrl+Z; Insert after still works; Ctrl+Z.
 *  Z.  No page errors; AI saw only the selection-sized prompts.
 */
import { chromium } from 'playwright-core';
import fs from 'fs';
import path from 'path';

const BASE = process.env.DC_BASE || 'http://127.0.0.1:5182';
const OUT = process.env.DC_OUT || '/workspace/screenshots/insert-before';
const JSON_OUT = process.env.DC_JSON || '/workspace/DreamCatcher-QA/insert-before-smoke.json';
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const results = {};
const pageErrors = [];
const shots = [];
function check(id, pass, details) {
  results[id] = { pass: !!pass, details };
  console.log(`[${id}] ${pass ? 'PASS' : 'FAIL'} — ${JSON.stringify(details)}`);
}
async function shot(page, name) { const p = path.join(OUT, name); await page.screenshot({ path: p }); shots.push(p); return p; }

const LEAD = 'The harbor bell of Port Ashen rang twice before dawn.';
const TARGET = 'Mara Voss climbed the pier with the clasp in her fist.';
const TAIL = 'Nobody else was awake.';
const PARA2 = 'Fog rolled in from the Salt Reach in thick grey sheets, swallowing the masts.';
const V = ['Salt wind bit at her knuckles.', 'The gulls had gone quiet.', 'Somewhere a rope creaked.'];
/** One word per variant that the original sentence doesn't contain (word-diff interleaves shared words). */
const KEY = ['knuckles', 'gulls', 'rope'];
const RELATED = 'slate, ashen, pewter';
const chatLog = [];
let rewriteN = 0;

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await context.route('**/*', async (route) => {
  const req = route.request(); const u = req.url(); let host = '';
  try { host = new URL(u).host; } catch {}
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS' };
  if (/:11434$/.test(host)) {
    if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (u.endsWith('/api/tags')) return route.fulfill({ status: 200, headers: { ...cors, 'Content-Type': 'application/json' }, body: JSON.stringify({ models: [{ name: 'mock-llm:latest' }] }) });
    if (u.endsWith('/api/chat')) {
      let body = {}; try { body = JSON.parse(req.postData() || '{}'); } catch {}
      const sys = (body.messages || []).filter((m) => m.role === 'system').map((m) => m.content).join('\n');
      const user = (body.messages || []).filter((m) => m.role === 'user').map((m) => m.content).join('\n');
      const isRewrite = /rewriting assistant/i.test(sys);
      const isRelated = /word craft/i.test(sys);
      const text = isRewrite ? V[rewriteN++ % V.length] : isRelated ? RELATED : '{}';
      chatLog.push({ kind: isRewrite ? 'rewrite' : isRelated ? 'related-words' : 'other', chars: sys.length + user.length, hasPara2: user.includes('swallowing the masts') && isRewrite });
      if (body.stream === false) return route.fulfill({ status: 200, headers: { ...cors, 'Content-Type': 'application/json' }, body: JSON.stringify({ message: { role: 'assistant', content: text }, done: true }) });
      const nd = JSON.stringify({ message: { role: 'assistant', content: text }, done: false }) + '\n' + JSON.stringify({ message: { role: 'assistant', content: '' }, done: true }) + '\n';
      return route.fulfill({ status: 200, headers: { ...cors, 'Content-Type': 'application/x-ndjson' }, body: nd });
    }
    return route.fulfill({ status: 404, headers: cors, body: '' });
  }
  const local = /^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host) || u.startsWith('data:') || u.startsWith('blob:');
  return local ? route.continue() : route.abort();
});
const page = await context.newPage();
page.setDefaultTimeout(15000);
page.on('pageerror', (e) => pageErrors.push(String(e)));

const html = () => page.evaluate(() => document.querySelector('.ProseMirror').editor.getHTML());
const paraText = (i) => page.evaluate((i) => document.querySelector('.ProseMirror').editor.state.doc.child(i).textContent, i);
/**
 * History card <article> whose text contains `text`, ignoring whitespace (the
 * word-diff view splits the result into per-word spans). Tags it with a
 * smoke-only data attribute so later locators stay stable.
 */
/**
 * History card footer (design #7): one primary action is inline, the rest live
 * in the card's "More actions" menu (portaled to <body>). cardBtn finds an
 * action inline first, else opens the menu and returns the menu item; clicking
 * a menu item closes the menu. cardProbe runs a non-clicking check and then
 * dismisses the menu so it never covers the next step.
 */
async function closeCardMenu() {
  if (await page.getByRole('menu').count()) { await page.keyboard.press('Escape'); await sleep(80); }
}
async function cardBtn(art, name, opts = {}) {
  await closeCardMenu();
  const inline = art.getByRole('button', { name, ...opts });
  if (await inline.count()) return inline.first();
  await art.getByTestId('history-card-more').click();
  await page.getByRole('menu').waitFor({ state: 'visible', timeout: 3000 });
  return page.getByRole('menu').getByRole('menuitem', { name, ...opts }).first();
}
async function cardProbe(art, name, fn, opts = {}) {
  const el = await cardBtn(art, name, opts);
  try { return await fn(el); } finally { await closeCardMenu(); }
}

let tagN = 0;
const cardBy = (text) => {
  const tag = `ib-${++tagN}`;
  const loc = page.locator(`article[data-ib-smoke="${tag}"]`);
  const ready = page.evaluate(({ text, tag }) => {
    const squash = (x) => x.replace(/\s+/g, '');
    const want = squash(text);
    const hit = [...document.querySelectorAll('article')].find((a) => squash(a.textContent || '').includes(want));
    if (hit) hit.setAttribute('data-ib-smoke', tag);
    return !!hit;
  }, { text, tag });
  return { ready, loc };
};
const undo = async () => {
  // Card actions refocus the editor; make sure focus is there before the shortcut.
  const focused = await page.evaluate(() => !!document.activeElement?.closest('.ProseMirror'));
  if (!focused) await page.locator('.ProseMirror').first().focus();
  await page.keyboard.press('Control+z');
  await sleep(300);
};
/** Waits past TipTap's history group delay so separate actions stay separate undo steps. */
const settle = () => sleep(700);
async function dragSelect(needle, paraIndex = 0) {
  // PM positions → screen coords (Bible name highlights split DOM text nodes).
  const pts = await page.evaluate(({ needle, paraIndex }) => {
    const ed = document.querySelector('.ProseMirror').editor;
    const { doc } = ed.state;
    let start = 1;
    for (let i = 0; i < paraIndex; i++) start += doc.child(i).nodeSize;
    const para = doc.child(paraIndex);
    const i = para.textContent.indexOf(needle);
    if (i < 0) throw new Error(`not found: ${needle}`);
    // Plain-text paragraphs: text offset i ↔ PM pos start + i.
    const from = start + i;
    const to = from + needle.length;
    const a = ed.view.coordsAtPos(from, 1);
    const b = ed.view.coordsAtPos(to, -1);
    return { x1: a.left + 1, y1: (a.top + a.bottom) / 2, x2: b.left - 0.5, y2: (b.top + b.bottom) / 2 };
  }, { needle, paraIndex });
  await page.mouse.move(pts.x1, pts.y1);
  await page.mouse.down();
  await page.mouse.move((pts.x1 + pts.x2) / 2, pts.y2, { steps: 5 });
  await page.mouse.move(pts.x2, pts.y2, { steps: 5 });
  await page.mouse.up();
  await sleep(400);
}
/** Text at a card's live range (session-only tracker; Vite serves the same module instance). */
async function liveRangeText(content) {
  return page.evaluate(async (content) => {
    const { liveCardRange } = await import('/src/domain/history/rangeTracker.ts');
    const card = window.__DC__.useHistoryStore.getState().cards.find((x) => x.content === content);
    const r = card && liveCardRange(card);
    return r ? document.querySelector('.ProseMirror').editor.state.doc.textBetween(r.from, r.to) : null;
  }, content);
}
/** Caret right after `needle` (first occurrence), editor focused; the typing itself is real keystrokes. */
async function caretAfter(needle) {
  await page.evaluate((needle) => {
    const ed = document.querySelector('.ProseMirror').editor;
    let pos = -1;
    ed.state.doc.descendants((n, p) => { if (pos < 0 && n.isText) { const i = n.text.indexOf(needle); if (i >= 0) pos = p + i + needle.length; } });
    if (pos < 0) throw new Error(`not found: ${needle}`);
    ed.chain().focus().setTextSelection(pos).run();
  }, needle);
  await sleep(150);
}
async function undoUntil(target, max = 6) {
  for (let i = 0; i < max && (await html()) !== target; i++) { await settle(); await undo(); }
  return (await html()) === target;
}
async function flashSeen(article, text) {
  return article.getByText(text, { exact: true }).waitFor({ state: 'visible', timeout: 3000 }).then(() => true, () => false);
}

try {
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__DC__?.useProjectStore, null, { timeout: 30000 });
  for (let i = 0; i < 3; i++) { await page.keyboard.press('Escape'); await sleep(100); }
  await page.getByRole('button', { name: /^New$/i }).first().click();
  const input = page.getByPlaceholder(/Project name/i).or(page.getByLabel(/Project name/i));
  await input.first().fill('Insert Before Smoke');
  await page.getByRole('button', { name: /^Create$/i }).click();
  await page.waitForFunction(() => !!window.__DC__.useProjectStore.getState().activeProjectId);
  await page.waitForSelector('.ProseMirror');
  await page.evaluate(async () => {
    window.__DC__.useShellStore.setState({ rightSidebarCollapsed: false, rightSidebarTab: 'history' });
    await window.__DC__.useOllamaStatusStore.getState().refresh();
  });
  await page.waitForFunction(() => window.__DC__.canUseAi(), null, { timeout: 10000 });
  // Seed outside undo history so every Ctrl+Z below only reverts the step under test.
  await page.evaluate((h) => document.querySelector('.ProseMirror').editor.chain().setMeta('addToHistory', false).setContent(h, { emitUpdate: true }).run(),
    `<p>${LEAD} ${TARGET} ${TAIL}</p><p>${PARA2}</p>`);
  await sleep(600);
  check('0-boot', true, { base: BASE, canUseAi: true });
} catch (e) {
  check('0-boot', false, String(e.message || e).split('\n')[0]);
  await shot(page, '00-boot-error.png');
}

const ORIGINAL_P0 = `${LEAD} ${TARGET} ${TAIL}`;

// ---------- R1: real selection → Rewrite ----------
let baseline = null;
try {
  baseline = await html();
  await dragSelect(TARGET);
  const sel = await page.evaluate(() => window.getSelection().toString());
  const bar = page.getByRole('toolbar', { name: /selection tools/i });
  await bar.waitFor({ state: 'visible', timeout: 5000 });
  await shot(page, '01-selection-toolbar.png');
  await bar.getByRole('button', { name: 'Rewrite', exact: true }).click();
  // Rewrite opens its style picker (Cards = 3 by default); run "Rephrase".
  const rephrase = page.getByRole('button', { name: /Rephrase/ }).or(page.getByRole('menuitem', { name: /Rephrase/ })).first();
  await rephrase.waitFor({ state: 'visible', timeout: 5000 });
  await shot(page, '01b-rewrite-style-picker.png');
  await rephrase.click();
  await page.waitForFunction(() => window.__DC__.useHistoryStore.getState().cards.filter((c) => c.tool === 'rewrite' && c.status === 'complete').length >= 3, null, { timeout: 20000 });
  await sleep(500);
  const cards = await page.evaluate(() => window.__DC__.useHistoryStore.getState().cards.filter((c) => c.tool === 'rewrite').map((c) => ({ content: c.content, beforeSnippet: c.beforeSnippet, from: c.sourceFrom, to: c.sourceTo })));
  const c0 = cardBy(KEY[0]); await c0.ready; await closeCardMenu(); const inlineButtons = (await c0.loc.locator('footer').getByRole('button').allTextContents()).map((b) => b.trim()); await c0.loc.getByTestId('history-card-more').click(); await page.getByRole('menu').waitFor({ state: 'visible', timeout: 3000 }); const menuItems = (await page.getByRole('menu').getByRole('menuitem').allTextContents()).map((b) => b.trim()); await closeCardMenu(); const buttons = menuItems;
  await shot(page, '02-rewrite-cards.png');
  const ib = buttons.map((b) => b.trim()).indexOf('Insert before');
  check('R1-rewrite-cards-have-insert-before', sel.trim() === TARGET && cards.length >= 3 && cards.every((c) => c.beforeSnippet === TARGET) && ib >= 0 && buttons[ib + 1]?.trim() === 'Insert after' && inlineButtons.length === 2 && inlineButtons[0] === 'Replace' /* one primary + the overflow trigger */, { inlineButtons, sel, cards: cards.length, buttons: buttons.map((b) => b.trim()) });
} catch (e) { check('R1-rewrite-cards-have-insert-before', false, String(e.message || e).split('\n')[0]); await shot(page, 'R1-error.png'); }

// ---------- L1: card actions fit inside the card at the smallest supported window ----------
try {
  const sizes = [[1024, 640], [1280, 720], [1440, 900]];
  const rows = [];
  for (const [w, h] of sizes) {
    await page.setViewportSize({ width: w, height: h });
    await sleep(300);
    const _c = cardBy(KEY[0]); await _c.ready;
    await _c.loc.scrollIntoViewIfNeeded();
    const m = await _c.loc.evaluate((art) => {
      const A = art.getBoundingClientRect();
      const btns = [...art.querySelectorAll('footer button')].map((b) => ({ t: b.textContent.trim(), r: b.getBoundingClientRect(), sw: b.scrollWidth, cw: b.clientWidth }));
      const bad = btns.filter((b) => b.r.left < A.left - 0.5 || b.r.right > A.right + 0.5 || b.sw > b.cw + 1).map((b) => b.t);
      return { w: innerWidth, cardW: Math.round(A.width), buttons: btns.length, bad };
    });
    rows.push(m);
    if (w === 1024) await shot(page, '02b-card-footer-1024x640.png');
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await sleep(300);
  check('L1-card-footer-fits', rows.every((r) => r.bad.length === 0 && r.buttons > 0), rows);
} catch (e) { check('L1-card-footer-fits', false, String(e.message || e).split('\n')[0]); }

// ---------- R2: Insert before ----------
try {
  const _c = cardBy(KEY[0]); await _c.ready; const art = _c.loc;
  await (await cardBtn(art, 'Insert before')).click();
  const flash = await flashSeen(art, 'Inserted before');
  const p0 = await paraText(0);
  const rangeText = await liveRangeText(V[0]);
  await shot(page, '03-after-insert-before.png');
  const want = `${LEAD} ${V[0]} ${TARGET} ${TAIL}`;
  check('R2-insert-before-lands-before-selection', p0 === want && flash && rangeText === TARGET && (await paraText(1)) === PARA2, { p0, want, flash, cardRangeHolds: rangeText });
} catch (e) { check('R2-insert-before-lands-before-selection', false, String(e.message || e).split('\n')[0]); await shot(page, 'R2-error.png'); }

// ---------- R3: one Ctrl+Z reverts ----------
try {
  await settle();
  await undo();
  const after = await html();
  await shot(page, '04-after-undo.png');
  check('R3-undo-reverts-in-one-step', after === baseline, { p0: await paraText(0), identical: after === baseline });
} catch (e) { check('R3-undo-reverts-in-one-step', false, String(e.message || e).split('\n')[0]); }

// ---------- R4: Insert after still works ----------
try {
  await settle();
  const _c = cardBy(KEY[1]); await _c.ready; const art = _c.loc;
  await (await cardBtn(art, 'Insert after')).click();
  const flash = await flashSeen(art, 'Inserted after');
  const p0 = await paraText(0);
  await shot(page, '05-insert-after-still-works.png');
  const want = `${LEAD} ${TARGET} ${V[1]} ${TAIL}`;
  await settle();
  await undo();
  const restored = (await html()) === baseline;
  check('R4-insert-after-still-works', p0 === want && flash && restored, { p0, want, flash, restoredAfterUndo: restored });
} catch (e) { check('R4-insert-after-still-works', false, String(e.message || e).split('\n')[0]); await shot(page, 'R4-error.png'); }

// ---------- R5: Insert before, then Replace still targets the original ----------
try {
  await settle();
  const _c = cardBy(KEY[2]); await _c.ready; const art = _c.loc;
  await (await cardBtn(art, 'Insert before')).click();
  const flashIb = await flashSeen(art, 'Inserted before');
  const afterIb = await paraText(0);
  await settle();
  await (await cardBtn(art, /^Replace$/)).click();
  const flashRep = await flashSeen(art, 'Replaced');
  const afterRep = await paraText(0);
  await shot(page, '06-insert-before-then-replace.png');
  await settle();
  await undo();
  const afterUndo1 = await paraText(0);
  await settle();
  await undo();
  const restored = (await html()) === baseline;
  check('R5-replace-after-insert-before', afterIb === `${LEAD} ${V[2]} ${TARGET} ${TAIL}` && afterRep === `${LEAD} ${V[2]} ${V[2]} ${TAIL}` && flashIb && flashRep && afterUndo1 === afterIb && restored, { afterIb, afterRep, flashIb, flashRep, afterUndo1, restored });
} catch (e) { check('R5-replace-after-insert-before', false, String(e.message || e).split('\n')[0]); await shot(page, 'R5-error.png'); }

// ---------- R6: honest refusal when the original text changed ----------
try {
  await page.evaluate(({ from, to }) => {
    const ed = document.querySelector('.ProseMirror').editor;
    let pos = -1;
    ed.state.doc.descendants((n, p) => { if (pos < 0 && n.isText) { const i = n.text.indexOf(from); if (i >= 0) pos = p + i; } });
    ed.chain().setTextSelection({ from: pos, to: pos + from.length }).insertContent(to).run();
  }, { from: 'climbed', to: 'ran up' });
  await settle();
  const before = await html();
  const _c = cardBy(KEY[0]); await _c.ready; const art = _c.loc;
  await (await cardBtn(art, 'Insert before')).click();
  const notice = art.getByRole('status', { name: /Couldn.t find the original text/i });
  const shown = await notice.waitFor({ state: 'visible', timeout: 3000 }).then(() => true, () => false);
  const msg = shown ? await notice.innerText() : '';
  const unchanged = (await html()) === before;
  const offers = shown && (await notice.getByRole('button', { name: 'Insert at cursor' }).count()) === 1 && (await notice.getByRole('button', { name: 'Copy card text' }).count()) === 1;
  await shot(page, '07-honest-refusal-source-changed.png');
  await notice.getByRole('button', { name: 'Cancel' }).click().catch(() => {});
  await undo();
  const restored = (await html()) === baseline;
  check('R6-refuses-when-source-changed', shown && /Source changed/.test(msg) && unchanged && offers && restored, { shown, msg: msg.split('\n')[0], unchanged, offers, restoredAfterUndo: restored });
} catch (e) { check('R6-refuses-when-source-changed', false, String(e.message || e).split('\n')[0]); await shot(page, 'R6-error.png'); }

// ---------- R7: after Insert before was undone, the card still applies at the old place ----------
// V1 did Insert before (R2) and it was undone (R3): its live range followed the
// insert and was mapped back by the Undo (never a search).
try {
  await settle();
  const _c = cardBy(KEY[0]); await _c.ready; const art = _c.loc;
  await (await cardBtn(art, 'Insert before')).click();
  const notMoved = await flashSeen(art, 'Inserted before');
  const againP0 = await paraText(0);
  await settle();
  await undo();
  const back1 = (await html()) === baseline;
  await settle();
  await (await cardBtn(art, /^Replace$/)).click();
  const replaced = await flashSeen(art, 'Replaced');
  const repP0 = await paraText(0);
  await shot(page, '07b-undo-then-replace.png');
  await settle();
  await undo();
  const back2 = (await html()) === baseline;
  check('R7-undo-then-replace-and-reinsert', notMoved && againP0 === `${LEAD} ${V[0]} ${TARGET} ${TAIL}` && back1 && replaced && repP0 === `${LEAD} ${V[0]} ${TAIL}` && back2,
    { notMoved, againP0, back1, replaced, repP0, back2 });
} catch (e) { check('R7-undo-then-replace-and-reinsert', false, String(e.message || e).split('\n')[0]); await shot(page, 'R7-error.png'); }

// ---------- W1: Related Words ----------
try {
  await settle();
  // Drag across the word (the selection toolbar opens on a mouse selection).
  // The earlier sentence toolbar floats over paragraph 2: dismiss it like a user would.
  await page.keyboard.press('Escape');
  await page.getByRole('toolbar', { name: /selection tools/i }).waitFor({ state: 'hidden', timeout: 3000 }).catch(() => {});
  await dragSelect('grey', 1);
  await sleep(400);
  const bar = page.getByRole('toolbar', { name: /Word selection tools/i });
  await bar.waitFor({ state: 'visible', timeout: 5000 });
  let rw = bar.getByRole('button', { name: 'Related Words', exact: true });
  if (!(await rw.count())) { await bar.getByRole('button', { name: /^More/ }).click(); rw = bar.getByRole('button', { name: 'Related Words', exact: true }); }
  await rw.click();
  // Related Words may open a panel with a Generate step; the card arrives in History.
  const gotCard = await page.waitForFunction(() => window.__DC__.useHistoryStore.getState().cards.some((c) => c.tool === 'describe' && c.status === 'complete'), null, { timeout: 8000 }).then(() => true, () => false);
  if (!gotCard) {
    const gen = page.getByRole('button', { name: /^(Generate|Find related words|Run)/i }).first();
    if (await gen.count()) await gen.click();
    await page.waitForFunction(() => window.__DC__.useHistoryStore.getState().cards.some((c) => c.tool === 'describe' && c.status === 'complete'), null, { timeout: 20000 });
  }
  await sleep(500);
  const rwCard = await page.evaluate(() => window.__DC__.useHistoryStore.getState().cards.find((c) => c.tool === 'describe'));
  const art = page.locator('article').filter({ has: page.getByRole('group', { name: 'Pick a word' }) }).first();
  const disabledBeforePick = await cardProbe(art, 'Insert before', (el) => el.isDisabled());
  await art.getByRole('button', { name: 'ashen', exact: true }).click();
  await shot(page, '08-related-words-picked.png');
  const beforeW = await html();
  await (await cardBtn(art, 'Insert before')).click();
  const flash = await flashSeen(art, 'Inserted before');
  const p1 = await paraText(1);
  await shot(page, '09-related-words-insert-before.png');
  await settle();
  await undo();
  const undone = (await html()) === beforeW;
  await settle();
  await art.getByRole('button', { name: 'pewter', exact: true }).click();
  await (await cardBtn(art, 'Insert after')).click();
  const p1After = await paraText(1);
  await shot(page, '10-related-words-insert-after.png');
  await settle();
  await undo();
  const undone2 = (await html()) === beforeW;
  check('W1-related-words-insert-before', rwCard?.beforeSnippet === 'grey' && disabledBeforePick && flash
    && p1 === 'Fog rolled in from the Salt Reach in thick ashen grey sheets, swallowing the masts.'
    && undone && p1After === 'Fog rolled in from the Salt Reach in thick grey pewter sheets, swallowing the masts.' && undone2,
  { presetId: rwCard?.presetId, beforeSnippet: rwCard?.beforeSnippet, disabledBeforePick, flash, p1, undone, p1After, undone2 });
} catch (e) { check('W1-related-words-insert-before', false, String(e.message || e).split('\n')[0]); await shot(page, 'W1-error.png'); }

// ---------- M1: sibling cards — Insert before from A, then Replace from B ----------
try {
  await settle();
  await page.keyboard.press('Escape');
  const a = cardBy(KEY[0]); await a.ready;
  const b = cardBy(KEY[1]); await b.ready;
  const start = await html();
  const startOk = start === baseline;
  await (await cardBtn(a.loc, 'Insert before')).click();
  const flashA = await flashSeen(a.loc, 'Inserted before');
  const afterA = await paraText(0);
  const bRange = await liveRangeText(V[1]);
  const rwRange = await liveRangeText(RELATED);
  await settle();
  await (await cardBtn(b.loc, /^Replace$/)).click();
  const flashB = await flashSeen(b.loc, 'Replaced');
  const afterB = await paraText(0);
  await shot(page, '11-multicard-insert-before-A-then-replace-B.png');
  const restored = await undoUntil(baseline);
  check('M1-sibling-replace-after-other-card-insert-before', startOk && flashA && afterA === `${LEAD} ${V[0]} ${TARGET} ${TAIL}`
    && bRange === TARGET && rwRange === 'grey' && flashB && afterB === `${LEAD} ${V[0]} ${V[1]} ${TAIL}` && (await paraText(1)) === PARA2 && restored,
  { startOk, flashA, afterA, bRangeHolds: bRange, relatedWordsRangeHolds: rwRange, flashB, afterB, restored });
} catch (e) { check('M1-sibling-replace-after-other-card-insert-before', false, String(e.message || e).split('\n')[0]); await shot(page, 'M1-error.png'); }

// ---------- M2: ordinary typing above → B's Replace still exact ----------
try {
  await settle();
  const b = cardBy(KEY[1]); await b.ready;
  await caretAfter('rang twice before dawn.');
  await page.keyboard.type(' Gulls wheeled.', { delay: 25 });
  await page.keyboard.press('Escape');
  const typed = await paraText(0);
  const bRange = await liveRangeText(V[1]);
  await settle();
  await (await cardBtn(b.loc, /^Replace$/)).click();
  const flashB = await flashSeen(b.loc, 'Replaced');
  const afterB = await paraText(0);
  await shot(page, '12-multicard-typing-above-then-replace-B.png');
  const restored = await undoUntil(baseline);
  check('M2-replace-after-typing-above', typed === `${LEAD} Gulls wheeled. ${TARGET} ${TAIL}` && bRange === TARGET && flashB
    && afterB === `${LEAD} Gulls wheeled. ${V[1]} ${TAIL}` && restored,
  { typed, bRangeHolds: bRange, flashB, afterB, restored });
} catch (e) { check('M2-replace-after-typing-above', false, String(e.message || e).split('\n')[0]); await shot(page, 'M2-error.png'); }

// ---------- M3: typing inside B's text → B refuses honestly; Undo → B works ----------
try {
  await settle();
  const b = cardBy(KEY[1]); await b.ready;
  await caretAfter('Mara Voss');
  await page.keyboard.type(' quietly', { delay: 25 });
  await page.keyboard.press('Escape');
  const edited = await paraText(0);
  await settle();
  const before = await html();
  await (await cardBtn(b.loc, /^Replace$/)).click();
  const notice = b.loc.getByRole('status', { name: /Couldn.t find the original text/i });
  const shown = await notice.waitFor({ state: 'visible', timeout: 3000 }).then(() => true, () => false);
  const msg = shown ? await notice.innerText() : '';
  const unchanged = (await html()) === before;
  await shot(page, '13-multicard-edit-inside-B-refuses.png');
  await notice.getByRole('button', { name: 'Cancel' }).click().catch(() => {});
  const undone = await undoUntil(baseline);
  await settle();
  await (await cardBtn(b.loc, /^Replace$/)).click();
  const flashB = await flashSeen(b.loc, 'Replaced');
  const afterB = await paraText(0);
  await shot(page, '14-multicard-undo-then-replace-B.png');
  const restored = await undoUntil(baseline);
  check('M3-edit-inside-refuses-then-undo-works', edited === `${LEAD} Mara Voss quietly climbed the pier with the clasp in her fist. ${TAIL}`
    && shown && /Source changed/.test(msg) && unchanged && undone && flashB && afterB === `${LEAD} ${V[1]} ${TAIL}` && restored,
  { edited, shown, msg: msg.split('\n')[0], unchanged, undone, flashB, afterB, restored });
} catch (e) { check('M3-edit-inside-refuses-then-undo-works', false, String(e.message || e).split('\n')[0]); await shot(page, 'M3-error.png'); }

// ---------- P1–P3: typing while a Preview is showing ----------
const docText = () => page.evaluate(() => document.querySelector('.ProseMirror').editor.getText({ blockSeparator: '|' }));
/** What the writer sees (innerText skips the hidden original). */
const shownText = () => page.evaluate(() => document.querySelector('.ProseMirror').innerText.replace(/\s+/g, ' ').trim());
const purple = () => page.evaluate(() => [...document.querySelectorAll('.ProseMirror .dc-rewrite-preview')].map((e) => e.textContent));
async function previewFrom(art) {
  await (await cardBtn(art, 'Preview', {exact: true})).click();
  const flash = await flashSeen(art, 'Preview');
  await (await cardBtn(art, 'Clear preview', { exact: true })).waitFor({ state: 'visible', timeout: 3000 }); await closeCardMenu();
  return flash;
}
const ORIGINAL_TEXT = `${ORIGINAL_P0}|${PARA2}`;
try {
  await settle();
  const b = cardBy(KEY[1]); await b.ready;
  const startOk = (await html()) === baseline;
  const flashPv = await previewFrom(b.loc);
  const previewing = { doc: await docText(), shown: await shownText(), purple: await purple(), html: (await html()) === baseline };
  await shot(page, '15a-preview-purple.png');
  await settle();
  await caretAfter('rang twice before dawn.');
  await page.keyboard.type(' Gulls wheeled.', { delay: 25 });
  const typed = { doc: await docText(), shown: await shownText(), purple: await purple() };
  await shot(page, '15-preview-typing-above.png');
  await settle();
  await (await cardBtn(b.loc, 'Clear preview', {exact: true})).click();
  const flashClear = await flashSeen(b.loc, 'Preview cleared');
  const cleared = { doc: await docText(), purple: await purple() };
  await shot(page, '16-preview-cleared-after-typing.png');
  await settle();
  await (await cardBtn(b.loc, /^Replace$/)).click();
  const flashRep = await flashSeen(b.loc, 'Replaced');
  const replaced = await docText();
  const restored = await undoUntil(baseline, 8);
  const typedWant = `${LEAD} Gulls wheeled. ${TARGET} ${TAIL}|${PARA2}`;
  check('P1-type-above-while-previewing-then-clear-and-replace', startOk && flashPv
    && previewing.doc === ORIGINAL_TEXT && previewing.html && previewing.purple.join() === V[1]
    && previewing.shown.includes(`${LEAD} ${V[1]} ${TAIL}`) && !previewing.shown.includes(TARGET)
    && typed.doc === typedWant && typed.purple.join() === V[1] && typed.shown.includes(`dawn. Gulls wheeled. ${V[1]} ${TAIL}`)
    && flashClear && cleared.doc === typedWant && cleared.purple.length === 0
    && flashRep && replaced === `${LEAD} Gulls wheeled. ${V[1]} ${TAIL}|${PARA2}` && restored,
  { startOk, flashPv, previewing, typed, flashClear, cleared, flashRep, replaced, restored });
} catch (e) { check('P1-type-above-while-previewing-then-clear-and-replace', false, String(e.message || e).split('\n')[0]); await shot(page, 'P1-error.png'); }

try {
  await settle();
  const b = cardBy(KEY[1]); await b.ready;
  await previewFrom(b.loc);
  await settle();
  await caretAfter('rang twice before dawn.');
  await page.keyboard.type(' Gulls wheeled.', { delay: 25 });
  await settle();
  await (await cardBtn(b.loc, /^Replace$/)).click();
  const flashRep = await flashSeen(b.loc, 'Replaced');
  const replaced = await docText();
  const noPurple = (await purple()).length === 0;
  await shot(page, '17-preview-typing-above-then-replace.png');
  const restored = await undoUntil(baseline, 8);
  check('P2-type-above-while-previewing-then-replace', flashRep && noPurple && replaced === `${LEAD} Gulls wheeled. ${V[1]} ${TAIL}|${PARA2}` && restored,
    { flashRep, noPurple, replaced, restored });
} catch (e) { check('P2-type-above-while-previewing-then-replace', false, String(e.message || e).split('\n')[0]); await shot(page, 'P2-error.png'); }

try {
  await settle();
  const b = cardBy(KEY[1]); await b.ready;
  await previewFrom(b.loc);
  await settle();
  await caretAfter(TARGET);
  await page.keyboard.type(' Then.', { delay: 25 });
  await settle();
  await caretAfter('before dawn. ');
  await page.keyboard.type('Look. ', { delay: 25 });
  const edges = { doc: await docText(), shown: await shownText(), purple: await purple() };
  await shot(page, '18-preview-typing-at-both-edges.png');
  const undone = await undoUntil(baseline, 12);
  const afterUndo = { doc: await docText(), purple: await purple() };
  await settle();
  await (await cardBtn(b.loc, 'Clear preview', {exact: true})).click();
  const flashClear = await flashSeen(b.loc, 'Preview cleared');
  const finalOk = (await html()) === baseline && (await purple()).length === 0;
  check('P3-type-at-preview-edges-and-undo-keeps-preview', edges.doc === `${LEAD} Look. ${TARGET} Then. ${TAIL}|${PARA2}`
    && edges.purple.join() === V[1] && edges.shown.includes(`dawn. Look. ${V[1]} Then. ${TAIL}`)
    && undone && afterUndo.doc === ORIGINAL_TEXT && afterUndo.purple.join() === V[1] && flashClear && finalOk,
  { edges, undone, afterUndo, flashClear, finalOk });
} catch (e) { check('P3-type-at-preview-edges-and-undo-keeps-preview', false, String(e.message || e).split('\n')[0]); await shot(page, 'P3-error.png'); }

// ---------- V1: purple in several themes ----------
try {
  await settle();
  const b = cardBy(KEY[1]); await b.ready;
  const rows = [];
  for (const theme of ['blossom', 'lavender-fog', 'midnight-ink']) {
    await page.evaluate((t) => window.__DC__.useSettingsStore.getState().setThemeId(t), theme);
    await sleep(300);
    if (!(await cardProbe(b.loc, /^(Clear preview|Preview)$/, (el) => el.textContent().then((t) => /Clear preview/.test(t))))) await previewFrom(b.loc);
    const st = await page.evaluate(() => {
      const el = document.querySelector('.ProseMirror .dc-rewrite-preview');
      if (!el) return null;
      const cs = getComputedStyle(el);
      const rgb = (c) => (c.match(/[\d.]+/g) || []).slice(0, 4).map(Number);
      const lum = ([r, g, b]) => [r, g, b].map((v) => { const s = v / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; }).reduce((a, v, i) => a + v * [0.2126, 0.7152, 0.0722][i], 0);
      const fg = rgb(cs.color); const bg = rgb(cs.backgroundColor);
      const [x, y] = [lum(fg), lum(bg)];
      const r = el.getBoundingClientRect();
      return { theme: document.documentElement.dataset.theme, color: cs.color, background: cs.backgroundColor, shadow: cs.boxShadow,
        contrast: +((Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)).toFixed(2),
        purpleBg: bg[2] > bg[1] + 20 && bg[0] > bg[1] && (bg[3] === undefined || bg[3] > 0.9),
        purpleFg: fg[2] > fg[1] && fg[0] > fg[1] - 5, visible: r.width > 0 && r.height > 0, text: el.textContent };
    });
    await page.locator('.ProseMirror').first().screenshot({ path: path.join(OUT, `19-preview-purple-${theme}.png`) });
    shots.push(path.join(OUT, `19-preview-purple-${theme}.png`));
    rows.push({ theme, ...st });
  }
  await (await cardBtn(b.loc, 'Clear preview', {exact: true})).click();
  await page.evaluate(() => window.__DC__.useSettingsStore.getState().setThemeId('blossom'));
  await sleep(300);
  check('V1-preview-purple-in-themes', rows.length === 3 && rows.every((r) => r.visible && r.purpleBg && r.purpleFg && r.contrast >= 4.5 && r.text === V[1] && r.theme === r.theme)
    && (await html()) === baseline, rows);
} catch (e) { check('V1-preview-purple-in-themes', false, String(e.message || e).split('\n')[0]); await shot(page, 'V1-error.png'); }

// ---------- S: nothing a Preview shows is ever persisted ----------
const activeDocId = () => page.evaluate(() => window.__DC__.useProjectStore.getState().activeDocumentId);
const diskBody = (id) => page.evaluate(async (id) => {
  const { projectsApi } = await import('/src/domain/projects/api.ts');
  return (await projectsApi.getDocument(id)).body;
}, id);
const journalBodies = () => page.evaluate(() => {
  const out = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && k.startsWith('dc.journal.v1.')) out.push(localStorage.getItem(k) || '');
  }
  return out;
});
const leaked = (s) => s.includes(V[1]) || s.includes('gone quiet');
let ch1 = null;
try {
  await settle();
  ch1 = await activeDocId();
  const b = cardBy(KEY[1]); await b.ready;
  await previewFrom(b.loc);
  await settle();
  // (a) Programmatic caret (focus restored from a card button): the path
  // where the browser's caret used to drift next to the Preview.
  await caretAfter(TAIL);
  await page.keyboard.type(' Autosaved.', { delay: 20 });
  await sleep(1500); // autosave timer (600 ms) + write
  const auto = await diskBody(ch1);
  const jAuto = await journalBodies();
  // (b) Like a writer: click just right of the paragraph's last word, then End.
  const endPt = await page.evaluate((needle) => {
    const ed = document.querySelector('.ProseMirror').editor;
    let pos = -1; ed.state.doc.descendants((n, p) => { if (pos < 0 && n.isText) { const i = n.text.indexOf(needle); if (i >= 0) pos = p + i + needle.length; } });
    const c = ed.view.coordsAtPos(pos, -1); const box = ed.view.dom.getBoundingClientRect();
    return { x: Math.min(c.right + 12, box.right - 6), y: (c.top + c.bottom) / 2 };
  }, 'Autosaved.');
  await page.mouse.click(endPt.x, endPt.y);
  await page.keyboard.press('End');
  await sleep(150);
  await page.keyboard.type(' Saved.', { delay: 20 });
  await page.keyboard.press('Control+s');
  await sleep(600);
  const saved = await diskBody(ch1);
  const jSaved = await journalBodies();
  const stillPreview = (await purple()).join() === V[1];
  await (await cardBtn(b.loc, 'Clear preview', {exact: true})).click();
  const restored = await undoUntil(baseline, 30);
  await sleep(1500);
  const back = await diskBody(ch1);
  check('S3-autosave-and-ctrl-s-while-previewing-save-original', auto === `<p>${ORIGINAL_P0} Autosaved.</p><p>${PARA2}</p>`
    && saved === `<p>${ORIGINAL_P0} Autosaved. Saved.</p><p>${PARA2}</p>`
    && ![...jAuto, ...jSaved].some(leaked) && stillPreview && restored && back === baseline,
  { auto, saved, journal: [...jAuto, ...jSaved].map((j) => j.slice(0, 160)), stillPreview, restored, backToBaseline: back === baseline });
} catch (e) { check('S3-autosave-and-ctrl-s-while-previewing-save-original', false, String(e.message || e).split('\n')[0]); await shot(page, 'S3-error.png'); }

try {
  await settle();
  const ch1Title = await page.evaluate((id) => window.__DC__.useProjectStore.getState().documents.find((d) => d.id === id)?.title, ch1);
  await page.evaluate(async () => { await window.__DC__.useProjectStore.getState().createDocument('Chapter Two Smoke'); });
  await sleep(500);
  const ch2 = await activeDocId();
  if (ch2 === ch1) throw new Error('second chapter not selected');
  await page.evaluate(async (id) => { await window.__DC__.useProjectStore.getState().selectDocument(id); }, ch1);
  await page.waitForFunction((id) => window.__DC__.useProjectStore.getState().activeDocumentId === id && !!document.querySelector('.ProseMirror')?.editor?.getText().includes('Mara Voss'), ch1);
  await sleep(500);
  const b = cardBy(KEY[1]); await b.ready;
  await previewFrom(b.loc);
  await settle();
  await caretAfter(TAIL);
  await page.keyboard.type(' Leaving.', { delay: 20 });
  // Real sidebar click on the other chapter (store fallback if the row isn't found).
  const row = page.getByText('Chapter Two Smoke', { exact: true }).first();
  let via = 'sidebar-click';
  if (await row.isVisible().catch(() => false)) await row.click();
  else { via = 'store'; await page.evaluate(async (id) => { await window.__DC__.useProjectStore.getState().selectDocument(id); }, ch2); }
  await page.waitForFunction((id) => window.__DC__.useProjectStore.getState().activeDocumentId === id, ch2);
  await sleep(900);
  const disk = await diskBody(ch1);
  const journal = await journalBodies();
  const notice = await flashSeen(b.loc, 'Preview closed when you left the chapter — original kept');
  await shot(page, '20-switched-chapter-preview-closed.png');
  const ch1Row = page.getByText(ch1Title || '', { exact: true }).first();
  if (ch1Title && (await ch1Row.isVisible().catch(() => false))) await ch1Row.click();
  else await page.evaluate(async (id) => { await window.__DC__.useProjectStore.getState().selectDocument(id); }, ch1);
  await page.waitForFunction((id) => window.__DC__.useProjectStore.getState().activeDocumentId === id && !!document.querySelector('.ProseMirror')?.editor?.getText().includes('Mara Voss'), ch1);
  await sleep(600);
  const backDoc = await docText();
  const backShown = await shownText();
  const backPurple = await purple();
  const b2 = cardBy(KEY[1]); await b2.ready;
  const offersPreview = await cardProbe(b2.loc, 'Preview', (el) => el.isVisible(), { exact: true });
  await shot(page, '21-back-to-chapter-original.png');
  const want = `<p>${ORIGINAL_P0} Leaving.</p><p>${PARA2}</p>`;
  check('S1-switch-chapter-while-previewing-disk-holds-original', disk === want && !leaked(disk) && !journal.some(leaked) && notice
    && backDoc === `${ORIGINAL_P0} Leaving.|${PARA2}` && !leaked(backShown) && backPurple.length === 0 && offersPreview,
  { via, ch1Title, disk, journal: journal.map((j) => j.slice(0, 160)), notice, backDoc, backPurple, offersPreview });
} catch (e) { check('S1-switch-chapter-while-previewing-disk-holds-original', false, String(e.message || e).split('\n')[0]); await shot(page, 'S1-error.png'); }

try {
  await settle();
  const b = cardBy(KEY[1]); await b.ready;
  await previewFrom(b.loc);
  await settle();
  await caretAfter('Leaving.');
  await page.keyboard.type(' Reload.', { delay: 20 });
  await shot(page, '22-before-reload-previewing.png');
  const pid = await page.evaluate(() => window.__DC__.useProjectStore.getState().activeProjectId);
  await page.reload({ waitUntil: 'domcontentloaded' }); // mid-autosave: crash-recovery path
  let step = 'boot-after-reload';
  globalThis.__s2step = () => step;
  await page.waitForFunction(() => window.__DC__?.useProjectStore, null, { timeout: 30000 });
  await sleep(800);
  step = 'read-disk';
  const diskAfter = await diskBody(ch1);
  const journal = await journalBodies();
  // After a reload the app starts on Home: open the project like a writer.
  step = 'open-project-from-home';
  if (!(await page.locator('.ProseMirror').count())) {
    await page.getByText('Insert Before Smoke', { exact: true }).first().click();
    await page.waitForSelector('.ProseMirror', { timeout: 15000 });
  }
  if ((await page.evaluate(() => window.__DC__.useProjectStore.getState().activeProjectId)) !== pid) throw new Error('wrong project reopened');
  step = 'select-chapter';
  await page.evaluate(async (id) => { await window.__DC__.useProjectStore.getState().selectDocument(id); }, ch1);
  step = 'wait-editor';
  await page.waitForFunction(() => !!document.querySelector('.ProseMirror')?.editor?.getText().includes('Mara Voss'));
  await sleep(1200);
  const reopened = await docText();
  const reopenedShown = await shownText();
  const reopenedPurple = await purple();
  const diskFinal = await diskBody(ch1);
  await shot(page, '23-after-reload-original.png');
  check('S2-reload-while-previewing-never-persists-preview', !leaked(diskAfter) && !journal.some(leaked) && !leaked(diskFinal)
    && diskFinal.includes(`${TARGET} ${TAIL} Leaving.`) && reopened.startsWith(`${ORIGINAL_P0} Leaving.`) && !leaked(reopenedShown) && reopenedPurple.length === 0,
  { diskAfter, journal: journal.map((j) => j.slice(0, 160)), reopened, reopenedPurple, diskFinal });
} catch (e) {
  const st = await page.evaluate(() => ({ pid: window.__DC__?.useProjectStore.getState().activeProjectId, doc: window.__DC__?.useProjectStore.getState().activeDocumentId, pm: !!document.querySelector('.ProseMirror'), text: document.querySelector('.ProseMirror')?.editor?.getText().slice(0, 80), body: document.body.innerText.slice(0, 200) })).catch(() => null);
  check('S2-reload-while-previewing-never-persists-preview', false, { err: String(e.message || e).split('\n')[0], step: globalThis.__s2step?.(), st });
  await shot(page, 'S2-error.png');
}

// ---------- V2: a Preview across paragraphs reads as one line (as after Replace) ----------
try {
  await settle();
  const MID = 'The lamps along the quay guttered out one by one.';
  await page.evaluate(async () => {
    window.__DC__.useShellStore.setState({ rightSidebarCollapsed: false, rightSidebarTab: 'history' });
    await window.__DC__.useOllamaStatusStore.getState().refresh();
  });
  await page.waitForFunction(() => window.__DC__.canUseAi(), null, { timeout: 10000 });
  await page.evaluate((h) => document.querySelector('.ProseMirror').editor.chain().setMeta('addToHistory', false).setContent(h, { emitUpdate: true }).run(),
    `<p>Before line.</p><p>${ORIGINAL_P0}</p><p>${MID}</p><p>${PARA2}</p><p>After line.</p>`);
  await sleep(700);
  const before = await html();
  // Glyph-to-glyph gap between two ordinary paragraphs (PARA2's last line → "After line.").
  const glyphGap = () => page.evaluate(() => {
    const ps = [...document.querySelectorAll('.ProseMirror > p')];
    const lastP = ps[ps.length - 2]; const afterP = ps[ps.length - 1];
    const tn = [...lastP.childNodes].reverse().find((n) => n.nodeType === 3 && n.textContent.trim());
    const r = document.createRange(); r.setStart(tn, tn.textContent.length - 1); r.setEnd(tn, tn.textContent.length);
    const a = document.createRange(); a.selectNodeContents(afterP.firstChild);
    return a.getClientRects()[0].top - r.getBoundingClientRect().bottom;
  });
  const normalGap = await glyphGap();
  // Real drag: from the start of TARGET (para 1) to just after "Fog rolled in" (para 3).
  const pts = await page.evaluate(({ TARGET }) => {
    const ed = document.querySelector('.ProseMirror').editor;
    const find = (needle, end) => { let pos = -1; ed.state.doc.descendants((n, p) => { if (pos < 0 && n.isText) { const i = n.text.indexOf(needle); if (i >= 0) pos = p + i + (end ? needle.length : 0); } }); return pos; };
    const a = ed.view.coordsAtPos(find(TARGET, false), 1); const b = ed.view.coordsAtPos(find('Fog rolled in', true), -1);
    return { x1: a.left + 1, y1: (a.top + a.bottom) / 2, x2: b.left - 0.5, y2: (b.top + b.bottom) / 2 };
  }, { TARGET });
  await page.mouse.move(pts.x1, pts.y1); await page.mouse.down();
  await page.mouse.move((pts.x1 + pts.x2) / 2, (pts.y1 + pts.y2) / 2, { steps: 6 });
  await page.mouse.move(pts.x2, pts.y2, { steps: 6 }); await page.mouse.up();
  await sleep(400);
  // History now survives the mid-run reload, so wait for ONE MORE rewrite card (not for total cards).
  const nCards = await page.evaluate(() => window.__DC__.useHistoryStore.getState().cards.filter((c) => c.tool === 'rewrite' && c.status === 'complete').length) + 1;
  const bar = page.getByRole('toolbar', { name: /selection tools/i });
  await bar.waitFor({ state: 'visible', timeout: 5000 });
  await bar.getByRole('button', { name: 'Rewrite', exact: true }).click();
  const rephrase = page.getByRole('button', { name: /^Rephrase/ }).or(page.getByRole('menuitem', { name: /^Rephrase/ })).first();
  await rephrase.waitFor({ state: 'visible', timeout: 5000 });
  await rephrase.click();
  await page.waitForFunction((n) => window.__DC__.useHistoryStore.getState().cards.filter((c) => c.tool === 'rewrite' && c.status === 'complete').length >= n, nCards, { timeout: 20000 });
  await sleep(600);
  const spanning = await page.evaluate(() => window.__DC__.useHistoryStore.getState().cards.filter((c) => c.tool === 'rewrite' && (c.beforeSnippet || '').includes('Fog rolled in')).map((c) => c.beforeSnippet));
  const card = cardBy('one by one. Fog rolled in'); if (!(await card.ready)) throw new Error('no multi-paragraph card: ' + JSON.stringify({ spanning, articles: await page.evaluate(() => [...document.querySelectorAll('article')].slice(0, 2).map((a) => a.textContent.slice(0, 300))) }));
  await previewFrom(card.loc);
  await sleep(300);
  const m = await page.evaluate(() => {
    const w = document.querySelector('.ProseMirror .dc-rewrite-preview');
    const wr = [...w.getClientRects()]; const wLast = wr[wr.length - 1];
    const last = [...document.querySelectorAll('.ProseMirror > p')].find((p) => p.textContent.includes('from the Salt Reach'));
    const tail = [...last.childNodes].find((n) => n.nodeType === 3 && n.textContent.trim());
    const r = document.createRange(); r.setStart(tail, 1); r.setEnd(tail, 2);
    const t = r.getBoundingClientRect();
    const hiddenBlocks = [...document.querySelectorAll('.ProseMirror .dc-rewrite-preview-source-block')].map((b) => b.textContent);
    const pt = document.elementFromPoint(t.left + 2, (t.top + t.bottom) / 2);
    const chain = []; for (let e = pt; e && e !== document.body && chain.length < 5; e = e.parentElement) chain.push(e.tagName + '.' + String(e.className).slice(0, 60) + ' bg=' + getComputedStyle(e).backgroundColor);
    const ws = window.getSelection();
    const diag = { chain, sel: ws.toString().slice(0, 80), selRects: ws.rangeCount ? [...ws.getRangeAt(0).getClientRects()].length : 0, pm: [document.querySelector('.ProseMirror').editor.state.selection.from, document.querySelector('.ProseMirror').editor.state.selection.to], active: document.activeElement?.tagName + '.' + String(document.activeElement?.className).slice(0, 30) };
    return { diag, noStraySelection: ws.toString() === '', rewrite: w.textContent, tailStart: tail.textContent.slice(0, 20), sameLine: Math.abs(t.top - wLast.top) < 4, afterWidget: t.left >= wLast.right - 1,
      hiddenBlocks, shown: document.querySelector('.ProseMirror').innerText.replace(/\s+/g, ' ').trim() };
  });
  const joinedGap = await glyphGap();
  // Indent-paragraphs mode: x of the joined line's first glyph (html class toggled just for the probe).
  const indentX = () => page.evaluate(() => {
    document.documentElement.classList.add('dc-indent-paragraphs');
    const p = [...document.querySelectorAll('.ProseMirror > p')].find((e) => e.textContent.startsWith('The harbor bell'));
    const tn = [...p.childNodes].find((n) => n.nodeType === 3 && n.textContent.trim());
    const r = document.createRange(); r.setStart(tn, 0); r.setEnd(tn, 1);
    const x = r.getBoundingClientRect().left - p.getBoundingClientRect().left;
    document.documentElement.classList.remove('dc-indent-paragraphs');
    return x;
  });
  const pvIndent = await indentX();
  const docSame = (await html()) === before;
  await page.locator('.ProseMirror').first().screenshot({ path: path.join(OUT, '24-multi-paragraph-preview-inline.png') });
  shots.push(path.join(OUT, '24-multi-paragraph-preview-inline.png'));
  await settle();
  await (await cardBtn(card.loc, /^Replace$/)).click();
  const flashRep = await flashSeen(card.loc, 'Replaced');
  const replaced = await docText();
  await page.locator('.ProseMirror').first().screenshot({ path: path.join(OUT, '25-multi-paragraph-after-replace.png') });
  shots.push(path.join(OUT, '25-multi-paragraph-after-replace.png'));
  const repIndent = await indentX();
  const wantLine = `${LEAD} ${m.rewrite} from the Salt Reach in thick grey sheets, swallowing the masts.`;
  check('V2-multi-paragraph-preview-inline-like-replace', spanning.length > 0 && m.sameLine && m.afterWidget && m.noStraySelection && m.hiddenBlocks.join() === MID
    && m.shown.startsWith(`Before line. ${wantLine}`) && docSame && Math.abs(joinedGap - normalGap) <= 3
    && flashRep && replaced === `Before line.|${wantLine}|After line.` && repIndent > 10 && Math.abs(pvIndent - repIndent) <= 1,
  { spanning: spanning.slice(0, 1), ...m, normalGap: +normalGap.toFixed(1), joinedGap: +joinedGap.toFixed(1), pvIndent: +pvIndent.toFixed(1), repIndent: +repIndent.toFixed(1), docSame, flashRep, replaced });
} catch (e) { check('V2-multi-paragraph-preview-inline-like-replace', false, String(e.message || e).split('\n')[0]); await shot(page, 'V2-error.png'); }

check('Z-no-page-errors', pageErrors.length === 0, pageErrors.slice(0, 5));
check('Z-ai-prompts-selection-only', chatLog.length > 0 && chatLog.every((c) => !c.hasPara2), chatLog);
fs.writeFileSync(JSON_OUT, JSON.stringify({ base: BASE, results, shots, chatLog, pageErrors }, null, 1));
const all = Object.values(results).every((r) => r.pass);
console.log(all ? `ALL PASS (${Object.keys(results).length} checks)` : 'SOME FAIL');
await browser.close();
process.exit(all ? 0 : 1);
