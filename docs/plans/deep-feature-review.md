# DreamCatcher Deep Feature Review

**Date:** 2026-07-25  
**Type:** Audit-only (no code changes in this pass)  
**Scope:** Full product feature catalog, verification of trust model, AI gating, prompts, and token efficiency  
**Artifact purpose:** Historical snapshot for joint product/engineering review (as of 2026-07-25)

> ### SUPERSEDED — do not treat as current bug list
>
> **This audit is frozen in time.** Almost every **P0 / P1 “broken” claim below was fixed** in Q1–Q12 (2026-07-25/26) and the **Feature Polish Marathon** (2026-07-26).
>
> | Use this for status instead | Path |
> |-----------------------------|------|
> | Living progress | [`implementation-progress.md`](implementation-progress.md) |
> | Marathon outcomes | [`feature-polish-marathon-report.md`](feature-polish-marathon-report.md) |
> | Tracker checkboxes | [`docs/TRACKER.md`](../TRACKER.md) |
>
> **Still intentional product choices (not bugs):** World Map AI **auto-applies** layout/connections with session **Undo** (optional History-only mode). Prose Modes are **craft profiles**, not separate model suites.
>
> Keep this file for historical feature-catalog research. Prefer code + progress docs when they disagree with §1–§6 “fail” rows.

---

## North-star product contract

DreamCatcher is a **local-first** writing partner (Tauri + React). The sacred contract is:

> **Intent → Propose → History → user Apply**

- The **manuscript is sacred**. Core prose tools never write into the open document body until the user Inserts, Replaces, Previews, or Keep-and-continues from History.
- AI readiness must be **honest**: tools enable only when a real backend exists; offline states explain themselves (no silent greys).
- Secrets never enter SQLite, settings blobs, or `.zip` exports.
- Original DreamCatcher surfaces (Analyze review-apply, Continuity Coach, Promise tracker, World Map, Recycling Bin, Dependency Gate, Ollama one-stop, offline STT) must stay aligned with the same propose-then-apply discipline.

When docs, polish trackers, and code disagree, **code + verified checks win** for this report; doc contradictions are called out explicitly.

---

## 1. Executive summary

DreamCatcher has largely shipped a **v0.1 typical fiction suite** plus a strong set of **local-first originals**. Core prose tools (Write / Rewrite / Describe / Expand / Brainstorm), Story Bible, History apply, Analyze multi-pass review-apply, Chat allow-edits with confirm, Continuity + Promise tracker, World Map, Visualize (cloud images), plugins, import/export, Ollama setup, offline STT, and soft-delete safety nets are **substantially working**.

**Trust model holds for the main prose path.** Write, Rewrite, Describe, Expand, Brainstorm, Continuity (no Replace), Analyze (review before apply), and Bible suggest all land proposals in History (or structured review) and wait for the user.

**~~Highest-risk gaps (as of this audit)~~ — all closed after Q1–Q12 + Feature Polish Marathon:**

| Priority | Issue (historical) | Status now |
|----------|-------------------|------------|
| P0 | Hybrid + key → dead Ollama | **Fixed** Wave 1 |
| P0 | Clear API keys stale present | **Fixed** Wave 1 |
| P0 | Generate Scenes silent replace | **Fixed** Wave 1 |
| P0 | Canvas Twist auto-adds board cards | **Fixed** Wave 1 |

**~~Next wave (P1)~~ — largely shipped** (History Replace allowlist, invent-on-empty, token windowing, chapter picker, etc.). See `implementation-progress.md` and `feature-polish-marathon-report.md`.

**Strategic backlog** remaining (not P0 bugs): series depth, plugin marketplace, local Visualize, optional model-suite Prose Modes.

**Write lookback:** HOW target band ~400–600w; code may use a higher lookback for continuity — intentional, not a silent-overwrite bug.

---

## 2. DreamCatcher originals (keep and protect)

| Original | Behavior | Status |
|----------|----------|--------|
| **Analyze Story** multi-pass review-apply | Pass A/B/C → proposal stash → Review modal → selected merges to Bible/Canvas/Draft/Map | Working (trust model gold standard) |
| **Continuity Coach** | Advisory digest vs Bible; no Replace | Working |
| **Promise tracker** | Open threads from Continuity; advisory checklist | Working |
| **World Map** | React Flow locations/edges/journeys; AI suggest → History; journey confirm-apply | Working (layout apply missing; dual location dump) |
| **Offline STT** | Whisper + Vosk local dictation | Working |
| **Ollama one-stop** | Detect/install/pull/recommend models in Settings | Working |
| **Dependency Gate** | First-run audio/voice deps with PolicyKit review | Working |
| **Recycling Bin** | Soft-delete + restore/purge; History session-only (correct) | Working |
| **Species-aware portraits** | humanoidForm, multi-portrait, anti-anthro constraints | Working |
| **Project Image Repository** | Local images + Bible Images tab | Working |
| **Shrink Ray / Sensory Rewrite** | Extra tools → History | Partial (trust/token polish) |
| **Series grouping MVP** | Per-project series name badge | Partial |
| **Hybrid Local/Cloud/Hybrid readiness** | Unified `canUseAi` + status labels | Partial (runtime map gap) |

---

## 3. Complete DreamCatcher feature catalog

Status key: **working** · **partial** · **broken** · **stub** · **missing**

### 3.1 Prose tools

| ID | Name | Intended | Status | Entry points | Code paths | Notes |
|----|------|----------|--------|--------------|------------|-------|
| selection-menu | Selection Menu | Context toolbar; word vs sentence actions; never mutates until History apply | working | DocumentEditor selection | `SelectionMenu.tsx`; `DocumentEditor.tsx` | Actions not AI-gated at open; downstream gates |
| selection-word-mode | Word selection actions | Comment, Describe, Quick Edit, Related Words, Brainstorm | working | Word highlight | `WORD_ACTIONS` | No Rewrite/Expand on single word |
| selection-sentence-mode | Sentence/passage actions | Comment, Rewrite, Expand, Describe, Visualize, Feedback, Analyze, Continuity, Quick Edit, Brainstorm | working | Multi-word highlight | `SENTENCE_ACTIONS` | Float panels at menu position |
| resolve-tool-source | resolveToolSource / capture | override → exact → pending → optional cursor expand; never fake 0…len ranges | working | All rewrite/spark runners | `resolveToolSource.ts` | High trust for Replace safety |
| pending-source-freeze | pendingSource freeze | Freeze text+range on panel open; clear on doc switch; not persisted | working | Panel open / selection | `rewriteSettings` / `sparkSettings` | Enables Replace after selection dismiss |
| write-button | Write toolbar | Primary Auto; chevron Auto/Guided/Tone/Settings | working | ToolBar, CommandPalette | `WriteButton.tsx` | Primary greys offline |
| write-auto | Write • Auto | Continue from recent prose → N History cards | working | Write primary / menu | `runWrite.ts` | 1800w lookback; slim Bible if ≥400w |
| write-guided | Write • Guided | User instruction → new prose only | working | Write menu; empty-doc chips | `runWrite` guided | Empty-doc chips: Rough Draft, 3 Openings, Chat idea |
| write-tone-shift | Write • Tone Shift | Continue with tone tags | partial | Write menu Tone panel | `runWrite` toneShift | UI implies restyle; code continues from end |
| write-settings-panel | Write settings | Cards, length, creativity, prose mode, key details, Bible | working | Write menu Settings | `WriteSettingsPanel.tsx` | Prose modes = craft strings, not SKUs |
| write-card-count-length | Card count & length | 1–5 cards; ~50/150/300/custom | working | Settings + runners | `writeSettings` | maxTokens ≈ targetWords×2.2 |
| write-history-keep-continue | Keep & continue | Insert then Auto with chiclet exclusions | working | History write cards | `HistoryCardView` | Sacred apply-first path |
| rewrite-button | Rewrite toolbar | Quick Rephrase if source+AI; panel otherwise | working | ToolBar, palette, selection | `RewriteButton.tsx` | Primary greys only when busy (opens panel offline) |
| rewrite-presets-builtin | Builtin rewrite presets | 11 presets incl. Rephrase, Show not Tell, Author Style | working | RewritePanel | `rewriteSettings` | Full bible once per batch |
| rewrite-custom-presets | Custom rewrite presets | Freeform + save | working | Customize… | `rewriteSettings` customPresets | Offline draftable |
| rewrite-advanced-options | Cards, length, tones, style | 1–5; length mode; tone chips; keep style | working | RewritePanel advanced | `RewriteButton.tsx` | “Generate N cards” label misreads as action |
| rewrite-floating-selection | Floating Rewrite | Capture selection → panel near highlight | working | Selection Rewrite | `FloatingRewritePanel` | z-60 fixed |
| describe-button | Describe toolbar | Five-senses quick if selection+AI | working | ToolBar, selection | `DescribeButton.tsx` | Requires highlight (`allowCursorExpand:false`) |
| describe-presets-options | Describe options | Presets, senses, intensity, tags, 1–5 cards | working | DescribePanel | `sparkSettings` | Full bible always |
| related-words | Related Words | Synonyms/flavor → History | partial | Word menu; Describe preset | `runRelatedWords` → `runDescribe` | **Range drop** on menu path |
| expand-panel | Expand | Lengthen selection; presets; 1–5 cards | working | More Tools, selection | `ExpandPanel.tsx`; `runExpand` | Weaker discoverability |
| expand-presets | Expand presets | 6 presets (dialogue, tension, etc.) | working | ExpandPanel | `EXPAND_PRESETS` | — |
| brainstorm-button | Brainstorm | Category ideas → History | working | ToolBar, selection | `BrainstormButton.tsx` | Selection optional; invent OK |
| brainstorm-categories | Categories & Surprise | 11 categories; 1–6 cards | working | BrainstormPanel | `BRAINSTORM_CATEGORIES` | Add to Bible by category |
| card-count-select | CardCountSelect | Shared min–max card select | working | Describe/Expand/Brainstorm | `CardCountSelect.tsx` | Write/Rewrite use own controls |
| quick-tool-panel | QuickToolPanel | Preset list + disabledReason banner | working | Describe/Expand | `QuickToolPanel.tsx` | Trust-friendly offline messaging |
| run-generation-history | runGeneration pipeline | pending → stream → complete/error; bible optional | working | All History tools | `runGeneration.ts` | Manuscript untouched |
| history-apply-prose | History Insert/Replace/Preview | User apply for prose cards | working | HistoryCardView | `editorRegistry` | Before+diff for rewrite/expand/describe |
| cursor-sentence-expand | Cursor sentence expand | ±~200 chars for rewrite-like tools | working | Rewrite/Brainstorm open | `getRewriteSourceText` | Describe/Expand disallow |
| prose-ai-gating-shared | canUseAi text gate | Local/Cloud/Hybrid matrix | working | All prose tools | `canUseAi.ts` | Shared `AI_OFFLINE_HINT` |
| command-palette-prose | Palette prose entries | Keyboard open tools | partial | Ctrl/Cmd+K | `CommandPalette.tsx` | Only write/rewrite; no describe/expand/brainstorm |
| write-prompt-context | Write prompt assembly | Mode + lookback + slim/full bible | working | `runWrite` | — | Strong budgeting |
| spark-rewrite-prompt-context | Spark/Rewrite context | Selection + full bible | working | `runRewrite`; `runSpark` | — | Waste risk on short selections |
| write-empty-doc-chips | Empty doc chips | Rough Draft / 3 Openings / guided | working | Empty editor | `DocumentEditor` | Toast offline on click |
| brainstorm-history-bible | Brainstorm History actions | Use in scene / Add to Bible | working | History brainstorm cards | `addBrainstormToBible` | No Replace |
| stores-prose-settings | Prose settings stores | Persist prefs; ephemeral pendingSource | working | write/rewrite/spark stores | — | Defaults cards=3; brainstorm=5 |

### 3.2 Story world

| ID | Name | Intended | Status | Entry points | Code paths | Notes |
|----|------|----------|--------|--------------|------------|-------|
| bible-modal | Story Bible modal | Project memory; Use-in-generations toggle; import/export; outline/draft shortcuts | working | Top bar, left sidebar, palette | `BibleModal.tsx`; `bibleStore` | Soft-delete entities |
| bible-characters | Characters tab | Roles, aliases, relationships, protect, portraits | working | Bible → Characters | `CharactersTab.tsx` | Relationship links max 3 in prompt |
| bible-suggest-fields | Suggest field | AI → History → Accept fill/append | working | Style, timeline, locations, rels | `suggestBibleField.ts` | emptyOnly for style sample |
| format-bible-for-prompt | formatBibleForPrompt + chiclets | Budgeted block 1500/slim 900; removable chiclets | working | runGeneration, tools, chat | `formatBibleForPrompt.ts` | Not mention-gated yet |
| bible-images-tab | Images + location refs | Upload, assign portraits/locations | working | Bible Images; World tab | `ImagesTab`; imageRepo | Not in text formatter |
| brainstorm-to-bible | Add Brainstorm to Bible | Category → entity without manuscript touch | working | History | `addBrainstormToBible.ts` | User-initiated only |
| analyze-panel | Analyze Story panel | Scope/depth/surfaces; start multi-pass | working | ToolBar Analyze; ExtraTools | `AnalyzePanel.tsx` | Review when proposal ready |
| run-analyze-story | Multi-pass pipeline | Chunk extract → style → themes; proposal | working | analyzeStore.start | `runAnalyzeStory.ts` | No auto-apply |
| analyze-review-apply | Review modal + merge | User-selected rows → Bible/Canvas/Draft/Map | working | Toast/History Review | `applySelectedProposal.ts` | Manuscript never written |
| draft-panel | Draft panel | Scenes + generate + settings | working | ToolBar First Draft; ExtraTools | `DraftPanel.tsx` | Full chapter side-effect |
| draft-preflight | Preflight / word estimate | Scene count + estimate before generate | working | Draft Generate tab | `estimateChapterWords` | Not deep checklist |
| canvas-board | Canvas board | Freeform cards; AI outline/twist | partial | ToolBar Canvas | `CanvasBoard.tsx` | Twist auto-card; Visualize claim dead |
| world-map-panel | World Map | React Flow + AI layout/journey → History | working | ToolBar World Map | `WorldMapPanel.tsx` | Dual location dump in prompts |
| parse-journey-from-text | Apply journey | Parse History → confirm → map | working | History worldmap cards | `parseJourneyFromText.ts` | Layout tips have no apply |
| continuity-coach | Continuity Coach | Advisory digest vs Bible | working | More Tools; selection; palette | `runContinuityCoach.ts` | No Replace; Track promises |
| promise-tracker | Promise tracker | Open-thread checklist from Continuity | working | More Tools; History | `promiseTrackerStore` | Advisory only |
| chat-story-edits | Chat + edit actions | Bible + recent; allow-edits JSON with confirm | working | Right sidebar Chat | `sendChatMessage.ts`; `chatEditActions` | Full bible every turn |
| plugins-builtin | Builtin plugins | Templates `{{selection}}`/`{{bible}}` → History | working | PluginsPanel; pinned toolbar | `builtin.ts`; `runPlugin` | useBible:false after embed |
| bible-plot-outline | Plot tab | Synopsis, outline chapters, beats/scenes | working | Bible Plot | `BibleModal` PlotTab | outlineChapters POV/tense fields exist |
| history-story-world-actions | History story-world actions | Tool-specific apply paths | working | HistoryCardView | — | Journey, Track promises, Analyze Review, Add to Bible |

### 3.3 Platform / shell

| ID | Name | Intended | Status | Entry points | Code paths | Notes |
|----|------|----------|--------|--------------|------------|-------|
| homepage | Homepage hub | New/Import/search/soft-delete | working | App home | `Homepage.tsx` | Import → Analyze CTA |
| series-grouping | Series grouping | Optional series label per project | partial | ProjectCard Series | `seriesStore.ts` | Local persist only; prompt UX |
| editor-workspace | Editor shell | Top bar + toolbar + three columns | working | openProject | `EditorWorkspace.tsx` | Focus mode |
| editor-top-bar | Top bar | Home, Bible, save, words, export | working | Header | `EditorTopBar.tsx` | Export no API keys |
| toolbar | ToolBar | Primary tools + pinned plugins + More | working | Under top bar | `ToolBar.tsx` | AI mode badge → Settings |
| command-palette | Command palette | Quick actions + Continuity gated | working | Ctrl/Cmd+K | `CommandPalette.tsx` | Incomplete prose entries |
| status-badge | StatusBadge | AI readiness + Focus toggle | working | Footer | `StatusBadge.tsx` | Aligns with canUseAi matrix |
| connection-status | connectionStatus labels | Local/cloud/hybrid strings | working | StatusBadge, sidebars | `connectionStatus.ts` | Gemini labeled but blocked |
| can-use-ai | canUseAi gate | Local=Ollama; Cloud=key; Hybrid=either | working | Most text tools | `canUseAi.ts` | Hybrid runtime map separate issue |
| left-sidebar | Left sidebar | Docs list, title suggest, Bible links | working | ThreeColumn left | `LeftSidebar.tsx` | Title suggest greys offline without toast |
| right-sidebar | Right sidebar | History \| Chat | working | ThreeColumn right | `RightSidebar.tsx` | Model label uses models[0] |
| history-card-view | HistoryCardView | Propose → user apply | working | History tab | `HistoryCardView.tsx` | Session-only delete messaging |
| history-store | History store | In-memory cards + abort | working | runGeneration | `historyStore.ts` | Not recycled |
| chat-panel | ChatPanel | Project chat + mic + allow edits | working | Chat tab | `ChatPanel.tsx` | Offline placeholder hint |
| settings-modal | Settings (7 tabs) | Account, Appearance, AI, Voice, Shortcuts, Data, About | working | Many openers | `SettingsModal.tsx` | Account stub-ish; Gemini blocked |
| settings-ai-providers | AI modes & providers | Local/Cloud/Hybrid + keys + hybrid map | working | Settings AI | AiTab | Gemini select no-op |
| ollama-setup-panel | Ollama one-stop | Detect, install, recommend, pull | working | Settings AI; Homepage | `OllamaSetupPanel.tsx` | — |
| secrets | API secrets | secrets.json 0600 / memory fallback | working | Settings save/clear | `secrets.ts`; Tauri | Never SQLite/export |
| export-project zip | Export .zip | Project ZIP without keys | working | Top bar; Data; palette | `exportImport.ts` | — |
| import-any-file | Import novel/project zip | Prose or backup → project | working | Homepage; Data; palette | `importAnyFile.ts` | .doc rejected with message |
| import-bible-csv | Bible CSV import | Characters/locations non-destructive | working | Settings Data | `importBibleCsv.ts` | Skip dupes |
| recycling-bin | Recycling Bin | Soft-delete restore/purge | working | Palette; Settings; menu | `RecyclingBinPanel.tsx` | History excluded (correct) |
| voice-stt | Offline STT | Whisper/Vosk into fields/editor | working | Mic; Ctrl+Shift+Space; Voice tab | `stt/*` | Errors open Voice settings |
| dependency-gate | DependencyGate | First-run system checks | working | App mount | `DependencyGate.tsx` | Continue anyway; no cmake install |
| themes | Themes & appearance | 13 themes + font/line/indent | working | Appearance | `themes.ts` | — |
| focus-mode | Focus mode | Hide sidebars | working | F11; StatusBadge | `shellStore` | — |
| sidebars-collapse-resize | Collapse & resize | Independent left/right | working | Resizers | `ThreeColumn.tsx` | Clamps 180–420 / 240–480 |
| menu-bridge | Menu & shortcuts | Boot poll, F11, Ctrl+B, STT | working | App | `useMenuBridge.ts` | — |
| about-dialog | About | Version branding | working | Palette; Settings About | `AboutDialog.tsx` | Dual surfaces OK |
| ollama-status-store | Ollama status | connected/models/error | working | Poll/Check | `ollamaStatusStore` | — |
| cloud-key-status-store | Cloud key present | Boolean for provider key | working | Poll/save | `cloudKeyStatusStore` | **clearKeys stale** |
| gemini-provider-slot | Gemini provider | Future provider | stub | Types + Settings guard | `types.ts` | Remaps to grok; blocked select |
| data-tab-session-tools | Data tab tools | Export/import/CSV/clear/recycle | working | Settings Data | DataTab | Clear history confirms session-only |
| toast-confirm-infra | Toast + Confirm | Trust-preserving feedback | working | App global | ToastHost; ConfirmDialog | Offline CTAs |

### 3.4 Extra tools & History rail

| ID | Name | Intended | Status | Entry points | Code paths | Notes |
|----|------|----------|--------|--------------|------------|-------|
| extra-more-tools-menu | More Tools menu | Progressive disclosure hub | working | ToolBar More | `ExtraTools.tsx` | Nested Quick Edit / Feedback |
| extra-expand | Expand (extra path) | Same as expand-panel | working | More Tools | ExpandPanel | — |
| extra-analyze-chapter-opener | Analyze chapter opener | openPanel document scope | working | More Tools | analyzeStore | Opener only |
| extra-quick-edit | Quick Edit | Instruction edit → History | partial | More Tools; selection | `runQuickEdit` | Invent empty; no diff chrome; hybrid unmapped |
| extra-feedback | Feedback 5-point | Advisory critique → History | partial | Toolbar; More; selection | `runFeedback` | Replace still shown |
| extra-continuity-coach | Continuity (extra) | Same as continuity-coach | working | More Tools | runContinuityCoach | — |
| extra-shrink-ray | Shrink Ray | Passage → numbered beats | partial | More Tools | `runShrinkRay` | Invent; Replace; 400w/500 tok window |
| extra-sensory-rewrite | Sensory Rewrite | Sensory rewrite → History Replace | partial | More Tools | `runSensoryRewrite` | Range OK; no Before/diff UI |
| extra-promise-tracker | Promise tracker opener | Panel open | working | More Tools | PromiseTrackerPanel | — |
| extra-panel-openers | Draft/Canvas/Plugins openers | Open panels no AI | working | More Tools | store setPanelOpen | — |
| extra-visualize | Visualize images | Scene/portrait/cover cloud images | working | Toolbar; selection | `VisualizePanel`; `runVisualize` | Separate image gate |
| extra-visualize-regenerate | History Regenerate/Refine | Re-run / refine image | partial | Image History cards | HistoryCardView | Regen re-reads live selection not card source |
| history-rail | History right rail | Inbox pending→complete | partial | Right sidebar | RightSidebar; historyStore | No auto-focus tab; thumbs/pin unused |
| history-card-apply | Apply actions | Insert/Replace/Copy range-safe | working | History cards | HistoryCardView | Feedback/Shrink Replace leak |
| history-continuity-actions | Continuity History | Insert notes / Track promises | working | continuity cards | — | Matches HOW §1.4 |
| history-text-diff | Purple word-diff | LCS adds violet | working | rewrite/expand/describe | `textDiff.ts` | Not sensory/quickEdit |
| history-editor-registry | editorRegistry | Safe mutation only on apply | working | Apply paths | `editorRegistry.ts` | Preview = decoration (`rewritePreview.ts`), never document text |
| history-run-generation | Shared runGeneration | Single propose path | working | Most tools | runGeneration.ts | No tab switch |
| extra-ai-gating | Text + Visualize gates | Honest offline | working | ExtraTools; VisualizePanel | canUseAi + image | — |
| extra-selection-menu-wiring | Selection → extras | Freeze source; open/run | working | DocumentEditor | onSelectionAction | — |

### 3.5 AI stack

| ID | Name | Intended | Status | Code paths | Notes |
|----|------|----------|--------|------------|-------|
| ai-can-use | canUseAi readiness | Three-mode gate | working | `canUseAi.ts` | Tests cover matrix |
| ai-resolve-provider | Hybrid routing | force > mode > hybrid map | working | `resolveProvider.ts` | Unlisted tools → local default |
| ai-callai-router | callAI router | Ollama / cloud / hybrid fallback cloud→ollama | working | `router.ts` | **No ollama→cloud**; strips cloud maxTokens |
| ai-secrets | Secrets store | Outside SQLite | working | `secrets.ts` | — |
| ai-ollama-adapter | Ollama chat | Stream NDJSON | working | `ollama.ts` | Honors temp/maxTokens |
| ai-openai-compat-grok | Grok/OpenAI-compat | SSE chat | working | `grok.ts`; `openaiCompat.ts` | After strip, defaults apply |
| ai-anthropic | Anthropic Messages | System + stream | working | `anthropic.ts` | Default max_tokens 4096 when stripped |
| ai-gemini-stub | Gemini | Future | stub | types + Settings | No client |
| ai-connection-status | Status labels | Display readiness | working | `connectionStatus.ts` | Matches canUseAi |
| ai-run-generation | History pipeline | Bible → pending → complete | working | `runGeneration.ts` | — |
| ai-format-bible | formatBibleForPrompt | Bounded full/slim | working | `formatBibleForPrompt.ts` | Slim still includes beats/outline |
| ai-prose-mode | Prose mode hints | Craft suites + local model prefer | working | `proseModeHints.ts` | Not cloud SKUs |
| ai-write-prompts | Write prompts | Strong budget | working | `runWrite.ts` | — |
| ai-rewrite-prompts | Rewrite prompts | Selection + full bible | partial | `runRewrite.ts` | Unbounded selection |
| ai-spark-prompts | Spark prompts | Variant batches | partial | `runSpark.ts` | Unbounded selection + full bible |
| ai-analyze-prompts | Analyze multi-pass | JSON extract + proposal | working | `buildAnalyzePrompt.ts` | Schema every chunk |
| ai-continuity-prompts | Continuity prompts | Windowed + bible | working | `buildContinuityPrompt.ts` | Full bible not slim |
| ai-chat | Project chat | Stream; no History card | working | `sendChatMessage.ts` | Full bible system every turn |
| ai-visualize-images | Image stack | Grok Imagine / DALL·E | working | `imagine.ts`; `openaiImages.ts` | — |
| ai-portrait-prompt | Portrait helpers | Species constraints | working | `portraitPrompt.ts` | — |
| ai-story-extra-tools | Feedback/Shrink/etc. | selectionOrRecent → History | partial | `runStoryTools.ts` | Hybrid unmapped → local |
| ai-draft-canvas | Draft + Canvas AI | Scenes JSON; chapter prose; outline/twist | working | `runStoryTools.ts` | Side effects on scenes/twist/chapter doc |
| ai-worldmap | World Map AI | Layout/journey History | partial | `runWorldMapAi.ts` | Double location dump |
| ai-bible-suggest-titles | Suggest + titles | History-backed | working | suggest*.ts | tool id “write” for hybrid map |
| ai-partition-models | Chat vs image models | Split lists | working | `partitionModels.ts` | — |
| ai-default-settings | Defaults | local-first | working | settingsStore | defaultMaxTokens 800 |

---

## 4. Verification results

### 4.1 Logic

| Check ID | Claim | Verdict | Severity |
|----------|--------|---------|----------|
| resolve-tool-source-order | Priority override→exact→pending→cursor; no 0…len ranges | **pass** | high |
| pending-source-freeze | Freeze on open; clear on switch; not persisted | **pass** | high |
| describe-expand-require-selection | Hard require selection | **pass** | medium |
| related-words-range-loss | Related Words preserves range for Replace | **fail** | medium |
| write-cardcount-loop | cardCount loop + shared abort + one bible | **pass** | high |
| rewrite-spark-cardcount-loop | Card counts + abort honored | **pass** | high |
| history-source-range-apply | Range Insert/Replace safe | **pass** | high |
| brainstorm-no-range | Ideas not Replace targets | **pass** | medium |
| continuity-no-replace | Advisory; Track promises | **pass** | high |
| advisory-replace-feedback-shrink | Feedback/Shrink hide Replace | **fail** | medium |
| extra-invent-on-empty | No invent for selection tools | **fail** | medium |
| analyze-propose-not-apply | No auto-merge until Review | **pass** | high |
| draft-full-chapter-new-doc | New document (not overwrite open) | **pass** | high |
| draft-generate-scenes-auto-apply | Scenes propose→review | **fail** | high |
| canvas-twist-auto-card | Twist History-only until apply | **fail** | medium |
| write-lookback-vs-how | Lookback ~400–600 per HOW | **partial** | low |
| run-generation-trust-pipeline | History only; no double continuityHint | **pass** | high |
| sensory-quickedit-range | Range stored when valid | **pass** | medium |
| history-diff-chrome-scope | Diff for all rewrite-like tools | **partial** | low |
| keep-and-continue | Insert then Auto + excludeIds | **pass** | medium |
| rewrite-allow-cursor-expand | Rewrite yes; Describe/Expand no | **pass** | low |
| manuscript-sacred-prose-core | Core prose no silent editor write | **pass** | high |
| analyze-run-orchestrate | Full Pass A/B/C pipeline | **working** | — |
| analyze-entity-memory | Seed/merge/budget | **working** | — |
| analyze-uniquify-ids | Proposal IDs unique | **working** | — |
| analyze-proposal-review-apply | Stash / Review / applySelected | **working** | — |
| analyze-merge-surfaces | Non-destructive merges | **working** | — |
| analyze-trust-model | Propose only mid-run | **working** | — |
| import-manuscript-cta | Import toast Analyze CTA | **working** | — |
| draft-preflight | Estimate + Quick Fix + gates | **working** | — |
| draft-generate-scenes-auto | Auto-mutate scenes | **partial** | — |
| draft-outline-chapter-select | First chapter only | **partial** | — |
| outline-chapters-crud | Plot outline CRUD | **working** | — |
| outline-ai-writeback | AI fills outlineChapters | **partial** | — |
| worldmap-ai-suggest | History + journey confirm | **working** | — |
| worldmap-layout-apply | Layout positions apply | **partial** | — |
| worldmap-analyze-edges | Analyze map edges/journeys | **working** | — |
| csv-import | Non-destructive CSV | **working** | — |
| chat-allow-edits | Confirm before apply | **working** | — |
| can-use-ai | Three-mode matrix | **working** | — |
| analyze-hierarchical-full | All chunks always | **working** | — |
| pending-proposal-persist | sessionStorage stash | **working** | — |

### 4.2 UI fidelity

| Check ID | Claim | Verdict |
|----------|--------|---------|
| ui-canuseai-core | Text tools bind useCanUseAi | working |
| ui-statusbadge-alignment | Pill matches readiness incl. hybrid key-only | working |
| ui-offline-banners | Amber AI_OFFLINE_HINT not silent no-ops | working |
| ui-cardcount-stores | Counts bound to stores/runners | working |
| ui-generate-n-cards-label | “Generate N cards” is non-action toggle | partial |
| ui-float-brainstorm | Selection floats wired | working |
| ui-history-trust-model | Apply only on user action (core path) | working |
| ui-rewrite-worddiff | Purple diffs rewrite/expand/describe | working |
| ui-visualize-image-gate | Separate image provider gate | working |
| ui-prose-modes-honesty | Craft guidance not fake SKUs | working |
| ui-empty-states | History/Chat/empty editor useful | working |
| ui-sidebar-model-label | Model: shows selected ollamaModel | partial (uses models[0]) |
| ui-canvas-visualize-claim | Visualize on cards real | **broken** (dead copy) |
| ui-draft-full-chapter-side-effect | UI discloses new document | partial |
| ui-toolbar-ai-badge | Mode chip not readiness | working |
| ui-selection-actions-wired | All selection actions have handlers | working |
| ui-history-rewrite-actions | Labels match behavior | working |
| ui-worldmap-canvas-ai | AI buttons gated + honest copy | working |
| ui-settings-ai-providers | Honest providers/limits | working |
| ui-command-palette-continuity | Continuity offline toast + CTA | working |

### 4.3 Local AI / API key gating

| Check ID | Claim | Verdict |
|----------|--------|---------|
| canuseai-matrix | Local / Cloud / Hybrid rules | working |
| status-label-parity | formatAiStatusLabel ≡ canUseAi | working |
| text-tool-enablement | useCanUseAi not Ollama-only | working |
| ollama-only-greyout-fail-rule | No Ollama-only grey when Cloud/Hybrid+key | working |
| hybrid-key-no-ollama-enable | Hybrid key-only enables UI | working |
| hybrid-runtime-local-map | Local-mapped tools work when Ollama down | **partial** (UI green, calls fail) |
| menu-bridge-refresh | Poll Ollama/keys by mode | working |
| clear-keys-stale-present | Clear keys updates store | **broken** |
| visualize-image-gate | Image path independent of canUseAi | working |
| force-provider-grok | forceProvider unused in prod text | working |
| secrets-storage | Keys not in SQLite/export | working |
| cloud-key-provider-scope | present tracks selected provider | working |
| status-stores | Health + boolean present | working |
| command-palette-continuity | canUseAi not Ollama-only | working |
| ai-offline-hint | Copy mentions Ollama or key | working |

### 4.4 Prompt accuracy & token efficiency

**Accuracy (mostly solid)**

| Area | Verdict | Note |
|------|---------|------|
| Write modes Auto/Guided | working | System forbids explanation; seamless continuity |
| Write Tone Shift | partial | UI “style of writing” vs continue-from-end |
| Write Bible + slim | working | slim when lookback ≥400 words |
| Rewrite presets | working | Output rewritten passage only |
| Author Style / Change POV | partial | Vague model-chosen targets; no pickers |
| Describe / Expand / Brainstorm UI match | working | — |
| Spark full Bible always | partial | No tool-scoped slices |
| Analyze propose-only | working | JSON systems; Review apply |
| Continuity advisory | working | Window 1100w; no rewrite |
| Continuity Bible slice | partial | Full bible not facts-only |
| Chat allow-edits safety | working | Never claims already applied |
| Plugins bible header | partial | Double “Story Bible” label |
| Draft Full Chapter trust | partial | Auto document write |
| Draft Generate Scenes | partial | Auto store replace |
| Visualize prompt bounds | working | 600-char bible; 4000 cap |
| Bible Suggest safety | working | emptyOnly style; Accept apply |
| Prose mode hints honesty | working | Craft only |
| Feedback/Shrink accuracy | working | Task strings match labels |

**Token efficiency (highest waste first)**

| Tool / area | Issue | Impact | Fix direction |
|-------------|-------|--------|---------------|
| Rewrite | Full original × cardCount; maxTokens ≈ words×4 unbounded; full Bible | High | Window 800–1500; clamp maxTokens; slim Bible |
| Describe / Related Words / Expand / Brainstorm | Full ~1500w Bible every batch; unbounded selection | High | Tool-scoped slim; selection windows |
| Analyze Pass A | Full CHUNK_SCHEMA_HINT every chunk | Very high on long books | Schema once; abbreviated later |
| Chat | Full Bible every turn + history + recent | High multi-turn | Slim + hash cache |
| World Map | Bible + board locations double | Medium | useBible false or slim without locations |
| Cloud router | Strips temperature/maxTokens | Over-generation | Pass tool budgets through |
| Continuity | 1100w passage + full Bible | Medium | slim facts-only |
| Plugins / Feedback / Shrink / Sensory / Quick Edit | Full bible / selection uncapped | High on long selection | Window + slim |
| Write | 1800 lookback; residual keyDetails dup | Medium early | Document 1800; dedupe key details |
| formatBibleForPrompt slim | Still ships beats + outline titles | Medium | Drop plot bulk in slim |
| Visualize | Already efficient | Positive | Keep |
| runGeneration bibleContext reuse | Multi-card cache | Positive | Keep |

---

## 5. What is working well

1. **Sacred manuscript path for core prose** — Write / Rewrite / Describe / Expand / Brainstorm only call `runGeneration`; apply is Insert / Replace / Preview / Keep & continue.
2. **Source resolution safety** — `resolveToolSource` never synthesizes invalid full-doc ranges; pending freeze survives selection dismiss; Describe/Expand hard-require selection.
3. **Analyze Story gold standard** — Multi-pass extract, entity memory, uniquified proposal IDs, off-Zustand pending stash, Review modal, non-destructive merges; never silent Bible/map/manuscript overwrite mid-run.
4. **Continuity Coach + Promise tracker** — Advisory digest; Replace suppressed; Track promises parser; Promise panel never edits manuscript.
5. **Honest Visualize gating** — Separate Grok/OpenAI image-key path with explicit CTAs for local / hybrid-local / wrong provider / missing key.
6. **canUseAi matrix for text** — Local / Cloud / Hybrid correctly enable UI; StatusBadge / formatAiStatusLabel stay aligned; shared offline copy mentions Ollama or key.
7. **Secrets hygiene** — `secrets.json` mode 0600; settings partialize excludes keys; `.zip` assertNoSecrets; exports toast “no API keys”.
8. **Write budgeting** — 1800-word lookback with slim Bible when lookback ≥400; one bibleContext per multi-card batch; Keep & continue honors chiclet exclusions.
9. **World Map journey apply** — History → parse → confirm → applyJourneyFromNames (layout tips remain text-only by design today).
10. **Chat allow-edits** — Structured JSON actions; Review & apply; requestConfirm; insert/Bible append only after opt-in.
11. **Local platform depth** — Ollama one-stop, Dependency Gate, offline STT, Recycling Bin, soft-delete Protect, themes/focus, Command palette, series MVP badge, Bible CSV, species-aware portraits, Image Repository.
12. **Plugins discipline** — Builtin templates inject `{{bible}}` then `useBible:false` to avoid triple-inject (remaining double-header is cosmetic).
13. **Prose Mode honesty** — Labels describe craft guidance; Draft copy states “not a separate cloud SKU”; no Settings AI pretends a craft profile is a hosted model.
14. **Import → Analyze handoff** — Manuscript import opens project and toasts Analyze Story CTA (review-apply, not silent Bible fill).

---

## 6. What needs to be fixed (confirmed)

Severity-ordered confirmed findings (verified against code paths in research).

### P0 / high impact

#### 6.1 Clear API keys leaves `cloudKeyStatusStore.present` true
- **Status:** broken  
- **Symptom:** After Settings → Clear keys, canUseAi / StatusBadge can still report cloud/hybrid ready until manual refresh; tools appear enabled then fail or mislead.  
- **Root cause:** `clearKeys` calls `clearAllSecrets` + local `setHasKey(false)` but never `useCloudKeyStatusStore.refresh()`; `saveProviderKey` does refresh.  
- **Files:** `src/components/settings/SettingsModal.tsx:514-521`; `src/stores/cloudKeyStatusStore.ts`; `src/ai/canUseAi.ts`  
- **Fix:** After `clearAllSecrets`, `void useCloudKeyStatusStore.getState().refresh()` (or set `present: false`). Centralize secret mutations so every clear/save path refreshes the store.

#### 6.2 Hybrid + cloud key enables tools but local-mapped calls still hit Ollama
- **Status:** partial (high user impact)  
- **Symptom:** Hybrid, Ollama down, API key present: UI green; Write/Rewrite/Chat/Describe/etc. resolve to ollama and fail; only draft/feedback/visualize (cloud-mapped) work.  
- **Root cause:** `DEFAULT_HYBRID_TOOL_SOURCE` maps most text tools to `local`; `resolveProvider` returns ollama when source ≠ cloud; `callAI` only falls back cloud→ollama, never ollama→cloud.  
- **Files:** `src/ai/types.ts:52-64`; `src/ai/resolveProvider.ts:44-48`; `src/ai/router.ts:49-60`; `src/ai/canUseAi.ts`  
- **Fix:** When hybrid + local-mapped + Ollama down + key present, route to `cloudProvider`; surface “using cloud fallback”. Keep map as preference when Ollama is up.

#### 6.3 Generate Scenes silently replaces draft scene list
- **Status:** broken  
- **Symptom:** User runs Generate Scenes; History card appears but `draftStore` scenes already full-replaced via `quickStartFromBible` with no Confirm/Append/Review.  
- **Root cause:** `generateScenesFromOutline` parses JSON then immediately `quickStartFromBible` (`runStoryTools.ts:187-210`).  
- **Files:** `src/domain/tools/runStoryTools.ts:159-214`; `src/stores/draftStore.ts:161-175`; `src/components/tools/draft/DraftPanel.tsx`  
- **Fix:** If scenes empty, optional auto-fill OK; if scenes exist, History-only + Confirm Replace all / Append / Review (HOW §5.2).

#### 6.4 Canvas Twist auto-adds beat card without confirm
- **Status:** broken  
- **Symptom:** Generate Twist mutates canvas board as side effect; user never opts into apply from History.  
- **Root cause:** After `runGeneration`, unconditional `addCard(projectId,'beat',{title:'Twist',body})`. Outline path is History-only.  
- **Files:** `src/domain/tools/runStoryTools.ts:322-349`; `src/stores/canvasStore.ts`; `src/components/canvas/CanvasBoard.tsx`  
- **Fix:** Remove auto `addCard`; History action or board control “Add twist to board”.

### P1 / trust & apply

#### 6.5 Feedback and Shrink Ray still offer Replace
- **Status:** partial  
- **Symptom:** Critique/beat digests can overwrite live selection via Replace; Continuity correctly hides Replace.  
- **Root cause:** Replace denylist is only `brainstorm|continuity|worldmap|bible-suggest`; feedback/shrink set `beforeSnippet` without range so Replace falls through to live selection.  
- **Files:** `HistoryCardView.tsx:445-448`; `runStoryTools.ts` runFeedback/runShrinkRay  
- **Fix:** Allowlist Replace for rewrite/expand/describe/sensory/quickEdit; hide for advisory tools.

#### 6.6 Empty selection invents context for Feedback/Shrink/Quick Edit/Plugins
- **Status:** partial  
- **Symptom:** With no selection/recent prose, tools run with `'(no selection — invent from Story Bible)'`.  
- **Root cause:** `selectionOrRecent()` invent fallback (`runStoryTools.ts:14-23`).  
- **Files:** `runStoryTools.ts`; ExtraTools; PluginsPanel  
- **Fix:** Throw clear error when both selection and recent prose empty (match `runVisualize`); optional disable buttons.

#### 6.7 Related Words drops source range
- **Status:** partial  
- **Symptom:** Word-menu Related Words freezes pending then text-only override drops `sourceFrom`/`sourceTo` for History Replace.  
- **Root cause:** `runRelatedWords(source?.text)` → override text without from/to; resolveToolSource override tier does not borrow pending range.  
- **Files:** `DocumentEditor.tsx:308-324`; `runSpark.ts:245-249,90-112`; `resolveToolSource.ts:67-71`  
- **Fix:** Thread full ToolSource like DescribeButton (`sourceText` + from + to).

#### 6.8 Generate Full Chapter auto-creates manuscript document
- **Status:** partial (labeled exception; still trust debt)  
- **Symptom:** Full chapter writes new doc body without pure History Insert opt-in; UI disclosure incomplete on button.  
- **Root cause:** `createDocument` + `persistDocumentBody` after generation.  
- **Files:** `runStoryTools.ts:218-286`; `DraftPanel.tsx`  
- **Fix:** Default History-only; checkbox “Also create chapter document” default off; or confirm before body write.

### P1 / token efficiency

#### 6.9 Rewrite unbounded selection + maxTokens
- **Status:** wasteful  
- **Symptom:** Chapter-length selections explode prompt × cardCount; `maxTokens ≈ words*4` runaway; full Bible always when enabled.  
- **Files:** `runRewrite.ts:27-56,87-123`  
- **Fix:** Cap source ~800–1500 (soft 6k warn); clamp maxTokens; add useStoryBible; slim on long selections.

#### 6.10 Cloud strips tool temperature/maxTokens
- **Status:** wasteful / skew  
- **Symptom:** Brainstorm 280 / shrink 500 / describe ~220 ignored on cloud; Anthropic defaults 4096.  
- **Files:** `router.ts:32-53`; `anthropic.ts`; `openaiCompat.ts`  
- **Fix:** Pass tool budgets through cloud adapters.

#### 6.11 Spark tools always attach full Bible
- **Status:** wasteful  
- **Symptom:** Related Words and short Describes pay ~1500w Bible; multi-card Expand/Brainstorm amplify.  
- **Files:** `runSpark.ts:34-88,120-240`  
- **Fix:** Tool-scoped slim / maxWords per preset; keep one bibleContext per batch.

#### 6.12 Analyze Pass A resends full schema every chunk
- **Status:** wasteful  
- **Symptom:** Deep project analyze multiplies large `CHUNK_SCHEMA_HINT` across dozens of calls.  
- **Files:** `buildAnalyzePrompt.ts:9-21,68-78`; `runAnalyzeStory.ts`  
- **Fix:** Full schema chunk 0/repair only; abbreviated field roster later.

#### 6.13 Chat full Bible every turn
- **Status:** wasteful  
- **Files:** `sendChatMessage.ts:44-70`  
- **Fix:** Slim/maxWords; cache by content hash; optional full-Bible toggle.

#### 6.14 World Map Bible + board double-dump
- **Status:** wasteful  
- **Files:** `runWorldMapAi.ts:14-70`; `layout.ts:186-206`  
- **Fix:** Layout: useBible false; Journey: slim without re-listing locations.

### P1 / strategic parity (missing features)

#### 6.15 No multi-document Chapter Continuity
- **Status:** missing  
- **Symptom:** Write only uses open-editor 1800w; outline `documentId` is metadata not lookback; no typical 20k/25-doc chain.  
- **Files:** `runWrite.ts:90-91`; `bible/types.ts` OutlineChapter; BibleModal link UI  
- **Fix:** `assembleChapterContinuity(activeDocId)` over linked outline chapters; inject continuity block; chiclets for sources.

#### 6.16 Bible injection is dump-based, not mention-gated
- **Status:** missing  
- **Symptom:** Large cast always enters prompts; `alwaysInclude:false` still includes; no exclude-from-AI docs.  
- **Files:** `formatBibleForPrompt.ts:161-168`; types defaults; CharactersTab  
- **Fix:** Include when alwaysInclude OR name/alias match in selection+lookback; default alwaysInclude false for Supporting; location gate; word budgets as safety net.

#### 6.17 Per-document exclude-from-AI missing
- **Status:** missing  
- **Fix:** `excludeFromAi` on document model; enforce in lookback, Analyze collectSourceText, Chat, future Chapter Continuity; UI toggle on tree.

#### 6.18 AI outline does not write back outlineChapters; Draft uses first chapter only
- **Status:** partial  
- **Fix:** Structured outline proposal + Confirm fill; Draft chapter picker for Generate Scenes.

### P1 / UX honesty

#### 6.19 Tone Shift copy vs behavior
- **Status:** partial  
- **Fix:** Either selection restyle (Rewrite-like) or rebrand UI to “Continue in a new tone”.

#### 6.20 History rail does not focus on generation
- **Status:** partial  
- **Fix:** On `addPending`, `setRightSidebarTab('history')` + expand sidebar.

#### 6.21 Canvas “Visualize on cards uses Grok Imagine” dead claim
- **Status:** broken (copy)  
- **Files:** `CanvasBoard.tsx:152-154`  
- **Fix:** Remove line or implement per-card Visualize and mention Grok or OpenAI.

### P2 polish

| ID | Title | Fix summary |
|----|-------|-------------|
| continuity-bible-slice | Continuity slim Bible | `bibleFormat:{mode:'slim', maxWords:700}` favoring cast/world/timeline |
| plugins-bible-double-header | Drop outer Story Bible wrapper | Pass formatForPrompt raw; window selection |
| history-diff-chrome-scope | Sensory/Quick Edit Before/diff | Include in showBefore matrix |
| ui-sidebar-model-label | Model label = selected ollamaModel | Not `models[0]` |
| rewrite-author-style-pov | Author Style / POV pickers | Avoid model-default guessing |
| ui-generate-n-cards-label | Rename multi-card checkbox | Avoid “Generate” on non-action |
| write-keydetails-dup | Dedupe Write keyDetails vs Bible | Merge uniquely |
| format-bible-slim-beats | Slim drops beats/outline bulk | Plot already in long lookback |
| extra-visualize-regenerate | Regen uses card source | Freeze original text on image card |
| command-palette-prose | Add Describe/Expand/Brainstorm | Entry coverage |
| left-sidebar title suggest | Offline toast CTA | Match trust pattern |

---

## 7. Fix plan log

Living checklist from the ranked fix plan (25 items). **Implementing is out of scope for this audit pass.**

| Rank | ID | Sev | Title | How | Scope | Verify |
|------|-----|-----|-------|-----|-------|--------|
| 1 | hybrid-runtime-local-map | P0 | Hybrid: fall back local-mapped tools when Ollama down | If hybrid + local source + Ollama down + key → cloudProvider; status “using cloud fallback” | `resolveProvider.ts`; `router.ts`; labels; tests | Hybrid Ollama stopped + key: Write succeeds on cloud; Ollama up: still local default |
| 2 | clear-keys-stale-present | P0 | Clear keys refreshes cloudKeyStatusStore | After clearAllSecrets, refresh store | `SettingsModal.tsx`; cloudKeyStatusStore | Clear keys → canUseAi false immediately |
| 3 | draft-generate-scenes-auto-apply | P0 | Generate Scenes stops silent replace | Empty OK optional; else Confirm Replace/Append/Review | `runStoryTools.ts`; draftStore; DraftPanel | Existing scenes unchanged until Confirm |
| 4 | canvas-twist-auto-card | P0 | Twist History-only | Remove auto addCard; explicit Apply | `runStoryTools.ts`; canvasStore; CanvasBoard; HistoryCardView | Board unchanged until Apply |
| 5 | advisory-replace-feedback-shrink | P1 | Hide Replace for advisory tools | Allowlist Replace tools | HistoryCardView; runStoryTools tags | Feedback/Shrink: Copy/Insert notes only |
| 6 | extra-invent-on-empty | P1 | Hard-block empty source extras | Throw when no selection+recent | runStoryTools; ExtraTools; PluginsPanel | Empty doc: no AI call |
| 7 | related-words-range-loss | P1 | Preserve Related Words range | Thread ToolSource from+to | DocumentEditor; runSpark; resolveToolSource | Replace anchors original word |
| 8 | draft-full-chapter-side-effect | P1 | Full Chapter opt-in doc create | Default History-only; checkbox off | runStoryTools; DraftPanel | Default: no new tree doc |
| 9 | rewrite-unbounded-selection | P1 | Cap Rewrite window/maxTokens/Bible | Window + clamp + useStoryBible + slim | runRewrite; rewriteSettings; RewriteButton | Long selection bounded |
| 10 | cloud-strips-max-tokens | P1 | Pass tool maxTokens to cloud | Stop stripping tool budgets | router; anthropic; openaiCompat | Cloud brainstorm respects 280-ish |
| 11 | spark-full-bible-waste | P1 | Tool-scoped slim Bible for Spark | related-words slim/off; describe slim; etc. | runSpark; formatBible modes | Related Words omits full cast |
| 12 | analyze-pass-a-schema-waste | P1 | Schema once on Pass A | Full schema chunk 0 only | buildAnalyzePrompt; runAnalyzeStory | Smaller later-chunk prompts |
| 13 | chat-full-bible-every-turn | P1 | Slim/cached Chat Bible | Hash cache; optional full toggle | sendChatMessage | Two turns same bible block |
| 14 | worldmap-bible-double | P1 | Avoid location double-dump | Layout useBible false; journey slim | runWorldMapAi; layout | Each place once |
| 15 | chapter-continuity-missing | P1 | Multi-doc Chapter Continuity | assembleChapterContinuity + inject | runWrite; new assembler; OutlineChapter | Linked Ch1–3 appear in Ch3 Write |
| 16 | detection-gated-bible-missing | P1 | Mention-gated Bible injection | alwaysInclude OR alias match | formatBibleForPrompt; types; tests | Unmentioned supporting cast dropped |
| 17 | exclude-doc-from-ai-missing | P1 | Document excludeFromAi flag | Flag + enforce in assemblers | document types; collectSourceText; Chat; sidebar | Flagged research never in context |
| 18 | outline-ai-writeback-missing | P1 | Outline confirm fill + chapter picker | Proposal → Confirm; Draft select | runStoryTools; BibleModal; DraftPanel | Apply fills outlineChapters |
| 19 | write-tone-shift-accuracy | P1 | Tone Shift honesty | Selection restyle OR copy “Continue in tone” | runWrite; WriteButton | Copy matches runner |
| 20 | history-rail-no-focus | P1 | Focus History on generate | setRightSidebarTab history | runGeneration; shellStore | Write from Chat tab switches to History |
| 21 | ui-canvas-visualize-claim | P1 | Remove or implement Canvas Visualize claim | Delete copy or wire control | CanvasBoard | No false promise |
| 22 | continuity-bible-slice | P2 | Continuity slim Bible | bibleFormat slim maxWords 700 | runContinuityCoach | Smaller prompts; flags still named |
| 23 | plugins-bible-double-header | P2 | Drop redundant Bible header | Raw formatForPrompt; window selection | runStoryTools; builtin plugins | One header only |
| 24 | history-diff-chrome-scope | P2 | Sensory/Quick Edit diff chrome | showBefore matrix | HistoryCardView | Purple before/diff like Rewrite |
| 25 | ui-sidebar-model-label | P2 | Selected ollamaModel in rail | settings.ollamaModel fallback models[0] | RightSidebar | Non-first model labeled correctly |

**Dependencies (from plan):**  
- Rank 8 depends on 3 (draft trust wave).  
- Rank 9 depends on 10 (cloud budgets).  
- Rank 15 depends on 17 (exclude docs before multi-doc continuity).  
- Rank 18 depends on 3.  
- Rank 22 depends on 16.  
- Rank 24 depends on 5.

---

## 8. Product review questions

Decisions needed before or during implementation:

1. **Hybrid when Ollama is down but a cloud key is present:** auto-route local-mapped tools to cloud, or require explicit hybrid map flips plus status copy “will use cloud fallback”?
2. **Generate Full Chapter:** default History-only with opt-in “create chapter document”, or keep auto-create with stronger confirm only?
3. **Generate Scenes when draft.scenes already exist:** default Replace-all, Append, or Review-only until confirm?
4. **Tone Shift:** implement true selection restyle (Rewrite-like), or rebrand UI to “Continue in a new tone”?
5. **Story Bible:** default `alwaysInclude` false for Supporting/imported cast + mention detection, or keep Always-on for protagonists only?
6. **Chapter Continuity budget target:** familiar ~20k words / 25 docs, or a smaller first ship (~8k / 10 docs)?
7. **Prose Mode honesty:** keep prompt-flavor-only labels until real model profiles exist? (Recommended: yes.)
8. **Selection-menu Brainstorm:** already wired in catalog—confirm product is satisfied, or want a more complete Keepers thumbs UX?
9. **Visualize:** remain cloud-image only (Grok/OpenAI), or is local image gen a goal?
10. **Series:** invest in shared Characters/World Bible in v0.x, or keep seriesName badge MVP?
11. **Project-wide Find & Replace (docs + Bible):** P1 renames priority or defer?
12. **Gemini:** hide from Settings until a real adapter ships, or implement BYOK client next?

---

## 9. Out of scope / intentional gaps

Do **not** treat as broken or as this audit’s delivery:

- Cloud collaboration, public share links, Clean Copy multi-reader comments  
- Hosted community plugin directory and credit marketplace  
- Deep worldbuilding modules as separate apps  
- Corkboard collections and a full multi-format compile / self-publish pipeline  
- Proprietary third-party model weights; credit plan gating  
- Pen names, multi-user real-time co-authoring, mobile companion app  
- **Implementing any fix in this audit pass** (plan/docs only)  
- Unverified backlog treated as review-only unless re-proven: gemini-provider-stub polish, series-shared-bible-missing full design, find-replace-project-missing, rewrite-author-style-pov-vague, ui-generate-n-cards-label (P2)

**Intentional architecture choices to preserve:**

- Local-first; secrets outside project DB  
- History as propose inbox (session-only, not Recycling Bin)  
- Analyze review-apply over standard silent Import Novel Bible fill  
- Prose Modes as craft strings, not fake cloud SKUs  
- Shrink Ray as a DreamCatcher-original tool  
- Continuity Coach + Promise tracker as advisory (not Chapter Continuity substitute—still need multi-doc chain for Write)

**Known doc debt (not code bugs):**

- HOW-IT-SHOULD-WORK §13 lists some items open that master-polish + TRACKER mark done  
- Write lookback HOW ~400–600 vs code **1800** (code comment: intentional typical 1.5–2k)—align docs or product preference  
- Draft Full Chapter UI disclosure incomplete on primary button vs Settings/helper text variance across verify passes  

---

## 10. Suggested next steps for joint review

1. **Agree P0 ship order** (recommended): (1) hybrid ollama→cloud fallback, (2) clear-keys store refresh, (3) Generate Scenes confirm, (4) Canvas Twist History-only. These are small, high-trust wins.  
2. **Answer §8 questions 1–6** (hybrid, Full Chapter, Scenes, Tone Shift, alwaysInclude, Continuity budget)—they unblock P1 architecture.  
3. **Schedule a History-apply hardening PR** (ranks 5–7, 20, 21, 24): Replace allowlist, invent-on-empty, Related Words ranges, focus History tab, fix Canvas Visualize copy.  
4. **Schedule a token-efficiency PR** (ranks 9–14, 10): Rewrite caps, cloud maxTokens, Spark slim Bible, Analyze schema-once, Chat cache, World Map de-dupe.  
5. **Design spike: mention-gated Bible + excludeFromAi + Chapter Continuity** (ranks 15–17) as one “Codex trust” epic—without abandoning local-first History.  
6. **Doc pass:** reconcile HOW lookback and open-item lists with TRACKER/master-polish; document Full Chapter side-effect and Hybrid fallback behavior once chosen.  
7. **Do not regress:** Analyze review-apply, Continuity no-Replace, journey confirm-apply, secrets export hygiene, Visualize image CTAs, Ollama one-stop, offline STT, Recycling Bin vs session History separation.

---

## Appendix A — Catalog counts (this audit)

| Category | Approx. entries | Dominant status |
|----------|-----------------|-----------------|
| Prose tools | ~40 | working |
| Story world | ~20 | working (canvas/draft partial) |
| Platform / shell | ~35 | working (series/gemini partial/stub) |
| Extra tools & History | ~25 | working / partial mix |
| AI stack | ~30 | working / partial token paths |
| **Total catalog IDs** | **~150** | |

## Appendix B — Confirmed finding counts

| Severity / status | Count |
|-------------------|-------|
| Confirmed findings (section 6 primary list) | **21** core IDs |
| Verification fail/broken (logic+gating) | related-words-range-loss, advisory-replace, invent-on-empty, draft-scenes-auto, canvas-twist, clear-keys-stale, canvas-visualize-claim |
| Verification partial (selected) | hybrid-runtime-local-map, write-lookback, history-diff, spark/rewrite waste, etc. |
| Fix plan items | **25** ranked |

## Appendix C — Original ideas inventory (protect)

World Map Builder · Analyze Story multi-surface review-apply · Continuity Coach · Promise tracker · Offline STT (Whisper + Vosk) · Ollama one-stop shop · Series grouping MVP · Dependency Gate + PolicyKit · Recycling Bin safety net · Species-aware multi-portraits · Project Image Repository · Chat Allow edits with review · Bible name underlines (planned/partial) · Bible CSV import · Hybrid readiness honesty · Analyze processing logs · Brainstorm Add to Bible · Bible field Suggest + chapter titles · World Map apply journey from History.

---

*End of DreamCatcher Deep Feature Review — 2026-07-25. Audit-only; code unchanged by this document.*
