# Linux Mint Specifics

## Target environment

- **Primary OS:** Linux Mint (Cinnamon), recent LTS-class releases  
- **Also:** other Linux; Windows/macOS builds later from same Tauri project  

## “Feels native” checklist

- [ ] No browser chrome / URL bar  
- [ ] System window controls (minimize/maximize/close) work normally on Cinnamon  
- [ ] Native menu bar via Tauri menu API (File, Edit, View, AI, Help)  
- [ ] Native file open/save/folder dialogs for Import/Export  
- [ ] App appears in Mint menu after `.deb` install (`Education` or `Office` category)  
- [ ] Desktop file + icons (placeholder OK)  
- [ ] Fast cold start goal: UI interactive &lt; 2s on typical hardware (excluding model load)  

## Packaging

| Artifact | Use |
|----------|-----|
| `.deb` | Preferred for Mint — install via `apt` / double-click |
| AppImage | Portable — no install; good for testing |
| `tauri dev` | Development only |

Suggested package id: `com.dreamcatcher.desktop`  
Binary name: `dreamcatcher-app` (bundled as DreamCatcher)

## Dependencies on the machine

### Runtime (end users)

- **WebKitGTK** — pulled in by Tauri / `.deb` deps.  
- **Ollama (local AI engine)** — **not** embedded in AppImage/`.deb`. On-demand install from **Settings → AI → Ollama one-stop setup**: official Linux tarball download (user cache) + single PolicyKit elevate (`pkexec`) via closed Rust allowlist. App detects/serves via `http://127.0.0.1:11434`. Manual install from [ollama.com](https://ollama.com) remains a secondary path.  
- Network only required for Ollama/engine/model download, cloud/Grok, or first Whisper model download. Offline writing works once Ollama + a model are present.  
- **Audio:** PipeWire or PulseAudio + a working mic. Launch **System check** (`dependency_gate.md`) guides installs. Ollama is **not** part of the Dependency Gate (optional local engine; cloud still works without it).  
- STT models: on-demand under `~/.local/share/DreamCatcher/models/stt/` (Vosk) or webview cache (Whisper).

### Build-time (contributors / packaging only)

```bash
./scripts/check-build-deps.sh
# or: npm run check:build-deps
sudo apt install -y build-essential cmake pkg-config libasound2-dev \
  libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-dev patchelf
```

Do **not** ask AppImage users for `cmake` or `libasound2-dev`.

## Paths

| Data | Path |
|------|------|
| App data | `~/.local/share/DreamCatcher/` |
| STT models | `~/.local/share/DreamCatcher/models/stt/` |
| Ollama setup log | `~/.local/share/DreamCatcher/logs/ollama-setup.log` |
| Ollama install cache | `~/.cache/DreamCatcher/ollama-install/` |
| Ollama models (engine default) | `~/.ollama/` (not relocated by DreamCatcher) |
| Config (if any) | `~/.config/DreamCatcher/` |
| Cache | `~/.cache/DreamCatcher/` |
| STT debug WAV | `~/.cache/DreamCatcher/stt/last.wav` (opt-in) |

## Desktop integration notes

- Use XDG directories via Rust (`dirs` crate) — do not hardcode `/home/...`.  
- Wayland/X11: rely on Tauri defaults; test both if Mint session varies.  
- Fonts: bundle or use system fonts that support serif display for brand; avoid assuming Inter/Roboto as brand voice (product serif for titles).  

### WebKit / NVIDIA / hybrid GPU crash (AppImage)

Symptom at launch:

```text
Could not create GBM EGL display: EGL_NOT_INITIALIZED. Aborting...
```

**Cause:** WebKitGTK’s DMA-BUF/GBM path fails on some NVIDIA proprietary / multi-GPU setups.

**Fix in app:** `src-tauri/src/main.rs` sets `WEBKIT_DISABLE_DMABUF_RENDERER=1` before the WebView starts (only if unset). No user action required after rebuild.

**Manual override (if needed):**

```bash
WEBKIT_DISABLE_DMABUF_RENDERER=1 ./DreamCatcher_0.1.0_amd64.AppImage
# or force DMA-BUF back on (may crash again):
WEBKIT_DISABLE_DMABUF_RENDERER=0 ./DreamCatcher_0.1.0_amd64.AppImage
```

Optional GStreamer note: `GStreamer element appsink not found` is non-fatal for UI; install `gstreamer1.0-plugins-good` only if media features need it.

## Install smoke test (Mint)

1. Install `.deb` or run AppImage.  
2. Launch from menu — window title “DreamCatcher”.  
3. Create project, type in editor, save survives restart.  
4. **Ollama in-app (optional):** Settings → AI → Install Ollama → review honesty → PolicyKit password → Online; pull a small writing model (e.g. `llama3.2:1b` / `3b`) with progress bar; Write → Auto streams a History card.  
5. Or, if Ollama already installed separately: ensure it is running + a model pulled, then Write → Auto produces History card.  
6. Quit via File → Quit; no orphan processes.
