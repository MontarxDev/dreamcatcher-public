// Dialog footer-clip audit (fix/bible-review-done-clip). For each dialog x theme x viewport:
//  - panelOverflow: overflow-hidden panel whose content is taller than the panel (=> something clipped)
//  - pinned controls (not inside a scroll container) must lie fully inside the panel + viewport
//  - scroll containers must lie inside the panel
//  - Bible: Done rect bottom <= dialog bottom
import { chromium } from 'playwright-core';
import fs from 'fs';
const BASE = process.env.DC_BASE || 'http://127.0.0.1:5181';
const TAG = process.env.DC_TAG || 'run';
const OUT = `/workspace/screenshots/dialog-clip-audit/${TAG}`;
fs.mkdirSync(OUT, { recursive: true });
const THEMES = process.env.DC_THEMES ? process.env.DC_THEMES.split(',') : ['blossom','mint-breeze','peach-cream','sky-lilac','butter-rose','seafoam','lavender-fog','apricot-dawn','midnight-ink','charcoal-plum','forest-night','ocean-deep','espresso'];
const VPS = (process.env.DC_VPS || '1280x720,1024x640').split(',').map((s) => { const [w, h] = s.split('x').map(Number); return { width: w, height: h }; });
const ONLY = process.env.DC_ONLY ? new RegExp(process.env.DC_ONLY) : null;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const MEASURE = (sel) => {
  const dlgs = [...document.querySelectorAll(sel || '[role="dialog"]')].filter((d) => d.getClientRects().length);
  const dlg = dlgs[dlgs.length - 1];
  if (!dlg) return { missing: true };
  const P = dlg.getBoundingClientRect();
  const cs = getComputedStyle(dlg);
  const R = (r) => ({ top: Math.round(r.top * 10) / 10, bottom: Math.round(r.bottom * 10) / 10 });
  const scrollAnc = (el) => { let e = el.parentElement; while (e && e !== dlg) { const s = getComputedStyle(e); if (/(auto|scroll)/.test(s.overflowY)) return e; e = e.parentElement; } return null; };
  const label = (b) => (b.innerText || b.getAttribute('aria-label') || b.getAttribute('placeholder') || b.tagName).trim().replace(/\s+/g, ' ').slice(0, 40);
  const problems = [];
  const panelOverflow = /(hidden|clip)/.test(cs.overflowY) && dlg.scrollHeight > dlg.clientHeight + 1;
  if (panelOverflow) problems.push(`panel content ${dlg.scrollHeight}px > panel ${dlg.clientHeight}px (overflow ${cs.overflowY})`);
  if (P.bottom > innerHeight + 0.5 || P.top < -0.5) problems.push(`panel outside viewport ${JSON.stringify(R(P))} vh=${innerHeight}`);
  const ctrls = [...dlg.querySelectorAll('button, a[href], input:not([type=hidden]):not([type=file]), textarea, select')].filter((b) => b.getClientRects().length && getComputedStyle(b).visibility === 'visible' && !b.closest('.sr-only'));
  let pinned = 0;
  for (const b of ctrls) {
    if (scrollAnc(b)) continue;
    pinned++;
    const r = b.getBoundingClientRect();
    if (r.bottom > P.bottom + 0.5 || r.top < P.top - 0.5 || r.bottom > innerHeight + 0.5) problems.push(`pinned "${label(b)}" ${JSON.stringify(R(r))} outside panel ${JSON.stringify(R(P))}`);
  }
  const scrollers = [...dlg.querySelectorAll('*')].filter((e) => /(auto|scroll)/.test(getComputedStyle(e).overflowY) && e.getClientRects().length && !scrollAnc(e));
  for (const s of scrollers) { const r = s.getBoundingClientRect(); if (r.bottom > P.bottom + 0.5) problems.push(`scroller ${s.id || s.className.slice(0, 40)} bottom ${r.bottom} > panel ${P.bottom}`); }
  const done = [...dlg.querySelectorAll('button')].find((x) => x.innerText.trim() === 'Done');
  const d = done?.getBoundingClientRect();
  const review = document.querySelector('#dc-bible-review');
  // Review + Background sync open together: the review list must be in view
  // without scrolling (>= 120px of it visible inside the dialog body).
  let reviewVisible = null;
  if (review && document.querySelector('#dc-bible-bg-sync')) {
    const body = review.closest('[data-dc-dialog-body]');
    const rr = review.getBoundingClientRect();
    const br = (body || dlg).getBoundingClientRect();
    reviewVisible = Math.round(Math.min(rr.bottom, br.bottom) - Math.max(rr.top, br.top));
    if ((body?.scrollTop ?? 0) === 0 && reviewVisible < 120) problems.push(`review list below the fold: only ${reviewVisible}px visible with Background sync open`);
  }
  // Tester item 11: an overflow-hidden block INSIDE the dialog that is shorter than its content
  // (e.g. Bible Overview cutting off Match My Style) — nothing can scroll to it.
  for (const el of dlg.querySelectorAll('*')) {
    const st = getComputedStyle(el);
    if (!/(hidden|clip)/.test(st.overflowY) || el.clientHeight < 60) continue;
    if (el.closest('.ProseMirror, [data-no-scroll-cue], textarea')) continue;
    if (el.scrollHeight > el.clientHeight + 4) problems.push(`inner clip ${el.tagName.toLowerCase()}.${String(el.className).slice(0, 50)} content ${el.scrollHeight}px > box ${el.clientHeight}px`);
  }
  return { reviewVisible, panel: R(P), panelH: Math.round(P.height), scrollH: dlg.scrollHeight, clientH: dlg.clientHeight, pinned, done: d ? { ...R(d), inside: d.bottom <= P.bottom + 0.5 && d.top >= P.top - 0.5 } : null, reviewH: review ? review.clientHeight : null, problems };
};

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const context = await browser.newContext({ viewport: VPS[0] });
await context.route('**/*', (route) => { const u = route.request().url(); if (/:11434\//.test(u)) return route.abort('connectionrefused'); if (!/^https?:\/\/(127\.0\.0\.1|localhost)/.test(u) && !/^(data|blob):/.test(u)) return route.abort(); return route.continue(); });
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__DC__?.useProjectStore && window.__DC__?.useBibleStore, null, { timeout: 30000 });
await sleep(800);
await page.evaluate(async () => {
  const DC = window.__DC__; const P = () => DC.useProjectStore.getState();
  const project = await P().createProject('Clip Audit — Lake Eufaula');
  await P().openProject(project.id);
  let docs = P().documents.filter((d) => d.kind === 'document' && !d.deletedAt);
  while (docs.length < 2) { await P().createDocument('Untitled', 'document'); docs = P().documents.filter((d) => d.kind === 'document' && !d.deletedAt); }
  await P().renameDocument(docs[0].id, 'Chapter 1 — The Burn Pile');
  await P().persistDocumentBody(docs[0].id, '<p>Tina Marlow dragged the bolt-box to the edge of Lake Eufaula.</p>'.repeat(20));
  await DC.useBibleStore.getState().loadForProject(project.id);
  const types = await import('/src/domain/bible/types.ts');
  const data = structuredClone(DC.useBibleStore.getState().data);
  data.characters = [types.newEmptyCharacter({ name: 'Tina Marlow', role: 'Protagonist' }), types.newEmptyCharacter({ name: 'Dell Pruitt', role: 'Supporting' })];
  data.world.locations = [{ id: types.newId('loc'), name: 'Lake Eufaula', notes: 'Wide reservoir.' }];
  // Factions tab (PR factions-tab): two linked factions, one with members.
  if (Array.isArray(data.factions) && types.newEmptyFaction) {
    const a = types.newEmptyFaction({ name: 'Eufaula Salvage Company', type: 'company', description: 'Junkyard crew that hauls wrecks out of the lake.', goals: 'Own every scrap pile on the shore', memberIds: data.characters.map((c) => c.id) });
    const b = types.newEmptyFaction({ name: 'Lake Patrol', aliases: ['the Patrol'], type: 'government', description: 'County boats.' });
    a.rivalIds = [b.id]; b.rivalIds = [a.id];
    data.factions = [a, b];
  }
  DC.useBibleStore.getState().setData(data);
  await DC.useBibleStore.getState().persist?.();
  await P().selectDocument(docs[0].id);
  DC.useShellStore.getState().openEditor?.();
  const rq = await import('/src/domain/bibleSync/reviewQueue.ts');
  const sync = await import('/src/stores/bibleSyncStore.ts');
  const tina = data.characters[0];
  const actions = [
    { type: 'update', entity: 'character', id: tina.id, name: 'Tina Marlow', patch: { personality: 'Stubborn tinkerer who talks to machines' } },
    { type: 'other', reason: 'Relationship: Tina Marlow and Dell Pruitt are cousins' },
    { type: 'other', reason: 'World rule: the vortex stalls whenever the lake level drops below the old pier markers' },
    { type: 'other', reason: 'World rule: no radios work within a mile of the junkyard' },
    { type: 'ambiguous', reason: 'Check: "Orrin Vale" seen 1x in chapter (weak heuristic evidence)', candidate: { type: 'create', entity: 'character', role: 'Supporting', name: 'Orrin Vale' } },
    { type: 'ambiguous', reason: 'Check: "Halloran" seen 1x in chapter (weak heuristic evidence)', candidate: { type: 'create', entity: 'character', role: 'Supporting', name: 'Halloran' } },
  ];
  sync.useBibleSyncStore.getState().enqueue(rq.syncActionsToReviewItems(actions, { documentId: docs[0].id, projectId: project.id }));
});
await page.waitForSelector('.ProseMirror', { timeout: 15000 }).catch(() => {});
await sleep(800);

const store = (p, name) => `(await import('${p}')).${name}`;
const close = async () => { for (let i = 0; i < 4; i++) { if (!(await page.locator('[role="dialog"], [role="alertdialog"]').count())) break; await page.keyboard.press('Escape'); await sleep(150); } };
const SCEN = [
  { id: 'bible-review', open: `window.__DC__.useBibleStore.getState().openModal('characters'); ${store('/src/stores/bibleSyncStore.ts', 'useBibleSyncStore')}.getState().setReviewPanelOpen(true);` },
  ...['overview', 'characters', 'world', 'factions', 'plot', 'images', 'series'].map((t) => ({ id: `bible-review-${t}`, open: `${store('/src/stores/bibleSyncStore.ts', 'useBibleSyncStore')}.getState().setReviewPanelOpen(true); window.__DC__.useBibleStore.getState().openModal('${t}');` })),
  ...['overview', 'world', 'factions'].map((t) => ({ id: `bible-${t}`, open: `${store('/src/stores/bibleSyncStore.ts', 'useBibleSyncStore')}.getState().setReviewPanelOpen(false); window.__DC__.useBibleStore.getState().openModal('${t}');` })),
  { id: 'bible-actions-menu', open: `${store('/src/stores/bibleSyncStore.ts', 'useBibleSyncStore')}.getState().setReviewPanelOpen(false); window.__DC__.useBibleStore.getState().openModal('overview');`, after: async () => { const t = page.getByTestId('bible-actions-trigger'); if (await t.count()) { await t.click(); await page.locator('[data-anchored-menu]').waitFor({ timeout: 4000 }).catch(() => {}); } } },
  { id: 'bible-factions-open', open: `${store('/src/stores/bibleSyncStore.ts', 'useBibleSyncStore')}.getState().setReviewPanelOpen(false); window.__DC__.useBibleStore.getState().openModal('factions');`, after: async () => { await page.evaluate(() => document.querySelectorAll('[role="dialog"] [data-testid^="faction-card-"]').forEach((d) => { d.open = true; })); } },
  { id: 'series-assign', open: `${store('/src/stores/bibleSyncStore.ts', 'useBibleSyncStore')}.getState().setReviewPanelOpen(false); window.__DC__.useBibleStore.getState().openModal('series');`, after: async () => { const b = page.locator('[role="dialog"] button').filter({ hasText: /series/i }).filter({ hasNotText: /^Series$/ }); const n = await b.count(); for (let i = 0; i < n; i++) { const t = (await b.nth(i).innerText()).trim(); if (/create|join|set up|link|change/i.test(t)) { await b.nth(i).click(); return; } } } },
  // Analyze review with faction rows (PR factions-everywhere): Factions section open when the build has it.
  { id: 'analyze-review-factions', open: `(await import('/src/stores/analyzeStore.ts')).useAnalyzeStore.setState({ phase: 'review', reviewOpen: true, proposalReady: true, proposal: { depth: 'quick', surfaces: { bible: true, style: true, canvas: true, draft: true, worldMap: true }, rows: [
      { proposalId: 'f1#0', kind: 'faction', title: 'Eufaula Salvage Company', summary: 'new faction (company)', action: 'create', selected: true, payload: { name: 'Eufaula Salvage Company', aliases: [], type: 'company', notes: 'Junkyard crew that hauls wrecks out of the lake.', members: ['Tina Marlow'] } },
      { proposalId: 'f2#1', kind: 'faction', title: 'Old Guild', summary: 'A Character card “Old Guild” has this name — use “Move to Factions” in Story Bible review to convert it — not selected', action: 'create', selected: false, payload: { name: 'Old Guild', aliases: [], type: 'guild', notes: '', members: [], characterCardNote: 'x' } },
      { proposalId: 'f3#2', kind: 'faction', title: 'Patrol', summary: 'may be “Lake Patrol” — tick to merge (adds “Patrol” as an alias)', action: 'merge', selected: false, payload: { name: 'Patrol', aliases: [], type: '', notes: '', members: [], mergeCandidates: [{ id: 'x', name: 'Lake Patrol' }], mergeInto: { id: 'x', name: 'Lake Patrol' } } },
      { proposalId: 'c1#3', kind: 'character', title: 'Dell Pruitt', summary: 'personality', action: 'update', selected: true, payload: { name: 'Dell Pruitt', aliases: [], role: 'Supporting', species: '', humanoidForm: null, personality: 'x', appearance: '', relationships: [] } },
    ] } });`, after: async () => { const b = page.locator('[role="dialog"] nav button').filter({ hasText: /^Factions/ }); if (await b.count()) { await b.first().click(); const row = page.locator('[role="dialog"]').getByText('Patrol', { exact: true }); if (await row.count()) await row.first().click(); } } },
  // Background Bible sync panel (PR bg-sync-ui): alone, with Review open, and the Re-check all confirm.
  ...(['bible-bg-sync', 'bible-bg-sync-review'].map((id) => ({ id, open: `${store('/src/stores/bibleSyncStore.ts', 'useBibleSyncStore')}.getState().setReviewPanelOpen(${id.endsWith('review')}); const S = window.__DC__.useBibleScanStore; if (S) { S.getState().setPanelOpen(true); } window.__DC__.useBibleStore.getState().openModal('overview');` }))),
  { id: 'bible-bg-sync-recheck-confirm', sel: '[role="alertdialog"]', open: `${store('/src/stores/bibleSyncStore.ts', 'useBibleSyncStore')}.getState().setReviewPanelOpen(false); const S = window.__DC__.useBibleScanStore; if (S) { S.getState().setPanelOpen(true); } window.__DC__.useBibleStore.getState().openModal('overview');`, after: async () => { const b = page.locator('[data-testid="bg-sync-recheck"]'); if (await b.count() && await b.isEnabled()) { await b.click(); await page.locator('[role="alertdialog"]').waitFor({ timeout: 5000 }); } } },
  { id: 'story-tools', open: `${store('/src/stores/storyToolsStore.ts', 'useStoryToolsStore')}.getState().setPanelOpen(true);` },
  { id: 'recycle-bin', open: `${store('/src/stores/recycleStore.ts', 'useRecycleStore')}.getState().setPanelOpen(true);` },
  { id: 'draft', open: `${store('/src/stores/draftStore.ts', 'useDraftStore')}.getState().setPanelOpen(true);` },
  { id: 'write-settings', open: `${store('/src/stores/writeSettings.ts', 'useWriteSettings')}.setState({ settingsOpen: true });` },
  { id: 'settings', open: `window.__DC__.useSettingsStore.getState().setOpen(true);` },
  { id: 'find-replace', open: `${store('/src/stores/findReplaceStore.ts', 'useFindReplaceStore')}.setState({ open: true });` },
  { id: 'about', open: `window.__DC__.useShellStore.getState().setAboutOpen(true);` },
];
const results = [];
for (const vp of VPS) {
  await page.setViewportSize(vp);
  for (const th of THEMES) {
    await page.evaluate((th) => window.__DC__.useSettingsStore.getState().setThemeId(th), th);
    for (const sc of SCEN) {
      if (ONLY && !ONLY.test(sc.id)) continue;
      await close();
      try {
        await page.evaluate(`(async () => { ${sc.open} })()`);
        await sleep(300);
        if (sc.after) { await sc.after(); await sleep(300); }
        const m = await page.evaluate(MEASURE, sc.sel || '[role="dialog"]');
        const r = { scenario: sc.id, theme: th, vp: `${vp.width}x${vp.height}`, ...m };
        if (m.problems?.length || (th === 'blossom' && /^bible-review$|bible-factions|bible-bg-sync|analyze-review|series-assign|story-tools|settings$|recycle|draft|find|write/.test(sc.id))) r.shot = `${OUT}/${sc.id}-${th}-${vp.width}x${vp.height}.png`, await page.screenshot({ path: r.shot });
        results.push(r);
      } catch (e) { results.push({ scenario: sc.id, theme: th, vp: `${vp.width}x${vp.height}`, error: String(e).slice(0, 200) }); }
    }
    await close();
  }
}
await browser.close();
const bad = results.filter((r) => r.error || r.missing || r.problems?.length);
fs.writeFileSync(`${OUT}/results.json`, JSON.stringify({ base: BASE, results, errors }, null, 2));
const bible = results.filter((r) => r.scenario === 'bible-review');
for (const r of bible) console.log(`[bible-review] ${r.theme}@${r.vp} dialog=${r.panel?.top}-${r.panel?.bottom} done=${r.done?.top}-${r.done?.bottom} inside=${r.done?.inside} reviewH=${r.reviewH} scrollH/clientH=${r.scrollH}/${r.clientH}`);
const byScen = {};
for (const r of results) { const k = `${r.scenario}@${r.vp}`; byScen[k] = byScen[k] || { ok: 0, bad: 0, sample: null }; if (r.error || r.missing || r.problems?.length) { byScen[k].bad++; byScen[k].sample ||= r.error || (r.missing ? 'missing' : r.problems.join(' | ')); } else byScen[k].ok++; }
for (const [k, v] of Object.entries(byScen)) console.log(`${v.bad ? 'FAIL' : 'ok  '} ${k} ok=${v.ok} bad=${v.bad}${v.sample ? ' :: ' + v.sample.slice(0, 300) : ''}`);
console.log(`TOTAL ${results.length} measured, ${bad.length} failing; pageErrors=${errors.length}`);
process.exit(bad.length ? 1 : 0);
