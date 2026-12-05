import { chromium } from 'playwright-core';
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const LONG_PARAS = Array.from({ length: 60 }, (_, i) => `<p>Paragraph ${i + 1}: Tina Marlow dragged the bolt-box across the gravel toward Lake Eufaula while Dell Pruitt watched from the rusted crane cab, counting gulls and waiting for the storm to break over the junkyard.</p>`).join('');
export async function launch(vp = { width: 1280, height: 800 }) {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const context = await browser.newContext({ viewport: vp });
  await context.route('**/*', (route) => { const u = route.request().url(); if (/:11434\//.test(u)) return route.abort('connectionrefused'); if (!/^https?:\/\/(127\.0\.0\.1|localhost)/.test(u) && !/^(data|blob):/.test(u)) return route.abort(); return route.continue(); });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  return { browser, context, page, errors };
}
export async function setup(page, BASE) {
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__DC__?.useProjectStore && window.__DC__?.useBibleStore, null, { timeout: 30000 });
  await sleep(800);
  await page.evaluate(async (LONG) => {
    const DC = window.__DC__; const P = () => DC.useProjectStore.getState();
    const project = await P().createProject('Edge Menus — Lake Eufaula');
    await P().openProject(project.id);
    let docs = P().documents.filter((d) => d.kind === 'document' && !d.deletedAt);
    while (docs.length < 2) { await P().createDocument('Untitled', 'document'); docs = P().documents.filter((d) => d.kind === 'document' && !d.deletedAt); }
    await P().renameDocument(docs[0].id, 'Chapter 1 — The Burn Pile');
    await P().persistDocumentBody(docs[0].id, LONG);
    await P().renameDocument(docs[1].id, 'Chapter 2 — Short');
    await P().persistDocumentBody(docs[1].id, '<p>Short chapter with Tina Marlow.</p>');
    await P().selectDocument(docs[0].id);
    DC.useShellStore.getState().openEditor?.();
  }, LONG_PARAS);
  await page.waitForSelector('.ProseMirror', { timeout: 15000 });
  await sleep(800);
}
