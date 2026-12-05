// Browser smoke for the background whole-project Bible sync (Approach B).
// Vite dev server (DC_BASE, default :5193), mock Ollama on loopback (no real AI),
// Playwright clock for warm-up / pacing. DC_PHASE=state (PR B1) | engine (B2) | all (B3, default).
import { chromium } from 'playwright-core';
import fs from 'fs';
import path from 'path';

const BASE = process.env.DC_BASE || 'http://127.0.0.1:5193';
const PHASE = process.env.DC_PHASE || 'all';
const OUT = process.env.DC_OUT || '/workspace/screenshots/bg-sync';
const JSON_OUT = process.env.DC_JSON || `/workspace/DreamCatcher-QA/bg-sync-smoke-${PHASE}.json`;
fs.mkdirSync(OUT, { recursive: true });
const checks = {};
function setCheck(id, pass, details) { checks[id] = { status: pass ? 'PASS' : 'FAIL', details }; console.log(`[${id}] ${pass ? 'PASS' : 'FAIL'} — ${JSON.stringify(details).slice(0, 900)}`); }
async function shot(page, name) { const p = path.join(OUT, name); await page.screenshot({ path: p }); return p; }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const mock = { mode: 'mock', syncResponse: { actions: [] }, fail: false };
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
        aiRequests.push({ kind: isSync ? 'bible-sync' : 'other', user, chars: sys.length + user.length, at: new Date().toISOString() });
        if (mock.fail) return route.fulfill({ status: 500, headers: cors, body: 'boom' });
        const content = isSync ? JSON.stringify(typeof mock.syncResponse === 'function' ? mock.syncResponse(user) : mock.syncResponse) : 'Mock reply.';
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
const syncs = () => aiRequests.filter((r) => r.kind === 'bible-sync');

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await routes(context);
const page = await context.newPage();
page.setDefaultTimeout(15000);
const pageErrors = [];
page.on('pageerror', (e) => pageErrors.push(String(e)));
page.on('dialog', (d) => d.accept().catch(() => {}));
await page.clock.install();
await page.addInitScript(() => performance.setResourceTimingBufferSize(10000));

async function waitApp() {
  await page.waitForFunction(() => window.__DC__?.useProjectStore && window.__DC__?.useBibleStore, null, { timeout: 30000 });
  await page.evaluate(() => { window.__DC__.useSettingsStore.getState().completeTutorial(); window.__DC__.useShellStore.getState().setTutorialOpen(false); });
  await page.evaluate(() => {
    // Same module instance as the app: follow the dev server's import URLs.
    const CHAIN = {
      '/src/domain/bibleScan/engine.ts': ['/src/App.tsx'],
      '/src/stores/bibleScanStore.ts': ['/src/App.tsx', '/src/domain/bibleScan/engine.ts'],
      '/src/domain/bibleScan/scanState.ts': ['/src/App.tsx', '/src/domain/bibleScan/engine.ts'],
      '/src/stores/bibleSyncStore.ts': ['/src/App.tsx', '/src/stores/bibleSyncQueuePersist.ts'],
    };
    const cache = new Map();
    window.__imp = async (p) => {
      if (!cache.has(p)) {
        let url = '/src/main.tsx';
        for (const step of [...(CHAIN[p] || []), p]) {
          const src = await (await fetch(url)).text();
          const esc = step.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
          const m = src.match(new RegExp(`["'](${esc}(?:\\?[^"']*)?)["']`));
          url = m ? m[1] : step;
        }
        cache.set(p, url);
      }
      return import(cache.get(p));
    };
  });
}

await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
await page.reload({ waitUntil: 'domcontentloaded' });
await waitApp();

// ===================== PHASE state (PR B1) =====================
if (PHASE === 'state' || PHASE === 'all') {
  try {
    const d = await page.evaluate(() => {
      const s = window.__DC__.useSettingsStore.getState();
      return { scan: s.backgroundBibleScan, backfill: s.backgroundBibleBackfill, calls: s.backgroundBibleDailyCalls, pace: s.backgroundBibleOllamaPace, pause: s.backgroundBibleQueuePause, creates: s.backgroundBibleDailyAutoCreates };
    });
    setCheck('S1-settings-defaults', JSON.stringify(d) === JSON.stringify({ scan: 'gated', backfill: 'newNames', calls: 30, pace: 'slow', pause: 50, creates: 20 }), d);
  } catch (e) { setCheck('S1-settings-defaults', false, String(e.message || e)); }
  try {
    const d = await page.evaluate(async () => {
      const m = await import('/src/domain/bibleScan/scanState.ts');
      const api = m.scanStateApi();
      const row = { projectId: 'p', documentId: 'd', chunkHash: 'v1:a:b', ordinal: 0, words: 10, localAt: null, aiAt: null, aiModel: null, status: 'local', reason: 'offline', failCount: 0, nextRetryAt: null, sketch: null };
      await api.upsert([row, { ...row, chunkHash: 'v1:c:d', ordinal: 1 }]);
      const loaded = (await api.load('p')).length;
      const pruned = await api.prune('d', ['v1:a:b']);
      const cleared = await api.clearAi('p');
      await api.ledgerAdd({ projectId: 'p', day: '2026-09-25', aiCalls: 2, estInTokens: 10, estOutTokens: 1, autoCreates: 1 });
      const ledger = await api.ledgerGet('p', '2026-09-25');
      let bad = false; try { await api.upsert([{ ...row, status: 'nope' }]); } catch { bad = true; }
      await api.prefsSet('p', { paused: true });
      return { tauri: '__TAURI_INTERNALS__' in window, loaded, pruned, cleared, ledger: ledger.aiCalls, bad, prefs: (await api.prefsGet('p')).paused };
    });
    setCheck('S2-memory-scan-state-in-browser', !d.tauri && d.loaded === 2 && d.pruned === 1 && d.cleared === 1 && d.ledger === 2 && d.bad && d.prefs === true, d);
  } catch (e) { setCheck('S2-memory-scan-state-in-browser', false, String(e.message || e)); }
  try {
    const d = await page.evaluate(async () => {
      const { chunkChapter } = await import('/src/domain/bibleScan/chunkChapter.ts');
      const para = (i) => `<p>${Array.from({ length: 150 }, (_, j) => `word${(i * 7 + j) % 97}`).join(' ')} Mara${i}.</p>`;
      const long = Array.from({ length: 60 }, (_, i) => para(i)).join('');
      const short = '<h1>Chapter 1</h1><p>Mara Voss climbed the pier.</p>';
      const a = chunkChapter(long).chunks; const b = chunkChapter(short).chunks;
      return { parts: a.length, maxWords: Math.max(...a.map((c) => c.words)), total: a.reduce((n, c) => n + c.words, 0), short: b.length, shortText: b[0]?.text };
    });
    setCheck('S3-chunker-in-browser', d.parts >= 2 && d.maxWords <= 3500 && d.total === 60 * 151 && d.short === 1 && d.shortText === 'Mara Voss climbed the pier.', d);
  } catch (e) { setCheck('S3-chunker-in-browser', false, String(e.message || e)); }
}

// ===================== PHASE engine (PR B2) =====================
const strongP = (name, tag) => `<p>${tag} Later that night, said ${name} to the crowd. Everyone listened to ${name} carefully.</p>`;
const knownP = (tag) => `<p>${tag} Mara Voss climbed the pier. Mara Voss waved at the gulls.</p>`;
const scanStatus = () => page.evaluate(() => { const s = window.__DC__.useBibleScanStore.getState(); return { state: s.state, aiReason: s.aiReason, counts: s.counts, today: s.today, modelLabel: s.modelLabel, current: s.current, chapters: s.chapters.map((c) => ({ title: c.title, kind: c.kind, reason: c.reason ?? null })) }; });
const scanRows = (pid) => page.evaluate(async (pid) => (await (await window.__imp('/src/domain/bibleScan/scanState.ts')).scanStateApi().load(pid)).map((r) => ({ doc: r.documentId, status: r.status, reason: r.reason, model: r.aiModel })), pid);
const bibleNames = () => page.evaluate(() => { const d = window.__DC__.useBibleStore.getState().data; return { characters: d.characters.map((c) => c.name), factions: (d.factions || []).map((f) => f.name) }; });
async function setOllama(up) {
  mock.mode = up ? 'mock' : 'offline';
  await page.evaluate(async () => { await window.__DC__.useOllamaStatusStore.getState().refresh(); });
  await page.waitForFunction((up) => window.__DC__.canUseAi() === up, up, { timeout: 10000 });
}
const UI = PHASE === 'all';
const chipNow = () => page.evaluate(() => document.querySelector('[data-testid="bible-scan-chip"]')?.textContent ?? null);
const chipLog = [];
async function recordChip(label, shotName) {
  if (!UI) return null;
  await sleep(250);
  const text = await chipNow();
  chipLog.push({ label, text });
  if (shotName) await shot(page, shotName);
  return text;
}
if (PHASE === 'engine' || PHASE === 'all') {
  let fx = null;
  try {
    await setOllama(true);
    fx = await page.evaluate(async ({ bodies }) => {
      const DC = window.__DC__; const P = () => DC.useProjectStore.getState();
      const project = await P().createProject('BG Sync Smoke');
      await P().openProject(project.id);
      let docs = P().documents.filter((d) => d.kind === 'document' && !d.deletedAt);
      while (docs.length < bodies.length) { await P().createDocument('Untitled', 'document'); docs = P().documents.filter((d) => d.kind === 'document' && !d.deletedAt); }
      const ids = [];
      for (let i = 0; i < bodies.length; i++) { await P().renameDocument(docs[i].id, bodies[i].title); await P().persistDocumentBody(docs[i].id, bodies[i].body); ids.push(docs[i].id); }
      // Chapter 3 is hidden from AI.
      if (P().setDocumentExcludeFromAi) await P().setDocumentExcludeFromAi(ids[2], true);
      else DC.useProjectStore.setState({ documents: P().documents.map((d) => (d.id === ids[2] ? { ...d, excludeFromAi: true } : d)) });
      const B = DC.useBibleStore.getState();
      B.setData({ ...B.data, characters: [...B.data.characters, { id: 'char-mara', name: 'Mara Voss', aliases: [], role: 'Protagonist', species: '', humanoidForm: false, personality: 'keep me', appearance: '', relationshipLinks: [], alwaysInclude: true, protected: false, portraitImageIds: [] }] });
      DC.useShellStore.getState().openEditor?.();
      return { projectId: project.id, ids, mara: JSON.stringify(DC.useBibleStore.getState().data.characters.find((c) => c.id === 'char-mara')) };
    }, { bodies: [
      { title: 'Chapter 1: Harbor', body: strongP('Tobias Crane', 'SENT1') },
      { title: 'Chapter 2: Pier', body: knownP('SENT2') },
      { title: 'Chapter 3: Secret', body: strongP('Hidden Harrow', 'SENTH') },
      { title: 'Chapter 4: Guild', body: `<p>SENT4 The Iron Guild met at dawn. Later the Iron Guild sent word to Corwin Dale, and Corwin Dale answered.</p>` },
    ] });
    const hidden = await page.evaluate((id) => window.__DC__.useProjectStore.getState().documents.find((d) => d.id === id)?.excludeFromAi, fx.ids[2]);
    await page.clock.runFor(5_000);
    const early = await scanStatus();
    const earlySyncs = syncs().length;
    await recordChip('starting', 'b3-01-chip-starting.png');
    setCheck('E1-warmup-60s', early.state === 'starting' && earlySyncs === 0 && hidden === true, { state: early.state, earlySyncs, hidden });
  } catch (e) { setCheck('E1-warmup-60s', false, String(e.stack || e)); }

  try {
    mock.syncResponse = (user) => {
      if (user.includes('SENT4')) return { actions: [{ type: 'create', entity: 'faction', name: 'Iron Guild', note: 'smiths' }, { type: 'create', entity: 'character', role: 'Supporting', name: 'Corwin Dale' }, { type: 'update', entity: 'character', id: 'C1', name: 'Mara Voss', patch: { personality: 'CHANGED' } }] };
      if (user.includes('SENT1')) return { actions: [{ type: 'create', entity: 'character', role: 'Supporting', name: 'Tobias Crane' }] };
      return { actions: [] };
    };
    // Setting up the chapters counts as typing: Ollama slow pace waits 2 min after it.
    await page.clock.runFor(60_000); await sleep(600);
    const beforeQuiet = syncs().length;
    await page.clock.runFor(62_000); await sleep(800);
    const afterFirst = syncs().length;
    // ... and ≥ 3 min between checks.
    await page.clock.runFor(90_000); await sleep(400);
    const midGap = syncs().length;
    await page.clock.runFor(95_000); await sleep(800);
    const reqs = syncs();
    const sentinelHits = reqs.map((r) => ['SENT1', 'SENT2', 'SENTH', 'SENT4'].filter((t) => r.user.includes(t)));
    const rows = await scanRows(fx.projectId);
    const st = await scanStatus();
    const names = await bibleNames();
    const maraNow = await page.evaluate(() => JSON.stringify(window.__DC__.useBibleStore.getState().data.characters.find((c) => c.id === 'char-mara')));
    const d = { beforeQuiet, afterFirst, midGap, total: reqs.length, sentinelHits, maxChars: Math.max(...reqs.map((r) => r.chars)), rows, names, maraSame: maraNow === fx.mara, state: st.state, counts: st.counts, model: st.modelLabel, today: st.today };
    const one = sentinelHits.every((h) => h.length === 1) && !sentinelHits.flat().includes('SENTH') && !sentinelHits.flat().includes('SENT2');
    setCheck('E2-ai-when-unclear-one-part-per-prompt', beforeQuiet === 0 && afterFirst === 1 && midGap === 1 && reqs.length === 2 && one && d.maxChars < 20000 && rows.some((r) => r.doc === fx.ids[1] && r.status === 'ai_not_needed') && !rows.some((r) => r.doc === fx.ids[2]), d);
    setCheck('E3-factions-routing-and-no-auto-update', names.factions.includes('Iron Guild') && !names.characters.some((n) => /Guild/.test(n)) && names.characters.includes('Corwin Dale') && !names.characters.includes('Hidden Harrow') && d.maraSame, { names, maraSame: d.maraSame });
    setCheck('E4-hidden-chapter-skipped', st.counts.hidden === 1 && !rows.some((r) => r.doc === fx.ids[2]) && !reqs.some((r) => r.user.includes('SENTH')), { counts: st.counts });
    setCheck('E5-ledger-and-model-label', st.today.aiCalls === 2 && st.today.estIn > 0 && /Ollama/.test(st.modelLabel || ''), { today: st.today, model: st.modelLabel });
    await shot(page, UI ? 'b3-02-chip-up-to-date.png' : 'b2-01-after-ai-checks.png');
    if (UI) chipLog.push({ label: 'up-to-date', text: await chipNow() });
  } catch (e) { setCheck('E2-ai-when-unclear-one-part-per-prompt', false, String(e.stack || e)); }

  try {
    await setOllama(false);
    const before = syncs().length;
    const id = await page.evaluate(async () => { const P = () => window.__DC__.useProjectStore.getState(); const doc = await P().createDocument('Chapter 5: Offline', 'document'); return (doc && doc.id) || P().documents.filter((d) => d.kind === 'document' && !d.deletedAt).slice(-1)[0].id; });
    await page.evaluate(async ({ id, body }) => { await window.__DC__.useProjectStore.getState().persistDocumentBody(id, body); }, { id, body: strongP('Wren Adair', 'SENT5') });
    // A new chapter opens in the editor: it's the idle path's for 45 s after the last edit.
    await page.clock.runFor(20_000); await sleep(400);
    const early = (await scanRows(fx.projectId)).filter((r) => r.doc === id).length;
    await page.clock.runFor(35_000); await sleep(800);
    const rows = (await scanRows(fx.projectId)).filter((r) => r.doc === id);
    const st = await scanStatus();
    const names = await bibleNames();
    setCheck('E6-offline-local-tier', early === 0 && syncs().length === before && rows.length === 1 && rows[0].status === 'local' && rows[0].reason === 'offline' && st.aiReason === 'offline' && names.characters.includes('Wren Adair'), { early, rows, aiReason: st.aiReason, added: names.characters.includes('Wren Adair') });
    fx.offlineId = id;
    await recordChip('offline', 'b3-03-chip-offline.png');
  } catch (e) { setCheck('E6-offline-local-tier', false, String(e.stack || e)); }

  try {
    await page.evaluate(() => window.__DC__.useSettingsStore.setState({ backgroundBibleDailyCalls: 3, backgroundBibleDailyAutoCreates: 0 }));
    await setOllama(true);
    const before = syncs().length;
    const ids = await page.evaluate(async ({ bodies }) => {
      const P = () => window.__DC__.useProjectStore.getState(); const out = [];
      for (const b of bodies) { await P().createDocument(b.title, 'document'); const d = P().documents.filter((x) => x.kind === 'document' && !x.deletedAt).slice(-1)[0]; await P().persistDocumentBody(d.id, b.body); out.push(d.id); }
      return out;
    }, { bodies: [{ title: 'Chapter 6', body: strongP('Oona Pell', 'SENT6') }, { title: 'Chapter 7', body: strongP('Brisk Hollow', 'SENT7') }] });
    for (let i = 0; i < 4; i++) { await page.clock.runFor(185_000); await sleep(700); }
    const st = await scanStatus();
    const rows = (await scanRows(fx.projectId)).filter((r) => ids.includes(r.doc));
    setCheck('E7-daily-cap', st.aiReason === 'budget' && st.today.aiCalls === 3 && rows.some((r) => r.status === 'local' && r.reason === 'budget'), { newCalls: syncs().length - before, aiReason: st.aiReason, today: st.today, rows });
    fx.capIds = ids;
    await recordChip('budget', 'b3-04-chip-daily-limit.png');
  } catch (e) { setCheck('E7-daily-cap', false, String(e.stack || e)); }

  try {
    await page.evaluate(async (pid) => {
      const m = { useBibleSyncStore: window.__DC__.useBibleSyncStore };
      const items = Array.from({ length: 50 }, (_, i) => ({ id: `smoke-r${i}`, key: `smoke-k${i}`, projectId: pid, documentId: null, kind: 'other', title: `Smoke ${i}`, detail: 'd', payload: { type: 'other', reason: `smoke ${i}` }, createdAt: Date.now() }));
      m.useBibleSyncStore.setState((s) => ({ reviewQueue: [...s.reviewQueue, ...items] }));
    }, fx.projectId);
    const before = syncs().length;
    // Raise the daily limit only now: the owed part must wait for the full queue.
    // (Also restore the default 20 new cards/day that E7 set to 0, so the panel reads "N of 20".)
    await page.evaluate(() => window.__DC__.useSettingsStore.setState({ backgroundBibleDailyCalls: 30, backgroundBibleDailyAutoCreates: 20 }));
    await page.clock.runFor(190_000); await sleep(700);
    const st = await scanStatus();
    await recordChip('queue_full', 'b3-05-chip-review-pause.png');
    setCheck('E8-pause-at-50-review-items', syncs().length === before && st.aiReason === 'queue_full', { aiReason: st.aiReason, newCalls: syncs().length - before });
    await page.evaluate(() => { window.__DC__.useBibleSyncStore.setState({ reviewQueue: [] }); });
    await page.clock.runFor(190_000); await sleep(800);
    const st2 = await scanStatus();
    setCheck('E8b-resumes-when-queue-drains', syncs().length > before && st2.aiReason !== 'queue_full', { aiReason: st2.aiReason, newCalls: syncs().length - before, state: st2.state, chapters: st2.chapters, rows: (await scanRows(fx.projectId)).filter((r) => r.status !== 'ai' && r.status !== 'ai_not_needed'), names: await bibleNames(), lastUsers: syncs().slice(-2).map((r) => r.user.slice(-300)) });
  } catch (e) { setCheck('E8-pause-at-50-review-items', false, String(e.stack || e)); }

  try {
    for (let i = 0; i < 3; i++) { await page.clock.runFor(185_000); await sleep(500); }
    const est = await page.evaluate(async () => { const m = await window.__imp('/src/domain/bibleScan/engine.ts'); return m.estimateRecheckAll(); });
    const before = syncs().length;
    const n = await page.evaluate(() => window.__DC__.bibleScanEngine.recheckAll());
    for (let i = 0; i < 3; i++) { await page.clock.runFor(185_000); await sleep(700); }
    const after = syncs().length;
    setCheck('E9-recheck-all', n > 0 && est.parts >= 6 && est.hidden === 1 && after - before >= 2, { cleared: n, est, newCalls: after - before });
  } catch (e) { setCheck('E9-recheck-all', false, String(e.stack || e)); }

  // ---------- UI (PR B3): chip wording, panel, Re-check all confirm, Pause, Undo batch, Settings, Analyze ----------
  if (UI && fx) {
    try {
      const want = {
        starting: 'Bible · background sync starting',
        offline: 'Bible · names checked locally · AI offline',
        budget: 'Bible · AI paused: daily limit reached (3 of 3) · resumes tomorrow',
        queue_full: /^Bible · paused: \d+ items? waiting in Review$/,
      };
      const got = Object.fromEntries(chipLog.map((c) => [c.label, c.text]));
      const ok = got.starting === want.starting && got.offline === want.offline && got.budget === want.budget && want.queue_full.test(got.queue_full || '') && /^Bible ✓ \d+\/\d+ chapters?$/.test(got['up-to-date'] || '');
      setCheck('U1-chip-wording', ok, got);
    } catch (e) { setCheck('U1-chip-wording', false, String(e.stack || e)); }

    try {
      for (let i = 0; i < 3; i++) { await page.clock.runFor(185_000); await sleep(400); }
      const chipText = await chipNow();
      const tip = await page.getAttribute('[data-testid="bible-scan-chip"]', 'title');
      await page.click('[data-testid="bible-scan-chip"]');
      await page.waitForSelector('[data-testid="bg-sync-panel"]');
      await sleep(300);
      const panel = await page.evaluate(() => ({
        status: document.querySelector('[data-testid="bg-sync-status"]')?.textContent,
        today: document.querySelector('[data-testid="bg-sync-today"]')?.textContent,
        chapters: [...document.querySelectorAll('[data-testid="bg-sync-chapters"] li')].map((li) => li.textContent),
        batch: document.querySelector('[data-testid="bg-sync-batch"]')?.textContent ?? null,
        autoCreates: document.querySelector('[data-testid="bg-sync-auto-creates"]')?.textContent ?? null,
      }));
      await shot(page, 'b3-06-panel.png');
      // Limit 0 (valid: "never add automatically") must read as an explicit sentence, never "N/0".
      await page.evaluate(() => window.__DC__.useSettingsStore.setState({ backgroundBibleDailyAutoCreates: 0 }));
      await page.waitForFunction(() => /off \(limit 0 in Settings/.test(document.querySelector('[data-testid="bg-sync-auto-creates"]')?.textContent || ''), null, { timeout: 5000 }).catch(() => {});
      panel.autoCreatesCap0 = await page.textContent('[data-testid="bg-sync-auto-creates"]');
      await shot(page, 'polish-auto-creates-limit-0.png');
      await page.evaluate(() => window.__DC__.useSettingsStore.setState({ backgroundBibleDailyAutoCreates: 20 }));
      await page.waitForFunction(() => /of 20\./.test(document.querySelector('[data-testid="bg-sync-auto-creates"]')?.textContent || ''), null, { timeout: 5000 }).catch(() => {});
      const ok = /^Bible ✓ \d+\/\d+ chapters?$/.test(chipText || '') && /1 hidden from AI \(skipped\)/.test(tip || '') &&
        /^AI checks today: \d+ of 30 · ~[\d.k]+ tokens sent, ~[\d.k]+ received \(estimated from text length; your provider's bill may differ\)/.test(panel.today || '') &&
        /^New cards added automatically today: \d+ of 20\. After that, new names go to Review\.$/.test(panel.autoCreates || '') &&
        /^Adding new cards automatically is off \(limit 0 in Settings(; \d+ added earlier today)?\)\. New names go to Review\.$/.test(panel.autoCreatesCap0 || '') &&
        !/\d\/0\b/.test(`${panel.autoCreates} ${panel.autoCreatesCap0}`) &&
        panel.chapters.some((t) => /Secret.*Hidden from AI · skipped/.test(t)) && panel.chapters.some((t) => /AI-checked · mock-llm:latest · Ollama/.test(t));
      setCheck('U2-chip-opens-panel-with-honest-lines', ok, { chipText, tip, panel });
    } catch (e) { setCheck('U2-chip-opens-panel-with-honest-lines', false, String(e.stack || e)); }

    try {
      await page.click('[data-testid="bg-sync-pause"]');
      await sleep(400);
      const paused = await chipNow();
      const panelBtn = await page.textContent('[data-testid="bg-sync-pause"]');
      await shot(page, 'b3-07-paused-by-you.png');
      await page.click('[data-testid="bg-sync-pause"]');
      await sleep(400);
      const resumed = await chipNow();
      setCheck('U3-pause-resume', paused === 'Bible · paused by you' && panelBtn === 'Resume' && resumed !== paused, { paused, panelBtn, resumed });
    } catch (e) { setCheck('U3-pause-resume', false, String(e.stack || e)); }

    try {
      const before = syncs().length;
      await page.click('[data-testid="bg-sync-recheck"]');
      const dlg = page.locator('[role="alertdialog"]');
      await dlg.waitFor();
      const text = await dlg.textContent();
      await shot(page, 'b3-08-recheck-confirm.png');
      await dlg.getByRole('button', { name: 'Re-check all' }).click();
      await sleep(500);
      for (let i = 0; i < 2; i++) { await page.clock.runFor(185_000); await sleep(700); }
      const ok = /\d+ parts will be asked again, one at a time, with mock-llm:latest · Ollama\./.test(text) && /estimated from text length/.test(text) && !/about ~/.test(text) && /\d+ of 30 AI checks left today, enough for all of them/.test(text) && /1 chapter hidden from AI stays skipped/.test(text) && /Existing cards are never changed/.test(text) && syncs().length - before >= 1;
      setCheck('U4-recheck-all-confirm-with-estimate', ok, { text, newCalls: syncs().length - before });
    } catch (e) { setCheck('U4-recheck-all-confirm-with-estimate', false, String(e.stack || e)); }

    try {
      const batch = await page.textContent('[data-testid="bg-sync-batch"]');
      const beforeNames = await bibleNames();
      await page.click('[data-testid="bg-sync-undo"]');
      const dlg = page.locator('[role="alertdialog"]');
      await dlg.waitFor();
      await shot(page, 'b3-09-undo-confirm.png');
      await dlg.getByRole('button', { name: 'Move to Recycling Bin' }).click();
      await sleep(500);
      const afterNames = await bibleNames();
      const trash = await page.evaluate(() => (window.__DC__.useBibleStore.getState().data.trash || []).map((t) => t.title));
      const maraKept = afterNames.characters.includes('Mara Voss');
      setCheck('U5-undo-batch', /Added by background sync \(\d+\)/.test(batch || '') && maraKept && trash.length > 0 && afterNames.characters.length + afterNames.factions.length < beforeNames.characters.length + beforeNames.factions.length, { batch, beforeNames, afterNames, trash });
    } catch (e) { setCheck('U5-undo-batch', false, String(e.stack || e)); }

    try {
      await page.evaluate(() => window.__DC__.useBibleStore.getState().closeModal());
      await page.evaluate(() => window.__DC__.useSettingsStore.getState().openTo('ai'));
      const box = page.locator('[data-testid="settings-bg-bible-sync"]');
      await box.waitFor();
      await box.scrollIntoViewIfNeeded();
      const mode = await page.inputValue('[data-testid="settings-bg-bible-mode"]');
      await shot(page, 'b3-10-settings.png');
      const text = await box.textContent();
      await page.keyboard.press('Escape');
      await sleep(300);
      await page.evaluate(() => window.__DC__.useShellStore.getState().setOpenTool('analyze'));
      const hint = await page.locator('[data-testid="analyze-bg-sync-hint"]').textContent({ timeout: 5000 }).catch(() => null);
      await shot(page, 'b3-11-analyze-hint.png');
      await page.evaluate(() => window.__DC__.useShellStore.getState().setOpenTool(null));
      setCheck('U6-settings-and-analyze-hint', mode === 'gated' && /AI checks per project per day/.test(text) && /Pace on Ollama/.test(text) && /never the whole manuscript/.test(text) && /Background sync also checks the whole project/.test(hint || ''), { mode, hint });
    } catch (e) { setCheck('U6-settings-and-analyze-hint', false, String(e.stack || e)); }

    // U7 (polish): Review + Background sync open together at 1024x640 — Background sync collapses to one row,
    // the review list is in view without scrolling; Show details expands it.
    try {
      await page.setViewportSize({ width: 1024, height: 640 });
      await page.evaluate(async (pid) => {
        const items = Array.from({ length: 6 }, (_, i) => ({ id: `smoke-u7-${i}`, key: `smoke-u7-k${i}`, projectId: pid, documentId: null, kind: 'other', title: `World rule ${i}`, detail: 'd', payload: { type: 'other', reason: `world rule ${i}` }, createdAt: Date.now() }));
        window.__DC__.useBibleSyncStore.setState((s) => ({ reviewQueue: [...s.reviewQueue, ...items] }));
        window.__DC__.useBibleSyncStore.getState().setReviewPanelOpen(true);
        window.__DC__.useBibleScanStore.getState().setPanelOpen(true);
        window.__DC__.useBibleStore.getState().openModal('overview');
      }, fx.projectId);
      await page.waitForSelector('#dc-bible-review');
      await sleep(300);
      const measure = () => page.evaluate(() => {
        const sec = document.querySelector('#dc-bible-bg-sync'); const rev = document.querySelector('#dc-bible-review');
        const body = rev?.closest('[data-dc-dialog-body]'); const rr = rev?.getBoundingClientRect(); const br = body?.getBoundingClientRect();
        return { compact: sec?.getAttribute('data-compact'), bgH: Math.round(sec?.getBoundingClientRect().height || 0), reviewVisible: rr && br ? Math.round(Math.min(rr.bottom, br.bottom) - Math.max(rr.top, br.top)) : null, scrollTop: body?.scrollTop ?? null, firstItemVisible: (() => { const it = rev?.querySelector('li, [data-testid*="review-item"], article'); if (!it || !br) return null; const r = it.getBoundingClientRect(); return r.top >= br.top && r.top + 20 <= br.bottom; })() };
      });
      const collapsed = await measure();
      await shot(page, 'polish-after-review-plus-bgsync-1024x640.png');
      await page.click('[data-testid="bg-sync-details"]');
      await sleep(300);
      const expanded = await measure();
      const chaptersShown = await page.locator('[data-testid="bg-sync-chapters"]').count();
      await shot(page, 'polish-after-show-details-1024x640.png');
      await page.evaluate(() => { window.__DC__.useBibleStore.getState().closeModal(); window.__DC__.useBibleSyncStore.getState().setReviewPanelOpen(false); });
      await page.setViewportSize({ width: 1440, height: 900 });
      setCheck('U7-review-in-view-with-bg-sync-1024x640', collapsed.compact === 'true' && collapsed.bgH <= 60 && collapsed.scrollTop === 0 && collapsed.reviewVisible >= 150 && collapsed.firstItemVisible !== false && expanded.compact === 'false' && expanded.reviewVisible >= 100 && chaptersShown === 1, { collapsed, expanded, chaptersShown });
    } catch (e) { setCheck('U7-review-in-view-with-bg-sync-1024x640', false, String(e.stack || e)); }
  }
}

setCheck('0-no-page-errors', pageErrors.length === 0, pageErrors.slice(0, 5));
const pass = Object.values(checks).filter((c) => c.status === 'PASS').length;
const fail = Object.values(checks).filter((c) => c.status === 'FAIL').length;
fs.writeFileSync(JSON_OUT, JSON.stringify({ base: BASE, phase: PHASE, checks, syncs: syncs().map((r) => ({ at: r.at, chars: r.chars, head: r.user.slice(0, 200) })) }, null, 1));
console.log('SUMMARY', JSON.stringify({ pass, fail }));
await browser.close();
