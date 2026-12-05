# Design 05 — AI routing · shell honesty · History apply integrity · STT · import/export · series/canvas durability

**Status:** Product + engineering design discussion (no code)  
**Date:** 2026-08-02  
**Audience:** Implementers closing Wave 1 trust gaps; product for open questions  
**North star:** [`docs/plans/HOW-IT-SHOULD-WORK.md`](../../HOW-IT-SHOULD-WORK.md)  
**Audits:**  
- [`features/09-ai-routing-history-shell.md`](../features/09-ai-routing-history-shell.md)  
- [`features/10-stt-import-backend.md`](../features/10-stt-import-backend.md)  

**Scope of this note:** Honest hybrid routing, status chrome, Replace safety, export secret-scan / deleted images, offline STT, and what belongs in `.zip` vs SQLite vs localStorage.  
**Out of scope:** Tool-specific prompt quality, purple-diff polish, Draft preflight, Analyze pipeline redesign (other design docs).

---

## 0. Framing

DreamCatcher’s trust model is:

```
Intent → Propose → Review → Apply (or not)
```

plus:

- **Offline is honest** — never pretend a generation ran, never hide cloud use.  
- **Manuscript is sacred** — apply paths must not corrupt ranges.  
- **Keys never travel** with project data.  
- **Portability without secrets** — export restores the writer’s world, not their API keys.

Audits 09 and 10 show the **core plumbing is sound** (canUseAi parity, selection freeze, secrets outside SQLite, STT anchors, soft-delete for docs). The remaining failures are mostly **honesty, apply integrity, and durability consistency** — the places where green UI and “export worked” can still surprise or destroy work.

This design groups decisions into themes, recommends product defaults, and prioritizes **P0–P3**. Open **product questions** are collected at the end of each theme and again in §12.

---

## 1. Theme map (what we’re deciding)

| Theme | Audit IDs | North-star sections | Primary risk |
|-------|-----------|---------------------|--------------|
| Silent hybrid fallback | H1, M5–M6, L1 | §9.3–9.4, privacy framing | Cloud used without consent signal; cost/quality surprise |
| Hybrid map gaps | H2, H2b | §9.3 tool overrides | Unroutable tools; wrong cost attribution |
| Status honesty | H3, H5, L2, L4 | §9.2 | Badge says “ready” while tool or backend differs |
| Replace integrity / stale ranges | C1, C2, H4, M1 | §1.2, §1.4, §8 | Silent manuscript corruption |
| Export secrets false positives | EXP-01 | §4.6, §11 checklist | Fiction prose blocks export |
| Deleted images in zip | EXP-02 | §6.1 restore fidelity | Trash reappears after export/import |
| STT offline | STT-01, STT-02 | §0 offline-first, §9 | “Offline” first dictation needs network |
| Series not in project zip | GAP-01, Q-01 | §6.1 full project restore | Series/codex lost on move |
| localStorage vs SQLite | GAP-01, BRW-01, REC-01 | offline desk durability | Canvas/Series/Draft wipe while manuscripts survive |

---

## 2. Silent hybrid fallback

### 2.1 Current behavior (from audit 09)

In **Hybrid** mode, the router can switch backends without any user-visible signal:

| Path | What happens | Card / toast? |
|------|----------------|---------------|
| Local-mapped tool, Ollama **marked down**, key present | Pre-call route to cloud | Status may say fallback; **History silent** |
| Local-mapped tool, Ollama throws, key present | Post-error cloud chat | **Silent** |
| Cloud-mapped tool / runCloudChat, missing key | Immediate Ollama (no throw) | **Silent “wrong backend success”** |
| Cloud throws | Ollama if up | **Silent** |
| VisualizeNeedsGrok / Abort | No fallback (correct) | — |

Excluded fallbacks are good. The problem is **successful** cards that look like intentional Local or Cloud work when they were not.

### 2.2 Why it violates the north star

- §9.3: Force-Grok / overrides should **show which backend will run**.  
- §9.4: Hybrid failure messaging (“Local fallback unavailable…”) is specified and **not on cards**.  
- Privacy framing: cloud is optional and used when the writer chooses Cloud/Hybrid **and runs a tool** — silent switch still uses cloud under Hybrid, but the writer cannot **audit** which run paid or left the machine.  
- Offline-first delight: “100% Local” is a product promise; hybrid fallback without a chip undermines trust even when mode is Hybrid.

### 2.3 Design principles

1. **Fallback may remain on by default** (resilience is a feature) **if and only if** it is visible.  
2. **Visibility layers** (all cheap; prefer stacking):  
   - **History card chip** always: `Local · {model}` or `Cloud · {provider}` after complete.  
   - **Fallback flag** when path ≠ hybrid map intent: e.g. `Fell back to Cloud` (amber, not error).  
   - **Optional one-shot toast** per session first fallback: “Used Cloud because Ollama failed.”  
3. **Fail closed for explicit intent:**  
   - User mapped tool → **Cloud**, no key → **error card**, not silent Ollama.  
   - User mapped tool → **Local**, Ollama down, no key → offline error (already close to canUseAi).  
   - User mapped tool → **Local**, Ollama down, key present → either pre-call cloud **with badge** or optional “never auto-fallback” (see Q-hybrid-1).  
4. **Streaming honesty:** if partial Ollama tokens then cloud restart, card should not present a seamless single stream as one backend; either clear content with a “switched provider” note or dual-phase status (`streaming · local` → `streaming · cloud fallback`).

### 2.4 Recommended product default

| Setting | Default | Rationale |
|---------|---------|-----------|
| Auto-fallback Hybrid | **On** | Matches current resilience; writers in Hybrid accepted dual backends |
| Surface provider on every card | **On, non-optional** | Privacy + cost + quality audit |
| Surface fallback reason string | **On** when fallback | Trust without blocking work |
| “Never auto-fallback” toggle | **Off** by default; Settings → AI advanced | Power users / pure local within Hybrid |
| Missing key on cloud-mapped tool | **Fail loud** | Map means intent; silent Ollama lies |

### 2.5 Data to store on HistoryCard (minimal)

```
providerUsed: "ollama" | "grok" | "openai" | "anthropic" | "gemini" | "custom" | …
modelLabel?: string          // e.g. llama3.1, grok-…
routedAs: "local" | "cloud"  // final side
fallback?: {
  from: "local" | "cloud"
  reason: "ollama_down" | "ollama_error" | "cloud_error" | "missing_key_reroute" | …
}
forceProvider?: string       // if user forced
```

UI: chip under label; tooltip with reason. No API keys, no raw error dumps.

### 2.6 Priority

| Priority | Work |
|----------|------|
| **P0** | Record `providerUsed` + `fallback` on complete/error cards; show chip in HistoryCardView |
| **P0** | Fail loud when hybrid map says cloud but key missing (stop silent Ollama success) |
| **P1** | Pre-call cloud when Ollama down: still show “Cloud (Ollama offline)” on card + optional toast |
| **P1** | Settings: “Never auto-fallback” |
| **P2** | Streaming dual-phase note when post-error switch mid-stream |
| **P3** | Analytics-ready tool id consistency (ties to hybrid map §3) |

### 2.7 Product questions

| ID | Question | Options | Recommendation |
|----|----------|---------|----------------|
| **Q-hybrid-1** | Auto-fallback default? | A) On + visible (rec) · B) Opt-in · C) Off always | **A** — Hybrid implies resilience; silence is the bug |
| **Q-hybrid-2** | Always show provider chip even without fallback? | A) Always (rec) · B) Only on fallback · C) Settings only | **A** — privacy framing needs audit trail |
| **Q-hybrid-3** | Cloud-mapped + no key? | A) Fail card (rec) · B) Silent Ollama · C) Prompt for key | **A** |

---

## 3. Hybrid map gaps

### 3.1 Current map

**UI-routable (`HYBRID_ROUTABLE_TOOLS`):**  
write, rewrite, chat, brainstorm, describe, expand, draft, feedback, visualize, analyze, continuity.

**Defaults:** core prose/tools → **local**; draft, feedback, visualize → **cloud**.  
**Unknown tool string → local** (`?? "local"`).

### 3.2 Unlisted / mis-aliased tools (audit H2 / H2b)

| Tool id | Hybrid UI? | Effective default | Apply notes |
|---------|------------|-------------------|-------------|
| plugin | no | local | Cannot force cloud without code |
| sensory | no | local | Replace allowlist; long-select C1 risk |
| quickEdit | no | local | Replace allowlist |
| shrink | no | local | Insert only |
| worldmap | no | local | Map re-apply |
| canvas | no | local | Confirm apply |
| toneRestyle | no | local | Replace allowlist |
| bible-suggest | n/a | **via `tool: "write"`** | Wrong attribution |

### 3.3 Design options

**Option A — Expand hybrid UI (full honesty)**  
Add rows for: plugin, sensory, quickEdit, shrink, worldmap, canvas, toneRestyle.  
Defaults: sensory/quickEdit/toneRestyle → **local** (like rewrite); plugin → **local**; shrink → **local**; worldmap/canvas → **local** or **cloud** if heavy (product pick).

**Option B — Collapse + document**  
Keep UI map small; treat unlisted as **always local** permanently; Settings help text: “Plugins and Sensory always use Local in Hybrid unless you switch whole mode to Cloud.”  
Still fix **bible-suggest** alias (not a map row — a real tool id).

**Option C — Grouped overrides**  
UI groups: “Prose tools”, “Story tools”, “Plugins (all)”, “Visualize” — fewer controls, covers gaps.

### 3.4 Recommended default

| Decision | Choice | Why |
|----------|--------|-----|
| Map strategy | **Option A for selection-adjacent tools** (sensory, quickEdit, toneRestyle) + **Option C for plugins** (single “Plugins” row) | Writers who put rewrite on Cloud expect Sensory/Quick Edit the same; plugins are one power bucket |
| shrink / worldmap / canvas | Add to map **or** document as fixed local in Settings help (P2) | Lower frequency; fixed local OK if labeled |
| bible-suggest | **Own `tool: "bible-suggest"`** | Cost, hybrid, analytics honesty — **P1** |
| Unknown future tools | Keep `?? "local"` but log once in dev; require map entry for any shipped tool | Prevent silent new gaps |

### 3.5 Priority

| Priority | Work |
|----------|------|
| **P1** | Stop `bible-suggest` / chapter-title helpers from calling `tool: "write"` |
| **P1** | Hybrid UI: sensory, quickEdit, toneRestyle (mirror rewrite default) |
| **P2** | Hybrid UI: plugins (group), shrink, worldmap, canvas — or permanent-local help copy |
| **P3** | Exhaustive registry test: every `callAI({ tool })` id ∈ map ∪ documented-local set |

### 3.6 Product questions

| ID | Question | Recommendation |
|----|----------|----------------|
| **Q-map-1** | Expand hybrid UI to sensory / quickEdit / plugin / shrink / worldmap / canvas? | **Yes for sensory/quickEdit/toneRestyle/plugins**; others optional |
| **Q-map-2** | Default for plugin hybrid source? | **local** (privacy; power users switch) |
| **Q-map-3** | Draft stays cloud-default? | **Yes** (heavy generation) unless product wants local-first Draft |

---

## 4. Status honesty (shell / toolbar / sidebar)

### 4.1 Current vs product copy

| Condition | Code pill (approx) | Product §9.2 wants |
|-----------|--------------------|---------------------|
| Local + Ollama up | `Local Mode • Ollama connected` | `100% Local · Ollama connected` |
| Hybrid + Ollama up | `Hybrid • Ollama connected` | `Hybrid · Local ready` |
| Hybrid + Ollama down + key | `Hybrid · cloud fallback` | `Hybrid · Cloud ready` |
| Hybrid neither | `Hybrid · offline` | (same spirit) |
| Cloud + key | `{Provider} connected` | `{Provider} ready` / connected |
| Cloud no key | `{Provider} not connected` | same |

**Readiness parity is correct** (`connected` ↔ `canUseAi`). The bugs are **copy**, **overclaim**, and **split chrome**.

### 4.2 Honesty rules (design contract)

1. **One vocabulary** across StatusBadge, RightSidebar pill, any future footer: middle-dot `·`, not mixed `•`/`·`.  
2. **“Ready” means can run text AI under current mode** — not “cloud API health checked.”  
3. **Cloud key present ≠ “connected to API”.** Prefer:  
   - `Cloud · Grok ready` (key present)  
   - `Cloud · Grok not configured` (no key)  
   - Optional later: `Cloud · Grok error` only after a failed live probe (P3).  
4. **Hybrid wording must not imply failure when healthy:**  
   - Ollama up → `Hybrid · Local ready`  
   - Ollama down, key present → `Hybrid · Cloud ready` (not “fallback” in the **steady-state** badge)  
   - “Fallback” language reserved for **per-generation** card chips (§2), not the global pill when hybrid is simply using the only available side.  
5. **Toolbar mode chip** (`Hybrid Mode` / `Grok Mode`) must not look “all green” when offline: either append readiness (`Hybrid · offline`) or dim + tooltip pointing at StatusBadge.  
6. **Image readiness is separate:** green text AI does not imply Visualize. Tooltip / Visualize panel already partial; shell should not claim “AI ready” for images. Prefer a secondary line or Visualize-only gate copy (§9.3 image gate).

### 4.3 Recommended label table (canonical)

| Mode | Ollama | Key | Pill |
|------|--------|-----|------|
| local | up | — | `100% Local · Ollama connected` |
| local | down | — | `Local · Ollama offline` |
| cloud | — | yes | `Cloud · {Provider} ready` |
| cloud | — | no | `Cloud · {Provider} not configured` |
| hybrid | up | any | `Hybrid · Local ready` |
| hybrid | down | yes | `Hybrid · Cloud ready` |
| hybrid | down | no | `Hybrid · offline` |

Footer (if shown): model name / “image: needs Grok or OpenAI” when relevant.

### 4.4 Priority

| Priority | Work |
|----------|------|
| **P0** | Unify pill strings with table above; fix TRACKER / product drift |
| **P1** | Toolbar mode chip reflects offline (same `connected` source) |
| **P1** | Document “ready = key present / Ollama poll” vs live health in Settings help |
| **P2** | Visualize image-ready hint near status or in More Tools row |
| **P3** | Optional live cloud ping; bullet separator cleanup |

### 4.5 Product questions

| ID | Question | Recommendation |
|----|----------|----------------|
| **Q-status-1** | Steady-state hybrid when only cloud works: “Cloud ready” vs “cloud fallback”? | **Cloud ready** on pill; “fallback” only on History cards |
| **Q-status-2** | Cloud “connected” vs “ready”? | **ready** (no live probe) |
| **Q-status-3** | Show model name in badge always? | Footer/tooltip **P2**; pill stays short |

---

## 5. Replace integrity & stale ranges

This is the **highest manuscript-safety** cluster (audit C1, C2, M1, H4).

### 5.1 Failure modes

#### C1 — Windowed prompt + full-range Replace

- Prompt sees ~first **1200 words** (`windowSelection`).  
- Card stores **full** `sourceFrom`/`sourceTo` + full `beforeSnippet`.  
- Replace deletes entire selection and pastes short model output → **tail of selection destroyed**.

#### C2 — Stale / unbound ranges

- No clamp to `doc.content.size`.  
- No re-check that live text at range equals `beforeSnippet`.  
- No `documentId` binding on card.  
- User edits between generate and Replace → wrong prose replaced.  
- Preview clear restores card snapshot, not live doc (related risk). *(Resolved PR #60: Preview is a decoration; the document is never changed, so Clear restores nothing.)*  
- Replace failure falls through to live selection with flash still “Replaced.”

#### M1 — Cursor-expand PM math

- Cursor expand builds chunk via string indices then `chunkTo = chunkFrom + chunk.length` — wrong vs ProseMirror positions → misaligned Replace even without edits.

#### H4 — Describe on Replace allowlist

- Describe/related-words output is often **not** in-place prose. One-click Replace is accidental damage (user-initiated, but affordance too strong).

### 5.2 Design principles

1. **Replace must only cover what the model was asked to rewrite** (or what the writer explicitly confirms).  
2. **Stale range = refuse or re-bind**, never silent wrong-range mutate.  
3. **documentId** on every range-bearing card; refuse apply if active doc ≠ card doc (or open that doc with confirm).  
4. **Describe (and synonym lists)** should not share Rewrite’s Replace prominence.

### 5.3 Policy matrix (recommended)

| Situation | Replace behavior |
|-----------|------------------|
| Exact selection, not truncated, range matches `beforeSnippet` | Replace range (current happy path) |
| Truncated window (`truncated === true` or windowed length < full) | **P0:** store **windowed range** for apply **or** disable Replace with explanation; prefer **narrow range + chip** “Model saw first N words” |
| Live `textBetween(from,to) !== beforeSnippet` (normalize whitespace optional) | **Refuse** with flash: “Text changed — select again or Insert”; optional “Replace current selection” secondary |
| Offsets out of bounds | **Clamp refuse** (do not partial-apply); same flash |
| Card `documentId` ≠ active document | Refuse or “Open chapter & replace?” confirm |
| Describe / related-words | **Demote Replace**: hide primary Replace **or** confirm dialog; prefer Copy / Insert |
| Expand / rewrite / sensory / quickEdit / toneRestyle | Keep Replace; Insert-after when rangeOk |
| Continuity / feedback / write | Remain off allowlist |

**C1 product choice (lock recommendation):**

| Option | Pros | Cons |
|--------|------|------|
| **A. Narrow replace range to window** | Safe default; matches model view | Tail of selection stays old (may look incomplete) |
| **B. Disable Replace when truncated** | Zero silent loss | Writer must Insert/Copy; friction on long scenes |
| **C. Confirm dialog** | Explicit | Dialog fatigue; easy to confirm-wrong |
| **D. Expand model window to full selection** | No truncation | Cost/latency; may break budgets |

**Recommendation: A + visible chip** (“Rewrote first ~N words”). B as secondary if range cannot be computed. Never full-range Replace after truncated prompt (**kills C1**).

### 5.4 Apply algorithm (target)

```
onReplace(card):
  if tool not allowlisted → deny
  if card.documentId && card.documentId !== activeId → confirm open or abort
  if truncated → use windowedFrom/windowedTo (not full selection)
  clamp from,to to doc
  if from >= to → abort
  live = doc.textBetween(from, to)
  if !snippetMatch(live, card.beforeSnippet) → abort with recovery actions
  clearPreview if any
  replaceRange(from, to, card.content)
  success flash
```

`snippetMatch`: exact first; optional collapse whitespace for PM quirks (tests).

### 5.5 Priority

| Priority | Work |
|----------|------|
| **P0** | C1: never Replace full range when prompt was windowed — narrow or disable |
| **P0** | C2: snippet match + bounds clamp + documentId on range cards |
| **P0** | Tests: windowed+Replace; stale beforeSnippet; wrong documentId |
| **P1** | M1: cursor-expand uses PM positions, not string length |
| **P1** | H4: Describe Replace demoted / confirm |
| **P2** | ~~Preview restore vs live doc policy documented + tested~~ Done PR #60: decoration-only Preview (no restore); tested for every save path |
| **P2** | Replace failure: no silent live-selection fallback without saying so |
| **P3** | Hash-based match for huge snippets |

### 5.6 Product questions

| ID | Question | Recommendation |
|----|----------|----------------|
| **Q-replace-1** | Truncated rewrites: narrow range / disable / confirm? | **Narrow range + chip**; disable if narrow unknown |
| **Q-replace-2** | Stale snippet: refuse only vs offer “use live selection”? | **Refuse primary**; secondary action “Replace selection” |
| **Q-replace-3** | Describe Replace? | **Confirm or hide**; Copy/Insert first |
| **Q-replace-4** | Keep & continue insert at cursor (moved far)? | Accept Write semantics; optional “insert after source” later |

---

## 6. Export secrets false positives (EXP-01)

### 6.1 Current state

- Keys live in `secrets.json` (0600), never SQLite — **correct**.  
- Payload type has **no** secret fields — **correct**.  
- `assertNoSecrets` scans serialized export with broad regexes (`Authorization`, `api key`, `sk-…`, etc.) — **hard-fails** export.  
- Fiction prose often contains those strings → **legitimate export blocked**.

### 6.2 Design principles

1. **Structural exclusion is the primary control** (no secret fields; history data-URLs stripped; settings keys not in payload).  
2. **Content scan is defense-in-depth**, not the only gate — and must not punish novels.  
3. **Writer’s work ships**; if a scan fires, prefer **warn + Export anyway** over hard block for manuscript-like fields.  
4. **Hard block** remains appropriate for accidental inclusion of known secret **shapes in secret-shaped slots** (if any ever appear) or explicit `secrets.json` filename / key JSON maps.

### 6.3 Recommended policy

| Layer | Behavior |
|-------|----------|
| Type / builder | No secret fields ever (keep) |
| History sanitizer | Strip data-URL images (keep) |
| Scan targets | Prefer scanning **plugin custom code**, **settings-shaped JSON**, **export envelope keys** — not full chapter bodies with the same severity |
| Prose body / Bible / History text | Soft patterns only: e.g. high-entropy `sk-` with length + charset **or** warn UI |
| On match in prose | Modal: “Possible secret-like text in chapter X / card Y. Export anyway / Cancel / Show location” |
| On match in structural/secret slot | Hard fail (should be unreachable) |
| Import validate | Same soft/hard split; never re-introduce keys |

**Pattern hygiene:**

- Drop bare `/Authorization/i` and bare `/api[_-]?key/i` as hard-fail on full archive.  
- Keep hard-fail for `secrets.json` string as file path, explicit key maps, `xai-` high-entropy tokens if still useful.  
- `sk-` pattern: require minimum entropy / length; still soft-warn in prose (crypto dialogue, placeholder keys in fiction).

### 6.4 Priority

| Priority | Work |
|----------|------|
| **P0** | Stop hard-fail on common prose (`Authorization`, “API key” dialogue) |
| **P0** | Tests: export chapter containing those strings succeeds |
| **P1** | Warn UI with location + Export anyway |
| **P2** | Narrow scan to high-risk payload slices |
| **P3** | Entropy-based detector for paste accidents |

### 6.5 Product questions

| ID | Question | Recommendation |
|----|----------|----------------|
| **Q-exp-1** | Soft-warn vs hard-block for prose matches? | **Soft-warn + Export anyway** |
| **Q-exp-2** | Ever scan chapter bodies? | **Optional soft only**; structural guarantees primary |

---

## 7. Deleted images in zip (EXP-02)

### 7.1 Bug

`collectImageBundle` lists all project images including `deletedAt` set → soft-deleted images reappear after export/import. Undoes Recycling Bin trust.

### 7.2 Design

| Rule | Behavior |
|------|----------|
| Export image index | **Only** `!deletedAt` |
| Export blobs | Only for non-deleted index entries |
| Import | Restore only what archive contains (no change) |
| Soft-deleted docs | Already excluded from live list — keep |
| Purge vs export | Purged images already gone — N/A |

No product ambiguity: **trash must not travel in portable archives** unless we add an explicit “include bin” advanced option (default off; not needed for v1).

### 7.3 Priority

| Priority | Work |
|----------|------|
| **P0** | Filter `!deletedAt` in `collectImageBundle` + index in archive |
| **P0** | Test: soft-delete image → export → import → image absent |
| **P2** | Optional advanced “include recycling bin” (default off) — only if support asks |

### 7.4 Product questions

| ID | Question | Recommendation |
|----|----------|----------------|
| **Q-exp-3** | Include soft-deleted images in export? | **No** (default forever) |

---

## 8. STT offline (STT-01 / STT-02)

### 8.1 Contract vs reality

| Intent | Reality |
|--------|---------|
| Voice independent of AI keys | **True** |
| Offline-first writing partner | Whisper **first download** needs network (`allowLocalModels = false` → HuggingFace) |
| After model cached | Offline Whisper works |
| Vosk on desktop | Offline after model download; **not** used by `"auto"` |
| `"auto"` engine | Always Whisper (Vosk unused unless explicit) |

### 8.2 Design principles

1. **Never claim “works offline” for Voice until a model is actually present.**  
2. **First-run path is honest:** Settings → Voice shows download status; first Mic without model opens setup, not a mysterious hang.  
3. **Prefer local packs:** Vosk and/or vendored Whisper weights for true air-gap installs.  
4. **`"auto"` must mean something real** or be renamed.

### 8.3 Recommended product behavior

| State | Mic / UI |
|-------|----------|
| No model, online | Prompt: “Download voice model for offline use” → download → then record |
| No model, offline | Amber: “Voice needs a one-time model download (or install Vosk). Connect once or use Settings → Voice.” |
| Whisper cached or Vosk ready | Full offline dictation |
| Engine `auto` | Prefer: if Vosk installed and low RAM → Vosk; else Whisper if cached; else guide download (**Q-stt-2**) |
| Engine `whisper` / `vosk` | Explicit |

**Status honesty parallel:** Voice readiness is **not** the AI status pill; optional small Voice readiness in Settings or mic tooltip (`Voice · ready offline` / `Voice · download required`).

### 8.4 Priority

| Priority | Work |
|----------|------|
| **P1** | Surface offline readiness before first record; no silent network pull mid-dictation without copy |
| **P1** | Settings: clear “Download for offline” for Whisper + Vosk; gate “offline ready” badge |
| **P2** | Wire `sttResolveEngine` for `"auto"` (RAM / installed Vosk) or rename Auto → Whisper |
| **P2** | STT-03 spacing / double-clean polish |
| **P3** | STT-04 pointer capture; STT-05 failed PCM retention policy UI |

### 8.5 Product questions

| ID | Question | Recommendation |
|----|----------|----------------|
| **Q-stt-1** | Block first Mic until model ready, or allow auto-download with banner? | **Banner + explicit download CTA**; don’t start capture that will fail offline |
| **Q-stt-2** | Should `"auto"` pick Vosk on low RAM? | **Yes** when Vosk installed; else Whisper |
| **Q-stt-3** | Ship Whisper weights in installer? | **Ideal for air-gap**; size tradeoff — P2 product |

---

## 9. Series not in `.zip` (and related portability)

### 9.1 Gap (GAP-01 / Q-01)

**In `.zip` today:** project meta, documents, Bible, History (sanitized), Canvas cards, plugins, images.

**Not in `.zip`:**

- Series membership / Series Codex / timeline / book synopses  
- Draft scenes / draft settings  
- World Map graph  
- Promise tracker / continuity extras  
- Analyze pending review  

Series has a **separate JSON** export path (codex/membership only) — good for multi-book packs, bad for “one zip = whole project world.”

### 9.2 Design principles

1. **Portability expectation:** writers believe “export project” moves **the story**, not just chapters + Bible.  
2. **Multi-project series** cannot fully embed every sibling manuscript in one project zip — membership is a **pointer**.  
3. **Never put secrets** in any expanded payload.  
4. **Versioned optional sections** so old importers ignore unknown fields.

### 9.3 Recommended payload evolution (product shape)

```
ProjectZipPayload v2 (additive):
  ...v1 fields...
  seriesMembership?: {
    seriesId, seriesName, orderIndex,
    // codex slice optional:
    sharedCodex?, bookSynopsisForThisMember?
  }
  draft?: { scenes, settings, ... }
  worldMap?: { nodes, edges, ... }
  // promises?: ...
```

| Section | Include in project export? | Notes |
|---------|----------------------------|-------|
| Draft scenes + settings | **Yes (P1)** | Project-scoped; high value; currently localStorage-only risk |
| World Map | **Yes (P1)** | Project-scoped |
| Series membership stub | **Yes (P1)** | Enough to re-link if series exists; import creates orphan membership proposal |
| Full Series Codex | **Optional / separate** | Multi-book; keep series JSON export as source of truth for whole series |
| Analyze pending | **No** | Ephemeral propose state |
| Recycle bin | **No** (see EXP-02) | |

**Import behavior for series stub:**

- If series id exists → offer “Add this book back to series X”.  
- If not → offer “Create series from stub” or ignore.  
- Never auto-mutate other members’ manuscripts.

### 9.4 Priority

| Priority | Work |
|----------|------|
| **P1** | Add draft + worldMap to project zip (project-local state) |
| **P1** | Series membership stub in project zip + import offer |
| **P2** | Unify series full export docs with project export UX (“what’s included”) |
| **P3** | Promises / continuity extras if product wants |

### 9.5 Product questions

| ID | Question | Recommendation |
|----|----------|----------------|
| **Q-zip-1** | Full project portability: series + draft + world map? | **Draft + map yes**; series **membership stub yes**, full codex via series export |
| **Q-zip-2** | Import series stub auto-join? | **Offer confirm**, never silent |

---

## 10. localStorage vs SQLite for canvas / series / draft

### 10.1 Current durability matrix (audit 10)

| Data | Tauri durable store | Wipe risk |
|------|---------------------|-----------|
| Projects / docs / Bible | SQLite | Low |
| Images | Disk + index | Low |
| Secrets | secrets.json 0600 | Low |
| History | (as implemented — typically project-adjacent) | Check if durable — treat as product data |
| **Canvas** | **localStorage** even on Tauri | Webview / site data clear loses canvas |
| **Series** | **localStorage** | Same — manuscripts remain, series ghosts/lost |
| **Draft scenes** | **localStorage** | Same |
| Recycle local trash (canvas/draft) | localStorage | Same |
| Browser preview | memory/localStorage everything | Expected ephemeral |

This is the **largest offline-desk inconsistency**: SQLite survives; “story planning” surfaces do not.

### 10.2 Design principles

1. **If it’s project story data, it belongs next to the project** (SQLite or project files), not browser storage.  
2. **localStorage is OK for pure UI chrome** (toolbar pins, last panel width) — not for Canvas boards, Draft scenes, Series codex.  
3. **Migration must be non-destructive:** read localStorage → write SQLite → verify → then stop writing LS (or dual-write briefly).  
4. **Export/import (§9)** should align with the durable store so round-trip doesn’t depend on the same machine’s LS.

### 10.3 Target architecture

| Entity | Target store | Keying |
|--------|--------------|--------|
| Series + membership + codex | SQLite (new tables) or `series` domain in db crate | series id; members → project ids |
| Canvas cards | SQLite per projectId | cascade with project purge |
| Draft scenes / draft settings | SQLite per projectId | same |
| World Map | SQLite per projectId | same |
| Toolbar pins, UI density | localStorage or settings table non-secret | device-local OK |
| STT device prefs | settings (non-secret) | already settings-ish |

**REC-01 coupling:** project soft-delete / purge must update series membership in the **same durable layer**:

| Event | Series policy (pick one — Q-series-1) |
|-------|--------------------------------------|
| Project soft-delete | **Keep membership** (restore reappears in series) **or** detach with restore re-prompt |
| Project purge | **Always** scrub member id + bookSynopsis keys |

**Recommendation:** keep membership on soft-delete (restore affinity); always scrub on purge.

### 10.4 Migration plan (engineering shape, not code)

1. Schema + APIs for series/canvas/draft/map.  
2. On app boot (Tauri): if LS has data and SQLite empty for that domain → import.  
3. Dual-write one release optional.  
4. Export builders read from SQLite.  
5. Browser preview: keep memory/LS with banner “preview — not durable desk storage.”

### 10.5 Priority

| Priority | Work |
|----------|------|
| **P1** | Product decision + schema plan for Draft + Canvas + Series durability |
| **P1** | Purge project → scrub series membership (REC-01) even before full SQLite migration |
| **P2** | Migrate Draft + Canvas to SQLite |
| **P2** | Migrate Series to SQLite |
| **P2** | World Map to SQLite + project zip |
| **P3** | Browser durability story (optional OPFS) — not blocking desk |

### 10.6 Product questions

| ID | Question | Recommendation |
|----|----------|----------------|
| **Q-store-1** | Move Series/Canvas/Draft off localStorage on Tauri? | **Yes** — desk app durability |
| **Q-series-1** | Soft-delete project: keep series membership? | **Keep** until purge |
| **Q-series-2** | Folder restore cascade (REC-02)? | Restore **subtree** with parent, or list children independently with clear copy — prefer **restore descendants when restoring folder** |

---

## 11. Cross-cutting acceptance scenarios

Use these as the contract when implementing this design.

### A. Hybrid honesty

1. Hybrid, Ollama stopped, cloud key present → badge `Hybrid · Cloud ready`.  
2. Run Rewrite → card chip `Cloud · {provider}`; if map said local, chip shows fallback reason.  
3. Hybrid, tool mapped Cloud, key cleared → generation **fails** with configure CTA (no silent Ollama success).  
4. Local mode, Ollama down → tools gated; no cloud use.

### B. Replace integrity

1. Select 5k words → Rewrite → card notes truncated → Replace only first window span; tail intact.  
2. Edit source paragraph after generate → Replace refuses with message.  
3. Soft-switch document → Replace refuses or asks to open original.  
4. Describe card → Replace not one-click primary (confirm or hidden).

### C. Export trust

1. Chapter text “Authorization denied” + “API key under the mat” → export **succeeds** (warn optional).  
2. Soft-deleted image → export/import → image **gone**.  
3. Keys configured → archive has no secrets fields / secrets.json.  
4. (After P1) Draft scenes round-trip in project zip.

### D. STT offline honesty

1. Clean install offline → Mic explains download required; no hung capture.  
2. After Whisper cache or Vosk → full offline dictation.  
3. `"auto"` documented behavior matches Settings copy.

### E. Durability

1. Tauri: create Canvas + Draft + Series → restart app → data present (after migration).  
2. Purge project → series membership cleaned.  
3. Clearing webview storage must not be the only way users lose Series while SQLite manuscripts remain — migrate away from that failure mode.

---

## 12. Master product questions (decision log)

Fill recommendations in planning; implementers should not invent answers for **bold** rows without PM.

| ID | Theme | Question | Design rec |
|----|-------|----------|------------|
| Q-hybrid-1 | Fallback | Auto-fallback default on/off/opt-in? | **On + visible** |
| Q-hybrid-2 | Fallback | Always show provider on cards? | **Always** |
| Q-hybrid-3 | Fallback | Cloud-mapped + no key? | **Fail loud** |
| Q-map-1 | Map | Expand hybrid UI gaps? | **sensory/quickEdit/toneRestyle/plugins yes** |
| Q-map-2 | Map | Plugin default source? | **local** |
| Q-map-3 | Map | Draft default cloud? | **yes** |
| Q-status-1 | Status | “Cloud ready” vs “cloud fallback” pill? | **Cloud ready** steady-state |
| Q-status-2 | Status | connected vs ready wording? | **ready** |
| Q-status-3 | Status | Model in badge? | tooltip/footer P2 |
| Q-replace-1 | Replace | Truncation policy? | **Narrow range + chip** |
| Q-replace-2 | Replace | Stale snippet recovery? | **Refuse + secondary** |
| Q-replace-3 | Replace | Describe Replace? | **Demote/confirm** |
| Q-replace-4 | Replace | Keep & continue cursor? | accept for now |
| Q-exp-1 | Export | Soft vs hard secret scan? | **Soft-warn prose** |
| Q-exp-2 | Export | Scan bodies? | soft optional |
| Q-exp-3 | Export | Deleted images in zip? | **No** |
| Q-stt-1 | STT | First-run download UX? | CTA + honest offline |
| Q-stt-2 | STT | auto → Vosk low RAM? | **Yes if installed** |
| Q-stt-3 | STT | Bundle Whisper weights? | ideal P2 |
| Q-zip-1 | Zip | series/draft/map in project zip? | **draft+map+membership stub** |
| Q-zip-2 | Zip | Auto-join series on import? | **confirm** |
| Q-store-1 | Store | SQLite for series/canvas/draft? | **Yes** |
| Q-series-1 | Series | Soft-delete keep membership? | **Keep until purge** |
| Q-series-2 | Recycle | Folder restore cascade? | **Restore subtree** |

---

## 13. Priority backlog (implementation order)

### P0 — Trust / data loss (ship first)

| Item | Theme | Notes |
|------|-------|-------|
| Windowed Replace policy (narrow or disable) | Replace C1 | Manuscript corruption |
| Snippet match + clamp + documentId on apply | Replace C2 | Stale range |
| Regression tests for C1/C2 | Replace | Must not regress |
| History provider + fallback chip | Hybrid H1 | Honesty |
| Fail loud cloud-mapped missing key | Hybrid H1 | Stop wrong-backend success |
| Status pill copy = product table | Status H3 | One voice |
| assertNoSecrets prose hard-fail fix | Export EXP-01 | Export reliability |
| Filter deleted images from export | Export EXP-02 | Bin integrity |

### P1 — Honesty & portability

| Item | Theme |
|------|-------|
| Toolbar chip offline awareness | Status |
| Hybrid UI: sensory, quickEdit, toneRestyle; plugins group | Map |
| bible-suggest real tool id | Map H2b |
| Describe Replace demote | Replace H4 |
| Cursor-expand PM math | Replace M1 |
| Soft-warn export UI | Export |
| STT offline readiness UX | STT |
| Draft + World Map + series stub in project zip | Zip |
| Purge scrub series membership | Series REC-01 |
| Settings never-auto-fallback toggle | Hybrid |

### P2 — Durability & polish

| Item | Theme |
|------|-------|
| Migrate Canvas/Draft/Series (and Map) off localStorage → SQLite | Store |
| Wire STT `"auto"` properly | STT |
| Streaming fallback phase note | Hybrid |
| Image-ready status hint | Status / Visualize |
| Import Untitled purge (IMP-01) | Import (audit 10) |
| Folder restore subtree (REC-02) | Recycle |
| Export docs “what’s included” | Zip UX |

### P3 — Nice-to-have

| Item | Theme |
|------|-------|
| Live cloud health probe | Status |
| Entropy secret scanner | Export |
| Optional include-bin export | Export |
| Bundled Whisper weights | STT |
| Browser OPFS durability | BRW |
| Provider chip on streaming pending state | Hybrid |
| Separator / label cosmetic cleanup | Status L4 |

---

## 14. What not to regress

From audits — keep these green while fixing the above:

1. `canUseAi` / `isAiReady` / status.connected **parity**.  
2. Selection freeze before menu dismiss; no synthetic `0…len` ranges.  
3. Continuity **no Replace**.  
4. Secrets **outside** SQLite; 0600 file; no keys in payload type.  
5. STT anchor freeze; audio not in SQLite/exports.  
6. Import **never** auto-Analyze.  
7. Offline gating toasts/banners for text tools (no silent no-op).  
8. Visualize abort / VisualizeNeedsGrok excluded from hybrid chat fallback.  
9. excludeFromAi multi-path enforcement.  
10. Soft-delete + Recycling Bin ordered empty.

---

## 15. Suggested owner split

| Workstream | Natural owner | Depends on product answers |
|------------|---------------|----------------------------|
| Router + History metadata | AI platform | Q-hybrid-* |
| Status labels + toolbar | Shell | Q-status-* |
| historyApply + editor ranges | Editor / History | Q-replace-* |
| assertNoSecrets + image export | Export | Q-exp-* |
| STT readiness | Voice | Q-stt-* |
| project zip v2 sections | Export + domain stores | Q-zip-* |
| SQLite migration series/canvas/draft | Persistence | Q-store-*, Q-series-* |

---

## 16. Summary

| If we only fix five things | Why |
|----------------------------|-----|
| 1. Replace window + stale checks | Stops silent manuscript destruction |
| 2. Provider/fallback on History cards + fail-loud cloud map | Restores cloud consent auditability |
| 3. Status copy “ready” not fake “connected/fallback” confusion | Shell tells the truth |
| 4. Export scan soft on prose + drop deleted images | Portable archives trustworthy |
| 5. Plan SQLite for series/canvas/draft + zip stubs | Offline desk durability matches manuscripts |

**Principle to carry into every PR:**  
*Green UI is not enough — the writer must be able to answer “what ran, what will Replace do, and will my export still be my story tomorrow?”*

---

*End of design 05 — routing · shell · I/O. No code modified outside this document.*
