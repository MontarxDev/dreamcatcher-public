import { launch, setup, sleep } from './ctxmenu/common.mjs';
const { browser, page, errors } = await launch({ width: 1280, height: 800 });
await setup(page, process.env.DC_BASE);
await page.evaluate(() => { window.__DC__.useSettingsStore.getState().completeTutorial(); window.__DC__.useShellStore.getState().setTutorialOpen(false); });
const out = '/workspace/DreamCatcher-QA/design-shots/' + process.env.DESIGN_SHOT;
for (const vp of [{ width: 1280, height: 800 }, { width: 1024, height: 640 }]) {
  await page.setViewportSize(vp);
  await page.evaluate(() => window.__DC__.useBibleStore.getState().openModal('overview'));
  await sleep(600);
  await page.screenshot({ path: `${out}-bible-${vp.width}x${vp.height}.png` });
  const t = page.getByTestId('bible-actions-trigger');
  if (await t.count()) { await t.click(); await sleep(300); await page.screenshot({ path: `${out}-bible-menu-${vp.width}x${vp.height}.png` }); await page.keyboard.press('Escape'); }
  const hb = await page.evaluate(() => { const d = document.querySelector('[role=dialog]'); const bar = d.querySelector('input[aria-label="Search Story Bible"]').parentElement; return { toolbarHeight: Math.round(bar.getBoundingClientRect().height), buttons: [...bar.querySelectorAll('button, label')].map((b) => (b.innerText || b.getAttribute('aria-label') || '').trim().slice(0, 30)) }; });
  console.log(vp.width + 'x' + vp.height, JSON.stringify(hb));
  await page.evaluate(() => window.__DC__.useBibleStore.getState().closeModal()); await sleep(300);
}
console.log('errors', errors.length);
await browser.close();
