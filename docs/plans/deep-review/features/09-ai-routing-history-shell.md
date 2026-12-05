# Feature audit 09 — AI routing, History apply, Selection freeze, Shell/toolbar/status

**Wave:** 1 (implementation soundness)  
**Scope:** `canUseAi` / hybrid routing / adapters · History apply policies · selection freeze · shell toolbar/status  
**Mode:** read-only audit (no code changes)  
**Date:** 2026-08-02  
**North star:** `docs/plans/HOW-IT-SHOULD-WORK.md` (propose → review → apply; offline honest; manuscript sacred)  
**How-it-works:** `HOW-IT-WORKS.md` §4, §24; `docs/how-it-works/02-ai-routing.md`; `docs/how-it-works/04-shell-chat-stt-backend.md`

---

## 1. Files read

| Area | Paths |
|------|--------|
| Routing | `src/ai/router.ts`, `resolveProvider.ts`, `canUseAi.ts`, `connectionStatus.ts`, `types.ts`, adapters (`ollama.ts`, `grok.ts`, `openaiCompat.ts`, `anthropic.ts`, `gemini.ts`, `imagine.ts`, `openaiImages.ts`) |
| Readiness stores | `src/stores/cloudKeyStatusStore.ts`, `ollamaStatusStore.ts`, `settingsStore.ts` (applyAiRuntime), `lib/useMenuBridge.ts` |
| History apply | `src/domain/history/historyApply.ts`, `runGeneration.ts`, `types.ts`, `historyEmptyOfflineNudge.ts`, `HistoryCardView.tsx` |
| Selection freeze | `src/domain/tools/resolveToolSource.ts`, `DocumentEditor.tsx` (capture*), `editorRegistry.ts`, `SelectionMenu.tsx`, `selectionActions.ts`, `wordCount.ts` |
| Shell | `toolbarToolRegistry.ts`, `toolbarLayout.ts`, `ToolBar.tsx`, `StatusBadge.tsx`, `RightSidebar.tsx` (status pill) |
| Tool call sites | `runRewrite.ts`, `runSpark.ts`, `runStoryTools.ts`, `runContinuityCoach.ts`, `runVisualize.ts`, `runWrite.ts`, `suggestBibleField.ts`, `proseModeBackend.ts` |
| Tests | `canUseAi.test.ts`, `connectionStatus.test.ts`, `resolveProvider.test.ts`, `historyApply.test.ts`, `resolveToolSource.test.ts` |
| Intent | HOW-IT-SHOULD-WORK §1, §2, §9; HOW-IT-WORKS §4, §24 known quirks |

---

## 2. Executive summary

**What works well**

- **Readiness parity:** `isAiReady` ↔ `canUseAi` ↔ `formatAiStatusLabel.connected` share one pure function; exhaustive matrix tests exist.
- **Offline gating UX:** Shared `AI_OFFLINE_HINT`; Write/Rewrite/More/plugins/selection one-shots toast or amber-banner instead of silent no-ops (major trust fix retained).
- **Hybrid resolve order is deliberate:** `forceProvider` → mode → hybrid tool map → pre-call cloud when Ollama down + key (Q1) → post-error bidirectional fallback excluding Abort / VisualizeNeedsGrok.
- **Selection freeze is real** for rewrite/spark paths: capture before menu dismiss; `to > from` gate; never synthesize `0…len` ranges.
- **History Replace is a closed allowlist** (rewrite/expand/describe/sensory/quickEdit/toneRestyle); Continuity/Feedback/write/canvas/plugin correctly denied.
- **Doc switch clears pending** rewrite + spark sources.
- **Prose Mode honesty** (`describeProseModeBackend`) uses real `resolveProvider`, not craft labels.

**Where trust still breaks**

1. **Silent hybrid provider switches** — no History metadata, no toast, no card badge. User cannot tell Local vs Cloud after a fallback.  
2. **Windowed prompt + full-range Replace** — known quirk, still a manuscript-corruption bomb.  
3. **Apply paths do not verify range still matches manuscript** — stale `sourceFrom`/`sourceTo` can wipe wrong prose.  
4. **Hybrid map / UI gaps** — plugin, sensory, quickEdit, shrink, worldmap, canvas, toneRestyle unlisted; several tools alias wrong tool ids for routing.  
5. **Status chrome wording drifts** from product (“Cloud ready”) and overclaims cloud “connected” from key presence alone.

---

## 3. Architecture map (as implemented)

```
UI (toolbar / selection / panels)
  → domain run* (source resolve + window + prompt)
    → runGeneration (History pending + range gate)
      → callAI
          resolveProvider(settings, input, readinessRuntime)
          visualize? → imagine* (Grok/OpenAI only)
          ollamaChat | runCloudChat
          hybrid error/missing-key → silent other side
  ← text | image
  → HistoryCardView apply (Insert / Replace / Preview / tool-specific)
```

**Runtime readiness (not persisted):**

| Store | Initial | Refresh |
|-------|---------|---------|
| `ollamaStatusStore.connected` | `false` | poll 30s when mode ≠ cloud (`useMenuBridge`) |
| `cloudKeyStatusStore.present` | `false` | on cloud/hybrid mode + provider change; immediate set on key save/clear |

**Hybrid defaults (`DEFAULT_HYBRID_TOOL_SOURCE`):**

| Tool | Default |
|------|---------|
| write, rewrite, chat, brainstorm, describe, expand, analyze, continuity | local |
| draft, feedback, visualize | cloud |

Unlisted tool string → **local** (`hybridSourceForTool` final `?? "local"`).

---

## 4. Findings (severity-ordered)

### CRITICAL

#### C1 — Windowed generation + full stored range Replace (manuscript corruption)

**Evidence**

- `windowSelection` keeps first **~1200** words for the model prompt (`selectionBudget.ts`).
- `runRewrite` / `runSensoryRewrite` store **full** `sourceFrom`/`sourceTo` and full `beforeSnippet`, while `userPrompt` uses `windowed.text` only.
- `HistoryCardView.onReplace` → `replaceRangeInEditor(fullFrom, fullTo, card.content)`.

**Effect:** Select a long chapter → Rewrite → model rewrites only the head → Replace deletes the entire original selection (including unread tail) and pastes a short rewrite.

**Docs:** Explicitly listed as known quirk in `HOW-IT-WORKS.md` §24.1 — **not fixed**. Product §1 still treats Replace as safe apply of the proposal.

**Fix direction (product choice):**

- Store **windowed** range for Replace when truncated; or  
- Disable Replace when `truncated`; or  
- Warn + confirm “Replace will only cover the first N words the model saw”; or  
- Expand range to match model output length policy.

**Severity:** critical (silent data loss on primary apply path).

---

#### C2 — Range apply without content / bounds verification

**Evidence**

- `replaceRangeInEditor` / `insertAfterRange` / `previewRewriteInEditor` set TipTap selection by raw offsets with **no**:
  - clamp to `doc.content.size` (unlike `insertAtEditorAnchor`)
  - re-read of current text vs `beforeSnippet`
  - document-id binding on the card

**Effect:** After the user edits between generate and Replace, offsets can land on different nodes/paragraphs → wrong prose replaced. Preview clear restores `original` from card snapshot, not live doc.

> **Status 2026-09-25 (PR #60):** resolved differently: the Preview is now a ProseMirror **decoration**, not document text. The original stays in the chapter (hidden) and the rewrite is drawn over it as a purple, read-only widget, so a Preview is never saved, journaled or exported, and Clear never writes anything back. It closes itself when the chapter is left or reloaded, or when the hidden original is edited. See `HOW-IT-WORKS.md` §12 and `src/lib/rewritePreview.ts`.

**Fix direction:** Clamp; require `doc.textBetween(from,to) === beforeSnippet` (or hash) else fall back to live selection / refuse with flash; bind `documentId` on card.

**Severity:** critical (wrong-range overwrite).

---

### HIGH

#### H1 — Silent hybrid fallbacks (trust + cost + quality)

**Evidence — `router.ts`**

| Path | Behavior | User-visible? |
|------|----------|---------------|
| Hybrid + Ollama throw + key present | `runCloudChat` | **No** |
| Hybrid + cloud throw | `ollamaChat` | **No** |
| Hybrid + missing cloud key in `runCloudChat` | immediate `ollamaChat` (no throw) | **No** |
| Hybrid local-mapped + `ollamaConnected === false` + key | **pre-call** route to cloud via `resolveProvider` | Status may say fallback; **History card does not** |

Excluded from fallback (good): `VisualizeNeedsGrokError`, `AbortError`.

**Violations**

- HOW-IT-SHOULD-WORK §9.3: “Force-Grok / per-tool overrides: **show** which backend will run.”  
- §9.4: hybrid may message “Local fallback unavailable…” — **not implemented** on cards.  
- HOW-IT-WORKS §24.3 documents silent switch as known quirk — still open.

**Missing on `HistoryCard`:** no `providerUsed`, `routedAs`, `fallback: true`, or label suffix.

**Fix direction:** Record final provider on complete card; optional toast once per fallback; Settings toggle “Never auto-fallback”; fail loud when user mapped tool → Cloud but key missing.

---

#### H2 — Hybrid map gaps (plugin / sensory / quickEdit / others)

**Routable UI (`HYBRID_ROUTABLE_TOOLS`):**  
write, rewrite, chat, brainstorm, describe, expand, draft, feedback, visualize, analyze, continuity.

**Real `tool:` strings used in generation but NOT in UI map:**

| Tool id | Call site | Effective hybrid default |
|---------|-----------|---------------------------|
| `plugin` | `runPlugin` | **local** (cannot set cloud in UI) |
| `sensory` | `runSensoryRewrite` | **local** |
| `quickEdit` | `runQuickEdit` | **local** |
| `shrink` | `runShrinkRay` | **local** |
| `worldmap` | `runWorldMapAi` | **local** |
| `canvas` | canvas outline/twist | **local** |
| `toneRestyle` | Write tone restyle | **local** |
| `bible-suggest` | History label only; **callAI tool = `"write"`** | inherits **write** map |

**Documented** in HOW-IT-WORKS §24.6–7 and 02-ai-routing.md (“Unknown → local”). Still a product gap: power users cannot route Sensory / Quick Edit / Plugins to cloud without code.

**Mis-alias (H2b):** `suggestBibleField` History tool `bible-suggest` but `callAI({ tool: "write" })` — hybrid map and any future analytics attribute cost to Write. Same class of issue as “chapter titles use write” (§24.6).

---

#### H3 — Status chrome: readiness OK, messaging incomplete / product drift

**Implementation pills (`formatAiStatusLabel`):**

| Condition | Pill |
|-----------|------|
| cloud + key | `{Provider} connected` |
| cloud + no key | `{Provider} not connected` |
| local/hybrid + Ollama up | `Local Mode • Ollama connected` / `Hybrid • Ollama connected` |
| hybrid + Ollama down + key | `Hybrid · cloud fallback` (`HYBRID_CLOUD_FALLBACK_PILL`) |
| hybrid neither | `Hybrid · offline` |
| local offline | `Ollama offline` |

**Product wants (HOW-IT-SHOULD-WORK §9.2 / TRACKER notes):**

- `Hybrid · Cloud ready` (not “cloud fallback”)
- `Hybrid · Local ready`
- `100% Local · Ollama connected`

**Not lying about `connected` flag** — tests enforce canUseAi ↔ status.connected parity. But:

1. **Copy mismatch** confuses “ready” vs “fallback failure mode.”  
2. **Cloud “connected”** means **key present**, not live API health — overclaim vs “not connected.”  
3. **Toolbar badge** (`aiModeBadgeLabel`) is **mode-only** (`Hybrid Mode` / `Grok Mode`) — always looks fine while StatusBadge may be offline. Two badges, different honesty levels.  
4. `status.footer` / model name computed but **StatusBadge only shows pill** (footer unused there); RightSidebar shows pill too.

---

#### H4 — Describe (and related-words) on Replace allowlist

**Evidence:** `HISTORY_REPLACE_ALLOWLIST` includes `describe`. Describe prompts ask for description / word lists, not in-place prose rewrite. Replacing a multi-sentence selection with “five senses” output is easy to do in one click.

Product feature-audit guide says Prefer Copy for Describe; Replace still shown as primary-adjacent action.

**Severity:** high (easy accidental manuscript damage; not silent — user clicked Replace — but default affordance is dangerous).

---

#### H5 — Visualize gate vs canUseAi

- Text tools: `canUseAi` (Ollama **or** key in hybrid).  
- Visualize: needs Grok/OpenAI image path; Anthropic/Gemini cloud mode still `canUseAi === true` for text while Visualize fails with setup error.  
- Hybrid + only Ollama: text ready; Visualize still needs cloud image provider.  

Panels partially special-case (`VisualizePanel` reads hybrid visualize source). Selection Visualize opens panel (good) rather than silent fail. Residual: hybrid “ready” green does not imply image-ready.

---

### MEDIUM

#### M1 — Cursor-expand range math (`getRewriteSourceText`)

Builds chunk via string indices, then:

```ts
chunkTo = chunkFrom + chunk.length
```

ProseMirror positions are **not** UTF-16 string lengths of `textBetween` (node gaps, marks). Cursor-expanded Rewrite can store **wrong** `from`/`to` → Replace/Insert-after misaligned even without user edits.

Exact selection path uses real PM `from`/`to` — **correct**.

---

#### M2 — Describe Insert vs Expand Insert-after

| Tool | Replace | Insert behavior |
|------|---------|-----------------|
| rewrite / sensory / quickEdit / toneRestyle | yes | Insert **after** range when rangeOk |
| expand | yes | Insert **after** |
| describe | yes | plain **Insert at cursor** (not after), despite stored range |

Product §1.4 names Insert-after for Rewrite/Expand only — Describe Insert-at-cursor is intentional-ish, but UI label is generic “Insert” while Expand says “Insert after” — easy confusion when both have ranges.

---

#### M3 — Selection freeze coverage matrix

| Action | Freeze rewrite pending | Freeze spark pending | Range stored for History |
|--------|------------------------|----------------------|---------------------------|
| Rewrite | yes | — | yes (if exact) |
| Describe / Expand / Brainstorm | — | yes | yes |
| Quick Edit | — | yes | yes (quickEdit) |
| Related Words | — | yes (full ToolSource) | yes (describe) |
| Visualize | — | yes | stored but unused for apply |
| Feedback | — | yes | **no** range on card |
| Continuity | **no** (passes `text` only) | no | **no** (advisory OK) |
| Analyze | **no** (`selectionText` string) | no | N/A (proposal UI) |
| Comment | no | no | N/A (chat draft) |

**Gaps**

- Continuity selection: text arg is enough for coach; if `options.text` empty and selection collapsed, falls back to cursor expand / recent — OK.  
- Analyze: no PM range freeze (scope is text snapshot) — OK for AS flow.  
- Capture fallback when exact selection already gone: **text-only** pending (no synthesized range) — **correct** safety.

Document switch clears both pending stores — **matches** §1.3.

---

#### M4 — Word vs sentence selection menu

- Mode: `isSingleWordSelection` = single whitespace token after trim.  
- Word primary: comment, describe, quickEdit, relatedWords, brainstorm.  
- Sentence primary: comment, rewrite, expand, describe, quickEdit, brainstorm + More (visualize, feedback, analyze, continuity).  

Matches `04-shell-chat-stt-backend.md` and HOW-IT-SHOULD-WORK §2.

**Edge cases**

- `"don't"` / hyphenated tokens → word mode (fine).  
- Multi-word with non-breaking spaces may split oddly.  
- Menu actions always enabled; offline handled inside handlers/panels (not grey-dead) — aligns with historical trust fix.

**Brainstorm on selection** — product allows; not orphan UI.

---

#### M5 — Offline honesty — mostly good, residual edges

| Path | Honest? |
|------|---------|
| `canUseAi` false → Write disabled / banners | yes |
| Related Words / Continuity selection offline toast + Settings CTA | yes |
| History empty offline nudge | yes (`historyEmptyOfflineNudge.ts`) |
| Hybrid green + local-only plugins when Ollama down but key present | works via pre-call cloud for **mapped** tools; plugins stay local-mapped → may fail at Ollama while UI “ready” |
| Cloud key present but invalid/revoked | tools enabled; fail at network on card — OK; status still “connected” |
| Mid-stream network death | failCard with message; abort path “Cancelled” | yes |
| Hybrid silent fallback mid-failure | card completes **as success** on other backend — **dishonest about backend** (H1) |

---

#### M6 — Pre-call vs post-error fallback interaction

When hybrid + Ollama **marked** down + key: `resolveProvider` already returns cloud — no Ollama attempt.

When hybrid + Ollama **marked** up but call fails: error fallback to cloud (if key).

When hybrid + Ollama up + no key + local-mapped: stays Ollama; failures surface.

When hybrid + cloud-mapped + no key: `runCloudChat` **silently** uses Ollama (H1).

`ollamaConnected === undefined` (tests without runtime) does **not** auto-cloud — conservative; good.

---

#### M7 — `cloudProviderId` remap

`cloudProvider === "ollama"` → treat as **grok** for cloud routing. Defensive against bad persist; could surprise if UI ever offers ollama as cloud provider.

---

#### M8 — Toolbar / registry soundness

- 17 pin-able tools; default pins Write/Rewrite/Describe/Brainstorm.  
- `requiresAi` only on continuity, shrinkRay, sensoryRewrite (run-one-shots). Other tools open panels that self-gate — OK.  
- Pinned plugins: disabled + toast when offline — OK.  
- Unpinned host resolution avoids CSS hide-hacks — good.  
- No hybrid routing entry for pin-able sensory/quickEdit (ties to H2).

---

#### M9 — Keep & continue

Inserts card text at **cursor** (not after source range), then `runWrite({ mode: "auto", excludeIds })`. Matches Write semantics; can surprise if cursor moved far from original selection.

---

### LOW

#### L1 — History card never shows provider / model

Even without fallback, writer cannot audit “this rewrite was llama3.1 vs grok-4.” Privacy framing says cloud only when chosen — silent hybrid undermines that.

#### L2 — `aiModeBadgeLabel` lumps custom/openai-compat as “Cloud Mode”

Minor polish; Gemini/Anthropic/Grok named.

#### L3 — Visualize stores `sourceFrom`/`sourceTo` unused

Harmless dead fields on image cards.

#### L4 — Bullet separator inconsistency

Hybrid Ollama pill uses `•` (U+2022); cloud fallback uses `·` (middle dot). Cosmetic.

#### L5 — Docs drift

- HOW-IT-SHOULD-WORK §9.2 vs `formatAiStatusLabel` strings.  
- TRACKER claims RightSidebar “Hybrid · Cloud ready” — code uses `Hybrid · cloud fallback`.  
- Feature-audit-report Brainstorm “toolbar-only” is stale (selection has Brainstorm).

#### L6 — Tests gaps

Strong pure tests for readiness, resolveProvider, allowlist, resolveToolSource.  
**Missing:** router integration tests for silent fallback branches; replaceRange stale-doc tests; windowed+full-range Replace regression test.

---

### QUESTIONS (product)

| ID | Question |
|----|----------|
| Q1 | Should hybrid auto-fallback remain on by default, or opt-in after explicit “allow cloud fallback”? |
| Q2 | Should truncated rewrites **forbid** Replace or auto-narrow the range? |
| Q3 | Expand hybrid UI to sensory / quickEdit / plugin / shrink / worldmap / canvas? |
| Q4 | Describe: keep Replace, demote behind Confirm, or Copy-first? |
| Q5 | Status copy: “Cloud ready” vs “cloud fallback” — pick one product voice. |
| Q6 | Should History cards always show `Local · model` / `Cloud · provider` chip (even without fallback)? |

---

## 5. Subsystem deep dives

### 5.1 `canUseAi` / `isAiReady`

```
local  → ollamaConnected
cloud  → cloudKeyPresent
hybrid → ollamaConnected || cloudKeyPresent
```

- Cloud ignores Ollama (correct).  
- Local ignores keys (correct — no silent cloud).  
- `AI_OFFLINE_HINT` shared and accurate for hybrid.  
- Boot: key refresh on cloud/hybrid; Ollama poll on local/hybrid. Immediate `setPresent` on save/clear avoids lag.

**No remaining “grey tools while status offline” class bug** for the core matrix — residual is **image gate** and **unlisted hybrid local tools when only cloud is up**.

---

### 5.2 `resolveProvider` + `callAI`

Order matches docs. Notable behaviors:

1. **Silent missing-key hybrid path** is separate from error fallback — even **successful** “wrong backend.”  
2. **Visualize** early-out before chat adapters; ollama provider throws clear error; non-Grok/OpenAI throws clear error; Abort not retried.  
3. Streaming: Ollama fail after partial `onToken` then cloud fallback rewrites content — card may flicker partial→final without “switched provider” note.  
4. Adapters: Ollama NDJSON; Grok/OpenAI/custom openaiCompat; Anthropic messages; Gemini generateContent — wired as documented.

---

### 5.3 History apply (`historyApply` + UI)

**Allowlist (closed, tested):**  
`rewrite`, `expand`, `describe`, `sensory`, `quickEdit`, `toneRestyle`.

**Selection-rewrite subset (Before/diff, Insert after, Preview):**  
`rewrite`, `toneRestyle`, `sensory`, `quickEdit` — **not** expand/describe.

**Canvas:** Twist/Outline detected by label regex; Confirm apply; not on Replace list — good.

**Continuity:** no Replace; Insert notes; Track promises — matches §1.4 advisory rule.

**Range gate in `runGeneration`:** only persists `sourceFrom`/`sourceTo` when `to > from` — good.

**Replace fallback:** if range replace fails, `replaceSelectionInEditor` (live selection or insert at cursor) — can silently apply to wrong place if range fails partially; flash still says “Replaced.”

---

### 5.4 Selection freeze

**Correct design choices**

- Capture before dismiss.  
- Text-only fallback when range lost.  
- No `0…text.length` synthesis (`resolveToolSource` + DocumentEditor comments + tests).  
- Describe/Expand `allowCursorExpand: false` at run (needs intentional source).  
- Rewrite/QuickEdit/Sensory allow cursor expand.

**Risk cluster:** range validity at **apply** time (C2) and **window vs range** (C1), not freeze-at-capture.

---

### 5.5 Shell / toolbar / status

| Surface | Role | Honesty |
|---------|------|---------|
| StatusBadge | readiness pill + Check refresh | Good on `connected`; wording drift (H3) |
| Toolbar mode chip | opens AI settings; mode label only | Does not reflect offline |
| RightSidebar pill | same `formatAiStatusLabel` | Same as StatusBadge |
| More Tools | registry-driven; AI run-only gated | Good |
| Selection menu | word/sentence action lists from `toolbarLayout` | Good; offline deferred to action |

---

## 6. Intent vs implementation matrix

| Intent (HOW-IT-SHOULD-WORK / HOW-IT-WORKS) | Implementation | Verdict |
|--------------------------------------------|----------------|---------|
| Offline honest; no silent no-op generations | canUseAi + banners + toasts | **Match** (core) |
| Hybrid Ollama **or** key ready | isAiReady hybrid OR | **Match** |
| Status always truthful | readiness yes; copy/overclaim cloud health | **Partial** |
| Show which backend will run | Prose Mode backend string only; no History provider | **Gap** |
| Hybrid failures messaged | silent fallback | **Gap** (documented quirk) |
| Manuscript sacred; apply explicit | History apply model | **Match** (except range bugs) |
| Source freeze before menu dismiss | DocumentEditor capture* | **Match** |
| Resolve order exact → pending → expand | resolveToolSource | **Match** |
| Continuity suppress Replace | historyApply allowlist | **Match** |
| Word vs sentence menus | SelectionMenu + layout lists | **Match** |
| Hybrid map for core tools | 11 tools + defaults | **Match** |
| Plugins/sensory/quickEdit map | default local, no UI | **Documented gap** |
| Long rewrite window vs Replace | full range kept | **Known critical quirk** |
| Keys never in settings persist | partialize omits secrets | **Match** |

---

## 7. Exhaustive tool-id × hybrid × replace matrix

| `tool` string | Hybrid UI | Default | Replace? | Insert-after? | Notes |
|---------------|-----------|---------|----------|---------------|-------|
| write | yes | local | no | no | Keep & continue |
| rewrite | yes | local | yes | yes | C1 window risk |
| describe | yes | local | yes | no | H4 |
| expand | yes | local | yes | yes | |
| brainstorm | yes | local | no | Use in scene | |
| chat | yes | local | n/a | n/a | Chat panel |
| draft | yes | cloud | no | — | |
| feedback | yes | cloud | no | Insert | no range |
| visualize | yes | cloud | no | image insert | image gate |
| analyze | yes | local | no | proposal UI | |
| continuity | yes | local | no | Insert notes | |
| sensory | **no** | local | yes | yes | H2, C1 |
| quickEdit | **no** | local | yes | yes | H2 |
| toneRestyle | **no** | local | yes | yes | uses write-ish UX |
| plugin | **no** | local | no | Insert | H2 |
| shrink | **no** | local | no | Insert | |
| worldmap | **no** | local | no | re-apply map | |
| canvas | **no** | local | no | board/outline confirm | |
| bible-suggest | n/a | via **write** | no | — | H2b alias |

---

## 8. Recommended fix order (for later waves)

1. **C1** — truncated selection Replace policy (narrow range / disable / confirm).  
2. **C2** — range verify + clamp + documentId on apply.  
3. **H1** — surface provider + fallback on History (and optional fail-closed on cloud-mapped missing key).  
4. **H3** — unify status copy with product; optional readiness-aware toolbar chip.  
5. **H2** — either add hybrid rows for sensory/quickEdit/plugin or document permanent default-local in Settings help.  
6. **H2b** — stop routing bible-suggest as `tool: "write"`.  
7. **M1** — fix cursor-expand PM range calculation.  
8. **H4** — Describe Replace demotion / confirm.  
9. Tests for router fallbacks + windowed Replace.

---

## 9. Test coverage snapshot

| Suite | Covers | Gaps |
|-------|--------|------|
| `canUseAi.test.ts` | mode matrix | store integration |
| `connectionStatus.test.ts` | labels + parity with canUseAi | product string “Cloud ready” |
| `resolveProvider.test.ts` | local/cloud/hybrid/Q1/gemini/force | unknown tools default local (implicit) |
| `historyApply.test.ts` | closed allowlist / canvas labels | UI apply paths |
| `resolveToolSource.test.ts` | priority, no range borrow | PM math for expand |
| router | **none dedicated** | silent fallback, missing key |

---

## 10. One-line scorecard

| Subsystem | Soundness | Trust |
|-----------|-----------|-------|
| canUseAi / isAiReady | Strong | Strong |
| resolveProvider | Strong | Medium (silent pre-call cloud) |
| callAI hybrid fallback | Works | **Weak** (silent) |
| Hybrid map completeness | Incomplete by design | Medium |
| Adapters | Strong | Strong |
| Status / toolbar badges | Ready-state strong | Copy/overclaim medium |
| Selection freeze | Strong | Strong |
| Word/sentence menu | Strong | Strong |
| History allowlist | Strong | Strong |
| History range apply | **Weak** on long/stale | **Weak** |
| Offline empty/history nudge | Strong | Strong |

---

## 11. Auditor notes

- This audit is **implementation vs intent**, not a redesign. Several “gaps” are already documented as known quirks; they remain **open defects against the north-star trust model**.  
- Do not treat green StatusBadge as proof that a given tool will hit the backend the hybrid map claims — fallbacks and map holes intervene.  
- Highest leverage: **C1 + C2 + H1** (manuscript safety + honest routing).

*End of feature audit 09.*
