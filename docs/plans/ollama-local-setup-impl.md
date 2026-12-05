# Ollama local setup — implementation plan

**Status:** **Shipped (slices 0–3)** — 2026-07-27  
**Brief of record:** [ollama-local-setup-workspace.md](./ollama-local-setup-workspace.md)  
**Gold elevation:** `src-tauri/src/deps.rs` + [dependency_gate.md](../architecture/dependency_gate.md)  
**Progress gold:** `src-tauri/src/stt/models.rs` (`download_file` + emit)

### Shipped summary (reality check)

| Slice | What landed |
|-------|-------------|
| 0 | `hardware_probe` + `src/domain/hardware/probe.ts`; panel hardware card |
| 1 | Rust `ollama/*` + `commands/ollama.rs`: detect, preview, tarball download, single pkexec helper, cancel download, ensure running, `ollama-setup.log` |
| 2 | Writing catalog + `recommendModelsForHardware(profile)`; pull progress bar + Abort; post-pull default model |
| 3 | README, `linux_mint_specifics.md`, TRACKER; Ollama remains **outside** Dependency Gate (no soft boot check) |

**UI entry:** Settings → AI → `OllamaSetupPanel` (Install / Recheck / Start Ollama; review honesty; progress; Speed/Balanced/Quality pulls).  
**Secondary only:** Advanced → open ollama.com / copy `curl | sh`.  
**Not shipped:** ROCm addon, Windows/macOS install automation, embedding Ollama in package, blocking Dependency Gate requirement.  
**Packages:** AppImage/`.deb` rebuild is separate; re-run `npm run tauri:build` before Mint E2E of install path.

Locked decisions are not reopened. Sections below remain the design/checklist record.

---

## 1. Goals (v1)

Writers on Linux Mint/Ubuntu/Debian open **Settings → AI & Models** and can:

1. See real hardware (RAM/GPU/disk/arch from host, not browser).
2. Install Ollama via allowlisted tarball + single PolicyKit elevate (no terminal, no curl|sh primary).
3. Start/detect Ollama and see Online/Offline with models.
4. Get writing-first model recommendations sized to capacity.
5. Pull a model with a real progress bar; set it as default.
6. Always see: what installs, where, approx size, password note, cancel behavior.

Log file: `~/.local/share/DreamCatcher/logs/ollama-setup.log`.

---

## 2. Command list (Tauri)

Register all in `src-tauri/src/lib.rs` `generate_handler!` (same style as `deps_*` / `stt_*`). Thin wrappers in `commands/ollama.rs`; logic in `ollama/*.rs` modules.

| Command | Side effects | Returns | Notes |
|---------|--------------|---------|-------|
| `hardware_probe` | none (reads `/proc`, optional `nvidia-smi`/`lspci`) | `HardwareProfile` | Best-effort; never invents numbers |
| `ollama_detect` | none (path probes + optional HTTP `:11434`) | `OllamaDetectResult` | Binary, version, unit state, HTTP, models |
| `ollama_install_preview` | none | `OllamaInstallPreview` | Steps, sizes, paths, password notes |
| `ollama_install_start` | download + single pkexec helper | `OllamaInstallOutcome` | Emits `ollama-setup-progress`; needs `AppHandle` |
| `ollama_install_cancel` | sets cancel flag for in-flight download | `{ ok, code, message }` | No-op after elevate has started |
| `ollama_ensure_running` | `systemctl start` via pkexec, or user `ollama serve` fallback | `OllamaEnsureOutcome` | Prefer systemd if unit present |
| `ollama_append_log` | appends lines | log path string | Mirror `deps_append_log`; trim ~256 KB |

**Keep** existing `ollama_health` (HTTP only) for store refresh; `ollama_detect` is richer and supersedes it for the setup panel.

### Absolute tool paths (closed; never from FE)

```text
/usr/bin/pkexec
/usr/bin/systemctl
/usr/bin/tar
/usr/bin/zstd          # optional probe; may use tar --use-compress-program
/usr/bin/which         # avoid; use Path::is_file on candidates
```

Binary search candidates for detect: `/usr/local/bin/ollama`, `/usr/bin/ollama`, `$PATH` only as last resort via fixed candidate list in Rust (not FE shell).

---

## 3. DTO shapes

Serde: `rename_all = "camelCase"` everywhere (match deps/STT).

### HardwareProfile

```ts
type HardwareProfile = {
  ramTotalBytes: number;
  ramAvailableBytes: number;
  cpuCores: number;
  cpuModel: string | null;
  gpus: Array<{
    name: string;
    vendor: "nvidia" | "amd" | "intel" | "other";
    vramBytes: number | null; // null if unknown
  }>;
  diskHomeFreeBytes: number;
  diskHomeTotalBytes: number | null;
  arch: "amd64" | "arm64" | "other";
  notes: string[]; // e.g. "nvidia-smi not found"
};
```

Sources (Rust only):

| Field | Source |
|-------|--------|
| RAM | `/proc/meminfo` `MemTotal` / `MemAvailable` |
| CPU | `/proc/cpuinfo` model name + `available_parallelism` |
| GPU | `nvidia-smi --query-gpu=name,memory.total --format=csv,noheader,nounits` if present; else `/sys/class/drm` + `lspci` name/vendor best-effort (VRAM often null) |
| Disk | `statvfs` on home (`dirs::home_dir`) |
| Arch | `std::env::consts::ARCH` → map `x86_64`→amd64, `aarch64`→arm64 |

### OllamaDetectResult

```ts
type OllamaDetectResult = {
  binaryPath: string | null;
  version: string | null;
  systemdUnit: "active" | "inactive" | "failed" | "not_found" | "unknown";
  httpUp: boolean;
  baseUrl: string; // default http://127.0.0.1:11434
  models: string[];
  canElevate: boolean; // pkexec present
  archSupported: boolean; // amd64|arm64
};
```

### OllamaInstallPreview

```ts
type OllamaInstallPreview = {
  arch: "amd64" | "arm64";
  tarballUrl: string;           // from allowlist only
  approxTarballBytes: number;   // static estimate (update if known)
  cacheDir: string;             // ~/.cache/DreamCatcher/ollama-install/
  installRootDisplay: string;   // e.g. /usr
  steps: string[];              // human lines for review UI
  commandDisplay: string;       // exact elevated helper invocation(s)
  requiresAdmin: true;
  notes: string[];              // password honesty + cancel behavior
  missingTools: string[];       // e.g. ["zstd"] if needed and absent
};
```

### Progress event: `ollama-setup-progress`

```ts
type OllamaSetupProgressEvent = {
  phase:
    | "preparing"
    | "downloading"
    | "verifying"
    | "authorizing"
    | "installing"
    | "starting"
    | "complete"
    | "failed"
    | "cancelled";
  message: string;
  bytesReceived?: number;
  bytesTotal?: number; // 0 = indeterminate
  percent?: number;    // 0–100 when known
};
```

### OllamaInstallOutcome / OllamaEnsureOutcome

Mirror deps:

```ts
type OllamaInstallOutcome = {
  ok: boolean;
  code:
    | "ok"
    | "auth_cancelled"
    | "network"
    | "unsupported_arch"
    | "missing_pkexec"
    | "missing_tar"
    | "missing_zstd"
    | "download_failed"
    | "cancelled"
    | "extract_failed"
    | "unit_failed"
    | "verify_failed"
    | "spawn_failed"
    | "already_installed" // soft ok / short-circuit
    | "busy";             // install already running
  message: string;
};
```

Classify auth like deps: exit 126/127 and cancel text → `auth_cancelled`.

---

## 4. Install pipeline (closed allowlist)

### 4.1 Allowlisted URLs (Rust constants only)

| Arch | URL |
|------|-----|
| amd64 | `https://ollama.com/download/ollama-linux-amd64.tar.zst` |
| arm64 | `https://ollama.com/download/ollama-linux-arm64.tar.zst` |

Reject any other URL. FE never passes URL or path strings used for install.

Optional (defer v1 if messy): AMD ROCm addon tarball only when AMD GPU detected **and** user opts in on preview — not required for success criteria.

### 4.2 Cache / paths

| Role | Path |
|------|------|
| Download cache | `~/.cache/DreamCatcher/ollama-install/` |
| Partial file | `…/ollama-linux-{arch}.tar.zst.partial` → rename on complete |
| Setup log | `~/.local/share/DreamCatcher/logs/ollama-setup.log` |
| System binary (post-install) | typically `/usr/bin/ollama` or `/usr/local/bin/ollama` (verify after extract) |
| Models (Ollama default) | `~/.ollama/models` (document only; do not relocate in v1) |

Add `paths::ollama_install_cache_dir()`, `ollama_setup_log_path()`, `append_ollama_setup_log()` (reuse `append_log_file` / `LOG_MAX_BYTES` pattern in `paths.rs`).

### 4.3 Steps (ordered)

1. **Preview** (`ollama_install_preview`): resolve arch; if `other` → error; list steps, size estimate, cache path, install root, password note, cancel = “safe until elevate”.
2. **Download** (user scope, no pkexec):
   - `ureq` GET allowlisted URL (mirror STT: Content-Length, 64 KiB chunks, `.partial` → rename).
   - Emit `ollama-setup-progress` phase `downloading` with bytes.
   - Honor cancel flag between chunks; delete partial on cancel.
3. **Tool check**: `/usr/bin/tar` required. If zstd decompressor missing, either:
   - Prefer: detect and run existing deps allowlist path to install `zstd` (new action id `install_zstd` **only if** product accepts one extra apt action — otherwise),
   - Or: return clear `missing_zstd` with copyable fix; do not run curl|sh.
   - **Decision for implement:** add optional privileged action only if zstd missing **and** debian_family + pkexec; else fail with honest message. Keep allowlist closed (`install_zstd` → package `zstd`).
4. **Single elevated helper** (one pkexec password when possible):
   - Prefer invoke a small **allowlisted root script** written to cache by the app **only if** contents are fixed from Rust (not FE), then:
     ```text
     /usr/bin/pkexec /bin/bash /path/to/allowlisted-helper.sh
     ```
   - **Harder product rule:** frontend never supplies shell strings. Helper file must be generated from a **static template in Rust** (embedded string), written under `~/.cache/DreamCatcher/ollama-install/install-helper.sh` with fixed mode, paths only from Rust constants + resolved tarball absolute path.
   - Helper does: extract tarball into `/usr` (or official layout: binary + lib), ensure `ollama` system user if required by current official layout, install systemd unit if present in tarball / write unit from embedded template matching official service, `systemctl daemon-reload`, `systemctl enable --now ollama`.
   - Use absolute `/usr/bin/tar`, `/usr/bin/systemctl` inside helper.
   - **Do not** use two separate pkexec apt-style steps for the core Ollama install (contrast deps audio).
5. **Verify**: binary exists; `ollama_ensure_running` or unit active; HTTP GET `/api/tags` succeeds.
6. **Outcome**: success/failure codes; FE appends summary lines to setup log.

### 4.4 Cancel rules

| Phase | Cancel |
|-------|--------|
| downloading | yes — abort loop, remove partial |
| authorizing / installing (pkexec running) | no — show “cannot cancel mid-elevate”; button disabled |
| after complete | n/a |

### 4.5 Ensure running

1. If unit exists: `/usr/bin/pkexec /usr/bin/systemctl start ollama` (or `enable --now` if never enabled).
2. Else if binary present: spawn user-level `ollama serve` detached (no shell; `Command::new(binary).arg("serve")` with null stdio, kill-on-drop false) — document that user-session serve may not survive logout.
3. Poll HTTP up to ~15s; return outcome.

---

## 5. Writing-first recommender rules

Keep catalog in `src/domain/ollama/modelCatalog.ts`; pure TS + unit tests.

### Capacity

```
capacityGb =
  if any gpu.vramBytes known: max(vram) / 1GiB
  else: (ramTotalBytes / 1GiB) - 4   // headroom for OS + app
capacityGb = max(capacityGb, 1)
```

Disk gate: if model approx size > `diskHomeFreeBytes - 2GiB` → exclude or mark “needs more disk”.

### Bands (UI labels)

| Band | Tier field | Writer one-liner pattern |
|------|------------|--------------------------|
| Speed | `light` | Fast brainstorms & short rewrites |
| Balanced writing | `balanced` | Day-to-day prose & chapters |
| Higher quality | `quality` / `heavy` | Better long-form when capacity allows |

### Ranking

1. Deprioritize / exclude coding-oriented ids (`codellama`, `deepseek-coder`, `codegemma`, `starcoder`, etc.) — catalog should not list them.
2. Prefer candidates with `ramGbMin <= capacityGb + 2` (existing soft band).
3. Pick order: one Speed, one Balanced, one Quality when capacity allows; fill gaps with next-best writing models.
4. Headline uses **probe** RAM/VRAM, never `navigator.deviceMemory` as primary (fallback only if probe fails: show “Hardware probe unavailable” + conservative light recs).

### Example candidates (verify tags at implement time on ollama.com)

- Speed: `llama3.2:3b`, `phi3:mini`, `llama3.2:1b`
- Balanced: `llama3.1:8b`, `mistral:7b`, `gemma2:9b`
- Quality: `qwen2.5:14b`; larger only if capacity allows

After successful pull: `setOllamaModel(id)` + `ollamaStatusStore.refresh()`.

---

## 6. Slices & file touch list

### Slice 0 — Hardware probe (vertical)

**Rust**

- New: `src-tauri/src/hardware.rs` (probe pure logic)
- New: `src-tauri/src/commands/hardware.rs` → `hardware_probe`
- Edit: `src-tauri/src/commands/mod.rs`, `src-tauri/src/lib.rs` (mod + handler)

**TS**

- New: `src/domain/hardware/probe.ts` (`invoke("hardware_probe")` + types)
- Optional test: pure mappers if any TS formatting helpers

**UI**

- Edit: `OllamaSetupPanel.tsx` — Hardware card from probe + Refresh; remove `estimateRamGb()` as primary display

**Done when:** panel shows real RAM GB and GPU name (or explicit “unknown”) on Mint.

---

### Slice 1 — Detect + install + ensure (core)

**Rust**

- New: `src-tauri/src/ollama/mod.rs` (detect, preview, install, ensure, allowlist, progress, cancel state)
- New: `src-tauri/src/ollama/allowlist.rs` — URLs, arch map, approx sizes
- New: `src-tauri/src/ollama/install.rs` — download + pkexec helper + verify
- New: `src-tauri/src/ollama/detect.rs`
- New: `src-tauri/src/commands/ollama.rs` — all `ollama_*` commands
- Edit: `src-tauri/src/paths.rs` — cache dir, setup log, append helper
- Edit: `src-tauri/src/commands/mod.rs`, `lib.rs`
- Optional: `src-tauri/src/deps.rs` — only if adding closed `install_zstd` action (preview/packages); keep FE from inventing package names

**TS**

- Rewrite: `src/domain/ollama/installOllama.ts` — invoke preview/start/cancel/ensure/detect; drop curl|sh as primary (keep optional “open download page” secondary link only)
- New: `src/domain/ollama/types.ts` — DTOs shared with panel
- New: `src/domain/ollama/setupLog.ts` — `ollama_append_log` wrapper
- New: progress listener helper (listen `ollama-setup-progress`)

**UI**

- Edit: `OllamaSetupPanel.tsx` — status strip, Install review (DependencyGate-style honesty), progress bar, Start Ollama, Details log expander
- Touch only if needed: Settings AiTab mount (already hosts panel)

**Tests (Rust)**

- Allowlist URL resolution by arch
- Preview notes non-empty; unsupported arch error
- Outcome code classification helpers unit-tested where pure

**Done when:** no-Ollama machine: Review → password → Online without terminal.

---

### Slice 2 — Models + recommender + pull UI

**TS**

- Edit: `src/domain/ollama/modelCatalog.ts` — `recommendModelsForHardware(profile | {capacityGb, diskFreeBytes})`; deprecate browser RAM as primary
- Edit: `src/domain/ollama/pullModel.ts` — keep streaming; optional small pure parse helper for tests
- Edit: `pullModel.test.ts` + expand `modelCatalog` tests (capacity bands, disk exclude, no coder models)
- Edit: `OllamaSetupPanel.tsx` — recommended cards by band; **progress bar** for pull (percent from `PullProgress`); AbortSignal + Cancel pull button
- Edit: `ollamaStatusStore.ts` only if needed for installing/pulling status strip (prefer local panel state to avoid scope creep)

**Keep:** `src/ai/ollama.ts` chat/health; post-pull `setOllamaModel` + refresh.

**Done when:** pull shows bar; recs match probe capacity; Write can stream (manual smoke).

---

### Slice 3 — Docs + tracker

**Docs**

- Edit: `README.md` — Ollama in-app setup section
- Edit: `docs/architecture/linux_mint_specifics.md` — system Ollama via app; not embedded
- Edit: `docs/TRACKER.md` — changelog note
- Optional: `docs/architecture/dependency_gate.md` — one paragraph if soft Ollama check added (not required v1)

**No** new marketing pages. No Windows/macOS docs.

**Done when:** docs match behavior; smoke checklist in TRACKER or plan checked.

---

## 7. UI wireframe (panel sections)

Order in `OllamaSetupPanel`:

1. **Status strip** — Online | Offline | Installing | Pulling | error text  
2. **Hardware card** — probe fields + Refresh  
3. **Engine card** — Install Ollama | Recheck | Start Ollama  
4. **Install review** (when user clicks Install) — steps, paths, `~N MB`, password copy, Cancel / Continue  
5. **Install progress** — bar + phase message + log expander → `ollama-setup.log`  
6. **Recommended models** — Speed / Balanced / Quality cards + Pull + pull progress bar  
7. **Honesty footer** — PolicyKit password never stored; models under `~/.ollama`; cancel rules  

Secondary only: “Open ollama.com” link (not primary path). **Remove** primary “Copy curl | sh” from default UX (may leave under “Advanced / manual” collapsed if useful).

Mirror DependencyGate copy patterns: exact command display, “never receive/store”, do-not-close during elevate.

---

## 8. Test plan

### Automated

| Area | What | Where |
|------|------|--------|
| Recommender | low/mid/high capacity picks; disk exclusion; unique ids; no coder ids | `modelCatalog` vitest |
| Pull parse | NDJSON progress → percent (extract pure fn if needed) | `pullModel.test.ts` |
| Allowlist | arch → URL; unknown arch Err | Rust unit tests in `ollama/allowlist` |
| Preview | notes include password honesty; requiresAdmin | Rust or TS contract test |
| Classify | auth_cancelled / network helpers | Rust unit |
| npm test | full suite green after TS changes | CI local |

### Manual smoke (Mint-class)

1. AppImage and/or `.deb` install of DreamCatcher (Ollama **not** bundled).  
2. Settings → AI → Install Ollama → review honesty → PolicyKit password → Online.  
3. Hardware card ≠ “~8 GB” generic browser guess.  
4. Pull `llama3.2:1b` or `3b` with visible progress bar.  
5. Write tool streams tokens from pulled model.  
6. Cancel during tarball download works; cancel during pkexec disabled.  
7. Log at `~/.local/share/DreamCatcher/logs/ollama-setup.log` has no secrets.  
8. Auth cancel returns friendly message, not crash.

### Rust build

`cargo check` / existing tauri build path after command registration.

---

## 9. Success criteria checklist

- [x] No Ollama: Settings → Install → system password → Online, no terminal *(implemented; Mint live smoke after package rebuild)*  
- [x] Hardware card: real RAM + GPU name when detectable  
- [x] Recommendations writing-oriented and capacity-sized  
- [x] Progress bars: Ollama tarball download + model pull  
- [x] Password only via PolicyKit; logs never contain secrets  
- [ ] Works from AppImage and .deb on Mint-class Linux *(manual after next `tauri:build`)*  
- [ ] Write streams from pulled local model end-to-end *(manual smoke)*  
- [x] Tests: recommender + allowlist/preview unit coverage in tree  
- [x] Closed allowlist: FE never supplies shell/URL for install  
- [x] Log path: `~/.local/share/DreamCatcher/logs/ollama-setup.log`  
- [x] Docs match behavior (slice 3)

---

## 10. Explicit non-goals (v1)

- LM Studio, llama.cpp direct, manual GGUF picker  
- Windows / macOS install automation  
- Bundling Ollama or models inside AppImage/.deb  
- In-app sudo password field or piping passwords  
- Auto-install without review  
- NVIDIA/CUDA driver install (detect + docs link only)  
- Embedding Ollama in package dependencies (`deb.depends`)  
- Making Ollama a blocking Dependency Gate requirement  
- ROCm addon required for ship (optional later)  
- Drive-by refactors outside this scope  
- Commit/push unless user asks  

---

## 11. Implementation notes for agents

1. **Match gold patterns** — preview before install; outcome codes; absolute paths; STT-style download emit; FE `invoke` camelCase args objects like deps (`{ args: { … } }` only if existing commands use that — match neighbor commands).  
2. **Blocking pkexec** — no byte progress during elevate; phases only (`authorizing` → `installing`). Progress bar is real during user-scope download.  
3. **Single install mutex** — `AtomicBool` / `Mutex` so double-click does not start two downloads (`busy`).  
4. **Thread** — run `ollama_install_start` on async/blocking task so UI event loop can receive emits (Tauri `spawn_blocking` or async command + channel); STT download is sync today — prefer non-freezing UI for multi-hundred-MB tarball.  
5. **TDD** — pure recommender + allowlist tests first in each slice.  
6. **No redesign** of engine choice, packaging, or password policy.  
7. **Secondary manual path** — if elevate impossible (`missing_pkexec`), show honest error + link to ollama.com; do not pretend curl|sh is the guided installer.

---

## 12. Dependency / risk register

| Risk | Mitigation |
|------|------------|
| Official tarball layout changes | Pin URL; verify binary path after extract; fail `verify_failed` with log |
| Content-Length 0 | Indeterminate bar + byte count text |
| Two password prompts if zstd apt + ollama pkexec | Copy honesty: may prompt more than once; try avoid zstd apt by using `tar -I /usr/bin/zstd` only when present |
| AppImage users without pkexec | Detect `canElevate`; clear message |
| Long pull no abort | Wire AbortController + Cancel in panel |
| Dual recheck (panel vs settings) | Both call store.refresh / detect consistently after install |

---

## 13. Suggested execute order

```text
Slice 0 (hardware) → Slice 1 (install) → Slice 2 (models/UI polish) → Slice 3 (docs)
```

Ship-quality = all success criteria checked with evidence (commands/tests/smoke notes in PR or TRACKER).
