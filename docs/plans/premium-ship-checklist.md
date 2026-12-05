# Premium ship checklist (manual gates)

**Purpose:** Human-run release gates for DreamCatcher on **Linux Mint** (primary target).  
**Audience:** Maintainer / release owner before calling a build “shippable.”  
**Policy:** Every box below starts **unchecked**. Mark a gate complete **only** with real evidence (date, build artifact, machine notes). Agents and automated marathons **must not** check these off without that evidence.

| Meta | Value |
|------|--------|
| Related plan | [`premium-polish-marathon.md`](./premium-polish-marathon.md) |
| Automated / code gates | [`../architecture/release_gate_v0.1.md`](../architecture/release_gate_v0.1.md) |
| Mint / packaging | [`../architecture/linux_mint_specifics.md`](../architecture/linux_mint_specifics.md) |
| Module manual lists | [`../architecture/testing_plan.md`](../architecture/testing_plan.md) |
| Secrets rule | Never store API keys in SQLite, `.zip`, or localStorage dumps |

**Evidence template** (copy under any checked item when you complete it):

```text
Date:
Build: (git SHA / version / .deb or AppImage path)
Machine: (Mint version, GPU, Wayland/X11)
Notes:
```

---

## 1. Module 9 full flow

End-to-end writer path on a real Mint desktop with a running AI path (local Ollama and/or cloud key as available). Prefer **local Ollama** for offline honesty checks.

### 1.1 Core click-through

- [ ] **New** — Create a new project from Homepage; editor opens with expected shell (sidebars, toolbar, status).
- [ ] **Bible** — Add at least one character (and optional world/plot entry); confirm chiclets / context appear for Write.
- [ ] **Write** — Run Write (Auto or equivalent); History card appears; Insert / Keep / Discard behave; no silent manuscript overwrite.
- [ ] **Rewrite** — Select prose → Rewrite (e.g. Show not Tell or custom); proposal → apply only via trust path (History / confirm); selection updates correctly.
- [ ] **Describe** — Selection → Describe (Spark); insert works; Escape dismisses floating UI.
- [ ] **Draft** — Scenes / Draft: generate or attach a scene / full chapter path as implemented; output lands in History or Draft without silent Bible/manuscript clobber.
- [ ] **Export `.zip`** — Settings → Data (or palette) → export project; file written successfully.
- [ ] **Import `.zip`** — Import the archive into a clean or secondary slot; project restores (docs, Bible, History as designed).
- [ ] **No secrets in export** — Inspect or rely on `assertNoSecrets` / unit coverage; confirm UI copy states keys are excluded; file does not contain API keys.

### 1.2 Shell / polish (same session)

- [ ] Toasts appear for export/import and major AI outcomes (success and failure).
- [ ] **Ctrl+K** (or Cmd+K) command palette opens and can reach Export / Import / key settings.
- [ ] Offline / AI-ready badge honesty: local mode not “ready” when Ollama is offline and no cloud key is configured.
- [ ] Theme change from Settings still applies globally after the flow.

### 1.3 Trust smoke (do not skip)

- [ ] Analyze (if used): review-apply only — no silent Bible apply.
- [ ] Continuity: advisory only — no History **Replace** on manuscript.
- [ ] World Map (if used): **auto-apply + Undo** remains the default (intentional product behavior).

---

## 2. Mint install smoke

Run on a **Linux Mint** desktop (Cinnamon preferred). Agent/CI hosts without WebKit/dbus do **not** satisfy this section.

### 2.1 Package artifacts

- [ ] `npm run tauri:build` (or release pipeline) produces **`.deb`** and **AppImage** under `src-tauri/target/release/bundle/` (or copied `AppImage/` drop folder).
- [ ] Artifacts match expected name/version for this release.

### 2.2 AppImage launch

- [ ] Launch AppImage from file manager or terminal; window title **DreamCatcher**; no browser chrome / URL bar.
- [ ] System window controls (min / max / close) work on Cinnamon.
- [ ] If launch aborts with GBM/EGL errors, see **§4 WebKit / DMA-BUF** before failing the gate.

### 2.3 `.deb` install + menu

- [ ] Install `.deb` (`apt` / double-click); app appears in Mint menu (Office/Education category as packaged).
- [ ] Launch **DreamCatcher** from the menu; same shell as AppImage path.

### 2.4 Restart survival

- [ ] Create a project, type distinctive manuscript text, optionally add Bible data.
- [ ] Quit the app completely.
- [ ] Relaunch (same install path); project list and content **survive** restart.

### 2.5 Quit — no orphans

- [ ] Quit via **File → Quit** (not only window manager kill).
- [ ] No leftover `dreamcatcher` / WebView helper processes (`ps`, System Monitor).
- [ ] Optional: confirm no unexpected high-CPU leftovers after ~30s.

### 2.6 Optional AI path on installed build

- [ ] With Ollama + model (in-app setup or preinstalled): Write → Auto streams a History card.
- [ ] PolicyKit Ollama install path (if exercised): honesty copy → `pkexec` → Online; **no in-app sudo password field**.

**Full Install → Online → pull → Write gate:** use **§5 Ollama Mint E2E** (do not check that section from this optional bullet alone).

---

## 3. Performance notes (spot-checks)

Goals are **product targets**, not automated CI thresholds. Record actual numbers in the evidence template when checking a box.

### 3.1 Cold start

- [ ] **Cold start goal:** UI interactive **&lt; 2s** on typical Mint hardware after launch (window usable: homepage or editor chrome responsive).
- [ ] Exclude model load / first Ollama pull from this measurement (engine download and first token are separate).
- [ ] Note hardware (CPU/RAM/disk) and whether AppImage vs `.deb` was used.

### 3.2 Large project

- [ ] **50k-word spot-check:** open or import a ~50k-word manuscript (or equivalent large project).
- [ ] Editor remains usable: scroll, type, word count, sidebar toggle without multi-second freezes on every keystroke.
- [ ] Write / History / Export still complete without crash (timeouts may be longer; note them).
- [ ] Optional: export `.zip` of the large project and re-import once.

### 3.3 Recording tips

```text
Cold start (s):
Method: (stopwatch from process start → first interactive paint)
50k source: (file / generated)
Notes (jank, memory, GPU):
```

---

## 4. WebKit / DMA-BUF (`WEBKIT_DISABLE_DMABUF_RENDERER`)

Some NVIDIA proprietary / hybrid GPU setups crash WebKitGTK at launch with:

```text
Could not create GBM EGL display: EGL_NOT_INITIALIZED. Aborting...
```

**App default:** `src-tauri/src/main.rs` sets `WEBKIT_DISABLE_DMABUF_RENDERER=1` before the WebView starts **only if unset**. After a normal rebuild, most users need no env var.

**Full write-up (canonical):** [`../architecture/linux_mint_specifics.md`](../architecture/linux_mint_specifics.md) — section *WebKit / NVIDIA / hybrid GPU crash (AppImage)*.

### Manual gates

- [ ] On a clean launch of the **release** AppImage/`.deb`, app starts without GBM/EGL abort on the ship machine.
- [ ] If a machine still fails, document override used:

```bash
WEBKIT_DISABLE_DMABUF_RENDERER=1 ./DreamCatcher_*_amd64.AppImage
# force DMA-BUF back on (may crash again):
WEBKIT_DISABLE_DMABUF_RENDERER=0 ./DreamCatcher_*_amd64.AppImage
```

- [ ] Do **not** treat optional GStreamer `appsink not found` messages as a launch blocker (non-fatal for UI; install `gstreamer1.0-plugins-good` only if media features need it).

---

## 5. Ollama Mint E2E (Install → PolicyKit → Online → pull → Write)

**Purpose:** Human-only gate for the in-app local AI path on **Linux Mint** (or Ubuntu/Debian-class).  
**Policy:** Every box starts **unchecked**. Agents and automated marathons **must not** mark this section complete without real PolicyKit evidence on a desktop host. CI / agent hosts without `pkexec`, Ollama binary, or a live `:11434` **do not** satisfy this gate.

| Related | Path |
|---------|------|
| Product path | Settings → AI → **Ollama one-stop** (`OllamaSetupPanel`) |
| Extended negatives | [`ollama-local-setup-report.md`](./ollama-local-setup-report.md) §7 |
| Mint packaging notes | [`../architecture/linux_mint_specifics.md`](../architecture/linux_mint_specifics.md) |
| Setup log | `~/.local/share/DreamCatcher/logs/ollama-setup.log` |
| Model store (engine default) | `~/.ollama/` (not relocated by DreamCatcher) |

### 5.1 Code regression lock (automated — not a substitute for live E2E)

These are **unit-test / code review** locks that keep catalog honesty; they do **not** check off §§5.3–5.7.

| Lock | Requirement | Where |
|------|-------------|--------|
| Exact installed-tag match | `isOllamaModelInstalled` uses **normalized equality** (and bare ↔ `:latest` only). **Must not** use `startsWith(baseName)` / family-prefix match that would mark `llama3.2:3b` installed when only `llama3.2:1b` is present. | `src/domain/ollama/modelCatalog.ts` |
| Unit coverage | Sibling-size false positives, `library/` + digest normalize, bare↔`:latest`, empty wanted, no family-prefix | `src/domain/ollama/modelCatalog.test.ts` |
| No in-app sudo password | Elevation only via system **PolicyKit** (`pkexec`). No new password fields for sudo. | UI + Rust allowlist install path |

**Automated confirm (run on release commit):**

```bash
npx vitest run src/domain/ollama/modelCatalog.test.ts
# or full suite:
npm test
```

### 5.2 Preconditions

- [ ] Linux Mint desktop (Cinnamon preferred); PolicyKit present (`/usr/bin/pkexec`).
- [ ] Release **AppImage** or **`.deb`** built from the candidate SHA (Ollama is **not** bundled in the package).
- [ ] Prefer a host **without** Ollama for the full install path (or stop/uninstall Ollama first for a re-test).
- [ ] Network available for official tarball download + model pull.
- [ ] Optional cloud key **not required** for this gate (local-only path).

### 5.3 Install Ollama (honesty → download)

- [ ] Open **Settings → AI** → Ollama one-stop setup.
- [ ] Hardware card shows real probe data (RAM/CPU/arch; GPU when tools available) — not only a vague browser guess when probe succeeds.
- [ ] **Install Ollama** → **Review** shows steps, cache path, install root, approx size, cancel rules, and password honesty (system dialog; DreamCatcher never receives/stores the password).
- [ ] Continue → tarball **download progress** visible; cancel during download works (no half-elevated install).
- [ ] **No in-app sudo / password text field** at any step.

### 5.4 PolicyKit elevate → Online

- [ ] System **PolicyKit** dialog appears for elevate; enter system password there only.
- [ ] After elevate: detect/ensure → status **Online** (or **Start Ollama** / **Recheck** if installed but offline).
- [ ] Record **password prompts count** (see evidence template): typically **1**; **2+** possible if optional tools (e.g. `zstd`) need apt — UI copy must not falsely claim “once only” without that caveat.
- [ ] Auth cancel on PolicyKit: friendly error / no crash (if exercised).

### 5.5 Pull small writing model

- [ ] With Online, pull a **Speed**-band model (e.g. `llama3.2:1b` or `llama3.2:3b`).
- [ ] Pull **progress bar** shows percent/status; Cancel aborts cleanly when exercised.
- [ ] After success: pulled id listed as installed.
- [ ] **Installed-tag accuracy:** only the **exact** catalog id pulled shows as installed — pulling `llama3.2:1b` must **not** mark `llama3.2:3b` (or other siblings) installed. Matches `isOllamaModelInstalled` exact-tag policy.
- [ ] Setup log exists at path above; **no password / secret material** in the log.

### 5.6 Write stream

- [ ] Open or create a project; Settings AI on **local** Ollama + the pulled model.
- [ ] **Write** (Auto or equivalent) → tokens **stream** into a **History** card (Intent → Propose → History; no silent manuscript overwrite).
- [ ] Homepage / status reflects local ready (e.g. Local model · Online) when Ollama is up with a model.
- [ ] With Ollama stopped and **no** cloud key: local mode is **not** AI-ready (`canUseAi` honesty).

### 5.7 Recommended negatives (optional but strong ship signal)

| Check | Expected | Result |
|-------|----------|--------|
| Cancel during tarball download | Stops; honest message; no half-elevated install | ☐ |
| Cancel mid-elevate | Cannot cancel / disabled mid-`pkexec` messaging | ☐ |
| PolicyKit auth cancel | Friendly `auth_cancelled` (or equivalent); no crash | ☐ |
| Advanced curl\|sh | Advanced-only — not primary CTA | ☐ |
| Missing `pkexec` | Clear cannot-elevate / missing PolicyKit messaging | ☐ |

### 5.8 Evidence template (required when checking any §5 box)

Copy and fill under this section or in the release PR / TRACKER note. **Do not** check §5 sign-off without this (or equivalent) evidence.

```text
=== Ollama Mint E2E evidence ===
Date:
Host: (Mint version, arch, GPU if any, Wayland/X11)
Package: AppImage | .deb
Package path:
Package sha / git SHA / version:
Build date:

--- Flow ---
Install (honesty + download): pass | fail | skip
  notes:
PolicyKit elevate: pass | fail | skip
  password prompts count: 1 | 2+ (reason, e.g. zstd apt)
  in-app password field seen: no | YES (fail)
Online / Start Ollama: pass | fail | skip
Pull model id:
  progress bar: yes | no
  installed-tag accuracy: ok | false positive (detail)
Write stream → History card: pass | fail | skip
Log path checked: ~/.local/share/DreamCatcher/logs/ollama-setup.log
  log secrets: none found | issue (detail)
canUseAi local offline honesty (optional): pass | skip

--- Verdict ---
Overall: pass | fail | partial
Tester:
```

**Honest residual (bootstrap / agent hosts):** Full live Install→Write E2E remains **open** until a human runs this section on Mint with PolicyKit. Automated `isOllamaModelInstalled` tests and package builds do **not** close this gate.

---

## 6. Automated prerequisites (not a substitute for manual boxes)

These support ship confidence but **do not** check off §§1–5.

| Check | How | Ship note |
|-------|-----|-----------|
| Unit / component suite | `npm test` | Must be green on the release commit |
| Ollama installed-tag match | `npx vitest run src/domain/ollama/modelCatalog.test.ts` | Exact tag only; no family `startsWith` |
| Frontend production build | `npm run build` | Required before package |
| `.zip` no secrets | unit + `assertNoSecrets` | Complements manual import inspection |
| Bundle targets | `tauri.conf.json` → `deb` + `appimage` | Still run Mint smoke on real packages |

---

## 7. Explicit non-goals for this checklist

Do **not** block ship on, or expand scope into:

- Plugin marketplace  
- Local Visualize  
- Cloud collab  
- Silent Import → Bible  
- In-app sudo password UI  

Optional cloud/Grok Visualize remains **optional** if no key is available; document skip with reason rather than false-pass.

---

## 8. Sign-off

| Role | Name | Date | Build / SHA | Result |
|------|------|------|-------------|--------|
| Manual E2E (Module 9) | | | | ☐ Pass / ☐ Fail / ☐ Partial |
| Mint install smoke | | | | ☐ Pass / ☐ Fail / ☐ Partial |
| Ollama Mint E2E (§5) | | | | ☐ Pass / ☐ Fail / ☐ Partial / ☐ Not run |
| Perf spot-check | | | | ☐ Pass / ☐ Fail / ☐ Partial |
| WebKit/DMA-BUF note reviewed | | | | ☐ Pass / ☐ N/A |

**Honest residual:** leave unchecked anything not run on real Mint hardware. Partial is preferred over a green box without evidence. **Never** mark Ollama PolicyKit E2E or Module 9 pass without the evidence template (or equivalent notes) filled in.
