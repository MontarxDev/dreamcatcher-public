# Workspace prompt: In-app Ollama setup (Linux)

Copy everything below the line into a new Grok/agent workspace session.

---

## Prompt (paste this)

```
You are working in the DreamCatcher repo (Tauri 2 + React + TypeScript, Linux Mint first).

## Mission

Implement a real **in-app local AI setup** for writers on Linux. Users must be able to install Ollama, see real hardware, get writing-focused model recommendations, and pull models — all from inside the app (AppImage / .deb), with progress bars and full honesty. No “copy this curl command and open a terminal” as the primary path.

This workspace should: (1) do final design thinking against the live codebase, (2) write a tight implementation plan if gaps remain, (3) implement and verify.

## Locked product decisions

1. **Engine = Ollama only** (not LM Studio for v1). Already integrated; clean HTTP API; official Linux tarball + systemd. Explain “why Ollama” briefly in the UI if helpful.
2. **Target OS = Linux** (Mint/Ubuntu/Debian-class primary). Packaged as AppImage + .deb. Do not embed Ollama inside the package — install system Ollama on demand.
3. **Audience = writing / creative thought / speed**, not coding models. Rank for prose quality + latency.
4. **Password = system PolicyKit dialog via pkexec** — same pattern as the Dependency Gate. DreamCatcher must NEVER collect, store, or pipe a sudo password in an app text field. Copy: “Your system will ask for your password. DreamCatcher never receives or stores it.”
5. **Closed allowlist** — Rust owns install URLs, paths, and elevated steps. Frontend never supplies shell strings or package names.
6. **Up-front always** — Before privileged work: what installs, where files go, approx size, password dialog note, cancel behavior.
7. **Progress bars** for Ollama download and model pull (phase + percent + human message). Log to `~/.local/share/DreamCatcher/logs/ollama-setup.log`.

## Current codebase (start here)

Broken / incomplete “one-stop” already exists:

| Path | Role today |
|------|------------|
| `src/components/settings/OllamaSetupPanel.tsx` | Opens download page + copies curl; fake hardware via browser |
| `src/domain/ollama/installOllama.ts` | openUrl + clipboard only |
| `src/domain/ollama/modelCatalog.ts` | Static catalog; `estimateRamGb()` = `navigator.deviceMemory` |
| `src/domain/ollama/pullModel.ts` | `/api/pull` streaming (keep; wire real progress bar) |
| `src/ai/ollama.ts` | chat + health via HTTP |
| `src/stores/ollamaStatusStore.ts` | connected / models |
| `src-tauri/src/deps.rs` + `commands/deps.rs` | **Gold pattern**: pkexec, apt allowlist, preview, install outcomes |
| `docs/architecture/dependency_gate.md` | How privileged install UX works |
| `src-tauri/src/commands/db.rs` | `ollama_health` (HTTP only) |
| `docs/architecture/linux_mint_specifics.md` | Packaging; currently says Ollama is separate user install |

## What to build

### A. Real hardware probe (Rust → UI)

Command e.g. `hardware_probe` returning:

- RAM total + available (from `/proc/meminfo`, not browser)
- CPU cores + model
- GPUs: name, vendor (nvidia/amd/intel/other), VRAM when known (`nvidia-smi`, lspci, sysfs — best effort)
- Free disk on home (and model store if known)
- Arch: amd64 | arm64 | other
- Notes for missing tools (“nvidia-smi not found”)

Frontend only displays probe data; never invents hardware.

### B. Ollama detect + install + start

Commands (names flexible):

- `ollama_detect` — binary path, version, systemd unit state, HTTP up?, models
- `ollama_install_preview` — steps, sizes, notes; no side effects
- `ollama_install_start` — download + elevated install; emit Tauri events `ollama-setup-progress`
- `ollama_install_cancel` — abort download if not past elevate
- `ollama_ensure_running` — systemctl start via pkexec, or user-level `ollama serve` fallback

**Install approach (preferred):** official tarball, not blind `curl | sh` as the only path:

- Allowlisted URLs by arch:
  - `https://ollama.com/download/ollama-linux-amd64.tar.zst`
  - `https://ollama.com/download/ollama-linux-arm64.tar.zst`
- Download as user to `~/.cache/DreamCatcher/ollama-install/` with progress
- Single `pkexec` helper: extract to `/usr`, ollama system user, systemd unit, `daemon-reload` + `enable --now`
- If zstd/tar missing: either detect and use existing apt allowlist pattern to install `zstd`, or clear error
- Verify binary + HTTP `/api/tags`
- Optional AMD ROCm addon tarball only if AMD GPU detected and user opts in (can defer if messy)

Mirror security style of `deps.rs` (absolute paths for pkexec/systemctl/tar; classify auth_cancelled, network, etc.).

### C. Writing-first model recommendations

Replace browser RAM heuristic as primary input.

- Capacity = prefer GPU VRAM if known, else system RAM minus ~4 GB headroom
- Disk: warn/block models larger than free space − margin
- Bands: **Speed** / **Balanced writing** / **Higher quality** with 1-line “why for writers”
- Deprioritize coding models (codellama, deepseek-coder, etc.)
- Example candidates (verify tags still valid on ollama.com at implement time):
  - Speed: `llama3.2:3b`, `phi3:mini`, small gemma
  - Balanced: `llama3.1:8b`, `mistral:7b`, `gemma2:9b`
  - Quality: `qwen2.5:14b` (and larger only if capacity allows)
- Keep existing pull via Ollama API; set chosen model as default in settings

### D. UI (`OllamaSetupPanel` upgrade)

Settings → AI stays home. Show:

1. Status strip (Online / Offline / Installing / Pulling + error)
2. Hardware card (real probe + refresh)
3. Engine card: Install Ollama / Recheck / Start Ollama
4. Install review + progress bar + phase text + details log expander
5. Recommended model cards + pull progress bar
6. Honesty footer (what installs, where models live, password never seen by app)

Optional: homepage “Local model status” deep-links here when offline.
Optional later: soft non-blocking Dependency Gate item for Ollama (not required to use app).

### E. Docs / packaging

Update when behavior is real:

- `README.md` Ollama section
- `docs/architecture/linux_mint_specifics.md`
- `docs/TRACKER.md` changelog note
- Optionally `dependency_gate.md` if you add a soft check

Smoke: AppImage and/or .deb path — open Settings → Install Ollama → password → Online → pull small model → Write streams.

## Out of scope (v1)

- LM Studio / llama.cpp direct / manual GGUF picker
- Windows/macOS install automation
- Bundling Ollama or models inside AppImage/deb
- In-app sudo password text field
- Auto-install without review
- Installing NVIDIA/CUDA drivers (detect + docs link only)

## Success criteria

- [ ] User with no Ollama: Settings → Install Ollama → system password → Online, no terminal
- [ ] Hardware card shows real RAM + GPU name when detectable (not generic “~8 GB”)
- [ ] Recommendations are writing-oriented and sized to capacity
- [ ] Progress bars for Ollama download and model pull
- [ ] Password only via PolicyKit; logs never contain secrets
- [ ] Works from AppImage and .deb on Mint-class Linux
- [ ] Write tool streams from a pulled local model end-to-end
- [ ] Tests for recommender + key Rust allowlist/preview paths; `npm test` still passes

## How to work

1. Explore the files above + `deps.rs` elevation pattern before coding.
2. Prefer small vertical slices: hardware probe UI → detect → install → recommender → polish.
3. Follow existing Tauri command registration in `src-tauri/src/lib.rs` and frontend `invoke` styles.
4. Do not expand scope into unrelated polish.
5. Verify with evidence (commands/tests) before claiming done.
6. If you write a design note, put it under `docs/plans/` or `docs/superpowers/specs/` and keep it short.

## Prior plan reference

A fuller plan was drafted in-session: in-app Ollama install, hardware probe, writing models, pkexec, progress events. Treat this prompt as the workspace brief of record; refine only where the live code forces a better detail.
```

---

## How to use

1. Open a **new agent session** in `/home/davis/Documents/DreamCatcher`.
2. Paste the fenced **Prompt** block above as the first message.
3. Optionally attach: `docs/plans/ollama-local-setup-workspace.md` and `docs/architecture/dependency_gate.md`.
4. Tell the agent whether you want **plan-only**, **implement**, or **plan then implement**.
