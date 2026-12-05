# DreamCatcher

**A local AI writing desk for Linux. The manuscript changes only when you apply a suggestion.**

Write or dictate on your own computer. Offline-first with [Ollama](https://ollama.com); optional Grok for prose and Visualize images. You do not need an account. AI proposals land in History and are applied only when you choose.

![Projects on the DreamCatcher home screen](docs/guide/img/home.png)

## What it does

- **History first.** Write, Rewrite, Describe, and related tools propose text. The open chapter does not change until you Insert, Replace, or Keep.
- **Story tools with review.** Story Bible, Analyze Story, Continuity Coach, and a world map fill only after you review the proposal. Continuity Coach is advisory and never rewrites your prose.
- **Yours to keep.** Export a project as a plain `.zip` (API keys are never included). Import manuscripts from `.txt`, `.md`, `.docx`, `.pdf`, `.rtf`, and `.odt`.
- **Local voice.** Optional dictation with Whisper (Vosk is available too).

*Built with Grok: optional cloud prose and Visualize images, and the project is developed with Grok Bot and Grok-powered coding agents.*

## Try it

Download the AppImage or `.deb` from [DreamCatcher-releases](https://github.com/MontarxDev/DreamCatcher-releases). On first launch, **System check** can install optional runtime packages through a PolicyKit dialog. DreamCatcher never asks for or stores your password.

## Prerequisites


### Run the app (end users)

Install the `.deb` or run the AppImage. On first launch, **System check** verifies audio/data folders. You can:

- Select missing runtime packages (PipeWire / ALSA) and optional voice downloads (Whisper preload, Vosk)
- Review the **exact** apt command, then approve a native **PolicyKit** password dialog (`pkexec`)
- DreamCatcher never asks for or stores your password
- Always **Continue anyway** if you prefer to skip

Supported for automatic package install: Linux Mint / Ubuntu / Debian. Other distros keep copyable manual commands.

Typical runtime needs on Linux Mint:

- PipeWire or PulseAudio + a microphone (for Voice dictation)
- Writable `~/.local/share/DreamCatcher/`

You do **not** need `cmake` or `libasound2-dev` to run DreamCatcher.

### Ollama (local AI)

**Primary path (recommended):** open the app → **Settings → AI** → **Ollama one-stop setup**.

1. **Install Ollama** — reviews what installs, where files go, approx size, and cancel rules, then downloads the official Linux tarball and elevates once via **PolicyKit** (`pkexec`). DreamCatcher never collects or stores your password.
2. **Start Ollama** / **Recheck** if the engine is installed but offline.
3. **Pull a writing model** sized to your hardware (real host RAM/GPU/disk probe, not a browser guess), with a progress bar.

Log: `~/.local/share/DreamCatcher/logs/ollama-setup.log`  
Download cache: `~/.cache/DreamCatcher/ollama-install/`  
Models (Ollama default): `~/.ollama/`  
Default API: `http://127.0.0.1:11434`

Ollama is **not** bundled inside the AppImage or `.deb` — it installs on demand as a system engine. **Cloud providers (Grok and others) remain optional** if you prefer not to run local models.

**Manual fallback** (Advanced in the same panel, or terminal):

```bash
# From https://ollama.com , or:
curl -fsSL https://ollama.com/install.sh | sh
ollama serve
ollama pull llama3.2:3b
```

### Voice dictation (optional)

- **Whisper (default):** local via Transformers.js; first dictate downloads a model.
- **Vosk (optional):** Settings → Voice downloads.
- Mic controls on multi-line fields; **Ctrl/Cmd+Shift+Space** in the editor.
- Re-run checks anytime: **Settings → Voice → Check dependencies…**

### Build from source (contributors / packaging)

```bash
npm run check:build-deps   # cmake, pkg-config, libasound2-dev, …
sudo apt update
sudo apt install -y \
  build-essential \
  cmake \
  curl \
  wget \
  file \
  pkg-config \
  libasound2-dev \
  libxdo-dev \
  libssl-dev \
  libdbus-1-dev \
  libwebkit2gtk-4.1-dev \
  libayatana-appindicator3-dev \
  librsvg2-dev \
  patchelf
```

Also: **Node.js** 20+, **Rust** via [rustup](https://rustup.rs/). See [Tauri Linux prerequisites](https://tauri.app/start/prerequisites/).

## Develop

```bash
npm install
npm run tauri:dev
```

Native window title: **DreamCatcher**. Data: `~/.local/share/DreamCatcher/` (DB + `secrets.json` + `exports/`).

```bash
cargo test --manifest-path crates/dreamcatcher-db/Cargo.toml
npm test
npm run dev   # browser preview — localStorage fallback
```

## Build packages (.deb + AppImage)

```bash
npm run tauri:build
```

Artifacts:

- `src-tauri/target/release/bundle/deb/*.deb` — install with `sudo apt install ./….deb`
- `src-tauri/target/release/bundle/appimage/*.AppImage` — `chmod +x` and run

Package id: `com.dreamcatcher.desktop` · binary: `dreamcatcher-app` · menu category: Productivity.

## Export / Import

Settings → **Data**, Homepage **Import Novel**, or **Ctrl/Cmd+K** → “Import project or manuscript…”.

- **Project archive:** `.zip` (ZIP of project JSON) — export/import a portable project. Archives include documents, Story Bible, History (sans huge data-URL images), Canvas, and favorite Story Tool ids. **API keys are never exported.**
- **Manuscript:** `.txt`, `.md`, `.docx`, `.pdf`, `.rtf` → new project with chapter documents (split on form-feeds, “Chapter N”, or markdown `#` headings). Legacy `.doc` is rejected with a clear “Save as .docx” message.

After either import, a toast offers **Analyze Story** (optional) to propose Bible / style / Canvas / Draft / World Map fills — review before apply; AI never auto-runs.

## Analyze Story

Toolbar **Analyze**, Ctrl+K → “Analyze Story…”, selection menu, or More Tools → “Analyze this chapter”. Chunks large books for local models; Settings → AI has default depth and optional chunk size. Review UI is a wide two-pane modal. Each run writes timing/parse metrics to `~/.local/share/DreamCatcher/logs/analyze-story.log`. See [docs/plans/analyze-story.md](docs/plans/analyze-story.md).

## Continuity Coach (assistive)

More Tools → **Continuity Coach**, selection menu → Continuity, or Ctrl+K. Advisory History card only (contradictions, flags, questions)—never rewrites your prose. See [docs/plans/assistive-ai.md](docs/plans/assistive-ai.md).

## Docs

| Doc | Purpose |
|-----|---------|
| [docs/GOAL.md](docs/GOAL.md) | `/goal` prompts |
| [docs/TRACKER.md](docs/TRACKER.md) | Progress |
| [docs/architecture/release_gate_v0.1.md](docs/architecture/release_gate_v0.1.md) | Release gate |
| [docs/architecture/analyze_story.md](docs/architecture/analyze_story.md) | Analyze Story |
| [docs/architecture/assistive_ai.md](docs/architecture/assistive_ai.md) | Assistive AI / Continuity |
| [docs/architecture/](docs/architecture/) | Architecture |

