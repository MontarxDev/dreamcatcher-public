# Feature audit: Chat (allow edits, bible slim/full, insert, history)

**Status:** Wave 1 implementation audit (read-only)  
**Date:** 2026-08-02  
**Scope:** Project-aware Chat — prompt assembly, slim/full Story Bible, allow-edits JSON protocol, insert path, thread persistence, token caps, fence stripping.

**Primary files**

| Area | Path |
|------|------|
| Send / prompt | `/home/davis/Documents/DreamCatcher/src/domain/chat/sendChatMessage.ts` |
| Edit actions | `/home/davis/Documents/DreamCatcher/src/domain/chat/chatEditActions.ts` |
| Bible context | `/home/davis/Documents/DreamCatcher/src/domain/chat/chatBibleContext.ts` |
| UI | `/home/davis/Documents/DreamCatcher/src/components/sidebar-right/ChatPanel.tsx` |
| Store | `/home/davis/Documents/DreamCatcher/src/stores/chatStore.ts` |
| Editor insert | `/home/davis/Documents/DreamCatcher/src/lib/editorRegistry.ts` (`insertIntoEditor`, `getRecentEditorText`) |
| Tests | `chatEditActions.test.ts`, `chatBibleContext.test.ts` only |

**Intent references**

- `docs/plans/HOW-IT-SHOULD-WORK.md` — manuscript sacred; History as inbox; Chat lookback ~300 words; empty state copy
- `HOW-IT-WORKS.md` §13 — system assembly, history clip, allow-edits action list
- `docs/how-it-works/04-shell-chat-stt-backend.md` — prompt steps, actions, insert
- Product: AC-5 opt-in insert; F2 allow-edits with confirm; Q2B slim Bible + hash reuse

---

## 1. Executive summary

Chat is a **working, gated side conversation** with Story Bible + ~300-word editor lookback, optional allow-edits JSON proposals (user-confirmed apply), and opt-in “Insert into editor.” Trust model for **Bible/editor mutations via allow-edits is sound** (no silent AI apply). Token work (slim 900 / full 1500, history clip, fence strip in history) is real.

The largest correctness hole is **Story Bible “unchanged” hash reuse across turns on a stateless `callAI` path**: after turn 1, later turns often **omit the Bible block entirely** while telling the model to “keep using” facts it never has in the current request. That undermines multi-turn project-aware chat — the main product promise.

Secondary systemic issues: **unbounded per-thread message growth** in persisted storage; **no cancel/abort**; **insert bypasses History** (intentional exception, weaker review); **JSON fence protocol is brittle**; **no thread picker** despite multi-thread store support.

| Severity | Count (approx.) |
|----------|-----------------|
| critical | 0 (no silent manuscript overwrite by AI) |
| high | 3 |
| medium | 10 |
| low | 8 |
| question | 3 |

---

## 2. Intended behavior vs implementation

### 2.1 Product intent (compressed)

| Intent | Source | Implemented? |
|--------|--------|--------------|
| Project-aware chat (Bible + recent prose) | Phase 9, HOW-IT-WORKS | **Partial** — Bible often dropped after turn 1 (hash reuse bug) |
| Lookback ~300 editor words | HOW-IT-SHOULD-WORK §4.4 | **Yes** — `getRecentEditorText(300)` |
| Skip `excludeFromAi` docs | Q5 / TRACKER | **Yes** |
| Slim Bible default; optional full | Wave 2B / Q2B | **Yes** — 900 / 1500 words + UI toggle |
| Chat-only vs Allow edits + confirm | F2, writing-suite parity | **Yes** — toggle + `requestConfirm` |
| Opt-in insert (not default destructive) | AC-5 | **Yes** — button per assistant message |
| Never claim already applied | prompt protocol | **Prompted**; not enforced |
| Offline honest | HOW-IT-SHOULD-WORK §1.2 | **Yes** — `useCanUseAi` + `AI_OFFLINE_HINT` |
| Every generation → History card | HOW-IT-SHOULD-WORK §1.2.2 | **No** — Chat intentionally skips History |
| Cancel in-flight gen | HOW-IT-SHOULD-WORK §1.2.3 | **No** — no `AbortSignal` / cancel UI |
| Empty: “Uses Bible + recent words…” | HOW-IT-SHOULD-WORK § empty states | **Partial** — longer empty copy; close enough |

### 2.2 Runtime flow (as coded)

```
ChatPanel.onSend(allowEdits, fullBible)
  → sendChatMessage(text, opts)
      → ensureThread(projectId)
      → addMessage(user) + addMessage(assistant, "")
      → setBusy(true)
      → recent = excludeFromAi ? "" : getRecentEditorText(300)
      → if bible.enabled:
           formatForPrompt(slim|full, contextText: recent)
           content-hash cache + resolveChatBibleBlock (reuse or dump)
      → system = role + editProtocol + project + bible section + recent
      → history = last 12 msgs × 700 chars (strip ```json on assistant)
      → prompt = history + current user + "Assistant:"
      → callAI({ tool: "chat", stream, defaultTemp/MaxTokens, onToken → setMessageContent })
      → finally setBusy(false)

UI per assistant message:
  - if parseChatEditActions(content).length → "Review & apply edits"
      → requestConfirm → applyChatEditAction each (bible setData / insertIntoEditor)
  - always: "Insert into editor" → proseForEditorInsert → insertIntoEditor (no confirm)
```

`callAI` always builds a **fresh** `system` + single `user` message (flattened history inside the user prompt). Providers (Ollama / OpenAI-compat / etc.) have **no cross-turn session memory**.

---

## 3. Deep dives (required themes)

### 3.1 Silent edit risk

**Verdict: allow-edits apply path is not silent; insert is opt-in one-click; residual risks are review quality and permanence, not auto-mutation.**

| Path | Auto? | Confirm? | Notes |
|------|-------|----------|-------|
| AI reply text | N/A | — | Streamed into chat store only |
| `applyChatEditAction` (Bible) | No | Yes (`requestConfirm`) | `setData` → debounced persist 500ms — **no undo stack** |
| `applyChatEditAction` (`insert_editor`) | No | Yes (same batch confirm) | Same as insertIntoEditor |
| “Insert into editor” button | No | **No** | User click only; AC-5 by design |
| Chat-only mode claims | Prompt only | — | Model may still invent “I updated the Bible” |

**What is protected well**

- No code path runs `applyChatEditAction` without `requestConfirm` returning true (`ChatPanel.onApplyEdits`).
- Character/location adds skip empty names and case-insensitive duplicates.
- Style / timeline / synopsis use `fillOrAppend` — **do not blank-overwrite** existing non-empty fields; append if not already contained.
- Chat-only system string forbids claiming edits; allow-edits string forbids claiming already applied.
- Default `allowEdits = false` (React state, not persisted).

**Residual risks (not “silent AI write,” but trust-adjacent)**

1. **One-shot confirm for a whole action list** — description is short labels (insert shows first 60 chars + `…`). User can confirm a large `insert_editor` or multi-field append without seeing full payloads (**medium**).
2. **Bible apply has no History / undo** — unlike Analyze review-apply, chat Bible mutations are immediate store writes (**medium** vs “propose → review → apply” culture).
3. **Insert button has no second confirm** — easy accidental manuscript pollution; recoverable via TipTap undo if focus/session still allows (**medium** UX / trust).
4. **`insertIntoEditor` does not HTML-escape** — `text.replace(/\n/g, "<br>")` then TipTap `insertContent`. Angle brackets / forged tags in model output can become structure, not plain text. Same pattern as other editor inserts; the rewrite Preview is immune (it is a decoration drawn with DOM text nodes, never parsed as HTML or inserted into the document — PR #60) (**medium** content integrity).
5. **Batch partial failure** — `actions.map(apply…)` continues after “No editor focused” / “already exists”; toast joins notes. No rollback of earlier successful Bible writes in the same batch (**medium**).
6. **Review & apply available even if “Allow edits” is currently off** — based on message content only. Safer than hiding apply (user still confirms), but can surprise if a chat-only model emits a fence (**low**).

**No critical “AI rewrote the manuscript without a click” path found.**

---

### 3.2 JSON protocol reliability

**Verdict: works for well-behaved models with a single clean ```` ```json ```` actions fence; brittle under real LLM variance.**

#### Protocol (when `allowEdits`)

Prompt requires an appended fenced block:

```json
{"actions":[ ... known types ... ]}
```

Types allowed in parser (`chatEditActions.ts`):

- `insert_editor` (`text`)
- `set_style` (`value`)
- `append_timeline` (`value`)
- `append_synopsis` (`value`)
- `add_character` (`name`, optional `role`, `note`)
- `add_location` (`name`, optional `notes`)

Hard cap: **8** actions (`slice(0, 8)`). Unknown types skipped. `JSON.parse` failure → `[]` (silent).

#### Fence handling

```ts
const FENCE_RE = /```json\s*([\s\S]*?)```/i;
```

| Behavior | Implication |
|----------|-------------|
| Not global | **Only first** ```` ```json ```` fence parsed/stripped |
| Language tag required (`json`) | Bare ```` ``` ```` or `jsonc` → **no actions** |
| Non-greedy to first closing fence | ```` ``` ```` **inside** an `insert_editor` string (if model messes quoting) truncates match → parse fail |
| Case-insensitive tag | ```` ```JSON ```` OK |
| Unfenced JSON | **Ignored** |
| Extra prose after fence | OK |
| Multiple action fences | First wins; rest remain in display + history unless stripped by first match only |

#### Display vs strip

- **Bubble UI** shows raw assistant content **including** the JSON fence (ugly; protocol leaks into reading surface).
- **History clip** (`clipHistoryMessage`) strips fence for **prompt history only**.
- **`proseForEditorInsert`**: prefers first `insert_editor.text`; else `stripChatEditActionsFence(content)` so insert path avoids dumping protocol (tested).

#### Failure modes

| Failure | User impact | Severity |
|---------|-------------|----------|
| Model omits fence / wrong schema | No “Review & apply”; user must copy manually | medium (feature soft-fail) |
| Malformed JSON | Same; no error toast explaining parse fail | medium |
| Actions when allow-edits was off | Button still appears if fence present | low |
| Cap 8 silent drop | Later actions never offered | low |
| `set_style` name vs append behavior | Confirm says “Set writing style sample” but non-empty fields **append** via `fillOrAppend` | medium (label lie) |
| Docs drift (`insert_note` in old F2 spec) | Spec stale; code has `insert_editor` + synopsis/location | low |
| No size limit on action strings | Huge insert/style dumps possible after confirm | medium |
| Streaming partial fence | Mid-stream may show broken fence; apply button appears only when parse succeeds | low |

#### Test coverage

- Happy parse + no-fence empty + insert strip + prefer `insert_editor` — **present**.
- Missing: malformed JSON, multiple fences, nested triple-backticks, `applyChatEditAction` behavior, allow-edits off still parsing, integration with `sendChatMessage`.

---

### 3.3 Insert path

**Two insert surfaces**

| Surface | Trigger | Confirm | Payload |
|---------|---------|---------|---------|
| A. Allow-edits `insert_editor` | Review & apply | Yes | Action `text` only |
| B. “Insert into editor” | Per-message button | **No** | `proseForEditorInsert` |

**`proseForEditorInsert` (good)**

1. If any `insert_editor` action with non-empty text → that text only (avoids dumping commentary + JSON).
2. Else strip JSON fences from full reply.

**`insertIntoEditor` (shared)**

```ts
editor.chain().focus().insertContent(text.replace(/\n/g, "<br>")).run();
```

- Cursor/selection of **active** registered TipTap editor.
- Failure → toast “No editor focused”.
- **No History card**, no purple preview, no Replace/Insert choice set.
- Newlines → `<br>` only (not paragraph split like some History paths) — long prose may become one run-on block visually (**low**).
- Unescaped HTML risk noted above (**medium**).

**Trust vs HOW-IT-SHOULD-WORK**

- Manuscript still requires a user click (sacred rule holds).
- Rule “History is the inbox” is **intentionally violated** for Chat (documented AC-5). Consequence: no card-level Discard/Copy/Keep & continue; weaker audit trail for what entered the manuscript from chat (**question** / product).

**Comment → Chat**

- Selection “Comment” seeds `pendingDraft` with selection quote and switches right tab to Chat — does **not** auto-send (**good**).

---

### 3.4 Thread persistence

**Store:** `useChatStore` + zustand `persist` name `dreamcatcher.chat`.

**Persisted**

```ts
partialize: (s) => ({
  threads: s.threads.slice(0, 40),
  activeThreadId: s.activeThreadId,
})
```

- Up to **40 threads** (array order: newest prepended).
- **All messages** inside those threads (no per-thread message cap).
- `busy` / `pendingDraft` not persisted (**good** for busy).

**Thread lifecycle**

| API | Behavior | UI wired? |
|-----|----------|-----------|
| `ensureThread(projectId)` | Keep active if same project; else first thread for project; else create | Yes — on `projectId` change |
| `newChat(projectId)` | Prepend empty thread, set active | Yes — Plus button |
| `setActiveThread` | Exists | **No UI** (cannot reopen older threads for same project) |
| `clearActive` | Clears messages on active | **No UI** |

**Project isolation**

- Threads carry `projectId`; `ensureThread` switches/creates by project.
- Orphan threads for deleted projects remain until pushed past the 40-thread persist window (**medium** localStorage clutter).
- Chat is **not** in project zip / SQLite project export — device-local only (**question** if cross-device expected).

**Bible hash map**

- `threadBibleHashes: Map` in module memory — **not** persisted.
- After reload: `previousThreadHash` is null → full Bible re-sent on first post-reload turn even if messages exist (**correct** for correctness; wasteful once).
- Map never pruned when threads drop → minor leak of threadId keys (**low**).

**Title**

- First user message, 40 chars — fine.

---

### 3.5 Unbounded thread / storage growth

| Dimension | Cap? | Reality |
|-----------|------|---------|
| Threads persisted | 40 | Older threads **silently dropped** from localStorage on rehydrate/write |
| Messages per thread | **None** | Grows forever in memory + persist |
| Prompt history | 12 msgs × 700 chars | Storage still holds full text |
| Action fence in stored messages | Full raw content | Protocol + long prose kept |
| Streaming updates | Every `onToken` `setMessageContent` | Persist middleware may rewrite large blobs often (**medium** perf) |
| `threadBibleHashes` | Unbounded Map | low |
| Format cache | Single global key | fine |

**Prompt-side caps (good, incomplete protection for storage)**

```ts
HISTORY_MSG_CHARS = 700
HISTORY_MSG_COUNT = 12
CHAT_SLIM_MAX_WORDS = 900
CHAT_FULL_MAX_WORDS = 1500
// + formatBibleForPrompt enforceWordBudget
// completion: settings.defaultMaxTokens (default 800)
```

**Risks**

1. **Long-lived chat → large localStorage** — can hit browser quota; persist fail is typically silent in zustand (**high** for heavy users).
2. **40-thread slice** loses older conversations without warning (**medium**).
3. **New chat** creates threads; no archive UI → users “New chat” often → pressure on 40 limit while old full threads remain fat (**medium**).
4. **No cancel** — stuck streams hold `busy` until network ends; no user abort (**medium**).

---

### 3.6 Allow-edits UX

**Controls (`ChatPanel`)**

- Checkbox: “Allow edits (confirm before apply)” — default **off**, session-local.
- Checkbox: “Full Story Bible” — default **off** (slim), session-local; title explains slim vs full.
- Empty state explains slim Bible, ~300 words, allow edits, mic.
- Per assistant message: optional **Review & apply edits** (violet) + **Insert into editor**.

**Strengths**

- Default chat-only reduces accidental structured edits.
- Confirm dialog lists human descriptions before apply.
- Offline: input disabled + offline hint; send disabled when `!canChat`.
- Ctrl/Cmd+Enter send; multi-line textarea + mic (VT).

**Gaps**

| Gap | Severity |
|-----|----------|
| No per-action multi-select / edit before apply | medium |
| Confirm descriptions truncate insert text aggressively | medium |
| Raw JSON fence visible in transcript | low |
| No indicator which past turn was generated with allow-edits on | low |
| No “Clear chat” / thread list / rename | medium |
| Toggle does not re-prompt mid-thread (“now you may propose actions”) beyond next send’s system string | low (OK) |
| HOW empty state vs shipped copy drift | low |
| `set_style` confirm label vs append behavior | medium |
| No cancel while “Thinking…” | medium |
| Success toast may be long (`notes.join(" · ")`) | low |

---

### 3.7 Token caps and fence stripping (explicit)

| Mechanism | Where | Value | Assessment |
|-----------|-------|-------|------------|
| Slim Bible words | `CHAT_SLIM_MAX_WORDS` | 900 | Aligned with Write slim |
| Full Bible words | `CHAT_FULL_MAX_WORDS` | 1500 | Aligned with full format default |
| Mention-gate via `contextText: recent` | `formatForPrompt` | recent 300w | Good for cast relevance |
| Format cache | `getCachedFormattedBible` | 1-slot by key | Avoids re-serialize |
| Hash reuse pointer | `resolveChatBibleBlock` | skip re-dump | **Broken for stateless APIs** (see §4.1) |
| History count | `HISTORY_MSG_COUNT` | 12 | Reasonable |
| History chars | `HISTORY_MSG_CHARS` | 700 | Aggressive; loses detail |
| Fence strip in history | `stripChatEditActionsFence` | first fence | Good intent; not global |
| Fence strip on insert | `proseForEditorInsert` | yes | Good |
| Completion maxTokens | `settings.defaultMaxTokens` | default **800** | May truncate long allow-edits JSON + prose (**medium**) |
| Temperature | `defaultTemperature` | 0.7 | Shared defaults |
| Editor lookback | 300 words | matches intent | Good |

**Fence stripping details**

- Assistant history: strip then clip — prevents protocol bloat in prompts (**good**).
- User messages: not stripped (N/A).
- Stored messages: **never** stripped — full fences remain in UI and localStorage.
- Only first ```` ```json ```` fence removed per `stripChatEditActionsFence` call.

---

## 4. Findings (prioritized)

### HIGH

#### H1 — Multi-turn Story Bible hash reuse drops Bible from subsequent requests

- **Files:** `chatBibleContext.ts` `resolveChatBibleBlock`; `sendChatMessage.ts` assembly; `src/ai/*` one-shot messages.
- **What:** When `hasPriorTurns && previousThreadHash === blockHash`, system section becomes  
  `Story Bible: (unchanged since prior turn — keep using the same Story Bible facts already provided)`  
  and the formatted block is **not** included.
- **Why wrong:** Each `callAI` sends a **new** system + prompt. Providers do not remember prior system content. Flattened history is user/assistant text only (and clipped) — **not** the prior Bible dump.
- **Impact:** From turn 2 onward (common case: Bible unchanged), Chat is often **not** project-Bible-aware. Contradicts “Do not invent Bible facts that contradict provided Story Bible context” because context is missing. Token “win” is a **correctness loss**.
- **Note:** Cache key includes `recent` editor text, so typing can force re-dump; idle multi-turn Q&A hits the bug hardest.
- **Fix directions:** Always inject slim/full Bible every turn; **or** inject a synthetic sticky history segment that is not subject to “unchanged” elision; **or** use provider prompt-caching APIs explicitly. Do **not** rely on model memory of prior system prompts.

#### H2 — Unbounded messages per thread in persisted localStorage

- **Files:** `chatStore.ts` persist partialize.
- **What:** Threads capped at 40; **messages inside a thread unlimited**. Streaming rewrites full thread graph often.
- **Impact:** Quota pressure, sluggish rehydrate, possible silent persistence failure, privacy surface (full chat + JSON actions retained indefinitely on disk).
- **Fix directions:** Cap messages per thread (e.g. keep last N); optional “compress older”); debounce persist during stream (persist final only); warn on storage failure.

#### H3 — Chat has no cancel / abort

- **Files:** `sendChatMessage.ts` (`callAI` without `signal`); `ChatPanel` (busy spinner only).
- **What:** HOW-IT-SHOULD-WORK expects cancel for generations; History tools use abort; Chat does not.
- **Impact:** Hung provider leaves UI busy; user cannot stop a bad/long stream; must wait or reload.
- **Fix directions:** `AbortController` + Cancel button; mark assistant message cancelled.

---

### MEDIUM

#### M1 — Allow-edits confirm is all-or-nothing with weak previews

- No multi-select; insert description is 60-char slice; large Bible appends not shown full.
- **Fix:** Checklist UI with expand-full; optional exclude actions.

#### M2 — Insert path bypasses History (design exception with cost)

- No discard/copy card; weaker audit; easier accidental insert.
- **Fix (optional):** Soft confirm for long inserts; or dual-write a History card marked “from Chat.”

#### M3 — `insertIntoEditor` HTML-unescaped

- Model/`insert_editor` content can inject markup via `insertContent`.
- **Fix:** Escape like the `plainTextToInsertHtml` helper in `editorRegistry` (Replace / Insert paths); insert as text nodes or escaped HTML.

#### M4 — JSON protocol brittleness

- First fence only; requires `json` tag; silent parse failures; nested ``` risk; maxTokens 800 may cut off trailing JSON.
- **Fix:** More tolerant extractor; raise chat maxTokens when allowEdits; surface “could not parse actions”; strip all fences with `/g`.

#### M5 — `set_style` labels vs `fillOrAppend` behavior

- Confirm: “Set writing style sample”; non-empty → append.
- **Fix:** Rename action to `append_style` or show “append/fill” in description; never imply replace without confirm mode.

#### M6 — Batch apply no transactional rollback

- Mid-list insert failure still commits earlier Bible writes.
- **Fix:** Apply Bible clones once; or stop on first failure; or two-phase preview.

#### M7 — No thread list / switcher; `setActiveThread` dead in UI

- “New chat” orphans previous thread until persist drops it; user cannot return.
- **Fix:** Simple thread list per project; archive/delete.

#### M8 — Persist drops threads beyond 40 with no UX

- Silent history loss.
- **Fix:** Toast or export; LRU by `updatedAt` with explicit “older chats removed.”

#### M9 — Raw JSON protocol visible in chat bubbles

- Hurts readability; confuses non-technical writers.
- **Fix:** Render `stripChatEditActionsFence` for display; keep raw in data for parse.

#### M10 — Completion budget default 800 may truncate allow-edits answers

- Long prose + trailing JSON cut mid-fence → parse fail, partial answer.
- **Fix:** Chat-specific higher cap when allowEdits; or two-phase (answer then actions).

---

### LOW

#### L1 — `stripChatEditActionsFence` / parse not global

- Second ```json block remains in history/display.

#### L2 — `describeChatEditAction` always appends `…` on insert

#### L3 — Empty-state copy ≠ HOW-IT-SHOULD-WORK one-liner

#### L4 — Docs: F2 mentions `insert_note`; code uses different set

#### L5 — `threadBibleHashes` never pruned

#### L6 — No unit tests for `applyChatEditAction` / `sendChatMessage`

#### L7 — Paragraph structure on insert (`<br>` only)

#### L8 — Format cache single global entry (fine; document only)

---

### QUESTIONS (product)

#### Q1 — Should Chat remain outside History forever?

- Sacred click is preserved; inbox rule is not. Decide: stay exception vs optional “Send reply to History.”

#### Q2 — Should allow-edits Bible mutations enter Analyze-like review UI?

- Current: confirm dialog → immediate `setData`. Heavier review would match Analyze trust loop.

#### Q3 — Cross-device / export of chat threads?

- Currently localStorage only; not in project package.

---

## 5. Intentional divergences (not bugs)

| Item | Notes |
|------|-------|
| Chat not creating History cards | Documented product exception (side chat vs tool inbox) |
| Insert without confirm | AC-5 opt-in button |
| No chiclets / exclude-from-Bible for Chat | Chat uses master Bible toggle only; no Keep & continue chiclets |
| Default maxTokens shared with settings | Same as plugins path; not chat-specific |
| Comment seeds draft only | Correct; no auto AI |

---

## 6. Test matrix (current vs needed)

| Area | Today | Gap |
|------|-------|-----|
| `parseChatEditActions` happy/empty | Yes | Malformed, multi-fence, nested ``` |
| `proseForEditorInsert` | Yes | Empty insert_editor falls through |
| `resolveChatBibleBlock` reuse | Yes | **Does not assert** that reuse is safe under stateless API (test encodes current broken contract) |
| `chatBibleFormatOptions` slim/full | Yes | — |
| `applyChatEditAction` | **No** | Dupes, fillOrAppend, insert fail |
| `sendChatMessage` assembly | **No** | excludeFromAi, history clip, busy, error path |
| ChatPanel UX | **No** | Confirm gating, insert toasts |
| Persist caps | **No** | 40 threads, message growth |

---

## 7. Suggested fix order (for later waves)

1. **H1** — Fix multi-turn Bible injection (correctness > tokens). Revisit hash reuse only with a mechanism that still **places facts in the current request**.
2. **H3** — Abort/cancel for chat streams.
3. **H2** — Cap messages + safer persist (final-only during stream).
4. **M4/M10** — Harden JSON protocol + allow-edits token budget.
5. **M3** — Escape insert content.
6. **M1/M5/M9** — Allow-edits UX polish (preview, labels, hide fence in UI).
7. **M7/M8** — Thread list + honest eviction.
8. Expand unit tests so H1 cannot regress.

---

## 8. Code anchors (quick reference)

**History clip + fence strip in prompt**

```17:28:src/domain/chat/sendChatMessage.ts
/** Cap each prior message when building the prompt (tokens). */
const HISTORY_MSG_CHARS = 700;
/** Max prior turns (user+assistant pairs roughly). */
const HISTORY_MSG_COUNT = 12;

function clipHistoryMessage(role: string, content: string): string {
  // Drop JSON action fences from assistant history so protocol doesn't bloat turns.
  const body =
    role === "assistant" ? stripChatEditActionsFence(content) : content.trim();
  // ...
}
```

**Hash reuse (problematic pointer)**

```73:85:src/domain/chat/chatBibleContext.ts
  if (
    input.hasPriorTurns &&
    input.previousThreadHash &&
    input.previousThreadHash === hash
  ) {
    return {
      systemBibleSection:
        "Story Bible: (unchanged since prior turn — keep using the same Story Bible facts already provided)",
      nextThreadHash: hash,
      reused: true,
    };
  }
```

**Fence parse + cap 8**

```18:76:src/domain/chat/chatEditActions.ts
const FENCE_RE = /```json\s*([\s\S]*?)```/i;
// ...
    return out.slice(0, 8);
```

**Apply only after confirm (UI)**

```65:79:src/components/sidebar-right/ChatPanel.tsx
  const onApplyEdits = async (content: string) => {
    const actions = parseChatEditActions(content);
    // ...
    const ok = await requestConfirm({ /* ... */ });
    if (!ok) return;
    const notes = actions.map((a) => applyChatEditAction(a));
```

**Persist cap threads only**

```166:171:src/stores/chatStore.ts
      name: "dreamcatcher.chat",
      partialize: (s) => ({
        threads: s.threads.slice(0, 40),
        activeThreadId: s.activeThreadId,
      }),
```

**Insert without escape**

```13:17:src/lib/editorRegistry.ts
export function insertIntoEditor(text: string): boolean {
  const editor = getActiveEditor();
  if (!editor) return false;
  editor.chain().focus().insertContent(text.replace(/\n/g, "<br>")).run();
  return true;
}
```

---

## 9. Bottom line

Chat’s **trust core for structured edits is solid**: proposals only, confirm before Bible/editor apply, insert is an explicit button, chat-only by default, offline gating honest, slim/full Bible toggles exist, history/fence clipping reduces prompt bloat.

The feature is **not yet sound as multi-turn project chat** because **Bible hash reuse removes lore from the live request** (H1). Persistence and operability lag (unbounded messages H2, no cancel H3). Protocol and insert paths need hardening for real models and manuscript cleanliness.

**Wave 1 rating:** *Usable single-turn sidekick; multi-turn Bible awareness and long-session hygiene need work before “done.”*
