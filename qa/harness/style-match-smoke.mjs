// Browser smoke: "match my writing style" — captures the REAL request bodies the app
// sends to an OpenAI-compatible endpoint (Settings → Custom Base URL) served by a local mock.
// Needs: Vite dev server (DC_BASE, default http://localhost:5197), google-chrome, playwright-core.
// Run: NODE_PATH=/path/to/node_modules node qa/harness/style-match-smoke.mjs
import { chromium } from 'playwright-core';
import http from 'http';
import fs from 'fs';

const BASE = process.env.DC_BASE || 'http://localhost:5197';
const MOCK_PORT = Number(process.env.DC_MOCK_PORT || 59998);
const JSON_OUT = process.env.DC_JSON || '/workspace/DreamCatcher-QA/style-match-smoke.json';
const D = 'ZQSTYLEDESC', E = 'ZQEXCERPT', FAR = 'ZQFARMANUSCRIPT';
const profile = (t) => `${D}${t} Terse noir narration, present tense, clipped fragments, no adverbs. ${E}${t}: "Rain again. The city held its breath." "He lied the way other men breathe."`;
const STYLE_LINE = 'You are writing in the style of:';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- mock OpenAI-compatible server ----
const reqs = [];
const server = http.createServer((req, res) => {
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS' };
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  let raw = ''; req.on('data', (c) => (raw += c));
  req.on('end', () => {
    if (!/\/chat\/completions$/.test(req.url)) { res.writeHead(404, cors); return res.end('{}'); }
    let body = {}; try { body = JSON.parse(raw); } catch {}
    const msgs = body.messages || [];
    const system = msgs.filter((m) => m.role === 'system').map((m) => m.content).join('\n');
    const user = msgs.filter((m) => m.role === 'user').map((m) => m.content).join('\n');
    reqs.push({ system, user, all: `${system}\n${user}`, words: `${system} ${user}`.split(/\s+/).filter(Boolean).length });
    const text = 'Canned reply.';
    if (body.stream === false) { res.writeHead(200, { ...cors, 'Content-Type': 'application/json' }); return res.end(JSON.stringify({ choices: [{ message: { content: text } }] })); }
    res.writeHead(200, { ...cors, 'Content-Type': 'text/event-stream' });
    res.write(`data: ${JSON.stringify({ choices: [{ delta: { content: text } }] })}\n\n`);
    res.end('data: [DONE]\n\n');
  });
});
await new Promise((r) => server.listen(MOCK_PORT, '127.0.0.1', r));

const checks = {};
const setCheck = (id, pass, details) => { checks[id] = { status: pass ? 'PASS' : 'FAIL', details }; console.log(`[${id}] ${pass ? 'PASS' : 'FAIL'} — ${JSON.stringify(details).slice(0, 400)}`); };

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox'] });
const page = await (await browser.newContext({ viewport: { width: 1400, height: 900 } })).newPage();
const pageErrors = []; page.on('pageerror', (e) => pageErrors.push(String(e))); page.on('dialog', (d) => d.accept().catch(() => {}));
await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
await page.reload({ waitUntil: 'domcontentloaded' });
await page.waitForFunction(() => window.__DC__?.useProjectStore && window.__DC__?.useBibleStore, null, { timeout: 30000 });

// Point the app at the mock via the Custom Base URL settings.
await page.evaluate(async ({ port }) => {
  const DC = window.__DC__;
  const S = DC.useSettingsStore.getState();
  S.setAiMode('cloud'); S.setCloudProvider('custom');
  S.setCustomBaseUrl(`http://127.0.0.1:${port}/v1`); S.setCustomModel('mock-model');
  await DC.setSecretKey('custom', 'test-key'); await DC.setSecretKey('grok', 'test-key');
  await DC.useCloudKeyStatusStore.getState().refresh();
}, { port: MOCK_PORT });
const ready = await page.evaluate(() => window.__DC__.canUseAi());
setCheck('S0-custom-base-url-wired', ready === true, { canUseAi: ready });

const SEL = 'Mara drew the blade slowly and watched the harbor lights tremble on the black water while Tobias Crane counted the seconds aloud.';
const filler = (n, p) => Array.from({ length: n }, (_, i) => `${p}${i}`).join(' ');

async function setupStory(name, style, enabled = true) {
  return page.evaluate(async ({ name, style, enabled, SEL, FAR, fill }) => {
    const DC = window.__DC__; const P = () => DC.useProjectStore.getState();
    const project = await P().createProject(name);
    await P().openProject(project.id);
    DC.useShellStore.getState().openEditor?.();
    await new Promise((r) => setTimeout(r, 500));
    const docId = P().activeDocumentId;
    const html = `<p>${FAR} ${fill}.</p>` + Array.from({ length: 60 }, (_, i) => `<p>${fill.split(' ').slice(0, 30).join(' ')} x${i}.</p>`).join('') + `<p>Tobias Crane waited. ${SEL} The tide turned.</p>`;
    const ed = (await import('/src/lib/editorRegistry.ts')).getActiveEditor();
    if (!ed) return { err: 'no editor' };
    ed.commands.setContent(html);
    let from = -1; ed.state.doc.descendants((n, pos) => { if (from >= 0 || !n.isText) return; const i = n.text.indexOf(SEL); if (i >= 0) from = pos + i; });
    ed.commands.setTextSelection({ from, to: from + SEL.length });
    await P().persistDocumentBody(docId, html);
    const B = DC.useBibleStore.getState();
    const data = structuredClone(B.data);
    data.overview.styleSample = style; data.overview.genre = 'Noir';
    data.characters = [{ id: 'c-mara', name: 'Mara Voss', aliases: [], role: 'Protagonist', species: '', humanoidForm: false, personality: '', appearance: '', relationshipLinks: [], alwaysInclude: true, protected: false, portraitImageIds: [] }];
    data.plot.outlineChapters = [{ id: 'och-1', title: 'Harbor', summary: '', pov: 'Mara', tense: 'Past', documentId: docId }];
    DC.useBibleStore.getState().setData(data); // real edit path: persisted per project
    await DC.useBibleStore.getState().setEnabled(enabled);
    return { projectId: project.id, docId, from, to: from + SEL.length };
  }, { name, style, enabled, SEL, FAR, fill: filler(60, 'opening') });
}

const FEATURES = {
  'write-auto': `const m = await import('/src/domain/tools/runWrite.ts'); await m.runWrite({ mode: 'auto' });`,
  'write-guided': `const m = await import('/src/domain/tools/runWrite.ts'); await m.runWrite({ mode: 'guided', instruction: 'she hesitates' });`,
  'tone-restyle': `const m = await import('/src/domain/tools/runWrite.ts'); await m.runToneRestyle({ sourceText: ctx.SEL, sourceFrom: ctx.from, sourceTo: ctx.to });`,
  'rewrite': `const m = await import('/src/domain/tools/runRewrite.ts'); const s = await import('/src/stores/rewriteSettings.ts'); await m.runRewrite({ preset: s.BUILTIN_REWRITE_PRESETS[0], sourceText: ctx.SEL, sourceFrom: ctx.from, sourceTo: ctx.to });`,
  'describe': `const m = await import('/src/domain/tools/runSpark.ts'); await m.runDescribe({ presetId: 'five-senses', sourceText: ctx.SEL, sourceFrom: ctx.from, sourceTo: ctx.to });`,
  'related-words': `const m = await import('/src/domain/tools/runSpark.ts'); await m.runRelatedWords({ text: ctx.SEL, from: ctx.from, to: ctx.to });`,
  'expand': `const m = await import('/src/domain/tools/runSpark.ts'); await m.runExpand({ sourceText: ctx.SEL, sourceFrom: ctx.from, sourceTo: ctx.to });`,
  'brainstorm': `const m = await import('/src/domain/tools/runSpark.ts'); await m.runBrainstorm({ categoryId: 'dialogue', sourceText: ctx.SEL });`,
  'sensory-rewrite': `const m = await import('/src/domain/tools/runStoryTools.ts'); await m.runSensoryRewrite();`,
  'quick-edit': `const m = await import('/src/domain/tools/runStoryTools.ts'); await m.runQuickEdit('make it punchier');`,
  'feedback': `const m = await import('/src/domain/tools/runStoryTools.ts'); await m.runFeedback();`,
  'story-tool:inner-monologue': `const m = await import('/src/domain/tools/runStoryTools.ts'); await m.runStoryTool('inner-monologue');`,
  'chat': `const m = await import('/src/domain/chat/sendChatMessage.ts'); await m.sendChatMessage('Write me a short paragraph of Mara at the pier.', { allowEdits: true });`,
  'draft-generate-scenes': `const m = await import('/src/domain/tools/runStoryTools.ts'); await m.generateScenesFromOutline();`,
  'bible-suggest-timeline': `const m = await import('/src/domain/bible/suggestBibleField.ts'); await m.suggestBibleField({ kind: 'timeline' });`,
  'chapter-titles': `const m = await import('/src/domain/tools/suggestChapterTitles.ts'); await m.suggestChapterTitles(ctx.docId);`,
};
async function runFeature(id, ctx) {
  const before = reqs.length;
  await page.evaluate(async ({ code, ctx }) => {
    const fn = new (Object.getPrototypeOf(async function () {}).constructor)('ctx', code);
    try { await fn(ctx); } catch (e) { /* feature may reject on canned text; we only need the request */ }
  }, { code: FEATURES[id], ctx });
  await sleep(150);
  return reqs.slice(before);
}

// ---- style ON ----
let ctx = await setupStory('Story A', profile('A'));
setCheck('S1-editor-and-story-ready', !ctx.err && ctx.from > 0, ctx);
const rows = {};
for (const id of Object.keys(FEATURES)) {
  const got = await runFeature(id, ctx);
  const ok = got.length > 0 && got.every((r) => r.all.includes(`${D}A`) && r.all.includes(`${E}A`));
  const bounded = got.every((r) => !r.all.includes(FAR) || id === 'chapter-titles') && got.every((r) => r.words < 6500);
  rows[id] = { requests: got.length, carriesStyle: ok, bounded, maxWords: Math.max(0, ...got.map((r) => r.words)) };
  setCheck(`ON:${id}`, ok && bounded, rows[id]);
}

// ---- style OFF (Story Bible off) ----
await page.evaluate(() => window.__DC__.useBibleStore.getState().setEnabled(false));
for (const id of Object.keys(FEATURES)) {
  const got = await runFeature(id, ctx);
  const ok = got.length > 0 && got.every((r) => !r.all.includes(D) && !r.all.includes(E) && !r.all.includes(STYLE_LINE));
  setCheck(`OFF:${id}`, ok, { requests: got.length });
}
await page.evaluate(() => window.__DC__.useBibleStore.getState().setEnabled(true));

// ---- empty style ----
await page.evaluate(() => { const B = window.__DC__.useBibleStore.getState(); const d = structuredClone(B.data); d.overview.styleSample = '   '; window.__DC__.useBibleStore.getState().setData(d); });
{
  const bad = [];
  for (const id of ['write-auto', 'rewrite', 'chat', 'related-words', 'chapter-titles']) {
    const got = await runFeature(id, ctx);
    if (!got.length || got.some((r) => r.all.includes(STYLE_LINE) || /style of:\s*(\n|$)/.test(r.all))) bad.push(id);
  }
  setCheck('EMPTY-style-graceful', bad.length === 0, { bad });
}

// ---- very long style ----
await page.evaluate(({ long }) => { const B = window.__DC__.useBibleStore.getState(); const d = structuredClone(B.data); d.overview.styleSample = long; window.__DC__.useBibleStore.getState().setData(d); },
  { long: `${profile('L')} ${filler(2500, 'longsample')} ZQTAILEND` });
{
  const out = {};
  for (const id of ['write-auto', 'rewrite', 'chat', 'expand', 'related-words', 'chapter-titles']) {
    const got = await runFeature(id, ctx);
    const seg = got.map((r) => (r.all.split(STYLE_LINE)[1] || '').split('\n')[0].split(/\s+/).filter(Boolean).length);
    out[id] = { styleWords: Math.max(0, ...seg), tail: got.some((r) => r.all.includes('ZQTAILEND')) };
  }
  setCheck('LONG-style-truncated', Object.values(out).every((o) => o.styleWords > 0 && o.styleWords <= 402 && !o.tail), out);
}

// ---- switching stories ----
const ctxB = await setupStory('Story B', profile('B'));
{
  const got = await runFeature('rewrite', ctxB);
  setCheck('SWITCH-story-B-uses-B-only', got.length > 0 && got.every((r) => r.all.includes(`${D}B`) && !r.all.includes(`${D}A`) && !r.all.includes(`${D}L`)), { requests: got.length });
  await page.evaluate(async (id) => { await window.__DC__.useProjectStore.getState().openProject(id); await new Promise((r) => setTimeout(r, 600)); }, ctx.projectId);
  const styleBack = await page.evaluate(() => window.__DC__.useBibleStore.getState().data.overview.styleSample);
  setCheck('SWITCH-back-to-A-restores-A-style', styleBack.startsWith(`${D}L`) && !styleBack.includes(`${D}B`), { head: styleBack.slice(0, 40) });
}

// ---- restart ----
{
  const before = await page.evaluate(() => ({ projects: window.__DC__.useProjectStore.getState().projects.length }));
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__DC__?.useProjectStore && window.__DC__?.useBibleStore, null, { timeout: 30000 });
  await sleep(1500);
  const after = await page.evaluate(() => ({ projects: window.__DC__.useProjectStore.getState().projects.length, style: window.__DC__.useBibleStore.getState().data.overview.styleSample }));
  // The browser (Vite) build keeps the Story Bible in memory only; the SQLite-backed persistence
  // is Tauri-only. So on reload the Bible (and its Style) resets — recorded as a browser-build limit.
  checks['RESTART-browser-build'] = { status: 'INFO', details: { projectsBefore: before.projects, projectsAfter: after.projects, styleAfterReload: after.style.slice(0, 30), note: 'Browser build stores the Bible in memory (bibleApi non-Tauri path); durable persistence is proven by the Rust story_bible_round_trip test and the unit round-trip test, not here.' } };
  console.log('[RESTART-browser-build] INFO', JSON.stringify(checks['RESTART-browser-build'].details));
}

setCheck('NO-page-errors', pageErrors.length === 0, pageErrors.slice(0, 3));
fs.writeFileSync(JSON_OUT, JSON.stringify({ base: BASE, checks, rows }, null, 1));
const fails = Object.entries(checks).filter(([, v]) => v.status === 'FAIL');
console.log(`\nSMOKE: ${Object.keys(checks).length - fails.length}/${Object.keys(checks).length} non-fail; FAIL: ${fails.map(([k]) => k).join(', ') || 'none'}`);
await browser.close(); server.close();
process.exit(fails.length ? 1 : 0);
