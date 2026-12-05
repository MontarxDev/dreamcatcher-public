# DreamCatcher UI Walker — raw notes
Source: Vite preview http://127.0.0.1:5173/ · no API keys · localStorage
Started: 2026-09-23 ~06:16 CT

## Pass 1 — Homepage + enter editor

### Issues filed
1. **New creates unnamed project without setup dialog** — minor — Homepage → New
2. **Renaming project unexpectedly returned to homepage** — major — Editor (autosave/rename)
3. **Project Series control is non-responsive** — major — Homepage project card
4. **Import picker does not identify supported file types** — minor — Homepage → Import Novel
5. **Help opens a Settings/Shortcuts panel** — minor — Homepage → Help

### Chrome inventory (editor)
- Top: Back, project name, Bible badge, Saved, Words, Export, Help, Settings
- AI toolbar: Write, Rewrite, Describe, Brainstorm, More Tools (disabled — Ollama offline)
- Left: documents sidebar, New, Untitled doc; Story Bible: Overview/Characters/World/Plot/Images/Series
- Center: formatting toolbar, Dictate, Rough Draft, 3 Openings, Chat About an Idea
- Right: History, Chat, Keepers; empty AI results
- Bottom: Ollama offline, Set up local AI, System check, Refresh, Focus mode (F11)

### Worked
Homepage New/Import cancel/Search/Delete cancel/Settings/Story Tools open; Story Bible sections open; projects persist.

### Screenshots
- /workspace/screenshots/shot-call_ytkZp4o1b6FpTkGhmjZvVjGdfc_067b8ce72efe9648.png
- /workspace/screenshots/shot-call_c3C0tNFZzWi87hFUukd7CEGYfc_067b8ce72efe9648.png
- /workspace/screenshots/shot-call_Fz4yne1FanpEyDygGt8XaMUifc_067b8ce72efe9648.png

### Remaining
Story Tools deep, Settings all tabs, Ctrl+K, Canvas, World Map, Recycling Bin, Continuity Coach / Promise Tracker, Analyze Story entries, export, Focus mode, dictation UI, series create/join.

## Pass 2 — Tools / Settings / Map / Ctrl+K (2026-09-23 ~06:39 CT)

### New issues
6. **System Check does not dismiss with Escape** — minor — Settings → About → System Check
   (Help→Shortcuts already filed in Pass 1)

### Click log summary
PASS: Write/Rewrite/Describe menus; More Tools (First Draft, Canvas, World Map, Story Tools, Promise Tracker, Recycling Bin, Analyze); Canvas/World Map; Settings all tabs; Ctrl+K inventory; Analyze Story (Start disabled); Import cancel; Find & Replace; Export .zip toast; Focus F11; doc new/rename/switch/delete; Rough Draft / 3 Openings / Chat chips.
FAIL: Help→Shortcuts; System Check Escape.
UNVERIFIED (offline): U6 Restyle no-selection; pending freeze; Brainstorm/Continuity run.

### Screenshots
See /workspace/screenshots/shot-call_*_080c519ee55b1201.png, *_07276b7445c539c7.png, *_0179561ad7bb24e8.png

## Pass 3 click log (from subagent path)

# DreamCatcher QA UI Walker Pass 3 — raw click log

Date: 2026-09-23 (UTC-5)
App: `http://127.0.0.1:5173/`
Project opened: `QA Walk Novel`

## Click log

1. Opened `QA Walk Novel` from homepage.
2. Entered dummy prose (40 words) in the `Untitled` document; save indicator returned to Saved.
3. More Tools → `Analyze this chapter`: **crashed** to full error page. Screenshot: `/workspace/screenshots/shot-call_VmIhNLkxsgajDGsya38Yqc6hfc_034e56cf612dcbc8.png`.
4. Navigated back to homepage, clicked QA Walk Novel card `Set series`: no modal, no navigation, no visible state change (**dead click**).
5. Reopened project; Story Bible → Series → `Create / join series`: no modal/state change (**dead click**). Screenshot: `/workspace/screenshots/shot-call_1OTGctILT3TtHTSYa2aSos6Efc_034e56cf612dcbc8.png`.
6. Ctrl+K → `Open Recycling Bin`: opened modal. Items shown: `QA Temp` (DOCUMENT) and `Character` (CANVAS). Clicked QA Temp Delete, then Cancel; confirmation appeared and cancel preserved both items. Screenshot: `/workspace/screenshots/shot-call_rsNJn1rJEkGUxKr6y52rna5hfc_034e56cf612dcbc8.png`.
7. Ctrl+K → `Continuity Coach`: command closed, but no coach UI; offline setup toast shown. Top Continuity Coach control remains disabled. More Tools → `Promise tracker`: opened panel with “Advisory only — never edits the manuscript…” and “No open threads yet.”
8. Renamed document title to `QA Stability Test`; editor stayed mounted and saved. Opened Story Bible → Overview, entered then cleared a temporary premise; modal stayed mounted. Renamed project to `QA Walk Novel Probe`, then restored `QA Walk Novel`; editor stayed mounted throughout. No homepage eject.
9. More Tools → pin `Analyze this chapter` to toolbar; toolbar `Analyze` opened a functional popover with scope/depth/surface controls, but Start disabled with offline setup text. Screenshot: `/workspace/screenshots/shot-call_BSWM0e7cyrUyErdzVubZmAWRfc_034e56cf612dcbc8.png`.
10. Ctrl+K → `Analyze Story…`: opened the same soft-fail Analyze popover; no crash. No separate selection-menu Analyze entry was exposed during this pass.

## Crash text copied verbatim

```text
DreamCatcher failed to load
Something went wrong while rendering. Details:

Rendered fewer hooks than expected. This may be caused by an accidental early return statement.

Error: Rendered fewer hooks than expected. This may be caused by an accidental early return statement.
    at finishRenderingHooks (http://127.0.0.1:5173/node_modules/.vite/deps/react-dom_client.js?v=c0c48921:5697:17)
    at renderWithHooks (http://127.0.0.1:5173/node_modules/.vite/deps/react-dom_client.js?v=c0c48921:5675:9)
    at updateFunctionComponent (http://127.0.0.1:5173/node_modules/.vite/deps/react-dom_client.js?v=c0c48921:475:21)
    at beginWork (http://127.0.0.1:5173/node_modules/.vite/deps/react-dom_client.js?v=c0c48921:8520:20)
    at runWithFiberInDEV (http://127.0.0.1:5173/node_modules/.vite/deps/react-dom_client.js?v=c0c48921:997:72)
    at performUnitOfWork (http://127.0.0.1:5173/node_modules/.vite/deps/react-dom_client.js?v=c0c48921:1561:98)
    at workLoopSync (http://127.0.0.1:5173/node_modules/.vite/deps/react-dom_client.js?v=c0c48921:4251:24)
    at renderRootSync (http://127.0.0.1:5173/node_modules/.vite/deps/react-dom_client.js?v=c0c48921:1240:13)
    at performWorkOnRoot (http://127.0.0.1:5173/node_modules/.vite/deps/react-dom_client.js?v=c0c48921:11827:37)
    at performSyncWorkOnRoot (http://127.0.0.1:5173/node_modules/.vite/deps/react-dom_client.js?v=c0c48921:13517:9)
```

## Pass 3 — Analyze crash / Series / Bin / Continuity / rename (2026-09-23 ~06:46 CT)

### Issues
7. **Analyze this chapter React hooks crash** — major — More Tools → Analyze this chapter
   Error: "Rendered fewer hooks than expected. This may be caused by an accidental early return statement."
   Toolbar Analyze + Ctrl+K Analyze Story… fail softly (Start disabled) — no crash on those paths.
8. **Series CTAs are dead clicks** — major — Homepage card Series + Bible Series Create/join
9. **Recycling Bin access/title quality** — minor — Ctrl+K Open Recycling Bin; not in visible More Tools; generic "Character" canvas title
10. **Continuity Coach offline: toast-only then closes** — minor — Ctrl+K Continuity Coach
11. **Metadata rename route stability** — nit/PASS this session — doc title, Overview, project rename stayed in editor (Pass 1 eject not reproduced)

### Screenshots
- Crash: /workspace/screenshots/shot-call_VmIhNLkxsgajDGsya38Yqc6hfc_034e56cf612dcbc8.png
- Soft-fail Analyze: /workspace/screenshots/shot-call_BSWM0e7cyrUyErdzVubZmAWRfc_034e56cf612dcbc8.png
- Bin: /workspace/screenshots/shot-call_rsNJn1rJEkGUxKr6y52rna5hfc_034e56cf612dcbc8.png
- Series: /workspace/screenshots/shot-call_1OTGctILT3TtHTSYa2aSos6Efc_034e56cf612dcbc8.png
