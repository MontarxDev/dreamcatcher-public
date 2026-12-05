# Design: Chat + Analyze Story

**Status:** Wave 2 design discussion (no code)  
**Date:** 2026-08-02  
**North star:** [`docs/plans/HOW-IT-SHOULD-WORK.md`](../../HOW-IT-SHOULD-WORK.md)  
**Audits:** [`features/05-chat.md`](../features/05-chat.md) · [`features/06-analyze.md`](../features/06-analyze.md)  
**Audience:** Product + engineering deciding what to fix, simplify, or re-spec before further implementation

---

## Intent

Chat and Analyze are the two **project-memory surfaces** that turn a manuscript into a working story world:

| Surface | Job | Trust model |
|---------|-----|-------------|
| **Chat** | Side conversation with Bible + recent prose; optional structured proposals | Click-to-insert; allow-edits only after confirm |
| **Analyze** | Bulk extract → multi-surface proposal | Full propose → review → apply; never auto-run after import |

Shared principles from the north star:

1. **Manuscript is sacred** — no silent body mutation.
2. **Bible / Canvas / Draft / Map are opt-in apply** — proposals, not surprise writes.
3. **Offline is honest** — tools gate on `canUseAi()`; no fake success.
4. **Local-first** — hybrid defaults Analyze to local; Chat must remain usable on 7B–14B Ollama models without assuming multi-GB cloud context or provider session memory.
5. **One shared cancel** — generations stop cleanly (History tools already do; Chat does not).

Wave 1 audits show both features are **trust-sound on apply paths** but weak on **multi-turn correctness (Chat)** and **token/wall-clock cost for novels (Analyze)**. This doc picks alternatives optimized for **offline / local LLM writers first**, with cloud as a power-up.

### What “good” looks like for local users

| Constraint | Design implication |
|------------|-------------------|
| Small context windows (4k–16k typical) | Slim Bible always present when needed; never rely on “model remembers prior system” |
| Slow sequential inference | Cancel must work; chunk budgets visible; sample modes for huge books |
| Flaky JSON from small models | Tolerant parse, repair that preserves chunk TEXT, surface parse fails |
| localStorage / single device | Cap chat growth; analyze proposal stash already session-scoped |
| Hours-long novel Analyze is a non-starter | Full fidelity optional; progressive / sample modes first-class |

---

## Chat decisions

Sources of pain (audit H1–H3, M1–M10): multi-turn Bible hash elision, no cancel, allow-edits confirm UX, unbounded threads, JSON protocol brittleness, insert outside History.

### C1 — Multi-turn Story Bible hash bug (correctness)

**Problem.** `resolveChatBibleBlock` treats identical content-hash as “unchanged since prior turn — keep using the same Story Bible facts already provided” and **omits the Bible block** from the live `callAI` request. Providers are **stateless**: history is flattened user/assistant clips only; prior system content is gone. From turn 2 onward (Bible stable, editor idle), Chat is often **not project-aware**.

The hash “win” was a token optimization that became a **correctness bug**. Tests currently encode the broken contract.

#### Alternatives

| Option | Description | Pros | Cons | Local LLM fit |
|--------|-------------|------|------|---------------|
| **A. Always inject slim/full every turn** | Drop “unchanged” elision entirely; keep format cache only (avoid re-serialize) | Correct; simple; matches stateless API truth | ~900–1500 words every turn | **Best default** — predictable, models re-see facts |
| **B. Sticky synthetic history segment** | Inject a non-clipped `Story Bible (sticky): …` block as a pseudo-message each turn, independent of hash | Still dumps facts into request | History budget fights sticky block; more assembly complexity | OK if sticky is capped slim |
| **C. Hash reuse only with provider prompt-caching** | Use OpenAI/Anthropic-style cached prefixes when available | Real token savings on cloud | Useless/wrong on Ollama; dual code paths; easy to regress offline | **Reject as sole strategy** |
| **D. Compact delta after turn 1** | Turn 1 full dump; later turns send “Bible hash H; only changes: …” | Smaller after first turn | Requires change detection + model discipline; still wrong if model never saw base facts this request | Fragile for 7B |
| **E. Rolling “Bible facts used” chiclet summary** | Model-maintained short summary in thread | Adaptive | Hallucination risk; dual source of truth | Poor |

#### Decision (recommended)

**Ship A: always inject the formatted slim/full Bible block every turn when Bible is enabled.**

- Keep **format cache** (serialize once per hash+mode+recent key) for CPU, not for elision.
- Keep **content hash** only for diagnostics / optional future cloud cache layer — **never** as “omit from request.”
- When Bible master toggle is off: omit entirely (unchanged).
- When `excludeFromAi` on active doc: recent prose empty; Bible still injects if enabled (project lore ≠ chapter exclusion).

**Token mitigation for local (alongside A):**

1. Default remains **slim 900w** with mention-gating via `contextText: recent` (already good).
2. Optional “**Bible off for this thread**” is already possible via master toggle; do not invent a second system.
3. If needed later: **ultra-slim** chat profile (cast names + synopsis only, ~300w) behind Full toggle as three-way: Off | Names+synopsis | Slim | Full — **not P0**.
4. Do **not** reintroduce “unchanged pointer” without a real provider session that includes prior system content in-context.

**Acceptance:** Multi-turn Q&A with idle editor and stable Bible still includes a non-empty `Story Bible:` dump (or explicit disabled state) in the assembled system/prompt for every `callAI`.

**Priority:** **P0**

---

### C2 — Chat cancel / abort

**Problem.** HOW-IT-SHOULD-WORK §1.2 requires one shared cancel for generations. History tools use `AbortController`. Chat sets `busy` and streams with no signal and no Cancel control — hung Ollama leaves the panel stuck until the provider ends or the app reloads.

#### Alternatives

| Option | Description | Pros | Cons |
|--------|-------------|------|------|
| **A. AbortController + Cancel button** | Mirror History: controller in send path; Cancel on busy UI; mark assistant message cancelled / partial | Matches north star; essential for local | Need careful busy reset + partial content keep |
| **B. “New chat” as soft cancel** | Starting new thread abandons stream | Weak; old stream still writes if not aborted | Race conditions |
| **C. Timeout only** | Auto-abort after N seconds | Helps hung providers | Arbitrary; bad for slow local models answering well |

#### Decision (recommended)

**A.** Wire `AbortController` through `sendChatMessage` → `callAI({ signal })`.

UI:

- While `busy`: primary **Cancel** (same visual language as History cancel if possible).
- On abort: assistant message content = whatever streamed + suffix or status `cancelled`; `busy` false; toast optional “Stopped.”
- Second send while busy: either disabled or implicit cancel-then-send (prefer **disable input until cancel** — clearer for writers).

Do not create a History card solely for cancel parity unless product later chooses dual-write (see C4 / Q1).

**Priority:** **P0**

---

### C3 — Allow-edits UX

**Problem.** Trust core is sound (default off, confirm before `applyChatEditAction`), but the review surface is a **single all-or-nothing confirm** with truncated labels (insert ~60 chars). Raw JSON fences leak into bubbles. `set_style` labels imply replace while merge **appends**. No per-action exclude; batch partial failure without rollback; insert button has no second confirm; protocol silent-fail.

#### Alternatives for apply review

| Option | Description | Pros | Cons | Local fit |
|--------|-------------|------|------|-----------|
| **A. Checklist review sheet** | Modal/drawer: each action checkbox, expand full payload, Apply selected | Matches Analyze culture; safer | More UI | **Best** |
| **B. Improve confirm copy only** | Longer text in existing confirm | Cheap | Still all-or-nothing | Interim only |
| **C. Route Bible actions to Analyze-like pending proposal** | Chat produces proposal rows in same review modal | Unified trust UX | Heavy; couples chat to analyze store | Overkill v1 |
| **D. Two-phase model output** | Turn 1 prose only; turn 2 “propose actions?” | Cleaner transcripts | Extra call (painful on local) | **Avoid for local** |

#### Decision (recommended)

**Near-term (P1): A lite — checklist confirm**

1. Parse actions → list with type icon, full text expand, checkbox default on.
2. Apply only checked; stop or continue-on-error with per-row notes (prefer **continue + summary**, Bible already non-transactional elsewhere).
3. Hide JSON fence in **display** (`stripChatEditActionsFence`); keep raw in store for re-parse.
4. Rename confirm language: “Append / fill writing style” not “Set”; align `describeChatEditAction` with `fillOrAppend`.
5. Cap action string length in prompt (e.g. 2k chars per field) so local models + maxTokens can finish fences.

**Protocol hardening (P1, same wave):**

- Tolerant fence: ```` ```json ```` or bare ```` ``` ```` containing `"actions"`; global strip `/g`.
- On parse fail after allow-edits turn: subtle “Couldn’t read edit proposals — try again or copy manually” (not silent).
- When allow-edits: chat-specific **higher maxTokens** (e.g. 1200–1600) or instruct “JSON fence last, keep prose short” — prefer **raise budget** over two-phase (two-phase doubles local latency).

**Insert button (P2):** Soft confirm only when payload > ~100 words or contains newlines; short inserts stay one-click (AC-5). Always escape HTML like rewrite preview path (**P1** integrity).

**Do not require** full Analyze review modal for chat Bible edits in v1 — confirm checklist is enough if previews are full. Escalate to shared proposal UI only if multi-surface chat actions expand later.

**Priority:** **P1** (checklist + fence hide + labels + escape); soft long-insert confirm **P2**

---

### C4 — Chat vs History; insert audit trail

**Problem.** Chat intentionally skips History (documented exception). Insert is opt-in but leaves no card-level Discard/Copy trail.

#### Alternatives

| Option | Decision lean |
|--------|----------------|
| Stay exception forever | Valid for “sidekick” feel; sacred click still holds |
| Dual-write optional “Send to History” | Power user; clutter risk |
| Auto History card on Insert only | Audit without filling rail on every chat reply |

#### Decision (recommended)

- **Keep Chat outside History by default** (side conversation, not tool inbox).
- **P2 optional:** when user clicks “Insert into editor,” optionally create a lightweight History card labeled `Chat • Insert` with the inserted text (discard/copy/re-insert). Default off or on only for inserts > N words — product Q1.
- Do not force every assistant message into History.

**Priority:** **P2** (product Q); not blocking correctness

---

### C5 — Thread persistence & growth

**Problem.** 40 threads capped; **messages per thread unbounded**; stream may persist every token; no thread switcher UI despite `setActiveThread`.

#### Decision (recommended)

| Change | Priority | Detail |
|--------|----------|--------|
| Cap messages per thread | **P1** | Keep last **80–100** messages (or ~200KB text); drop oldest pairs; optional one-line system note “Earlier messages removed” |
| Persist final-only during stream | **P1** | Debounce or write on complete/error/cancel only |
| Thread list UI per project | **P2** | Switch / new / delete; surface `setActiveThread` |
| Eviction honesty | **P2** | When dropping beyond 40, toast once per session |
| Prune `threadBibleHashes` | **P3** | On thread delete / ensureThread |

localStorage-only is fine for offline-first; export of chat is **not** required for P0 (product Q3).

---

### C6 — Chat decisions summary table

| ID | Decision | P |
|----|----------|---|
| C1 | Always inject slim/full Bible each turn; hash only for cache/metrics | **P0** |
| C2 | AbortController + Cancel; cancelled partial message | **P0** |
| C3 | Checklist apply; hide fences; honest labels; escape insert; tolerant parse; higher allow-edits maxTokens | **P1** |
| C4 | Stay out of History; optional insert→History later | **P2** |
| C5 | Message caps + stream-safe persist; thread list later | **P1–P2** |

### Chat — offline / local special notes

1. **Never assume session memory** (C1). Ollama has no sticky system across `callAI` invocations.
2. **Slim default is a feature**, not a bug — 900w + 300w lookback + 12×700 history is already tight on 8k contexts; Full Bible is opt-in.
3. **Cancel is more important than on cloud** — local streams can run minutes.
4. **Avoid multi-call protocols** (two-phase allow-edits) on local; prefer one call + higher maxTokens + shorter prose instruction when edits allowed.
5. **JSON from small models fails often** — silent `[]` is the wrong UX; one clear parse hint beats invisible soft-fail.

---

## Analyze decisions

Sources of pain (audit H1–H2, M4–M12): all-chunk Pass A cost, repair waste/truncation, map auto-locations, Pass C gating, re-analyze noise, no undo.

### A1 — All-chunk Pass A cost (novels + local)

**Problem.** Hierarchical thresholds only log; **every chunk always runs**. Deep ~80k words ≈ ~87 sequential local `analyze` calls and ~hundreds of k tokens. Panel shows `~N chunks` but not time/cost. Quality-first is correct for fidelity; **unusable wall-clock** for offline novel import on 7B–14B.

Architecture already documents “all chunks”; old plan still describes hierarchical drop — docs drift.

#### Alternatives

| Option | Description | Fidelity | Local wall-clock | Recommendation |
|--------|-------------|----------|------------------|----------------|
| **A. Status quo all-chunk** | Always full | Max | Worst | Keep as **Deep / Thorough** only |
| **B. Sample mode (first chunk per chapter)** | Restore hierarchical sampling as explicit mode | Good for cast/places; weak mid-chapter | ~2× better on long chapters | **Default for large projects** |
| **C. Adaptive early-stop** | Stop when N chunks add no new entities | Variable | Good | Research; hard to trust |
| **D. Parallel batch** | Concurrent Ollama calls | Same as A | Better if GPU allows | Optional later; risk overload |
| **E. Coarser chunks for local** | Raise target words when hybrid source is local | Medium | Better | Good automatic assist |
| **F. Progressive Analyze** | Pass A “enough for review” → user can “Continue remaining chunks” | High if continued | Great UX | **Strong long-term** |

#### Decision (recommended)

Introduce an explicit **coverage mode** (not a silent flag):

| Mode | Behavior | When |
|------|----------|------|
| **Thorough** | All chunks (current) | Deep default for small/medium; user opt-in for large |
| **Balanced (sample)** | First chunk per chapter + any short single-chunk chapters fully; optional last-chunk sample for chapter endings | **Auto-suggest when** `chunks > 20` or `totalWords > 40k` or `chapters > 25` |
| **Quick extract** | Existing depth `quick` (larger chunks) + Balanced by default for huge books | Import CTA |

Product rules:

1. **Never silent downgrade** — panel copy: “Balanced: samples each chapter (faster). Thorough: every section (slower, more complete).”
2. **Hard warn** when estimated chunks > 20: “This may take many model calls on a local model (~N chunks). Prefer Balanced unless you need full fidelity.”
3. **Import toast** for large manuscripts: open Analyze with **Balanced + project scope + deep or quick** preselected (depth still user-visible).
4. Keep hierarchical thresholds as **auto-suggest Balanced**, not as secret behavior.
5. Optional **P3**: “Continue thorough pass” that only processes not-yet-seen chunks into existing memory/proposal merge — progressive path.

**Depth × coverage:**

- `quick` + Balanced ≈ best offline first import.
- `deep` + Thorough ≈ power/cloud or overnight local.
- World Map edges still work from sampled travels (may miss mid-chapter roads — acceptable; document).

**estimateChunkCount:** fix overlap undercount (**P2** polish) so warnings are honest.

**Priority:** **P0** (mode + warn + import suggest); progressive continue **P3**

---

### A2 — Repair path waste

**Problem.** On invalid non-empty Pass A JSON:

1. Second `callAI` with **full** schema even on later chunks.
2. Truncates original user to 4000 chars — **entity brief + digest can push chunk TEXT off the end**, so repair cannot re-extract the chapter segment.
3. Re-pays tokens for nearly the whole request.
4. Failed repair merges empty extract silently (logged only).
5. Pass B/C have **no** repair — expensive Pass A can yield empty style/overview with no second chance.

#### Alternatives

| Option | Description |
|--------|-------------|
| **A. Chunk-centric repair** | Repair prompt = short system + schema (abbrev or full once) + **full chunk.text** + “previous reply was invalid JSON; return JSON only” — no 4k user dump |
| **B. Re-issue full Pass A prompt** | No truncate; true retry | Correct but maximum tokens |
| **C. Schema-only minimal repair** | “Convert this text to schema” with reply only | Fails if reply was prose without facts |
| **D. No repair; skip** | Save tokens | Bad recall on flaky local models |

#### Decision (recommended)

**A as default repair; B as fallback only if reply empty of useful structure.**

Concrete contract:

1. **Always include complete `chunk.text`** in repair user message (hard requirement).
2. Schema: **abbrev** for chunkIndex > 0; **full** only for chunk 0 (same as primary). Do not always re-send full sample.
3. Include **short** error hint + truncated previous reply (e.g. 800 chars), not 1200 + 4000 original.
4. Cap repair attempts: **1** (current).
5. Summary toast / History finish line: `repairs: N, failedChunks: M` so local users see loss.
6. **Pass B and Pass C:** one repair each on non-empty invalid parse (**P1**); surface “Pass B failed — style empty” in card summary.

Local rationale: repair exists because small models miss fences; making repair drop the TEXT guarantees waste **and** data loss. Cheap repair that keeps TEXT is the only local-friendly repair.

**Priority:** **P0** (Pass A repair rewrite); **P1** (Pass B/C repair + visible fail counts)

---

### A3 — World Map auto-locations

**Problem.** Applying map edges can **inject Bible locations** with note `(auto-added from Analyze map edge)` without a selected location proposal row. Prevents silent edge drop (good) but violates “apply only what I checked” clarity. `mapSkipped` nearly always 0 after this.

#### Alternatives

| Option | Description | Trust | Completeness |
|--------|-------------|-------|--------------|
| **A. Keep silent auto-add** | Current | Weak clarity | High edges |
| **B. Synthetic location rows in proposal** | Before review, emit `create location` rows for unresolved edge endpoints (selected by default when map edges selected, or linked) | **Strong** | High |
| **C. Confirm dialog at apply** | “Also add N missing locations?” | Medium | High |
| **D. Drop edges with missing endpoints** | Old behavior | Strong | Incomplete maps |
| **E. Map-only placeholders (no Bible)** | Nodes without Bible entities | Medium | Orphan map state |

#### Decision (recommended)

**B primary + C fallback for edge cases.**

1. At `buildProposalFromMemory` (or apply preflight): for every travel/journey endpoint not matching Bible/memory locations, add an explicit **location create** proposal row tagged `source: map-endpoint` (or similar), notes prefilled.
2. Review UI: when user selects a map edge whose endpoints need locations, either auto-select those location rows or show a link badge “requires Location X.”
3. Apply only creates Bible locations that are **selected** (or auto-selected via link rule — product preference: **auto-select when parent edge selected**, user can uncheck).
4. Remove silent path in `mergeWorldMapProposalDetailed` *or* keep as last-resort only if proposal build missed names (should not happen).
5. Restore meaningful skip metrics when user unchecks locations but keeps edges → toast “N edges skipped (missing locations).”

This preserves non-destructive map completeness **inside** the review contract Analyze already owns.

**Priority:** **P1**

---

### A4 — Pass C gating & map journeys

**Problem.** Pass C runs only when `deep && canvas && sparse`. World Map-only deep runs never get AI journey packing; deterministic journeyStops path partially mitigates.

#### Decision (recommended)

Trigger Pass C when:

```
depth === "deep"
&& (surfaces.canvas || surfaces.worldMap)
&& sparse(themes | journeys as relevant to enabled surfaces)
```

- Themes packing only if canvas on.
- Journey packing if worldMap on (and sparse).
- Deterministic ≥2 journeyStops proposal remains.

**Priority:** **P2**

---

### A5 — Re-analyze noise & append growth

**Problem.** Relationship bits, canvas/draft/map rows reappear every run; `fillOrAppend` + substring miss re-grows synopsis/personality.

#### Decision (recommended)

| Change | P |
|--------|---|
| Proposal: only list relationship/map/canvas/draft deltas that are **net-new** vs existing stores | **P1** |
| Review default: **Select creates only** already exists — make it default selection state on open for re-analyze when Bible non-empty | **P1** |
| Document append growth; optional later “overwrite this field” per row (spec mentioned; not v1 must) | **P3** |
| Protected characters: freeze personality/appearance/relationships unless row explicitly marked force (**product Q3**) | **P2** if product says yes |

---

### A6 — Undo after Apply

**Problem.** Multi-store apply has no snapshot.

#### Decision (recommended)

**P2:** Before apply, `structuredClone` bible + canvas + draft scenes/extras + map into a single “last Analyze apply” undo slot (one level). Toast: “Applied. Undo.” Clears on next apply or project switch. Not full history versioning.

**P3:** Multi-level undo is out of scope.

---

### A7 — Analyze decisions summary table

| ID | Decision | P |
|----|----------|---|
| A1 | Explicit Thorough vs Balanced (sample) coverage; warn >20 chunks; import suggests Balanced for large | **P0** |
| A2 | Repair keeps full chunk TEXT; abbrev schema later; B/C one repair; fail counts | **P0–P1** |
| A3 | Auto-locs become explicit proposal rows; apply only selected | **P1** |
| A4 | Pass C if canvas **or** worldMap when deep+sparse | **P2** |
| A5 | De-noise proposals; prefer creates-only default on re-analyze | **P1** |
| A6 | One-shot multi-store undo after apply | **P2** |

### Analyze — offline / local special notes

1. **Default local hybrid** is correct; design must not assume cloud concurrency or huge context.
2. **Balanced coverage is the offline product default for large books** — Thorough is the power mode.
3. **Sequential Pass A** stays sequential (Ollama stability); parallel is optional advanced.
4. **Entity brief only** (not full `formatBibleForPrompt`) remains mandatory for Analyze cost.
5. **Visible chunk/time honesty** beats silent overnight runs.
6. **Repair that drops TEXT** is worse than no repair for local flaky JSON.
7. **Cancel already works** via History — keep it; ensure Balanced mode still single abort for whole run.

---

## Priority roadmap (P0–P3)

Cross-cutting order for implementation waves. “Local LLM first” drives ranking when cloud-only savings conflict with offline correctness.

### P0 — Correctness & operability (ship first)

| Item | Area | Why |
|------|------|-----|
| Always inject Chat Bible each turn (kill hash elision) | Chat C1 | Multi-turn project chat is broken without this |
| Chat AbortController + Cancel UI | Chat C2 | North star + local hung streams |
| Analyze coverage mode Thorough/Balanced + chunk warn | Analyze A1 | Novels unusable offline otherwise |
| Pass A repair includes full chunk text; stop 4k truncate | Analyze A2 | Fixes silent chunk loss + waste |

### P1 — Trust UX & cost hygiene

| Item | Area |
|------|------|
| Allow-edits checklist + hide JSON + honest labels + escape insert + tolerant parse + allow-edits maxTokens | Chat C3 |
| Cap chat messages + stream-final persist | Chat C5 |
| Map auto-locs → proposal rows | Analyze A3 |
| Pass B/C repair + fail counts in summary | Analyze A2 |
| Proposal de-noise + creates-only default on re-analyze | Analyze A5 |

### P2 — Completeness & polish

| Item | Area |
|------|------|
| Thread list / delete; eviction toast | Chat C5 |
| Soft confirm long Chat insert; optional insert→History | Chat C3/C4 |
| Pass C gate includes worldMap | Analyze A4 |
| One-level Apply undo | Analyze A6 |
| estimateChunkCount overlap fix; depth switch preserves surfaces | Analyze polish |
| Protected field freeze if product agrees | Analyze Q3 |

### P3 — Later / research

| Item | Area |
|------|------|
| Progressive “continue thorough” Analyze | A1-F |
| Ultra-slim Chat Bible profile | C1 mitigation |
| Per-row overwrite controls (full HOW-IT-SHOULD-WORK) | Analyze |
| Chat export in project package | Q3 |
| Parallel Pass A batches | Advanced local GPU |
| Adaptive early-stop entity saturation | Research |

### Explicit non-goals (this design)

- Silent auto-run Analyze after import (remains forbidden).
- Auto-apply proposals.
- Chat claiming edits without confirm.
- Relying on provider prompt-cache as the only multi-turn Bible strategy.
- Restoring hierarchical **as a silent log-only flag that drops chunks without UI** — if sampling returns, it must be a named mode.

---

## Product questions

Unresolved decisions that affect implementation. Recommended defaults in **bold** where a lean is clear.

### Chat

**Q-Chat-1 — History dual-write on insert?**  
Should “Insert into editor” also create a History card?  
- a) **Never (keep pure exception)**  
- b) Only when insert > N words  
- c) Always  
*Lean: (a) for v1; revisit if writers lose track of chat inserts.*

**Q-Chat-2 — Allow-edits default persistence?**  
Today allow-edits is session-local default off. Persist per project?  
- a) **Session only (safer)**  
- b) Remember last choice per project  
*Lean: (a) — accidental structured edits are worse than re-checking a box.*

**Q-Chat-3 — Cross-device chat threads?**  
Include chat in project zip / project export?  
- a) **No (device-local scratchpad)**  
- b) Optional export  
- c) Always in project package  
*Lean: (a) until privacy/size story is designed; chat holds raw JSON actions and full prose.*

**Q-Chat-4 — Message retention cap number?**  
Recommended **last 80 messages** or **~100 user+assistant pairs clipped** — confirm product number and whether to show “earlier messages removed.”

**Q-Chat-5 — Review & apply when allow-edits was off for that turn?**  
If model emits a fence anyway, show apply?  
- a) **Yes if parseable (confirm still required)**  
- b) Only if that message’s turn had allow-edits on (requires storing flag per message)  
*Lean: (a) short-term; (b) cleaner long-term with `message.allowEdits` metadata.*

### Analyze

**Q-Analyze-1 — Default coverage for large projects?**  
When `totalWords > 40k` or `chunks > 20`:  
- a) **Preselect Balanced + warn**  
- b) Preselect Thorough + stronger warn  
- c) Block Thorough until user confirms  
*Lean: (a). (c) is friendlier for pure local-only installs if we detect local hybrid source.*

**Q-Analyze-2 — Map endpoint locations selection rule?**  
When edge selected and endpoints missing:  
- a) **Auto-select synthetic location rows** (user may uncheck)  
- b) Require manual location select; skip edges otherwise  
*Lean: (a) — preserves map completeness with one click less, still reviewable.*

**Q-Analyze-3 — Protected characters freeze fields?**  
- a) Flag only prevents delete (current)  
- b) **Skip personality/appearance/relationship appends on protected unless force**  
- c) Skip all updates on protected  
*Lean: (b) matches “protected means stable canon.”*

**Q-Analyze-4 — Re-analyze default selection?**  
- a) Select all  
- b) **Select creates only when Bible already has entities**  
- c) Select nothing  
*Lean: (b).*

**Q-Analyze-5 — Quick depth + map edges permanent?**  
Early plan was map sync-only on quick; code proposes travel edges.  
- a) **Keep quick edges (current)**  
- b) Revert quick to locations sync only  
*Lean: (a) — connected maps after quick import delight; document in UI.*

**Q-Analyze-6 — Should import CTA choose depth?**  
Today post-import can open `depth: "deep"`. For local users of long books, prefer `quick` + Balanced?  
- a) Always deep  
- b) **quick + Balanced when large; deep when small**  
- c) Remember last Analyze settings  
*Lean: (b) with (c) as enhancement.*

### Cross-cutting (local / offline)

**Q-Local-1 — Detect local and bias defaults?**  
When AI source for `analyze`/`chat` is local Ollama:  
- a) Same defaults as cloud  
- b) **Bias Analyze to Balanced + slightly larger chunks; Chat stays slim**  
- c) Show different copy only, same defaults  
*Lean: (b) for Analyze coverage; Chat already slim.*

**Q-Local-2 — Time estimate copy?**  
Show rough “~N model calls · may take M minutes on a local model” using chunks × heuristic seconds?  
- a) Chunks only (current-ish)  
- b) **Chunks + soft time band**  
*Lean: (b) even if approximate — sets expectation.*

**Q-Local-3 — maxTokens for Chat allow-edits?**  
Confirm product cap: **1200 vs 1600 vs settings default**. Recommend **max(settings.defaultMaxTokens, 1200)** when allow-edits else default.

---

## Acceptance sketches (for later implementation, not code)

### Chat multi-turn Bible

Given Bible enabled with character “Mira”, after turn 1 answer, turn 2 “Who is Mira?” without editor edits → assembled prompt/system for turn 2 **contains** “Mira” (or slim roster including her), not only the “unchanged since prior turn” pointer string.

### Chat cancel

While streaming, Cancel → `busy` false within one UI tick of abort; assistant message not left empty without status; further send allowed.

### Analyze Balanced

80k-word, 40-chapter project, Balanced → Pass A call count ≈ O(chapters) not O(words/chunkTarget); panel labels mode; Thorough still available and runs all chunks.

### Analyze repair

Entity brief large + invalid JSON → repair request body still contains the full current chunk plain text; metrics count repair.

### Map auto-locs

Proposal for edge A→B with unknown B includes a location row for B; applying edge with B unchecked does not create B; applying both creates B with reviewable notes.

---

## Mapping back to audits

| Audit ID | Design treatment |
|----------|------------------|
| Chat H1 hash reuse | C1 P0 always inject |
| Chat H2 unbounded messages | C5 P1 caps |
| Chat H3 no cancel | C2 P0 |
| Chat M1–M6, M9–M10 allow-edits/protocol/insert | C3 P1 |
| Chat M7–M8 threads | C5 P2 |
| Chat Q1–Q3 | Product questions Q-Chat-* |
| Analyze H1 all-chunk cost | A1 P0 coverage modes |
| Analyze H2 repair waste | A2 P0–P1 |
| Analyze H3 Pass B/C silent fail | A2 P1 |
| Analyze M4 map auto-locs | A3 P1 |
| Analyze M5 Pass C canvas gate | A4 P2 |
| Analyze M6–M7 noise/append | A5 P1 |
| Analyze M8 no undo | A6 P2 |
| Analyze Q1–Q5 | Product questions Q-Analyze-* |

---

## Bottom line

1. **Chat’s multi-turn Bible elision is a correctness bug, not a token feature** — always put facts in the live request; optimize with slim defaults and format caching only.  
2. **Chat cancel is non-negotiable** for offline streams.  
3. **Allow-edits should feel like a mini review**, not a truncated yes/no, while staying lighter than Analyze.  
4. **Analyze Thorough-on-everything is the right power mode and the wrong default for large local novels** — name Balanced sampling, warn honestly, fix repair so second chances see the chunk.  
5. **Map auto-locations must enter the proposal list** so “apply what I checked” remains true.  
6. **Local LLM users** win when we prefer: single-call protocols, visible budgets, abort, slim-but-present context, and sample-first bulk extract — never cloud session memory or silent multi-hour Thorough runs.

*Design discussion only. No code changes. Feed into MASTER-REPORT / implementation waves.*
