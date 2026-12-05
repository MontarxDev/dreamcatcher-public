import { chromium } from 'playwright';
import AxeBuilder from '@axe-core/playwright';
const BASE = process.env.B || 'http://127.0.0.1:5391';
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
const issues = []; const note = (k, m) => { issues.push(k + ': ' + m); };
const THEMES = ["blossom","mint-breeze","peach-cream","sky-lilac","butter-rose","seafoam","lavender-fog","apricot-dawn","midnight-ink","charcoal-plum","forest-night","ocean-deep","espresso"];
const paras = (n) => Array.from({length: n}, (_, i) => `<p>Paragraph ${i+1}: Tina Marlow dragged the bolt-box across the gravel toward Lake Eufaula while Dell Pruitt watched.</p>`).join('');
const browser = await chromium.launch({ headless: true });
async function fresh(vp = {width:1280,height:800}, n = 40) {
  const ctx = await browser.newContext({ viewport: vp });
  await ctx.route('**/*', r => { const u = r.request().url(); if (/:11434\//.test(u)) return r.abort('connectionrefused'); if (!/^https?:\/\/(127\.0\.0\.1|localhost)/.test(u) && !/^(data|blob):/.test(u)) return r.abort(); return r.continue(); });
  const page = await ctx.newPage();
  page.on('pageerror', e => note('pageerror', String(e).slice(0,200)));
  await page.goto(BASE + '/'); await page.waitForFunction(() => window.__DC__?.useProjectStore, null, { timeout: 30000 }); await sleep(600);
  await page.evaluate(async (body) => { const DC = window.__DC__; const P = () => DC.useProjectStore.getState();
    const p = await P().createProject('QA R3 ' + Math.random().toString(36).slice(2,6)); await P().openProject(p.id);
    let docs = P().documents.filter(d => d.kind==='document' && !d.deletedAt);
    if (!docs.length) { await P().createDocument('Untitled','document'); docs = P().documents.filter(d => d.kind==='document' && !d.deletedAt); }
    await P().renameDocument(docs[0].id, 'Chapter 1'); await P().persistDocumentBody(docs[0].id, body);
    await P().selectDocument(docs[0].id); DC.useShellStore.getState().openEditor?.(); DC.useShellStore.getState().setTutorialOpen(false);
    const B = DC.useBibleStore.getState(); const d = JSON.parse(B.exportJson());
    d.characters = [...(d.characters||[]), { id: 'c-tina', name: 'Tina Marlow', role: 'protagonist', species: 'human', personality: 'Stubborn welder. Hates gulls.', appearance: 'Burn-scarred forearms', aliases: ['Tee'], relationshipLinks: [] }];
    B.setData(d); await B.persist?.(); }, paras(n));
  await page.waitForSelector('.ProseMirror', { timeout: 15000 }); await sleep(800);
  return { ctx, page };
}

{ const { ctx, page } = await fresh();
  const hit = page.locator('.dc-bible-hit').first(); await hit.hover(); await sleep(700);
  const card = await page.$('[data-testid=bible-hover-card]'); const ct = card ? await card.textContent() : null; console.log('mouse card:', ct);
  if (!ct || !/Stubborn welder/.test(ct)) note('hover', 'mouse hover card missing or not rich');
  await page.mouse.move(5, 400); await sleep(600);
  if (await page.$('[data-testid=bible-hover-card]')) note('hover', 'card did not hide after mouse left');
  // keyboard: caret into name, Alt+B
  await page.evaluate(() => { const ed = window.__DC__ && document.querySelector('.ProseMirror'); });
  await hit.click(); await sleep(200); await page.keyboard.press('Alt+b'); await sleep(500);
  const f = await page.evaluate(() => ({ card: !!document.querySelector('[data-testid=bible-hover-card]'), focus: document.activeElement?.textContent, live: document.querySelector('[data-testid=bible-card-live]')?.textContent }));
  console.log('kbd', JSON.stringify(f)); if (!f.card || f.focus !== 'Open in Story Bible') note('hover', 'Alt+B did not open/focus card');
  await page.keyboard.press('Escape'); await sleep(300);
  const back = await page.evaluate(() => ({ card: !!document.querySelector('[data-testid=bible-hover-card]'), inEditor: !!document.activeElement?.closest('.ProseMirror') }));
  if (back.card || !back.inEditor) note('hover', 'Esc did not close card and return to manuscript ' + JSON.stringify(back));
  await page.keyboard.press('Alt+b'); await sleep(300); await page.keyboard.press('Enter'); await sleep(600);
  const bib = await page.evaluate(() => [...document.querySelectorAll('[role=dialog]')].some(d => /Story Bible/.test(d.textContent)));
  if (!bib) note('hover', 'Open in Story Bible button did not open the Bible');
  await page.keyboard.press('Escape'); await sleep(300);
  const a = await new AxeBuilder({ page }).analyze(); a.violations.forEach(v => note('axe', v.id + ' ' + v.nodes[0].target));
  // chip honest offline
  const chip = await page.evaluate(() => (document.body.innerText.match(/Bible ·[^\n]*/)||[''])[0]); console.log('chip:', chip);
  if (/starting/.test(chip)) note('chip', 'still says starting while AI offline');
  // reload reopens
  const before = await page.evaluate(() => window.__DC__.useProjectStore.getState().activeProjectId);
  await page.reload(); await page.waitForFunction(() => window.__DC__?.useProjectStore, null, { timeout: 30000 }); await sleep(2500);
  const after = await page.evaluate(() => ({ id: window.__DC__.useProjectStore.getState().activeProjectId, view: window.__DC__.useShellStore.getState().view, pm: !!document.querySelector('.ProseMirror') }));
  console.log('reload', before, JSON.stringify(after)); if (after.id !== before || !after.pm) note('reload', 'reload did not reopen project');
  await page.evaluate(() => window.__DC__.useShellStore.getState().setView('home')); await page.reload(); await sleep(2500);
  const home = await page.evaluate(() => window.__DC__.useShellStore.getState().view); if (home !== 'home') note('reload', 'reload from Home reopened a project: ' + home);
  await ctx.close(); }
await browser.close();
console.log(issues.join('\n')); console.log('TOTAL', issues.length);
