# Voice-to-Text (Dictation) — Detailed Implementation Plan

> **Status:** Implemented (VT-0…VT-6, 2026-07-18). Whisper via Transformers.js; Vosk optional native. See TRACKER.  
> **Product intent:** Let writers speak story prose, Bible fields, tool instructions, image prompts, and AI chat ideas — with little typing — reliably, freely, and across common Linux mic hardware.  
> **Doc home (after approval):** Save as [`docs/plans/voice-to-text.md`](docs/plans/voice-to-text.md) and link from [`docs/GOAL.md`](docs/GOAL.md) / [`docs/TRACKER.md`](docs/TRACKER.md).

---

## 1. Goals and non-goals

### 1.1 Goals

1. **Free forever for core dictation** — no paid STT API required for the default path. Audio never leaves the machine unless the user later opts into a remote engine (out of v1).
2. **Reliable transcription** — usable for long dictation (story chapters, braindumps) with auto punctuation where the engine provides it; clear UX when the mic or model fails.
3. **Hardware-tolerant on Linux** — work with built-in laptop mics, USB headsets, Bluetooth headsets (via PipeWire/Pulse), and multi-device machines with an explicit device picker.
4. **Ubiquitous mic affordance** — small mic control in the **bottom-right** of every multi-line text surface (except intentional single-line fields), plus the main TipTap document editor.
5. **Talk to AI** — dictate into Chat (and tool instruction fields) so users can brainstorm by voice.

### 1.2 Non-goals (v1)

- Real-time “live caption” karaoke streaming with sub-300ms latency (aspirational later; v1 is **push-to-talk / toggle record → finalize transcript** with optional interim chunks).
- Cloud STT (Google / OpenAI Whisper API / Deepgram) as default.
- Speaker diarization, multi-language auto-detect beyond Whisper’s built-in language flag (default **English**; language setting in Settings).
- System-wide OS dictation outside DreamCatcher (contrast: Vocalinux).
- Voice *output* (TTS / read-aloud) — separate feature later.

### 1.3 Success criteria

| Criterion | Target |
|-----------|--------|
| Cold dictation of ~60s English | Correct enough to edit lightly; punctuation present on Whisper path |
| Mic permission / device failure | User sees actionable error (no silent fail) |
| Low-RAM machine (~4–8 GB) | Vosk path usable without OOM; Whisper optional with `tiny`/`base` |
| AppImage / `.deb` | Dictation works after install without manual STT installs (models may download once) |
| UI | Mic visible on all INCLUDE surfaces; never on EXCLUDE single-line fields |
| Privacy | Default path: audio + transcript stay local under XDG |

---

## 2. Product UX specification

### 2.1 Mic control (shared)

Place a compact control in the **bottom-right corner** of the field’s visible box (absolute / sticky within a `relative` wrapper):

- **Idle:** `Mic` icon (lucide), muted ink, 28–32px hit target, `title="Dictate"`.
- **Listening:** `Mic` with accent pulse / ring; optional waveform or elapsed timer.
- **Transcribing:** spinner; field may show interim gray text.
- **Error:** brief toast + amber icon; click retries or opens Settings → Voice.
- **Keyboard:** Space while focused on mic = toggle (do not steal Space from TipTap typing — only when mic button focused). Global shortcut later: e.g. `Ctrl+Shift+Space` (Settings → Shortcuts).

**Behavior modes (Settings default = Toggle):**

1. **Toggle** — click start → click stop → finalize.
2. **Hold** — press-and-hold on mic (pointer down/up); good for short AI prompts.
3. **Auto-stop** — silence VAD ends utterance after N ms quiet (Whisper path with simple energy VAD; Vosk has better native streaming).

**Insertion rules:**

| Surface | On finalize |
|---------|-------------|
| TipTap document | Insert at cursor; if selection, **replace selection** |
| Controlled `<textarea>` | Insert at caret if available; else append with separating space/newline |
| Chat | Insert into draft; optional “Send when done” checkbox for hands-free AI |

**Partial results:** If engine streams, update a ghost/interim region; commit only on stop. Never wipe existing field content unless selection-replace.

### 2.2 Chat exception (explicit product requirement)

Today [`ChatPanel.tsx`](src/components/sidebar-right/ChatPanel.tsx) is a **single-line** `<input>`. For “talk to the AI for ideas,” v1 **upgrades Chat to a multi-line textarea** (2–4 rows, Enter = newline, Ctrl/Cmd+Enter = send) **with mic**. This is the one intentional exception to “no mic on single-line.”

### 2.3 Settings → Voice tab (new)

Under Settings modal ([`SettingsModal.tsx`](src/components/settings/SettingsModal.tsx)):

- Engine: Auto / Whisper / Vosk  
- Whisper model size: tiny / base / small (default **base.en** for English writing)  
- Language (default `en`)  
- Microphone device dropdown (refresh button)  
- Input level meter (live while Settings open or while dictating)  
- Mode: Toggle / Hold / Auto-stop  
- Download / verify models (progress, disk use, “Re-download”)  
- Privacy blurb: “Audio stays on this computer.”  
- Troubleshooting: “No devices?”, PipeWire tips, AppImage notes  

### 2.4 Status / feedback

- Optional subtle toast: “Listening…”, “Transcribed 142 words”.  
- StatusBadge / footer: no need to show STT connected globally; only show errors.  
- First-run: one-shot coach mark on DocumentEditor mic: “Click and speak your story.”

---

## 3. Why these engines (free + reliable + hardware)

### 3.1 Rejected as primary

| Option | Why not primary |
|--------|-----------------|
| **Web Speech API** | Cloud-backed in practice; unreliable offline; WebKitGTK support uneven; violates free/offline/privacy goals |
| **OpenAI Whisper API / paid STT** | Not free; sends audio off-device |
| **Python OpenAI Whisper / faster-whisper in-process** | Heavy PyTorch footprint; painful AppImage deps; NVIDIA-centric |
| **Browser-only MediaRecorder + cloud** | Same privacy/cost issues |

### 3.2 Chosen architecture: dual local engines

```mermaid
flowchart TB
  micUI[MicButton / VoiceTextarea]
  capture[Rust cpal capture]
  router[STT router]
  whisper[whisper.cpp]
  vosk[Vosk]
  ui[Insert text into field]

  micUI -->|"start/stop + deviceId"| capture
  capture -->|"PCM 16k mono WAV chunks"| router
  router -->|"default / Auto"| whisper
  router -->|"low-RAM fallback"| vosk
  whisper --> ui
  vosk --> ui
```

**Primary: [whisper.cpp](https://github.com/ggml-org/whisper.cpp)**  
- Free (MIT models + engine), offline, strong accuracy + punctuation.  
- CPU AVX on typical Mint laptops; optional Vulkan later for AMD/Intel/NVIDIA without CUDA-only lock-in.  
- Model sizes trade accuracy vs RAM (`tiny.en` → `small.en`).

**Fallback: [Vosk](https://alphacephei.com/vosk/)** (Apache 2.0)  
- Tiny footprint (~40MB small-en), real-time friendly, older/low-RAM PCs.  
- Slightly weaker punctuation/accents — acceptable fallback, not marketing default.

**Auto engine selection:**

1. If user pinned engine → use it.  
2. Else if Whisper model present and free RAM estimate OK → Whisper.  
3. Else if Vosk model present → Vosk.  
4. Else prompt model download wizard.

This mirrors proven Linux dictation stacks (e.g. Vocalinux) without depending on their UI.

---

## 4. Hardware strategy (“works with all kinds of hardware”)

### 4.1 Capture in Rust via `cpal` (not WebView-only)

**Decision:** Capture audio in the **Tauri/Rust backend** with [`cpal`](https://github.com/RustAudio/cpal), which talks to **ALSA / PulseAudio / PipeWire** on Linux.

**Why not rely only on `navigator.mediaDevices.getUserMedia`:**

- DreamCatcher is Tauri 2 + **WebKitGTK** on Linux; mic permission UX varies.  
- AppImage currently has [`bundleMediaFramework: false`](src-tauri/tauri.conf.json) — browser media path is fragile.  
- Writers use USB / BT / dock mics; host audio stack enumeration via cpal is more predictable than WebKit device lists.

**Frontend still:**

- Lists devices returned from Rust (`stt_list_input_devices`).  
- Shows level meter from RMS events (`stt://level`).  
- Never assumes a single default mic forever — remember last `device_id` in settings store.

### 4.2 Device model

```ts
type SttInputDevice = {
  id: string;
  name: string;
  isDefault: boolean;
};
```

- Refresh on Settings open and when starting dictation if last device missing.  
- If preferred device gone → fall back to system default + toast.  
- Bluetooth: expect higher latency / dropouts; document in troubleshooting; do not special-case beyond re-enumeration.

### 4.3 Audio format contract

- Capture → resample to **16 kHz mono PCM s16le** (Whisper + Vosk sweet spot).  
- Optional write of debug WAV under `~/.cache/DreamCatcher/stt/last.wav` behind a Settings debug toggle (off by default).  
- Max utterance length guard (e.g. 10 minutes) with soft warning at 5 minutes to avoid huge RAM buffers.

### 4.4 AppImage / `.deb` packaging implications

| Concern | Plan |
|---------|------|
| Shared libs for whisper.cpp | Prefer **static or bundled** `whisper`/`ggml` libs inside the app bundle; document build flag |
| Vosk | Bundle `libvosk` + JNI-free C API usage from Rust (`vosk-rs` or FFI) **or** ship vosk as optional downloadable plugin — prefer bundled small-en for offline first-run |
| PipeWire/Pulse | Runtime dependency on host (normal on Mint); do not bundle full media framework unless smoke tests fail |
| `bundleMediaFramework` | Re-evaluate; if WebView path unused for capture, may stay `false` |
| Model files | **Do not** ship multi-GB models inside `.deb`/AppImage. Download once to `~/.local/share/DreamCatcher/models/stt/` with checksum verify |
| First launch | If no model: mic click opens “Download speech model (~75–150 MB)” dialog with progress |

### 4.5 Permissions / security

- Extend [`src-tauri/capabilities/default.json`](src-tauri/capabilities/default.json) only as needed for new commands/events (no broad shell).  
- All STT via explicit `#[tauri::command]` — no arbitrary shell to whisper CLI unless we choose a **sidecar** design (see §5.3).  
- Never put audio blobs in SQLite or project exports.

---

## 5. Technical architecture (deep dive)

### 5.1 New modules (proposed layout)

```text
src/ai/stt/                    # frontend API façade (optional; or src/domain/stt/)
  types.ts
  sttClient.ts                 # invoke wrappers + event listeners
src/components/voice/
  MicButton.tsx
  VoiceTextarea.tsx            # textarea + mic chrome
  VoiceFieldFrame.tsx          # shared relative wrapper + bottom-right slot
  DictationCoachMark.tsx
src/stores/sttStore.ts         # listening state, activeFieldId, lastError, level
src/stores/settingsStore.ts    # + voice settings fields
src-tauri/src/stt/
  mod.rs
  devices.rs                   # cpal enumerate
  capture.rs                   # record session
  resample.rs
  whisper_engine.rs
  vosk_engine.rs
  router.rs
  models.rs                    # download, paths, checksums
src-tauri/src/commands/stt.rs  # Tauri commands
```

### 5.2 Tauri command surface

| Command | Purpose |
|---------|---------|
| `stt_list_input_devices` | Enumerate mics |
| `stt_start` | `{ deviceId?, engine?, language? }` start capture session |
| `stt_stop` | Finalize → full transcript |
| `stt_cancel` | Discard |
| `stt_status` | Engine readiness, model present, active session |
| `stt_list_models` / `stt_download_model` | Model management with progress events |
| `stt_get_settings` / persist via existing settings sync | Prefer settings in frontend zustand + apply to Rust on start |

**Events:**

- `stt://level` `{ rms: number }`  
- `stt://partial` `{ text: string }` (Vosk / chunked Whisper)  
- `stt://final` `{ text: string, engine: string, durationMs: number }`  
- `stt://error` `{ code, message }`  
- `stt://download-progress` `{ modelId, bytesReceived, bytesTotal }`

### 5.3 whisper.cpp integration options (commit: FFI library, not Python)

**Chosen:** Link whisper.cpp as a **Rust crate / static lib** (e.g. `whisper-rs` / cmake build in `build.rs`) so AppImage has one binary + model files.

**Rejected for v1:** spawning system `whisper-cli` (fragile PATH); Python sidecar.

**Model default:** `ggml-base.en.bin` (~140MB) — English writing focus. Offer `tiny.en` for weak machines and `small.en` for accuracy.

**Inference mode v1:** On stop, run full utterance through Whisper (simplest, most reliable). Optional later: rolling window partials.

### 5.4 Vosk integration

- Load `vosk-model-small-en-us-0.15` (or current small-en) from XDG models dir.  
- Stream PCM while recording for partials; final on stop.  
- Auto engine uses Vosk when Whisper model missing or Settings → “Prefer fast / low memory”.

### 5.5 Frontend dictation session state

[`sttStore`](src/stores/sttStore.ts) owns **one** global session (only one field listens at a time):

```ts
type SttState = {
  status: "idle" | "listening" | "transcribing" | "error";
  activeFieldId: string | null;
  partialText: string;
  level: number;
  error?: string;
  startForField: (fieldId: string, opts: InsertTarget) => Promise<void>;
  stop: () => Promise<void>;
  cancel: () => Promise<void>;
};
```

`InsertTarget` discriminates TipTap vs textarea caret vs chat send-on-done.

### 5.6 Shared UI primitives (critical for coverage)

Today there is **no** shared Textarea in [`src/components/ui/`](src/components/ui/) — 22 raw textareas. Plan:

1. Add [`VoiceTextarea`](src/components/voice/VoiceTextarea.tsx) = wrapper around `<textarea>` with bottom-right `MicButton`, forwarding `value`/`onChange`/`ref`.  
2. Migrate INCLUDE textareas to `VoiceTextarea` (mechanical, file-by-file).  
3. TipTap: sibling overlay mic in editor chrome (bottom-right of editor card), using [`editorRegistry`](src/lib/editorRegistry.ts) `insertIntoEditor` / `replaceSelectionInEditor`.  
4. Do **not** put mic on single-line `<input>`s.

### 5.7 TipTap insertion details

- Prefer `editor.chain().focus().insertContent(text)` or replace selection.  
- Normalize transcript: trim; ensure trailing space if inserting mid-sentence; optional capitalize sentence starts (light post-process, locale `en`).  
- Do not run AI on raw transcript unless user is in Chat send-on-done.

### 5.8 Talking to AI

Paths after dictation into Chat:

1. Default: fill multi-line draft (user hits Send / Ctrl+Enter).  
2. Setting **“Send dictated chat automatically”**: on `stt://final`, call existing [`sendChatMessage`](src/domain/chat/sendChatMessage.ts).  
3. From editor selection menu (future): “Ask AI by voice” → setPendingDraft + start listening (phase 2+).

Tool fields (Write Guided, Rewrite custom, Quick Edit, Draft extra instructions): dictation only fills the instruction — generation still user-triggered (avoids accidental huge AI runs).

---

## 6. Surface inventory (mic INCLUDE / EXCLUDE)

Inventory from codebase exploration (2026-07-18). Update this table when migrating.

### 6.1 INCLUDE — add mic

| # | Surface | File | Binding |
|---|---------|------|---------|
| 1 | Document body (TipTap) | [`DocumentEditor.tsx`](src/components/editor/DocumentEditor.tsx) | TipTap + `editorRegistry` |
| 2 | Write Guided instruction | [`WriteButton.tsx`](src/components/tools/write/WriteButton.tsx) | `useWriteSettings.guidedInstruction` |
| 3 | Write Key Details | [`WriteSettingsPanel.tsx`](src/components/tools/write/WriteSettingsPanel.tsx) | `keyDetails` |
| 4 | Rewrite custom | [`RewriteButton.tsx`](src/components/tools/rewrite/RewriteButton.tsx) | `customDraft` |
| 5 | Draft extra instructions | [`DraftPanel.tsx`](src/components/tools/draft/DraftPanel.tsx) | draft store |
| 6 | Quick Edit instruction | [`ExtraTools.tsx`](src/components/tools/extra/ExtraTools.tsx) | local state |
| 7 | Plugin template | [`PluginsPanel.tsx`](src/components/plugins/PluginsPanel.tsx) | local → plugin store |
| 8 | History card edit | [`HistoryCardView.tsx`](src/components/sidebar-right/HistoryCardView.tsx) | local draft |
| 9 | History image refine | same | local feedback |
| 10 | Bible Key Details | [`BibleModal.tsx`](src/components/bible/BibleModal.tsx) | bible store |
| 11 | Overview braindump | same | `overview.braindump` |
| 12 | Style / voice sample | same | `overview.styleSample` |
| 13 | Location notes | same | `loc.notes` |
| 14 | Magic / rules | same | `world.magicRules` |
| 15 | Timeline | same | `world.timeline` |
| 16 | Plot synopsis | same | `plot.synopsis` |
| 17 | Character appearance | [`CharactersTab.tsx`](src/components/bible/CharactersTab.tsx) | character update |
| 18 | Relationship notes | same | relationship links |
| 19 | Image gen prompt | [`ImageRefEditor.tsx`](src/components/images/ImageRefEditor.tsx) | local |
| 20 | Image refine feedback | same | local |
| 21 | Lightbox refine | [`ImageLightbox.tsx`](src/components/images/ImageLightbox.tsx) | local |
| 22 | Canvas card body | [`CanvasBoard.tsx`](src/components/canvas/CanvasBoard.tsx) | canvas store |
| 23 | World map place notes | [`WorldMapPanel.tsx`](src/components/worldmap/WorldMapPanel.tsx) | bible location |
| 24 | **Chat draft (upgrade to textarea)** | [`ChatPanel.tsx`](src/components/sidebar-right/ChatPanel.tsx) | local + `sendChatMessage` |

### 6.2 EXCLUDE — no mic

Document title, Chat was single-line (until upgrade), Command palette, Describe/Expand/Brainstorm preset UIs, Visualize presets, Feedback one-shot, Settings keys/URLs, Homepage fields, Draft scene row inputs, Plot beat titles, Write custom tone single-line, World map edge label inputs, Character name/species/personality single-line inputs.

---

## 7. Phased delivery (for later `/goal` blocks)

Implement **one phase per `/goal`**. After each: tests + `npm run tauri:build` → `AppImage/`, update TRACKER, stop for review.

### Phase VT-0 — Spec lock & TRACKER/GOAL hooks

- Copy this plan to `docs/plans/voice-to-text.md`.  
- Add Post-v0.1 **Voice-to-Text** section in TRACKER with phase checkboxes.  
- Add `/goal` templates to GOAL.md.  
- No runtime code yet.

### Phase VT-1 — Capture + device enumeration (Rust)

- `cpal` device list + start/stop recording to PCM buffer.  
- Level events.  
- Frontend Settings → Voice: device dropdown + meter (even before STT).  
- Vitest/unit where pure; manual Mint smoke: list mics, record 3s, save debug WAV with debug flag.

**Exit:** Can record audio from chosen device into memory/cache without transcription.

### Phase VT-2 — whisper.cpp engine + model download

- Bundle/link whisper.cpp; download `base.en` with progress UI.  
- `stt_start`/`stop` → final transcript event.  
- CLI/dev harness button in Settings “Test transcription”.  
- Error codes: no model, OOM, decode fail.

**Exit:** Speak a sentence in Settings test → text appears. Works in AppImage on a reference Mint machine.

### Phase VT-3 — Vosk fallback + Auto engine

- Integrate Vosk small-en; Auto routing by RAM/model presence.  
- Partials for Vosk.  
- Settings engine selector.

**Exit:** With Whisper model deleted, Auto uses Vosk and still produces text.

### Phase VT-4 — Shared Voice UI primitives

- `MicButton`, `VoiceFieldFrame`, `VoiceTextarea`, `sttStore`.  
- Wire **DocumentEditor** + **ChatPanel** (textarea upgrade) first (highest impact).  
- Coach mark once.

**Exit:** Dictate into story body and into Chat; Chat Ctrl+Enter sends.

### Phase VT-5 — Migrate all INCLUDE textareas

- Replace raw textareas per §6.1 with `VoiceTextarea`.  
- TipTap mic polish (positioning, selection replace).  
- History / Bible / Write / Rewrite / Draft / Canvas / World map / Images / Plugins.

**Exit:** Every INCLUDE surface has bottom-right mic; EXCLUDE unchanged.

### Phase VT-6 — UX polish, shortcuts, reliability

- Hold mode, Auto-stop VAD, global shortcut, send-dictated-chat setting.  
- Troubleshooting copy in Settings + README Voice section.  
- Stress: 5+ minute dictation, device unplug mid-session, AppImage on machine without NVIDIA.  
- Optional: light transcript cleanup (collapse filler “um/uh” toggle — off by default).

**Exit:** Meets §1.3 success criteria; TRACKER Voice-to-Text marked complete for v1.

### Phase VT-7 (stretch) — Performance / GPU

- Vulkan build of whisper.cpp where available.  
- `small.en` optional download.  
- Streaming partials for Whisper chunking.  
- Not required to call v1 “done.”

---

## 8. Testing plan

### 8.1 Automated

- Pure TS: transcript insertion helpers (caret splice, selection replace, spacing).  
- Engine router unit tests (Auto picks Vosk when no Whisper model).  
- Store: only one active field; stop clears listening.

### 8.2 Manual matrix (Linux Mint)

| Case | Expect |
|------|--------|
| Built-in mic | Lists + records |
| USB headset | Selectable; works after plug |
| BT headset | Works or clear error after reconnect |
| No mic | Friendly empty-state |
| Deny / missing PipeWire | Actionable error |
| Whisper base.en | Punctuated English |
| Vosk only | Usable transcript |
| AppImage portable | Download model to XDG; dictate in editor |
| `.deb` install | Same |
| Long dictate 3–5 min | Completes without crash |
| Switch field while listening | Stop previous or block with toast |

### 8.3 Privacy check

- Confirm no audio in SQLite, exports, or History cards.  
- Debug WAV only when enabled; document wipe.

---

## 9. Risks and mitigations

| Risk | Mitigation |
|------|------------|
| AppImage audio device access | Prefer cpal/host PipeWire; document `pw-record` sanity; ship smoke script |
| whisper.cpp binary size / build complexity | Pin crate versions; CI build on Linux amd64; cache models outside bundle |
| WebKit mic confusion if dual paths | **Single capture path: Rust only** |
| Users expect instant live captions | Set expectations in UI (“Release to transcribe” / progress) |
| Accents / noisy rooms | Offer `small.en`; tip to use headset mic |
| Disk for models | Show size before download; allow tiny.en |
| Concurrent AI + STT CPU load | Disable or warn when both heavy; Whisper runs after stop |
| Chat accidental send | Default fill-only; auto-send opt-in |

---

## 10. Documentation updates (when implementing)

- [`docs/GOAL.md`](docs/GOAL.md) — `/goal` blocks VT-0…VT-6.  
- [`docs/TRACKER.md`](docs/TRACKER.md) — Post-v0.1 Voice-to-Text checkboxes + Current focus.  
- [`docs/architecture/linux_mint_specifics.md`](docs/architecture/linux_mint_specifics.md) — mic + PipeWire + models path.  
- README — “Voice dictation (optional models download)” section.  
- New [`docs/architecture/voice_to_text.md`](docs/architecture/voice_to_text.md) — engine/version pins.

---

## 11. Open items for human review (before `/goal`)

These are locked defaults in this plan; change them in review if desired:

1. **Default engine:** Whisper `base.en` (not tiny).  
2. **Capture:** Rust `cpal` only (no WebView getUserMedia).  
3. **Chat:** Upgrade to multi-line + mic; auto-send off by default.  
4. **Models:** Download-on-demand to `~/.local/share/DreamCatcher/models/stt/`, not inside AppImage.  
5. **Vosk:** Required fallback in v1 (not stretch).  
6. **Language:** English-first setting; other Whisper languages later.  
7. **No cloud STT** in v1.

After review approval: write VT-0 (docs only), then execute VT-1+.

---

## 12. Estimated effort (rough)

| Phase | Effort |
|-------|--------|
| VT-0 docs | 0.5 day |
| VT-1 capture | 2–3 days |
| VT-2 whisper | 3–5 days |
| VT-3 vosk | 2–3 days |
| VT-4 core UI | 2 days |
| VT-5 migrate fields | 2–3 days |
| VT-6 polish | 2 days |
| **Total v1** | **~2–3 weeks** calendar for one focused implementer |

---

## 13. Immediate next step after this review

1. Edit any disputed defaults in §11.  
2. Run a docs-only `/goal` for **VT-0** (plan file + TRACKER + GOAL hooks).  
3. Then `/goal` **VT-1** (capture) — do not jump to UI mics before Rust audio works.
