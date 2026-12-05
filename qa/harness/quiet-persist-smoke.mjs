// Browser smoke for feat/quiet-update-persist: a pending quiet (idle) Story Bible
// update survives a restart. Vite dev server (DC_BASE, default :5192), mock Ollama
// on loopback, Playwright clock for the 45 s debounce / 10-min AI gap.
// "Restart" = page.reload(): the web close path (beforeunload → close hooks) runs,
// all JS memory is gone, projects/docs survive in the memory API's localStorage
// (the web Story Bible is in-memory, so it comes back empty + on, like a fresh DB
// row). Ctrl+Q / window close / app-exit (Tauri) use the same close hooks — unit tested.
import { chromium } from 'playwright-core';
import fs from 'fs';
import path from 'path';

const BASE = process.env.DC_BASE || 'http://127.0.0.1:5192';
const OUT = process.env.DC_OUT || '/workspace/screenshots/quiet-persist';
const JSON_OUT = process.env.DC_JSON || '/workspace/DreamCatcher-QA/quiet-persist-smoke.json';
const PENDING_KEY = 'dreamcatcher.bibleSync.idlePending.v1';
const PROJECT = 'The Lanterns of Port Ashen';
fs.mkdirSync(OUT, { recursive: true });
const checks = {};
function setCheck(id, pass, details) { checks[id] = { status: pass ? 'PASS' : 'FAIL', details }; console.log(`[${id}] ${pass ? 'PASS' : 'FAIL'} — ${JSON.stringify(details)}`); }
async function shot(page, name) { const p = path.join(OUT, name); await page.screenshot({ path: p }); return p; }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const mock = { mode: 'mock', syncResponse: { actions: [] } };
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
        aiRequests.push({ kind: isSync ? 'bible-sync' : 'other', user, at: new Date().toISOString() });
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

const CH1 = '<p>The harbor bell rang twice before dawn. Mara Voss climbed the pier with the stranger’s clasp in her fist.</p>';
const CH2 = '<p>The Woman in the Green Cloak took the best room at the Gilded Heron. Captain Reyes watched her from the quay.</p>';

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await routes(context);
const page = await context.newPage();
page.setDefaultTimeout(15000);
const pageErrors = [];
page.on('pageerror', (e) => pageErrors.push(String(e)));
page.on('dialog', (d) => d.accept().catch(() => {}));
await page.clock.install();
// Keep every module URL in resource timing (default buffer: 250) so __imp finds the app's instance.
await page.addInitScript(() => performance.setResourceTimingBufferSize(10000));

async function waitApp() {
  await page.waitForFunction(() => window.__DC__?.useProjectStore && window.__DC__?.useBibleStore, null, { timeout: 30000 });
  await page.evaluate(() => { window.__DC__.useSettingsStore.getState().completeTutorial(); window.__DC__.useShellStore.getState().setTutorialOpen(false); });
  await page.evaluate(() => {
    // Import an app module as the SAME instance the app uses: follow the
    // dev server's rewritten import URLs (after an edit Vite serves ?t=…,
    // and a bare import would be a second instance with its own state).
    const CHAIN = {
      '/src/domain/bibleSync/idleChapterSync.ts': ['/src/App.tsx', '/src/domain/bibleSync/quietUpdatePersistence.ts'],
      '/src/domain/projects/api.ts': ['/src/App.tsx', '/src/stores/bibleSyncQueuePersist.ts', '/src/stores/projectStore.ts'],
      '/src/domain/bible/api.ts': ['/src/App.tsx', '/src/stores/bibleSyncQueuePersist.ts', '/src/stores/bibleStore.ts'],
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
  await page.evaluate(async () => { await window.__DC__.useOllamaStatusStore.getState().refresh(); });
  await page.waitForFunction(() => window.__DC__.canUseAi(), null, { timeout: 10000 });
}
const pendingLS = () => page.evaluate((k) => { try { return JSON.parse(localStorage.getItem(k) || 'null')?.entries || {}; } catch { return {}; } }, PENDING_KEY);
const debugUrls = () => page.evaluate(() => performance.getEntriesByType('resource').map((e) => e.name).filter((n) => /idleChapterSync/.test(n)));
const report = () => page.evaluate(async () => (await window.__imp('/src/domain/bibleSync/idleChapterSync.ts')).lastQuietResumeReport());
const carried = () => page.evaluate(async () => (await window.__imp('/src/domain/bibleSync/idleChapterSync.ts')).carriedIdleSyncDocIds());

await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
await page.reload({ waitUntil: 'domcontentloaded' });
await waitApp();

const fx = await page.evaluate(async ({ CH1, CH2, PROJECT }) => {
  const DC = window.__DC__; const P = () => DC.useProjectStore.getState();
  const project = await P().createProject(PROJECT);
  await P().openProject(project.id);
  let docs = P().documents.filter((d) => d.kind === 'document' && !d.deletedAt);
  while (docs.length < 2) { await P().createDocument('Untitled', 'document'); docs = P().documents.filter((d) => d.kind === 'document' && !d.deletedAt); }
  await P().renameDocument(docs[0].id, 'Chapter 1: The Harbor Bell'); await P().persistDocumentBody(docs[0].id, CH1);
  await P().renameDocument(docs[1].id, 'Chapter 2: The Green Cloak'); await P().persistDocumentBody(docs[1].id, CH2);
  // Quiet-update path in isolation: the background whole-project sync (PR B2+) is covered by bg-sync-smoke.mjs.
  DC.useSettingsStore.setState({ quietBibleUpdates: true, backgroundBibleScan: 'off' });
  await P().selectDocument(docs[0].id);
  DC.useShellStore.getState().openEditor?.();
  return { projectId: project.id, ch1: docs[0].id, ch2: docs[1].id };
}, { CH1, CH2, PROJECT });
await page.locator('.ProseMirror').first().waitFor({ state: 'visible' });

/** Type a sentence at the end of chapter `docId` and let autosave write it. */
async function typeInto(docId, sentence) {
  await page.evaluate(async (id) => { await window.__DC__.useProjectStore.getState().selectDocument(id); }, docId);
  await page.waitForFunction((id) => window.__DC__.useProjectStore.getState().activeDocumentId === id, docId);
  await sleep(300);
  const ed = page.locator('.ProseMirror').first();
  await ed.click();
  await page.keyboard.press('Control+End');
  await page.keyboard.press('Enter');
  await page.keyboard.type(sentence, { delay: 2 });
  await page.waitForFunction(({ id, s }) => (window.__DC__.useProjectStore.getState().documents.find((d) => d.id === id)?.body || '').includes(s), { id: docId, s: sentence.slice(0, 20) });
  await page.clock.runFor(3_000); // autosave debounce (idle debounce keeps running: 42 s left)
  await page.waitForFunction((id) => window.__DC__.useProjectStore.getState().saveStatusFor(id) === 'saved', docId, { timeout: 10000 }).catch(() => {});
}

/** Quit + start again (reload), optionally change things while "closed", then open the project from Home. */
async function restartAndReopen(whileClosed) {
  const t = await page.evaluate(() => Date.now());
  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitApp();
  const afterReload = await page.evaluate(() => ({ active: window.__DC__.useProjectStore.getState().activeProjectId, now: Date.now() }));
  if (whileClosed) await whileClosed();
  // Nothing runs while the project isn't open.
  const before = syncs().length;
  if (afterReload.active !== fx.projectId) {
    await page.getByRole('button', { name: PROJECT }).first().click();
  }
  await page.waitForFunction((pid) => {
    const P = window.__DC__.useProjectStore.getState(); const B = window.__DC__.useBibleStore.getState();
    return P.activeProjectId === pid && P.navInFlight === 0 && B.projectId === pid && B.hydrated;
  }, fx.projectId, { timeout: 15000 });
  await sleep(300);
  return { clockBefore: t, afterReload, syncsWhileClosed: syncs().length - before };
}

const GAP = 11 * 60_000;

// ===== A) pending debounce at quit → resumes after restart for the right chapter =====
try {
  const d = {};
  mock.syncResponse = { actions: [{ type: 'create', entity: 'character', role: 'Supporting', name: 'Corwin Dale', note: 'Fisherman who knows Guild work' }] };
  await typeInto(fx.ch1, '“That clasp is Guild work,” said Corwin Dale, turning it over.');
  d.pendingBeforeQuit = (await pendingLS())[fx.ch1];
  d.syncsBefore = syncs().length;
  await shot(page, '01-edit-pending-before-quit.png');
  const r = await restartAndReopen();
  d.restart = r;
  d.pendingAfterRestart = (await pendingLS())[fx.ch1];
  d.report = await report();
  d.carried = await carried();
  await shot(page, '02-reopened-resume-scheduled.png');
  const n0 = syncs().length;
  await page.clock.runFor(30_000);
  d.syncsAt30s = syncs().length - n0;
  await page.clock.runFor(16_000);
  await page.waitForFunction((n) => true, n0);
  const t0 = Date.now(); while (syncs().length === n0 && Date.now() - t0 < 10000) await sleep(100);
  const last = syncs().at(-1);
  d.syncsAfterResume = syncs().length - n0;
  d.promptIsChapter1 = /Chapter 1: The Harbor Bell/.test(last?.user || '') && /Corwin Dale/.test(last?.user || '');
  await page.waitForFunction(() => window.__DC__.useBibleStore.getState().data.characters.some((c) => c.name === 'Corwin Dale'), null, { timeout: 8000 }).catch(() => {});
  d.bibleChars = await page.evaluate(() => window.__DC__.useBibleStore.getState().data.characters.map((c) => c.name));
  d.pendingAfterRun = await pendingLS();
  await page.evaluate(() => window.__DC__.useBibleStore.getState().openModal('characters'));
  await page.locator('[role=dialog]').first().waitFor({ state: 'visible' });
  await sleep(300);
  await shot(page, '03-after-resumed-quiet-update-bible.png');
  await page.keyboard.press('Escape');
  const pass = !!d.pendingBeforeQuit && d.pendingBeforeQuit.projectId === fx.projectId
    && !!d.pendingAfterRestart?.hash && r.syncsWhileClosed === 0
    && JSON.stringify(d.report) === JSON.stringify([{ docId: fx.ch1, outcome: 'resumed' }])
    && d.syncsAt30s === 0 && d.syncsAfterResume === 1 && d.promptIsChapter1
    && d.bibleChars.includes('Corwin Dale') && Object.keys(d.pendingAfterRun).length === 0;
  setCheck('A-restart-resumes-pending-debounce', pass, d);
} catch (e) { setCheck('A-restart-resumes-pending-debounce', false, String(e.message || e).split('\n')[0]); await shot(page, '01-error.png'); }

// ===== B) carried after a chapter switch → survives restart, runs for Ch2 while Ch1 is open =====
try {
  const d = {};
  await page.clock.runFor(GAP);
  mock.syncResponse = { actions: [] };
  await typeInto(fx.ch2, 'Selka Marr slipped a note under the Heron’s door.');
  await page.evaluate(async (id) => { await window.__DC__.useProjectStore.getState().selectDocument(id); }, fx.ch1); // switch → carried
  await sleep(300);
  d.carriedBeforeQuit = await carried();
  d.pendingBeforeQuit = (await pendingLS())[fx.ch2];
  const r = await restartAndReopen();
  d.activeDoc = await page.evaluate(() => window.__DC__.useProjectStore.getState().activeDocumentId);
  d.report = await report();
  const n0 = syncs().length;
  await page.clock.runFor(46_000);
  const t0 = Date.now(); while (syncs().length === n0 && Date.now() - t0 < 10000) await sleep(100);
  const last = syncs().at(-1);
  d.syncs = syncs().length - n0;
  d.promptIsChapter2 = /Chapter 2: The Green Cloak/.test(last?.user || '') && /Selka Marr/.test(last?.user || '') && !/Corwin Dale/.test(last?.user || '');
  await shot(page, '04-carried-resumed-for-ch2-while-ch1-open.png');
  const pass = d.carriedBeforeQuit.includes(fx.ch2) && !!d.pendingBeforeQuit?.hash && r.syncsWhileClosed === 0
    && d.activeDoc === fx.ch1 && JSON.stringify(d.report) === JSON.stringify([{ docId: fx.ch2, outcome: 'resumed' }])
    && d.syncs === 1 && d.promptIsChapter2;
  setCheck('B-carried-update-survives-restart', pass, d);
} catch (e) { setCheck('B-carried-update-survives-restart', false, String(e.message || e).split('\n')[0]); await shot(page, '04-error.png'); }

// ===== C) chapter text changed while closed → re-planned on the new text =====
try {
  const d = {};
  await page.clock.runFor(GAP);
  await typeInto(fx.ch1, 'Tamsin Rook rang the bell a third time.');
  const r = await restartAndReopen(async () => {
    await page.evaluate(async (id) => {
      const { projectsApi } = await window.__imp('/src/domain/projects/api.ts');
      const docNow = await projectsApi.getDocument(id);
      await projectsApi.updateDocumentBody(id, docNow.body + '<p>Later that night Ilse Varn arrived with the tide.</p>');
    }, fx.ch1);
  });
  d.report = await report();
  const n0 = syncs().length;
  await page.clock.runFor(46_000);
  const t0 = Date.now(); while (syncs().length === n0 && Date.now() - t0 < 10000) await sleep(100);
  const last = syncs().at(-1);
  d.syncs = syncs().length - n0;
  d.promptHasNewText = /Ilse Varn/.test(last?.user || '');
  const pass = r.syncsWhileClosed === 0 && JSON.stringify(d.report) === JSON.stringify([{ docId: fx.ch1, outcome: 'replanned' }]) && d.syncs === 1 && d.promptHasNewText;
  setCheck('C-changed-text-replanned', pass, d);
} catch (e) { setCheck('C-changed-text-replanned', false, String(e.message || e).split('\n')[0]); }

// ===== D) project closed in-session (Home) and reopened → resumes (kept for that project) =====
try {
  const d = {};
  await page.clock.runFor(GAP);
  await typeInto(fx.ch2, 'Brannoc Vey counted the lanterns on the quay.');
  await page.evaluate(async () => { await window.__DC__.useProjectStore.getState().closeProject(); window.__DC__.useShellStore.getState().openHome?.(); });
  await sleep(300);
  d.pendingWhileClosed = !!(await pendingLS())[fx.ch2];
  const n0 = syncs().length;
  await page.clock.runFor(60_000);
  d.syncsWhileClosed = syncs().length - n0;
  await page.evaluate(async (pid) => { await window.__DC__.useProjectStore.getState().openProject(pid); }, fx.projectId);
  await page.waitForFunction((pid) => { const B = window.__DC__.useBibleStore.getState(); return B.projectId === pid && B.hydrated && window.__DC__.useProjectStore.getState().navInFlight === 0; }, fx.projectId);
  await sleep(200);
  d.report = await report();
  await page.clock.runFor(46_000);
  const t0 = Date.now(); while (syncs().length === n0 && Date.now() - t0 < 10000) await sleep(100);
  d.syncs = syncs().length - n0;
  d.promptIsChapter2 = /Brannoc Vey/.test(syncs().at(-1)?.user || '');
  const pass = d.pendingWhileClosed && d.syncsWhileClosed === 0 && JSON.stringify(d.report) === JSON.stringify([{ docId: fx.ch2, outcome: 'resumed' }]) && d.syncs === 1 && d.promptIsChapter2;
  setCheck('D-close-and-reopen-in-session', pass, d);
} catch (e) { setCheck('D-close-and-reopen-in-session', false, String(e.message || e).split('\n')[0]); }

// ===== E) Story Bible off at reopen → skipped (dropped), no AI call =====
try {
  const d = {};
  await page.clock.runFor(GAP);
  await typeInto(fx.ch1, 'Wren Halloway mended nets by the harbor wall.');
  const r = await restartAndReopen(async () => {
    await page.evaluate(async (pid) => {
      const { bibleApi } = await window.__imp('/src/domain/bible/api.ts');
      const rec = await bibleApi.getStoryBible(pid);
      await bibleApi.saveStoryBible(pid, false, bibleApi.parse(rec));
    }, fx.projectId);
  });
  d.bibleEnabled = await page.evaluate(() => window.__DC__.useBibleStore.getState().enabled);
  d.report = await report();
  const n0 = syncs().length;
  await page.clock.runFor(GAP);
  await sleep(500);
  d.syncs = syncs().length - n0 + r.syncsWhileClosed;
  d.pending = await pendingLS();
  await page.evaluate(() => window.__DC__.useBibleStore.getState().openModal('overview'));
  await page.locator('[role=dialog]').first().waitFor({ state: 'visible' });
  await sleep(300);
  await shot(page, '05-bible-off-resume-skipped.png');
  await page.keyboard.press('Escape');
  const pass = d.bibleEnabled === false && JSON.stringify(d.report) === JSON.stringify([{ docId: fx.ch1, outcome: 'bible-off' }]) && d.syncs === 0 && Object.keys(d.pending).length === 0;
  setCheck('E-bible-off-skips', pass, d);
} catch (e) { setCheck('E-bible-off-skips', false, String(e.message || e).split('\n')[0]); }

// ===== F) chapter hidden from AI while closed → dropped =====
try {
  const d = {};
  await page.clock.runFor(GAP);
  await typeInto(fx.ch2, 'Garrick Moss sold salt from a blue cart.');
  const r = await restartAndReopen(async () => {
    await page.evaluate(async (id) => {
      const { projectsApi } = await window.__imp('/src/domain/projects/api.ts');
      await projectsApi.setDocumentExcludeFromAi(id, true);
    }, fx.ch2);
  });
  d.report = await report();
  const n0 = syncs().length;
  await page.clock.runFor(GAP);
  await sleep(500);
  d.syncs = syncs().length - n0 + r.syncsWhileClosed;
  d.pending = await pendingLS();
  await shot(page, '06-hidden-chapter-dropped.png');
  const pass = JSON.stringify(d.report) === JSON.stringify([{ docId: fx.ch2, outcome: 'hidden' }]) && d.syncs === 0 && Object.keys(d.pending).length === 0;
  setCheck('F-hidden-chapter-dropped', pass, d);
  await page.evaluate(async (id) => { await window.__DC__.useProjectStore.getState().setDocumentExcludeFromAi?.(id, false); }, fx.ch2);
} catch (e) { setCheck('F-hidden-chapter-dropped', false, String(e.message || e).split('\n')[0]); }

// ===== G) chapter deleted while closed → dropped =====
try {
  const d = {};
  await page.clock.runFor(GAP);
  await typeInto(fx.ch1, 'Oona Pell lit the last lantern.');
  const r = await restartAndReopen(async () => {
    await page.evaluate(async (id) => {
      const { projectsApi } = await window.__imp('/src/domain/projects/api.ts');
      await projectsApi.deleteDocument(id);
    }, fx.ch1);
  });
  d.report = await report();
  const n0 = syncs().length;
  await page.clock.runFor(GAP);
  await sleep(500);
  d.syncs = syncs().length - n0 + r.syncsWhileClosed;
  d.pending = await pendingLS();
  const pass = JSON.stringify(d.report) === JSON.stringify([{ docId: fx.ch1, outcome: 'deleted' }]) && d.syncs === 0 && Object.keys(d.pending).length === 0;
  setCheck('G-deleted-chapter-dropped', pass, d);
} catch (e) { setCheck('G-deleted-chapter-dropped', false, String(e.message || e).split('\n')[0]); }

setCheck('0-no-page-errors', pageErrors.length === 0, pageErrors.slice(0, 5));
const pass = Object.values(checks).filter((c) => c.status === 'PASS').length;
const fail = Object.values(checks).filter((c) => c.status === 'FAIL').length;
fs.writeFileSync(JSON_OUT, JSON.stringify({ base: BASE, checks, syncs: syncs().map((r) => ({ at: r.at, head: r.user.slice(0, 200) })) }, null, 1));
console.log('SUMMARY', JSON.stringify({ pass, fail }));
await browser.close();
