// Design #4: in-app editor context menu — clipboard actions, single menu, keyboard, screenshots.
// Env: DC_BASE. Uses headless Chromium with clipboard permissions (WebKitGTK is checked by hand in the AppImage).
import fs from 'fs';
import { launch, setup, sleep } from './ctxmenu/common.mjs';
const BASE = process.env.DC_BASE; const OUT = process.env.DC_OUT || '/workspace/DreamCatcher-QA/design-shots';
fs.mkdirSync(OUT, { recursive: true });
const NAME = process.env.DESIGN_SHOT || 'ctx4';
const { browser, context, page, errors } = await launch({ width: 1280, height: 800 });
await context.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: new URL(BASE).origin });
await setup(page, BASE);
await page.evaluate(() => { window.__DC__.useSettingsStore.getState().completeTutorial(); window.__DC__.useShellStore.getState().setTutorialOpen(false); });
await sleep(300);
const res = []; const rec = (n, ok, d) => { res.push(ok); console.log(`[${n}] ${ok ? 'PASS' : 'FAIL'} ${d === undefined ? '' : JSON.stringify(d)}`); };
const CM = '[data-editor-context-menu]';
const text = () => page.evaluate(async () => (await import('/src/lib/editorRegistry.ts')).getActiveEditor().getText());
const sel = () => page.evaluate(async () => { const e = (await import('/src/lib/editorRegistry.ts')).getActiveEditor(); const { from, to } = e.state.selection; return e.state.doc.textBetween(from, to, ' '); });
const wordPos = (w) => page.evaluate((w) => { const pm = document.querySelector('.ProseMirror'); const wk = document.createTreeWalker(pm, NodeFilter.SHOW_TEXT); let n; while ((n = wk.nextNode())) { const i = n.data.indexOf(w); if (i >= 0) { const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + w.length); const b = r.getBoundingClientRect(); if (b.top > 150 && b.bottom < innerHeight - 60) return { x: b.left + b.width / 2, y: b.top + b.height / 2 }; } } return null; }, w);
await page.evaluate(async () => { const e = (await import('/src/lib/editorRegistry.ts')).getActiveEditor(); e.commands.setContent('<p>Alpha Bravo Charlie Delta Echo Foxtrot.</p><p>Second paragraph stays.</p>'); document.querySelector('.dc-prose-frame').scrollTop = 0; });
await sleep(600);
await page.evaluate(() => { window.__DC__.useSettingsStore.getState().setThemeId?.('blossom'); });

// 1. right-click a word: ONE menu (ours), native prevented
let prevented = null;
await page.evaluate(() => { window.__p = null; document.addEventListener('contextmenu', (e) => { setTimeout(() => { window.__p = e.defaultPrevented; }, 0); }); });
let p = await wordPos('Charlie'); await page.mouse.click(p.x, p.y); await sleep(100); await page.mouse.click(p.x, p.y, { button: 'right' }); await sleep(300);
prevented = await page.evaluate(() => window.__p);
rec('one-menu-only', (await page.locator(CM).count()) === 1 && (await page.locator('[data-selection-mode]:not([data-editor-context-menu])').count()) === 0 && prevented === true, { prevented });
rec('word-selected', (await sel()) === 'Charlie', await sel());
await page.screenshot({ path: `${OUT}/${NAME}-01-context-menu.png` });

// 2. Copy
await page.getByTestId('ctx-copy').click(); await sleep(300);
const clip1 = await page.evaluate(() => navigator.clipboard.readText());
rec('copy', clip1 === 'Charlie', clip1);
rec('copy-closed-menu-and-kept-text', (await page.locator(CM).count()) === 0 && (await text()).includes('Charlie'), null);
rec('focus-back-in-editor', await page.evaluate(() => !!document.activeElement?.closest('.ProseMirror')), null);

// 3. Cut Delta
p = await wordPos('Delta'); await page.mouse.click(p.x, p.y); await page.mouse.click(p.x, p.y, { button: 'right' }); await sleep(250);
await page.getByTestId('ctx-cut').click(); await sleep(300);
const clip2 = await page.evaluate(() => navigator.clipboard.readText());
const t2 = await text();
rec('cut', clip2 === 'Delta' && !t2.includes('Delta') && t2.includes('Charlie  Echo'), { clip2, t2: t2.slice(0, 50) });

// 4. Paste over Bravo (should replace the selection with "Delta")
p = await wordPos('Bravo'); await page.mouse.click(p.x, p.y); await page.mouse.click(p.x, p.y, { button: 'right' }); await sleep(250);
await page.getByTestId('ctx-paste').click(); await sleep(300);
const t3 = await text();
rec('paste-replaces-selection', t3.startsWith('Alpha Delta Charlie') && !t3.includes('Bravo'), t3.slice(0, 40));

// 5. Select all
p = await wordPos('Second'); await page.mouse.click(p.x, p.y, { button: 'right' }); await sleep(250);
await page.getByTestId('ctx-select-all').click(); await sleep(300);
const all = await sel();
rec('select-all', all.includes('Alpha') && all.includes('stays.'), all.length);
await page.mouse.click(5, 5).catch(() => {});

// 6. Right-click on empty space of the last paragraph: menu with Paste but Cut/Copy disabled
await page.evaluate(async () => { const e = (await import('/src/lib/editorRegistry.ts')).getActiveEditor(); e.commands.setTextSelection(3); });
const frame = await page.evaluate(() => { const r = document.querySelector('.ProseMirror').getBoundingClientRect(); return { x: r.right - 20, y: Math.min(r.bottom, innerHeight - 80) - 10 }; });
console.log('blank point', JSON.stringify(frame), await page.evaluate(([x,y]) => { const e = document.elementFromPoint(x,y); return e.tagName+'.'+String(e.className).slice(0,50); }, [frame.x, frame.y]));
await page.evaluate(() => { window.__ev = []; for (const t of ['scroll','wheel','contextmenu','pointerdown']) window.addEventListener(t, (e) => window.__ev.push(t + ':' + (e.target.className||e.target.nodeName).toString().slice(0,30)), true); });
await page.mouse.click(frame.x, frame.y, { button: 'right' }); await sleep(300);
console.log('events', JSON.stringify(await page.evaluate(() => window.__ev)));
if (await page.locator(CM).count()) {
  const dis = await page.evaluate(() => ({ cut: document.querySelector('[data-testid=ctx-cut]').disabled, copy: document.querySelector('[data-testid=ctx-copy]').disabled, paste: document.querySelector('[data-testid=ctx-paste]').disabled }));
  const ai = await page.getByRole('menuitem', { name: 'Rewrite' }).count();
  rec('no-selection-menu', dis.cut && dis.copy && !dis.paste && ai === 0, dis);
  await page.screenshot({ path: `${OUT}/${NAME}-02-no-selection.png` });
} else rec('no-selection-menu', false, 'menu did not open');
await page.keyboard.press('Escape'); await sleep(150);

// 7. Shift+F10 keyboard flow: opens with focus in the menu, Copy via keyboard
await page.evaluate(async () => { const e = (await import('/src/lib/editorRegistry.ts')).getActiveEditor(); e.commands.focus(); e.commands.setTextSelection(3); });
await page.keyboard.press('Shift+F10'); await sleep(300);
const kb = await page.evaluate(() => ({ open: !!document.querySelector('[data-editor-context-menu]'), focused: document.activeElement?.innerText?.replace(/Ctrl\+\w/, '').trim(), sel: getSelection().toString() }));
rec('shift-f10-opens-with-focus-and-word', kb.open && kb.focused === 'Cut' && kb.sel === 'Alpha', kb);
await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter'); await sleep(300);
rec('keyboard-copy', (await page.evaluate(() => navigator.clipboard.readText())) === 'Alpha', null);
rec('escape-not-needed-menu-closed', (await page.locator(CM).count()) === 0, null);

// 7b. Right-click (mouse-opened) menu is keyboard-operable: ArrowDown/End/Home, Enter, Escape returns focus
p = await wordPos('Delta'); await page.mouse.click(p.x, p.y); await page.mouse.click(p.x, p.y, { button: 'right' }); await sleep(300);
const rk0 = await page.evaluate(() => ({ inMenu: !!document.activeElement?.closest('[data-editor-context-menu]'), sel: getSelection().toString() }));
rec('rightclick-menu-has-focus', rk0.inMenu && rk0.sel === 'Delta', rk0);
await page.keyboard.press('ArrowDown'); await sleep(80);
const rk1 = await page.evaluate(() => document.activeElement?.innerText?.replace(/Ctrl\+\w/, '').trim());
await page.keyboard.press('End'); await sleep(80);
const rk2 = await page.evaluate(() => document.activeElement?.innerText?.trim());
await page.keyboard.press('Home'); await sleep(80);
const rk3 = await page.evaluate(() => document.activeElement?.innerText?.replace(/Ctrl\+\w/, '').trim());
rec('rightclick-arrow-end-home', rk1 === 'Cut' && (rk2 === 'More' || rk2 === 'Brainstorm') && rk3 === 'Cut', { rk1, rk2, rk3 });
await page.keyboard.press('ArrowDown'); await page.keyboard.press('Enter'); await sleep(300);
rec('rightclick-keyboard-copy', (await page.evaluate(() => navigator.clipboard.readText())) === 'Delta' && (await page.locator(CM).count()) === 0, null);
rec('rightclick-enter-returns-focus', await page.evaluate(() => !!document.activeElement?.closest('.ProseMirror')), null);
p = await wordPos('Echo'); await page.mouse.click(p.x, p.y); await page.mouse.click(p.x, p.y, { button: 'right' }); await sleep(300);
await page.keyboard.press('ArrowDown'); await page.keyboard.press('Escape'); await sleep(200);
rec('rightclick-escape-closes-and-returns-focus', (await page.locator(CM).count()) === 0 && (await page.evaluate(() => !!document.activeElement?.closest('.ProseMirror'))), null);

// 7c. Ctrl+C with a mouse-opened menu focused still copies the editor selection
p = await wordPos('Echo'); await page.mouse.click(p.x, p.y); await page.evaluate(() => navigator.clipboard.writeText('SENTINEL')); await page.mouse.click(p.x, p.y, { button: 'right' }); await sleep(300);
await page.keyboard.press('Control+c'); await sleep(300);
rec('rightclick-ctrl-c-copies-selection', (await page.evaluate(() => navigator.clipboard.readText())) === 'Echo' && (await page.locator(CM).count()) === 0, await page.evaluate(() => navigator.clipboard.readText()));

// 8. AI action still reachable: Describe on a word opens the describe panel/offline notice
p = await wordPos('Echo'); await page.mouse.click(p.x, p.y); await page.mouse.click(p.x, p.y, { button: 'right' }); await sleep(250);
await page.getByRole('menuitem', { name: 'Describe' }).click(); await sleep(400);
rec('ai-action-from-menu', (await page.locator('[data-spark-panel]').count()) > 0, null);
await page.keyboard.press('Escape');

// 9. Typing closes the menu
p = await wordPos('Foxtrot'); await page.mouse.click(p.x, p.y); await page.mouse.click(p.x, p.y, { button: 'right' }); await sleep(250);
await page.keyboard.press('x'); await sleep(200);
rec('typing-closes-menu', (await page.locator(CM).count()) === 0, null);

// 10. Right-click elsewhere replaces (never two menus)
p = await wordPos('Alpha'); await page.mouse.click(p.x, p.y, { button: 'right' }); await sleep(200);
const p2 = await wordPos('paragraph'); await page.mouse.click(p2.x, p2.y, { button: 'right' }); await sleep(250);
rec('second-right-click-single-menu', (await page.locator(CM).count()) === 1, await page.locator(CM).count());

// 11. Outside UI right-click still has no native menu and no in-app menu
await page.keyboard.press('Escape');
await page.evaluate(() => { window.__p = null; });
await page.mouse.click(60, 20, { button: 'right' }); await sleep(200);
rec('ui-rightclick-native-suppressed', (await page.evaluate(() => window.__p)) === true && (await page.locator(CM).count()) === 0, null);

// 12. Toolbar menu opened with the MOUSE is keyboard-operable (toggle cancels mousedown, focus stays on body)
await page.keyboard.press('Escape'); await sleep(150);
await page.getByRole('button', { name: /^More Tools/ }).click(); await sleep(400);
await page.keyboard.press('ArrowDown'); await sleep(200);
const amFocus = await page.evaluate(() => !!document.activeElement?.closest('[data-anchored-menu]'));
rec('toolbar-menu-mouse-open-arrowdown-enters-menu', amFocus, null);
await page.keyboard.press('Escape'); await sleep(300);
rec('toolbar-menu-escape-closes', (await page.locator('[data-anchored-menu]').count()) === 0, null);

rec('no-page-errors', errors.length === 0, errors.slice(0, 3));
await browser.close();
const pass = res.filter(Boolean).length; console.log(`CTXMENU CLIPBOARD SMOKE ${pass}/${res.length}`); process.exit(pass === res.length ? 0 : 1);
