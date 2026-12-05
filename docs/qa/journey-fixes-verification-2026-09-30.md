# Journey fixes — implementation & verification (2026-09-30)

Source recommendations: `docs/qa/journeys-2026-09-30.md`. Items #3 (persist unkept History) and #4 (Chat replace-in-place) were **not** touched — awaiting the owner's decision.

## PRs (one per item, test-first, squash-merged with `--match-head-commit`)

| Item | PR | Squash SHA on main | Head SHA matched | Vitest after |
|---|---|---|---|---|
| 1 PDF import (line/paragraph breaks, chapter headings before AI split) | #98 | `592cc4aaf8f179902105bf6aa16c58fb52f7e723` | `a1c8e33c85df9523688122519093a17abc0ba6a6` | 2826 |
| 2 Ask before cloud AI after import | #99 | `0a3c787086fcb480160e9ee40b8f38eeaa71ecff` | `a83a3294fd7d5d24e3ded1e4280657d31c488867` | 2835 |
| 5 Story Tools "Use" closes modal + toast | #100 | `aa3dca3a38799750158594f36b75cc67be4909e9` | `e7cc1179086b4e9f48144d0f3070a96c1498a407` | 2838 |
| 6 Markdown in Chat / History | #101 | `a2ccdcc2112bb4722479beded717ec951926646d` | `dd88061b80619f3f67240a7c14c379789780ff79` | 2850 |
| 7 New project Title + Genre, Protagonist default, Tab order | #102 | `dc976292b2b76ddf265a1a1185eaa21ba5fd8ade` | `c4591565ff5c60bed96f7956063edb125c0acc93` | 2855 |
| 8 Analyze defaults, genre evidence, minor-character role, Coach prompt | #103 | `b3e42182dcc422bf792e3c28c7d8232828f9c087` | `377a330eb53be73c994305a5d9821f2232a91040` | 2869 |

| Follow-up: explain disabled Use | #105 | `d654358534761ce33920ad103a752b0d6e27de53` | `05f00cea4bdefa0d3696a6cf39d609b2b315d5f7` | 2872 |
| Follow-up: MarkdownText fenced code blocks | #106 | `a46fdbeb8235a6e2ee2db531bc2915febf4c8dfd` | `c9fbb23cfd67d925b481a4c8e8f015351299a623` | 2878 |

Gates run on every PR (incl. #105/#106): vitest, `tsc`, `npm run build`, dialog-clip-audit (975 measured / 0 failing), theme-audit (0 page errors), ctxmenu edge smokes (1240 / 0), clipboard smoke 25/25, insert-before 23, factions 9 + everywhere 4, bg-sync 21, quiet-persist 8.

## What changed

- **#98** `src/domain/import/pdfText.ts` regroups pdf.js items into lines/paragraphs (baseline, font height, y-gaps, short terminal lines, indents). `Chapter N` headings are detected heuristically, so the AI split is skipped when headings exist (no invented titles, no inline heading text, no previous-chapter tails). Fixtures: `src/domain/import/__fixtures__/greywater-point-7ch.{pdf,md}`; `qa/harness/pdf-import-prod-smoke.mjs` ran against a real `npm ci` + `npm run build` prod bundle: 38/38 (exact titles, paragraph counts, first/last paragraphs, no inline "Chapter N", 0 network/AI calls, no page errors).
- **#99** After import, cloud Analyze needs consent via a dialog giving words/chapters/estimated request count and provider ("Not now" / "Use cloud AI"). Declining sets scan pref `aiHold` (aiReason `import_hold`): the local/heuristic tier still runs, cloud tier waits. BackgroundSyncPanel gains "Allow AI checks". Toast says "No cloud AI was used".
- **#100** Use closes the modal, opens the right sidebar History tab, toasts where the result will land; start failures toast as errors.
- **#101** `src/components/ui/MarkdownText.tsx` builds React elements only (no innerHTML): bold, italic, inline code, bullet/numbered lists, headings, line breaks. HTML is shown literally; links not clickable. Used for assistant Chat messages and text History cards. The user's own chat text stays literal.
- **#102** Optional "First chapter title" and "Genre" in New project (Genre saved into Bible Overview). First "+ Add Character" defaults to Protagonist. Hide-from-AI eye toggles now follow their field in DOM/Tab order (positioned top-right by CSS).
- **#103** Analyze surfaces default to Bible + style (Canvas, Draft, World Map opt-in). `genreEvidence.ts` drops unevidenced Fantasy/Sci-Fi/Horror/etc.; prompts say to leave genre blank unless clear. Minor characters with role Other/empty become Supporting. Continuity Coach prompt: style/mood notes are not facts, only explicit contradictions are flagged.

## Real-window verification

AppImage built from main `b3e4218` (sha256 `09278c3b07a25fbbd2d9c61fb4ecbe52c45e771910f5ca2d73eb2be006db854d`), run with a throwaway `XDG_DATA_HOME`; the real database was untouched (md5 unchanged). No cloud key was entered; **no cloud AI calls were made**. Local Ollama (`smollm:135m`, a 135M model) was the only AI. Screenshots lived in a QA scratch folder (not committed).

| Check | Result |
|---|---|
| #98 import 7-chapter PDF | **Verified.** 7 chapters, title "The Lamp at Greywater Point", 1,883 words, paragraph breaks; Ch1 starts "Elias Varga climbed…"; Ch2, 3, 5, 6, 7 each begin with their own opening text. Chapter 4 body and chapter ends were *not* visually inspected (covered exactly by the prod-bundle smoke). |
| #99 consent dialog | **Verified.** "Fill the Story Bible with cloud AI?" (1883 words, 7 chapters, about 9 requests); "Not now" → toast "No cloud AI was used"; status chip "Bible · names checked locally · cloud AI waiting for your OK". Same dialog seen on docx import. |
| #102 New project | **Verified.** Optional chapter title + Genre fields; sidebar shows the typed chapter title; Bible Overview Genre = "Mystery"; first "+ Add Character" → "New Character · Protagonist" under PROTAGONIST; Tab from the Name field moved on to the other fields; the eye icons sit top-right of Personality/Appearance. The exact Tab sequence was only spot-checked by screenshots, not exhaustively. |
| #103 Analyze defaults | **Verified.** Analyze panel shows Story Bible + Writing style ticked; Canvas, Draft, World Map unticked; intro text updated. |
| #96 title Enter | **Verified.** Click title, type, Enter, type → body text lands in the body, title unchanged. |
| #96 docx import | **Verified.** `manuscript.docx` imports as 7 chapters, first chapter "Chapter 1: The Last Lamp", no junk "Prologue" chapter. |
| #101 Markdown | **Verified in the follow-up round** (below). The earlier tiny local model could not produce markdown, so the first pass was inconclusive. |
| #100 Story Tools Use | **Verified in the follow-up round** (below). The earlier "no visible effect" was my automation clicking the wrong pixel, not an app bug. |
| #96 Analyze history card "Review again" / #95 review cards show card names | **Verified with real AI on 2026-10-01** (see `items-3-4-real-ai-verification-2026-10-01.md`): #96 PASS; #95 PASS but only lightly exercised (the model proposed no update-style items). |
| #103 genre / minor-character role / Continuity Coach false flag | **Verified with real AI on 2026-10-01** (see `items-3-4-real-ai-verification-2026-10-01.md`): genre left blank (not Fantasy), minor characters get "Supporting", Coach shows no false daytime-vs-dusk flag. Ran in the web harness, not the AppImage. |

Other unexplained observation: after the declined consent, the Bible toolbar badge showed 19 (probably local-tier review items); not investigated.


## Follow-up round (2026-10-01): #100 and #101 re-verified

Setup: AppImage rebuilt from main `a46fdbe` (sha256 `44635d52585f83128f7ebb3f961bd0ea731e223afc8d0d40f3025df8899a49f1`), throwaway `XDG_DATA_HOME`, AI = a local OpenAI-compatible **mock server** (`qa/harness/mock-openai.mjs`) via Settings → AI & Models → Custom + Base URL `http://127.0.0.1:59990/v1` and a dummy key, so the chip read "Custom key ready". No real key, no real cloud call. The mock's canned reply has bold, italic, a bullet list, a numbered list and a code fence containing HTML-like text. Real DB md5 unchanged (`6806b1a2…987b`), backup taken first.

### (a) #100 — "Use did nothing": definitive cause = automation, not the app

- Web harness (Chrome + the mock): AI ready, Use enabled, click → modal closes, History tab opens, toast "Running “…”", mock receives the request, card appears with "Done". `h100-before/after.png`.
- Real AppImage, first round: Use was enabled (full-colour purple; chip "Custom key ready") yet seemed dead. To find out why I reproduced in WebKit (`MiniBrowser`, the engine Tauri uses) against the same code and added temporary global capture listeners (not committed): clicking at the coordinate I had been using (the bottom-right corner of the button's box) delivered the click to the `ARTICLE` card (`elementsFromPoint` stack = `ARTICLE > DIV.grid > …`), so `onUse` never ran. Clicking the true centre gave `tgt=BUTTON` and `onUse → closed → running` fired. My helper printed button *centres*; I had added the size to them again and hit the card edge.
- Real AppImage, correct centre click: toast "Running “Novel to Screenplay” — the result will appear in History (right sidebar)." appears, the modal closes, History tab shows the card with a green "Done" badge, and the mock logged the `POST /v1/chat/completions`. Screenshots: `real-100-use-toast-and-history.png`.
- So #100 is **not** a bug. One genuine gap was found though: when Use *is* disabled (AI not ready, or another AI task running) the only explanation was a `title` tooltip, which never shows on a disabled (pointer-events-none) button, so a dim button looked broken. **PR #105** adds a visible `role="status"` note in the modal ("The Use buttons are off because AI isn’t ready. …" / "…another AI task is running…"). 3 tests, red first. Harness evidence: `harness-100-disabled-note.png`. This note was verified in the web harness only (not in the AppImage).

### (b) #101 — markdown in Chat and History, real window

- Before the fix, with the mock reply, the real window showed bold, italic, bullet and numbered lists correctly rendered but the triple-backtick fence as literal text (`real-101-chat-before-fence-fix.png`).
- **PR #106** adds ``` / ~~~ fenced code blocks to `MarkdownText`: React `<pre><code>` only, content literal (no markdown or HTML parsed inside), unterminated fences (streaming) still render as code, empty fences vanish, an inline triple-backtick span mid-line is not a fence. 6 tests, red first (5 failing before).
- After the fix, in the real AppImage (a46fdbe), in **both** the History card and the Chat reply: "bold claim" visibly bold, "italic aside" visibly slanted, two bullets (second contains bold), numbered list 1/2, a grey monospaced code block showing `const x = 1 < 2 && "<b>not html</b>";` literally (no bold applied, no backticks, no `js` label), then "Done.". Zoomed 4x crops: `real-101-history-zoom.png`, `real-101-history-fence-zoom.png`, `real-101-chat-zoom.png`; full windows: `real-101-history-card-with-fence.png`, `real-101-chat-with-fence.png`.

### Housekeeping

- Stale vite dev servers on ports 5176, 5177, 5181 stopped. Other long-running vite servers from older retest worktrees remain (5173, 5178–5180, 5182, 5184–5186, 5200–5202, 5210–5216); they were not on the list to remove.
- Screenshots live in `/workspace/DreamCatcher-QA/journey-fixes/` (not committed).
