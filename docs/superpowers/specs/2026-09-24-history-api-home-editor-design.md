# History API home↔editor sync (Approach A)

**Status:** implemented  
**Date:** 2026-09-24  
**Soft spot:** Browser Forward does not restore editor after Back to home

## Decision

Keep Zustand `shellStore.view` (no react-router). Sync the History API so Back/Forward restore home↔editor for the same project. URL may stay `/`; state carries `{ dreamcatcherNav, view, projectId? }`.

## Behavior

1. Boot: `replaceState` tags the entry as home (`ensureHomeHistoryEntry`).
2. Open/create/import project: `pushState` editor + `openEditor`.
3. TopBar / menu / Command Palette “Go to Home”: prefer `history.back()` when the current entry is our same-project editor (so Forward restores); otherwise `closeProject` + `goHome` + `pushState` home.
4. `popstate` → editor: `openProject(projectId)` + `openEditor` (re-load after `closeProject` cleared `activeProjectId`).
5. Never `history.back()` unless current state is marked ours and `history.length > 1` (stay on Vite/Tauri origin).

## Module

`src/lib/navigationHistory.ts` + `useNavigationHistory()` from `App.tsx`.
