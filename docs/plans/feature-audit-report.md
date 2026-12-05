# DreamCatcher Feature Audit & Fix — Final Report

**Date:** 2026-07-24  
**Vision:** Local standard writing assistant. User writes or selects text → tools (Describe, Rewrite, Expand, Write, Brainstorm, Analyze, Continuity, etc.) generate into **History** → user explicitly Inserts, Replaces, or Copies. Greyed-out no-op tools destroy trust; every shown action must either run for real or explain why it cannot.

> ### SUPERSEDED for bug status (2026-07-26)
>
> This report is a **feature guide + historical audit**. Open “broken” / residual fix lists here may be **stale**.
> Current status: [`implementation-progress.md`](implementation-progress.md) · [`feature-polish-marathon-report.md`](feature-polish-marathon-report.md) · [`docs/TRACKER.md`](../TRACKER.md).

**AppImage:** `/home/davis/Documents/DreamCatcher/AppImage/DreamCatcher_0.1.0_amd64.AppImage`  
**Deb:** `/home/davis/Documents/DreamCatcher/AppImage/DreamCatcher_0.1.0_amd64.deb`

---

## Feature guide (user-facing)

This is what each major control is **supposed** to do, mapped to standard behavior. Nothing should silently rewrite the manuscript; generation always lands in the right-rail **History** first (except a few deliberate paths noted below).

### Trust model (core loop)

1. **Select text** (or place the cursor for Write) in the editor.
2. Pick a tool from the **selection menu**, **toolbar**, **More Tools**, or **command palette**.
3. AI produces one or more **History cards** (variants, critiques, images, notes).
4. You **Insert**, **Replace**, **Copy**, **Keep & continue**, or **Add to Bible** — only when you choose.
5. If AI is unavailable, tools show an **amber offline banner** and grey presets with a clear recovery path: start Ollama **or** set Cloud/Hybrid and add an API key (Settings → AI).

**AI readiness (`canUseAi`):**

| Mode    | Tools enabled when…                          |
|---------|-----------------------------------------------|
| Local   | Ollama is connected                           |
| Cloud   | Cloud API key is present                      |
| Hybrid  | Ollama is connected **or** a cloud key is present |

Visualize (images) is separate: needs cloud/hybrid **and** an image-capable provider (Grok/OpenAI), not plain Ollama text.

---

### Selection menu (floating over highlight)

Appears when you highlight text. **Word** vs **sentence+** action sets differ. Buttons stay clickable so the menu never looks “dead”; AI availability is handled inside each action (panel banner, toast, or Settings CTA).

#### Word selection

| Action | What it does |
|--------|----------------|
| **Comment** | Opens Chat with a draft note about the selection. Does **not** call AI until you send. |
| **Describe** | Opens Describe presets for the word/phrase. Generates sensory/descriptive variants into History. Prefer **Copy** fragments; Replace is available when a source range was frozen. |
| **Quick Edit** | Opens More Tools → Quick Edit with the selection frozen. Instruction-based edit → History card. |
| **Related Words** | When AI is ready: immediately generates synonym/related-word cards into History. When offline: toast + Settings → AI (does **not** open the wrong panel). |

#### Sentence / paragraph selection

| Action | What it does |
|--------|----------------|
| **Comment** | Same as word: seed Chat draft. |
| **Rewrite** | Opens Rewrite presets (Rephrase, Shorter, More descriptive, Show Not Tell, etc., or Customize). Multi-card History with before-snippet; **Replace** swaps the original selection; Insert-after also available. |
| **Expand** | Opens Expand presets. Lengthens a thin passage into fuller scene prose → History; Replace/insert-after against the selection range. Distinct from Describe (scene flesh vs sensory list). |
| **Describe** | Same Describe flow on the longer span (often multi-sense cards). |
| **Visualize** | Opens Visualize; builds an image prompt from selection/recent prose → image History cards (cloud image path). Setup CTAs if not configured. |
| **Feedback** | 5-point critique of the selection → History. |
| **Analyze** | Opens Analyze Story scoped to the selection; review proposals (Bible, style, Canvas, etc.) before apply. |
| **Continuity** | Runs Continuity Coach → advisory History card (notes only; Track promises; no Replace of manuscript). Offline: toast/Settings, not silent. |
| **Quick Edit** | Same instruction edit path as word mode. |

Selection freezes **pending source** (text + range) before the menu dismisses so presets still know what you highlighted.

---

### Toolbar primary tools

| Control | What it does |
|---------|----------------|
| **Write** | Continue from recent prose (cursor-based; no selection required). Modes: **Auto**, **Guided** (beats/custom direction), **Tone Shift**. Settings: creativity, card count, length, Key Details, model/prose mode. Multi-card History; **Insert** at cursor; **Keep & continue** chains another Write. Offline: primary disabled; mode rows disabled or explained (no silent no-op). |
| **Rewrite** | Quick Rephrase if selection+AI ready; otherwise opens panel. Presets/custom → History. Offline: amber banner + grey presets. |
| **Describe** | Quick five-senses or open panel. Presets → History. Offline: amber banner via QuickToolPanel. |
| **Brainstorm** | Category grid (names, characters, places, plot, dialogue, worldbuilding, etc.) + seed. Ideas → Keepers History card; **Add to Bible** / **Use in scene** (stronger Bible handoff than stock behavior). Toolbar-only (not on selection menu). Offline: amber banner. |
| **Visualize** | Scene/portrait/cover-style image generation → History image cards. Not gated by Ollama alone. |
| **Feedback** | Critique of selection or recent prose → History. |
| **Analyze** | Full Analyze Story panel (scope/depth/surfaces) → proposal review modal. |
| **First Draft** | Scene list → **Generate Full Chapter** → History **and** a new manuscript document (intentional side effect beyond pure History). |
| **Canvas** | Card board for plot/spatial arrangement. **Generate twist** and **Generate full outline** → History (gated by `canUseAi`). |
| **World Map** | Map Bible locations; AI suggest layout/journey → History or map state. |
| **Pinned plugins** | One-click custom/curated prompt plugins → History. Greyed when AI offline. |

---

### More Tools menu

| Item | What it does |
|------|----------------|
| **Expand** | Same Expand panel without using the selection menu. |
| **Analyze this chapter** | Analyze with chapter/document scope. |
| **Quick Edit** | Instruction edit of selection/recent → History. |
| **Feedback** | Same 5-point critique. |
| **Continuity Coach** | Advisory continuity analysis → History. |
| **Shrink Ray** | Compress/summarize beats → History. |
| **Sensory Rewrite** | Sensory-focused rewrite pass → History. |
| **Promise tracker** | Non-AI checklist of open threads (filled from Continuity “Track promises”). |
| **Draft / Canvas / Plugins** | Open those panels. |

---

### History (right sidebar)

Default home for AI outputs. Cards show prompt context, chiclets (what Bible/docs were used), and variants.

| Action | Behavior |
|--------|----------|
| **Insert** | Inserts at cursor (or after source range when appropriate). Write default. |
| **Replace** | Replaces the original selection using stored `sourceFrom`/`sourceTo` (Rewrite, Expand, Describe when range present). |
| **Copy** | Clipboard only — preferred for Describe fragments. |
| **Preview** | Side-by-side rewrite preview where supported. |
| **Keep & continue** | Accepts Write output into the editor flow and queues another generation (needs AI). |
| **Add to Bible / Use in scene** | Brainstorm/keepers handoff. |
| **Track promises** | Continuity → Promise tracker. |
| **Image ops** | Insert image, refine, regenerate, save to Images repo. |
| **Delete / star** | Manage retention. |

**Hard rule:** manuscript is never silently overwritten by card tools.

---

### Chat

Project-aware side chat with Story Bible + recent editor context (~300 words). Freeform discussion; optional insert of a reply into the editor. Selection **Comment** only seeds the draft. Complements Write/Rewrite History; does not replace it. Gated by the same AI readiness rule as text tools.

---

### Story Bible

Persistent story memory injected into generations when enabled. Characters, world, plot, images, relationships, portraits. Field **Suggest** buttons → History then Accept into the field. Footer helpers **Generate Outline** / **Fill First Chapter** call AI (gated when offline). Export/import JSON; not targeted by selection tools directly.

---

### Analyze Story

Runs on selection, chapter, or broader scope. Extracts proposals (characters, locations, beats, style, Canvas cards, World Map, draft scenes). **Review modal** before anything is applied. Not the main prose-History path; structured extraction + accept.

---

### Continuity & Promise tracker

- **Continuity Coach:** Advisory notes in History only (no manuscript mutate).
- **Promise tracker:** Project-local open-thread checklist (non-AI UI).

---

### Voice (mic)

Speech-to-text into focused field or editor. Independent of `canUseAi`. Errors route to Settings → Voice / dependency gate.

---

### Command palette (Ctrl/Cmd+K)

Keyboard hub: home, focus, Bible, settings, export/import, draft/canvas/world map/plugins/recycle, Write/Rewrite/Analyze/Continuity, new project, about. Continuity pre-checks AI readiness (toast if offline).

---

### Status badge & History header

Show live backend status aligned with tool enablement (e.g. Hybrid · Cloud ready when Ollama is down but a key works). Avoid “Ollama offline” as the only story when cloud tools still work.

---

## What was broken

### Critical (greyed-out / no-op trust destroyers)

1. **Selection Describe / Expand / Rewrite looked broken offline**  
   Default `aiMode: local` + Ollama disconnected → `useCanUseAi()` false → all presets grey. Selection wiring was fine (panels opened, `pendingSource` set), but users saw mystery greys with weak or missing CTAs. Cloud/hybrid with a key could still leave tools grey if status/key boot refresh was wrong.

2. **Rewrite presets grey with no explanation**  
   Describe/Expand had amber `disabledReason`; Rewrite only greys (opacity) without the strip.

3. **Selection Continuity silent no-op**  
   No `canAi` pre-check; `runContinuityCoach` errors swallowed (`.catch`). More Tools path was gated; selection path was not.

4. **Write Auto mode silent no-op**  
   Chevron → Auto clickable while `startWrite` returned early when `!canGenerate`; primary Write was correctly disabled.

5. **Hybrid status contradicted tools**  
   Status could say “Ollama offline” while hybrid+key still enabled text tools — or tools disabled while user thought cloud should work. `formatAiStatusLabel` / RightSidebar / `canUseAi` were not fully aligned on key presence.

6. **Pinned plugins always clickable offline; panel copy Ollama-only**  
   Toolbar pins called `runPlugin` without gate; error string ignored Cloud/Hybrid.

### Other / partial

| Issue | Symptom |
|-------|---------|
| Related Words offline fallback | Opened Describe float instead of explaining unavailability |
| Command palette Continuity | Ran then toasted error instead of pre-check |
| Chat / Analyze hand-rolled gates | Duplicate `connected \|\| cloud \|\| hybrid` drift risk |
| Rewrite UI pending source | Edge case: empty live selection after menu dismiss could fail before domain pending fallback |
| Bible Generate Outline / Fill First Chapter | Clickable offline; fail via toast only |
| FloatingBrainstormPanel | Renderable but never opened (`sparkFloat.tool` never `'brainstorm'`) |
| World Map helper copy | “Start Ollama” only; buttons correctly used `canAi` |
| Canvas outline `connected` bug | Inventory claimed undefined `connected`; code already on `canAi` |
| Right sidebar History status | Ollama-only wording for non-cloud modes |
| Plugins panel error string | Ollama-only |
| Cloud/Hybrid without key | Tools could enable while status offline (later aligned) |
| Hybrid key boot refresh | Key status refreshed for cloud only; hybrid+key+Ollama-down left tools disabled until refresh |

**Root cause summary:** Not dead selection handlers. Primary pain was **AI gating + messaging + silent paths** under default local-offline, plus a few unguarded entry points and hybrid/key readiness drift.

---

## What was fixed

### 1. AI gating trust (`useCanUseAi` + `AI_OFFLINE_HINT`)

- Unified text-AI enablement on `canUseAi` / `useCanUseAi`.
- Shared offline copy: *Start Ollama or add a cloud API key (Cloud/Hybrid) in Settings → AI*.
- Amber banners on Rewrite, Write, Brainstorm, More Tools (and QuickToolPanel for Describe/Expand).
- Write mode rows no longer silent no-ops when offline.
- Selection Continuity / Related Words / empty chips: toast + Settings CTA.
- Command palette Continuity pre-check.
- Chat and Analyze use `useCanUseAi` (no hand-rolled gates).
- Pinned plugins + Bible outline/chapter gated.
- World Map / Plugins copy not Ollama-only.
- Visualize left on image-specific gate with CTAs.

### 2. Hybrid status ↔ tool readiness

- `formatAiStatusLabel`: hybrid with key reports ready even if Ollama is down.
- RightSidebar uses consistent status pills.
- `canUseAi` mirrors readiness: **local = Ollama**, **cloud = API key**, **hybrid = Ollama OR key**.
- Cloud/Hybrid without a key no longer enables tools while status says offline.
- `useMenuBridge` refreshes cloud key status on boot for **hybrid** as well as cloud (fixes AppImage: Describe/Expand enable when Ollama down but key exists).

### 3. Selection → tools → History (`resolveToolSource` + pending freeze)

- Shared `resolveToolSource`: exact selection → pendingSource → optional cursor expand.
- Selection menu freezes ranges into rewrite/spark pending **before** dismiss.
- Describe / Expand / Rewrite / Brainstorm pass frozen source into `run*` → History with `beforeSnippet` / `sourceFrom` / `sourceTo`.
- Empty selection: clear “Select text…” error.
- Document switch clears pending (no leak).
- Quick Edit / Visualize / Feedback / sensory honor spark pending.
- Describe/Expand show **On:** snippet of the frozen source.
- History Insert/Replace only on user action (hard rule preserved). Continuity: notes + Track promises, no Replace.

### How to verify (automated + quick)

1. `aiMode` local + Ollama off: select text → Describe/Expand/Rewrite open with amber offline CTA; presets grey.
2. Settings → AI Cloud/Hybrid + key: presets enabled without Ollama.
3. Hybrid + key + Ollama down: StatusBadge/RightSidebar show Hybrid·ready; tools work.
4. Write Auto / Continuity / Related Words offline: toast or disabled — no silent no-op.
5. Pinned plugins grey offline.
6. Select sentence → Describe preset: History cards with Before snippet; Insert/Replace/Copy work.
7. Open Describe with no selection → “Select text…”.
8. Switch document: pending does not leak.
9. Continuity card: Insert notes / Copy, no Replace.

### Tests run

```
npm test — 52 files, 203 passed
  (incl. canUseAi cloud-key / hybrid cases, connectionStatus hybrid, resolveToolSource)
npm run build / tauri:build — succeeded (packages in AppImage/)
```

---

## Still manual (Linux Mint / desktop)

Run the packaged app and exercise the real UI (agent host cannot fully replace Mint WebKit/Ollama UX):

### Launch

```bash
/home/davis/Documents/DreamCatcher/AppImage/DreamCatcher_0.1.0_amd64.AppImage
```

(Or install the `.deb` and launch from the menu.)

### Checklist

1. **Local + Ollama**  
   - Start Ollama with a chat model; Settings → AI = Local.  
   - Highlight a sentence → Describe / Expand / Rewrite: presets **enabled**, generate into History.  
   - Insert and Replace from a card; confirm manuscript only changes on click.

2. **Local offline**  
   - Stop Ollama.  
   - Same tools: amber offline banner, grey presets, no silent clicks.  
   - Continuity / Related Words / Write Auto: toast or disabled, never empty no-op.

3. **Cloud or Hybrid + API key**  
   - Settings → AI: Cloud or Hybrid; add Grok/OpenAI key; Test Connection if available.  
   - Stop Ollama.  
   - Status shows hybrid/cloud ready (not “everything dead”).  
   - Describe / Expand / Rewrite / Write work into History.

4. **Hybrid without key, Ollama down**  
   - Tools grey + offline CTA (aligned with status).

5. **Selection → History end-to-end**  
   - Select → Rewrite preset → History → Replace original span.  
   - Select → Expand → Replace richer version.  
   - Select → Describe → Copy fragment into prose.  
   - Select → Continuity → advisory card only.

6. **Toolbar**  
   - Write Auto/Guided/Tone Shift multi-cards; Keep & continue.  
   - Brainstorm category → Keepers → Add to Bible.  
   - Visualize with image provider: image card → insert.  
   - Feedback, Analyze (review then accept), First Draft chapter gen, Canvas twist/outline, World Map journey.

7. **Plugins**  
   - Pinned pill grey offline; with AI, History card appears.  
   - Panel error copy mentions Cloud/Hybrid if relevant.

8. **Chat / Comment**  
   - Selection Comment seeds draft; send only when AI ready.

9. **Packaging smoke**  
   - App starts without crash/ABRT; no React error #185 on open.  
   - Optional: gstreamer appsink if media elements needed; NVIDIA EGL warnings are environmental when DMABUF renderer is disabled.

---

## Limitations / remaining gaps

1. **Floating Brainstorm from selection** — `FloatingBrainstormPanel` exists but is never opened from the selection menu (`SelectionActionId` has no brainstorm). Toolbar Brainstorm is the supported path. Wire or remove dead float path if product wants selection entry.
2. **First-run empty-History nudge** — Optional onboarding when History is empty and AI is offline (not implemented).
3. **Visualize** remains cloud-image-only; local Ollama cannot generate images — by design, with Settings CTAs.
4. **Draft “Generate Full Chapter”** creates a new document after History — intentional exception to pure History-only apply.
5. **Bible inject / Analyze apply** still require user acceptance for proposals; deep Story Bible fields are not selection-menu targets.
6. **Environmental:** WebKit DMABUF disable default for NVIDIA; optional gstreamer for media; full cargo/native tests may need host packages (`libdbus-1-dev`, etc.).
7. **Live cloud image / Grok Imagine E2E** depends on user keys; not always exercised in CI.
8. **Hybrid routing quality** (which provider for which tool) is settings-driven; readiness is fixed, but model choice UX is separate polish.

---

## Tests summary

| Suite | Result |
|-------|--------|
| `npm test` | **52** files, **203** tests passed |
| Coverage highlights | `canUseAi` (local/cloud/hybrid + key), `formatAiStatusLabel` hybrid cases, `resolveToolSource`, analyze pipeline, continuity/promise tracker, bible helpers |
| Frontend build | `tsc` + Vite OK |
| Package | AppImage + deb written under `AppImage/` (rebuild 2026-07-24) |

---

## AppImage path

```
/home/davis/Documents/DreamCatcher/AppImage/DreamCatcher_0.1.0_amd64.AppImage
```

Also: `/home/davis/Documents/DreamCatcher/AppImage/DreamCatcher_0.1.0_amd64.deb`

---

## Code map (quick reference)

| Concern | Path |
|---------|------|
| AI gate | `src/ai/canUseAi.ts` |
| Status labels | `src/ai/connectionStatus.ts` |
| Selection menu | `src/components/selection/SelectionMenu.tsx` |
| Selection actions | `src/components/editor/DocumentEditor.tsx` |
| Source resolve | `src/domain/tools/resolveToolSource.ts` |
| Describe/Expand/Brainstorm | `src/domain/tools/runSpark.ts` |
| Rewrite | `src/domain/tools/runRewrite.ts` |
| Write | `src/domain/tools/runWrite.ts` |
| Continuity | `src/domain/tools/runContinuityCoach.ts` |
| History apply | `src/components/sidebar-right/HistoryCardView.tsx`, `src/lib/editorRegistry.ts` |
| Generation pipeline | `src/domain/history/runGeneration.ts` |

---

*Report generated for the DreamCatcher full feature audit/fix workflow. Product principle: never greyed mystery tools — always real generation or an honest offline path.*
