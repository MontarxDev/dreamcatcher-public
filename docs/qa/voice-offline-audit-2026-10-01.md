# Voice dictation: offline audit and cleanup work (#112–#116)

Written 2026-10-02 (CT). Covers PRs #112, #113, #114, #115, #116 on `MontarxDev/DreamCatcher`.
Anything not marked **verified** below was not run; see "What is and is not verified".

## 1. How voice works today

| Piece | Where | Runs on |
|---|---|---|
| Mic capture, resample to 16 kHz | `src/domain/stt/capture.ts`, Rust `src-tauri/src/stt/capture.rs` | this computer |
| **Whisper** (default, `auto` picks it) | `whisperClient.ts` + worker, Transformers.js / ONNX Runtime WASM inside the webview, `numThreads=1` | this computer |
| **Vosk** (optional low-RAM fallback) | Rust `vosk_engine.rs` | this computer |
| Audio prep (shorten pauses >1 s to 0.6 s, 0.4 s pad), decoder caps (`max_new_tokens` by clip length, `no_repeat_ngram_size: 4`), retry on garbage (`[Music]`/empty/loops → re-run in 6 s then 4 s pieces), name hints, safer chunk merge | `audioPrep.ts`, `whisperRetry.ts`, `nameHints.ts`, `chunkMerge.ts` (#113) | this computer |
| Filler/stutter/false-start cleanup (`light` default, `full`, `verbatim`; keep/remove word lists) | `disfluency.ts`, `dictationClean.ts` (#112) | this computer, fixed rules |
| Repeat / loop collapse (`on` default, or verbatim) | `repeatCollapse.ts` (#115) | this computer, fixed rules |
| Off-topic ramble filter (**opt-in, default OFF**) | `rambleFilter.ts`, `rambleChat.ts`, `postDictation.ts` (#116) | local Ollama by default; cloud only if the user chose Cloud mode |

Order after a recording stops: transcribe → filler cleanup → repeat collapse → (only if enabled) ramble filter → insert at the anchor captured when recording started.

### Where models come from
- **Whisper weights** live in `<app data>/models/stt/whisper/Xenova/whisper-<size>.en/` and are read through Rust (`stt_whisper_status`, `stt_whisper_read_file`). Transformers.js gets them from an in-memory custom cache with `allowRemoteModels=false`. Two ways in:
  - **Side-loaded:** copy the Xenova model folder into the path Settings → Voice shows.
  - **Downloaded:** only the explicit, user-clicked "Download once" button runs `stt_whisper_download` (huggingface.co, from Rust, allow-listed files, HTML-error-page rejection).
- **ONNX WASM runtime** ships inside the app (`dist/ort/…`), no CDN.
- **Vosk model + native library** are downloaded only by their own Download buttons (alphacephei.com, github.com release), also explicit.
- **Dictation itself never downloads anything.** A missing model fails closed with "…not installed… Download once … or side-load…".

### Runtime network behavior
- Before #114 (found in the audit, verified in the real AppImage under `unshare -rn`): a fresh profile with no network failed with a bare "Load failed"; weights came from huggingface.co and the WASM from cdn.jsdelivr.net, fetched by the webview; the CSP did not cover that on WebKitGTK; the "ready offline" badge only meant "loaded in memory this session". Screenshots of that state: `voice-shots/a04-voice-settings-offline-netns.png`, `b01–b03`, `c01–c07` (pre-#114).
- After #114: Settings shows "Voice runs fully on this computer — no audio leaves it." and per-model "Installed — works offline / Not installed" with the real path and size; CSP `connect-src` lists no internet host for voice.
- The ramble filter is the only voice step that can touch a network, and only if enabled **and** the user chose Cloud mode in Settings → AI. Local/Hybrid talk to Ollama directly on loopback (never through the router, whose Hybrid fallback could use the cloud).

### Guard tests (fail the build)
`src/domain/stt/voiceNetworkGuard.test.ts`:
- static scan of `src/domain/stt`, `src/components/voice`, `sttStore.ts` for `fetch`/XHR/WebSocket/EventSource/sendBeacon/remote URLs and cloud-AI imports;
- Tauri CSP `connect-src` contains no huggingface/hf.co/CDN/https host;
- dynamic test: stubs fetch/XHR/WebSocket/sendBeacon, runs the real transcribe path in "desktop" mode, asserts zero network calls, `allowRemoteModels=false`, only `stt_*` Rust commands; a missing model fails with no download attempt;
- only `voiceAi/rambleChat.ts` may import the AI layer, and the ramble filter is gated by a setting whose default is `false`.

## 2. What each PR does

- **#112 (1cb9d8c)** deterministic disfluency cleanup: um/uh/er, stutters ("I I I want"), false starts/self-corrections (`full`), `verbatim` option, keep/remove lists. Preserves real repeats (`very very`, `had had`, `that that was`, `no no no`, `bye-bye`).
- **#113 (ca865b2)** accuracy: audio prep, decoder caps, retry-on-garbage, name hints from the Story Bible, safer chunk merge.
- **#114 (8370cfd)** local model store, no silent network, offline status in Settings, guard tests (Rust: `stt_whisper_*`; CSP; ORT served locally).
- **#115 (1dcd1d0)** repeat/loop collapse:
  - *Loops:* `and then… and then…` runs (3+), phrase loops (4+ reps, 3+ for ≥5-word units), recognizer word loops (6+, 12+ for laughter/knock/counting words like `ha`, `knock`, digits).
  - *Sentences:* exact and near-duplicates within an 8-sentence window; the most complete version is kept (a restarted-then-finished sentence keeps the finished one). A near-duplicate needs the shorter sentence to be (nearly) contained in the longer one with sim ≥ 0.9, containment, or prefix-restart (≥5 words). **Never** treated as repeats: sentences differing in a negation or a number, substitutions of a content word, quoted speech, sentences under 4 words, repeats more than 8 sentences apart.
  - UI: Settings → Voice "Repeated sentences and loops" (Collapse / Verbatim). After an insert a note says "N repeats removed" with **Show what was removed** and **Undo** (restores the original wording unless the inserted text was edited; then it says so). Removed text is also saved to **Set aside** (Settings → Voice; copy/remove/clear, local only).
- **#116 (5edb822)** opt-in ramble filter:
  - Heuristic pre-check (no AI): ≤20-word chunks; a chunk is vouched for only if every sentence names a Story Bible entity, uses title/genre/chapter-summary vocabulary, or is under 6 words. Vouched text is never sent.
  - The rest goes in batches of 8 chunks with tiny context: title, genre, ≤30 character/place names, ≤400 chars of the current chapter summary. Never the manuscript, never audio.
  - Strict JSON `[{"id":1,"label":"on|off|unsure"}]`; tolerates fences, prose, reordered keys and cut-off replies (complete pairs are salvaged); anything missing/garbled is `unsure`, never silently `on`.
  - Review dialog: every segment tagged On/Off/Unsure, off-topic/unsure highlighted and greyed, per-segment **Keep / Remove**, **Insert kept text (N)**, **Insert everything**, Cancel (saves all to Set aside). Off-topic and unsure are held out by default and **never deleted**; if inserting fails, the text goes to Set aside.
  - Model down/errors → everything is inserted and a toast says the check failed. While running, the tray shows "Checking for off-topic text…" plus "Local model — text stays on this computer." or "Transcript text is being sent to your cloud provider."
  - Cost wording: local = no cost; cloud = "uses a few of your tokens (billed by <provider>)".

## 3. Before / after on the TTS corpus (honest limits first)

**The corpus is synthetic.** It is Piper TTS (`en_US-lessac-medium`, `en_US-ryan-medium`) reading scripts that *contain* um/uh, stutters, false starts and repeats. TTS is clean, evenly paced audio; it is **not** real stuttering, hesitant or accented speech. Numbers show that the pipeline does what it is designed to on this input; they do not predict real-world WER. 94 items (70 single clips, 24 paragraphs), `base.en`, 1 CPU, no network, WER vs the intended clean text. Files: `/workspace/voice/*.json`, scripts `/workspace/voice-eval/` on the QA box (not in the repo).

### Accuracy (#113, as reported in that PR)
| | single clips (raw → after cleanup) | paragraphs |
|---|---|---|
| Before (no options, no padding) | 368% → 168% | 171% → 53% |
| Decoder caps + audio prep | 56% → 45% | 72% → 67% |
| + retry-on-garbage | 50% → 43% | 44% → 37.5% |

Runaway loops ("the the the…" ×hundreds, "[Music]") 7 → 0–1 per run. Repeat runs of the same config differ by 10–15 points (onnxruntime threading): small differences are noise. Tried and not shipped: fixed 8/12 s segmentation, beams=3, `repetition_penalty`, `small.en`.

### Cleanup and repeat collapse on the final Whisper outputs (this audit; `final_base.en_prep2fb.json`)
| set | raw | + light cleanup (#112) | + repeat collapse (#115) |
|---|---|---|---|
| 70 single clips | 49.5% | 46.2% | 46.2% |
| 24 paragraphs | 44.0% | 39.8% | 39.8% |

- Repeat collapse **changed none of the 94 real Whisper outputs**: after #113's decoder caps the engine produced no repeat loops on this corpus, and the scripts' own repeated sentences were transcribed with small wording differences or not at all. So #115 has **no measured accuracy effect** here; its value is for loops/restatements that do occur, which this corpus barely exercises.
- *False positives on clean text:* running collapse on the 94 *intended* texts flagged 4 items = the "pause1/pause2" scripts × 2 voices, which literally contain the same sentence twice back to back. That is the designed behavior (shown in the note, Undo, or Verbatim), not a bug, but it shows a deliberate adjacent repetition of a ≥4-word sentence will be collapsed.
- *Synthetic injected repeats* (text-level, not audio): 45 cases made from the non-pause paragraphs (sentence said twice, restarted-then-finished, `and then` loop, recognizer "Thank you." outro ×5, word loop ×8): **43/45 recovered exactly**, 0 false removals on the 45 clean versions. The 2 misses are restart cases where the finished sentence contains "nobody" (a negation word), which the guard deliberately refuses to merge.

### Ramble filter on the same corpus (mock model only)
10 story paragraphs from the corpus interleaved with 10 unrelated ramble sentences (taxes, insurance, football, dentist…), 449 words, 29 segments, driven through `classifyRambles` with `qa/harness/mock-ramble-ai.mjs`:
- heuristic vouched 3 of 29 segments (the corpus text rarely uses names/vocabulary), 26 were sent to the model in 4 calls, 4.5 KB of prompt for a 2.4 KB transcript (context is repeated per batch);
- all 10 ramble segments held out, 0 story segments held, every word accounted for in kept + Set aside.
- **The mock labels by keywords.** This proves plumbing, prompt size, fail-safes and UI; it says nothing about how accurate a real small model is. Real-model quality was **not** measured (no cloud key used).

## 4. Tests added
- vitest after #115: 342 files / 3221 tests; after #116: 349 files / 3300 tests (all passing). `repeatCollapse.test.ts` has 40 cases including adversarial legitimate-repeat cases (negation flip, numbers, name/noun substitution, laughter/knock/digits, `that that`, call-and-answer, far-apart refrain, quoted lines) and a 6,000-sentence scale/perf case.
- `rambleCorpus.test.ts`: real HTTP against a local mock (Ollama `/api/chat` and OpenAI shapes): rambles held, story kept, vouched text never sent, prompts < 2.5 KB, zero model calls for all-story text, truncated/garbage/HTTP-500 replies safe, local mode never touches the cloud router, no words lost.
- Other gates per PR (tsc, build, dialog-clip-audit 975/0, theme-audit pageErrors 0, ctxmenu edge 1240/0, clipboard 25/25, bg-sync 21/0, quiet-persist 8/0, insert-before 23/23, factions 9/0 + 4/0). #114 also ran cargo test (153) and fmt; #115/#116 did not touch Rust, so cargo was not rerun.
- Gate note: one #116 run showed 39 clip and 16 ctxmenu failures that disappeared on a freshly started Vite server (stale dev-server module state after edits mid-run); the code was identical.

## 5. Real-window evidence (AppImage built from main 5edb822)
Setup: `DreamCatcher_main_5edb822.AppImage` (sha256 `68e2be58561cd4efd00d271480d1c5fe4cdf4a1394c2ea02280d136bbd63d8ea`), started inside `unshare -rn` (own network namespace, loopback only; from inside it `curl https://huggingface.co` fails with "Could not resolve host"), throwaway `XDG_DATA_HOME=/workspace/vd/data-c`, only the side-loaded `whisper-base.en` folder in the model store, a local MOCK model (`qa/harness/mock-ramble-ai.mjs`, keyword labeling) on `127.0.0.1:11500` started in the same namespace, audio injected through a PulseAudio virtual mic (Piper TTS clips, recorded with Ctrl+Shift+Space). The real database `~/.local/share/DreamCatcher/dreamcatcher.db` was backed up first and its md5 was `6806b1a2fa854f2bb0038222d673987b` before and after (unchanged).

**Verified in the real window** (screenshots in `/workspace/DreamCatcher-QA/voice-shots/`, series `d` and `e`):
- Voice settings: `base.en` "Installed — works offline" at the side-loaded path; others "Not installed / Download once" (`d02`). Dictation then worked with **no network** (transcribed offline in the netns).
- Settings → AI: Ollama URL set to the loopback mock → "Ollama OK – 1 model(s)" (`d01`); status bar "Local Mode · Ollama connected".
- Voice settings show the Collapse/Verbatim select, the ramble checkbox (off by default, checked for the test), the plan line "Uses your local model (Ollama: mock-model) — text stays on this computer.", and the Set aside list (`d03`, `e07`).
- **Repeat collapse + note + Undo:** a spoken clip of the same sentence twice (1.4 s apart) was inserted once and the note "1 repeat removed" appeared (`e03`); "Show what was removed" listed "Said twice (reworded): We have to leave the…" (`e04`); **Undo** restored both sentences in the chapter (`e05`). The removed text is in Set aside as "Repeat".
- **Ramble filter review panel:** a clip with story / unrelated / story sentences opened "Review your dictation" with the local-model line, On topic / **Off topic** tags (`e02`). Clicking Keep on the off-topic segment changed the button to "Insert kept text (3)"; Remove put it back to (2) (per-segment toggles work). "Insert kept text (2)" inserted only the two story sentences (`e06`); the taxes/insurance sentence is in Set aside as "Off-topic" (`e07`).
- **What was sent to the model:** the mock's request log shows 4 ramble requests of 171–221 characters each (story title, genre, and only the segments the heuristic could not vouch for; the sentence naming "Greywater Point" was never sent). The same log shows one unrelated request from the app's existing background Story Bible sync (454 characters of chapter text, to the same local model); that is pre-existing behavior of that feature, not the voice filter.
- Status text: while checking, the tray shows "Checking for off-topic text…" (not separately screenshotted).

**Findings (real; findings 1 and 2 are addressed in the follow-up fix, section 9, which was NOT re-run in the real window):**
1. *ASR variants defeat the repeat guard.* In one run Whisper rendered two spoken copies as "…spiral stairs of a lighthouse. …spirals stairs of a lighthouse." ("the"→"a", "spiral"→"spirals"): **no collapse, no note** (`d06`), because the guard treats a changed content word as a different statement. In the clean-pause run the copies differed only by capitalization and collapsed. Fix idea: treat words ≥5 letters within edit distance 1 as the same word (keep negation/number words exact).
2. *A rambling aside glued into one sentence is not separable.* A clip without a pause between sentences came back as one long comma-joined sentence ("…at Greywater Point, any way I really need to pay my taxes… insurance, my role waited below…"). The heuristic vouches a chunk when any sentence names a story word, so the whole sentence was kept and never sent to the model. Fix idea: split long sentences at commas/"anyway" before the pre-check and do not vouch a long sentence on a single name hit.
3. Whisper output on TTS has odd capitalization ("Leave the Lighthouse Before the storm") and merged sentences when pauses are short; the decoder caps (#113) also make true loops rare, so repeat collapse mostly fires on restated sentences.

**Not demonstrated in the real window:** recognizer loops ("and then…" ×N, "Thank you." ×N) — the decoder caps keep Whisper from producing them on these clips, so loop collapse is covered by unit tests only; ramble filter in Cloud mode.

## 6. What is and is not verified
Verified (unit/integration tests in CI-less local gates): all behavior in sections 2 and 4, on Linux with Chromium for the smokes.
Verified by hand in the real WebKitGTK AppImage (offline netns, mock local model): section 5 items only.
Not verified: accuracy on real human speech (stutters, accents, noisy rooms); a real LLM's on/off-topic accuracy (only a keyword mock was used); cloud mode end to end (cloud base URLs must be HTTPS/allow-listed, so the local mock cannot stand in for it); the Vosk path; non-Linux platforms (out of scope).

## 7. Known limits
- Repeat collapse is tuned on written text and TTS; a deliberate back-to-back repeat of a ≥4-word sentence or a 3× chorus of ≥5 words will be collapsed (shown, Undo-able, Verbatim off-switch).
- The sentence guard still blocks merges when a negation/number word differs, and when a content word is swapped for a *different* word. Re-spellings are tolerated only as described in section 9 (a changed first letter, or a 5-letter substitution such as horse/house, still counts as different). Because this is a spelling test, a real one-letter change of meaning in a long word (e.g. a plural) is merged.
- A restart whose finished version adds a negation word ("The keeper whispered a name." then "…a name nobody remembered.") is still not collapsed (the 2 misses in the 43/45 injected test).
- Loop collapse matches exact words only; a loop whose copies Whisper re-spells is not collapsed.
- The ramble heuristic only skips the model for text that names Story Bible entries or uses summary vocabulary; ordinary prose without them is sent (in small prompts) when the filter is on. Clause splitting means a long, comma-rich sentence produces more (smaller) segments and so a few more model calls (section 9).
- A long sentence with no comma/dash/"anyway" cannot be split; there a name hit alone does not vouch for it, but the whole sentence is then held or kept as one unit.
- Removing a middle clause can leave the remaining text without its final full stop or with a dangling comma; it is Undo-able only through Set aside (no Undo on the note after a review).
- The review panel inserts at the anchor captured when recording started; text typed there meanwhile can shift the position.
- After the off-topic review the repeats note has no Undo (the removed repeats remain in Set aside).

## 8. Recommended next steps
1. Re-check section 9 in the real window (Whisper output for a glued and an ASR-variant clip) and with real human speech.
2. Try the ramble filter with a real small local model (e.g. a 3B Ollama model) on a recorded ramble sample and measure label accuracy; consider caching context per batch to cut prompt overhead.
3. Record real (non-TTS) disfluent speech from a few volunteers and rerun this evaluation.
4. Decide whether a restart whose continuation adds a negation word should collapse (it is safe by construction: every word of the shorter sentence is in the longer one).

## 9. Follow-up fix for findings 1 and 2 (unit/corpus evidence only)
**Repeat guard (`repeatCollapse.ts`).** When comparing two sentences, words are compared after re-spelling the second to the first where they are only an ASR variant: articles (a/an/the/this/that) are interchangeable; a 5+-letter word one insertion/deletion away (spiral/spirals, river/rivers) matches; a 6+-letter word with one substituted letter *not at the start* matches (forgotten/forgoten). Negation and number words are never fuzzed; the text that is kept or removed is never edited. Unit tests include the exact real case ("Elias climbed the spiral stairs of the lighthouse." / "…the spirals stairs of a lighthouse.").

**Ramble heuristic (`rambleFilter.ts`).** A sentence over 24 words is split into clauses (after , ; : — – and before "anyway", "any way", "by the way", "speaking of"; bits under 6 words merge into a neighbour) and each clause is its own segment, judged alone. A long sentence that is still whole is vouched only with 2+ different entries, or 1 entry + a strong story word. Short sentences behave exactly as before. A unit test uses the real glued Whisper sentence naming Greywater Point: only the "taxes … insurance" clause goes to the model and is held out; the story clauses are kept; with the model down everything is kept and rejoins byte for byte.

| Check (same corpus/scripts, same machine) | Before the fix | After the fix |
|---|---|---|
| Injected repeats on `final_base.en_prep2fb.json` (5 kinds × 9 paragraphs) | 43/45 recovered | 43/45 (same 2 negation misses) |
| False removals on the clean versions of those paragraphs | 0 | 0 |
| False positives on the 94 intended texts | 2 pause scripts (literal duplicates) | same 2 |
| Final-output cleanup effect (single / paragraphs) | 46.2% / 39.8% | 46.2% / 39.8% (unchanged; the same 2 pause scripts are the only items touched) |
| NEW: "said twice" with ASR re-spelling (the→a, one 6+-letter word gains/loses an "s") on the 9 paragraphs with 3+ sentences | 1/9 collapsed | 9/9 collapsed, 0 false removals on clean |
| Ramble mock corpus (10 interleaved rambles) | 10/10 held, 0 story held, 29 segments, 4 calls, 4.5 KB | identical |
| NEW: ramble glued into one comma-joined sentence (10 cases, keyword mock) | 4/10 held out, and those 4 also held the story clauses of the same sentence; 4 segments sent | 10/10 held out, 0 story clauses held; 27 segments sent in 10 calls |

Limits: the re-spelled-repeat cases are *my own mutation* of TTS text, not new recordings; only 9 paragraphs qualify; the glued cases are built by splicing, and the mock labels by keywords only, so none of this shows real-model accuracy. Clause splitting costs more segments (27 vs 4 on the glued set). The real-window re-check of this fix was not done.

## 10. Real-window re-check of #119 and a real small local model (2026-10-03)
**Window re-check** (AppImage built from main 424f350, sha256 `3b38410dcf6d21aa596a1361b2f27bafd134b3658e013c2d20b82b1956154b0f`; same setup as section 5: own network namespace with loopback only, throwaway data dir, side-loaded `base.en`, keyword mock model on 127.0.0.1:11500, Piper TTS clips played into a virtual mic; DB backed up first, real DB md5 `6806b1a2fa854f2bb0038222d673987b` before and after). Screenshots: `voice-shots/r01`–`r06`.
- **ASR-variant repeat** (`repeats.wav`, "Elias climbed the spiral stairs of the lighthouse." twice, then "Then he opened the heavy door and stepped inside."). Whisper returned four sentences: "…spiral stairs of a lighthouse. Elias climbed the spirals stairs of a lighthouse. Then he opened the heavy door and stepped inside. The air is of a lighthouse, then he opened the heavy door and stepped inside" (a made-up trailing duplicate; the transcript differs from the 2026-10-02 run, so ASR output is not stable between runs). The note said "2 repeats removed"; the list showed "Said twice (reworded): Elias climbed the spirals stairs of a lighthouse." (the spiral/spirals case) and "…Then he opened the heavy door and stepped inside."; Undo restored all four sentences (`r01`–`r03`); Set aside got two "Repeat" entries (`r06`). The pre-#119 collapse code (5edb822) run on the same transcript removes only the second one and leaves the "spirals" copy.
- **Glued ramble** (`ramble.wav`, no pauses). Whisper again returned one comma-joined sentence ("…at Greywater Point, any way I really need to pay my taxes before Friday and renew the car insurance, my role waited below holding the lantern." — "Mirelle" heard as "my role"). The review panel showed three parts: On topic (vouched by the name, never sent), **Off topic** (taxes), On topic. The mock's log shows only the last two parts were sent (196 characters: title, genre, the two clauses). "Insert kept text (2)" inserted "Elias climbed the spiral stairs of a lighthouse at Greywater Point, my role waited below holding the lantern."; the taxes clause is in Set aside as "Off-topic" (`r04`–`r06`). Before #119 the whole sentence was vouched and inserted without a check. Not tested in the window: a real model (the window used the keyword mock).

**Real small local model** (Ollama 0.34.4 on this CPU-only 8-core box, no cloud; the same prompt, temperature 0, `num_predict` 600 and `/api/chat` call the app makes; `classifyRambles` from the code under test). Synthetic text, not speech, except the last row.

| Test | llama3.2:3b (2.0 GB) | qwen2.5:1.5b (1.0 GB) |
|---|---|---|
| 10 name-free story + 10 ramble sentences (incl. subtle ones: standing desk, streaming subscription) | 10/10 rambles held, 0/10 story held | 8/10 held, 2 leaked, 6 story held, 13 segments `unsure` |
| 10 rambles interleaved with 10 generic TTS-corpus story paragraphs (no Story Bible link, so deliberately ambiguous) | 10/10 held; 32 of 299 story words held (11%) | 5/10 rambles held, 4 leaked; 95 story words held (32%) |
| 10 rambles glued inside one comma-joined story sentence | 10/10 held, 1 story clause also held | 9/10 held, 8 story clauses also held |
| The real Whisper text of the glued clip (title + genre only) | taxes clause off, story clause on, 0.6 s | both clauses `unsure` (held) |
| Latency per call (warm, 8 segments per call) | median 1.5–3.6 s, max 8.6 s (first call after a model switch is slowest) | median 0.4 s, max 4.1 s |

- llama3.2:3b is usable: nothing leaked in these sets, over-holding is limited to story sentences with no link to the Bible, and the user reviews held text (nothing is deleted). qwen2.5:1.5b is **not** usable here: it often labels only the first segment or answers `[unsure]`; with fail-safe parsing that means held (reviewed) text and some leaks.
- Found with the real models and fixed in #120 (3645039): (a) a ramble sentence was held together with the story sentence next to it because short sentences shared a segment; now every sentence of 6+ words is its own segment (story words wrongly held 80 → 32 of 299 on the same sets); (b) llama3.2:3b answers `[2,"off"]` / `[3,"on"]` lines and small models answer bare label lists — both were treated as `unsure`; now parsed (positional only when the count matches).
- Limits: 20–40 synthetic sentences, one run each; the sentences were written by the same author as the keyword lists, so they are easier than real tangents; no real human speech; the prompt does not include chapter text beyond the summary, so unlinked story sentences are held; CPU-only latency; cloud models not tested. Next: test a 7–8B model; collect real dictated rambles. (Retrying unsure segments one by one was done afterwards, section 11.)

## 11. Re-check of unsure segments, one at a time (this PR)
**What it does.** When the ramble filter is on and the batch answers leave a segment `unsure` (the model said so, or the reply was cut off, garbled or had the wrong number of answers), each such segment is asked again alone: the same tiny context (title, genre, ≤30 names, ≤400-char chapter summary), the segment text only, a one-word system prompt, `max_tokens` 12. At most 8 extra calls per dictation (`recheckMax`, 0 = off); after one failed call no more are tried. An answer of `on`/`off` becomes the segment's label (off = held, on = kept); a still-unsure answer, junk, an unanswered (capped) or failed segment stays held for review. Nothing is deleted or auto-removed, and `on`/`off` batch answers are never re-asked. It uses the same chat function as the batch (local Ollama unless the user chose Cloud mode), so privacy wording and cost rules are unchanged. The review dialog says e.g. "3 unclear parts were re-checked one at a time (2 settled, 1 still unclear; 4 not re-checked (limit reached))". Off by default with the ramble filter.

**Tests.** vitest: 11 unit tests with a fake model (settled labels, wrong-count batch, cap, `recheckMax`, all-unsure, failed call stops, prose never read as a label, empty text, batch failure), 5 over real HTTP against the local mock (wrong-count batch repaired, 12-token cap and unchanged 600 for batches, cap holds, failing re-checks, cloud router untouched), plus chat/token-cap, post-dictation and dialog tests. The harness mock `qa/harness/mock-ramble-ai.mjs` now answers one-segment re-checks (and `MOCK_BATCH_UNSURE=1` makes batches unsure). Not run in the real window.

**Measured with real Ollama models** (CPU only, same sets and scripts as section 10, 3 runs each, "before" = main at 3645039 (#120), "after" = this PR; a model's replies differ slightly between runs even at temperature 0):

| Set | llama3.2:3b before → after | qwen2.5:1.5b before → after |
|---|---|---|
| 20 sentences (10 story, 10 ramble): rambles held | 10/10 → 10/10 (all runs) | 7–8/10 → 8/10 |
| same: rambles leaked | 0 → 0 | 2–3 → 2 |
| same: story sentences wrongly held | 0, 1, 1 → 0, 0, 0 | 6, 2, 2 → 1, 1, 1 |
| same: segments still unsure | 0, 3, 3 → 0, 0, 0 | 12, 4, 4 → 0, 0, 0 |
| same: model calls (extra re-checks) | 3 → 6 (3) | 3 → 7 (4) |
| same: extra latency | re-check calls ≈0.5 s each (median call 0.5–0.7 s, warm) | ≈0.1 s each |
| 10 rambles in generic paragraphs: story words held (of 299) | 29, 16, 16 → 16, 16, 16; extra calls 0 | 170, 85, 93 → 117, 68, 68; extra calls 8 (cap hit) |
| 10 rambles glued in one sentence: rambles held | 10/10 → 10/10 | 10/10 → 9, 7, 8 of 10 |
| same: story clauses also held | 1 → 1 | 9–10 → 2 |
| same: extra calls | 0–1 | 18–21 over 10 dictations |

- With llama3.2:3b the re-check mostly has nothing to do (it seldom answers unsure); where it did (a cold first run and two later runs: 3 segments each) it settled all of them correctly and removed the stray over-holds, at about 0.5 s per segment.
- With qwen2.5:1.5b it removes most over-holding (story clauses held 9–10 → 2 of 10) but **it also lets some rambles through** (glued set: 10/10 held → 7–9/10): a small model that was unsure sometimes says `on` alone, and an `on` is not reviewed. That is the cost of settling labels; the earlier verdict stands that a 1.5B model is not a good fit.
- Limits: 20–46 synthetic segments per run, written by the same author as the keyword lists; the model labels are single answers, not calibrated; the 8-call cap was hit on the longer set; no real speech; cloud not measured; CPU-only latency.
