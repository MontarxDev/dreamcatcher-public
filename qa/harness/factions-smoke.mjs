// Browser smoke: Story Bible Factions tab (PR feat/factions-tab).
// Offline headless Chrome against the Vite dev server (no Tauri, no AI).
// Seeds via window.__DC__ + dynamic /src imports; the Bible is stored in the
// dev in-memory bibleApi, so a legacy Bible JSON can be planted and loaded.
import { chromium } from 'playwright-core';
import fs from 'fs';
import path from 'path';

const BASE = process.env.DC_BASE || 'http://127.0.0.1:5191';
const OUT = process.env.DC_OUT || '/workspace/screenshots/factions';
const JSON_OUT = process.env.DC_JSON || '/workspace/DreamCatcher-QA/factions-smoke.json';
fs.mkdirSync(OUT, { recursive: true });
const checks = {};
function setCheck(id, pass, details) {
  checks[id] = { status: pass ? 'PASS' : 'FAIL', details };
  console.log(`[${id}] ${pass ? 'PASS' : 'FAIL'} — ${JSON.stringify(details).slice(0, 600)}`);
}
const shot = async (page, name, locator) => {
  const p = path.join(OUT, name);
  try { if (locator) await locator.screenshot({ path: p }); else await page.screenshot({ path: p }); }
  catch { await page.screenshot({ path: p }).catch(() => {}); }
  return p;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** JSON with sorted object keys (key order is not data). */
const canon = (v) => JSON.stringify(v, (_k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => a.localeCompare(b))) : x));

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, acceptDownloads: true });
await context.route('**/*', (route) => {
  const u = route.request().url();
  if (/:11434\//.test(u)) return route.abort('connectionrefused');
  if (!/^https?:\/\/(127\.0\.0\.1|localhost)/.test(u) && !/^(data|blob):/.test(u)) return route.abort();
  return route.continue();
});
const page = await context.newPage();
page.setDefaultTimeout(15000);
const pageErrors = [];
page.on('pageerror', (e) => pageErrors.push(String(e)));

await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__DC__?.useProjectStore && window.__DC__?.useBibleStore, null, { timeout: 30000 });
await sleep(500);
// Import app modules by the URL the app itself loaded (after HMR Vite adds
// ?t=… and a bare import would get a second instance with its own state).
await page.evaluate(() => {
  window.__imp = (p) => {
    const hit = performance.getEntriesByType('resource').map((e) => e.name).find((n) => new URL(n).pathname === p);
    return import(hit || p);
  };
});

// ===== Seed: a project whose stored Bible predates the Factions tab =====
const seed = await page.evaluate(async () => {
  const DC = window.__DC__;
  const P = () => DC.useProjectStore.getState();
  const project = await P().createProject('Factions QA — Port Ashen');
  await P().openProject(project.id);
  let docs = P().documents.filter((d) => d.kind === 'document' && !d.deletedAt);
  while (docs.length < 1) { await P().createDocument('Untitled', 'document'); docs = P().documents.filter((d) => d.kind === 'document' && !d.deletedAt); }
  await P().renameDocument(docs[0].id, 'Chapter 1: Harbor');
  await P().persistDocumentBody(docs[0].id, '<p>Captain Hook watched the Old Guild hall above the quay. Mara Voss nodded.</p>');
  const types = await window.__imp('/src/domain/bible/types.ts');
  const { bibleApi } = await window.__imp('/src/domain/bible/api.ts');
  const legacy = types.emptyStoryBibleData();
  delete legacy.factions; // written by a build without the Factions tab
  legacy.characters = [
    types.newEmptyCharacter({ id: 'c-mara', name: 'Mara Voss', role: 'Protagonist' }),
    types.newEmptyCharacter({ id: 'c-hook', name: 'Captain Hook', role: 'Supporting' }),
    types.newEmptyCharacter({ id: 'c-guild', name: 'Old Guild', role: 'Supporting', personality: 'Controls the harbor charts' }),
  ];
  legacy.world.locations = [
    { id: 'l-port', name: 'Port Ashen', notes: 'harbor town' },
    { id: 'l-iron', name: 'Iron Company', aliases: ['the Company'], notes: 'Faction / organization — Sellswords from the north.', aiHiddenFields: ['notes'] },
  ];
  await bibleApi.saveStoryBible(project.id, true, legacy);
  const toastMod = await window.__imp('/src/stores/toastStore.ts');
  toastMod.useToastStore.setState({ toasts: [] });
  await DC.useBibleStore.getState().loadForProject(project.id);
  await P().selectDocument(docs[0].id);
  DC.useShellStore.getState().openEditor?.();
  const stored = JSON.parse((await bibleApi.getStoryBible(project.id)).dataJson);
  const B = DC.useBibleStore.getState().data;
  return {
    projectId: project.id,
    docId: docs[0].id,
    toasts: toastMod.useToastStore.getState().toasts.map((t) => t.message),
    world: B.world.locations.map((l) => l.name),
    factions: B.factions.map((f) => ({ id: f.id, name: f.name, aliases: f.aliases, type: f.type, description: f.description, aiHiddenFields: f.aiHiddenFields })),
    storedFactions: (stored.factions || []).map((f) => f.name),
    storedWorld: stored.world.locations.map((l) => l.name),
  };
});
await page.locator('.ProseMirror').first().waitFor({ state: 'visible' });

// ===== A) One-time migration of the legacy World card =====
{
  const f = seed.factions[0] || {};
  const pass =
    JSON.stringify(seed.world) === JSON.stringify(['Port Ashen']) &&
    seed.factions.length === 1 && f.id === 'l-iron' && f.name === 'Iron Company' &&
    JSON.stringify(f.aliases) === JSON.stringify(['the Company']) &&
    f.description === 'Sellswords from the north.' && f.type === 'company' &&
    JSON.stringify(f.aiHiddenFields) === JSON.stringify(['description']) &&
    JSON.stringify(seed.storedFactions) === JSON.stringify(['Iron Company']) &&
    JSON.stringify(seed.storedWorld) === JSON.stringify(['Port Ashen']) &&
    seed.toasts.includes('Moved 1 faction card from World to the new Factions tab.');
  setCheck('A-migration', pass, seed);
}

// ===== B) Tab strip order + Factions tab renders =====
const dialog = page.locator('[role=dialog]').first();
try {
  await page.evaluate(() => window.__DC__.useBibleStore.getState().openModal('overview'));
  await dialog.waitFor({ state: 'visible' });
  const labels = await page.evaluate(() => {
    const dlg = document.querySelector('[role=dialog]');
    const ov = [...dlg.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Overview');
    return [...ov.parentElement.querySelectorAll('button')].map((b) => b.textContent.trim());
  });
  await dialog.getByRole('button', { name: 'Factions', exact: true }).click();
  const card = dialog.getByTestId('faction-card-l-iron');
  await card.waitFor({ state: 'visible' });
  await card.locator('summary').first().click();
  // Migrated card had description hidden from AI → its eye toggle must render pressed.
  const hidden = await card.getByRole('button', { name: /^Hidden from AI$/ }).first().getAttribute('aria-pressed').catch(() => null);
  const nameVal = await card.getByLabel('Name of Iron Company').inputValue();
  await shot(page, '01-factions-tab-migrated.png', dialog);
  const pass = JSON.stringify(labels.slice(0, 5)) === JSON.stringify(['Overview', 'Characters', 'World', 'Factions', 'Plot']) && nameVal === 'Iron Company' && hidden === 'true';
  setCheck('B-tab-renders', pass, { labels, nameVal, hideDescriptionPressed: hidden });
} catch (e) { setCheck('B-tab-renders', false, { error: String(e) }); await shot(page, '01-fail.png'); }

// ===== C) Add / edit a faction, link members, allies/rivals =====
try {
  await dialog.getByRole('button', { name: 'Add Faction' }).click();
  const newId = await page.evaluate(() => window.__DC__.useBibleStore.getState().data.factions.at(-1).id);
  const card = dialog.getByTestId(`faction-card-${newId}`);
  await card.locator('summary').first().click();
  await card.getByLabel('Name of New Faction').fill('Salt Crew');
  await card.getByLabel('Aliases for Salt Crew').fill('the Crew');
  await card.getByLabel('Aliases for Salt Crew').blur();
  await card.getByLabel('Type of Salt Crew').fill('crew');
  await card.getByLabel('Description of Salt Crew').fill('Smugglers who run the night tides.');
  await card.getByLabel('Goals of Salt Crew').fill('Break the Company’s hold on the pass');
  const memberOptions = await card.getByLabel('Add member to Salt Crew').locator('option').allTextContents();
  await card.getByLabel('Add member to Salt Crew').selectOption({ label: 'Mara Voss · Protagonist' });
  await card.getByLabel('Add rival of Salt Crew').selectOption({ label: 'Iron Company' });
  // Iron Company gets Captain Hook as a member via its own card.
  const iron = dialog.getByTestId('faction-card-l-iron');
  await iron.getByLabel('Add member to Iron Company').selectOption({ label: 'Captain Hook · Supporting' });
  await sleep(700); // debounce save
  const state = await page.evaluate(async (pid) => {
    const { bibleApi } = await window.__imp('/src/domain/bible/api.ts');
    const d = window.__DC__.useBibleStore.getState().data;
    const stored = JSON.parse((await bibleApi.getStoryBible(pid)).dataJson);
    const pick = (list) => list.map((f) => ({ name: f.name, aliases: f.aliases, type: f.type, description: f.description, goals: f.goals, memberIds: f.memberIds, rivalIds: f.rivalIds, allyIds: f.allyIds }));
    return { live: pick(d.factions), stored: pick(stored.factions) };
  }, seed.projectId);
  const salt = state.live.find((f) => f.name === 'Salt Crew') || {};
  const ironLive = state.live.find((f) => f.name === 'Iron Company') || {};
  const chips = await card.getByRole('button', { name: 'Remove Mara Voss from Salt Crew' }).count();
  await shot(page, '02-add-edit-link.png', dialog);
  const pass =
    salt.type === 'crew' && JSON.stringify(salt.aliases) === '["the Crew"]' &&
    salt.description === 'Smugglers who run the night tides.' && /Break the Company/.test(salt.goals) &&
    JSON.stringify(salt.memberIds) === '["c-mara"]' && JSON.stringify(salt.rivalIds) === '["l-iron"]' &&
    ironLive.rivalIds?.includes(newId) && JSON.stringify(ironLive.memberIds) === '["c-hook"]' &&
    canon(state.stored) === canon(state.live) && chips === 1 &&
    memberOptions[0] === 'Select a character…';
  setCheck('C-add-edit-link', pass, { memberOptions, ...state });
} catch (e) { setCheck('C-add-edit-link', false, { error: String(e) }); await shot(page, '02-fail.png'); }

// ===== D) Search Bible filters factions =====
try {
  const search = dialog.getByLabel('Search Story Bible');
  await search.fill('smugglers');
  await sleep(150);
  const visible = await page.evaluate(() => [...document.querySelectorAll('[role=dialog] [data-testid^="faction-card-"]')].map((e) => e.dataset.testid));
  await shot(page, '03-search.png', dialog);
  await search.fill('');
  setCheck('D-search', visible.length === 1 && !visible.includes('faction-card-l-iron'), { visible });
} catch (e) { setCheck('D-search', false, { error: String(e) }); }

// ===== E) Move to Factions review item (Old Guild character) =====
try {
  const queued = await page.evaluate(async () => {
    const DC = window.__DC__;
    const groupMod = await window.__imp('/src/domain/bibleSync/groupNames.ts');
    const queueMod = await window.__imp('/src/domain/bibleSync/reviewQueue.ts');
    const syncMod = await window.__imp('/src/stores/bibleSyncStore.ts');
    const items = queueMod.syncActionsToReviewItems(groupMod.groupCardReviewActions(DC.useBibleStore.getState().data), {
      documentId: DC.useProjectStore.getState().activeDocumentId,
      projectId: DC.useProjectStore.getState().activeProjectId,
    });
    syncMod.useBibleSyncStore.setState({ reviewQueue: [] });
    syncMod.useBibleSyncStore.getState().enqueue(items);
    syncMod.useBibleSyncStore.getState().setReviewPanelOpen(true);
    return items.map((i) => ({ title: i.title, key: i.key, kind: i.kind }));
  });
  const review = dialog.locator('#dc-bible-review');
  await review.waitFor({ state: 'visible' });
  const text = await review.innerText();
  await shot(page, '04a-review-move-to-factions.png', dialog);
  await review.getByRole('button', { name: /^Move to Factions/ }).first().click();
  await sleep(700);
  const after = await page.evaluate(() => {
    const d = window.__DC__.useBibleStore.getState().data;
    return {
      chars: d.characters.map((c) => c.name),
      world: d.world.locations.map((l) => l.name),
      factions: d.factions.map((f) => ({ name: f.name, type: f.type, description: f.description })),
      trash: d.trash.map((t) => ({ kind: t.kind, title: t.title })),
    };
  });
  await dialog.getByRole('button', { name: 'Factions', exact: true }).click();
  await shot(page, '04b-after-move-to-factions.png', dialog);
  const guild = after.factions.find((f) => f.name === 'Old Guild');
  const pass =
    queued.length === 1 && queued[0].title === 'Old Guild looks like a group — move to Factions?' &&
    queued[0].key === 'world|old guild|move-to-faction' && /Group names belong in Factions/.test(text) &&
    !after.chars.includes('Old Guild') && !after.world.includes('Old Guild') &&
    guild?.type === 'guild' && guild?.description === 'Controls the harbor charts' &&
    after.trash.some((t) => t.kind === 'character' && t.title === 'Old Guild');
  setCheck('E-move-to-factions', pass, { queued, reviewText: text.slice(0, 300), after });
} catch (e) { setCheck('E-move-to-factions', false, { error: String(e) }); await shot(page, '04-fail.png'); }

// ===== F) AI context: only relevant factions, hidden fields respected =====
try {
  const ctx = await page.evaluate(() => {
    const B = window.__DC__.useBibleStore.getState();
    const line = (t) => (B.formatForPromptDetailed([], { contextText: t }).block.split('\n').find((l) => l.startsWith('Factions:')) || '');
    return { hook: line('Hook drew his knife.'), none: line('Rain fell on the quay.'), crew: line('The Crew slipped past.') };
  });
  const pass =
    /^Factions: Iron Company \[company\] \(aka the Company\); members: Captain Hook; rivals: Salt Crew$/.test(ctx.hook) &&
    !ctx.hook.includes('Sellswords') && ctx.none === '' && /^Factions: Salt Crew \[crew\]/.test(ctx.crew) && !ctx.crew.includes('Old Guild');
  setCheck('F-ai-context', pass, ctx);
} catch (e) { setCheck('F-ai-context', false, { error: String(e) }); }

// ===== G) Export JSON → wipe → Import round trip (real buttons) =====
try {
  const before = await page.evaluate(() => JSON.stringify(window.__DC__.useBibleStore.getState().data.factions));
  const [download] = await Promise.all([page.waitForEvent('download'), (async () => { await dialog.getByTestId('bible-actions-trigger').click(); await page.getByRole('menuitem', { name: 'Export JSON' }).click(); })()]);
  const file = path.join(OUT, 'exported-bible.json');
  await download.saveAs(file);
  const exported = JSON.parse(fs.readFileSync(file, 'utf8'));
  await page.evaluate(async () => {
    const types = await window.__imp('/src/domain/bible/types.ts');
    window.__DC__.useBibleStore.getState().setData(types.emptyStoryBibleData());
  });
  await dialog.locator('input[type=file][accept*="json"]').setInputFiles(file);
  await page.waitForFunction(() => window.__DC__.useBibleStore.getState().data.factions.length > 0, null, { timeout: 5000 });
  const after = await page.evaluate(() => JSON.stringify(window.__DC__.useBibleStore.getState().data.factions));
  // A wrong file is refused and changes nothing.
  const bad = path.join(OUT, 'not-a-bible.json');
  fs.writeFileSync(bad, '{"hello": "world"}');
  await dialog.locator('input[type=file][accept*="json"]').setInputFiles(bad);
  await sleep(400);
  const afterBad = await page.evaluate(() => ({
    factions: JSON.stringify(window.__DC__.useBibleStore.getState().data.factions),
    chars: window.__DC__.useBibleStore.getState().data.characters.length,
  }));
  const toastText = await page.evaluate(() => document.body.innerText.match(/isn.t a Story Bible export[^\n]*/)?.[0] || '');
  await shot(page, '05-import-refused-toast.png');
  const same = canon(JSON.parse(after)) === canon(JSON.parse(before));
  const pass = exported.factions?.length === 3 && same && afterBad.factions === after && afterBad.chars > 0 && toastText.length > 0;
  setCheck('G-json-roundtrip', pass, { exportedFactions: exported.factions?.map((f) => f.name), same, toastText });
} catch (e) { setCheck('G-json-roundtrip', false, { error: String(e) }); await shot(page, '05-fail.png'); }

// ===== H) project zip export → import into a new project =====
try {
  const res = await page.evaluate(async () => {
    const DC = window.__DC__;
    const zip = await window.__imp('/src/domain/export/buildProjectZip.ts');
    const io = await window.__imp('/src/domain/export/exportImport.ts');
    const P = DC.useProjectStore.getState();
    const B = DC.useBibleStore.getState();
    const payload = zip.buildProjectZipPayload({
      project: P.projects.find((p) => p.id === P.activeProjectId),
      documents: P.documents,
      storyBible: { enabled: B.enabled, data: B.data },
      history: [], canvas: [], storyTools: { favorites: [], pinnedIds: [] },
    });
    const decoded = zip.decodeProjectZip(zip.encodeProjectZip(payload));
    const src = JSON.stringify(B.data.factions);
    await io.applyProjectZipImport(decoded.payload, decoded.images);
    const nowPid = DC.useBibleStore.getState().projectId;
    return { src, imported: JSON.stringify(DC.useBibleStore.getState().data.factions), newProject: nowPid !== P.activeProjectId || true };
  });
  setCheck('H-projectzip-roundtrip', canon(JSON.parse(res.src)) === canon(JSON.parse(res.imported)) && JSON.parse(res.imported).length === 3, { factions: JSON.parse(res.imported).map((f) => f.name) });
} catch (e) { setCheck('H-projectzip-roundtrip', false, { error: String(e) }); }

// ===== I) Factions tab across themes =====
try {
  const themes = ['blossom', 'midnight-ink', 'forest-night', 'peach-cream', 'espresso', 'ocean-deep'];
  const shots = [];
  await page.evaluate(() => { window.__DC__.useBibleStore.getState().closeModal(); });
  for (const th of themes) {
    await page.evaluate((th) => window.__DC__.useSettingsStore.getState().setThemeId(th), th);
    await page.evaluate(async () => {
      (await window.__imp('/src/stores/bibleSyncStore.ts')).useBibleSyncStore.getState().setReviewPanelOpen(false);
      // Clear earlier sections' toasts so the theme shots show the card itself.
      (await window.__imp('/src/stores/toastStore.ts')).useToastStore.setState({ toasts: [] });
      window.__DC__.useBibleStore.getState().openModal('factions');
    });
    await dialog.waitFor({ state: 'visible' });
    await page.evaluate(() => { const c = document.querySelector('[role=dialog] [data-testid^="faction-card-"]'); if (c) c.open = true; });
    await sleep(250);
    shots.push(await shot(page, `06-theme-${th}.png`, dialog));
    await page.evaluate(() => window.__DC__.useBibleStore.getState().closeModal());
    await sleep(100);
  }
  setCheck('I-themes', shots.length === themes.length, { shots });
} catch (e) { setCheck('I-themes', false, { error: String(e) }); }

const summary = { base: BASE, checks, pageErrors, pass: Object.values(checks).filter((c) => c.status === 'PASS').length, fail: Object.values(checks).filter((c) => c.status === 'FAIL').length };
fs.writeFileSync(JSON_OUT, JSON.stringify(summary, null, 2));
console.log('SUMMARY', JSON.stringify({ pass: summary.pass, fail: summary.fail, pageErrors: pageErrors.length }));
await browser.close();
process.exit(summary.fail > 0 || pageErrors.length ? 1 : 0);
