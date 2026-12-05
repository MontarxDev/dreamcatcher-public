import { launch, setup, sleep } from './ctxmenu/common.mjs';
const { browser, page, errors } = await launch({ width: 1280, height: 800 });
await setup(page, process.env.DC_BASE);
await page.evaluate(() => { window.__DC__.useSettingsStore.getState().completeTutorial(); window.__DC__.useShellStore.getState().setTutorialOpen(false); });
await sleep(400);
const out = '/workspace/DreamCatcher-QA/design-shots/' + process.env.DESIGN_SHOT;
await page.screenshot({ path: `${out}-statusbar-1280x800.png`, clip: { x: 0, y: 680, width: 1280, height: 120 } });
const t = page.getByTestId('status-overflow');
if (await t.count()) { await t.click(); await sleep(300); await page.screenshot({ path: `${out}-statuspopover-1280x800.png`, clip: { x: 0, y: 560, width: 700, height: 240 } }); }
console.log('buttons in bar:', await page.evaluate(() => [...document.querySelector('[data-testid=status-focus]').parentElement.querySelectorAll('button')].map((b) => b.getAttribute('data-testid') || b.textContent.trim().slice(0, 20))));
console.log('errors', errors.length);
await browser.close();
