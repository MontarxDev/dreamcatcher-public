// Browser smoke for fix/livepass-r2 (items 1, 2, 3-UI, 4, 5) on the Vite dev server (DC_BASE, default :5186).
// Mock Ollama on loopback; Playwright clock fast-forwards the 45 s idle debounce and 10-min AI gap.
import { chromium } from 'playwright-core';
import fs from 'fs';
import path from 'path';

const BASE = process.env.DC_BASE || 'http://127.0.0.1:5190';
const OUT = process.env.DC_OUT || '/workspace/screenshots/pr48-smoke';
const JSON_OUT = process.env.DC_JSON || '/workspace/DreamCatcher-QA/smoke-pr48.json';
fs.mkdirSync(OUT, { recursive: true });
const checks = {};
function setCheck(id, pass, details) { checks[id] = { status: pass ? 'PASS' : 'FAIL', details }; console.log(`[${id}] ${pass ? 'PASS' : 'FAIL'} — ${JSON.stringify(details)}`); }
async function shot(page, name, locator) { const p = path.join(OUT, name); if (locator) await locator.screenshot({ path: p }); else await page.screenshot({ path: p }); return p; }

const mock = { mode: 'offline', syncResponse: { actions: [] } };
const aiRequests = [];
async function routes(context) {
  await context.route('**/*', async (route) => {
    const req = route.request(); const u = req.url(); let host = '';
    try { host = new URL(u).host; } catch {}
    if (/:11434$/.test(host)) {
      if (mock.mode !== 'mock') return route.abort('connectionrefused');
      const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS' };
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
      if (u.endsWith('/api/tags')) return route.fulfill({ status: 200, headers: { ...cors, 'Content-Type': 'application/json' }, body: JSON.stringify({ models: [{ name: 'mock-llm:latest' }] }) });
      if (u.endsWith('/api/chat')) {
        let body = {}; try { body = JSON.parse(req.postData() || '{}'); } catch {}
        const sys = (body.messages || []).find((m) => m.role === 'system')?.content || '';
        const user = (body.messages || []).filter((m) => m.role === 'user').map((m) => m.content).join('\n');
        const isSync = /extract Story Bible sync actions/i.test(sys);
        const content = isSync ? JSON.stringify(mock.syncResponse) : 'Mock reply.';
        aiRequests.push({ kind: isSync ? 'bible-sync' : 'other', sys, user, at: new Date().toISOString() });
        if (body.stream === false) return route.fulfill({ status: 200, headers: { ...cors, 'Content-Type': 'application/json' }, body: JSON.stringify({ message: { role: 'assistant', content }, done: true }) });
        const nd = JSON.stringify({ message: { role: 'assistant', content }, done: false }) + '\n' + JSON.stringify({ message: { role: 'assistant', content: '' }, done: true }) + '\n';
        return route.fulfill({ status: 200, headers: { ...cors, 'Content-Type': 'application/x-ndjson' }, body: nd });
      }
      return route.fulfill({ status: 404, headers: cors, body: '' });
    }
    const local = /^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host) || u.startsWith('data:') || u.startsWith('blob:');
    return local ? route.continue() : route.abort();
  });
}
const syncCount = () => aiRequests.filter((r) => r.kind === 'bible-sync').length;

const CH1 = '<p>The harbor bell rang twice before dawn. Mara Voss climbed the pier with the green-cloaked stranger’s clasp in her fist.</p><p>Orrin squinted through the warped glass. “Never seen her.”</p>';
const CH2 = '<p>The Woman in the Green Cloak took the best room at the Gilded Heron. Captain Reyes watched her from the quay.</p>';
const STERN_BODY = '<p>The pilot looked <a target="_blank" rel="noopener noreferrer nofollow" href="http://stern.At">stern.</a></p><p>At dawn the bell rang over Port Ashen. The harbor chart lives at <a target="_blank" rel="noopener noreferrer nofollow" href="https://example.com/charts">https://example.com/charts</a> for anyone who asks.</p>';

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await routes(context);
const page = await context.newPage();
page.setDefaultTimeout(15000);
const pageErrors = [];
page.on('pageerror', (e) => pageErrors.push(String(e)));
await page.clock.install();
await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__DC__?.useProjectStore && window.__DC__?.useBibleStore, null, { timeout: 30000 });

const fx = await page.evaluate(async ({ CH1, CH2 }) => {
  const DC = window.__DC__; const P = () => DC.useProjectStore.getState();
  const project = await P().createProject('The Lanterns of Port Ashen');
  await P().openProject(project.id);
  let docs = P().documents.filter((d) => d.kind === 'document' && !d.deletedAt);
  while (docs.length < 2) { await P().createDocument('Untitled', 'document'); docs = P().documents.filter((d) => d.kind === 'document' && !d.deletedAt); }
  await P().renameDocument(docs[0].id, 'Chapter 1: The Harbor Bell'); await P().persistDocumentBody(docs[0].id, CH1);
  await P().renameDocument(docs[1].id, 'Chapter 2: The Woman in the Green Cloak'); await P().persistDocumentBody(docs[1].id, CH2);
  await DC.useBibleStore.getState().loadForProject(project.id);
  const types = await import('/src/domain/bible/types.ts');
  const data = structuredClone(DC.useBibleStore.getState().data);
  data.characters = [types.newEmptyCharacter({ name: 'Mara Voss', role: 'Protagonist' }), types.newEmptyCharacter({ name: 'Captain Reyes', role: 'Supporting' }), types.newEmptyCharacter({ name: 'Orrin', role: 'Supporting' })];
  data.world.locations = [{ id: types.newId('loc'), name: 'Port Ashen', notes: 'harbor' }, { id: types.newId('loc'), name: 'Gilded Heron', notes: 'tavern' }];
  DC.useBibleStore.getState().setData(data);
  await DC.useBibleStore.getState().persist?.();
  // Background Bible sync (#62) off: this smoke covers the quiet (idle) path only. With it on, the engine
  // legitimately checks Chapter 2 during the 10-min wait, and this mock answers every sync with Chapter 1's
  // names, so the quiet Chapter 1 update then (correctly) skips; engine/quiet interplay: bg-sync-smoke.mjs.
  DC.useSettingsStore.setState({ quietBibleUpdates: true, backgroundBibleScan: 'off' });
  await P().selectDocument(docs[0].id);
  DC.useShellStore.getState().openEditor?.();
  DC.useShellStore.setState({ leftSidebarCollapsed: false, rightSidebarCollapsed: false, rightSidebarTab: 'history' });
  return { projectId: project.id, ids: docs.map((d) => d.id) };
}, { CH1, CH2 });
await page.locator('.ProseMirror').first().waitFor({ state: 'visible' });
mock.mode = 'mock';
await page.evaluate(async () => { await window.__DC__.useOllamaStatusStore.getState().refresh(); });
await page.waitForFunction(() => window.__DC__.canUseAi(), null, { timeout: 10000 });

// ===== Items 1 + 2: manual update → deferred idle → chapter switch → quiet update still runs; Old Guild → World =====
try {
  const d = { };
  mock.syncResponse = { actions: [] };
  await page.evaluate(() => window.__DC__.useBibleStore.getState().openModal('characters'));
  await page.getByTestId('bible-actions-trigger').click();
  const upd = page.getByTestId('bible-action-update');
  await upd.click();
  // Design #6 moved this into the header overflow menu: idle again when the trigger stops saying 'updating'.
  await page.waitForFunction(() => { const t = document.querySelector('[data-testid=bible-actions-trigger]'); return !!t && !/updating/i.test(t.getAttribute('aria-label') || ''); }, null, { timeout: 20000 });
  d.manualSyncs = syncCount();
  await page.keyboard.press('Escape');
  await page.locator('[role=dialog]').first().waitFor({ state: 'detached', timeout: 5000 }).catch(() => {});
  // Edit Chapter 1: new names (Corwin Dale, Old Guild).
  const ed = page.locator('.ProseMirror').first();
  await ed.click();
  await page.keyboard.press('Control+End');
  await page.keyboard.press('Enter');
  await page.keyboard.type('“That clasp is Guild work. Old Guild,” said Corwin Dale. Corwin Dale nodded toward the Old Guild hall above the quay.', { delay: 2 });
  await page.waitForFunction((id) => (window.__DC__.useProjectStore.getState().documents.find((x) => x.id === id)?.body || '').includes('Corwin Dale nodded'), fx.ids[0], { timeout: 10000 });
  mock.syncResponse = { actions: [
    { type: 'create', entity: 'character', role: 'Supporting', name: 'Old Guild' },
    { type: 'create', entity: 'character', role: 'Supporting', name: 'Corwin Dale', note: 'Fisherman who knows Guild work' },
  ] };
  await page.clock.runFor(46_000); // idle debounce elapses → deferred by the 10-min gap
  d.syncsAfterIdle = syncCount();
  d.deferred = d.syncsAfterIdle === d.manualSyncs;
  await shot(page, '01a-ch1-edited-idle-deferred.png');
  // Switch to Chapter 2 (sidebar title click).
  await page.getByRole('button', { name: 'Chapter 2: The Woman in the Green Cloak', exact: true }).first().click();
  await page.waitForFunction((id) => window.__DC__.useProjectStore.getState().activeDocumentId === id, fx.ids[1]);
  await page.clock.runFor(10 * 60_000);
  await page.waitForFunction(() => true);
  const t0 = Date.now();
  while (syncCount() === d.syncsAfterIdle && Date.now() - t0 < 15000) await new Promise((r) => setTimeout(r, 100));
  d.syncsAfterSwitch = syncCount();
  const last = aiRequests.filter((r) => r.kind === 'bible-sync').at(-1);
  d.quietRanAfterSwitch = d.syncsAfterSwitch === d.syncsAfterIdle + 1;
  d.promptIsChapter1 = /Chapter title: Chapter 1: The Harbor Bell/.test(last?.user || '') && /Corwin Dale nodded/.test(last?.user || '') && !/Green Cloak took the best room/.test(last?.user || '');
  d.promptChars = (last?.sys?.length || 0) + (last?.user?.length || 0);
  d.promptHasFactionLine = /"entity":"faction"/.test(last?.sys || '');
  // Group names file as Faction cards since the Factions tab (legacy builds: World 'Faction / organization').
  await page.waitForFunction(() => { const b = window.__DC__.useBibleStore.getState().data; return (b.factions || []).some((f) => f.name === 'Old Guild') || b.world.locations.some((l) => l.name === 'Old Guild'); }, null, { timeout: 10000 }).catch(() => {});
  const bible = await page.evaluate(() => { const b = window.__DC__.useBibleStore.getState().data; return { chars: b.characters.map((c) => c.name), locs: b.world.locations.map((l) => ({ name: l.name, notes: l.notes })), factions: (b.factions || []).map((f) => ({ name: f.name, type: f.type })) }; });
  d.bible = bible;
  d.activeStillCh2 = await page.evaluate((id) => window.__DC__.useProjectStore.getState().activeDocumentId === id, fx.ids[1]);
  await shot(page, '01b-after-switch-quiet-update-ran.png');
  setCheck('1-quiet-update-carries-across-switch', d.deferred && d.quietRanAfterSwitch && d.promptIsChapter1 && d.activeStillCh2, d);
  const og = bible.locs.find((l) => l.name === 'Old Guild');
  const ogFaction = (bible.factions || []).find((f) => f.name === 'Old Guild');
  const d2 = { oldGuildFaction: ogFaction, oldGuildLocation: og, oldGuildNotCharacter: !bible.chars.includes('Old Guild'), corwinIsCharacter: bible.chars.includes('Corwin Dale'), promptHasFactionLine: d.promptHasFactionLine };
  await page.evaluate((tab) => window.__DC__.useBibleStore.getState().openModal(tab), ogFaction ? 'factions' : 'world');
  await page.locator('[role=dialog]').first().waitFor({ state: 'visible' });
  await page.getByText('Old Guild').first().waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
  await shot(page, '02a-bible-world-old-guild.png');
  await page.evaluate(() => window.__DC__.useBibleStore.getState().openModal('characters'));
  await page.getByText('Corwin Dale').first().waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
  await shot(page, '02b-bible-characters-no-old-guild.png');
  await page.keyboard.press('Escape');
  setCheck('2-old-guild-filed-as-faction-location', (!!ogFaction && !og || (!!og && /^Faction \/ organization/.test(og.notes || ''))) && d2.oldGuildNotCharacter && d2.corwinIsCharacter && d2.promptHasFactionLine, d2);
} catch (e) { setCheck('1-2-error', false, String(e.stack || e).split('\n').slice(0,4).join(' | ')); await shot(page, '01-error.png'); }

// ===== Item 3 (UI): reorder is an explicit mode; no hover arrows next to titles =====
try {
  const row = page.getByRole('button', { name: 'Chapter 2: The Woman in the Green Cloak', exact: true }).first();
  // Drop focus-within (the title was clicked earlier) so only hover reveals row controls.
  await page.locator('.ProseMirror').first().click();
  await page.mouse.move(700, 800);
  const titleBoxBefore = await row.boundingBox();
  await row.hover();
  const hoverArrows = await page.getByRole('button', { name: /^Move (up|down)$|^Move .* (up|down)$/ }).count();
  const trash = page.getByRole('button', { name: /Move Chapter 2: .* to Recycling Bin/ });
  await trash.waitFor({ state: 'visible', timeout: 5000 });
  const titleBoxHover = await row.boundingBox();
  await page.mouse.move(700, 800);
  await trash.waitFor({ state: 'hidden', timeout: 5000 });
  const titleBoxIdle = await row.boundingBox();
  await row.hover();
  await trash.waitFor({ state: 'visible', timeout: 5000 });
  await shot(page, '03a-sidebar-hover-no-arrows.png');
  // Design #2 removed the 'Reorder chapters' toggle: every chapter row now has a
  // permanent grip (drag, or focus + Arrow keys). Hover still shows no move arrows.
  const arrows = await page.getByRole('button', { name: /^Reorder / }).count();
  await shot(page, '03b-sidebar-reorder-mode.png');
  const d3 = { hoverArrows, reorderModeArrows: arrows, titleWidthBefore: titleBoxBefore?.width, titleWidthHover: titleBoxHover?.width, titleWidthIdle: titleBoxIdle?.width };
  setCheck('3-reorder-safety-ui', hoverArrows === 0 && arrows === 2 && Math.abs((titleBoxHover?.width || 0) - (titleBoxBefore?.width || 0)) < 1 && Math.abs((titleBoxHover?.width || 0) - (titleBoxIdle?.width || 0)) < 1, d3);
} catch (e) { setCheck('3-error', false, String(e.message || e).split('\n')[0]); }

// ===== Item 4: bogus stern.At autolink unwrapped at load; real link kept; no silent write =====
let d4 = {};
try {
  const id3 = await page.evaluate(async (body) => {
    const P = () => window.__DC__.useProjectStore.getState();
    await P().createDocument('Chapter 3: Old autolinks', 'document');
    const d = P().documents.filter((x) => x.kind === 'document').at(-1);
    await P().persistDocumentBody(d.id, body);
    await P().selectDocument(d.id);
    return d.id;
  }, STERN_BODY);
  await page.waitForFunction(() => (document.querySelector('.ProseMirror')?.innerText || '').includes('The pilot looked stern.'), null, { timeout: 10000 });
  d4 = await page.evaluate((id) => {
    const root = document.querySelector('.ProseMirror');
    const body = window.__DC__.useProjectStore.getState().documents.find((x) => x.id === id)?.body || '';
    return { bogusLinks: root.querySelectorAll('a[href="http://stern.At"]').length, realLinks: root.querySelectorAll('a[href="https://example.com/charts"]').length, textKept: root.innerText.includes('The pilot looked stern.'), storedBodyUntouched: body.includes('http://stern.At') };
  }, id3);
  await shot(page, '04-stern-autolink-unwrapped-real-link-kept.png');
  setCheck('4-bogus-autolink-cleanup', d4.bogusLinks === 0 && d4.realLinks === 1 && d4.textKept && d4.storedBodyUntouched, d4);
} catch (e) { setCheck('4-error', false, String(e.message || e).split('\n')[0]); await shot(page, '04-error.png'); }

// ===== Item 5: links visible in all 13 themes (computed color vs effective background, underline) =====
try {
  const THEMES = ['blossom', 'mint-breeze', 'peach-cream', 'sky-lilac', 'butter-rose', 'seafoam', 'lavender-fog', 'apricot-dawn', 'midnight-ink', 'charcoal-plum', 'forest-night', 'ocean-deep', 'espresso'];
  const rows = [];
  for (const t of THEMES) {
    await page.evaluate((t) => window.__DC__.useSettingsStore.getState().setThemeId(t), t);
    await page.waitForFunction((t) => document.documentElement.getAttribute('data-theme') === t, t);
    const r = await page.evaluate(() => {
      const a = document.querySelector('.ProseMirror a');
      const parse = (s) => { const m = s.match(/rgba?\(([^)]+)\)/); if (!m) return null; const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p[3] ?? 1 }; };
      const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
      // effective background: composite ancestors' backgrounds bottom-up over white/black body gradient fallback
      const layers = []; let el = a;
      while (el) { const c = parse(getComputedStyle(el).backgroundColor); if (c && c.a > 0) layers.push(c); if (c && c.a >= 1) break; el = el.parentElement; }
      let bg = { r: 255, g: 255, b: 255 };
      if (layers.length && layers[layers.length - 1].a < 1) { const bodyBg = getComputedStyle(document.documentElement).getPropertyValue('--dc-panel-solid').trim(); const m = bodyBg.match(/^#([0-9a-f]{6})$/i); if (m) { const n = parseInt(m[1], 16); bg = { r: n >> 16, g: (n >> 8) & 255, b: n & 255 }; } }
      for (const c of layers.reverse()) bg = { r: c.r * c.a + bg.r * (1 - c.a), g: c.g * c.a + bg.g * (1 - c.a), b: c.b * c.a + bg.b * (1 - c.a) };
      const cs = getComputedStyle(a); const fg = parse(cs.color); const body = parse(getComputedStyle(a.parentElement).color);
      const ratio = (x, y) => { const L1 = lum(x), L2 = lum(y); return (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05); };
      return { color: cs.color, bg: `rgb(${Math.round(bg.r)},${Math.round(bg.g)},${Math.round(bg.b)})`, contrast: Math.round(ratio(fg, bg) * 100) / 100, vsBodyText: Math.round(ratio(fg, body) * 100) / 100, underline: cs.textDecorationLine.includes('underline'), differsFromBody: cs.color !== getComputedStyle(a.parentElement).color };
    });
    rows.push({ theme: t, ...r });
    if (['blossom', 'butter-rose', 'midnight-ink', 'espresso'].includes(t)) await shot(page, `05-link-${t}.png`, page.locator('.ProseMirror').first());
  }
  await page.evaluate(() => window.__DC__.useSettingsStore.getState().setThemeId('blossom'));
  const ok = rows.every((r) => r.contrast >= 4.5 && r.underline && r.differsFromBody);
  setCheck('5-links-visible-all-themes', ok, rows);
} catch (e) { setCheck('5-error', false, String(e.message || e).split('\n')[0]); }

setCheck('0-no-page-errors', pageErrors.length === 0, pageErrors.slice(0, 5));
fs.writeFileSync(JSON_OUT, JSON.stringify({ base: BASE, checks, aiRequests: aiRequests.map((r) => ({ kind: r.kind, at: r.at, userHead: r.user.slice(0, 160) })) }, null, 1));
const all = Object.values(checks).every((c) => c.status === 'PASS');
console.log(all ? `ALL PASS (${Object.keys(checks).length} checks)` : 'SOME FAIL');
await browser.close();
process.exit(all ? 0 : 1);
