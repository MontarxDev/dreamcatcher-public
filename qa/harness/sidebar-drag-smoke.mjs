// Design #2 smoke: sidebar resize (mouse + keyboard), persisted width across reload, drag-reorder + keyboard reorder persist, word counts.
import fs from 'fs';
import { launch, setup, sleep } from './ctxmenu/common.mjs';
const BASE = process.env.DC_BASE; const OUT = process.env.DC_OUT || '/workspace/DreamCatcher-QA/design-shots'; fs.mkdirSync(OUT, { recursive: true });
const NAME = process.env.DESIGN_SHOT || 'sidebar';
const checks = {}; const set = (id, pass, d) => { checks[id] = pass; console.log(`[${id}] ${pass ? 'PASS' : 'FAIL'} ${JSON.stringify(d).slice(0, 300)}`); };
const { browser, page, errors } = await launch({ width: 1280, height: 800 });
await setup(page, BASE);
await page.evaluate(() => { const DC = window.__DC__; DC.useSettingsStore.getState().completeTutorial(); DC.useShellStore.getState().setTutorialOpen(false); });
const titles = () => page.evaluate(() => [...document.querySelectorAll('[data-chapter-row]')].map((r) => r.querySelector('button[aria-describedby]')?.getAttribute('aria-label')));
const asideW = async () => { await sleep(350); return asideW0(); };
const asideW0 = () => page.evaluate(() => Math.round(document.querySelector('[data-testid=left-sidebar-aside]').getBoundingClientRect().width));
// add third chapter
await page.evaluate(async () => { const P = () => window.__DC__.useProjectStore.getState(); await P().createDocument('Chapter 3 — Third', 'document'); });
await sleep(500);
// words
const words = await page.locator('[data-testid=chapter-words]').allTextContents();
set('words-shown', words.length === 3 && /words?$/.test(words[0]), words);
set('totals', /3 chapters/.test(await page.locator('[data-testid=chapter-totals]').textContent()), await page.locator('[data-testid=chapter-totals]').textContent());
await page.screenshot({ path: `${OUT}/${NAME}-01-default.png` });
// mouse resize
const sep = page.getByRole('separator', { name: 'Resize chapter sidebar' });
const b = await sep.boundingBox();
const w0 = await asideW();
await page.mouse.move(b.x + b.width / 2, 400); await page.mouse.down(); await page.mouse.move(b.x + 120, 400, { steps: 8 }); await page.mouse.up();
const w1 = await asideW();
set('mouse-resize-wider', w1 > w0 + 80, { w0, w1 });
// min/max clamp
await page.mouse.move(b.x + 120, 400); const b2 = await sep.boundingBox();
await page.mouse.move(b2.x + 2, 400); await page.mouse.down(); await page.mouse.move(1000, 400, { steps: 6 }); await page.mouse.up();
const wmax = await asideW(); set('clamped-max', wmax <= Math.round(1280 * 0.34) + 1 && wmax <= 420, { wmax });
await page.mouse.move(600, 500);
// keyboard
await sep.focus(); await page.keyboard.press('Home'); const wmin = await asideW(); set('kbd-home-min', wmin === 180, { wmin });
await page.keyboard.press('ArrowRight'); const wk = await asideW(); set('kbd-arrow', wk === 196, { wk });
await page.keyboard.press('Shift+ArrowRight'); set('kbd-shift-arrow', (await asideW()) === 244, { w: await asideW() });
await sep.dblclick(); set('dblclick-reset', (await asideW()) === 240, { w: await asideW() });
// persist
await sep.focus(); await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight'); const wset = await asideW();
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__DC__?.useShellStore, null, { timeout: 30000 }); await sleep(500);
const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('dreamcatcher.shell') || '{}').state);
set('width-persisted-in-storage', stored?.leftWidth === wset, { stored, wset });
await page.evaluate(() => window.__DC__.useShellStore.getState().openEditor());
const persistedState = await page.evaluate(() => window.__DC__.useShellStore.getState().leftWidth);
set('width-restored-after-reload', persistedState === wset, { persistedState, wset });
// re-setup project (reload cleared in-memory api? memory api persists to localStorage)
await sleep(600);
const still = await titles(); 
if (!still.length) {
  await page.evaluate(async () => { const P = () => window.__DC__.useProjectStore.getState(); const ps = P().projects; await P().openProject(ps[0].id); window.__DC__.useShellStore.getState().openEditor(); });
  await sleep(800);
}
const t0 = await titles();
set('three-chapters-after-reload', t0.length === 3, t0);
// drag first grip below third row
const grips = page.locator('[data-chapter-grip]');
const g0 = await grips.nth(0).boundingBox(); const rows = await page.locator('[data-chapter-row]').evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom }; }));
await page.mouse.move(g0.x + g0.width / 2, g0.y + g0.height / 2); await page.mouse.down();
await page.mouse.move(g0.x + 8, rows[1].top + 20, { steps: 6 });
await page.screenshot({ path: `${OUT}/${NAME}-02-dragging.png` });
const indicator = await page.locator('[data-testid=chapter-drop-indicator]').count();
await page.mouse.move(g0.x + 8, rows[2].bottom + 10, { steps: 6 }); await page.mouse.up(); await sleep(600);
const t1 = await titles(); set('drag-moved-first-to-end', indicator === 1 && t1[2] === t0[0] && t1[0] === t0[1], { indicator, t0, t1 });
const activeAfterDrag = await page.evaluate(() => window.__DC__.useProjectStore.getState().activeDocumentId);
// keyboard reorder: focus last grip -> ArrowUp
const lastGrip = page.locator('[data-chapter-grip]').nth(2); await lastGrip.focus(); await page.keyboard.press('ArrowUp'); await sleep(500);
const t2 = await titles(); set('kbd-reorder-up', t2[1] === t1[2], { t1, t2 });
// persisted order after reload
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__DC__?.useProjectStore, null, { timeout: 30000 }); await sleep(600);
await page.evaluate(async () => { const P = () => window.__DC__.useProjectStore.getState(); const ps = P().projects; await P().openProject(ps[0].id); window.__DC__.useShellStore.getState().openEditor(); });
await sleep(800);
const t3 = await titles(); set('order-persisted-after-reload', JSON.stringify(t3) === JSON.stringify(t2), { t2, t3 });
// click title selects (no reorder)
await page.getByRole('button', { name: t3[1], exact: true }).click(); await sleep(300);
set('click-title-selects-not-reorder', JSON.stringify(await titles()) === JSON.stringify(t3), await titles());
await page.screenshot({ path: `${OUT}/${NAME}-03-after.png` });
set('no-page-errors', errors.length === 0, errors.slice(0, 3));
const fails = Object.entries(checks).filter(([, v]) => !v).length;
console.log(`SIDEBAR SMOKE ${Object.keys(checks).length - fails}/${Object.keys(checks).length}`);
await browser.close(); process.exit(fails ? 1 : 0);
