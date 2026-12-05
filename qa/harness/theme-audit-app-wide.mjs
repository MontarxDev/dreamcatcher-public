// App-wide theme contrast + clipping audit — DreamCatcher fix/app-wide-dark-theme.
// Setup (AI mock, fixture, __DC__ stores, selection helper) reused from smoke-pr40-b3d5108.mjs.
// Usage: DC_BASE=http://127.0.0.1:5186 PHASE=before node theme-audit-app-wide.mjs
// v2: + analyze-review screen (Analyze review dialog), placeholders < 4.5:1 count as failures (phLow).
import { chromium } from '/workspace/dc-smoke-temp/node_modules/playwright-core/index.mjs';
import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';

const BASE = process.env.DC_BASE || 'http://127.0.0.1:5186';
const REPO = process.env.DC_REPO || '/workspace/DreamCatcher-fu-theme';
const PHASE = process.env.PHASE || 'after';
const ONLY = process.env.THEMES ? process.env.THEMES.split(',') : null;
const OUT = `/workspace/screenshots/theme-audit-app-wide/${PHASE}`;
const JSON_OUT = `/workspace/DreamCatcher-QA/theme-audit-app-wide-${PHASE}.json`;
const SHA = execSync(`git -C ${REPO} rev-parse --short=7 HEAD`).toString().trim();
const DIRTY = execSync(`git -C ${REPO} status --porcelain`).toString().trim().length > 0;
fs.mkdirSync(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const THEMES = ['blossom', 'mint-breeze', 'peach-cream', 'sky-lilac', 'butter-rose', 'seafoam', 'lavender-fog', 'apricot-dawn', 'midnight-ink', 'charcoal-plum', 'forest-night', 'ocean-deep', 'espresso'].filter((t) => !ONLY || ONLY.includes(t));

// ---------- AI mock (Ollama on loopback) ----------
const mock = { mode: 'offline', phase: 'none' };
const REWRITE_OUT = 'The whirlwind snatched each bolt-box lid in turn and flung it spinning across the lake.';
async function installRoutes(context) {
  await context.route('**/*', async (route) => {
    const req = route.request();
    const u = req.url();
    let host = '';
    try { host = new URL(u).host; } catch {}
    if (/:11434$/.test(host)) {
      if (mock.mode !== 'mock') return route.abort('connectionrefused');
      const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS' };
      if (req.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
      if (u.endsWith('/api/tags')) return route.fulfill({ status: 200, headers: { ...cors, 'Content-Type': 'application/json' }, body: JSON.stringify({ models: [{ name: 'mock-llm:latest' }] }) });
      if (u.endsWith('/api/chat')) {
        let body = {};
        try { body = JSON.parse(req.postData() || '{}'); } catch {}
        const sys = (body.messages || []).find((m) => m.role === 'system')?.content || '';
        const text = /extract Story Bible sync actions/i.test(sys) ? JSON.stringify({ actions: [{ type: 'other', reason: 'World rule: the vortex stalls whenever the lake drops' }, { type: 'create', entity: 'character', role: 'Antagonist', name: 'Silas Crowe', note: 'Scrap baron' }] }) : mock.phase === 'rewrite' ? REWRITE_OUT : 'Mock reply.';
        await sleep(200);
        if (body.stream === false) return route.fulfill({ status: 200, headers: { ...cors, 'Content-Type': 'application/json' }, body: JSON.stringify({ message: { role: 'assistant', content: text }, done: true }) });
        const nd = JSON.stringify({ message: { role: 'assistant', content: text }, done: false }) + '\n' + JSON.stringify({ message: { role: 'assistant', content: '' }, done: true }) + '\n';
        return route.fulfill({ status: 200, headers: { ...cors, 'Content-Type': 'application/x-ndjson' }, body: nd });
      }
      return route.fulfill({ status: 404, headers: cors, body: '' });
    }
    const local = /^(127\.0\.0\.1|localhost)(:\d+)?$/.test(host) || u.startsWith('data:') || u.startsWith('blob:');
    if (!local) return route.abort();
    return route.continue();
  });
}

// ---------- fixture ----------
const SEL = 'The dust devil lifted the bolt-box lids one by one and spun them over the water.';
const FILL = 'She checked the wiring twice and wiped the grease from her palms before the light went gray over the reeds and the frogs began their low evening argument about nothing in particular';
const para = (t) => `<p>${t}</p>`;
const CH1 = [
  para('Tina Marlow dragged the bolt-box to the edge of Lake Eufaula while the sun sank behind the pines.'),
  para(`${FILL}.`),
  para('Across the water, Orrin Vale watched from the porch of the bait shack, and old Halloran spat into the reeds without a word.'),
  para(`The wind turned sharp and smelled of rust. ${SEL} Tina counted every lid as it fell.`),
  para('The lantern hung crooked above the dock, and nobody bothered to straighten it.'),
  para(`${FILL}. ${FILL}.`),
].join('');
const CH2 = [para('Chapter two opens on the lake road.'), para(`${FILL}.`)].join('');

async function waitDC(page) {
  await page.waitForFunction(() => window.__DC__?.useProjectStore && window.__DC__?.useBibleStore && window.__DC__?.useSettingsStore, null, { timeout: 30000 });
}
async function selectViaTiptap(page, target) {
  await page.evaluate((target) => {
    const ed = document.querySelector('.ProseMirror').editor;
    let found = null;
    ed.state.doc.descendants((node, pos) => { if (found || !node.isText) return; const i = node.text.indexOf(target); if (i >= 0) found = { from: pos + i, to: pos + i + target.length }; });
    ed.chain().focus().setTextSelection(found).run();
    const dom = ed.view.domAtPos(found.from); (dom.node.nodeType === 3 ? dom.node.parentElement : dom.node).scrollIntoView({ block: 'center' });
  }, target);
  await sleep(150);
  // real mouse-up so the selection menu (mouse-driven) shows
  const r = await page.evaluate((target) => {
    const root = document.querySelector('.ProseMirror');
    const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); let n;
    while ((n = w.nextNode())) { const i = n.data.indexOf(target); if (i >= 0) { const a = document.createRange(); a.setStart(n, i); a.setEnd(n, i + 1); const b = document.createRange(); b.setStart(n, i + target.length - 1); b.setEnd(n, i + target.length); const A = a.getBoundingClientRect(), B = b.getBoundingClientRect(); return { sx: A.left + 0.5, sy: A.top + A.height / 2, ex: B.right - 0.5, ey: B.top + B.height / 2 }; } }
    return null;
  }, target);
  await page.mouse.move(r.sx, r.sy); await page.mouse.down(); await page.mouse.move(r.ex, r.ey, { steps: 10 }); await page.mouse.up();
  await sleep(350);
}

// ---------- in-page contrast / clip audit ----------
const AUDIT_FN = `
(() => {
  const cv = document.createElement('canvas'); cv.width = cv.height = 1; const ctx = cv.getContext('2d', { willReadFrequently: true });
  function parse(c){ ctx.clearRect(0,0,1,1); ctx.fillStyle = 'rgba(0,0,0,0)'; ctx.fillStyle = c; ctx.fillRect(0,0,1,1); const d = ctx.getImageData(0,0,1,1).data; return { r:d[0], g:d[1], b:d[2], a:d[3]/255 }; }
  function lum(c){ const f=v=>{v/=255;return v<=0.03928?v/12.92:Math.pow((v+0.055)/1.055,2.4)}; return 0.2126*f(c.r)+0.7152*f(c.g)+0.0722*f(c.b); }
  function blend(top,bot){ const a=top.a; return {r:top.r*a+bot.r*(1-a), g:top.g*a+bot.g*(1-a), b:top.b*a+bot.b*(1-a), a:1}; }
  function ratio(a,b){ const L1=lum(a),L2=lum(b); return (Math.max(L1,L2)+0.05)/(Math.min(L1,L2)+0.05); }
  function gradientStops(bi){ if(!bi||bi==='none'||!/gradient/.test(bi)) return null; const m = bi.match(/rgba?\\([^)]+\\)|oklch\\([^)]+\\)|oklab\\([^)]+\\)|color\\([^)]+\\)|#[0-9a-fA-F]{3,8}/g); return m && m.length ? m.map(parse) : null; }
  // Background candidates (gradients produce several; worst case is reported).
  function bgsOf(el){ const layers=[]; let e=el; let stops=null; while(e){ const cs=getComputedStyle(e); const c=parse(cs.backgroundColor); const g=gradientStops(cs.backgroundImage); if(g){ stops=g; break; } if(c.a>0) layers.push(c); if(c.a>=1) break; e=e.parentElement; } const bases = stops ? stops.map(s=>blend(s,{r:255,g:255,b:255,a:1})) : [{r:255,g:255,b:255,a:1}]; if(!e && !stops){ /* reached root with translucent layers: canvas = html/body bg */ } return bases.map(base=>{ let b=base; for(let i=layers.length-1;i>=0;i--) b=blend(layers[i],b); return b; }); }
  function opacityOf(el){ let op=1; let e=el; while(e){ op*=Number(getComputedStyle(e).opacity||1); e=e.parentElement; } return op; }
  const toRgb = (c) => 'rgb(' + Math.round(c.r) + ',' + Math.round(c.g) + ',' + Math.round(c.b) + ')';
  window.__dcContrast = function(el, colorProp){ const cs=getComputedStyle(el); let fg=parse(colorProp ? cs[colorProp] : cs.color); const op=opacityOf(el); const bgs=bgsOf(el); let worst=null; for(const bg of bgs){ let f = fg.a<1 ? blend(fg,bg) : fg; if(op<1) f = blend({...f, a:op}, bg); const r = ratio(f,bg); if(!worst||r<worst.r) worst={r,bg,f}; } return { ratio: Math.round(worst.r*100)/100, fg: toRgb(worst.f), bg: toRgb(worst.bg), fontSize: cs.fontSize, fontWeight: cs.fontWeight, opacity: Math.round(op*100)/100 }; };
  window.__dcRatioOn = function(color, el){ const fg0 = parse(color); let worst = 99; for (const bg of bgsOf(el)) { const f = fg0.a < 1 ? blend(fg0, bg) : fg0; worst = Math.min(worst, ratio(f, bg)); } return Math.round(worst * 100) / 100; };
  const visRect = (el) => { const r = el.getBoundingClientRect(); let L = Math.max(0,r.left), T = Math.max(0,r.top), R = Math.min(innerWidth,r.right), B = Math.min(innerHeight,r.bottom); let e = el.parentElement; while (e) { const cs = getComputedStyle(e); if (/(auto|scroll|hidden|clip)/.test(cs.overflowX + cs.overflowY)) { const p = e.getBoundingClientRect(); L = Math.max(L, p.left); T = Math.max(T, p.top); R = Math.min(R, p.right); B = Math.min(B, p.bottom); } e = e.parentElement; } return { left: L, top: T, right: R, bottom: B, empty: R - L <= 1 || B - T <= 1 }; };
  function covered(el){ const v = visRect(el); if (v.empty) return true; const x = (v.left+v.right)/2, y = (v.top+v.bottom)/2; const hit = document.elementFromPoint(x, y); if (!hit) return true; if (hit === el || el.contains(hit) || hit.contains(el)) return false; // sibling layer on top?
    const p = hit.closest('[role=dialog],[role=menu],[role=toolbar],.dc-menu,.dc-float-menu'); if (p && !p.contains(el)) return true; return false; }
  const isDisabled = (el) => !!el.closest(':disabled,[aria-disabled="true"]');
  window.__dcAudit = function(rootSelector, label){
    const root = document.querySelector(rootSelector);
    if (!root) return { label, missing: true };
    const items = [];
    const txt = (e) => (e.tagName === 'INPUT' || e.tagName === 'TEXTAREA' || e.tagName === 'SELECT') ? (e.tagName==='SELECT' ? (e.options[e.selectedIndex]?.text||'') : (e.value || '')) : (e.innerText || '');
    const all = [...root.querySelectorAll('*')].concat([root]);
    for (const el of all) {
      if (['SCRIPT','STYLE','OPTION','svg','path','SVG'].includes(el.tagName)) continue;
      if (el.closest('.sr-only,[aria-hidden="true"]')) continue;
      const cs = getComputedStyle(el);
      if (cs.visibility !== 'visible' || !el.getClientRects().length) continue;
      const field = ['INPUT','TEXTAREA','SELECT'].includes(el.tagName) && !['checkbox','radio','file','range','color','hidden'].includes(el.type);
      const direct = [...el.childNodes].some((n) => n.nodeType === 3 && n.data.trim());
      const iconOnly = (el.tagName === 'BUTTON' || el.getAttribute('role') === 'button' || el.tagName === 'A') && !txt(el).trim() && el.querySelector('svg');
      if (!direct && !field && !iconOnly) continue;
      if (covered(el)) continue;
      const c = window.__dcContrast(el);
      if (c.opacity < 0.15) continue; // invisible hover-reveal
      const size = parseFloat(c.fontSize), wt = Number(c.fontWeight);
      const large = size >= 24 || (size >= 18.66 && wt >= 700);
      const need = iconOnly ? 3 : large ? 3 : 4.5;
      const r = el.getBoundingClientRect();
      const clippedX = cs.overflowX !== 'visible' && el.scrollWidth > el.clientWidth + 1 && cs.textOverflow !== 'ellipsis' && !field;
      const clippedY = /hidden|clip/.test(cs.overflowY) && el.scrollHeight > el.clientHeight + 2 && !cs.webkitLineClamp?.match(/\\d/) && !field && direct;
      const offscreen = r.right > innerWidth + 1 || r.left < -1 || r.bottom > innerHeight + 1 && cs.position === 'fixed';
      items.push({ text: (iconOnly ? '[icon] ' + (el.getAttribute('aria-label')||el.title||'') : txt(el).trim()).replace(/\\s+/g,' ').slice(0, 60), tag: el.tagName, cls: String(el.className?.baseVal ?? el.className).slice(0, 140), need, disabled: isDisabled(el), iconOnly: !!iconOnly, ...c, clippedX, clippedY, offscreen, rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) } });
    }
    const btns = [...root.querySelectorAll('button')].filter((b) => b.getClientRects().length && !visRect(b).empty && getComputedStyle(b).visibility === 'visible');
    const overlaps = [], boxOverlaps = [];
    for (let i = 0; i < btns.length; i++) for (let j = i + 1; j < btns.length; j++) {
      if (btns[i].contains(btns[j]) || btns[j].contains(btns[i])) continue;
      const a = visRect(btns[i]), b = visRect(btns[j]);
      const ix = Math.min(a.right, b.right) - Math.max(a.left, b.left), iy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      if (ix > 2 && iy > 2) boxOverlaps.push([(btns[i].innerText || btns[i].getAttribute('aria-label') || '').trim().slice(0, 30), (btns[j].innerText || btns[j].getAttribute('aria-label') || '').trim().slice(0, 30)]);
      // Real defect: one control sits on top of the other's text/icon content.
      const contentRects = (el) => { const out = []; const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode())) { if (!n.data.trim()) continue; const rg = document.createRange(); rg.selectNodeContents(n); out.push(...rg.getClientRects()); } el.querySelectorAll('svg').forEach((sv) => out.push(sv.getBoundingClientRect())); return out.filter((r) => r.width > 1 && r.height > 1); };
      const hitsContent = (boxEl, contentEl) => { const bx = visRect(boxEl); return contentRects(contentEl).some((r) => Math.min(bx.right, r.right) - Math.max(bx.left, r.left) > 1 && Math.min(bx.bottom, r.bottom) - Math.max(bx.top, r.top) > 1); };
      const topOf = () => { const cx = (Math.max(a.left, b.left) + Math.min(a.right, b.right)) / 2, cy = (Math.max(a.top, b.top) + Math.min(a.bottom, b.bottom)) / 2; const h = document.elementFromPoint(cx, cy); return h && btns[j].contains(h) ? 'j' : h && btns[i].contains(h) ? 'i' : 'both'; };
      const fixedRoot = (el) => { let e = el; while (e && e !== document.body) { if (getComputedStyle(e).position === 'fixed') return e; e = e.parentElement; } return null; };
      if (fixedRoot(btns[i]) !== fixedRoot(btns[j])) continue; // floating layer over page content: layering, not a collision
      const top = ix > 2 && iy > 2 ? topOf() : null;
      if (ix > 2 && iy > 2 && (((top === 'i' || top === 'both') && hitsContent(btns[i], btns[j])) || ((top === 'j' || top === 'both') && hitsContent(btns[j], btns[i])))) overlaps.push([(btns[i].innerText || btns[i].getAttribute('aria-label') || '').trim().slice(0, 30), (btns[j].innerText || btns[j].getAttribute('aria-label') || '').trim().slice(0, 30)]);
    }
    // Placeholder text (informational; reported separately from the pass/fail list)
    const placeholders = [];
    for (const el of root.querySelectorAll('input[placeholder], textarea[placeholder]')) {
      if (el.value || !el.getClientRects().length || getComputedStyle(el).visibility !== 'visible' || covered(el) || isDisabled(el)) continue;
      const pc = getComputedStyle(el, '::placeholder').color;
      placeholders.push({ text: el.placeholder.slice(0, 40), ratio: window.__dcRatioOn(pc, el), color: pc });
    }
    const active = items.filter((i) => !i.disabled);
    const low = active.filter((i) => i.ratio < i.need);
    const min = active.reduce((m, i) => (i.ratio < m.ratio ? i : m), { ratio: 99 });
    return { label, count: items.length, min: min.ratio === 99 ? null : { ratio: min.ratio, text: min.text, fg: min.fg, bg: min.bg }, low, disabledLow: items.filter((i) => i.disabled && i.ratio < i.need).length, clipped: items.filter((i) => i.clippedX || i.clippedY || i.offscreen), overlaps, boxOverlaps, placeholders };
  };
})();
`;

async function main() {
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage', '--font-render-hinting=none'] });
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, reducedMotion: 'reduce' });
  await installRoutes(context);
  await context.addInitScript(AUDIT_FN);
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  const pageErrors = [];
  page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 300)));
  await page.goto(BASE + '/', { waitUntil: 'domcontentloaded' });
  await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await waitDC(page);
  await page.evaluate(() => { window.__DC__.useSettingsStore.getState().completeTutorial(); window.__DC__.useShellStore.getState().setTutorialOpen(false); });
  await sleep(800);

  // fixture
  const fx = await page.evaluate(async ({ CH1, CH2 }) => {
    const DC = window.__DC__;
    const P = () => DC.useProjectStore.getState();
    const project = await P().createProject('Theme Audit — Lake Eufaula');
    await P().openProject(project.id);
    let docs = P().documents.filter((d) => d.kind === 'document' && !d.deletedAt);
    while (docs.length < 2) { await P().createDocument('Untitled', 'document'); docs = P().documents.filter((d) => d.kind === 'document' && !d.deletedAt); }
    const titles = ['Chapter 1 — The Burn Pile', 'Chapter 2 — Lake Road'];
    for (let i = 0; i < 2; i++) { await P().renameDocument(docs[i].id, titles[i]); await P().persistDocumentBody(docs[i].id, [CH1, CH2][i]); }
    await DC.useBibleStore.getState().loadForProject(project.id);
    const types = await import('/src/domain/bible/types.ts');
    const data = structuredClone(DC.useBibleStore.getState().data);
    data.overview.genre = 'Southern Gothic';
    data.world.magicRules = 'Vortex engines only run near open water.';
    data.characters = [types.newEmptyCharacter({ name: 'Tina Marlow', role: 'Protagonist' }), types.newEmptyCharacter({ name: 'Dell Pruitt', role: 'Supporting' })];
    data.world.locations = [{ id: types.newId('loc'), name: 'Lake Eufaula', notes: 'Wide reservoir.' }];
    DC.useBibleStore.getState().setData(data);
    await DC.useBibleStore.getState().persist?.();
    await P().selectDocument(docs[0].id);
    DC.useShellStore.getState().openEditor?.();
    DC.useShellStore.setState({ leftSidebarCollapsed: false, rightSidebarCollapsed: false, rightSidebarTab: 'history' });
    return { projectId: project.id, docId: docs[0].id };
  }, { CH1, CH2 });
  await page.waitForSelector('.ProseMirror');
  await sleep(1000);

  // one real Rewrite so the History panel has a card
  mock.mode = 'mock';
  await page.evaluate(async () => { await window.__DC__.useOllamaStatusStore.getState().refresh(); });
  mock.phase = 'rewrite';
  let historyCard = false;
  try {
    await selectViaTiptap(page, SEL);
    await page.getByRole('toolbar', { name: /selection tools/i }).getByRole('button', { name: 'Rewrite', exact: true }).click();
    const panel = page.locator('[data-rewrite-panel]');
    await panel.waitFor({ timeout: 5000 });
    await panel.getByRole('group', { name: 'Number of rewrite cards' }).getByRole('button', { name: '1', exact: true }).click();
    await panel.getByRole('button', { name: /Rephrase/ }).first().click();
    await page.waitForFunction(() => window.__DC__.useHistoryStore.getState().cards.some((c) => c.tool === 'rewrite' && c.status === 'complete'), null, { timeout: 20000 });
    historyCard = true;
  } catch (e) { console.log('history setup failed', e.message); }
  mock.phase = 'none';
  await page.keyboard.press('Escape'); await sleep(300);
  // queue one Bible review item so the review list renders
  try {
    await page.evaluate(() => window.__DC__.useBibleStore.getState().openModal('characters'));
    await sleep(300);
    // Design #6: the chapter update lives in the Bible actions menu (falls back to the old button on older builds).
    const trig = page.getByTestId('bible-actions-trigger');
    if (await trig.count()) { await trig.click(); await page.getByRole('menuitem', { name: /Update Bible from this chapter/ }).click(); } else { await page.getByRole('button', { name: /Update Bible from this chapter/ }).first().click(); }
    await sleep(500);
    await page.waitForFunction(() => !document.querySelector('[aria-busy="true"]'), null, { timeout: 20000 });
    await sleep(800);
    await page.evaluate(() => window.__DC__.useBibleStore.getState().closeModal());
  } catch (e) { console.log('bible setup failed', e.message); }
  // clear toasts so they don't sit over screens
  await page.evaluate(async () => { try { const m = await import('/src/stores/toastStore.ts'); const s = m.useToastStore?.getState?.(); if (s && 'toasts' in s) m.useToastStore.setState({ toasts: [] }); } catch {} });
  await sleep(300);

  const results = {};
  const shots = {};
  const closeAll = async () => {
    await page.evaluate(async () => {
      const DC = window.__DC__;
      DC.useBibleStore.getState().closeModal();
      const s = DC.useSettingsStore.getState(); (s.close || s.closeSettings || (() => DC.useSettingsStore.setState({ settingsOpen: false, open: false })))();
      try { const f = await import('/src/stores/findReplaceStore.ts'); f.useFindReplaceStore.getState().closeModal(); } catch {}
    });
    await page.keyboard.press('Escape').catch(() => {}); await sleep(150);
    await page.keyboard.press('Escape').catch(() => {}); await sleep(200);
  };
  const audit = async (th, screen, sel) => {
    const a = await page.evaluate(({ sel, label }) => window.__dcAudit(sel, label), { sel, label: `${th} ${screen}` });
    results[th].push({ screen, ...a });
    return a;
  };
  const snap = async (th, screen) => { const p = path.join(OUT, `${th}-${screen}.png`); await page.screenshot({ path: p }); (shots[th] ||= []).push(p); return p; };

  for (const th of THEMES) {
    results[th] = [];
    await closeAll();
    await page.evaluate((th) => window.__DC__.useSettingsStore.getState().setThemeId(th), th);
    await page.evaluate(async () => { try { const m = await import('/src/stores/toastStore.ts'); if (m.useToastStore) m.useToastStore.setState({ toasts: [] }); } catch {} });
    // 1 Home
    await page.evaluate(() => window.__DC__.useShellStore.getState().goHome());
    await page.waitForSelector('[data-testid="homepage-desk"]'); await sleep(500);
    await page.mouse.move(1, 1);
    await audit(th, 'home', 'body'); await snap(th, '01-home');
    // 2 Editor + History panel
    await page.evaluate(async (id) => { const DC = window.__DC__; await DC.useProjectStore.getState().selectDocument(id); DC.useShellStore.getState().openEditor(); DC.useShellStore.setState({ leftSidebarCollapsed: false, rightSidebarCollapsed: false, rightSidebarTab: 'history' }); }, fx.docId);
    await page.waitForSelector('.ProseMirror'); await sleep(600);
    await page.evaluate(() => { window.getSelection()?.removeAllRanges(); document.querySelector('.ProseMirror')?.scrollTo?.(0, 0); });
    await page.mouse.move(640, 700);
    await audit(th, 'editor', 'body'); await snap(th, '02-editor');
    await page.evaluate(() => { const a = document.querySelector('aside article') || [...document.querySelectorAll('article')].pop(); a?.scrollIntoView({ block: 'start' }); const side = a?.closest('aside'); document.querySelectorAll('[data-qa-history]').forEach((e) => e.removeAttribute('data-qa-history')); (side || a)?.setAttribute('data-qa-history', '1'); });
    await sleep(250);
    await audit(th, 'history-panel', '[data-qa-history="1"]'); await snap(th, '03-history');
    // 3 Selection menu
    try {
      await selectViaTiptap(page, SEL);
      await page.getByRole('toolbar', { name: /selection tools/i }).waitFor({ timeout: 4000 });
      await audit(th, 'selection-menu', '[role="toolbar"][aria-label*="election" i]'); await snap(th, '04-selection-menu');
    } catch (e) { results[th].push({ screen: 'selection-menu', missing: true, err: e.message }); }
    await page.evaluate(() => { const ed = document.querySelector('.ProseMirror')?.editor; ed?.chain().setTextSelection(1).run(); window.getSelection()?.removeAllRanges(); });
    await page.keyboard.press('Escape'); await page.mouse.click(640, 715); await sleep(250);
    // 4 Analyze menu
    try {
      await page.getByRole('button', { name: /More Tools/i }).first().click(); await sleep(300);
      await page.getByRole('button', { name: /Analyze this chapter/i }).first().click(); await sleep(600);
      await audit(th, 'analyze-menu', '.dc-menu'); await snap(th, '05-analyze-menu');
    } catch (e) { results[th].push({ screen: 'analyze-menu', missing: true, err: e.message }); }
    await page.keyboard.press('Escape'); await sleep(250); await page.keyboard.press('Escape'); await sleep(150);
    // 4b Analyze review dialog (title, Select all / Clear section / Select creates only, rows, Cancel / Apply)
    try {
      await page.evaluate(async () => {
        const m = await import('/src/stores/analyzeStore.ts');
        const t = await import('/src/domain/analyze/types.ts');
        const mk = (i, kind, action, selected) => ({ proposalId: 'qa-' + i, kind, title: ['Genre', 'Key detail: the vortex engine', 'Silas Crowe', 'Lake Eufaula'][i], summary: action + ' · new: Southern Gothic lake-town story with a scrap-baron antagonist.', action, selected, payload: { i } });
        const rows = [mk(0, 'overviewField', 'update', true), mk(1, 'keyDetail', 'create', false), mk(2, 'character', 'create', true), mk(3, 'location', 'update', true)];
        m.useAnalyzeStore.setState({ reviewOpen: true, phase: 'review', proposal: { rows, depth: 'deep', surfaces: { ...t.DEFAULT_ANALYZE_SURFACES_DEEP } } });
      });
      await page.waitForSelector('#dc-analyze-review-title', { timeout: 4000 }); await sleep(400);
      await page.mouse.move(1, 1);
      await audit(th, 'analyze-review', '[role="dialog"]'); await snap(th, '05b-analyze-review');
      const named = await page.evaluate(() => { const d = document.querySelector('[role="dialog"]'); const want = ['Review Analyze proposals', 'Select all in section', 'Clear section', 'Select creates only', 'Cancel']; return want.map((w) => { const el = [...d.querySelectorAll('h2,button')].find((e) => e.innerText.trim() === w); if (!el) return { text: w, missing: true }; const c = window.__dcContrast(el); return { text: w, ratio: c.ratio, fg: c.fg, bg: c.bg }; }); });
      results[th][results[th].length - 1].named = named;
    } catch (e) { results[th].push({ screen: 'analyze-review', missing: true, err: e.message }); }
    await page.evaluate(async () => { const m = await import('/src/stores/analyzeStore.ts'); m.useAnalyzeStore.getState().reset(); });
    await sleep(200);
    // 5 Story Bible (characters + review list, then tabs)
    await page.evaluate(async () => { const m = await import('/src/stores/bibleSyncStore.ts'); m.useBibleSyncStore.getState().setReviewPanelOpen(true); window.__DC__.useBibleStore.getState().openModal('characters'); });
    await sleep(500);
    await audit(th, 'bible-characters', '[role="dialog"]'); await snap(th, '06-bible-characters');
    await page.evaluate(async () => { const m = await import('/src/stores/bibleSyncStore.ts'); m.useBibleSyncStore.getState().setReviewPanelOpen(false); });
    for (const tab of ['Overview', 'World', 'Plot', 'Images', 'Series']) {
      try {
        await page.locator('[role="dialog"]').getByRole('button', { name: new RegExp('^' + tab) }).first().click(); await sleep(300);
        await page.evaluate(() => document.querySelectorAll('[role="dialog"] details').forEach((d) => { d.open = true; }));
        await sleep(120);
        await audit(th, `bible-${tab.toLowerCase()}`, '[role="dialog"]');
        if (tab === 'Overview' || tab === 'World') await snap(th, `07-bible-${tab.toLowerCase()}`);
      } catch (e) { results[th].push({ screen: `bible-${tab.toLowerCase()}`, missing: true, err: e.message }); }
    }
    await closeAll();
    // 6 Find & Replace (with results)
    try {
      await page.evaluate(async () => { const f = await import('/src/stores/findReplaceStore.ts'); f.useFindReplaceStore.getState().openModal('lantern'); });
      await sleep(400);
      await page.locator('[role="dialog"]').getByRole('button', { name: 'Find all' }).click(); await sleep(600);
      await audit(th, 'find-replace', '[role="dialog"]'); await snap(th, '08-find-replace');
    } catch (e) { results[th].push({ screen: 'find-replace', missing: true, err: e.message }); }
    await closeAll();
    // 7 Settings tabs + Shortcuts (Help)
    for (const tab of ['appearance', 'ai', 'voice', 'data', 'about', 'account', 'shortcuts']) {
      try {
        await page.evaluate((t) => window.__DC__.useSettingsStore.getState().openTo(t), tab); await sleep(450);
        await audit(th, tab === 'shortcuts' ? 'help-shortcuts' : `settings-${tab}`, '[role="dialog"]');
        if (['appearance', 'ai', 'shortcuts'].includes(tab)) await snap(th, tab === 'shortcuts' ? '10-help-shortcuts' : `09-settings-${tab}`);
      } catch (e) { results[th].push({ screen: `settings-${tab}`, missing: true, err: e.message }); }
    }
    await closeAll();
    // 8 Command palette (Help entry point)
    try {
      await page.locator('.ProseMirror').click({ position: { x: 5, y: 5 } }).catch(() => {});
      await page.keyboard.press('Control+k'); await sleep(400);
      if (await page.locator('[role="dialog"]').count()) { await audit(th, 'command-palette', '[role="dialog"]'); await snap(th, '11-command-palette'); }
      else results[th].push({ screen: 'command-palette', missing: true });
    } catch (e) { results[th].push({ screen: 'command-palette', missing: true, err: e.message }); }
    await closeAll();

    // 9 Extra app surfaces (beyond the requested list)
    const extras = [
      ['x-chat', "window.__DC__.useShellStore.setState({ rightSidebarTab: 'chat' })", 'aside:last-of-type'],
      ['x-story-tools', "(await import('/src/stores/storyToolsStore.ts')).useStoryToolsStore.getState().setPanelOpen(true)", '[role="dialog"]'],
      ['x-write-settings', "(await import('/src/stores/writeSettings.ts')).useWriteSettings.getState().setSettingsOpen(true)", '[role="dialog"]'],
      ['x-draft', "(await import('/src/stores/draftStore.ts')).useDraftStore.getState().setPanelOpen(true)", '[role="dialog"]'],
      ['x-recycle-bin', "(await import('/src/stores/recycleStore.ts')).useRecycleStore.getState().setPanelOpen(true)", '[role="dialog"]'],
      ['x-world-map', "(await import('/src/stores/worldMapStore.ts')).useWorldMapStore.getState().setPanelOpen(true)", '[role="dialog"]'],
      ['x-canvas', "(await import('/src/stores/canvasStore.ts')).useCanvasStore.getState().setBoardOpen(true)", '[role="dialog"]'],
      ['x-promise-tracker', "(await import('/src/stores/promiseTrackerStore.ts')).usePromiseTrackerStore.getState().setPanelOpen(true)", 'body'],
      ['x-confirm', "void (await import('/src/stores/confirmStore.ts')).useConfirmStore.getState().ask({ title: 'Delete chapter?', description: 'This moves the chapter to the Recycling Bin.', confirmLabel: 'Delete', mode: 'danger' })", 'body'],
    ];
    for (const [name, code, sel] of extras) {
      try {
        await page.evaluate(`(async () => { ${code}; })()`); await sleep(500);
        const root = (await page.locator(sel).count()) ? sel : 'body';
        await audit(th, name, root); await snap(th, `12-${name}`);
      } catch (e) { results[th].push({ screen: name, missing: true, err: e.message }); }
      await page.evaluate(async () => {
        const off = [['storyToolsStore', 'useStoryToolsStore', 'setPanelOpen'], ['writeSettings', 'useWriteSettings', 'setSettingsOpen'], ['draftStore', 'useDraftStore', 'setPanelOpen'], ['recycleStore', 'useRecycleStore', 'setPanelOpen'], ['worldMapStore', 'useWorldMapStore', 'setPanelOpen'], ['canvasStore', 'useCanvasStore', 'setBoardOpen'], ['promiseTrackerStore', 'usePromiseTrackerStore', 'setPanelOpen']];
        for (const [f, h, fn] of off) { try { (await import(`/src/stores/${f}.ts`))[h].getState()[fn](false); } catch {} }
        try { const c = (await import('/src/stores/confirmStore.ts')).useConfirmStore; const st = c.getState(); (st.cancel || st.resolve || (() => c.setState({ request: null })))(false); } catch {}
        window.__DC__.useShellStore.setState({ rightSidebarTab: 'history' });
      });
      await page.keyboard.press('Escape').catch(() => {}); await sleep(200);
    }
    await closeAll();

    const rs = results[th];
    const phLowN = rs.reduce((a, r) => a + (r.placeholders || []).filter((p) => p.ratio < 4.5).length, 0);
    const phMin = Math.min(99, ...rs.flatMap((r) => (r.placeholders || []).map((p) => p.ratio)));
    const mins = rs.filter((r) => r.min).map((r) => ({ screen: r.screen, ...r.min }));
    const lowest = mins.reduce((m, r) => (r.ratio < m.ratio ? r : m), { ratio: 99 });
    console.log(`${th}: lowest=${lowest.ratio} (${lowest.screen}: "${lowest.text}") low=${rs.reduce((a, r) => a + (r.low?.length || 0), 0)} clipped=${rs.reduce((a, r) => a + (r.clipped?.length || 0), 0)} overlaps=${rs.reduce((a, r) => a + (r.overlaps?.length || 0), 0)} missing=${rs.filter((r) => r.missing).map((r) => r.screen).join(',')} phLow=${phLowN} phMin=${phMin}`);
  }
  const summary = Object.fromEntries(Object.entries(results).map(([th, rs]) => {
    const mins = rs.filter((r) => r.min).map((r) => ({ screen: r.screen, ...r.min }));
    const lowest = mins.reduce((m, r) => (r.ratio < m.ratio ? r : m), { ratio: 99 });
    return [th, { phLow: rs.reduce((a, r) => a + (r.placeholders || []).filter((p) => p.ratio < 4.5).length, 0), phMin: Math.min(99, ...rs.flatMap((r) => (r.placeholders || []).map((p) => p.ratio))), analyzeReview: rs.find((r) => r.screen === 'analyze-review')?.named || null, lowest, low: rs.reduce((a, r) => a + (r.low?.length || 0), 0), clipped: rs.reduce((a, r) => a + (r.clipped?.length || 0), 0), overlaps: rs.reduce((a, r) => a + (r.overlaps?.length || 0), 0), missing: rs.filter((r) => r.missing).map((r) => r.screen), screens: rs.map((r) => r.screen) }];
  }));
  fs.writeFileSync(JSON_OUT, JSON.stringify({ sha: SHA, dirty: DIRTY, phase: PHASE, base: BASE, when: new Date().toString(), historyCard, pageErrors, summary, results, shots }, null, 2));
  console.log('pageErrors', pageErrors.length, 'historyCard', historyCard);
  await browser.close();
}
main().catch((e) => { console.error(e); process.exitCode = 1; });
