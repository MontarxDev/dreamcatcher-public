// usage: DC_BASE=... DESIGN_SHOT=<name> node design-shot.mjs <scenario>[,scenario] ; writes design-shots/<name>-<scenario>-<vp>.png
import fs from 'fs';
import { launch, setup, sleep } from './ctxmenu/common.mjs';
const BASE = process.env.DC_BASE; const NAME = process.env.DESIGN_SHOT || 'x';
const OUT = '/workspace/DreamCatcher-QA/design-shots'; fs.mkdirSync(OUT, { recursive: true });
const VP = (process.env.DC_VP || '1280x800').split('x').map(Number);
const THEME = process.env.DC_THEME || 'blossom';
const scen = (process.argv[2] || 'editor').split(',');
const { browser, page, errors } = await launch({ width: VP[0], height: VP[1] });
await setup(page, BASE);
await page.evaluate((th) => { const DC = window.__DC__; DC.useSettingsStore.getState().completeTutorial(); DC.useShellStore.getState().setTutorialOpen(false); DC.useSettingsStore.getState().setThemeId(th); }, THEME);
await sleep(400);
const shot = async (n) => { const p = `${OUT}/${NAME}-${n}-${VP.join('x')}${THEME === 'blossom' ? '' : '-' + THEME}.png`; await page.screenshot({ path: p }); console.log(p); };
for (const s of scen) {
  if (s === 'editor') { await page.click('.ProseMirror'); await page.keyboard.press('Control+End'); await sleep(400); await shot('editor'); }
  if (s === 'editor-blur') { await page.evaluate(() => document.activeElement?.blur()); await page.mouse.click(5, 5); await sleep(400); await shot('editor-blurred'); }
  if (s === 'home') { await page.evaluate(() => window.__DC__.useShellStore.getState().goHome()); await sleep(500); await shot('home'); }
  if (s === 'sidebar') { await page.evaluate(async () => { const P = () => window.__DC__.useProjectStore.getState(); await P().createDocument('Chapter 3 — Third', 'document'); }); await page.mouse.move(120, 200); await sleep(500); await shot('sidebar'); }
  if (s === 'sidebar-wide') { await page.evaluate(() => window.__DC__.useShellStore.getState().setLeftWidth(340)); await sleep(500); await shot('sidebar-wide'); }
  if (s === 'select') { await page.click('.ProseMirror p', { clickCount: 3 }); await sleep(600); await shot('selected'); }
  if (s === 'empty') { await page.evaluate(async () => { const DC = window.__DC__; const P = () => DC.useProjectStore.getState(); const pr = await P().createProject('Fresh'); await P().openProject(pr.id); DC.useShellStore.getState().openEditor(); }); await sleep(900); await shot('empty'); }
}
console.log('pageErrors', errors.length, errors.slice(0, 3));
await browser.close();
