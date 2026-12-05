// Browser smoke: factions in Analyze, Bible CSV import and Chat edit actions
// (PR feat/factions-everywhere). Vite dev server (DC_BASE, default :5193),
// mock Ollama on loopback (no real AI, nothing leaves the machine).
import { chromium } from 'playwright-core';
import fs from 'fs';
import path from 'path';

const BASE = process.env.DC_BASE || 'http://127.0.0.1:5193';
const OUT = process.env.DC_OUT || '/workspace/screenshots/factions-everywhere';
const JSON_OUT = process.env.DC_JSON || '/workspace/DreamCatcher-QA/factions-everywhere-smoke.json';
fs.mkdirSync(OUT, { recursive: true });
const checks = {};
function setCheck(id, pass, details) { checks[id] = { status: pass ? 'PASS' : 'FAIL', details }; console.log(`[${id}] ${pass ? 'PASS' : 'FAIL'} — ${JSON.stringify(details).slice(0, 700)}`); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function shot(page, name, locator) { const p = path.join(OUT, name); try { if (locator) await locator.screenshot({ path: p }); else await page.screenshot({ path: p }); } catch { await page.screenshot({ path: p }).catch(() => {}); } return p; }

const PASS_A = {
  characters: [
    { name: 'Mara Voss', aliases: [], role: 'Protagonist', species: '', humanoidForm: null, personality: 'stubborn pilot', appearance: '', relationships: [{ targetName: 'Iron Company', note: 'sworn member' }] },
    { name: 'Old Guild', aliases: [], role: 'Other', species: '', humanoidForm: null, personality: 'keeps the harbor charts', appearance: '', relationships: [] },
    { name: 'Tobin Reyes', aliases: [], role: 'Supporting', species: '', humanoidForm: null, personality: 'quartermaster', appearance: '', relationships: [] },
  ],
  locations: [{ name: 'Port Ashen', notes: 'harbor town' }],
  factions: [{ name: 'Iron Company', type: 'company', notes: 'Sellswords paid in iron', members: ['Tobin Reyes'] }],
  beats: [], scenes: [],
  overviewHints: { genre: '', subgenre: '', synopsisBeat: '', braindumpBeat: '', keyDetails: [] },
  worldHints: { magicRulesHint: '', timelineHint: '' },
  geography: { travels: [], journeyStops: [] }, themes: [], imagePrompts: [], styleNotes: [], chunkSummary: 'Mara joins the Iron Company.',
};
const CHAT_REPLY = 'The Iron Company should get a rival.\n```json\n' + JSON.stringify({ actions: [
  { type: 'add_faction', name: 'Salt Crew', kind: 'crew', note: 'Smugglers who run the night tides', goals: 'Break the Company', members: ['Tobin Reyes'] },
  { type: 'update_faction', name: 'the Iron Company', note: 'Hold the northern pass', aliases: ['the Company'], members: ['Mara Voss'] },
  { type: 'add_character', name: 'Harbor Watch', note: 'County guards' },
] }) + '\n```';
const aiRequests = [];
async function routes(context) {
  await context.route('**/*', async (route) => {
    const req = route.request(); const u = req.url(); let host = '';
    try { host = new URL(u).host; } catch {}
    if (/:11434$/.test(host)) {
      const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS' };
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
      if (u.endsWith('/api/tags')) return route.fulfill({ status: 200, headers: { ...cors, 'Content-Type': 'application/json' }, body: JSON.stringify({ models: [{ name: 'mock-llm:latest' }] }) });
      if (u.endsWith('/api/chat')) {
        let body = {}; try { body = JSON.parse(req.postData() || '{}'); } catch {}
        const sys = (body.messages || []).find((m) => m.role === 'system')?.content || '';
        const user = (body.messages || []).filter((m) => m.role === 'user').map((m) => m.content).join('\n');
        let kind = 'other'; let content = '{}';
        if (/Extract structured story facts/i.test(sys)) { kind = 'passA'; content = JSON.stringify(PASS_A); }
        else if (/synthesizing a Story Bible overview/i.test(sys)) { kind = 'passB'; content = JSON.stringify({ styleSample: '', genre: '', subgenre: '', synopsis: '', braindump: '', keyDetails: [], magicRules: '', timeline: '', draftExtraInstructions: '', suggestedTones: [] }); }
        else if (/Pack themes/i.test(sys)) { kind = 'passC'; content = JSON.stringify({ themes: [], canvasNotes: [], journeys: [] }); }
        else if (/DreamCatcher Chat/i.test(sys)) { kind = 'chat'; content = CHAT_REPLY; }
        else if (/Story Bible sync actions/i.test(sys)) { kind = 'bible-sync'; content = JSON.stringify({ actions: [] }); }
        aiRequests.push({ kind, sys: sys.slice(0, 4000), user: user.slice(0, 4000) });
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

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await routes(context);
const page = await context.newPage();
page.setDefaultTimeout(20000);
const pageErrors = [];
page.on('pageerror', (e) => pageErrors.push(String(e)));
page.on('dialog', (d) => d.accept().catch(() => {}));
await page.addInitScript(() => performance.setResourceTimingBufferSize(10000));
await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__DC__?.useProjectStore && window.__DC__?.useBibleStore, null, { timeout: 30000 });
await sleep(500);
await page.evaluate(() => {
  window.__imp = (p) => {
    const hit = performance.getEntriesByType('resource').map((e) => e.name).find((n) => new URL(n).pathname === p);
    return import(hit || p);
  };
});
await page.evaluate(async () => { await window.__DC__.useOllamaStatusStore.getState().refresh(); });
await page.waitForFunction(() => window.__DC__.canUseAi(), null, { timeout: 15000 });

const seed = await page.evaluate(async () => {
  const DC = window.__DC__;
  const P = () => DC.useProjectStore.getState();
  // No quiet background updates during the smoke (they are not under test here).
  DC.useSettingsStore.setState?.({ quietBibleUpdates: false });
  const project = await P().createProject('Factions Everywhere QA');
  await P().openProject(project.id);
  let docs = P().documents.filter((d) => d.kind === 'document' && !d.deletedAt);
  while (docs.length < 1) { await P().createDocument('Untitled', 'document'); docs = P().documents.filter((d) => d.kind === 'document' && !d.deletedAt); }
  await P().renameDocument(docs[0].id, 'Chapter 1: Harbor');
  await P().persistDocumentBody(docs[0].id, '<p>Mara Voss, a sworn member of the Iron Company, walked past the Old Guild hall in Port Ashen. Tobin Reyes counted the iron.</p>');
  await DC.useBibleStore.getState().loadForProject(project.id);
  const types = await window.__imp('/src/domain/bible/types.ts');
  const data = structuredClone(DC.useBibleStore.getState().data);
  data.characters = [
    types.newEmptyCharacter({ id: 'c-mara', name: 'Mara Voss', role: 'Protagonist' }),
    types.newEmptyCharacter({ id: 'c-guild', name: 'Old Guild', role: 'Supporting', personality: 'Controls the harbor charts' }),
  ];
  data.world.locations = [{ id: 'l-port', name: 'Port Ashen', notes: 'harbor town' }];
  data.factions = [];
  DC.useBibleStore.getState().setData(data);
  await P().selectDocument(docs[0].id);
  DC.useShellStore.getState().openEditor?.();
  return { projectId: project.id, docId: docs[0].id };
});
await page.locator('.ProseMirror').first().waitFor({ state: 'visible' });
const bibleNow = () => page.evaluate(() => {
  const B = window.__DC__.useBibleStore.getState().data;
  const name = (id) => B.characters.find((c) => c.id === id)?.name ?? `?${id}`;
  const fname = (id) => B.factions.find((f) => f.id === id)?.name ?? `?${id}`;
  return {
    characters: B.characters.map((c) => c.name),
    world: B.world.locations.map((l) => l.name),
    factions: B.factions.map((f) => ({ name: f.name, type: f.type, description: f.description, goals: f.goals, aliases: f.aliases ?? [], members: f.memberIds.map(name), allies: f.allyIds.map(fname), rivals: f.rivalIds.map(fname) })),
  };
});
const clearToasts = () => page.evaluate(async () => (await window.__imp('/src/stores/toastStore.ts')).useToastStore.setState({ toasts: [] }));

// ===== A) Analyze proposes / merges Faction cards =====
try {
  await page.evaluate(async () => {
    const { useAnalyzeStore } = await window.__imp('/src/stores/analyzeStore.ts');
    const s = useAnalyzeStore.getState();
    s.openPanel({ scope: 'project' });
    s.setScope('project');
    s.setDepth('quick');
    await s.start(null);
  });
  await page.waitForFunction(async () => {
    const { useAnalyzeStore } = await window.__imp('/src/stores/analyzeStore.ts');
    const s = useAnalyzeStore.getState();
    return !!s.proposal || s.proposalReady || s.phase === 'error';
  }, null, { timeout: 60000, polling: 500 });
  const proposal = await page.evaluate(async () => {
    const { useAnalyzeStore } = await window.__imp('/src/stores/analyzeStore.ts');
    useAnalyzeStore.getState().closePanel?.();
    useAnalyzeStore.getState().openReview();
    const p = useAnalyzeStore.getState().proposal;
    return {
      phase: useAnalyzeStore.getState().phase,
      rows: (p?.rows ?? []).filter((r) => ['character', 'location', 'faction'].includes(r.kind)).map((r) => ({ kind: r.kind, title: r.title, action: r.action, selected: r.selected, summary: r.summary, members: r.payload?.members })),
    };
  });
  const dialog = page.getByRole('dialog').filter({ hasText: 'Review Analyze proposals' });
  await dialog.waitFor({ state: 'visible' });
  await dialog.getByRole('button', { name: /^Factions/ }).click();
  await sleep(300);
  await shot(page, '01-analyze-review-factions-tab.png', dialog);
  const passARequest = aiRequests.find((r) => r.kind === 'passA');
  await dialog.getByRole('button', { name: 'Apply selected' }).click();
  await sleep(500);
  const after = await bibleNow();
  const iron = after.factions.find((f) => f.name === 'Iron Company');
  const rowIron = proposal.rows.find((r) => r.kind === 'faction' && r.title === 'Iron Company');
  const rowGuild = proposal.rows.find((r) => r.kind === 'faction' && r.title === 'Old Guild');
  const pass =
    !!rowIron && rowIron.selected && rowIron.action === 'create' &&
    !!rowGuild && rowGuild.selected === false && /Move to Factions/.test(rowGuild.summary) &&
    !proposal.rows.some((r) => r.kind === 'character' && r.title === 'Old Guild') &&
    !proposal.rows.some((r) => r.kind === 'location' && /Company|Guild/.test(r.title)) &&
    !!iron && iron.type === 'company' && iron.description === 'Sellswords paid in iron' &&
    JSON.stringify([...iron.members].sort()) === JSON.stringify(['Mara Voss', 'Tobin Reyes']) &&
    !after.factions.some((f) => f.name === 'Old Guild') && after.characters.includes('Old Guild') &&
    /factions\[\{name,type,notes,members\[\]\}\]|"factions"/.test(passARequest?.user || '') &&
    /never characters/.test(passARequest?.sys || '');
  setCheck('A-analyze-factions', pass, { proposal, after, passAHasFactionSchema: /"factions"/.test(passARequest?.user || '') });
  await page.evaluate(() => window.__DC__.useBibleStore.getState().openModal('factions'));
  const bdlg = page.getByRole('dialog').first();
  await bdlg.waitFor({ state: 'visible' });
  await sleep(300);
  await clearToasts();
  await shot(page, '02-bible-factions-after-analyze.png', bdlg);
  await page.keyboard.press('Escape');
} catch (e) { setCheck('A-analyze-factions', false, { error: String(e) }); await shot(page, '01-fail.png'); }

// ===== B) Bible CSV import with a factions block =====
try {
  const csv = [
    '[Characters]',
    'name,role,personality',
    'Ada Quill,Supporting,cartographer',
    '',
    '[Factions]',
    'name,type,description,goals,members,aliases,allies,rivals',
    '"Order of the Heron",order,"Monks who hoard maps, charts and ledgers",Keep the lighthouse lit,Ada Quill; Nobody,Herons,,Iron Company',
    'Iron Company,company,duplicate row,,,,,',
  ].join('\n');
  const csvPath = path.join(OUT, 'factions-import.csv');
  fs.writeFileSync(csvPath, csv);
  await page.evaluate(() => { window.__DC__.useSettingsStore.getState().setOpen(true); });
  const sdlg = page.getByRole('dialog').first();
  await sdlg.waitFor({ state: 'visible' });
  await sdlg.getByRole('button', { name: 'Data', exact: true }).click();
  await clearToasts();
  const btn = sdlg.getByRole('button', { name: 'Import Bible CSV' });
  const tip = await btn.getAttribute('title');
  await page.locator('input[type=file][accept=".csv,text/csv"]').setInputFiles(csvPath);
  await page.waitForFunction(async () => (await window.__imp('/src/stores/toastStore.ts')).useToastStore.getState().toasts.some((t) => /^CSV:/.test(t.message)), null, { timeout: 10000 });
  const toast = await page.evaluate(async () => (await window.__imp('/src/stores/toastStore.ts')).useToastStore.getState().toasts.map((t) => t.message).find((m) => /^CSV:/.test(m)));
  await shot(page, '03-csv-import-note.png', sdlg);
  await page.keyboard.press('Escape');
  const after = await bibleNow();
  const heron = after.factions.find((f) => f.name === 'Order of the Heron');
  const iron = after.factions.find((f) => f.name === 'Iron Company');
  const pass =
    toast === 'CSV: added 1 character, 1 faction; skipped 1. Unknown members (add them as Characters first): Nobody.' &&
    !!heron && heron.type === 'order' && heron.description === 'Monks who hoard maps, charts and ledgers' && heron.goals === 'Keep the lighthouse lit' &&
    JSON.stringify(heron.members) === JSON.stringify(['Ada Quill']) && JSON.stringify(heron.aliases) === JSON.stringify(['Herons']) &&
    JSON.stringify(heron.rivals) === JSON.stringify(['Iron Company']) && iron.rivals.includes('Order of the Heron') &&
    iron.description === 'Sellswords paid in iron' && /factions/.test(tip || '');
  setCheck('B-csv-import-factions', pass, { toast, heron, ironRivals: iron?.rivals, ironDescription: iron?.description, tooltip: tip });
} catch (e) { setCheck('B-csv-import-factions', false, { error: String(e) }); await shot(page, '03-fail.png'); }

// ===== C) Chat "Allow edits" adds / updates factions =====
try {
  await page.evaluate(() => { window.__DC__.useShellStore.getState().setRightSidebarTab('chat'); window.__DC__.useShellStore.setState?.({ rightSidebarOpen: true }); });
  await sleep(400);
  const allow = page.getByLabel('Allow edits (confirm before apply)');
  await allow.waitFor({ state: 'visible' });
  if (!(await allow.isChecked())) await allow.check();
  const input = page.locator('textarea').last();
  await input.fill('Who opposes the Iron Company? Suggest a rival crew.');
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await page.getByRole('button', { name: 'Review & apply edits' }).last().click({ timeout: 20000 });
  const review = page.getByRole('dialog').filter({ hasText: 'Apply chat edits?' });
  await review.waitFor({ state: 'visible', timeout: 20000 });
  const items = await review.locator('label').allInnerTexts();
  await shot(page, '04-chat-edit-review.png', review);
  await review.getByRole('button', { name: 'Apply selected' }).click();
  await sleep(500);
  const chatReq = aiRequests.filter((r) => r.kind === 'chat').at(-1);
  const after = await bibleNow();
  const salt = after.factions.find((f) => f.name === 'Salt Crew');
  const iron = after.factions.find((f) => f.name === 'Iron Company');
  const watch = after.factions.find((f) => f.name === 'Harbor Watch');
  const texts = items.map((t) => t.replace(/\s+/g, ' ').trim());
  const pass =
    texts.some((t) => t.includes('Add faction “Salt Crew”')) &&
    texts.some((t) => t.includes('Update faction “the Iron Company” (description, members, aliases)')) &&
    texts.some((t) => t.includes('Add faction “Harbor Watch” (group name)')) &&
    !!salt && salt.type === 'crew' && JSON.stringify(salt.members) === JSON.stringify(['Tobin Reyes']) && salt.goals === 'Break the Company' &&
    iron.description.includes('Sellswords paid in iron') && iron.description.includes('Hold the northern pass') &&
    JSON.stringify(iron.aliases) === JSON.stringify(['the Company']) &&
    !!watch && !after.characters.includes('Harbor Watch') &&
    /add_faction/.test(chatReq?.sys || '') && /Iron Company/.test(chatReq?.sys || '');
  setCheck('C-chat-faction-actions', pass, { texts, salt, iron, watch: !!watch, protocolHasFactions: /add_faction/.test(chatReq?.sys || ''), bibleGateNamesIron: /Iron Company/.test(chatReq?.sys || '') });
  await page.evaluate(() => window.__DC__.useBibleStore.getState().openModal('factions'));
  const bdlg = page.getByRole('dialog').first();
  await bdlg.waitFor({ state: 'visible' });
  await page.evaluate(() => document.querySelectorAll('[role="dialog"] [data-testid^="faction-card-"]').forEach((d) => { d.open = true; }));
  await sleep(300);
  await clearToasts();
  await shot(page, '05-bible-factions-after-csv-and-chat.png', bdlg);
  await page.keyboard.press('Escape');
} catch (e) { setCheck('C-chat-faction-actions', false, { error: String(e) }); await shot(page, '04-fail.png'); }

setCheck('0-no-page-errors', pageErrors.length === 0, pageErrors.slice(0, 5));
await browser.close();
const pass = Object.values(checks).filter((c) => c.status === 'PASS').length;
const fail = Object.values(checks).length - pass;
fs.writeFileSync(JSON_OUT, JSON.stringify({ base: BASE, at: new Date().toISOString(), checks, aiRequests: aiRequests.map((r) => r.kind) }, null, 2));
console.log('SUMMARY', JSON.stringify({ pass, fail }));
process.exit(fail ? 1 : 0);
