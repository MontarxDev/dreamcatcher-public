# Launch Dependency Gate + Guided Installer

## Build-time vs runtime

| Kind | Examples | Audience |
|------|----------|----------|
| Build-time | `cmake`, `libasound2-dev`, `pkg-config` | Contributors / CI compiling the app |
| Runtime | PipeWire/Pulse, `libasound.so.2`, mic, writable XDG | End users of AppImage/.deb |

End users are **never** asked to install `-dev` packages or `cmake`.

## Boot flow

1. App starts → `deps_check` (Rust) + browser mic probe.
2. If first launch or any **Fail** → show `DependencyGate` overlay.
3. User selects missing packages / microphone access / optional STT assets → **Review & install**.
4. Exact summary shown → **Install selected**.
5. For apt packages: PolicyKit runs `apt-get update` then `apt-get install -y` (password prompts; DreamCatcher never sees the password).
6. Microphone permission and optional Whisper/Vosk steps run as the normal user (no sudo).
7. User can always **Continue anyway**.

## Privileged allowlist (closed)

Action IDs accepted by `deps_install_preview` / `deps_install_packages`:

| Action ID | Packages |
|-----------|----------|
| `install_audio_server` | `pipewire`, `pipewire-pulse`, `wireplumber` |
| `install_alsa_runtime` | `libasound2t64` or `libasound2` (resolved via `apt-cache policy`) |

Frontend package names are never trusted. Installation runs (no shell):

```text
/usr/bin/pkexec /usr/bin/apt-get update
/usr/bin/pkexec /usr/bin/apt-get install -y <allowlisted packages>
```

If `apt update` fails for a non-auth reason, install is still attempted; both steps log exit codes and stderr tails.

## Non-privileged (no admin)

| Action ID | What |
|-----------|------|
| `request_microphone` | Probe host mics via Rust `stt_probe_mic` (PipeWire/Pulse; not WebKit getUserMedia) |
| `preload_whisper` | Cache Xenova Whisper `base.en` via Transformers.js |
| `install_vosk` | Download Vosk model + `libvosk.so` into XDG |

`request_microphone` is recommended and default-selected when the mic check is not OK. It does not install packages.

### Whisper preload (Transformers.js)

In the Tauri/Vite WebView, Transformers.js must set `env.allowLocalModels = false` before `pipeline()`. Otherwise it probes `/models/...`, receives the SPA HTML, and fails with `JSON Parse error: Unrecognized token '<'`. Models still download from Hugging Face and cache in the webview cache.

## Diagnostics

Install steps append timestamped lines to:

```text
~/.local/share/DreamCatcher/logs/deps-install.log
```

via `deps_append_log`. The Dependency Gate **Details** panel shows the same lines for the current run. The log file is trimmed to ~256 KB.

## Tauri commands

- `deps_check`
- `deps_install_preview`
- `deps_install_packages`
- `deps_append_log`

## Build-host script

`scripts/check-build-deps.sh` / `npm run check:build-deps` for contributors packaging with future native STT.
