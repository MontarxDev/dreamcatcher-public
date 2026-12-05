# Workspace: Final premium closeout + packages

**Date:** 2026-07-28  
**Goal:** Land the last **code-side** premium gaps, then ship fresh **AppImage + .deb**.

## Verdict (what is / isn’t left)

| Category | Status | Who |
|----------|--------|-----|
| Marathon 19 items + integration | **Done** (719 tests) | Agents |
| Ollama in-app install + hardware + writing models | **Done** | Agents |
| Residual `bg-white` islands (sidebar, toolbar, bible, world map) | **Done** this session | Agent |
| Rebuild AppImage/deb after polish | **Done** this session | Agent |
| Module 9 full click-through | Open | **Human on Mint** |
| Ollama Install → PolicyKit → pull → Write | Open | **Human** (password) |
| Cold-start feel / 50k-word feel | Open | **Human** |

Nothing else is **required** for “code polished.” Remaining E2E is interactive and cannot be finished without you.

## Tasks

1. Theme residual: replace hardcoded `bg-white` with panel tokens — **done**
2. `npm test` green — **done** (719)
3. Fix tsc blockers for package build — **done**
4. `npm run tauri:build` → `AppImage/` — **done** (2026-07-28 04:24)
5. Document human smoke — checklist in `premium-ship-checklist.md`

## Non-goals

- Re-running full premium marathon  
- Fake-passing PolicyKit / Module 9 E2E  
- Commit/push unless asked  

## Packages

| File | Path |
|------|------|
| AppImage | `AppImage/DreamCatcher_0.1.0_amd64.AppImage` (~80 MB) |
| deb | `AppImage/DreamCatcher_0.1.0_amd64.deb` (~7.4 MB) |

Launch smoke: AppImage starts (known non-fatal GStreamer appsink warning).

## Your remaining smoke (human)

1. Run AppImage or install deb  
2. Settings → AI → Install Ollama (PolicyKit) → Online → pull small model → Write  
3. Module 9 path: New project → Bible → tools → export/import `.zip`  
4. Restart app; content survives; File → Quit clean  
