# Release gate checklist (v0.1)

Evidence from Phase 12 session (2026-07-12). Items that need a human on Mint with Ollama are marked **manual**.

## Automated / code evidence

| Gate | Status | Evidence |
|------|--------|----------|
| Unit: provider + Bible + project zip | Pass | `npm test` (project zip round-trip, no secrets) |
| Frontend production build | Pass | `npm run build` |
| `.zip` excludes API keys | Pass | `assertNoSecrets` + unit test; Data tab copy |
| Bundle targets `.deb` + AppImage | Configured | `tauri.conf.json` → `targets: ["deb","appimage"]`, category Office |
| Ctrl+K command palette | Pass | `CommandPaletteHost` in App |
| Toasts + loading typewriter | Pass | `ToastHost`, `LoadingTypewriter` on History |

## Module 9 full flow (manual on Mint)

- [ ] New → Bible → Write → Rewrite → Describe → Draft → Export `.zip`
- [ ] Import `.zip` restores project (no keys in file)
- [ ] Toasts / Ctrl+K / offline badge behave
- [ ] Large project still usable (spot-check)

## Linux Mint install smoke (`linux_mint_specifics.md`)

- [ ] `npm run tauri:build` produces `.deb` + AppImage under `src-tauri/target/release/bundle/`
- [ ] Install `.deb` or run AppImage; launch **DreamCatcher** from menu
- [ ] Create project, type, restart → content survives
- [ ] With Ollama + model: Write → Auto → History card
- [ ] Quit via File → Quit; no orphan processes

## Notes

- Full `tauri build` / install smoke may be blocked in CI/agent hosts missing `libdbus-1-dev` / WebKit — run on Mint desktop.
- Live Grok Visualize remains optional (Phase 11 note).
