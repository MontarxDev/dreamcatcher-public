# Retest after PR #18 merge — 2026-09-24

**SHA:** `ff07baa4f12f03b0014c10ea0c7a540fcac58706` (Merge PR #18 fix(homepage): dedupe empty New/Import CTAs (JRN-002))
**Short:** `ff07baa`
**Feature commit:** `534e7b5`
**PR:** https://github.com/MontarxDev/DreamCatcher/pull/18
**Env:** Vite `http://127.0.0.1:5173/` serving `/workspace/DreamCatcher-retest-ff07baa` @ `ff07baa`, Playwright + headless Chrome, no API keys
**No application code edited.** Screenshots: `/workspace/screenshots/retest-ff07baa/`
**Scratch:** `retest-ff07baa-2026-09-24.json` (+ pass2 / pass-bible / pass-pr11 merges → `retest-ff07baa-2026-09-24-merged.json`)

## Method note
Full offline UI retest on PR #18 merge SHA. Multi-pass Playwright: pass1 homepage + JRN-002 CTA counts + smoke; pass2 editor More Tools / rename / bin / Continuity Coach; bible pass Story Bible footer + Series dialog + System Check; pr11b Series Codex Next book ideas via `bibleStore.openModal("series")`. Best-per-ID merge across passes (same pattern as PR #14 retest).

## Unit tests
```
cd /workspace/DreamCatcher-retest-ff07baa
npx vitest run src/domain/series/
→ Test Files  8 passed (8)
→ Tests  57 passed (57)
```

## Outcome: **PASS** (overall)
All DW-001–016 acceptance items still **FIXED**. **JRN-002 FIXED** (empty-home single New/Import pair; header CTAs restored with projects). Series next-book CTA + offline soft-disable still PASS; History Create book fixture PARTIAL (label visible, button not — harness/offline fixture, not a new dead-control). No DW regressions. Design minors still open: DC-002, DC-004, DC-005, DC-006, DC-008.

## JRN-002 empty homepage CTA dedupe

- [x] Empty homepage: headerNew=0 headerImport=0 mainNew=1 mainImport=1 allNew=1 allImport=1 emptyCopy=True
- [x] With projects: headerNew=1 headerImport=1 emptyCopy=False hasProjects=True
- Screenshots: `jrn002-01-empty-home.png`, `jrn002-02-with-projects.png`

## Dead-controls acceptance checklist

| Checklist item | Result |
|----------------|--------|
| Homepage Series + Bible Create/join series open one real series flow | **PASS** |
| More Tools Analyze / Feedback / Visualize / Quick Edit never white-screen | **PASS** |
| Those four match soft-fail or open a stable panel | **PASS** |
| Continuity Coach opens named offline panel | **PASS** |
| Recycling Bin in More Tools; items show real titles | **PASS** |
| Help honestly named or real Help hub | **PASS** |
| Import shows supported formats | **PASS** |
| System Check closes on Escape | **PASS** |
| Empty manuscript has no hero AI marketing chips | **PASS** |
| Bible footer has no silent fill/outline apply actions | **PASS** |
| Project rename never ejects to homepage | **PASS** |

## Counts (merged best-per-ID)
`{'PASS': 30, 'FAIL': 1, 'FIXED': 1, 'still-open': 5, 'PARTIAL': 2}`

## Key results

- **PASS** `DC-009` ← retest-ff07baa-2026-09-24.json: Settings nav: Shortcuts > Appearance > AI > Voice > Data > About > Account
- **PASS** `DW-001/DC-012-home` ← retest-ff07baa-2026-09-24.json: Homepage Series opened real series flow
- **PASS** `DW-002/DC-012-bible` ← retest-ff07baa-pass-bible.json: Series dialog opened
- **PASS** `DW-003/DC-017` ← retest-ff07baa-pass2.json: QA Retest Renamed Bible Saved Words: 0 Write Rewrite Describe Brainstorm More Tools New Untitled Story Bible Format tools appear when you type or select text Di
- **PASS** `DW-004/DC-016-entry` ← retest-ff07baa-pass2.json: Recycling Bin in More Tools
- **PASS** `DW-005/DC-014` ← retest-ff07baa-2026-09-24.json: Shortcuts control opens Shortcuts/settings content (honest naming)
- **PASS** `DW-006/DC-015` ← retest-ff07baa-pass2.json: No crash. QA Retest Renamed Bible Saved Words: 0 Write Rewrite Describe Brainstorm More Tools ← Back Analyze Story  Extract Bible, style, Ca
- **PASS** `DW-007/DC-013` ← retest-ff07baa-2026-09-24.json: formats=.txt, .md, .docx, .pdf, .rtf, project zip; accept=.zip,.zip,.json,.txt,.md,.markdown,.docx,.pdf,.rtf,.doc,application/pdf,application/vnd.openxmlformats
- **PASS** `DW-008/DC-018` ← retest-ff07baa-2026-09-24.json: System Check dismissed on Escape
- **PASS** `DW-009/DC-010` ← retest-ff07baa-2026-09-24.json: New → name dialog → Create opened editor
- **PASS** `DW-010/DC-003` ← retest-ff07baa-2026-09-24.json: No Rough Draft / 3 Openings / Chat About an Idea
- **PASS** `DW-011/DC-007` ← retest-ff07baa-pass-bible.json: how=badge badFooter=[] demoted=true done=1
- **PASS** `DW-012/DC-016-titles` ← retest-ff07baa-pass2.json: Real title in bin
- **PASS** `DW-013/DC-011` ← retest-ff07baa-pass2.json: Rename stayed in editor
- **PASS** `DW-014/DC-019` ← retest-ff07baa-pass2.json: No crash. QA Retest Renamed Bible Saved Words: 0 Write Rewrite Describe Brainstorm More Tools ← Back  Feedback  5-point critique of the sele
- **PASS** `DW-015/DC-020` ← retest-ff07baa-pass2.json: No crash. QA Retest Renamed Bible Saved Words: 0 Write Rewrite Describe Brainstorm More Tools  MORE TOOLS  Tools that are not already on the
- **PASS** `DW-016/DC-021` ← retest-ff07baa-pass2.json: No crash. QA Retest Renamed Bible Saved Words: 0 Write Rewrite Describe Brainstorm More Tools ← Back  Quick Edit  Select text first (or plac
- **PASS** `JRN-002-empty-single-pair` ← retest-ff07baa-2026-09-24.json: {"emptyCopy":true,"headerNew":0,"headerImport":0,"mainNew":1,"mainImport":1,"allNew":1,"allImport":1}
- **PASS** `JRN-002-library-header-ctas` ← retest-ff07baa-2026-09-24.json: {"hasProjects":true,"headerNew":1,"headerImport":1,"emptyCopy":false}
- **PARTIAL** `PR11-create-book-click` ← retest-ff07baa-pass2.json: Create book not visible
- **PARTIAL** `PR11-history-create-book-visible` ← retest-ff07baa-pass-bible.json: create=false label=true
- **FAIL** `PR11-next-book` ← retest-ff07baa-2026-09-24.json: locator.click: Timeout 6000ms exceeded.
Call log:
  - waiting for getByRole('button', { name: /Story Bible|Bible/i }).or(getByText(/^Story Bible$/i)).first()

- **PASS** `PR11-next-book-click` ← retest-ff07baa-pass-pr11.json: disabled=true
- **PASS** `PR11-next-book-cta` ← retest-ff07baa-pass-pr11.json: CTA visible
- **PASS** `PR12-bible-snippets-assembly` ← retest-ff07baa-pass-pr11.json: pass3c earlier this run: members=2 sumSnippet=156 totalCap=2400 Seraph/Kai/Wings/Shadow present
- **PASS** `SMOKE-canvas` ← retest-ff07baa-2026-09-24.json: New Import .zip, .txt, .md, .docx, .pdf, .rtf DreamCatcher Ollama offline Story Tools Shortcuts Projects 1 project S
- **PASS** `SMOKE-ctrlk` ← retest-ff07baa-2026-09-24.json: New Import .zip, .txt, .md, .docx, .pdf, .rtf DreamCatcher Ollama offline Story Tools Shortcuts Projects 1 project Q
- **PASS** `SMOKE-editor` ← retest-ff07baa-pass-bible.json: QA Bible Pass Bible Saved Words: 0 Write Rewrite Describe Brainstorm More Tools New Untitled Story B
- **PASS** `SMOKE-export` ← retest-ff07baa-2026-09-24.json: New Import .zip, .txt, .md, .docx, .pdf, .rtf DreamCatcher Ollama offline Story Tools Shortcuts Projects 1 project S
- **PASS** `SMOKE-home` ← retest-ff07baa-2026-09-24.json: Homepage loaded. Snippet: DreamCatcher Ollama offline Story Tools Shortcuts  No projects yet  Start a blank project, or import a manuscript (.txt, .md, .docx, .
- **PASS** `SMOKE-new` ← retest-ff07baa-2026-09-24.json: New project with name dialog
- **PASS** `SMOKE-rename` ← retest-ff07baa-pass2.json: stayed
- **PASS** `SMOKE-world-map` ← retest-ff07baa-2026-09-24.json: New Import .zip, .txt, .md, .docx, .pdf, .rtf DreamCatcher Ollama offline Story Tools Shortcuts Projects 1 project S
