# E2E soft spots — Approach B (locked 2026-09-24)

User approved **Approach B for all five** soft spots from the AppImage E2E pass.

## Goals
Surgical UX + prompt clarity. No big redesigns. Keep AI cheap/heuristic-first.

## 1. AI-context eye toggle
**Problem:** Eye is hover-only when included; easy to miss; Analyze can show ~0 words when chapters are excluded.
**Fix:**
- Always show the include/exclude control (not hover-only when included).
- Clearer `title`/`aria-label`: “In AI context — click to exclude” / “Excluded from AI — click to include”.
- When Analyze (or Write corpus preview) would run with **0 eligible chapters / 0 words** because of exclusions, show a short banner: “No chapters in AI context” + affordance to include (or open chapter list). Do not silently run empty Analyze.

## 2. History newest-card discovery
**Problem:** Newest results feel buried under long “Looked at” chiclet stacks.
**Fix:**
- Keep newest-first store order (already prepend).
- On History cards: **collapse chiclets by default** when count > 3 (show “Looked at: N” expander); newest/first card may optionally show a thin “Latest” pill.
- Prefer result content visibility over tag chrome.

## 3. Continuity Coach empty / opaque
**Problem:** Runs but under-informative; no clear “no issues” vs findings.
**Fix:**
- Strengthen `CONTINUITY_SYSTEM` / prompt: every section must say **“None found.”** when empty; never invent issues; never dump UUIDs/metadata.
- Panel: if model returns blank, show “No continuity issues found in the checked passage.” with what was checked (passage length / bible on-off). Keep History card behavior.

## 4. Series next-book brainstorm grounding
**Problem:** Drifts to generic tropes (e.g. rival engineer) instead of series cast/places.
**Fix:** Tighten `SYSTEM_PROMPT` + `buildSeriesNextBookUserPrompt`:
- Prefer named cast/places/motifs from Story Bible snippets and Codex.
- Ban inventing a different franchise; mark speculative new characters as “(new)”.
- Require `howItFits` to cite at least one established name/place/rule when snippets exist.
- Add/extend unit tests with a Tina / Lake Eufaula–style fixture asserting prompt contains those names and stronger instructions.

## 5. Match My Style discoverability
**Problem:** Style matching lives mainly in Story Bible; Write path shows Tone Shift.
**Fix:** In Write dropdown, add a clear **Match My Style** row (opens Bible Style / runs `suggestBibleField({ kind: "styleSample" })` same as Bible button) — do not remove Tone Shift. Subtitle: “Build Style from your prose → History”.

## Out of scope
Theme contrast (already shipped). AppImage rebuild until after merge + smoke. Creating net-new QA agents only if existing DC critics are insufficient.
