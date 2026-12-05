# Ollama local setup — final report

**Date:** 2026-07-27  
**Mode:** full (slices 0–3)  
**Plan of record:** [ollama-local-setup-impl.md](./ollama-local-setup-impl.md)  
**Brief:** [ollama-local-setup-workspace.md](./ollama-local-setup-workspace.md)  
**Tracker:** [TRACKER.md](../TRACKER.md) § Post-v0.1 — In-app Ollama local setup (Linux)

---

## 1. Executive summary

In-app **Ollama one-stop setup** for Linux (Mint/Ubuntu/Debian) shipped across four slices: host hardware probe, closed-allowlist tarball install via PolicyKit, writing-first model recommender with install/pull progress, and docs aligned to Settings → AI (not terminal-first).

**Engine remains Ollama-only (v1).** App does **not** embed Ollama in AppImage/`.deb`. Password elevation is **pkexec / PolicyKit only** — no in-app sudo field. Frontend never supplies shell strings or install URLs.

**Overall status:** Implementation complete for product path; **not full ship-quality** until Mint AppImage/`.deb` E2E (Install → Online → pull → Write stream) is run on a package built **after** these slices, and two known polish gaps are fixed (model “installed” tag false positives; review copy “password once” vs optional zstd multi-elevate).

---

## 2. What shipped (by slice)

### Slice 0 — Hardware probe (Rust + UI)

| Area | Evidence (spot-checked present) |
|------|----------------------------------|
| Rust probe | `/home/davis/Documents/DreamCatcher/src-tauri/src/hardware.rs` — MemTotal/Available, CPU, GPU best-effort (`nvidia-smi` / `lspci` / DRM), home disk (`statvfs`), arch, notes |
| Command | `/home/davis/Documents/DreamCatcher/src-tauri/src/commands/hardware.rs` → `hardware_probe` (camelCase DTO) |
| Registration | `commands/mod.rs`, `lib.rs` `generate_handler!` |
| TS domain | `/home/davis/Documents/DreamCatcher/src/domain/hardware/probe.ts` + `probe.test.ts` |
| UI | `OllamaSetupPanel` Hardware card with refresh; recommender prefers probe RAM/VRAM; `navigator.deviceMemory` only as fallback |

**Verify log (prior):** pass — cargo hardware tests (~10); npm hardware probe tests green.

### Slice 1 — Detect / install / ensure

| Area | Evidence |
|------|----------|
| Modules | `src-tauri/src/ollama/{mod,allowlist,detect,install,progress}.rs` |
| Commands | `commands/ollama.rs`: `ollama_detect`, `ollama_install_preview`, `ollama_install_start`, `ollama_install_cancel`, `ollama_ensure_running`, `ollama_append_log` (+ existing `ollama_health`) |
| Allowlist | Fixed URLs (`ollama-linux-{amd64,arm64}.tar.zst`), absolute tools (`/usr/bin/pkexec`, `tar`, `zstd`, `systemctl`, `/bin/bash`), binary candidates — FE never passes URL/shell |
| zstd | Optional closed `install_zstd` apt action in `deps.rs` when `/usr/bin/zstd` missing |
| Paths | Cache `~/.cache/DreamCatcher/ollama-install/`; log `~/.local/share/DreamCatcher/logs/ollama-setup.log` via `paths.rs` |
| TS | `src/domain/ollama/{types,installOllama,setupLog,setupProgress}.ts` + tests |
| UI | Review honesty, progress phases, Start Ollama; curl\|sh **advanced only** |

**Verify log (prior):** pass — closed allowlist + no app password field; npm ~484; cargo ollama ~12.

### Slice 2 — Models + UI polish

| Area | Evidence |
|------|----------|
| Catalog | `modelCatalog.ts` — VRAM or RAM−4 capacity, Speed/Balanced/Quality bands, disk warnings, coder deprioritize, writer “why” lines |
| Tests | `modelCatalog.test.ts`, `pullModel.test.ts` (`parsePullProgressLine`) |
| Pull UX | Real progress bar + Cancel (AbortController); status strip Online/Offline/Installing/Pulling |
| Homepage | Local model Online/Offline deep-link copy to Settings → AI |
| Panel | Install progress bar, band labels, honesty footer |

**Verify log (prior):** **fail** for clean overall ship — core implemented and unit tests green (~501 npm); blockers below remain.

### Slice 3 — Docs

| Doc | Change |
|-----|--------|
| `README.md` | Settings → AI primary; PolicyKit; paths; cloud optional; manual secondary |
| `docs/architecture/linux_mint_specifics.md` | On-demand install, not embedded, not Dependency Gate; smoke step |
| `docs/TRACKER.md` | Post-v0.1 slices 0–3 checked; 2026-07-27 changelog |
| `docs/plans/ollama-local-setup-impl.md` | Status **Shipped (slices 0–3)** + reality checklist |

**Skipped (by design):** soft Ollama Dependency Gate; ROCm addon; Windows/macOS install automation.

---

## 3. Locked product decisions (honored)

1. Engine = **Ollama only** (not LM Studio for v1).  
2. **Linux first** — AppImage + `.deb` packaging path; **do not** embed Ollama in the package.  
3. Audience = **writing / creative / speed** — not coding models (catalog deprioritizes coder tags).  
4. Password = system **PolicyKit via pkexec only** — never collect/store/pipe sudo in an app field.  
5. **Closed allowlist in Rust** — URLs, paths, elevated steps; FE never supplies shell strings.  
6. **Up-front always** — what installs, where, approx size, password note, cancel behavior (review + honesty footer).  
7. **Progress bars** for Ollama download + model pull; log `~/.local/share/DreamCatcher/logs/ollama-setup.log`.

---

## 4. Success criteria checklist

Legend: **Met** / **Partial** / **Unmet**. Evidence is file/path or prior verify note.

| # | Criterion | Status | Evidence |
|---|-----------|--------|----------|
| 1 | No Ollama: Settings → Install → system password → Online, no terminal | **Partial** | Pipeline implemented (`ollama_install_*`, single pkexec helper in `install.rs`). Live Mint smoke on package **built after slices** not recorded as run. |
| 2 | Hardware card: real RAM + GPU name when detectable | **Met** | `hardware.rs` + panel Hardware card; unit tests in `hardware.rs` / `probe.test.ts`. |
| 3 | Recommendations writing-oriented and capacity-sized | **Met** | `recommendModelsForHardware` + `modelCatalog.test.ts` (VRAM/RAM−4, bands, disk, no coder first). |
| 4 | Progress bars: tarball download + model pull | **Met** | `ollama-setup-progress` + panel bars; `parsePullProgressLine` tests. |
| 5 | Password only via PolicyKit; logs never contain secrets | **Met** (design) | No password field in UI; pkexec only. Log is path/status lines (`append_ollama_setup_log`). Live log audit still part of manual smoke. |
| 6 | Works from AppImage and `.deb` on Mint-class Linux | **Unmet** | Packages exist under `AppImage/` (`DreamCatcher_0.1.0_amd64.AppImage`, `.deb`) but **post-slice rebuild + E2E not confirmed** (TRACKER / impl plan note). |
| 7 | Write streams from pulled local model end-to-end | **Unmet** | Write path exists separately; **not** smoke-verified against newly installed Ollama + small pull in this workstream. |
| 8 | Tests: recommender + allowlist/preview unit coverage | **Met** | TS: modelCatalog, pullModel, installOllama, probe. Rust: allowlist, detect, install unit tests. Prior: npm 501; cargo hardware/ollama pass. |
| 9 | Closed allowlist: FE never supplies shell/URL for install | **Met** | `allowlist.rs` constants; `installOllama.ts` invokes commands with no URL/path args. |
| 10 | Log path: `~/.local/share/DreamCatcher/logs/ollama-setup.log` | **Met** | `paths.rs` `ollama_setup_log_path()`; panel honesty footer. |
| 11 | Docs match behavior | **Met** | README, linux_mint_specifics, TRACKER, impl plan updated 2026-07-27. |

### Known gaps (status 2026-07-28)

| Gap | Severity | Detail |
|-----|----------|--------|
| Installed-tag false positives | **Fixed** | `isOllamaModelInstalled` — exact tag (+ `library/` / digest normalize); no sibling-size match |
| Review “password once” vs multi-elevate zstd | **Fixed** | UI + Rust preview notes: “one or more” PolicyKit prompts; zstd path calls out extra prompt |
| No live Mint Install→Write E2E | Ship blocker | Build host: no `ollama` on PATH, `:11434` down. Packages rebuilt; human PolicyKit path still required once. |

---

## 5. File inventory (spot-checked 2026-07-27)

### Rust (backend)

- `src-tauri/src/hardware.rs`
- `src-tauri/src/commands/hardware.rs`
- `src-tauri/src/ollama/mod.rs`
- `src-tauri/src/ollama/allowlist.rs`
- `src-tauri/src/ollama/detect.rs`
- `src-tauri/src/ollama/install.rs`
- `src-tauri/src/ollama/progress.rs`
- `src-tauri/src/commands/ollama.rs`
- `src-tauri/src/paths.rs` (cache + setup log)
- `src-tauri/src/deps.rs` (`install_zstd` allowlist)
- `src-tauri/src/lib.rs` + `commands/mod.rs` registration

### TypeScript (frontend domain + UI)

- `src/domain/hardware/probe.ts`, `probe.test.ts`
- `src/domain/ollama/types.ts`
- `src/domain/ollama/installOllama.ts`, `installOllama.test.ts`
- `src/domain/ollama/setupLog.ts`, `setupProgress.ts`
- `src/domain/ollama/modelCatalog.ts`, `modelCatalog.test.ts`
- `src/domain/ollama/pullModel.ts`, `pullModel.test.ts`
- `src/components/settings/OllamaSetupPanel.tsx` (wired from `SettingsModal.tsx`)
- `src/components/homepage/Homepage.tsx` (Online/Offline strip)
- `src/stores/ollamaStatusStore.ts` (existing health refresh)

### Docs

- `README.md` (Ollama section)
- `docs/architecture/linux_mint_specifics.md`
- `docs/TRACKER.md`
- `docs/plans/ollama-local-setup-impl.md`
- This report: `docs/plans/ollama-local-setup-report.md`

### Packages (present; rebuild freshness unknown for this feature)

- `AppImage/DreamCatcher_0.1.0_amd64.AppImage`
- `AppImage/DreamCatcher_0.1.0_amd64.deb`

---

## 6. Remaining work

### Must before claiming full ship

1. **Rebuild packages** after slices: `npm run tauri:build` (or project equivalent) so AppImage/`.deb` include Ollama setup commands and UI.  
2. **Manual Mint E2E smoke** (section 7) on a clean-ish host: Install → PolicyKit → Online → pull small model → Write streams.  
3. **Fix installed-tag match** to exact model id (or id + library prefix only when tags match fully), not `startsWith(baseName)`.  
4. **Align review password copy** with multi-elevate zstd path (default: “may ask more than once if extra tools are needed”).

### Nice / deferred (non-goals for v1 unless product reopens)

- Optional soft Dependency Gate for Ollama (explicitly skipped slice 3).  
- ROCm addon tarball opt-in.  
- Windows / macOS install automation.  
- Embedding Ollama or models in package.  
- CUDA/driver install automation.

---

## 7. Manual smoke steps (AppImage / `.deb`)

**Preconditions**

- Linux Mint / Ubuntu / Debian class host.  
- Fresh DreamCatcher AppImage **or** `.deb` built from tree that includes slices 0–3.  
- Prefer host **without** Ollama for full install path (or uninstall/stop Ollama first for re-test).  
- PolicyKit available (`/usr/bin/pkexec`).  
- Network for tarball + model pull.

### A. Package launch

1. Install/run AppImage **or** install `.deb` and launch DreamCatcher.  
2. Confirm Ollama is **not** bundled: Offline until install (Homepage “Local model · Offline” or Settings status).

### B. Settings → Install Ollama → password → Online

1. Open **Settings → AI** (Ollama one-stop / `OllamaSetupPanel`).  
2. Confirm **Hardware** card shows real RAM/CPU/arch (not only a vague browser guess). GPU name when tools available.  
3. Click **Install Ollama**.  
4. **Review** screen: steps, cache path, install root, approx size, cancel rules, password note.  
5. Continue → tarball **download progress** (cancel should work here).  
6. PolicyKit dialog → enter system password (**app must not** show its own password field).  
7. After elevate: detect/ensure → status **Online** (or use **Start Ollama** / **Recheck** if installed but offline).  
8. Optional: if `zstd` was missing, note whether a **second** PolicyKit prompt appeared; copy should not claim “once only” without that caveat.

### C. Pull small model

1. With Online, pick a **Speed** band model (e.g. `llama3.2:1b` or `3b`).  
2. Download → **pull progress bar** with percent/status; Cancel aborts cleanly.  
3. After success: model listed; default model set if panel does so; “installed” only for the **exact** id pulled (after fix).  
4. Confirm log exists: `~/.local/share/DreamCatcher/logs/ollama-setup.log` — no password material.

### D. Write streams

1. Open or create a project; open **Write** (Auto / normal Write tool).  
2. Ensure Settings AI points at local Ollama + the pulled model.  
3. Run Write → tokens **stream** into a History card (not hang / empty failure).  
4. Homepage shows **Local model · Online** (model count optional).

### E. Negative / edge checks (recommended)

| Check | Expected |
|-------|----------|
| Cancel during tarball download | Stops; no half-elevated install; honest message |
| Cancel during pkexec | Button disabled / “cannot cancel mid-elevate” |
| Auth cancel on PolicyKit | Friendly `auth_cancelled`, no crash |
| Advanced curl\|sh | Hidden under Advanced only — not primary CTA |
| AppImage without pkexec | Clear `canElevate` / missing_pkexec messaging |

### F. Smoke result template (paste into TRACKER or PR)

```text
Host: <Mint version / arch>
Package: AppImage | .deb  build: <date or git sha>
Install: pass | fail  notes:
Online: pass | fail
Pull model: <id>  progress bar: yes | no
Write stream: pass | fail
Log secrets: none found | issue
Installed-tag accuracy: ok | false positive
Password prompts: 1 | 2+ (zstd?)
```

---

## 8. Verify summary (prior slice audits)

| Slice | Result | Notes |
|-------|--------|-------|
| 0 Hardware | **pass** | Real probe UI; deviceMemory fallback only for recs |
| 1 Detect/install | **pass** | Allowlist + pkexec; no FE shell; progress + honesty |
| 2 Models/UI | **fail** (clean ship) | Core code + tests OK; installed-tag, password copy, no live E2E |
| 3 Docs | **pass** (implementation) | Docs match Settings-primary path; E2E still open |

---

## 9. Conclusion

Slices **0–3 are implemented and documented**. Writers on Linux can be guided through Ollama install and model pull from **Settings → AI** without terminal-first UX, under locked security/packaging constraints.

**Not yet full product sign-off:** rebuild + Mint AppImage/`.deb` E2E (Install → Online → pull → Write), plus fix installed-tag false positives and password-once honesty when zstd apt may add an elevate.

**2026-07-28 follow-up done:** UX honesty fixes + `npm run tauri:build` → packages under `AppImage/`. Automated smoke green. **Your action:** run section 7 steps B–D with PolicyKit when ready (Install → pull → Write).
