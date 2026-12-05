// Prod-bundle smoke: import the 7-chapter PDF through the real UI (hidden file
// input) against `vite preview` of the production build; assert exact chapter
// boundaries. Offline: no AI, any cloud call is aborted.
import { chromium } from 'playwright-core';
import fs from 'fs';
const BASE = process.env.DC_BASE || 'http://127.0.0.1:5410';
const PDF = process.env.DC_PDF || 'src/domain/import/__fixtures__/greywater-point-7ch.pdf';
const SRC = fs.readFileSync(process.env.DC_MD || 'src/domain/import/__fixtures__/greywater-point-7ch.md', 'utf8');
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
let aiCalls = 0;
await ctx.route('**/*', (r) => { const u = r.request().url(); if (/^https?:\/\/(127\.0\.0\.1|localhost)/.test(u) || /^(data|blob):/.test(u)) return r.continue(); aiCalls++; return r.abort(); });
const page = await ctx.newPage();
page.setDefaultTimeout(20000);
const errs = []; page.on('pageerror', (e) => errs.push(String(e)));
await page.goto(BASE);
await page.waitForSelector('input[type=file]', { state: 'attached' });
const skip = page.getByRole('button', { name: /skip|close|got it|done/i }).first();
if (await skip.count()) await skip.click().catch(() => {});
await new Promise((r) => setTimeout(r, 400));
await page.locator('input[type=file]').first().setInputFiles(PDF);
// Wait for the editor with chapters.
await page.waitForFunction(() => /Chapter 7/.test(document.body.innerText), null, { timeout: 30000 });
await new Promise((r) => setTimeout(r, 1500));
const body = await page.evaluate(() => document.body.innerText);
const titles = [...SRC.matchAll(/^#{1,3}\s*(Chapter \d+:[^\n]*)$/gm)].map((m) => m[1].trim());
const results = [];
const ck = (n, ok, d) => { results.push(ok); console.log(`[${ok ? 'PASS' : 'FAIL'}] ${n}${d ? ' — ' + d : ''}`); };
ck('source has 7 chapter titles', titles.length === 7, String(titles.length));
for (const t of titles) ck(`sidebar lists "${t}"`, body.includes(t));
// Walk each chapter: click it, read the editor text.
const srcChapters = SRC.split(/^#{1,3}\s*Chapter \d+:[^\n]*$/m).slice(1).map((s) => s.trim().split(/\n\s*\n/).map((p) => p.replace(/\s+/g, ' ').trim()).filter(Boolean));
for (let i = 0; i < titles.length; i++) {
  await page.getByText(titles[i], { exact: true }).first().click();
  await new Promise((r) => setTimeout(r, 700));
  const paras = await page.evaluate(() => [...document.querySelectorAll('.ProseMirror p')].map((p) => (p.textContent || '').replace(/\s+/g, ' ').trim()).filter(Boolean));
  const s = srcChapters[i];
  ck(`ch${i + 1}: paragraph count`, paras.length === s.length, `${paras.length} vs ${s.length}`);
  ck(`ch${i + 1}: first paragraph = source first`, paras[0] === s[0], (paras[0] || '').slice(0, 60));
  ck(`ch${i + 1}: last paragraph = source last`, paras[paras.length - 1] === s[s.length - 1]);
  ck(`ch${i + 1}: no inline "Chapter N" heading text`, !paras.some((p) => /^Chapter \d+\b/.test(p)));
}
ck('no AI/network calls attempted', aiCalls === 0, String(aiCalls));
ck('no page errors', errs.length === 0, errs.join('|').slice(0, 200));
await browser.close();
const fails = results.filter((x) => !x).length;
console.log(`TOTAL ${results.length - fails}/${results.length}`);
process.exit(fails ? 1 : 0);
