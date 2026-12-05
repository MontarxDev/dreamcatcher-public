// Story Bible "Character actions" (…) menu: open on the first and last card at several sizes; report clipping.
import { launch, setup, sleep } from './common.mjs';
import fs from 'fs';
const BASE = process.env.DC_BASE || 'http://127.0.0.1:5201';
const OUT = `/workspace/screenshots/ctxmenu-edge/${process.env.DC_TAG || 'bible'}`; fs.mkdirSync(OUT, { recursive: true });
const { browser, page } = await launch({ width: 1280, height: 800 });
await setup(page, BASE);
await page.evaluate(async () => {
  const DC = window.__DC__; const types = await import('/src/domain/bible/types.ts');
  const data = structuredClone(DC.useBibleStore.getState().data);
  data.characters = Array.from({ length: 14 }, (_, i) => types.newEmptyCharacter({ name: `Character ${i + 1}`, role: 'Supporting' }));
  DC.useBibleStore.getState().setData(data); await DC.useBibleStore.getState().persist?.();
});
const out = [];
for (const vp of [{ width: 1280, height: 800 }, { width: 1024, height: 640 }, { width: 800, height: 600 }, { width: 1280, height: 500 }]) {
  await page.setViewportSize(vp);
  await page.evaluate(() => window.__DC__.useBibleStore.getState().openModal('characters')); await sleep(500);
  for (const which of ['first', 'last']) {
    const btns = page.locator('[role=dialog] button[aria-label="Character actions"]');
    const n = await btns.count(); if (!n) { out.push({ vp, which, error: 'no action buttons' }); continue; }
    const b = which === 'first' ? btns.first() : btns.nth(n - 1);
    await b.scrollIntoViewIfNeeded(); await b.click(); await sleep(250);
    const m = await page.evaluate(() => {
      const menu = document.querySelector('[role=dialog] [role=menu]'); if (!menu) return { missing: true };
      const r = menu.getBoundingClientRect(); const items = [...menu.querySelectorAll('[role=menuitem]')];
      const hidden = items.filter((it) => { const q = it.getBoundingClientRect(); const h = document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2); return !(h && it.contains(h)); }).map((it) => it.innerText.trim());
      return { rect: [r.left, r.top, r.right, r.bottom].map(Math.round), vh: innerHeight, hidden };
    });
    const shot = `${OUT}/bible-character-menu-${which}-${vp.width}x${vp.height}.png`; await page.screenshot({ path: shot });
    out.push({ vp: `${vp.width}x${vp.height}`, which, ...m, shot });
    await page.keyboard.press('Escape'); await page.mouse.click(5, 5); await sleep(150);
    await page.evaluate(() => window.__DC__.useBibleStore.getState().openModal('characters')); await sleep(300);
  }
  await page.keyboard.press('Escape'); await sleep(200);
}
console.log(JSON.stringify(out, null, 1));
await browser.close();
