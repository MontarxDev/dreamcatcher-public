// Browser smoke: Chat "Allow edits" replace_editor — in-place replace with an exact
// before/after preview, explicit Apply/Cancel, Undo, honest refusal. Vite dev
// server (DC_BASE), mock Ollama on loopback (no real AI).
import { chromium } from 'playwright-core';
import fs from 'fs';
import path from 'path';

const BASE = process.env.DC_BASE || 'http://127.0.0.1:5321';
const OUT = process.env.DC_OUT || '/workspace/screenshots/chat-replace';
const JSON_OUT = process.env.DC_JSON || '/tmp/chat-replace-smoke.json';
fs.mkdirSync(OUT, { recursive: true });
const checks = {};
function setCheck(id, pass, details) { checks[id] = { status: pass ? 'PASS' : 'FAIL', details }; console.log(`[${id}] ${pass ? 'PASS' : 'FAIL'} — ${JSON.stringify(details).slice(0, 1800)}`); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function shot(page, name, locator) { const p = path.join(OUT, name); try { if (locator) await locator.screenshot({ path: p }); else await page.screenshot({ path: p }); } catch { await page.screenshot({ path: p }).catch(() => {}); } return p; }

const LEAD = 'The harbor bell rang twice before dawn.';
const TARGET = 'Mara Voss climbed the pier with the clasp in her fist.';
const TAIL = 'Nobody else was awake.';
const P2 = 'Fog rolled in from the Salt Reach in thick grey sheets.';
const REPL = 'Mara hauled herself up the pier, clasp white-knuckled.';
let nextReply = '';
const reply = (actions) => 'Here is a tighter version.\n```json\n' + JSON.stringify({ actions }) + '\n```';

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
        const content = /DreamCatcher Chat/i.test(sys) ? nextReply : '{}';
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
await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__DC__?.useProjectStore, null, { timeout: 30000 });
await sleep(500);
await page.evaluate(async () => { await window.__DC__.useOllamaStatusStore.getState().refresh(); });
await page.waitForFunction(() => window.__DC__.canUseAi(), null, { timeout: 15000 });
await page.evaluate(async ([lead, target, tail, p2]) => {
  const DC = window.__DC__; const P = () => DC.useProjectStore.getState();
  DC.useSettingsStore.setState?.({ quietBibleUpdates: false }); DC.useSettingsStore.getState().completeTutorial(); DC.useShellStore.getState().setTutorialOpen(false);
  const project = await P().createProject('Chat Replace QA');
  await P().openProject(project.id);
  let docs = P().documents.filter((d) => d.kind === 'document' && !d.deletedAt);
  while (docs.length < 1) { await P().createDocument('Untitled', 'document'); docs = P().documents.filter((d) => d.kind === 'document' && !d.deletedAt); }
  await P().persistDocumentBody(docs[0].id, `<p>${lead} ${target} ${tail}</p><p>${p2}</p>`);
  await P().selectDocument(docs[0].id);
  DC.useShellStore.getState().openEditor?.();
  DC.useShellStore.getState().setRightSidebarTab('chat'); DC.useShellStore.getState().setRightSidebarCollapsed(false);
}, [LEAD, TARGET, TAIL, P2]);
const pm = page.locator('.ProseMirror').first();
await pm.waitFor({ state: 'visible' });
await sleep(500);
const html = () => pm.innerHTML();
const text = () => pm.innerText();

async function ask(actions, q = 'Tighten that line.') {
  nextReply = reply(actions);
  const allow = page.getByLabel('Allow edits (confirm before apply)');
  if (!(await allow.isChecked())) await allow.check();
  const nBefore = await page.getByRole('button', { name: 'Review & apply edits' }).count();
  await page.locator('textarea').last().fill(q);
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await page.waitForFunction((n) => [...document.querySelectorAll('button')].filter((b) => /Review & apply edits/.test(b.textContent || '')).length > n, nBefore, { timeout: 20000 });
  await page.getByRole('button', { name: 'Review & apply edits' }).last().click({ timeout: 20000 });
  const dlg = page.getByRole('dialog').filter({ hasText: 'Apply chat edits?' });
  await dlg.waitFor({ state: 'visible', timeout: 20000 });
  return dlg;
}

const original = await html();
// A) preview shows exactly the target + replacement; nothing applied yet
try {
  const dlg = await ask([{ type: 'replace_editor', find: TARGET, text: REPL }]);
  const before = (await dlg.getByTestId('chat-edit-before').innerText()).trim();
  const after = (await dlg.getByTestId('chat-edit-after').innerText()).trim();
  const dlgText = await dlg.innerText();
  await shot(page, '01-preview.png', dlg);
  const unchanged = (await html()) === original;
  setCheck('A-preview-exact', before === TARGET && after === REPL && !dlgText.includes(LEAD) && !dlgText.includes(P2) && unchanged, { before, after, unchanged });
  // B) Cancel
  await dlg.getByRole('button', { name: 'Cancel' }).click();
  await sleep(200);
  setCheck('B-cancel-untouched', (await html()) === original && (await page.getByRole('dialog').count()) === 0, {});
} catch (e) { setCheck('A-preview-exact', false, { error: String(e) }); await shot(page, 'A-fail.png'); }

// C) Apply replaces in place; D) Undo restores
try {
  await page.getByRole('button', { name: 'Review & apply edits' }).last().click();
  const dlg = page.getByRole('dialog').filter({ hasText: 'Apply chat edits?' });
  await dlg.waitFor({ state: 'visible' });
  await dlg.getByRole('button', { name: 'Apply selected' }).click();
  await sleep(400);
  const t = await text();
  await shot(page, '02-applied.png');
  setCheck('C-apply-in-place', t.includes(`${LEAD} ${REPL} ${TAIL}`) && !t.includes(TARGET) && t.includes(P2) && t.split(REPL).length === 2, { text: t.slice(0, 200) });
  await pm.click({ position: { x: 5, y: 5 } });
  await page.keyboard.press('Control+z');
  await sleep(300);
  const u = await html();
  await shot(page, '03-undone.png');
  setCheck('D-undo-restores', u === original, { restored: u === original, text: (await text()).slice(0, 160) });
} catch (e) { setCheck('C-apply-in-place', false, { error: String(e) }); await shot(page, 'C-fail.png'); }

// E) target missing → honest error, Apply disabled
try {
  const dlg = await ask([{ type: 'replace_editor', find: 'A sentence that was never written.', text: 'x' }], 'Fix the other line.');
  const alert = (await dlg.getByRole('alert').innerText()).trim();
  const disabled = await dlg.getByRole('button', { name: 'Apply selected' }).isDisabled();
  await shot(page, '04-missing.png', dlg);
  await dlg.getByRole('button', { name: 'Cancel' }).click();
  setCheck('E-missing-honest', /not found/i.test(alert) && disabled && (await html()) === original, { alert, disabled });
} catch (e) { setCheck('E-missing-honest', false, { error: String(e) }); await shot(page, 'E-fail.png'); }

// F) text edited after the preview → refused, user's edit kept
try {
  const dlg = await ask([{ type: 'replace_editor', find: TARGET, text: REPL }], 'Again.');
  await shot(page, '05-F-open.png', dlg);
  await page.evaluate(async () => {
    const reg = await import('/src/lib/editorRegistry.ts');
    reg.getActiveEditor().chain().insertContentAt(46, 'ZZ').run();
  });
  await dlg.getByRole('button', { name: 'Apply selected' }).click();
  await sleep(400);
  const t = await text();
  setCheck('F-changed-since-preview', t.includes('ZZ') && !t.includes(REPL), { text: t.slice(0, 120) });
} catch (e) { setCheck('F-changed-since-preview', false, { error: String(e) }); await shot(page, 'F-fail.png'); }

setCheck('Z-no-page-errors', pageErrors.length === 0, { pageErrors });
fs.writeFileSync(JSON_OUT, JSON.stringify(checks, null, 2));
await browser.close();
const bad = Object.values(checks).filter((c) => c.status !== 'PASS').length;
console.log(bad ? `FAILED ${bad}` : 'ALL PASS');
process.exit(bad ? 1 : 0);
