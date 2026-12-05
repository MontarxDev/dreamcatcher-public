// usage: DC_BASE=... DESIGN_SHOT=<prefix> [DC_THEME=..] node home-cards-shot.mjs
import fs from 'fs';
import { launch, setup, sleep } from './ctxmenu/common.mjs';
const BASE = process.env.DC_BASE; const NAME = process.env.DESIGN_SHOT || 'x';
const THEME = process.env.DC_THEME || 'blossom';
const OUT = '/workspace/DreamCatcher-QA/design-shots'; fs.mkdirSync(OUT, { recursive: true });
const { browser, page, errors } = await launch({ width: 1280, height: 800 });
await setup(page, BASE);
await page.evaluate(async (th) => {
  const DC = window.__DC__; DC.useSettingsStore.getState().completeTutorial(); DC.useShellStore.getState().setTutorialOpen(false); DC.useSettingsStore.getState().setThemeId(th);
  const P = () => DC.useProjectStore.getState();
  const a = await P().createProject('The Salt Road');
  const d = await (await import('/src/domain/projects/api.ts')).projectsApi.listDocuments(a.id);
  if (d[0]) await (await import('/src/domain/projects/api.ts')).projectsApi.updateDocumentBody(d[0].id, '<p>Mara counted the lanterns along the harbour wall, one for each boat that had not come home.</p>');
  const b = await P().createProject('Untitled Draft');
  const S = DC.useSeriesStore?.getState?.();
  if (S) S.setProjectSeriesByName(a.id, 'Tidewater Saga');
  await P().loadProjects?.();
}, THEME);
await sleep(300);
await page.evaluate(() => window.__DC__.useShellStore.getState().goHome()); await sleep(1200);
await page.screenshot({ path: `${OUT}/${NAME}-home-1280x800.png` });
console.log('pageErrors', errors.length);
await browser.close();
