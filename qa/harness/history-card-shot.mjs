// usage: DC_BASE=... DESIGN_SHOT=<prefix> node history-card-shot.mjs
import fs from 'fs';
import { launch, setup, sleep } from './ctxmenu/common.mjs';
const BASE = process.env.DC_BASE; const NAME = process.env.DESIGN_SHOT || 'x';
const OUT = '/workspace/DreamCatcher-QA/design-shots'; fs.mkdirSync(OUT, { recursive: true });
const { browser, page, errors } = await launch({ width: 1280, height: 800 });
await setup(page, BASE);
await page.evaluate(() => { const DC = window.__DC__; DC.useSettingsStore.getState().completeTutorial(); DC.useShellStore.getState().setTutorialOpen(false); DC.useSettingsStore.getState().setThemeId('blossom'); DC.useShellStore.getState().setRightSidebarCollapsed(false); DC.useShellStore.getState().setRightSidebarTab('history'); });
await page.evaluate(() => {
  const H = window.__DC__.useHistoryStore.getState();
  const pid = window.__DC__.useProjectStore.getState().activeProjectId;
  const id = H.addPending({ projectId: pid, tool: 'rewrite', label: 'Rewrite • Punch up', promptSummary: 'x', beforeSnippet: 'the old blade', sourceFrom: 1, sourceTo: 5 });
  H.completeCard(id, 'The worn blade gleamed like a promise.');
  const id2 = H.addPending({ projectId: pid, tool: 'write', label: 'Write', promptSummary: 'y' });
  H.completeCard(id2, 'Rain hammered the tin roof while she counted the stairs.');
});
await sleep(700);
await page.screenshot({ path: `${OUT}/${NAME}-history-1280x800.png` });
const more = page.getByTestId('history-card-more').first();
if (await more.count()) { await more.click(); await sleep(400); await page.screenshot({ path: `${OUT}/${NAME}-history-menu-1280x800.png` }); }
console.log('pageErrors', errors.length);
await browser.close();
