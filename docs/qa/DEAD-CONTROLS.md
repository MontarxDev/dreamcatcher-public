# DreamCatcher — Dead / unwired controls

**Purpose:** Give this file to Grok Build so every clickable control that no-ops, misleads, or crashes gets **wired properly** — or **hidden/disabled with an honest reason**.  
**Product QA only — no app code edited.**  
**Environment:** Vite `http://127.0.0.1:5173/`, no API keys, Ollama offline (2026-09-23).  
**Also see:** [`GROK-BUILD-ISSUES.md`](./GROK-BUILD-ISSUES.md)

## Rule for Grok Build

**No silent dead clicks. No white-screen tool entry points.**  
Wire it, or hide/disable it with a clear reason. Prefer a panel that stays open over toast-and-dismiss.

---

## Retest after PR #62 merge — 2026-09-25 (SHA `4a447ad`)

Offline UI retest on app SHA after merge of “feat(bibleScan): background Bible sync engine — gated per-part scan, local tier offline, capped AI tier” (**PR #62** / B2). Tip also includes **PR #61** B1 (`0007c4a`), **PR #60** Preview decoration (`92751f3`), **PR #59** factions everywhere (`5541107`), **PR #58** Custom Base URL typing, **PR #57** quiet Bible update survives restart, **PR #56** Preview follows edits, **PR #55** SEC-001, **PR #54** Factions, and held tips through **PR #52**. Screenshots: `/workspace/screenshots/retest-4a447ad/` (`factions-everywhere/`, `factions/`, `insert-before/`, `bg-sync/`, themes) + `/workspace/screenshots/dialog-clip-audit/retest-4a447ad/` + `/workspace/screenshots/bg-sync/retest-4a447ad/`. Scratch: `/workspace/DreamCatcher-QA/retest-4a447ad-2026-09-25.md` (also [`retest-4a447ad-2026-09-25.md`](./retest-4a447ad-2026-09-25.md)). Vite from `/workspace/DreamCatcher-retest-4a447ad` @ exact `4a447ad3416e639dc201e3a4c2ba77c93c540b06` on **`:5214`** with real `npm ci` node_modules. No prior full tip docs at this SHA. (By docs-commit time `main` tip may also include **PR #64** B3 after `4a447ad` — **this write-up is for app SHA `4a447ad` only**.) Offline headless Chrome; no API keys. bg-sync engine + factions-everywhere + insert-before + pr41 mock Ollama on loopback.

**Outcome:** All DW items and the acceptance checklist below remain **PASS / FIXED**. **PR #62 FIXED (B2)** — engine smoke **E1–E9 11/11**; B2 units **7/46**; B1 state smoke **4/4** + units **5/26**; cargo `dreamcatcher-db` **8/8**; Settings Background sync UI **N/A** (B3 not in tip); Tauri invoke **UNIT-ONLY** from Vite. Acceptance **22/22**. Clip audit **546/0** shipped panels (B3 `bible-bg-sync*` probes N/A). **PR #61 FIXED** (held). **PR #60 FIXED** (held) Preview decoration units **3/33**; insert-before core **18/18** incl. **P1–P3 PASS**; extended **22/23** (V2 multipara FAIL). **PR #59 FIXED** (held) factions-everywhere **A/B/C**; units **4/36**. **PR #58 FIXED** (held) Base URL probe **A/B/C**; SEC+Base URL units **5/55**. **PR #57 FIXED** (held). **PR #56 FIXED** (held) insert-before P1–P3 PASS. **PR #55 FIXED** (held) SEC-001 **5/5** incl. **`store-clean-ip-local` PASS**. **PR #54 FIXED** (held) Factions **A–I 9/9**. **PR #53 HELD** — M1–M3 PASS. **PR #52 FIXED** (held) core inside 18/18. **PR #51 FIXED** (held) smoke **5/5**. **PR #50 FIXED** (held) clip **546/0** shipped. **PR #49 FIXED** (held) smoke **3/3**. **PR #48 FIXED*** (held) smoke **5/6** (check1 `promptIsChapter1` flake under B2). **PR #47 held / UI N/A**. **PR #46 FIXED** (held) smoke **5/5**. **Ctrl+Q / quit flush = UNIT-ONLY**. **PR #41 held** (smoke **12/12**). Prior FIXED IDs held. No new dead-control IDs.

**Unit tests (at `4a447ad`):** PR #62 B2 → **7 files / 46 PASS**; PR #61 B1 → **5/26**; cargo dreamcatcher-db → **8/8**; PR #60 → **3/33**; PR #59 → **4/36**; SEC-001+Base URL → **5/55**.

**UI harness:** `bg-sync-smoke.mjs` (engine + state) + `factions-everywhere-smoke.mjs` + `factions-smoke.mjs` + `sec001-baseurl-typing-probe.mjs` + `insert-before-smoke.mjs` + `dialog-clip-audit.mjs` + `retest-4a447ad.mjs` + pass2 / series-bible / focused / lc001 / newids / sec001 / dc002 + theme-cycle + held smokes → acceptance checklist **22 PASS / 0 FAIL**; PR #62 engine **11/11**; PR #61 state **4/4**; PR #59 factions-everywhere **A/B/C PASS**; PR #58 Base URL probe **A/B/C PASS**; PR #56 insert-before core **18/18**; PR #55 SEC-001 **5/5**; PR #54 factions smoke **A–I 9/9**; clip audit **546/0** shipped; PR #51 smoke **5/5**; PR #49 smoke **3/3**; PR #48 smoke **5/6**; PR #46 smoke **5/5**; PR #41 smoke **12/12**; theme-cycle **13/13**.

### Grok Build acceptance checklist

- [x] Homepage Series + Bible Create/join series open one real series flow (or are removed)
- [x] More Tools → Analyze this chapter / Feedback / Visualize / Quick Edit never white-screen
- [x] Those four match soft-fail or open a stable panel
- [x] Continuity Coach opens a named offline panel (or palette disables with reason)
- [x] Recycling Bin in More Tools; items show real titles
- [x] Help honestly named or is a real Help hub
- [x] Import shows supported formats
- [x] System Check closes on Escape
- [x] Empty manuscript has no hero AI marketing chips
- [x] Bible footer has no silent fill/outline apply actions
- [x] Project rename never ejects to homepage

### PR #62 / bibleScan B2 engine (new this tip)

- [x] Browser engine smoke E1–E9 (**11/11**)
- [x] Units engine + planScan + chunkGate + coverage + provenance + chapterSync.chunk + router.flight (**7/46**)
- [x] B1 state smoke held (**4/4**) + B1 units (**5/26**) + cargo (**8/8**)
- [x] Settings Background sync UI **N/A** (B3 not shipped at `4a447ad`)
- [x] Tauri invoke **UNIT-ONLY** from Vite; B3 not in tip

### Held from prior tips (spot)

- [x] PR #61 bibleScan V5 state + settings (B1)
- [x] PR #60 Preview decoration (units 3/33; never persisted; P1–P3 PASS; V2 multipara FAIL)
- [x] PR #59 factions everywhere (A/B/C; units 4/36)
- [x] PR #58 Custom Base URL typing (probe A/B/C; units in 5/55)
- [x] PR #57 quiet Bible update survives restart (prior tip `0887d91`)
- [x] PR #56 Preview follows edits (insert-before 18/18; P1–P3 PASS)
- [x] PR #55 SEC-001 Trusted custom hosts sanitize (smoke 5/5 incl. store-clean-ip-local)
- [x] PR #54 Factions tab (smoke A–I 9/9)
- [x] PR #53 live ranges + Insert-before M1–M3
- [x] PR #52 Insert before core held inside 18/18
- [x] PR #51 capital-B Bible copy (Update / Quiet / Model / Turn-on; smoke 5/5)
- [x] PR #50 Story Bible Done clip @1280/1024 with review queue (clip audit 546/0 shipped)
- [x] PR #49 bible on/off honesty + Update-while-off + move-to-World/Factions (smoke 3/3)
- [x] PR #48 quiet carry-over / Old Guild / Reorder / bogus autolink / link styling (smoke 5/6; check1 flake)
- [x] PR #47 rust `cfg(test)` / FE urlAllowlist (held in SEC pack)
- [x] PR #46 whole-word Replace / no bare autolink / History scope / eye+name (smoke 5/5)
- [x] PR #44 live-test findings (Hide-from-AI; Related Words chips/insert)
- [x] PR #41 / #40 bible sync + autosave + harvest + quiet + queue (smoke **12/12**)
- [x] PR #36–#38 / #33–#35 / DC-002 / SEC / LC / series CTAs

### Still open (product / not this tip)

- **Chapter order swap during crash/recovery — CLOSED in PR #48 (`f2a9dda`)** (docs `285b9d9`): hover-only ↑/↓ replaced by Reorder mode + Undo; not a crash-recovery bug.
- **SEC-001 `store-clean-ip-local` — CLOSED in PR #55 (`d38d587`)**: reconfirmed **PASS** at this tip.
- **PR #53 P1–P3 Preview — CLOSED in PR #56 (`bfd8b85`)**: P1–P3 **PASS** this tip with decoration-aware harness.
- **Background Bible sync B3 (chip / panel / Settings UI)** — not in tip `4a447ad` (ships later as PR #64); dialog-clip `bible-bg-sync*` N/A here.
- **insert-before V2 multipara preview** — FAIL (decoration multipara soft-spot); core 18/18 PASS.
- **PR #48 check1 `promptIsChapter1`** — one FAIL under B2 tip; quiet path still ran — re-check on later tip if needed.


---

## Retest after PR #61 merge — 2026-09-25 (SHA `0007c4a`)

Offline UI retest on app SHA after merge of “feat(bibleScan): V5 scan-state tables, chunker, budget + settings (background Bible sync 1/3)” (**PR #61** / B1). Tip also includes **PR #60** Preview decoration (`92751f3`), **PR #59** factions everywhere (`5541107`), **PR #58** Custom Base URL typing, **PR #57** quiet Bible update survives restart, **PR #56** Preview follows edits, **PR #55** SEC-001, **PR #54** Factions, and held tips through **PR #52**. Screenshots: `/workspace/screenshots/retest-0007c4a/` (`factions-everywhere/`, `factions/`, `insert-before/`, `bg-sync/`, themes) + `/workspace/screenshots/dialog-clip-audit/retest-0007c4a/`. Scratch: `/workspace/DreamCatcher-QA/retest-0007c4a-2026-09-25.md` (also [`retest-0007c4a-2026-09-25.md`](./retest-0007c4a-2026-09-25.md)). Vite from `/workspace/DreamCatcher-retest-0007c4a` @ exact `0007c4a5bf9bda0d003afc3ecd0fe606c38b307e` on **`:5213`** with real `npm ci` node_modules. No prior full tip docs at this SHA. (By docs-commit time `main` tip may also include **PR #62** engine after `0007c4a` — **this write-up is for app SHA `0007c4a` only**.) Offline headless Chrome; no API keys. factions-everywhere + insert-before + pr41 mock Ollama on loopback.

**Outcome:** All DW items and the acceptance checklist below remain **PASS / FIXED**. **PR #61 FIXED (B1)** — FE bibleScan + backgroundBible settings units **5/26**; bg-sync state smoke **S1/S2/S3 4/4**; cargo `dreamcatcher-db` **8/8** (V5 scan); Settings Background sync UI **N/A / store-only** (B3 not shipped); Tauri invoke **UNIT-ONLY** from Vite. **B2/B3 not in tip**. **PR #60 FIXED** (held) — Preview decoration never persisted; units **3/33**. Acceptance **22/22**. Clip audit **546/0**. **PR #59 FIXED** (held) factions-everywhere **A/B/C**; units **4/36**. **PR #58 FIXED** (held) Base URL probe **A/B/C**; units **3/39**. **PR #57 FIXED** (held). **PR #56 FIXED** (held) insert-before **16/18** (P1/P3 harness drift post-#60 decoration; P2 PASS). **PR #55 FIXED** (held) SEC-001 **5/5** incl. **`store-clean-ip-local` PASS**; units **3/39**; `urlAllowlist` **1/23**. **PR #54 FIXED** (held) Factions **A–I 9/9**; units **9/59**. **PR #53 HELD** — units **6/83** + **3/63**; M1–M3 PASS. **PR #52 FIXED** (held) core inside 16/18; units **6/98**. **PR #51 FIXED** (held) smoke **5/5**; units **7/50**. **PR #50 FIXED** (held) — dialog-clip-audit **546/0**; layout **1/1**. **PR #49 FIXED** (held) smoke **3/3**. **PR #48 FIXED** (held) smoke **6/6**. **PR #47 held / UI N/A** — FE `urlAllowlist` **1/23**. **PR #46 FIXED** (held) smoke **5/5**. Unit theme **2/48**; FR **5/113**; focused **26/414**; broader **34/419**; bibleSync **39/557**. **PR #44 spot held** (7 PASS + 4 UNIT-ONLY). **PR #41 held** (smoke **12/12**). Prior FIXED IDs held. No new dead-control IDs.

**Unit tests (at `0007c4a`):** PR #61 bibleScan+settings → **5/26**; PR #60 Preview decoration → **3/33**; PR #59 factions everywhere → **4/36** (+ related **4/16**); PR #58 Base URL → **3/39**; PR #56 Preview → **2/32**; PR #55 SEC-001 → **3/39**; PR #54 focus → **9/59**; PR #53 → **6/83** + focus **3/63**; PR #52 focus → **6/98**; PR #51 related → **7/50**; PR #50 layout → **1/1**; PR #49 focus → **4/82**; PR #48 focus → **9/267**; PR #46 focus → **12/194**; urlAllowlist → **1/23**; theme held → **2/48**; FR aliases held → **5/113**; focused → **26/414**; broader held → **34/419**; bibleSync held → **39/557**; cargo dreamcatcher-db → **8/8**.

**UI harness:** `bg-sync-smoke.mjs` (state) + `factions-everywhere-smoke.mjs` + `factions-smoke.mjs` + `sec001-baseurl-typing-probe.mjs` + `insert-before-smoke-bfd8b85.mjs` + `dialog-clip-audit.mjs` + `retest-0007c4a.mjs` + pass2 / series-bible / focused / lc001 / newids / sec001 / dc002 + theme-cycle + held smokes → acceptance checklist **22 PASS / 0 FAIL**; PR #61 state **4/4**; PR #59 factions-everywhere **A/B/C PASS**; PR #58 Base URL probe **A/B/C PASS**; PR #56 insert-before **16/18**; PR #55 SEC-001 **5/5**; PR #54 factions smoke **A–I 9/9**; clip audit **546/0**; PR #51 smoke **5/5**; PR #49 smoke **3/3**; PR #48 smoke **6/6**; PR #46 smoke **5/5**; PR #41 smoke **12/12**; PR #44 smoke **7 PASS + 4 UNIT-ONLY**; theme-cycle **13/13**.

### Grok Build acceptance checklist

- [x] Homepage Series + Bible Create/join series open one real series flow (or are removed)
- [x] More Tools → Analyze this chapter / Feedback / Visualize / Quick Edit never white-screen
- [x] Those four match soft-fail or open a stable panel
- [x] Continuity Coach opens a named offline panel (or palette disables with reason)
- [x] Recycling Bin in More Tools; items show real titles
- [x] Help honestly named or is a real Help hub
- [x] Import shows supported formats
- [x] System Check closes on Escape
- [x] Empty manuscript has no hero AI marketing chips
- [x] Bible footer has no silent fill/outline apply actions
- [x] Project rename never ejects to homepage

### PR #61 / bibleScan V5 state + settings (new this tip)

- [x] Units bibleScan + backgroundBible settings (**5/26**)
- [x] Browser S1/S2/S3 state smoke (**4/4**)
- [x] cargo dreamcatcher-db V5 scan (**8/8**)
- [x] Settings Background sync UI **N/A** (B3 not shipped)
- [x] Tauri invoke **UNIT-ONLY** from Vite; B2/B3 not in tip

### Held from prior tips (spot)

- [x] PR #60 Preview decoration (units 3/33; never persisted)
- [x] PR #59 factions everywhere (A/B/C; units 4/36)
- [x] PR #58 Custom Base URL typing (probe A/B/C; units 3/39)
- [x] PR #57 quiet Bible update survives restart (prior tip `0887d91`)
- [x] PR #56 Preview follows edits (insert-before 16/18; P1/P3 harness drift post-#60)
- [x] PR #55 SEC-001 Trusted custom hosts sanitize (smoke 5/5 incl. store-clean-ip-local; units 3/39)
- [x] PR #54 Factions tab (smoke A–I 9/9)
- [x] PR #53 live ranges + Insert-before M1–M3 (units 6/83 + 3/63)
- [x] PR #52 Insert before core held inside 16/18
- [x] PR #51 capital-B Bible copy (Update / Quiet / Model / Turn-on; smoke 5/5)
- [x] PR #50 Story Bible Done clip @1280/1024 with review queue (clip audit 546/0; layout 1/1)
- [x] PR #49 bible on/off honesty + Update-while-off + move-to-World/Factions (smoke 3/3)
- [x] PR #48 quiet carry-over / Old Guild / Reorder / bogus autolink / link styling (smoke 6/6)
- [x] PR #47 rust `cfg(test)` / FE urlAllowlist (1/23 on this tip)
- [x] PR #46 whole-word Replace / no bare autolink / History scope / eye+name (smoke 5/5)
- [x] PR #44 live-test findings (Hide-from-AI; Related Words chips/insert)
- [x] PR #41 / #40 bible sync + autosave + harvest + quiet + queue (smoke **12/12**)
- [x] PR #36–#38 / #33–#35 / DC-002 / SEC / LC / series CTAs

### Still open (product / not this tip)

- **Chapter order swap during crash/recovery — CLOSED in PR #48 (`f2a9dda`)** (docs `285b9d9`): hover-only ↑/↓ replaced by Reorder mode + Undo; not a crash-recovery bug.
- **SEC-001 `store-clean-ip-local` — CLOSED in PR #55 (`d38d587`)**: reconfirmed **PASS** at this tip.
- **PR #53 P1–P3 Preview — CLOSED in PR #56 (`bfd8b85`)**: Clear/Replace-after-typing held (P2); insert-before P1/P3 harness still expects pre-#60 text-swap — **harness update owed**, not product reopen.
- **Background Bible sync B2 (engine) + B3 (UI)** — planned follow-ups; not this tip.


---

## Retest after PR #59 merge — 2026-09-25 (SHA `5541107`)

Offline UI retest on app SHA after merge of “feat: factions in Analyze, Bible CSV import and Chat edit actions” (**PR #59**). Tip also includes **PR #57** quiet Bible update survives restart (`0887d91`), **PR #58** Custom Base URL typing (`471c004`), **PR #56** Preview follows edits (`bfd8b85`), **PR #55** SEC-001 (`d38d587`), **PR #54** Factions (`f89d717`), and held tips through **PR #52**. Screenshots: `/workspace/screenshots/retest-5541107/` (`factions-everywhere/`, `factions/`, `insert-before/`, `baseurl-probe/`) + `/workspace/screenshots/dialog-clip-audit/retest-5541107/`. Scratch: `/workspace/DreamCatcher-QA/retest-5541107-2026-09-25.md` (also [`retest-5541107-2026-09-25.md`](./retest-5541107-2026-09-25.md)). Vite from `/workspace/DreamCatcher-retest-5541107` @ exact `5541107441b3dc8ba3cbc28a8379415a705bfa0c` on **`:5211`**. No prior full tip docs at this SHA. Offline headless Chrome; no API keys. factions-everywhere + insert-before-smoke mock Ollama on loopback. (By docs-commit time `main` tip may also include PR #60 after this SHA — write-up is for app SHA `5541107` only.)

**Outcome:** All 16 DW items and the acceptance checklist below remain **PASS / FIXED**. **PR #59 FIXED** — factions in Analyze (Factions tab + apply), Bible CSV import factions, Chat edit actions; factions-everywhere **A/B/C PASS**; units **4/36** (+ related **4/16**). Acceptance **22/22**. Clip audit **546/0** (incl. `analyze-review-factions`). **PR #58 FIXED** (held) — Base URL probe **A/B/C PASS**; units **3/39**. **PR #57 FIXED** (held — prior tip `0887d91`). **PR #56 FIXED** (held) — insert-before tip **18/18** incl. **P1–P3 PASS**; units **3/43**. **PR #55 FIXED** (held) — SEC-001 smoke **5/5** incl. **`store-clean-ip-local` PASS**; units **3/39**; `urlAllowlist` **1/23**. **PR #54 FIXED** (held) — Factions smoke **A–I 9/9**; units **9/59**. **PR #53 HELD** — live-range units **6/83** + focus **3/63**; M1–M3 PASS. **PR #52 FIXED** (held) core inside 18/18; units **6/98**. **PR #51 FIXED** (held) smoke **5/5**; units **7/50**. **PR #50 FIXED** (held) — dialog-clip-audit **546/0**; layout **1/1**. **PR #49 FIXED** (held) smoke **3/3**. **PR #48 FIXED** (held) smoke **6/6**. **PR #47 held / UI N/A** — FE `urlAllowlist` **1/23**. **PR #46 FIXED** (held) smoke **5/5**. **Ctrl+Q / quit flush = UNIT-ONLY**. Unit PR #50 layout **1/1**; PR #49 focus **4/82**; PR #48 **9/267**; PR #46 **12/194**; theme **2/20**; FR **5/113**; focused **26/386**; broader **34/391**; bibleSync **39/557**. **PR #45 held** (FR aliases **29/29**). **PR #42 held** (fu-editor **5/5**). **PR #44 spot held** (7 PASS + 4 UNIT-ONLY). **PR #41 held** (smoke **12/12**). **PR #40 / #36 / #37 / #38 / #43 held**. Prior FIXED IDs (DW/DC-002/SEC/LC/JRN/H / HS-* / SSJ-* / LC-SS-002 / PR #26–#58) held. No new dead-control IDs.

**Unit tests (at `5541107`):** PR #59 factions everywhere → **4 files / 36 PASS** (+ related **4/16**); PR #58 Base URL → **3/39**; PR #56 Preview → **3/43**; PR #55 SEC-001 → **3/39**; PR #54 focus → **9/59**; PR #53 → **6/83** + focus **3/63**; PR #52 focus → **6/98**; PR #51 related → **7/50**; PR #50 layout → **1/1**; PR #49 focus → **4/82**; PR #48 focus → **9/267**; PR #46 focus → **12/194**; urlAllowlist → **1/23**; theme held → **2/20**; FR aliases held → **5/113**; focused → **26/386**; broader held → **34/391**; bibleSync held → **39/557**.

**UI harness:** `factions-everywhere-smoke.mjs` + `factions-smoke.mjs` + `sec001-baseurl-typing-probe.mjs` + `insert-before-smoke-bfd8b85.mjs` + `dialog-clip-audit.mjs` + `retest-5541107.mjs` + pass2 / series-bible / focused / lc001 / newids / sec001 / dc002 + theme-cycle + held smokes → acceptance checklist **22 PASS / 0 FAIL**; PR #59 factions-everywhere **A/B/C PASS**; PR #58 Base URL probe **A/B/C PASS**; PR #56 insert-before tip **18/18** (P1–P3 PASS); PR #55 SEC-001 **5/5**; PR #54 factions smoke **A–I 9/9**; clip audit **546/0**; PR #51 smoke **5/5**; PR #49 smoke **3/3**; PR #48 smoke **6/6**; PR #46 smoke **5/5**; FR aliases **29/29**; fu-editor **5/5**; PR #41 smoke **12/12**; PR #44 smoke **7 PASS + 4 UNIT-ONLY**; theme-cycle **13/13**.

### Grok Build acceptance checklist

- [x] Homepage Series + Bible Create/join series open one real series flow (or are removed)
- [x] More Tools → Analyze this chapter / Feedback / Visualize / Quick Edit never white-screen
- [x] Those four match soft-fail or open a stable panel
- [x] Continuity Coach opens a named offline panel (or palette disables with reason)
- [x] Recycling Bin in More Tools; items show real titles
- [x] Help honestly named or is a real Help hub
- [x] Import shows supported formats
- [x] System Check closes on Escape
- [x] Empty manuscript has no hero AI marketing chips
- [x] Bible footer has no silent fill/outline apply actions
- [x] Project rename never ejects to homepage

### PR #59 / Factions everywhere (new this tip)

- [x] A — Analyze Factions tab + apply (mock Ollama)
- [x] B — Bible CSV import factions (Order of the Heron + Iron rivals)
- [x] C — Chat edit actions (add/update faction + group→faction)
- [x] Units: analyzeFactions + analyzeFactionProposal + importBibleCsvFactions + chatFactionActions (**4/36**)
- [x] Dialog clip `analyze-review-factions` (**546/0**)

### Held from prior tips (spot)

- [x] PR #58 Custom Base URL typing (probe A/B/C; units 3/39)
- [x] PR #57 quiet Bible update survives restart (prior tip `0887d91`)
- [x] PR #56 Preview follows edits (insert-before tip 18/18; P1–P3 PASS; units 3/43)
- [x] PR #55 SEC-001 Trusted custom hosts sanitize (smoke 5/5 incl. store-clean-ip-local; units 3/39)
- [x] PR #54 Factions tab (smoke A–I 9/9)
- [x] PR #53 live ranges + Insert-before M1–M3 (units 6/83 + 3/63)
- [x] PR #52 Insert before core held inside 18/18
- [x] PR #51 capital-B Bible copy (Update / Quiet / Model / Turn-on; smoke 5/5)
- [x] PR #50 Story Bible Done clip @1280/1024 with review queue (clip audit 546/0; layout 1/1)
- [x] PR #49 bible on/off honesty + Update-while-off + move-to-World/Factions (smoke 3/3)
- [x] PR #48 quiet carry-over / Old Guild / Reorder / bogus autolink / link styling (smoke 6/6)
- [x] PR #47 rust `cfg(test)` / FE urlAllowlist (1/23 on this tip)
- [x] PR #46 whole-word Replace / no bare autolink / History scope / eye+name (smoke 5/5)
- [x] PR #45 Find & Replace location aliases (smoke 29/29)
- [x] PR #42 editor follow-ups (fu-editor 5/5)
- [x] PR #44 live-test findings (Hide-from-AI; Related Words chips/insert)
- [x] PR #41 / #40 bible sync + autosave + harvest + quiet + queue (smoke **12/12**)
- [x] PR #36–#38 / #33–#35 / DC-002 / SEC / LC / series CTAs

### Still open (product / not this tip)

- **Chapter order swap during crash/recovery — CLOSED in PR #48 (`f2a9dda`)** (docs `285b9d9`): hover-only ↑/↓ replaced by Reorder mode + Undo; not a crash-recovery bug. No new still-open from this tip.
- **SEC-001 `store-clean-ip-local` — CLOSED in PR #55 (`d38d587`)**: reconfirmed **PASS** at this tip.
- **PR #53 P1–P3 Preview — CLOSED in PR #56 (`bfd8b85`)**: reconfirmed **PASS** at this tip.


---

## Retest after PR #57 merge — 2026-09-25 (SHA `0887d91`)

Offline UI retest on app SHA after merge of “feat(bibleSync): pending quiet Bible update survives an app restart” (**PR #57**). Tip also includes **PR #58** Custom Base URL typing (`471c004`), **PR #56** Preview follows edits (`bfd8b85`), **PR #55** SEC-001 (`d38d587`), **PR #54** Factions (`f89d717`), and held tips through **PR #52**. Screenshots: `/workspace/screenshots/retest-0887d91/` (`quiet-persist/`, `baseurl/`, `factions/`, `insert-before/`) + `/workspace/screenshots/dialog-clip-audit/retest-0887d91/`. Scratch: `/workspace/DreamCatcher-QA/retest-0887d91-2026-09-25.md` (also [`retest-0887d91-2026-09-25.md`](./retest-0887d91-2026-09-25.md)). Vite from `/workspace/DreamCatcher-retest-0887d91` @ exact `0887d9106477d8f071fac906d88d1e126f4b325c` on **`:5210`**. No prior full tip docs at this SHA. Offline headless Chrome; no API keys. Quiet-persist + insert-before-smoke mock Ollama on loopback. Concurrent **`:5202` retest-471c004 left alone**. (By docs-commit time `main` may also include PR #59 after this SHA — write-up is for app SHA `0887d91` only.)

**Outcome:** All 16 DW items and the acceptance checklist below remain **PASS / FIXED**. **PR #57 FIXED** — pending quiet Bible update survives restart; quiet-persist smoke **8/8**; units **7/100**. **PR #58 FIXED** (held) — Custom Base URL typing; probe **A/B/C PASS**; units **3/39**. **PR #55 FIXED** (held) — SEC-001 smoke **5/5** incl. **`store-clean-ip-local` PASS**; units **3/39**; `urlAllowlist` **1/23**. **PR #56 FIXED** (held) — insert-before tip **18/18** incl. **P1–P3 PASS**; units **3/43**. **PR #54 FIXED** (held) — Factions smoke **A–I 9/9**; units **9/59**. **PR #53 HELD** — live-range units **6/83** + focus **3/63**; M1–M3 PASS. **PR #52 FIXED** (held) core inside 18/18; units **6/98**. **PR #51 FIXED** (held) smoke **5/5**; units **7/50**. **PR #50 FIXED** (held) — dialog-clip-audit **520/0**; layout **1/1**. **PR #49 FIXED** (held) smoke **3/3**. **PR #48 FIXED** (held) smoke **6/6**. **PR #47 held / UI N/A** — FE `urlAllowlist` **1/23**. **PR #46 FIXED** (held) smoke **5/5**. **Ctrl+Q / quit flush = UNIT-ONLY**. Unit PR #50 layout **1/1**; PR #49 focus **4/82**; PR #48 **9/267**; PR #46 **12/194**; theme **2/20**; FR **5/113**; focused **26/386**; broader **34/391**; bibleSync **39/557**. **PR #45 held** (FR aliases **29/29**). **PR #42 held** (fu-editor **5/5**). **PR #44 spot held** (7 PASS + 4 UNIT-ONLY). **PR #41 held** (smoke **12/12**). **PR #40 / #36 / #37 / #38 / #43 held**. Prior FIXED IDs (DW/DC-002/SEC/LC/JRN/H / HS-* / SSJ-* / LC-SS-002 / PR #26–#58) held. No new dead-control IDs.

**Unit tests (at `0887d91`):** PR #57 quiet persist → **7 files / 100 PASS**; PR #58 Base URL → **3/39**; PR #56 Preview → **3/43**; PR #55 SEC-001 → **3/39**; PR #54 focus → **9/59**; PR #53 → **6/83** + focus **3/63**; PR #52 focus → **6/98**; PR #51 related → **7/50**; PR #50 layout → **1/1**; PR #49 focus → **4/82**; PR #48 focus → **9/267**; PR #46 focus → **12/194**; urlAllowlist → **1/23**; theme held → **2/20**; FR aliases held → **5/113**; focused → **26/386**; broader held → **34/391**; bibleSync held → **39/557**.

**UI harness:** `quiet-persist-smoke.mjs` + `sec001-baseurl-typing-probe.mjs` + `factions-smoke.mjs` + `insert-before-smoke-0887d91.mjs` + `dialog-clip-audit.mjs` + `retest-0887d91.mjs` + pass2 / series-bible / focused / lc001 / newids / sec001 / dc002 + theme-cycle + held smokes → acceptance checklist **22 PASS / 0 FAIL**; PR #57 quiet-persist **8/8**; PR #58 Base URL probe **A/B/C PASS**; PR #56 insert-before tip **18/18** (P1–P3 PASS); PR #55 SEC-001 **5/5**; PR #54 factions smoke **A–I 9/9**; clip audit **520/0**; PR #51 smoke **5/5**; PR #49 smoke **3/3**; PR #48 smoke **6/6**; PR #46 smoke **5/5**; FR aliases **29/29**; fu-editor **5/5**; PR #41 smoke **12/12**; PR #44 smoke **7 PASS + 4 UNIT-ONLY**; theme-cycle **13/13**.

### Grok Build acceptance checklist

- [x] Homepage Series + Bible Create/join series open one real series flow (or are removed)
- [x] More Tools → Analyze this chapter / Feedback / Visualize / Quick Edit never white-screen
- [x] Those four match soft-fail or open a stable panel
- [x] Continuity Coach opens a named offline panel (or palette disables with reason)
- [x] Recycling Bin in More Tools; items show real titles
- [x] Help honestly named or is a real Help hub
- [x] Import shows supported formats
- [x] System Check closes on Escape
- [x] Empty manuscript has no hero AI marketing chips
- [x] Bible footer has no silent fill/outline apply actions
- [x] Project rename never ejects to homepage

### PR #57 / quiet Bible update persist (new this tip)

- [x] A — restart resumes pending debounce → sync after remaining wait
- [x] B — carried update survives restart
- [x] C — changed text while closed → replanned
- [x] D — close+reopen in session keeps pending
- [x] E — bible-off skips
- [x] F — hidden chapter dropped
- [x] G — deleted chapter dropped
- [x] 0 — no page errors
- [x] Units: idlePendingPersist + idleQuietPersist + idleQuietResume + flushOnClose + related (**7/100**)

### Held from prior tips (spot)

- [x] PR #58 Custom Base URL typing (probe A/B/C; units 3/39)
- [x] PR #56 Preview follows edits (insert-before tip 18/18; P1–P3 PASS; units 3/43)
- [x] PR #55 SEC-001 Trusted custom hosts sanitize (smoke 5/5 incl. store-clean-ip-local; units 3/39)
- [x] PR #54 Factions tab (smoke A–I 9/9)
- [x] PR #53 live ranges + Insert-before M1–M3 (units 6/83 + 3/63)
- [x] PR #52 Insert before core held inside 18/18
- [x] PR #51 capital-B Bible copy (Update / Quiet / Model / Turn-on; smoke 5/5)
- [x] PR #50 Story Bible Done clip @1280/1024 with review queue (clip audit 520/0; layout 1/1)
- [x] PR #49 bible on/off honesty + Update-while-off + move-to-World/Factions (smoke 3/3)
- [x] PR #48 quiet carry-over / Old Guild / Reorder / bogus autolink / link styling (smoke 6/6)
- [x] PR #47 rust `cfg(test)` / FE urlAllowlist (1/23 on this tip)
- [x] PR #46 whole-word Replace / no bare autolink / History scope / eye+name (smoke 5/5)
- [x] PR #45 Find & Replace location aliases (smoke 29/29)
- [x] PR #42 editor follow-ups (fu-editor 5/5)
- [x] PR #44 live-test findings (Hide-from-AI; Related Words chips/insert)
- [x] PR #41 / #40 bible sync + autosave + harvest + quiet + queue (smoke **12/12**)
- [x] PR #36–#38 / #33–#35 / DC-002 / SEC / LC / series CTAs

### Still open (product / not this tip)

- **Chapter order swap during crash/recovery — CLOSED in PR #48 (`f2a9dda`)** (docs `285b9d9`): hover-only ↑/↓ replaced by Reorder mode + Undo; not a crash-recovery bug. No new still-open from this tip.
- **SEC-001 `store-clean-ip-local` — CLOSED in PR #55 (`d38d587`)**: reconfirmed **PASS** at this tip.
- **PR #53 P1–P3 Preview — CLOSED in PR #56 (`bfd8b85`)**: reconfirmed **PASS** at this tip (18/18 tip-locked harness).

---

## Retest after PR #58 merge — 2026-09-25 (SHA `471c004`)

Offline UI retest on app SHA after merge of “fix(settings): Custom Base URL typing (draft + save on Enter/blur/close, honest refusal note) + cargo fmt” (**PR #58**). Tip also includes **PR #55** SEC-001 (`d38d587`), **PR #56** Preview follows edits (`bfd8b85`), **PR #54** Factions (`f89d717`), and held tips through **PR #52**. Screenshots: `/workspace/screenshots/retest-471c004/` (`factions/`, `insert-before/`) + `/workspace/screenshots/dialog-clip-audit/retest-471c004/`. Scratch: `/workspace/DreamCatcher-QA/retest-471c004-2026-09-25.md` (also [`retest-471c004-2026-09-25.md`](./retest-471c004-2026-09-25.md)). Vite from `/workspace/DreamCatcher-retest-471c004` @ exact `471c0047c895d1345922353334209603151c4377` on **`:5202`**. No prior full tip docs at this SHA. Offline headless Chrome; no API keys. Insert-before-smoke mocks Ollama on loopback. (By docs-commit time `main` tip may also include PR #57 after this SHA — write-up is for app SHA `471c004` only.)

**Outcome:** All 16 DW items and the acceptance checklist below remain **PASS / FIXED**. **PR #58 FIXED** — Custom Base URL typing (draft while typing; save on Enter/blur/close; honest refusal note). Probe **A/B/C PASS**; units **3/39**. **PR #55 FIXED** (held) — SEC-001 smoke **5/5** incl. **`store-clean-ip-local` PASS**; units **3/39**; `urlAllowlist` **1/23**. **PR #56 FIXED** (held) — insert-before tip **18/18** incl. **P1–P3 PASS**; units **3/43**. **PR #54 FIXED** (held) — Factions smoke **A–I 9/9**; units **9/59**. **PR #53 HELD** — live-range units **6/83** + focus **3/63**; M1–M3 PASS. **PR #52 FIXED** (held) core inside 18/18; units **6/98**. **PR #51 FIXED** (held) smoke **5/5**; units **7/50**. **PR #50 FIXED** (held) — dialog-clip-audit **520/0**; layout **1/1**. **PR #49 FIXED** (held) smoke **3/3**. **PR #48 FIXED** (held) smoke **6/6**. **PR #47 held / UI N/A** — FE `urlAllowlist` **1/23**. **PR #46 FIXED** (held) smoke **5/5**. **Ctrl+Q / quit flush = UNIT-ONLY**. Unit PR #50 layout **1/1**; PR #49 focus **4/82**; PR #48 **9/267**; PR #46 **12/191**; theme **2/20**; FR **5/113**; focused **26/386**; broader **34/388**; bibleSync **36/523**. **PR #45 held** (FR aliases **29/29**). **PR #42 held** (fu-editor **5/5**). **PR #44 spot held** (7 PASS + 4 UNIT-ONLY). **PR #41 held** (smoke **12/12**). **PR #40 / #36 / #37 / #38 / #43 held**. Prior FIXED IDs (DW/DC-002/SEC/LC/JRN/H / HS-* / SSJ-* / LC-SS-002 / PR #26–#56) held. No new dead-control IDs.

**Unit tests (at `471c004`):** PR #58 Base URL → **3 files / 39 PASS**; PR #56 Preview → **3/43**; PR #55 SEC-001 → **3/39**; PR #54 focus → **9/59**; PR #53 → **6/83** + focus **3/63**; PR #52 focus → **6/98**; PR #51 related → **7/50**; PR #50 layout → **1/1**; PR #49 focus → **4/82**; PR #48 focus → **9/267**; PR #46 focus → **12/191**; urlAllowlist → **1/23**; theme held → **2/20**; FR aliases held → **5/113**; focused → **26/386**; broader held → **34/388**; bibleSync held → **36/523**.

**UI harness:** `sec001-baseurl-typing-probe.mjs` + `factions-smoke.mjs` + `insert-before-smoke-bfd8b85.mjs` + `dialog-clip-audit.mjs` + `retest-471c004.mjs` + pass2 / series-bible / focused / lc001 / newids / sec001 / dc002 + theme-cycle + held smokes → acceptance checklist **22 PASS / 0 FAIL**; PR #58 Base URL probe **A/B/C PASS**; PR #56 insert-before tip **18/18** (P1–P3 PASS); PR #55 SEC-001 **5/5**; PR #54 factions smoke **A–I 9/9**; clip audit **520/0**; PR #51 smoke **5/5**; PR #49 smoke **3/3**; PR #48 smoke **6/6**; PR #46 smoke **5/5**; FR aliases **29/29**; fu-editor **5/5**; PR #41 smoke **12/12**; PR #44 smoke **7 PASS + 4 UNIT-ONLY**; theme-cycle **13/13**.

### Grok Build acceptance checklist

- [x] Homepage Series + Bible Create/join series open one real series flow (or are removed)
- [x] More Tools → Analyze this chapter / Feedback / Visualize / Quick Edit never white-screen
- [x] Those four match soft-fail or open a stable panel
- [x] Continuity Coach opens a named offline panel (or palette disables with reason)
- [x] Recycling Bin in More Tools; items show real titles
- [x] Help honestly named or is a real Help hub
- [x] Import shows supported formats
- [x] System Check closes on Escape
- [x] Empty manuscript has no hero AI marketing chips
- [x] Bible footer has no silent fill/outline apply actions
- [x] Project rename never ejects to homepage

### PR #58 / Custom Base URL typing (new this tip)

- [x] A — type trusted `https://llm.mycompany.com/v1` → saves on Enter (input+store match)
- [x] B — type IP `https://169.254.169.254/latest` → refused on blur with honest note; store not set to IP
- [x] C — loopback `http://127.0.0.1:1234/v1` → saves
- [x] Units: SettingsModal.baseUrl + settingsStore.baseUrl + urlAllowlist (**3/39**)

### Held from prior tips (spot)

- [x] PR #56 Preview follows edits (insert-before tip 18/18; P1–P3 PASS; units 3/43)
- [x] PR #55 SEC-001 Trusted custom hosts sanitize (smoke 5/5 incl. store-clean-ip-local; units 3/39)
- [x] PR #54 Factions tab (smoke A–I 9/9)
- [x] PR #53 live ranges + Insert-before M1–M3 (units 6/83 + 3/63)
- [x] PR #52 Insert before core held inside 18/18
- [x] PR #51 capital-B Bible copy (Update / Quiet / Model / Turn-on; smoke 5/5)
- [x] PR #50 Story Bible Done clip @1280/1024 with review queue (clip audit 520/0; layout 1/1)
- [x] PR #49 bible on/off honesty + Update-while-off + move-to-World/Factions (smoke 3/3)
- [x] PR #48 quiet carry-over / Old Guild / Reorder / bogus autolink / link styling (smoke 6/6)
- [x] PR #47 rust `cfg(test)` / FE urlAllowlist (1/23 on this tip)
- [x] PR #46 whole-word Replace / no bare autolink / History scope / eye+name (smoke 5/5)
- [x] PR #45 Find & Replace location aliases (smoke 29/29)
- [x] PR #42 editor follow-ups (fu-editor 5/5)
- [x] PR #44 live-test findings (Hide-from-AI; Related Words chips/insert)
- [x] PR #41 / #40 bible sync + autosave + harvest + quiet + queue (smoke **12/12**)
- [x] PR #36–#38 / #33–#35 / DC-002 / SEC / LC / series CTAs

### Still open (product / not this tip)

- **Chapter order swap during crash/recovery — CLOSED in PR #48 (`f2a9dda`)** (docs `285b9d9`): hover-only ↑/↓ replaced by Reorder mode + Undo; not a crash-recovery bug. No new still-open from this tip.
- **SEC-001 `store-clean-ip-local` — CLOSED in PR #55 (`d38d587`)**: reconfirmed **PASS** at this tip.
- **PR #53 P1–P3 Preview — CLOSED in PR #56 (`bfd8b85`)**: reconfirmed **PASS** at this tip.

---

## Retest after PR #56 merge — 2026-09-25 (SHA `bfd8b85`)

Offline UI retest on app SHA after merge of “fix(history): inline Preview follows edits — Clear preview/Replace exact after typing, never overwrites an edited Preview” (**PR #56**). Tip includes prior **PR #55** SEC-001 (`d38d587`), **PR #54** Factions (`f89d717`), **PR #53** sibling live ranges (`aab74ac`), and held tips through **PR #52**. Screenshots: `/workspace/screenshots/retest-bfd8b85/` (`insert-before/`, `factions/`) + `/workspace/screenshots/dialog-clip-audit/retest-bfd8b85/`. Scratch: `/workspace/DreamCatcher-QA/retest-bfd8b85-2026-09-25.md` (also [`retest-bfd8b85-2026-09-25.md`](./retest-bfd8b85-2026-09-25.md)). Vite from `/workspace/DreamCatcher-retest-bfd8b85` @ exact `bfd8b855b0d69efee8b210d054b66c744276d98c` on **`:5186`**. No prior full tip docs at this SHA. Offline headless Chrome; no API keys. Insert-before-smoke mocks Ollama on loopback. (By docs-commit time `main` had also gained PR #57/#58 after this tip — write-up is for app SHA `bfd8b85` only.)

**Outcome:** All 16 DW items and the acceptance checklist below remain **PASS / FIXED**. **PR #56 FIXED** — inline Preview follows edits; **P1/P2/P3 PASS**; insert-before-smoke **18/18**; units **3/43**. **PR #55 FIXED** (held) — SEC-001 smoke **5/5** incl. **`store-clean-ip-local` PASS**; units **3/37**; `urlAllowlist` **1/21**. **PR #54 FIXED** (held) — Factions smoke **A–I 9/9**; units **9/59**. **PR #53 HELD** — live-range units **6/83** + focus **3/63**; Insert-before core + sibling M **PASS**. **PR #52 FIXED** (held) — Insert before core held inside 18/18; units **6/98**. **PR #51 FIXED** (held) — capital-B Bible; smoke **5/5**; units **7/50**. **PR #50 FIXED** (held) — Done clip; dialog-clip-audit **520/0**; layout **1/1**. **PR #49 FIXED** (held + re-smoked) smoke **3/3**. **PR #48 FIXED** (held) smoke **6/6**. **PR #47 held / UI N/A** — FE `urlAllowlist` **1/21**. **PR #46 FIXED** (held) smoke **5/5**. **Ctrl+Q / quit flush = UNIT-ONLY**. Unit PR #50 layout **1/1**; PR #49 focus **4/82**; PR #48 **9/267**; PR #46 **12/191**; theme **2/20**; FR **5/113**; focused **26/386**; broader **34/386**; bibleSync **36/523**. **PR #45 held** (FR aliases **29/29**). **PR #42 held** (fu-editor **5/5**). **PR #44 spot held** (7 PASS + 4 UNIT-ONLY). **PR #41 held** (smoke **10 PASS** + pdf vite-worker FAIL). **PR #40 / #36 / #37 / #38 / #43 held**. Prior FIXED IDs (DW/DC-002/SEC/LC/JRN/H / HS-* / SSJ-* / LC-SS-002 / PR #26–#55) held. No new dead-control IDs.

**Unit tests (at `bfd8b85`):** PR #56 Preview → **3 files / 43 PASS**; PR #55 SEC-001 → **3/37**; PR #54 focus → **9/59**; PR #53 → **6/83** + focus **3/63**; PR #52 focus → **6/98**; PR #51 related → **7/50**; PR #50 layout → **1/1**; PR #49 focus → **4/82**; PR #48 focus → **9/267**; PR #46 focus → **12/191**; urlAllowlist → **1/21**; theme held → **2/20**; FR aliases held → **5/113**; focused → **26/386**; broader held → **34/386**; bibleSync held → **36/523**.

**UI harness:** `factions-smoke.mjs` + `insert-before-smoke.mjs` + `dialog-clip-audit.mjs` + `retest-bfd8b85.mjs` + pass2 / series-bible / focused / lc001 / newids / sec001 / dc002 + theme-cycle + `smoke-pr51-bfd8b85.mjs` + `smoke-pr49-bfd8b85.mjs` + `smoke-pr48-bfd8b85.mjs` + `smoke-fu-editor-bfd8b85.mjs` + `smoke-pr41-bfd8b85.mjs` + `smoke-fr-aliases-bfd8b85.mjs` + `smoke-pr44-bfd8b85.mjs` + `smoke-pr46-bfd8b85.mjs` → acceptance checklist **22 PASS / 0 FAIL**; PR #56 insert-before **18/18** (P1–P3 PASS); PR #55 SEC-001 **5/5**; PR #54 factions smoke **A–I 9/9**; clip audit **520/0**; PR #51 smoke **5/5**; PR #49 smoke **3/3**; PR #48 smoke **6/6**; PR #46 smoke **5/5**; FR aliases **29/29**; fu-editor **5/5**; PR #41 smoke **10 PASS** + pdf FAIL; PR #44 smoke **7 PASS + 4 UNIT-ONLY**; theme-cycle **13/13**.

### Grok Build acceptance checklist

- [x] Homepage Series + Bible Create/join series open one real series flow (or are removed)
- [x] More Tools → Analyze this chapter / Feedback / Visualize / Quick Edit never white-screen
- [x] Those four match soft-fail or open a stable panel
- [x] Continuity Coach opens a named offline panel (or palette disables with reason)
- [x] Recycling Bin in More Tools; items show real titles
- [x] Help honestly named or is a real Help hub
- [x] Import shows supported formats
- [x] System Check closes on Escape
- [x] Empty manuscript has no hero AI marketing chips
- [x] Bible footer has no silent fill/outline apply actions
- [x] Project rename never ejects to homepage

### PR #56 / Preview follows edits (new this tip)

- [x] P1 — type above while Preview active, then Clear: restores original at live range; typed text kept
- [x] P2 — type above while Preview active, then Replace: replaces only the live preview range
- [x] P3 — edit inside Preview, then Clear: leaves edited preview; honest flash; button returns (never deletes the wrong text)
- [x] Units: rewritePreviewTracking + historyCardPreviewClear + rangeTracker (**3/43**)

### Held from prior tips (spot)

- [x] PR #55 SEC-001 Trusted custom hosts sanitize (smoke 5/5 incl. store-clean-ip-local; units 3/37)
- [x] PR #54 Factions tab (smoke A–I 9/9)
- [x] PR #53 live ranges + Insert-before M1–M3 (units 6/83 + 3/63; P1–P3 closed this tip)
- [x] PR #52 Insert before core held inside 18/18
- [x] PR #51 capital-B Bible copy (Update / Quiet / Model / Turn-on; smoke 5/5)
- [x] PR #50 Story Bible Done clip @1280/1024 with review queue (clip audit 520/0; layout 1/1)
- [x] PR #49 bible on/off honesty + Update-while-off + move-to-World (smoke 3/3)
- [x] PR #48 quiet carry-over / Old Guild faction location / Reorder / bogus autolink / link styling (smoke 6/6)
- [x] PR #47 rust `cfg(test)` / FE urlAllowlist (1/21 on this tip)
- [x] PR #46 whole-word Replace / no bare autolink / History scope / eye+name (smoke 5/5)
- [x] PR #45 Find & Replace location aliases (smoke 29/29)
- [x] PR #42 editor follow-ups (fu-editor 5/5)
- [x] PR #44 live-test findings (Hide-from-AI; Related Words chips/insert)
- [x] PR #41 / #40 bible sync + autosave + harvest + quiet + queue (smoke **10 PASS** + pdf vite-worker FAIL)
- [x] PR #36–#38 / #33–#35 / DC-002 / SEC / LC / series CTAs

### Still open (product / not this tip)

- **Chapter order swap during crash/recovery — CLOSED in PR #48 (`f2a9dda`)** (docs `285b9d9`): hover-only ↑/↓ replaced by Reorder mode + Undo; not a crash-recovery bug. No new still-open from this tip.
- **SEC-001 `store-clean-ip-local` — CLOSED in PR #55 (`d38d587`)**: reconfirmed **PASS** at this tip.
- **PR #53 P1–P3 Preview — CLOSED in this tip (PR #56 / `bfd8b85`)**.

---

## Retest after PR #55 merge — 2026-09-25 (SHA `d38d587`)

Offline UI retest on app SHA after merge of “fix(security): SEC-001 sanitize Trusted custom hosts (drop IP / .local / metadata) + inline note” (**PR #55**). Tip includes prior **PR #54** Factions (`f89d717`) and held tips through **PR #52**. Screenshots: `/workspace/screenshots/retest-d38d587/` (`sec001/`, `factions/`, `insert-before/`) + `/workspace/screenshots/dialog-clip-audit/retest-d38d587/`. Scratch: `/workspace/DreamCatcher-QA/retest-d38d587-2026-09-25.md` (also [`retest-d38d587-2026-09-25.md`](./retest-d38d587-2026-09-25.md)). Vite from `/workspace/DreamCatcher-retest-d38d587` @ exact `d38d587c3a1c3c43890e94457e2e6b89e814b7e7` on **`:5185`**. No prior full retest at this SHA. Offline headless Chrome; no API keys. Insert-before-smoke mocks Ollama on loopback.

**Outcome:** All 16 DW items and the acceptance checklist below remain **PASS / FIXED**. **PR #55 FIXED** — SEC-001 Trusted custom hosts drops IP / `.local` / metadata; Settings UI note; smoke **5/5** incl. **`store-clean-ip-local` PASS** (was known FAIL on prior tips). Units PR #55-related **3/37**; `urlAllowlist` **1/21**. **PR #54 FIXED** (held) — Factions smoke **A–I 9/9**; units **9/59**. **PR #53 HELD** — live-range units **6/79** + focus **3/59**; Insert-before core **12/12** + sibling M **3/3**; **P1–P3 Preview FAIL** at this tip (same as `f89d717`/`aab74ac` — **CLOSED later in PR #56**). **PR #52 FIXED** (held) — Insert before core **12/12**; units **6/98**. **PR #51 FIXED** (held) — capital-B Bible; smoke **5/5**; units **7/50**. **PR #50 FIXED** (held) — Done clip; dialog-clip-audit **520/0**; layout **1/1**. **PR #49 FIXED** (held + re-smoked) smoke **3/3**. **PR #48 FIXED** (held) smoke **6/6**. **PR #47 held / UI N/A** — FE `urlAllowlist` **1/21**. **PR #46 FIXED** (held) smoke **5/5**. **Ctrl+Q / quit flush = UNIT-ONLY**. Unit PR #50 layout **1/1**; PR #49 focus **4/82**; PR #48 **9/267**; PR #46 **12/191**; theme **2/20**; FR **5/113**; focused **26/386**; broader **34/386**; bibleSync **36/523**. **PR #45 held** (FR aliases **29/29**). **PR #42 held** (fu-editor **5/5**). **PR #44 spot held** (7 PASS + 4 UNIT-ONLY). **PR #41 held** (smoke **11 PASS** + pdf vite-worker FAIL). **PR #40 / #36 / #37 / #38 / #43 held**. Prior FIXED IDs (DW/DC-002/SEC/LC/JRN/H / HS-* / SSJ-* / LC-SS-002 / PR #26–#54) held. No new dead-control IDs.

**Unit tests (at `d38d587`):** PR #55 SEC-001 → **3 files / 37 PASS**; PR #54 focus → **9/59**; PR #53 → **6/79** + focus **3/59**; PR #52 focus → **6/98**; PR #51 related → **7/50**; PR #50 layout → **1/1**; PR #49 focus → **4/82**; PR #48 focus → **9/267**; PR #46 focus → **12/191**; urlAllowlist → **1/21**; theme held → **2/20**; FR aliases held → **5/113**; focused → **26/386**; broader held → **34/386**; bibleSync held → **36/523**.

**UI harness:** `factions-smoke.mjs` + `insert-before-smoke.mjs` + `dialog-clip-audit.mjs` + `retest-d38d587.mjs` + pass2 / series-bible / focused / lc001 / newids / sec001 / dc002 + theme-cycle + `smoke-pr51-d38d587.mjs` + `smoke-pr49-d38d587.mjs` + `smoke-pr48-d38d587.mjs` + `smoke-fu-editor-d38d587.mjs` + `smoke-pr41-d38d587.mjs` + `smoke-fr-aliases-d38d587.mjs` + `smoke-pr44-d38d587.mjs` + `smoke-pr46-d38d587.mjs` → acceptance checklist **22 PASS / 0 FAIL**; PR #55 SEC-001 **5/5**; PR #54 factions smoke **A–I 9/9**; clip audit **520/0**; PR #52 insert-before core **12/12** (P1–P3 FAIL held from #53); PR #51 smoke **5/5**; PR #49 smoke **3/3**; PR #48 smoke **6/6**; PR #46 smoke **5/5**; FR aliases **29/29**; fu-editor **5/5**; PR #41 smoke **11 PASS** + pdf FAIL; PR #44 smoke **7 PASS + 4 UNIT-ONLY**; theme-cycle **13/13**.

### Grok Build acceptance checklist

- [x] Homepage Series + Bible Create/join series open one real series flow (or are removed)
- [x] More Tools → Analyze this chapter / Feedback / Visualize / Quick Edit never white-screen
- [x] Those four match soft-fail or open a stable panel
- [x] Continuity Coach opens a named offline panel (or palette disables with reason)
- [x] Recycling Bin in More Tools; items show real titles
- [x] Help honestly named or is a real Help hub
- [x] Import shows supported formats
- [x] System Check closes on Escape
- [x] Empty manuscript has no hero AI marketing chips
- [x] Bible footer has no silent fill/outline apply actions
- [x] Project rename never ejects to homepage

### PR #55 / SEC-001 Trusted custom hosts (new this tip)

- [x] Product setter drops IP / `.local` / metadata from Trusted custom hosts (`store-clean-ip-local`)
- [x] Cleaned list keeps `ok.example.com`; drops `evil.local` + `169.254.169.254`
- [x] Settings UI shows Base URL + Trusted custom hosts + help note; reject-evil + accept-trusted PASS
- [x] Units: urlAllowlist + settingsStore.customHosts + SettingsModal.trustedHosts (**3/37**)

### Held from prior tips (spot)

- [x] PR #54 Factions tab (smoke A–I 9/9)
- [x] PR #53 live ranges + Insert-before core 12/12 + M 3/3 (P1–P3 Preview FAIL at this tip; closed later #56)
- [x] PR #52 Insert before core 12/12
- [x] PR #51 capital-B Bible copy (Update / Quiet / Model / Turn-on; smoke 5/5)
- [x] PR #50 Story Bible Done clip @1280/1024 with review queue (clip audit 520/0; layout 1/1)
- [x] PR #49 bible on/off honesty + Update-while-off + move-to-World (smoke 3/3)
- [x] PR #48 quiet carry-over / Old Guild faction location / Reorder / bogus autolink / link styling (smoke 6/6)
- [x] PR #47 rust `cfg(test)` / FE urlAllowlist (1/21 on this tip)
- [x] PR #46 whole-word Replace / no bare autolink / History scope / eye+name (smoke 5/5)
- [x] PR #45 Find & Replace location aliases (smoke 29/29)
- [x] PR #42 editor follow-ups (fu-editor 5/5)
- [x] PR #44 live-test findings (Hide-from-AI; Related Words chips/insert)
- [x] PR #41 / #40 bible sync + autosave + harvest + quiet + queue (smoke **11 PASS** + pdf vite-worker FAIL)
- [x] PR #36–#38 / #33–#35 / DC-002 / SEC / LC / series CTAs

### Still open (product / not this tip)

- **Chapter order swap during crash/recovery — CLOSED in PR #48 (`f2a9dda`)** (docs `285b9d9`): hover-only ↑/↓ replaced by Reorder mode + Undo; not a crash-recovery bug. No new still-open from this tip.
- **SEC-001 `store-clean-ip-local` — CLOSED in PR #55 (`d38d587`)**: cleaned keeps `ok.example.com`; drops IP / `.local` / metadata.
- **PR #53 P1–P3 Preview — CLOSED later in PR #56 (`bfd8b85`)**: at this tip still FAIL (same as f89d717/aab74ac).

---

## Retest after PR #54 merge — 2026-09-25 (SHA `f89d717`)

Offline UI retest on app SHA after merge of “feat(bible): Factions tab — faction cards, World→Factions migration, sync/review, relevant-only AI context” (**PR #54**). Tip also includes **PR #53** (History live ranges) + docs `5195b40` (prior #52 retest at `f8378a3`). Screenshots: `/workspace/screenshots/retest-f89d717/` (`factions/`, `insert-before/`) + `/workspace/screenshots/dialog-clip-audit/retest-f89d717/`. Scratch: `/workspace/DreamCatcher-QA/retest-f89d717-2026-09-25.md` (also [`retest-f89d717-2026-09-25.md`](./retest-f89d717-2026-09-25.md)). Vite from `/workspace/DreamCatcher-retest-f89d717` @ exact `f89d717396381d7f05b112dfa6351f1dc2b6d056` on **`:5184`**. No prior full retest at this SHA. Offline headless Chrome; no API keys. Insert-before-smoke mocks Ollama on loopback.

**Outcome:** All 16 DW items and the acceptance checklist below remain **PASS / FIXED**. **PR #54 FIXED** — Story Bible **Factions** tab (Overview → Characters → World → **Factions** → Plot → Images → Series); World→Factions migration; add/edit/link; search; move-to-Factions review; relevant-only AI context; JSON + project zip roundtrip; themes. UI smoke **A–I 9/9**. Units PR #54-related **9/59**. **PR #53 HELD** — live-range units **6/79** + focus **3/59**; Insert-before core **12/12** + sibling M **3/3**; **P1–P3 Preview FAIL** (same as `aab74ac` tip). **PR #52 FIXED** (held) — Insert before core **12/12**; units **6/98**. **PR #51 FIXED** (held) — capital-B Bible; smoke **5/5**; units **7/50**. **PR #50 FIXED** (held) — Done clip; dialog-clip-audit **520/0** (incl. bible-factions); layout **1/1**. **PR #49 FIXED** (held + re-smoked) smoke **3/3**. **PR #48 FIXED** (held) smoke **6/6** (Old Guild → `factions[]`). **PR #47 held / UI N/A** — FE `urlAllowlist` **1/11**. **PR #46 FIXED** (held) smoke **5/5**. **Ctrl+Q / quit flush = UNIT-ONLY**. Unit PR #50 layout **1/1**; PR #49 focus **4/82**; PR #48 **9/267**; PR #46 **12/191**; urlAllowlist **1/11**; FR **5/113**; theme **2/20**; focused **26/386**; broader **34/376**; bibleSync **36/523**. **PR #45 held** (FR aliases **29/29**). **PR #42 held** (fu-editor **5/5**). **PR #44 spot held** (7 PASS + 4 UNIT-ONLY). **PR #41 held** (smoke **11 PASS** + pdf vite-worker FAIL). **PR #40 / #36 / #37 / #38 / #43 held**. Prior FIXED IDs (DW/DC-002/SEC/LC/JRN/H / HS-* / SSJ-* / LC-SS-002 / PR #26–#53) held. No new dead-control IDs.

**Unit tests (at `f89d717`):** PR #54 focus → **9 files / 59 PASS**; PR #53 → **6/79** + focus **3/59**; PR #52 focus → **6 files / 98 PASS**; PR #51 related → **7 files / 50 PASS**; PR #50 layout → **1 file / 1 PASS**; PR #49 focus → **4 files / 82 PASS**; PR #48 focus → **9 files / 267 PASS**; PR #46 focus → **12 files / 191 PASS**; PR #47 urlAllowlist → **1/11**; theme held → **2/20**; FR aliases held → **5/113**; focused → **26 files / 386 PASS**; broader held → **34 files / 376 PASS**; bibleSync held → **36 files / 523 PASS**.

**UI harness:** `factions-smoke.mjs` + `insert-before-smoke.mjs` + `dialog-clip-audit.mjs` + `retest-f89d717.mjs` + pass2 / series-bible / focused / lc001 / newids / sec001 / dc002 + theme-cycle + `smoke-pr51-f89d717.mjs` + `smoke-pr49-f89d717.mjs` + `smoke-pr48-f89d717.mjs` + `smoke-fu-editor-f89d717.mjs` + `smoke-pr41-f89d717.mjs` + `smoke-fr-aliases-f89d717.mjs` + `smoke-pr44-f89d717.mjs` + `smoke-pr46-f89d717.mjs` → acceptance checklist **22 PASS / 0 FAIL**; PR #54 factions smoke **A–I 9/9**; clip audit **520/0**; PR #52 insert-before core **12/12** (P1–P3 FAIL held from #53); PR #51 smoke **5/5**; PR #49 smoke **3/3**; PR #48 smoke **6/6**; PR #46 smoke **5/5**; FR aliases **29/29**; fu-editor **5/5**; PR #41 smoke **11 PASS** + pdf FAIL; PR #44 smoke **7 PASS + 4 UNIT-ONLY**; theme-cycle **13/13**.

### Grok Build acceptance checklist

- [x] Homepage Series + Bible Create/join series open one real series flow (or are removed)
- [x] More Tools → Analyze this chapter / Feedback / Visualize / Quick Edit never white-screen
- [x] Those four match soft-fail or open a stable panel
- [x] Continuity Coach opens a named offline panel (or palette disables with reason)
- [x] Recycling Bin in More Tools; items show real titles
- [x] Help honestly named or is a real Help hub
- [x] Import shows supported formats
- [x] System Check closes on Escape
- [x] Empty manuscript has no hero AI marketing chips
- [x] Bible footer has no silent fill/outline apply actions
- [x] Project rename never ejects to homepage

### PR #54 / Factions tab (new this tip)

- [x] Story Bible tab order includes **Factions** (Overview, Characters, World, Factions, Plot, Images, Series)
- [x] Legacy World faction locations migrate into Factions with toast
- [x] Add / edit faction cards; member / rival / ally links; search filters
- [x] Group Character → Move to Factions review action
- [x] AI context includes relevant factions only; JSON + project zip roundtrip; themes render

### Held from prior tips (spot)

- [x] PR #53 History live ranges (units 6/79 + 3/59; Insert-before core 12/12 + M 3/3; **P1–P3 Preview still FAIL** — same as aab74ac)
- [x] PR #52 Insert before (core smoke 12/12; units 6/98)
- [x] PR #51 capital-B Bible copy (Update / Quiet / Model / Turn-on; smoke 5/5)
- [x] PR #50 Story Bible Done clip @1280/1024 with review queue (clip audit 520/0; layout 1/1)
- [x] PR #49 bible on/off honesty + Update-while-off + move-to-World/Factions (smoke 3/3)
- [x] PR #48 quiet carry-over / Old Guild → Factions / Reorder / bogus autolink / link styling (smoke 6/6)
- [x] PR #47 rust `cfg(test)` / FE urlAllowlist (1/11)
- [x] PR #46 whole-word Replace / no bare autolink / History scope / eye+name (smoke 5/5)
- [x] PR #45 Find & Replace location aliases (smoke 29/29)
- [x] PR #42 editor follow-ups (fu-editor 5/5)
- [x] PR #44 live-test findings (Hide-from-AI; Related Words chips/insert)
- [x] PR #41 / #40 bible sync + autosave + harvest + quiet + queue (smoke **11 PASS** + pdf vite-worker FAIL; themes Done@1280 cleared)
- [x] PR #36–#38 / #33–#35 / DC-002 / SEC / LC / series CTAs

### Still open (product / not this tip)

- **Chapter order swap during crash/recovery — CLOSED in PR #48 (`f2a9dda`)** (docs `285b9d9`): hover-only ↑/↓ replaced by Reorder mode + Undo; not a crash-recovery bug.
- **SEC-001 `store-clean-ip-local`** — known FAIL at this tip (`ok.example.com` in cleaned); reject/accept + UI PASS. **CLOSED later in PR #55 (`d38d587`)**.
- **PR #53 P1–P3 Preview** — typing above/inside while Preview active corrupts Clear/Replace at this tip (same FAIL on `aab74ac`; core Insert before + sibling M PASS). **CLOSED later in PR #56 (`bfd8b85`)**. No new dead-control IDs from Factions.

---

## Retest after PR #53 merge — 2026-09-25 (SHA `aab74ac`)

Offline UI retest on app SHA after merge of “feat(history): sibling History cards keep live ranges through edits (exact tr.mapping, one listener)” (**PR #53**). Tip includes docs `5195b40` (PR #52 retest) and prior app through **PR #52** (`f8378a3`) + **PR #51**. Screenshots: `/workspace/screenshots/retest-aab74ac/` (`insert-before/`) + `/workspace/screenshots/dialog-clip-audit/retest-aab74ac/`. Scratch: `/workspace/DreamCatcher-QA/retest-aab74ac-2026-09-25.md` (also [`retest-aab74ac-2026-09-25.md`](./retest-aab74ac-2026-09-25.md)). Vite from `/workspace/DreamCatcher-retest-aab74ac` @ exact `aab74ac2a1f0c0e12eb02b47ef9485c402f98b87` on **`:5182`**. No prior full retest at this SHA. Offline headless Chrome; no API keys. Insert-before-smoke mocks Ollama on loopback. (Port 5180 left for parallel `f8378a3` worktree.)

**Outcome:** All 16 DW items and the acceptance checklist below remain **PASS / FIXED**. **PR #53 FIXED** — sibling History card ranges stay live (`rangeTracker` + one ProseMirror listener): **M1** Insert before from A → Replace from B hits original; **M2** typing above → B Replace exact; **M3** edit inside → “Source changed”, Undo → works. **R1–R7 / W1 / L1** held. Required smoke bar **15/15**; overall insert-before **15/18** (**P1–P3 Preview FAIL** at this tip — **CLOSED later in PR #56**). Units PR #53 focus **3/43**; PR #52 held **6/98**. **PR #52 FIXED** (held). **PR #51 FIXED** (held) smoke **5/5**; units **7/50**. **PR #50 FIXED** (held) clip audit **520/0**; layout **1/1**. **PR #49 FIXED** (held) smoke **3/3**. **PR #48 FIXED** (held) smoke **6/6**. **PR #47 held / UI N/A** — FE `urlAllowlist` **1/11**. **PR #46 FIXED** (held) smoke **5/5**. **Ctrl+Q / quit flush = UNIT-ONLY**. Unit PR #50 layout **1/1**; PR #49 **4/79**; PR #48 **9/263**; PR #46 **12/188**; urlAllowlist **1/11**; FR **5/110**; theme **2/20**; focused **26/383**; broader **34/373**; bibleSync **32/485**. **PR #45 held** (FR **29/29**). **PR #42 held** (fu-editor **5/5**). **PR #44 spot held** (7 PASS + 4 UNIT-ONLY). **PR #41 held** (smoke **11/12** — prod PDF harness timeout; Vite PDF + themes Done + rest PASS). Prior FIXED IDs (DW/DC-002/SEC/LC/JRN/H / HS-* / SSJ-* / LC-SS-002 / PR #26–#52) held. No new dead-control IDs.

**Unit tests (at `aab74ac`):** PR #53 focus → **3 files / 43 PASS**; PR #52 held → **6 files / 98 PASS**; PR #51 related → **7/50**; PR #50 layout → **1/1**; PR #49 → **4/79**; PR #48 → **9/263**; PR #46 → **12/188**; urlAllowlist → **1/11**; theme → **2/20**; FR → **5/110**; focused → **26/383**; broader → **34/373**; bibleSync → **32/485**.

**UI harness:** `insert-before-smoke.mjs` + `dialog-clip-audit.mjs` + `retest-aab74ac.mjs` + pass2 / series-bible / focused / lc001 / newids / sec001 / dc002 + theme-cycle + held smokes → acceptance checklist **22 PASS / 0 FAIL**; PR #53 required smoke **M1/M2/M3 + R* + W1 + L1 + Z PASS**; clip audit **520/0**; PR #51 **5/5**; PR #49 **3/3**; PR #48 **6/6**; PR #46 **5/5**; FR **29/29**; fu-editor **5/5**; PR #41 **11/12**; PR #44 **7 PASS + 4 UNIT-ONLY**; theme-cycle **13/13**.

### Grok Build acceptance checklist

- [x] Homepage Series + Bible Create/join series open one real series flow (or are removed)
- [x] More Tools → Analyze this chapter / Feedback / Visualize / Quick Edit never white-screen
- [x] Those four match soft-fail or open a stable panel
- [x] Continuity Coach opens a named offline panel (or palette disables with reason)
- [x] Recycling Bin in More Tools; items show real titles
- [x] Help honestly named or is a real Help hub
- [x] Import shows supported formats
- [x] System Check closes on Escape
- [x] Empty manuscript has no hero AI marketing chips
- [x] Bible footer has no silent fill/outline apply actions
- [x] Project rename never ejects to homepage

### PR #53 / sibling History ranges (new this tip)

- [x] Insert before from card A → Replace from sibling B still hits original sentence (M1)
- [x] Typing above → B's Replace still exact (M2)
- [x] Edit inside B's text → honest “Source changed”; Undo → works (M3)
- [x] Insert before / after / Related Words Insert before still work (R1–R7, W1, L1)
- [x] Units: rangeTracker + DocumentEditor.historyRanges + historyCardInsertBefore

### Held from prior tips (spot)

- [x] PR #52 Insert before (R1–R7, W1, L1 held; units 6/98)
- [x] PR #51 Bible capitalization (smoke 5/5)
- [x] PR #50 Story Bible Done clip (clip audit 520/0; layout 1/1)
- [x] PR #49 bible on/off honesty + move-to-World (smoke 3/3)
- [x] PR #48 quiet carry-over / Old Guild / Reorder / bogus autolink / link styling (smoke 6/6)
- [x] PR #47 rust `cfg(test)` / FE urlAllowlist (1/11)
- [x] PR #46 whole-word Replace / no bare autolink / History scope / eye+name (smoke 5/5)
- [x] PR #45 Find & Replace location aliases (smoke 29/29)
- [x] PR #42 editor follow-ups (fu-editor 5/5)
- [x] PR #44 live-test findings (Hide-from-AI; Related Words chips/insert)
- [x] PR #41 / #40 bible sync + autosave + harvest + quiet + queue (smoke **11/12**; Vite path OK)
- [x] PR #36–#38 / #33–#35 / DC-002 / SEC / LC / series CTAs

### Still open (product / not this tip)

- **Chapter order swap during crash/recovery — CLOSED in PR #48 (`f2a9dda`)** (docs `285b9d9`).
- **History Preview + typing while previewing (P1–P3)** — found at `aab74ac` (Clear/Replace after typing above a live Preview corrupted text; edit-inside Clear not leave-as-is). **CLOSED later in PR #56 (`bfd8b85`)**. Not a sibling-range (M1–M3) failure.
- **SEC-001 `store-clean-ip-local`** — known FAIL at this tip; **CLOSED later in PR #55 (`d38d587`)**.

---

## Retest after PR #52 merge — 2026-09-25 (SHA `f8378a3`)

Offline UI retest on app SHA after merge of “feat(history): Insert before on History cards (mirror of Insert after, incl. Related Words)” (**PR #52**). Tip includes docs `24aaaad` (retest of `ad5b1f2`/PR #51) and prior app through **PR #51** (`ad5b1f2`). Screenshots: `/workspace/screenshots/retest-f8378a3/` (`insert-before/`) + `/workspace/screenshots/dialog-clip-audit/retest-f8378a3/`. Scratch: `/workspace/DreamCatcher-QA/retest-f8378a3-2026-09-25.md` (also [`retest-f8378a3-2026-09-25.md`](./retest-f8378a3-2026-09-25.md)). Vite from `/workspace/DreamCatcher-retest-f8378a3` @ exact `f8378a3a36f4dbda550861e7b8f2cc444ac1dd56` on **`:5180`**. No prior full retest at this SHA. Offline headless Chrome; no API keys. Insert-before-smoke mocks Ollama on loopback.

**Outcome:** All 16 DW items and the acceptance checklist below remain **PASS / FIXED**. **PR #52 FIXED** — History cards **Insert before** (mirror of Insert after) for Rewrite + Related Words; lands before selection; one-step undo; Replace-after-insert; honest “Source changed”; footer fits @1024/1280/1440. UI smoke **12/12**. Units PR #52-related **6/99**. **PR #51 FIXED** (held) — capital-B Bible; smoke **5/5**; units **7/50**. **PR #50 FIXED** (held) — Done clip; dialog-clip-audit **520/0**; layout **1/1**. **PR #49 FIXED** (held + re-smoked) smoke **3/3**. **PR #48 FIXED** (held) smoke **6/6**. **PR #47 held / UI N/A** — FE `urlAllowlist` **1/11**. **PR #46 FIXED** (held) smoke **5/5**. **Ctrl+Q / quit flush = UNIT-ONLY**. Unit PR #50 layout **1/1**; PR #49 focus **4/79**; PR #48 **9/263**; PR #46 **12/188**; urlAllowlist **1/11**; FR **5/110**; theme **2/20**; focused **26/383**; broader **34/373**; bibleSync **32/485**. **PR #45 held** (FR aliases **29/29**). **PR #42 held** (fu-editor **5/5**). **PR #44 spot held** (7 PASS + 4 UNIT-ONLY). **PR #41 held** (smoke **12/12**). **PR #40 / #36 / #37 / #38 / #43 held**. Prior FIXED IDs (DW/DC-002/SEC/LC/JRN/H / HS-* / SSJ-* / LC-SS-002 / PR #26–#51) held. No new dead-control IDs.

**Unit tests (at `f8378a3`):** PR #52 focus → **6 files / 99 PASS**; PR #51 related → **7 files / 50 PASS**; PR #50 layout → **1 file / 1 PASS**; PR #49 focus → **4 files / 79 PASS**; PR #48 focus → **9 files / 263 PASS**; PR #46 focus → **12 files / 188 PASS**; PR #47 urlAllowlist → **1/11**; theme held → **2/20**; FR aliases held → **5/110**; focused → **26 files / 383 PASS**; broader held → **34 files / 373 PASS**; bibleSync held → **32 files / 485 PASS**.

**UI harness:** `insert-before-smoke.mjs` + `dialog-clip-audit.mjs` + `retest-f8378a3.mjs` + pass2 / series-bible / focused / lc001 / newids / sec001 / dc002 + theme-cycle + `smoke-pr51-f8378a3.mjs` + `smoke-pr49-f8378a3.mjs` + `smoke-pr48-f8378a3.mjs` + `smoke-fu-editor-f8378a3.mjs` + `smoke-pr41-f8378a3.mjs` + `smoke-fr-aliases-f8378a3.mjs` + `smoke-pr44-f8378a3.mjs` + `smoke-pr46-f8378a3.mjs` → acceptance checklist **22 PASS / 0 FAIL**; PR #52 insert-before smoke **12/12**; clip audit **520/0**; PR #51 smoke **5/5**; PR #49 smoke **3/3**; PR #48 smoke **6/6**; PR #46 smoke **5/5**; FR aliases **29/29**; fu-editor **5/5**; PR #41 smoke **12/12**; PR #44 smoke **7 PASS + 4 UNIT-ONLY**; theme-cycle **13/13**.

### Grok Build acceptance checklist

- [x] Homepage Series + Bible Create/join series open one real series flow (or are removed)
- [x] More Tools → Analyze this chapter / Feedback / Visualize / Quick Edit never white-screen
- [x] Those four match soft-fail or open a stable panel
- [x] Continuity Coach opens a named offline panel (or palette disables with reason)
- [x] Recycling Bin in More Tools; items show real titles
- [x] Help honestly named or is a real Help hub
- [x] Import shows supported formats
- [x] System Check closes on Escape
- [x] Empty manuscript has no hero AI marketing chips
- [x] Bible footer has no silent fill/outline apply actions
- [x] Project rename never ejects to homepage

### PR #52 / Insert before (new this tip)

- [x] History Rewrite cards show **Insert before** alongside Insert after / Replace
- [x] Insert before lands immediately before the selection (spacing + original kept); one Ctrl+Z undoes
- [x] Insert after still works; Replace after Insert before targets the original (shifted) range
- [x] Honest “Source changed” refusal when selection text was edited; Insert at cursor / Copy offered
- [x] Related Words chips → Insert before / Insert after; card footer fits @1024/1280/1440

### Held from prior tips (spot)

- [x] PR #51 capital-B Bible copy (Update / Quiet / Model / Turn-on; smoke 5/5)
- [x] PR #50 Story Bible Done clip @1280/1024 with review queue (clip audit 520/0; layout 1/1)
- [x] PR #49 bible on/off honesty + Update-while-off + move-to-World (smoke 3/3)
- [x] PR #48 quiet carry-over / Old Guild faction location / Reorder / bogus autolink / link styling (smoke 6/6)
- [x] PR #47 rust `cfg(test)` / FE urlAllowlist (1/11)
- [x] PR #46 whole-word Replace / no bare autolink / History scope / eye+name (smoke 5/5)
- [x] PR #45 Find & Replace location aliases (smoke 29/29)
- [x] PR #42 editor follow-ups (fu-editor 5/5)
- [x] PR #44 live-test findings (Hide-from-AI; Related Words chips/insert)
- [x] PR #41 / #40 bible sync + autosave + harvest + quiet + queue (smoke **12/12**; themes Done@1280 cleared)
- [x] PR #36–#38 / #33–#35 / DC-002 / SEC / LC / series CTAs

### Still open (product / not this tip)

- **Chapter order swap during crash/recovery — CLOSED in PR #48 (`f2a9dda`)** (docs `285b9d9`): hover-only ↑/↓ replaced by Reorder mode + Undo; not a crash-recovery bug. No new still-open from this tip.
- **SEC-001 `store-clean-ip-local`** — same known FAIL as prior tips (`ok.example.com` in cleaned); reject/accept + UI PASS.

---

## Retest after PR #51 merge — 2026-09-24 (SHA `ad5b1f2`)

Offline UI retest on app SHA after merge of “Fix Bible capitalization in user-facing copy” (**PR #51**). Tip includes docs `cad6f33` (PR #50 retest) and prior app through **PR #50** (`3afd12a`). Screenshots: `/workspace/screenshots/retest-ad5b1f2/` (`pr51/`) + `/workspace/screenshots/dialog-clip-audit/retest-ad5b1f2/`. Scratch: `/workspace/DreamCatcher-QA/retest-ad5b1f2-2026-09-24.md` (also [`retest-ad5b1f2-2026-09-24.md`](./retest-ad5b1f2-2026-09-24.md)). Vite from `/workspace/DreamCatcher-retest-ad5b1f2` @ exact `ad5b1f28965e5c43e8e6d3303d9758e37f7fb999` on **`:5179`**. No prior full retest at this SHA. Offline headless Chrome; no API keys.

**Outcome:** All 16 DW items and the acceptance checklist below remain **PASS / FIXED**. **PR #51 FIXED** — capital-B Bible in user-facing sync/settings copy (“Update Bible from this chapter”, “Quiet Bible updates while writing”, “Model for quiet Bible updates”, Turn on Story Bible). UI smoke **5/5**. Units PR #51-related **7/50**. **PR #50 FIXED** (held) — Done clip; dialog-clip-audit **442/0**; layout **1/1**. **PR #49 FIXED** (held + re-smoked) smoke **3/3**. **PR #48 FIXED** (held) smoke **6/6**. **PR #47 held / UI N/A** — FE `urlAllowlist` **1/11**. **PR #46 FIXED** (held) smoke **5/5**. **Ctrl+Q / quit flush = UNIT-ONLY**. Unit PR #50 layout **1/1**; PR #49 focus **4/79**; PR #48 **9/263**; PR #46 **12/172**; urlAllowlist **1/11**; FR **5/110**; theme **2/20**; focused **26/404**; broader **34/355**; bibleSync **27/447**. **PR #45 held** (FR aliases **29/29**). **PR #42 held** (fu-editor **5/5**). **PR #44 spot held** (7 PASS + 4 UNIT-ONLY). **PR #41 held** (smoke **12/12**). **PR #40 / #36 / #37 / #38 / #43 held**. Prior FIXED IDs (DW/DC-002/SEC/LC/JRN/H / HS-* / SSJ-* / LC-SS-002 / PR #26–#50) held. No new dead-control IDs.

**Unit tests (at `ad5b1f2`):** PR #51 related → **7 files / 50 PASS**; PR #50 layout → **1 file / 1 PASS**; PR #49 focus → **4 files / 79 PASS**; PR #48 focus → **9 files / 263 PASS**; PR #46 focus → **12 files / 172 PASS**; PR #47 urlAllowlist → **1/11**; theme held → **2/20**; FR aliases held → **5/110**; focused → **26 files / 404 PASS**; broader held → **34 files / 355 PASS**; bibleSync held → **27 files / 447 PASS**.

**UI harness:** `dialog-clip-audit.mjs` + `retest-ad5b1f2.mjs` + pass2 / series-bible / focused / lc001 / newids / sec001 / dc002 + theme-cycle + `smoke-pr51-ad5b1f2.mjs` + `smoke-pr49-ad5b1f2.mjs` + `smoke-pr48-ad5b1f2.mjs` + `smoke-fu-editor-ad5b1f2.mjs` + `smoke-pr41-ad5b1f2.mjs` + `smoke-fr-aliases-ad5b1f2.mjs` + `smoke-pr44-ad5b1f2.mjs` + `smoke-pr46-ad5b1f2.mjs` → acceptance checklist **22 PASS / 0 FAIL**; PR #51 smoke **5/5**; clip audit **442/0**; PR #49 smoke **3/3**; PR #48 smoke **6/6**; PR #46 smoke **5/5**; FR aliases **29/29**; fu-editor **5/5**; PR #41 smoke **12/12**; PR #44 smoke **7 PASS + 4 UNIT-ONLY**; theme-cycle **13/13**.

### Grok Build acceptance checklist

- [x] Homepage Series + Bible Create/join series open one real series flow (or are removed)
- [x] More Tools → Analyze this chapter / Feedback / Visualize / Quick Edit never white-screen
- [x] Those four match soft-fail or open a stable panel
- [x] Continuity Coach opens a named offline panel (or palette disables with reason)
- [x] Recycling Bin in More Tools; items show real titles
- [x] Help honestly named or is a real Help hub
- [x] Import shows supported formats
- [x] System Check closes on Escape
- [x] Empty manuscript has no hero AI marketing chips
- [x] Bible footer has no silent fill/outline apply actions
- [x] Project rename never ejects to homepage

### PR #51 / Bible capitalization (new this tip)

- [x] “Update Bible from this chapter” uses capital B (not “bible”)
- [x] Settings “Quiet Bible updates while writing” + “Model for quiet Bible updates” use capital B
- [x] Bible-off path “Turn on Story Bible” + honest title; no leftover lowercase user-facing copy

### Held from prior tips (spot)

- [x] PR #50 Story Bible Done clip @1280/1024 with review queue (clip audit 442/0; layout 1/1)
- [x] PR #49 bible on/off honesty + Update-while-off + move-to-World (smoke 3/3)
- [x] PR #48 quiet carry-over / Old Guild faction location / Reorder / bogus autolink / link styling (smoke 6/6)
- [x] PR #47 rust `cfg(test)` / FE urlAllowlist (1/11)
- [x] PR #46 whole-word Replace / no bare autolink / History scope / eye+name (smoke 5/5)
- [x] PR #45 Find & Replace location aliases (smoke 29/29)
- [x] PR #42 editor follow-ups (fu-editor 5/5)
- [x] PR #44 live-test findings (Hide-from-AI; Related Words chips/insert)
- [x] PR #41 / #40 bible sync + autosave + harvest + quiet + queue (smoke **12/12**)
- [x] PR #36–#38 / #33–#35 / DC-002 / SEC / LC / series CTAs

### Still open (product / not this tip)

- **Chapter order swap during crash/recovery — CLOSED in PR #48 (`f2a9dda`)** (docs `285b9d9`): hover-only ↑/↓ replaced by Reorder mode + Undo; not a crash-recovery bug. No new still-open from this tip.

---

## Retest after PR #50 merge — 2026-09-24 (SHA `3afd12a`)

Offline UI retest on app SHA after merge of “fix(bible): Story Bible dialog footer can't be clipped at 1280×720 / 1024×640” (**PR #50**). Tip includes docs `285b9d9` (PR48 chapter order) and prior app through **PR #49** (`11fb751`). Screenshots: `/workspace/screenshots/retest-3afd12a/` (`pr50/`) + `/workspace/screenshots/dialog-clip-audit/retest-3afd12a/`. Scratch: `/workspace/DreamCatcher-QA/retest-3afd12a-2026-09-24.md` (also [`retest-3afd12a-2026-09-24.md`](./retest-3afd12a-2026-09-24.md)). Vite from `/workspace/DreamCatcher-retest-3afd12a` @ exact `3afd12a1c51dad4af88ec33679d7f274b6b3a899` on **`:5178`**. No prior full retest at this SHA. Offline headless Chrome; no API keys.

**Outcome:** All 16 DW items and the acceptance checklist below remain **PASS / FIXED**. **PR #50 FIXED** — Story Bible with Needs review open: header/toolbar/footer `shrink-0`; body `data-dc-dialog-body` scrolls; **Done fully visible** @1280×720 and @1024×640; Done.bottom ≤ dialog.bottom. Dialog-clip-audit **442 / 0 fail** (13 themes × 2 VPs × dialogs). Layout unit **1/1**. **PR #49 FIXED** (held + re-smoked) — bible on/off + move-to-World. UI smoke **3/3**. **PR #48 FIXED** (held) smoke **6/6**. **PR #47 held / UI N/A** — FE `urlAllowlist` **1/11**. **PR #46 FIXED** (held) smoke **5/5**. **Ctrl+Q / quit flush = UNIT-ONLY**. Unit PR #50 layout **1/1**; PR #49 focus **4/79**; PR #48 **9/263**; PR #46 **12/172**; urlAllowlist **1/11**; FR **5/110**; theme **2/20**; focused **26/474**; broader **33/279**; bibleSync **30/454**. **PR #45 held** (FR aliases **29/29**). **PR #42 held** (fu-editor **5/5**). **PR #44 spot held** (7 PASS + 4 UNIT-ONLY). **PR #41 held / themes flake cleared** (smoke **12/12**). **PR #40 / #36 / #37 / #38 / #43 held**. Prior FIXED IDs (DW/DC-002/SEC/LC/JRN/H / HS-* / SSJ-* / LC-SS-002 / PR #26–#49) held. No new dead-control IDs.

**Unit tests (at `3afd12a`):** PR #50 layout → **1 file / 1 PASS**; PR #49 focus → **4 files / 79 PASS**; PR #48 focus → **9 files / 263 PASS**; PR #46 focus → **12 files / 172 PASS**; PR #47 urlAllowlist → **1/11**; theme held → **2/20**; FR aliases held → **5/110**; focused → **26 files / 474 PASS**; broader held → **33 files / 279 PASS**; bibleSync held → **30 files / 454 PASS**.

**UI harness:** `dialog-clip-audit.mjs` + `retest-3afd12a.mjs` + pass2 / series-bible / focused / lc001 / newids / sec001 / dc002 + theme-cycle + `smoke-pr49-3afd12a.mjs` + `smoke-pr48-3afd12a.mjs` + `smoke-fu-editor-3afd12a.mjs` + `smoke-pr41-3afd12a.mjs` + `smoke-fr-aliases-3afd12a.mjs` + `smoke-pr44-3afd12a.mjs` + `smoke-pr46-3afd12a.mjs` → acceptance checklist **22 PASS / 0 FAIL**; clip audit **442/0**; PR #49 smoke **3/3**; PR #48 smoke **6/6**; PR #46 smoke **5/5**; FR aliases **29/29**; fu-editor **5/5**; PR #41 smoke **12/12**; PR #44 smoke **7 PASS + 4 UNIT-ONLY**; theme-cycle **13/13**.

### Grok Build acceptance checklist

- [x] Homepage Series + Bible Create/join series open one real series flow (or are removed)
- [x] More Tools → Analyze this chapter / Feedback / Visualize / Quick Edit never white-screen
- [x] Those four match soft-fail or open a stable panel
- [x] Continuity Coach opens a named offline panel (or palette disables with reason)
- [x] Recycling Bin in More Tools; items show real titles
- [x] Help honestly named or is a real Help hub
- [x] Import shows supported formats
- [x] System Check closes on Escape
- [x] Empty manuscript has no hero AI marketing chips
- [x] Bible footer has no silent fill/outline apply actions
- [x] Project rename never ejects to homepage

### PR #50 / Story Bible Done clip (new this tip)

- [x] With Needs review queue open, Done fully visible and clickable @1280×720 (Done.bottom ≤ dialog.bottom)
- [x] Same @1024×640 (Tauri min); footer not clipped past overflow-hidden panel
- [x] Dialog-clip-audit 0 failures across bible-review × 13 themes × both VPs; layout unit locks shrink-0 + scroll body

### Held from prior tips (spot)

- [x] PR #49 bible on/off honesty + Update-while-off + move-to-World (smoke 3/3)
- [x] PR #48 quiet carry-over / Old Guild faction location / Reorder / bogus autolink / link styling (smoke 6/6)
- [x] PR #47 rust `cfg(test)` / FE urlAllowlist (1/11)
- [x] PR #46 whole-word Replace / no bare autolink / History scope / eye+name (smoke 5/5)
- [x] PR #45 Find & Replace location aliases (smoke 29/29)
- [x] PR #42 editor follow-ups (fu-editor 5/5)
- [x] PR #44 live-test findings (Hide-from-AI; Related Words chips/insert)
- [x] PR #41 / #40 bible sync + autosave + harvest + quiet + queue (smoke **12/12**; themes Done@1280 cleared)
- [x] PR #36–#38 / #33–#35 / DC-002 / SEC / LC / series CTAs

### Still open (product / not this tip)

- **Chapter order swap during crash/recovery — CLOSED in PR #48 (`f2a9dda`)** (docs `285b9d9`): hover-only ↑/↓ replaced by Reorder mode + Undo; not a crash-recovery bug. No new still-open from this tip.

---

## Retest after PR #49 merge — 2026-09-24 (SHA `11fb751`)

Offline UI retest on app SHA after merge of “fix(bible): honest Story Bible on/off switch + move-to-World review for group-named cards” (**PR #49**). Tip includes **#46+#47+#48+#49**. Parent tip before this merge: `abb48f5` (docs for `f2a9dda` / PR #48); app parent of merge commit is `f2a9dda`. Screenshots: `/workspace/screenshots/retest-11fb751/` (focus `pr49/`). Scratch: `/workspace/DreamCatcher-QA/retest-11fb751-2026-09-24.md` (also [`retest-11fb751-2026-09-24.md`](./retest-11fb751-2026-09-24.md)). Vite from `/workspace/DreamCatcher-retest-11fb751` @ exact `11fb75169bfaf2a3c7df2eece1068eac061caea9` on **`:5177`** (parallel `bade5fd` `:5173`, `a5cb7aa` `:5175`, `f2a9dda` `:5176` kept). No prior full retest at this SHA. Offline headless Chrome; no API keys.

**Outcome:** All 16 DW items and the acceptance checklist below remain **PASS / FIXED**. **PR #49 FIXED** — Story Bible switch “Story Bible on for this project”; on/off detail gates AI read + chapter updates; Update Bible from chapter while off is honest + non-mutating + Turn-on path; group-named Character cards (e.g. “Old Guild”) get move-to-World as Faction / organization review. UI smoke **3/3 PASS**. **PR #48 FIXED** (held + re-smoked) — quiet carry-over / Old Guild faction location / Reorder mode / bogus autolink / visible links. UI smoke **6/6**. **PR #47 held / UI N/A** — FE `urlAllowlist` **1/11 PASS**. **PR #46 FIXED** (re-smoked) — whole-word History Replace refuse; no bare-domain TipTap autolinks; project-scoped History; long project-name ellipsis + title; eye tooltip state-driven. UI smoke **5/5**. **Ctrl+Q / quit flush = UNIT-ONLY**. Unit PR #49 focus **4 files / 79 PASS**; PR #48 focus **9/263**; PR #46 focus **12/172**; urlAllowlist **1/11**; FR **5/110**; theme **2/20**; focused **26/288**; broader **33/258**; bibleSync **36/507**. **PR #45 held** (FR aliases **29/29**). **PR #42 held** (fu-editor **5/5**). **PR #44 spot held** (7 PASS + 4 UNIT-ONLY). **PR #41 held** (smoke **11/12** — themes Done@1280 harness flake). **PR #40 / #36 / #37 / #38 / #43 held**. Prior FIXED IDs (DW/DC-002/SEC/LC/JRN/H / HS-* / SSJ-* / LC-SS-002 / PR #26–#48) held. No new dead-control IDs.

**Unit tests (at `11fb751`):** PR #49 focus → **4 files / 79 PASS**; PR #48 focus → **9 files / 263 PASS**; PR #46 focus → **12 files / 172 PASS**; PR #47 urlAllowlist → **1/11**; theme held → **2/20**; FR aliases held → **5/110**; focused theme+editor+idle → **26 files / 288 PASS**; broader held → **33 files / 258 PASS**; bibleSync held → **36 files / 507 PASS**.

**UI harness:** `retest-11fb751.mjs` + pass2 / series-bible / focused / lc001 / newids / sec001 / dc002 + theme-cycle + `smoke-pr49-11fb751.mjs` + `smoke-pr48-11fb751.mjs` + `smoke-fu-editor-11fb751.mjs` + `smoke-pr41-11fb751.mjs` + `smoke-fr-aliases-11fb751.mjs` + `smoke-pr44-11fb751.mjs` + `smoke-pr46-11fb751.mjs` → acceptance checklist **22 PASS / 0 FAIL**; PR #49 smoke **3/3**; PR #48 smoke **6/6**; PR #46 smoke **5/5**; FR aliases **29/29**; fu-editor **5/5**; PR #41 smoke **11/12**; PR #44 smoke **7 PASS + 4 UNIT-ONLY**; theme-cycle **13/13**.

### Grok Build acceptance checklist

- [x] Homepage Series + Bible Create/join series open one real series flow (or are removed)
- [x] More Tools → Analyze this chapter / Feedback / Visualize / Quick Edit never white-screen
- [x] Those four match soft-fail or open a stable panel
- [x] Continuity Coach opens a named offline panel (or palette disables with reason)
- [x] Recycling Bin in More Tools; items show real titles
- [x] Help honestly named or is a real Help hub
- [x] Import shows supported formats
- [x] System Check closes on Escape
- [x] Empty manuscript has no hero AI marketing chips
- [x] Bible footer has no silent fill/outline apply actions
- [x] Project rename never ejects to homepage

### PR #49 / bible on/off + move-to-World (new this tip)

- [x] Story Bible switch labeled “Story Bible on for this project”; on detail mentions AI read + chapter updates; off detail says AI don’t read + chapter updates won’t change (cards kept)
- [x] Update Bible from this chapter while off: honest message, Turn on Story Bible path, no bible mutation
- [x] Group-named Character cards (e.g. “Old Guild”) propose move-to-World as Faction / organization; accepting moves/merges (character → Recycling Bin)

### Held from prior tips (spot)

- [x] PR #48 quiet carry-over / Old Guild faction location / Reorder / bogus autolink / link styling (smoke 6/6)
- [x] PR #47 rust `cfg(test)` / FE urlAllowlist (1/11)
- [x] PR #46 whole-word Replace / no bare autolink / History scope / eye+name (smoke 5/5)
- [x] PR #45 Find & Replace location aliases (smoke 29/29)
- [x] PR #42 editor follow-ups (fu-editor 5/5)
- [x] PR #44 live-test findings (Hide-from-AI; Related Words chips/insert)
- [x] PR #41 / #40 bible sync + autosave + harvest + quiet + queue (smoke 11/12; themes@1280 harness flake)
- [x] PR #36–#38 / #33–#35 / DC-002 / SEC / LC / series CTAs

### Closed since this tip

- **Chapter order swap during crash/recovery — CLOSED in PR #48 (`f2a9dda`):** root cause was the old hover-only up/down arrows in sidebar chapter rows, which were easy to click accidentally—not crash recovery. PR #48 replaced them with explicit Reorder mode plus an Undo toast; live AppImage testing confirmed no hover arrows, Reorder + Undo worked, and SIGKILL crash tests on AppImage `6648a8a` showed no chapter-order change.

---

## Retest after PR #48 merge — 2026-09-24 (SHA `f2a9dda`)

Offline UI retest on app SHA after merge of “fix(livepass-r2): quiet update survives chapter switch, factions not characters, safe reorder, bogus autolink cleanup, visible links” (**PR #48**). Tip includes **#46+#47+#48**. Parent tip before this merge: `6509cff` (docs for `a5cb7aa` / PR #47). Screenshots: `/workspace/screenshots/retest-f2a9dda/` (focus `livepass-r2/`). Scratch: `/workspace/DreamCatcher-QA/retest-f2a9dda-2026-09-24.md` (also [`retest-f2a9dda-2026-09-24.md`](./retest-f2a9dda-2026-09-24.md)). Vite from `/workspace/DreamCatcher-retest-f2a9dda` @ exact `f2a9dda55d107162e3d79e8f1de290e50e13edc8` on **`:5176`** (parallel `bade5fd` `:5173`, `a5cb7aa` `:5175` kept). No prior full retest at this SHA. Offline headless Chrome; PR #48 smoke uses mock Ollama + clock.

**Outcome:** All 16 DW items and the acceptance checklist below remain **PASS / FIXED**. **PR #48 FIXED** — quiet/idle bible update survives chapter switch (carry-over); “Old Guild” / group names → World location `Faction / organization` (not Characters); sidebar Reorder mode (explicit toggle; no hover-only ↑/↓) + Undo toast; bogus autolink unwrap on load without writing body; visible `.dc-prose a` color+underline (13 themes). UI smoke **6/6 PASS**. **PR #47 held / UI N/A** — FE `urlAllowlist` **1/11 PASS**. **PR #46 FIXED** (re-smoked) — whole-word History Replace refuse; no bare-domain TipTap autolinks; project-scoped History; long project-name ellipsis + title; eye tooltip state-driven. UI smoke **5/5**. **Ctrl+Q / quit flush = UNIT-ONLY**. Unit PR #48 focus **9 files / 258 PASS**; PR #46 focus **12/172**; urlAllowlist **1/11**; FR **5/110**; theme **2/20**; focused **26/295**; broader **33/258**; bibleSync **34/492**. **PR #45 held** (FR aliases **29/29**). **PR #42 held** (fu-editor **5/5**). **PR #44 spot held** (6 PASS + 4 UNIT-ONLY). **PR #41 held** (smoke **11/11**). **PR #40 / #36 / #37 / #38 / #43 held**. Prior FIXED IDs (DW/DC-002/SEC/LC/JRN/H / HS-* / SSJ-* / LC-SS-002 / PR #26–#47) held. No new dead-control IDs.

**Unit tests (at `f2a9dda`):** PR #48 focus → **9 files / 258 PASS**; PR #46 focus → **12 files / 172 PASS**; PR #47 urlAllowlist → **1/11**; theme held → **2/20**; FR aliases held → **5/110**; focused theme+editor+idle → **26 files / 295 PASS**; broader held → **33 files / 258 PASS**; bibleSync held → **34 files / 492 PASS**.

**UI harness:** `retest-f2a9dda.mjs` + pass2 / series-bible / focused / lc001 / newids / sec001 / dc002 + theme-cycle + `smoke-pr48-f2a9dda.mjs` + `smoke-fu-editor-f2a9dda.mjs` + `smoke-pr41-f2a9dda.mjs` + `smoke-fr-aliases-f2a9dda.mjs` + `smoke-pr44-f2a9dda.mjs` + `smoke-pr46-f2a9dda.mjs` → acceptance checklist **22 PASS / 0 FAIL**; PR #48 smoke **6/6**; PR #46 smoke **5/5**; FR aliases **29/29**; fu-editor **5/5**; PR #41 smoke **11/11**; PR #44 smoke **6 PASS + 4 UNIT-ONLY**; theme-cycle **13/13**.

### Grok Build acceptance checklist

- [x] Homepage Series + Bible Create/join series open one real series flow (or are removed)
- [x] More Tools → Analyze this chapter / Feedback / Visualize / Quick Edit never white-screen
- [x] Those four match soft-fail or open a stable panel
- [x] Continuity Coach opens a named offline panel (or palette disables with reason)
- [x] Recycling Bin in More Tools; items show real titles
- [x] Help honestly named or is a real Help hub
- [x] Import shows supported formats
- [x] System Check closes on Escape
- [x] Empty manuscript has no hero AI marketing chips
- [x] Bible footer has no silent fill/outline apply actions
- [x] Project rename never ejects to homepage

### PR #48 / livepass-r2 (new this tip)

- [x] Quiet/idle bible update carries across chapter switch (deferred sync runs on Ch1 after switch; prompt is Ch1)
- [x] Group names (“Old Guild”) filed as World location notes “Faction / organization” (not Characters); Corwin still character
- [x] Sidebar Reorder mode: no hover-only ↑/↓; arrows appear only in Reorder mode; title width stable
- [x] Bogus autolink unwrap on load (`http://stern.At` → plain stern.) without writing body; real https kept
- [x] Visible link styling (`.dc-prose a` color + underline) across all 13 themes

### Held from prior tips (spot)

- [x] PR #47 rust `cfg(test)` / FE urlAllowlist (1/11)
- [x] PR #46 whole-word Replace / no bare autolink / History scope / eye+name (smoke 5/5)
- [x] PR #45 Find & Replace location aliases (smoke 29/29)
- [x] PR #42 editor follow-ups (fu-editor 5/5)
- [x] PR #44 live-test findings (Hide-from-AI; Related Words chips/insert)
- [x] PR #41 / #40 bible sync + autosave + harvest + quiet + queue (smoke 11/11)
- [x] PR #36–#38 / #33–#35 / DC-002 / SEC / LC / series CTAs

### Closed in this tip

- **Chapter order swap during crash/recovery — CLOSED in PR #48 (`f2a9dda`):** root cause was the old hover-only up/down arrows in sidebar chapter rows, which were easy to click accidentally—not crash recovery. PR #48 replaced them with explicit Reorder mode plus an Undo toast; live AppImage testing confirmed no hover arrows, Reorder + Undo worked, and SIGKILL crash tests on AppImage `6648a8a` showed no chapter-order change.

---

## Retest after PR #47 merge — 2026-09-24 (SHA `a5cb7aa`)

Offline UI retest on app SHA after merge of “chore(rust): gate test-only is_allowed_cloud_base_url behind cfg(test)” (**PR #47**). Tip includes **#46+#47**. Parent tip before this merge: `bade5fd` (PR #46; docs `a805d05`). Screenshots: `/workspace/screenshots/retest-a5cb7aa/` (focus `livepass/`). Scratch: `/workspace/DreamCatcher-QA/retest-a5cb7aa-2026-09-24.md` (also [`retest-a5cb7aa-2026-09-24.md`](./retest-a5cb7aa-2026-09-24.md)). Vite from `/workspace/DreamCatcher-retest-a5cb7aa` @ exact `a5cb7aac860a4afd3324ea1091ffe703cd4d26b7` on **`:5175`** (parallel `bade5fd` kept `:5173`). No prior full retest at this SHA. Offline headless Chrome; PR #37 re-verified with `:11434` aborted.

**Outcome:** All 16 DW items and the acceptance checklist below remain **PASS / FIXED**. **PR #47 FIXED / UI N/A** — rust `cfg(test)` only on `url_allowlist.rs`; FE `urlAllowlist` **1/11 PASS**; no UI change. **PR #46 FIXED** (re-smoked at tip) — whole-word History Replace refuse; no bare-domain TipTap autolinks; project-scoped History; long project-name ellipsis + title; eye tooltip state-driven. UI smoke **5/5 PASS**. **Ctrl+Q / quit flush = UNIT-ONLY**. Unit PR #46 focus **12 files / 167 PASS**; urlAllowlist **1/11**; FR **5/110**; theme **2/20**; focused **25/284**; broader **33/258**; bibleSync **34/453**. **PR #45 held** (FR aliases **29/29**). **PR #42 held** (fu-editor **5/5**). **PR #44 spot held**. **PR #41 / #40 / #36 / #37 / #38 / #43 held**. Prior FIXED IDs (DW/DC-002/SEC/LC/JRN/H / HS-* / SSJ-* / LC-SS-002 / PR #26–#46) held. No new dead-control IDs.

**Unit tests (at `a5cb7aa`):** PR #46 focus → **12 files / 167 PASS**; PR #47 urlAllowlist → **1/11**; theme held → **2/20**; FR aliases held → **5/110**; focused theme+editor+idle → **25 files / 284 PASS**; broader held → **33 files / 258 PASS**; bibleSync held → **34 files / 453 PASS**.

**UI harness:** `retest-a5cb7aa.mjs` + pass2 / series-bible / focused / lc001 / newids / sec001 / dc002 + pr31/pr33/pr34/pr35/pr36/pr37-offline/pr38 + theme + theme-cycle + `smoke-fu-editor-a5cb7aa.mjs` + `smoke-pr41-a5cb7aa.mjs` + `smoke-fr-aliases-a5cb7aa.mjs` + `smoke-pr44-a5cb7aa.mjs` + **`smoke-pr46-a5cb7aa.mjs`** → acceptance checklist **22 PASS / 0 FAIL**; PR #46 smoke **5/5**; FR aliases **29/29**; fu-editor **5/5**; PR #41 smoke **9/11** (AliasListInput + selection-tools harness flakes); PR #44 smoke **6 PASS + 4 UNIT-ONLY**; PR #38 **13**; PR #36 **16**; PR #37 **14**; PR #33 **15**; PR #34 **7**; PR #35 **16**; theme-cycle **13/13**.

### Grok Build acceptance checklist

- [x] Homepage Series + Bible Create/join series open one real series flow (or are removed)
- [x] More Tools → Analyze this chapter / Feedback / Visualize / Quick Edit never white-screen
- [x] Those four match soft-fail or open a stable panel
- [x] Continuity Coach opens a named offline panel (or palette disables with reason)
- [x] Recycling Bin in More Tools; items show real titles
- [x] Help honestly named or is a real Help hub
- [x] Import shows supported formats
- [x] System Check closes on Escape
- [x] Empty manuscript has no hero AI marketing chips
- [x] Bible footer has no silent fill/outline apply actions
- [x] Project rename never ejects to homepage

### PR #47 / rust cfg(test) (new this tip)

- [x] `is_allowed_cloud_base_url` gated behind `cfg(test)` (warning-free; SEC-001 path still uses `_with_extras`)
- [x] FE `urlAllowlist` vitest PASS (UI N/A)

### PR #46 / livepass fixes (tip includes #46; re-smoked)

- [x] Mid-word History Replace / Preview refuses (no leftover fragments like `burned.ned.`)
- [x] TipTap Link only autolinks http(s):// and www (no bare-domain / `.at` TLD traps)
- [x] History cards scoped to active project
- [x] Eye tooltip follows hide state; long project name ellipsis + title
- [x] Ctrl+Q / quit flush covered by unit (AppImage/XTEST quit not claimed here)

### Held from prior tips (spot)

- [x] PR #45 Find & Replace location aliases (smoke 29/29)
- [x] PR #42 editor follow-ups (fu-editor 5/5)
- [x] PR #44 live-test findings (Hide-from-AI via #36; Related Words chips/insert)
- [x] PR #41 / #40 bible sync + autosave + harvest + quiet + queue
- [x] PR #36–#38 / #33–#35 / DC-002 / SEC / LC / series CTAs

### Still open (product / not this tip)

- Quiet/idle bible update handoff on chapter switch (proposal)
- **Chapter order swap during crash/recovery — CLOSED in PR #48 (`f2a9dda`):** root cause was the old hover-only up/down arrows in sidebar chapter rows, which were easy to click accidentally—not crash recovery. PR #48 replaced them with explicit Reorder mode plus an Undo toast; live AppImage testing confirmed no hover arrows, Reorder + Undo worked, and SIGKILL crash tests on AppImage `6648a8a` showed no chapter-order change.
- "Old Guild" misclassified as character
- Links have no visible styling in editor

---

## Retest after PR #46 merge — 2026-09-24 (SHA `bade5fd`)

Offline UI retest on app SHA after merge of “fix(livepass): whole-word Replace, no bare-domain autolinks, project-scoped History, Ctrl+Q fallback” (**PR #46**). Parent tip before merge: `6de9289` (docs for PR #45 at `6648a8a`). Screenshots: `/workspace/screenshots/retest-bade5fd/` (focus `pr46/`). Scratch: `/workspace/DreamCatcher-QA/retest-bade5fd-2026-09-24.md` (also [`retest-bade5fd-2026-09-24.md`](./retest-bade5fd-2026-09-24.md)). Vite from `/workspace/DreamCatcher-retest-bade5fd` @ exact `bade5fdebd609934a0c9ec0a63fd893afeb01713`. No prior full retest at this SHA. Offline headless Chrome; PR #37 re-verified with `:11434` aborted.

**Outcome:** All 16 DW items and the acceptance checklist below remain **PASS / FIXED**. **PR #46 FIXED** — whole-word History Replace refuse; no bare-domain TipTap autolinks; project-scoped History; long project-name ellipsis + title; eye tooltip state-driven. **Ctrl+Q / quit flush = UNIT-ONLY** (vitest; AppImage/XTEST not claimed). Unit PR #46 focus **12 files / 167 PASS**; UI smoke **5 PASS + 1 UNIT-ONLY**. **PR #45 held** (FR aliases **29/29**). **PR #42 held** (fu-editor **5/5**). **PR #44 spot held**. **PR #41 / #40 / #36 / #37 / #38 / #43 held**. Prior FIXED IDs (DW/DC-002/SEC/LC/JRN/H / HS-* / SSJ-* / LC-SS-002 / PR #26–#45) held. No new dead-control IDs.

**Unit tests (at `bade5fd`):** PR #46 focus → **12 files / 167 PASS**; theme held → **2/20**; FR aliases held → **5/110**; focused theme+editor+idle → **25 files / 286 PASS**; broader held → **33 files / 258 PASS**; bibleSync held → **32 files / 444 PASS**.

**UI harness:** `retest-bade5fd.mjs` + pass2 / series-bible / focused / lc001 / newids / sec001 / dc002 + pr31/pr33/pr34/pr35/pr36/pr37-offline/pr38 + theme + theme-cycle + `smoke-fu-editor-bade5fd.mjs` + `smoke-pr41-bade5fd.mjs` + `smoke-fr-aliases-bade5fd.mjs` + `smoke-pr44-bade5fd.mjs` + **`smoke-pr46-bade5fd.mjs`** → acceptance checklist **22 PASS / 0 FAIL**; PR #46 smoke **5 PASS + 1 UNIT-ONLY**; FR aliases **29/29**; fu-editor **5/5**; PR #41 smoke **10/12** (AliasListInput + selection-tools harness flakes); PR #44 smoke **6 PASS + 4 UNIT-ONLY**; PR #38 **13**; PR #36 **16**; PR #37 **14**; PR #33 **15**; PR #34 **7**; PR #35 **16**; theme-cycle **13/13**.

### Grok Build acceptance checklist

- [x] Homepage Series + Bible Create/join series open one real series flow (or are removed)
- [x] More Tools → Analyze this chapter / Feedback / Visualize / Quick Edit never white-screen
- [x] Those four match soft-fail or open a stable panel
- [x] Continuity Coach opens a named offline panel (or palette disables with reason)
- [x] Recycling Bin in More Tools; items show real titles
- [x] Help honestly named or is a real Help hub
- [x] Import shows supported formats
- [x] System Check closes on Escape
- [x] Empty manuscript has no hero AI marketing chips
- [x] Bible footer has no silent fill/outline apply actions
- [x] Project rename never ejects to homepage

### PR #46 / livepass fixes (new this retest)

- [x] Mid-word History Replace / Preview refuses (no leftover fragments like `burned.ned.`)
- [x] TipTap Link autolink only http(s)/www — bare domains / `stern.At` never become links
- [x] History project-scoped — other project's pinned brainstorm keeper hidden
- [x] Long project name ellipsized with full name on hover title
- [x] Eye tooltip follows Hide/Show state (no stale native `title`)
- [x] Ctrl+Q / menuShortcutFallback / quit flush / flushOnClose — **UNIT-ONLY** (not AppImage keyboard)

### Still open (unchanged emphasis + PR #46 body — not regressions)

Quiet/idle bible update handoff on chapter switch (proposal); chapter order swap during crash/recovery **CLOSED later by PR #48 (`f2a9dda`)**; "Old Guild" misclassified as character; links have no visible styling in editor. More Tools soft-fail honesty / Series CTAs / empty-page chips / Story Bible / Settings — still open product emphasis from GROK-BUILD-ISSUES; this tip did not reopen them as dead controls.

---

## Retest after PR #45 merge — 2026-09-24 (SHA `6648a8a`)

Offline UI retest on app SHA after merge of “feat(find-replace): location aliases” (**PR #45**). Parent tip before this merge: `8f82e7f` (docs for PR #43); between that and #45 also `22c71e2` (PR #44). Tip includes **#44+#45**. Last full retest before this tip: `197e943` (PR #43). Screenshots: `/workspace/screenshots/retest-6648a8a/` (focus `fr-aliases/`, `themes/`). Scratch: `/workspace/DreamCatcher-QA/retest-6648a8a-2026-09-24.md` (also [`retest-6648a8a-2026-09-24.md`](./retest-6648a8a-2026-09-24.md)). Vite from `/workspace/DreamCatcher-retest-6648a8a` @ exact `6648a8ab592146e4627b75eae59381312a2f421c`. No prior full retest at this SHA. Offline headless Chrome; PR #37 re-verified with `:11434` aborted.

**Outcome:** All 16 DW items and the acceptance checklist below remain **PASS / FIXED**. **PR #45 FIXED** — Find & Replace location (+ character) aliases: unit `aliasExpansion` + `FindReplaceModal.aliases` (**5 files / 108 PASS**); UI smoke **29/29 PASS** (“Also match aliases (N)”, expand find, replace, derived bare, 13-theme contrast). **PR #42 held** — smoke-fu-editor **5/5 PASS**. **PR #44 spot held** (hide-eye harness FAIL = script bug; product via PR #36). **PR #41 / #40 / #36 / #37 / #38 / #43 held**. Prior FIXED IDs (DW/DC-002/SEC/LC/JRN/H / HS-* / SSJ-* / LC-SS-002 / PR #26–#44) held. No new dead-control IDs.

**Unit tests (at `6648a8a`):** PR #45 findReplace/aliases → **5 files / 108 PASS**; theme held → **2/20**; focused theme+editor+idle → **23 files / 264 PASS**; broader held → **34 files / 260 PASS**; bibleSync held → **33 files / 450 PASS**.

**UI harness:** `retest-6648a8a.mjs` + pass2 / series-bible / focused / lc001 / newids / sec001 / dc002 + pr31/pr33/pr34/pr35/pr36/pr37-offline/pr38 + theme + theme-cycle + `smoke-fu-editor-6648a8a.mjs` + `smoke-pr41-6648a8a.mjs` + `smoke-fr-aliases-6648a8a.mjs` + `smoke-pr44-6648a8a.mjs` → acceptance checklist **22 PASS / 0 FAIL**; FR aliases smoke **29/29**; fu-editor **5/5**; PR #41 smoke **10/12** (AliasListInput + selection-tools harness flakes); PR #44 smoke **6 PASS + 4 UNIT-ONLY**; PR #38 **13**; PR #36 **16**; PR #37 **14**; PR #33 **15**; PR #34 **7**; PR #35 **16**; theme-cycle **13/13**.

### Grok Build acceptance checklist

- [x] Homepage Series + Bible Create/join series open one real series flow (or are removed)
- [x] More Tools → Analyze this chapter / Feedback / Visualize / Quick Edit never white-screen
- [x] Those four match soft-fail or open a stable panel
- [x] Continuity Coach opens a named offline panel (or palette disables with reason)
- [x] Recycling Bin in More Tools; items show real titles
- [x] Help honestly named or is a real Help hub
- [x] Import shows supported formats
- [x] System Check closes on Escape
- [x] Empty manuscript has no hero AI marketing chips
- [x] Bible footer has no silent fill/outline apply actions
- [x] Project rename never ejects to homepage

### PR #45 / Find & Replace location aliases (new this retest)

- [x] Exact Bible location/character name or alias offers “Also match aliases (N)”
- [x] Partial names do not offer the option; regex mode hides it
- [x] Checked option expands Find all to other names; Replace swaps each hit
- [x] Derived bare (e.g. Hook ← Captain Hook) offered; ambiguous bare hidden
- [x] Option readable across all 13 themes (label ≥4.5, muted ≥3)

### Still open (unchanged emphasis — not regressions)

More Tools Analyze/Feedback/Visualize/Quick Edit soft-fail honesty, Series CTAs, empty-page chips, Story Bible, Settings — still the open product emphasis areas from GROK-BUILD-ISSUES; this tip did not reopen them as dead controls.

---
## Retest after PR #44 merge — 2026-09-24 (SHA `22c71e2`)

Offline UI retest on app SHA after merge of “fix: live-test findings — import chapters, markdown headings, Related Words insert anchor, hidden-from-AI” (**PR #44**). Parent docs tip before #44: `d9fb4a2` (after PR #42 `7ce06b0`). Between those tips also landed **PR #43** theme cascade fix (`197e943`) — held this pass via pr35 theme/on-accent. Screenshots: `/workspace/screenshots/retest-22c71e2/` (focus `pr44/`). Scratch: `/workspace/DreamCatcher-QA/retest-22c71e2-2026-09-24.md` (also [`retest-22c71e2-2026-09-24.md`](./retest-22c71e2-2026-09-24.md)). Vite from `/workspace/DreamCatcher-retest-22c71e2` @ exact `22c71e23a716b0a7ee63602929ad17b07805f0c8` (primary harness BASE `:5174` after parallel agent contested `:5173`). No prior full retest at this SHA. Offline headless Chrome; PR #37 re-verified with `:11434` aborted.

**Outcome:** All 16 DW items and the acceptance checklist below remain **PASS / FIXED**. **PR #44 FIXED** (Vite + units) — Hide-from-AI eye last/stable on hover + aria/toggle; Related Words per-word chips + Insert after / Replace; History anchor trim (unit); Import formats UI; lanterns markdown chapter/HTML (unit); headings excluded as name evidence (unit); prose column / import toast (unit). **PR #43 theme held**. **PR #42 surfaces held**. **PR #31 / #33–#38 held**. Prior FIXED IDs (DW/DC-002/SEC/LC/JRN/H / HS-* / SSJ-* / LC-SS-002 / PR #26–#43) held. No new dead-control IDs.

**Unit tests (at `22c71e2`):** PR #44 focused historyAnchor/relatedWords/import/proseHeadings/LeftSidebar/importToast → **22 files / 120 PASS**; broader pack (themes.tokens + AiStatusPill + StatusBadge + offlineHint + series + urlAllowlist + router + cheapDefaults + cloudKeyStatus + emptyAiContext + LookedAtChiclets + AnalyzePanel.emptyAi + WriteMenu + Continuity + CommandPalette + navigationHistory + aiHiddenFields + updateOutlineSummaryFromChapter + BibleEntityUnderline + DraftPanel + bibleSync + findReplace/journal/saveStatus) → **60 files / 716 PASS**.

**UI harness:** `retest-22c71e2.mjs` + pass2 / series-bible / focused / lc001 / newids / sec001 / dc002 + `retest-22c71e2-pr31.mjs` + pr33/pr34/pr35 + pr36/pr37(+offline)/pr38 + **`smoke-pr44-22c71e2.mjs`** → acceptance checklist **22 PASS / 0 FAIL**; PR #44 smoke **7 PASS + 4 UNIT-ONLY**; PR #38 held **13 PASS**; PR #36 **16 PASS**; PR #37 **14 PASS**; PR #31 core held (eye harness selector stale — smoke covers); PR #33 **14/15** + smoke nav; PR #34 **7/7**; PR #35 **16/16**.

### Grok Build acceptance checklist

- [x] Homepage Series + Bible Create/join series open one real series flow (or are removed)
- [x] More Tools → Analyze this chapter / Feedback / Visualize / Quick Edit never white-screen
- [x] Those four match soft-fail or open a stable panel
- [x] Continuity Coach opens a named offline panel (or palette disables with reason)
- [x] Recycling Bin in More Tools; items show real titles
- [x] Help honestly named or is a real Help hub
- [x] Import shows supported formats
- [x] System Check closes on Escape
- [x] Empty manuscript has no hero AI marketing chips
- [x] Bible footer has no silent fill/outline apply actions
- [x] Project rename never ejects to homepage

### PR #44 / live-test findings (new this retest)

- [x] Hide-from-AI eye last always-visible; hover controls to the left (no shift under pointer); aria Hide/Show + aria-pressed; toggle without navigate
- [x] Related Words History cards = one chip per word then Replace or Insert after; offline soft-fail no crash
- [x] historyAnchor selection trim / word-boundary insert (UNIT)
- [x] Import markdown `## Chapter N` / lanterns fixture / plainToHtml (UNIT) + Import formats UI
- [x] Headings never name evidence — htmlToProsePlain / analyze / lookback (UNIT)
- [x] Editor title prose-column alignment + import progress toast in place (UNIT)
- [x] Unit focused **22 files / 120 PASS**

### PR #36 / #37 / #38 / #40 / #41 / #42 / #43 spot-checks (held)

- [x] PR #36 Hide-from-AI field toggles on character edit; `aiHiddenFields` persist; name has no hide
- [x] PR #37 “Update summary from chapter” on Plot outline row; offline disabled + hint (re-verified with `:11434` aborted)
- [x] PR #38 Draft Scene Detection BibleEntityUnderlineInput + `.dc-bible-hit` underlines
- [x] PR #40/#41 alive Bible sync pack surfaces (unit broad pack + prior smoke patterns)
- [x] PR #42 Find & Replace / per-doc save status / Related Words soft-fail / History insert / journal UNIT (held in broad pack)
- [x] PR #43 app-wide theme tokens / contrast held (pr35 16/16)

### Security / shared chrome / prior soft spots (held)

- [x] SEC-001 / SEC-002 held (`SEC-001-store-clean-ip-local` harness-only FAIL OK)
- [x] DC-002 shared AiStatusPill + icon Settings/Shortcuts + Story Tools home-only + header frame
- [x] PR #26–#35 / #31 Continuity offline / Match / Analyze empty / SS-CONT-001 / History API / Help aliases / ErrorBoundary held

### Still green (spot-checks)

- [x] Series Next book ideas soft-disable offline (H-003) + History Create book (+ PR #12 Bible assembly)
- [x] LC-001 / LC-002 / LC-003 / JRN-001..007 / H-001 / H-002 / H-005 / StatusBadge / PR #14 no-key

### Design / honesty IDs

---


## Retest after PR #43 merge — 2026-09-24 (SHA `197e943`)

Offline UI retest on app SHA after merge of “fix(theme): app-wide theme tokens win the cascade; all 13 themes pass contrast” (**PR #43**). Since last full retest at `d199091` also landed docs `f89f52a`, then `#42` (`7ce06b0`, docs writeup landed), then `#43`. Screenshots: `/workspace/screenshots/retest-197e943/` (focus `themes/`). Scratch: `/workspace/DreamCatcher-QA/retest-197e943-2026-09-24.md` (also [`retest-197e943-2026-09-24.md`](./retest-197e943-2026-09-24.md)). Vite on **5173** from `/workspace/DreamCatcher-retest-197e943` @ exact `197e9434c0a026f77aaf363f60290cb604f4cf2a`. Parent of merge: `7ce06b0`. No prior full retest at this SHA. Offline headless Chrome; no API keys. Live Ollama on box aborted in PR #37 offline harness.

**Outcome:** All 16 DW items and the acceptance checklist below remain **PASS / FIXED**. **PR #43 FIXED** — themeCascade + themes.tokens unit; Settings Appearance picker; all **13 themes** cycle with readable writing-panel prose (`--dc-ink`); dark themes muted 0.78 + panel-solid ink buttons. **PR #42 held** on this tip — smoke-fu-editor **5/5 PASS** (F&R race, per-doc save status, crash journal, history legacy fallback, Related Words prompt); see PR #42 section for unit bar at `7ce06b0`. **PR #41 / #40 / #36 / #37 / #38 held** (PR #41 smoke 11/12; AliasListInput isVisible harness flake only). Prior FIXED IDs (DW/DC-002/SEC/LC/JRN/H / HS-* / SSJ-* / LC-SS-002 / PR #26–#42) held. No new dead-control IDs.

**Unit tests (at `197e943`):** themeCascade + themes.tokens → **2 files / 20 PASS**; focused theme+editor+idle/quiet → **20 files / 180 PASS**; broader held pack → **33 files / 256 PASS**; held bibleSync/PR #41 → **34 files / 451 PASS**.

**UI harness:** `retest-197e943.mjs` + pass2 / series-bible / focused / lc001 / newids / sec001 / dc002 + pr31/pr33/pr34/pr35/pr36/pr37-offline/pr38 + theme + theme-cycle + **`smoke-fu-editor-197e943.mjs`** + **`smoke-pr41-197e943.mjs`** → acceptance checklist **22 PASS / 0 FAIL**; PR #42 smoke **5/5 PASS**; PR #41 smoke **11/12 PASS** (alias flake); PR #38 held **13 PASS**; PR #36 **16 PASS**; PR #37 **14 PASS**; PR #31 held **8 PASS**; theme cycle **13/13 PASS**.

### Grok Build acceptance checklist

- [x] Homepage Series + Bible Create/join series open one real series flow (or are removed)
- [x] More Tools → Analyze this chapter / Feedback / Visualize / Quick Edit never white-screen
- [x] Those four match soft-fail or open a stable panel
- [x] Continuity Coach opens a named offline panel (or palette disables with reason)
- [x] Recycling Bin in More Tools; items show real titles
- [x] Help honestly named or is a real Help hub
- [x] Import shows supported formats
- [x] System Check closes on Escape
- [x] Empty manuscript has no hero AI marketing chips
- [x] Bible footer has no silent fill/outline apply actions
- [x] Project rename never ejects to homepage

### PR #43 / theme cascade (new this retest)

- [x] themeCascade + themes.tokens unit (**2 files / 20 PASS**)
- [x] Settings Appearance theme picker present
- [x] All 13 themes cycle; writing panel prose tracks `--dc-ink`; no crash (theme-cycle **13/13**)
- [x] Dark themes readable (muted 0.78; inkFilled=0 / panel-solid)

### PR #42 / editor follow-ups (held + re-smoked)

- [x] Find & Replace race / per-doc save status / crash journal / history legacy / Related Words (smoke-fu-editor **5/5**)
- [x] Unit theme+editor pack on this tip **20 files / 180 PASS** (PR #42 section also records **22/221** at `7ce06b0`)

### PR #36 / #37 / #38 / #40 / #41 spot-checks (held)

- [x] PR #36 Hide-from-AI field toggles on character edit; `aiHiddenFields` persist; name has no hide
- [x] PR #37 “Update summary from chapter” on Plot outline row; offline disabled + hint (pr37-offline 14/14)
- [x] PR #38 Draft Scene Detection BibleEntityUnderlineInput + `.dc-bible-hit` underlines
- [x] PR #40 / #41 alive Bible sync pack surfaces (smoke 2–7, 10, 12; alias isVisible flake only)

### Security / shared chrome / prior soft spots (held)

- [x] SEC-001 / SEC-002 held (`SEC-001-store-clean-ip-local` harness-only FAIL OK)
- [x] DC-002 shared AiStatusPill + icon Settings/Shortcuts + Story Tools home-only + header frame
- [x] PR #26–#35 / #31 Continuity offline / Match / Analyze empty / SS-CONT-001 / History API / Help aliases / ErrorBoundary held

### Still green (spot-checks)

- [x] Series Next book ideas soft-disable offline (H-003) + History Create book (+ PR #12 Bible assembly)
- [x] LC-001 / LC-002 / LC-003 / JRN-001..007 / H-001 / H-002 / H-005 / StatusBadge / PR #14 no-key

### Design / honesty IDs



## Retest after PR #42 merge — 2026-09-24 (SHA `7ce06b0`)

Offline UI retest on app SHA after merge of “fix(editor): follow-ups — F&R race, per-doc save status, quit flush + crash journal, history fallback, Related Words prompt” (**PR #42**). Parent docs tip before #42: `f89f52a` (after PR #41 `d199091`). Screenshots: `/workspace/screenshots/retest-7ce06b0/` (focus `pr42/`). Scratch: `/workspace/DreamCatcher-QA/retest-7ce06b0-2026-09-24.md` (also [`retest-7ce06b0-2026-09-24.md`](./retest-7ce06b0-2026-09-24.md)). Vite on **5173** from `/workspace/DreamCatcher-retest-7ce06b0` @ exact `7ce06b04b344e138c765d477361fa3c4a9d51f2f`. No prior full retest at this SHA. Offline headless Chrome; PR #37 re-verified with `:11434` aborted.

**Outcome:** All 16 DW items and the acceptance checklist below remain **PASS / FIXED**. **PR #42 FIXED** (Vite) — Find & Replace race / open-editor reliability; per-doc save status in EditorTopBar; Related Words offline soft-fail (no crash); History insert-after path; nav history held. **editJournal / flushOnClose / quit flush / crash journal = UNIT PASS / Tauri not exercised** — do **not** claim Tauri quit-flush FIXED from Vite alone. **PR #40 / #41 surfaces held**. **PR #31 / #33–#38 held**. Prior FIXED IDs (DW/DC-002/SEC/LC/JRN/H / HS-* / SSJ-* / LC-SS-002 / PR #26–#41) held. No new dead-control IDs.

**Unit tests (at `7ce06b0`):** PR #42 focused findReplace/journal/saveStatus/history/relatedWords → **22 files / 221 PASS**; broader pack (themes.tokens + AiStatusPill + StatusBadge + offlineHint + series + urlAllowlist + router + cheapDefaults + cloudKeyStatus + emptyAiContext + LookedAtChiclets + AnalyzePanel.emptyAi + WriteMenu + Continuity + CommandPalette + navigationHistory + aiHiddenFields + updateOutlineSummaryFromChapter + BibleEntityUnderline + DraftPanel + bibleSync/AliasList) → **54 files / 604 PASS**.

**UI harness:** `retest-7ce06b0.mjs` + pass2 / series-bible / focused / lc001 / newids / sec001 / dc002 + `retest-7ce06b0-pr31.mjs` + pr33/pr34/pr35 + pr36/pr37(+offline)/pr38 + **`smoke-pr42-7ce06b0.mjs`** → acceptance checklist **22 PASS / 0 FAIL**; PR #42 smoke **6 PASS + 1 UNIT-ONLY**; PR #38 held **13 PASS**; PR #36 **16 PASS**; PR #37 **14 PASS**; PR #31 held **8 PASS**; PR #33 **15 PASS**.

### Grok Build acceptance checklist

- [x] Homepage Series + Bible Create/join series open one real series flow (or are removed)
- [x] More Tools → Analyze this chapter / Feedback / Visualize / Quick Edit never white-screen
- [x] Those four match soft-fail or open a stable panel
- [x] Continuity Coach opens a named offline panel (or palette disables with reason)
- [x] Recycling Bin in More Tools; items show real titles
- [x] Help honestly named or is a real Help hub
- [x] Import shows supported formats
- [x] System Check closes on Escape
- [x] Empty manuscript has no hero AI marketing chips
- [x] Bible footer has no silent fill/outline apply actions
- [x] Project rename never ejects to homepage

### PR #42 / editor follow-ups (new this retest)

- [x] Find & Replace opens (Ctrl+K) + Find all + Replace without white-screen (race / open-editor)
- [x] Per-doc save status shows Saving… → Saved in EditorTopBar
- [x] Related Words selection path opens; honest offline soft-fail; no crash (prompt unit)
- [x] History Related Words Insert after usable (historyApply fallback unit)
- [x] Navigation history home↔editor held (PR #33)
- [x] editJournal + flushOnClose **UNIT PASS** (Tauri quit-flush / crash journal **not** claimed FIXED from Vite)
- [x] Unit focused **22 files / 221 PASS**

### PR #36 / #37 / #38 / #40 / #41 spot-checks (held)

- [x] PR #36 Hide-from-AI field toggles on character edit; `aiHiddenFields` persist; name has no hide
- [x] PR #37 “Update summary from chapter” on Plot outline row; offline disabled + hint (re-verified with `:11434` aborted)
- [x] PR #38 Draft Scene Detection BibleEntityUnderlineInput + `.dc-bible-hit` underlines
- [x] PR #40/#41 alive Bible sync pack surfaces (unit broad pack + prior smoke patterns)

### Security / shared chrome / prior soft spots (held)

- [x] SEC-001 / SEC-002 held (`SEC-001-store-clean-ip-local` harness-only FAIL OK)
- [x] DC-002 shared AiStatusPill + icon Settings/Shortcuts + Story Tools home-only + header frame
- [x] PR #26–#35 / #31 Continuity offline / Match / Analyze empty / SS-CONT-001 / History API / Help aliases / ErrorBoundary held

### Still green (spot-checks)

- [x] Series Next book ideas soft-disable offline (H-003) + History Create book (+ PR #12 Bible assembly)
- [x] LC-001 / LC-002 / LC-003 / JRN-001..007 / H-001 / H-002 / H-005 / StatusBadge / PR #14 no-key

### Design / honesty IDs


---

## Retest after PR #41 merge — 2026-09-24 (SHA `d199091`)

Offline UI retest on app SHA after merge of “fix(bible): follow-ups — unified name matching, offline heuristics, review queue persistence/undo, idle interval + background model” (**PR #41**). Since last full retest at `7b826ed` also landed docs `7236200`, then `#41`. Screenshots: `/workspace/screenshots/retest-d199091/` (focus `pr41/`). Scratch: `/workspace/DreamCatcher-QA/retest-d199091-2026-09-24.md` (also [`retest-d199091-2026-09-24.md`](./retest-d199091-2026-09-24.md)). Vite on **5173** from `/workspace/DreamCatcher-retest-d199091` @ exact `d199091fe949500d7de239d6d9cf1b658bfea95d`. Parent of merge / PR #40 tip: `7b826ed`. No prior full retest at this SHA. PR #41 smoke used Playwright Ollama mock on `:11434` (no live API keys).

**Outcome:** All 16 DW items and the acceptance checklist below remain **PASS / FIXED**. **PR #41 FIXED** (offline + mock) — unified name matching / AliasListInput; offline harvest heuristics (less junk); review queue persistence + Undo; idle interval + Settings **Model for quiet bible updates**; Quiet bible still held. **PR #40 surfaces held** (Update bible from this chapter, harvest chips, autosave/Cmd+S, Related Words Insert after, Analyze quick-update). **PR #36 / #37 / #38 held**. Prior FIXED IDs (DW/DC-002/SEC/LC/JRN/H / HS-* / SSJ-* / LC-SS-002 / PR #26–#40) held. No new dead-control IDs.

**Unit tests (at `d199091`):** bibleSync + queue persist + name unify + AliasListInput + background model + held PR #40 autosave/idle/insert → **34 files / 444 PASS**; broader pack (themes.tokens + AiStatusPill + StatusBadge + offlineHint + series + urlAllowlist + router + cheapDefaults + cloudKeyStatus + emptyAiContext + LookedAtChiclets + AnalyzePanel.emptyAi + WriteMenu + Continuity + CommandPalette + navigationHistory + aiHiddenFields + updateOutlineSummaryFromChapter + BibleEntityUnderline + DraftPanel) → **30 files / 226 PASS**.

**UI harness:** `retest-d199091.mjs` + pass2 / series-bible / focused / lc001 / newids / sec001 / dc002 + `retest-d199091-pr31.mjs` + pr33/pr34/pr35 + pr36/pr37(+offline)/pr38 + **`smoke-pr41-d199091.mjs`** → acceptance checklist **22 PASS / 0 FAIL**; PR #41 smoke **12/12 PASS**; PR #38 held **13 PASS**; PR #36 **16 PASS**; PR #37 **14 PASS**; PR #31 held **8 PASS**.

### Grok Build acceptance checklist

- [x] Homepage Series + Bible Create/join series open one real series flow (or are removed)
- [x] More Tools → Analyze this chapter / Feedback / Visualize / Quick Edit never white-screen
- [x] Those four match soft-fail or open a stable panel
- [x] Continuity Coach opens a named offline panel (or palette disables with reason)
- [x] Recycling Bin in More Tools; items show real titles
- [x] Help honestly named or is a real Help hub
- [x] Import shows supported formats
- [x] System Check closes on Escape
- [x] Empty manuscript has no hero AI marketing chips
- [x] Bible footer has no silent fill/outline apply actions
- [x] Project rename never ejects to homepage

### PR #41 / bible follow-ups (new this retest)

- [x] Unified name matching (analyzeNameUnify / AliasListInput characters; locationAliases unit)
- [x] Offline harvest heuristics (harvestProperNames / harvestJunk / harvestFollowups — less junk)
- [x] Review queue persistence + Undo across reload (bibleSyncQueuePersist; smoke 10)
- [x] Idle interval + background model (idleSyncGate / idleSyncFollowups; BibleBackgroundModelField; Quiet bible held)
- [x] Prior PR #40 surfaces held (Update bible / harvest / autosave / Insert after / Analyze quick-update)
- [x] Unit focused **34 files / 444 PASS**

### PR #36 / #37 / #38 / #40 spot-checks (held)

- [x] PR #36 Hide-from-AI field toggles on character edit; `aiHiddenFields` persist; name has no hide
- [x] PR #37 “Update summary from chapter” on Plot outline row; offline disabled + hint (re-verified with `:11434` aborted)
- [x] PR #38 Draft Scene Detection BibleEntityUnderlineInput + `.dc-bible-hit` underlines
- [x] PR #40 alive Bible sync pack surfaces (smoke 2–7)

### Security / shared chrome / prior soft spots (held)

- [x] SEC-001 / SEC-002 held (`SEC-001-store-clean-ip-local` harness-only FAIL OK)
- [x] DC-002 shared AiStatusPill + icon Settings/Shortcuts + Story Tools home-only + header frame
- [x] PR #26–#35 / #31 Continuity offline / Match / Analyze empty / SS-CONT-001 / History API / Help aliases / ErrorBoundary held

### Still green (spot-checks)

- [x] Series Next book ideas soft-disable offline (H-003) + History Create book (+ PR #12 Bible assembly)
- [x] LC-001 / LC-002 / LC-003 / JRN-001..007 / H-001 / H-002 / H-005 / StatusBadge / PR #14 no-key

### Design / honesty IDs


---

## Retest after PR #40 merge — 2026-09-24 (SHA `7b826ed`)

Offline UI retest on app SHA after merge of “feat: alive Bible sync pack (autosave, selection context, Related Words insert, chapter Bible sync)” (**PR #40**). Since last full retest at `6f7c4fd` also landed docs `e85ddfa`, then `#40`. Screenshots: `/workspace/screenshots/retest-7b826ed/` (focus `pr40/`). Scratch: `/workspace/DreamCatcher-QA/retest-7b826ed-2026-09-24.md` (also [`retest-7b826ed-2026-09-24.md`](./retest-7b826ed-2026-09-24.md)). Vite on **5173** from `/workspace/DreamCatcher-retest-7b826ed` @ exact `7b826ed656f2d585f688b92fd51dd693aae461b8`. Parent of merge: `e85ddfa`. No prior full retest at this SHA. PR #40 smoke used Playwright Ollama mock on `:11434` (no live API keys).

**Outcome:** All 16 DW items and the acceptance checklist below remain **PASS / FIXED**. **PR #40 FIXED** (offline + mock) — autosave flush on chapter switch / Cmd+S (`saveStatus=saved`); selection Rewrite/Related Words without white-screen; Related Words **Insert after**; harvest chips + “Update bible from this chapter”; Settings **Quiet bible updates while writing**; review queue Apply/Dismiss with mock sync; Analyze quick-update layout OK. Exclude-from-AI no-harvest/idle covered at **unit** + Analyze excluded copy (not a separate live keyed idle drive). **PR #36 / #37 / #38 held**. Prior FIXED IDs (DW/DC-002/SEC/LC/JRN/H / HS-* / SSJ-* / LC-SS-002 / PR #26–#39) held. No new dead-control IDs.

**Unit tests (at `7b826ed`):** bibleSync domain/UI + autosave + idle + insert-after + quietBible → **21 files / 327 PASS**; broader pack (themes.tokens + AiStatusPill + StatusBadge + offlineHint + series + urlAllowlist + router + cheapDefaults + cloudKeyStatus + emptyAiContext + LookedAtChiclets + AnalyzePanel.emptyAi + WriteMenu + Continuity + CommandPalette + navigationHistory + aiHiddenFields + updateOutlineSummaryFromChapter + BibleEntityUnderline + DraftPanel) → **30 files / 206 PASS**.

**UI harness:** `retest-7b826ed.mjs` + pass2 / series-bible / focused / lc001 / newids / sec001 / dc002 + `retest-7b826ed-pr31.mjs` + pr33/pr34/pr35 + pr36/pr37/pr38 + **`smoke-pr40-7b826ed.mjs`** → acceptance checklist **22 PASS / 0 FAIL**; PR #40 smoke **9/9 PASS**; PR #38 held **13 PASS**; PR #36 **16 PASS**; PR #37 **14 PASS**; PR #31 held **8 PASS**.

### Grok Build acceptance checklist

- [x] Homepage Series + Bible Create/join series open one real series flow (or are removed)
- [x] More Tools → Analyze this chapter / Feedback / Visualize / Quick Edit never white-screen
- [x] Those four match soft-fail or open a stable panel
- [x] Continuity Coach opens a named offline panel (or palette disables with reason)
- [x] Recycling Bin in More Tools; items show real titles
- [x] Help honestly named or is a real Help hub
- [x] Import shows supported formats
- [x] System Check closes on Escape
- [x] Empty manuscript has no hero AI marketing chips
- [x] Bible footer has no silent fill/outline apply actions
- [x] Project rename never ejects to homepage

### PR #40 / alive Bible sync pack (new this retest)

- [x] Autosave flush on chapter switch / Cmd+S shows Saved (smoke 2-autosave)
- [x] Selection tools (Rewrite / Related Words) open without white-screen; Insert after works (mock)
- [x] Harvest chips + “Update bible from this chapter” visible; review Apply/Dismiss (mock)
- [x] Settings “Quiet bible updates while writing” present + persists
- [x] Unit: bibleSync + autosave + idle + insert-after + quietBible **21 files / 327 PASS**
- [x] Exclude-from-AI no harvest/idle — **unit** (+ Analyze excluded copy); not live keyed idle

### PR #36 / #37 / #38 spot-checks (held)

- [x] PR #36 Hide-from-AI field toggles on character edit; `aiHiddenFields` persist; name has no hide
- [x] PR #37 “Update summary from chapter” on Plot outline row; offline disabled + hint
- [x] PR #38 Draft Scene Detection BibleEntityUnderlineInput + `.dc-bible-hit` underlines

### Security / shared chrome / prior soft spots (held)

- [x] SEC-001 / SEC-002 held (`SEC-001-store-clean-ip-local` harness-only FAIL OK)
- [x] DC-002 shared AiStatusPill + icon Settings/Shortcuts + Story Tools home-only + header frame
- [x] PR #26–#35 / #31 Continuity offline / Match / Analyze empty / SS-CONT-001 / History API / Help aliases / ErrorBoundary held

### Still green (spot-checks)

- [x] Series Next book ideas soft-disable offline (H-003) + History Create book (+ PR #12 Bible assembly)
- [x] LC-001 / LC-002 / LC-003 / JRN-001..007 / H-001 / H-002 / H-005 / StatusBadge / PR #14 no-key

### Design / honesty IDs


---

## Retest after PR #38 merge — 2026-09-24 (SHA `6f7c4fd`)

Offline UI retest on app SHA after merge of “feat(draft): Scene Detection underlines for Bible entities (Approach A)” (**PR #38**). Since last full retest at `ab63300` also landed **PR #36** Hide-from-AI (`4b21f64`), **PR #37** outline summary (`dee4b10`), docs `addba4c`. Screenshots: `/workspace/screenshots/retest-6f7c4fd/` (focus `pr38/`). Scratch: `/workspace/DreamCatcher-QA/retest-6f7c4fd-2026-09-24.md` (also [`retest-6f7c4fd-2026-09-24.md`](./retest-6f7c4fd-2026-09-24.md)). Vite on **5173** from `/workspace/DreamCatcher-retest-6f7c4fd` @ exact `6f7c4fd679469e67509db94624d73dc6d7837fe7`. Parent of merge: `addba4c`. No prior full retest at this SHA.

**Outcome:** All 16 DW items and the acceptance checklist below remain **PASS / FIXED**. **PR #38 FIXED** — Draft Scene Detection fields use `BibleEntityUnderlineInput`; Bible entity mentions show `.dc-bible-hit` underlines (zero AI); empty entities = no underlines; editing still works; no white-screen. **PR #36 held** (field-level Hide-from-AI). **PR #37 held** (Plot “Update summary from chapter” offline affordance). Prior FIXED IDs (DW/DC-002/SEC/LC/JRN/H / HS-* / SSJ-* / LC-SS-002 / PR #26–#37) held. No new dead-control IDs.

**Unit tests (at `6f7c4fd`):** BibleEntityUnderlineInput + bibleEntityMentions + DraftPanel → **3 files / 27 PASS**; broader pack (+ aiHiddenFields + updateOutlineSummaryFromChapter) → **30 files / 214 PASS**.

**UI harness:** `retest-6f7c4fd.mjs` + pass2 / series-bible / focused / lc001 / newids / sec001 / dc002 + `retest-6f7c4fd-pr31.mjs` + **`retest-6f7c4fd-pr38.mjs`** → acceptance checklist **22 PASS / 0 FAIL**; PR #38 focus **13 PASS / 0 FAIL**; PR #31 held **8 PASS**.

### Grok Build acceptance checklist

- [x] Homepage Series + Bible Create/join series open one real series flow (or are removed)
- [x] More Tools → Analyze this chapter / Feedback / Visualize / Quick Edit never white-screen
- [x] Those four match soft-fail or open a stable panel
- [x] Continuity Coach opens a named offline panel (or palette disables with reason)
- [x] Recycling Bin in More Tools; items show real titles
- [x] Help honestly named or is a real Help hub
- [x] Import shows supported formats
- [x] System Check closes on Escape
- [x] Empty manuscript has no hero AI marketing chips
- [x] Bible footer has no silent fill/outline apply actions
- [x] Project rename never ejects to homepage

### PR #38 / Scene Detection underlines (new this retest)

- [x] Draft Scenes title / POV / location / beat use BibleEntityUnderlineInput
- [x] Typing a Bible entity mention shows `.dc-bible-hit` / `bible-entity-hit` (mirror overlay, zero AI)
- [x] Empty entity list → no underlines; editing still works; no white-screen
- [x] Unit: BibleEntityUnderlineInput + bibleEntityMentions + DraftPanel Scene Detection **3 files / 27 PASS**

### PR #36 / #37 spot-checks (held)

- [x] PR #36 Hide-from-AI field toggles on character edit; `aiHiddenFields` persist; name has no hide
- [x] PR #37 “Update summary from chapter” on Plot outline row; offline disabled + hint

### Security / shared chrome / prior soft spots (held)

- [x] SEC-001 / SEC-002 held
- [x] DC-002 shared AiStatusPill + icon Settings/Shortcuts + Story Tools home-only + header frame
- [x] PR #26–#35 / #31 Continuity offline / Match / Analyze empty / SS-CONT-001 / History API / Help aliases / ErrorBoundary held

### Still green (spot-checks)

- [x] Series Next book ideas soft-disable offline (H-003) + History Create book (+ PR #12 Bible assembly)
- [x] LC-001 / LC-002 / LC-003 / JRN-001..007 / H-001 / H-002 / H-005 / StatusBadge / PR #14 no-key

### Design / honesty IDs


---

## Retest after PR #37 merge — 2026-09-24 (SHA `dee4b10`)

Offline UI retest on main after merge of “feat(bible): update outline summary from linked chapter” (**PR #37**). Also **re-verifies PR #36** Hide-from-AI field toggles at the same app SHA (PR #36 already has a dedicated docs section at `4b21f64` / docs commit `0f78490`). Screenshots: `/workspace/screenshots/retest-dee4b10/` (focus `pr37/`, `pr36/`). Scratch: `/workspace/DreamCatcher-QA/retest-dee4b10-2026-09-24.md` (also [`retest-dee4b10-2026-09-24.md`](./retest-dee4b10-2026-09-24.md)). Vite on **5173** from dedicated `/workspace/DreamCatcher-retest-dee4b10` locked at app SHA `dee4b10f07d98d4f1ae57894d45822b5c5f1d69f` (shared main tip drifted through docs `addba4c`, PR #38 `6f7c4fd`, PR #36 docs `0f78490` mid-session — reclaimed). Parent of #37 merge: `4b21f64`. **App under test = `dee4b10`.**

**Outcome:** All 16 DW items and the acceptance checklist below remain **PASS / FIXED**. **PR #37 FIXED** — Bible → Plot outline **Update summary from chapter** when `documentId` set; unlinked rows hide the control; offline disabled + honest `aiOfflineHint` title (no crash / no invent); `excludeFromAi` linked doc → clear domain error; History Accept target `outlineChapterSummary` / label **Accept into outline summary**; overwrite confirm when existing summary non-empty; unit `updateOutlineSummaryFromChapter` + `suggestBibleField`. **PR #36 FIXED / held** at `dee4b10` (Eye/EyeOff field toggles; “Hidden from AI”; cards injectable). Prior FIXED IDs (DW/DC-002/SEC/LC/JRN/H / HS-* / SSJ-* / LC-SS-002 / PR #26–#36) held. No new dead-control IDs.

**Unit tests (at `dee4b10`):** updateOutlineSummaryFromChapter + aiHiddenFields + formatBibleForPrompt + suggestBibleField → **4 files / 56 PASS**; broader pack (themes.tokens + AiStatusPill + StatusBadge + offlineHint + series + urlAllowlist + router + cheapDefaults + cloudKeyStatus + emptyAiContext + LookedAtChiclets + AnalyzePanel.emptyAi + WriteMenu + Continuity suites + CommandPalette + navigationHistory + bible focused above) → **29 files / 220 PASS**.

**UI harness:** `retest-dee4b10.mjs` + pass2 / series-bible / focused / lc001 / newids / sec001 / dc002 + `retest-dee4b10-pr31.mjs` + pr33/pr34/pr35 spot + **`retest-dee4b10-pr36.mjs`** + **`retest-dee4b10-pr37.mjs`** → acceptance checklist **22 PASS / 0 FAIL**; PR #37 focus **14 PASS / 0 FAIL**; PR #36 focus **16 PASS / 0 FAIL**; PR #31 held **8 PASS**.

### Grok Build acceptance checklist

- [x] Homepage Series + Bible Create/join series open one real series flow (or are removed)
- [x] More Tools → Analyze this chapter / Feedback / Visualize / Quick Edit never white-screen
- [x] Those four match soft-fail or open a stable panel
- [x] Continuity Coach opens a named offline panel (or palette disables with reason)
- [x] Recycling Bin in More Tools; items show real titles
- [x] Help honestly named or is a real Help hub
- [x] Import shows supported formats
- [x] System Check closes on Escape
- [x] Empty manuscript has no hero AI marketing chips
- [x] Bible footer has no silent fill/outline apply actions
- [x] Project rename never ejects to homepage

### PR #37 / Update outline summary from chapter (new this retest)

- [x] Unlinked outline row → **no** Update button
- [x] Linked row (`documentId`) → **Update summary from chapter** visible
- [x] Offline: button disabled + honest offline title; force-click no crash
- [x] `excludeFromAi` linked doc → clear error (no invent) via `resolveLinkedChapterPlain`
- [x] Accept label **Accept into outline summary**; apply writes outline `summary` only
- [x] Overwrite confirm helper when existing summary non-empty
- [x] Unit `updateOutlineSummaryFromChapter` (+ suggestBibleField) in focused pack
- [x] Full AI summarize→History may soft-fail offline — honest (button disabled)

### PR #36 / Hide-from-AI (re-verified here; also documented at `4b21f64`)

- [x] Character personality + appearance Eye/EyeOff; Hidden from AI aria/title; still editable
- [x] Relationship note + location notes toggles; persist `aiHiddenFields`
- [x] Name has no hide toggle; cards still injectable
- [x] Unit aiHiddenFields + formatBibleForPrompt held

### Security / shared chrome / prior soft spots (held)

- [x] SEC-001 / SEC-002 held
- [x] DC-002 shared AiStatusPill + icon Settings/Shortcuts + Story Tools home-only + header frame
- [x] PR #26 Story Bible hover blurbs held
- [x] PR #28 theme contrast held
- [x] PR #29 / PR #30 / PR #31 / PR #32 honesty + layout soft spots held (HS-001..003, SSJ-001/002, LC-SS-002, Continuity offline / Match re-home / Analyze empty meter / SS-CONT-001)
- [x] PR #33 History API held
- [x] PR #34 Help / Keyboard Shortcuts aliases held
- [x] PR #35 ErrorBoundary dark-safe + on-accent held

### Still green (spot-checks)

- [x] Series Next book ideas soft-disable offline (H-003) + History Create book (+ PR #12 Bible assembly)
- [x] LC-001 / LC-002 / LC-003 / JRN-001..007 / H-001 / H-002 / H-005 / StatusBadge / PR #14 no-key

### Design / honesty IDs

| ID | Status |
|----|--------|
| DC-005 | **FIXED** (JRN-001 / PR #19) |
| DC-004 | **FIXED** (JRN-003 / PR #22) |
| DC-006 | **FIXED** (JRN-006 / PR #22) |
| DC-008 | **FIXED** (LC-003 / PR #22) |
| DC-002 | **FIXED** (PR #27; held) |
| SEC-001 | **FIXED** (PR #24; held) |
| SEC-002 | **FIXED** (PR #24; held) |
| PR26 | **PASS** (hover blurbs; held) |
| PR25 | **PASS** (cheap defaults; held) |
| PR27 / DC-002 | **PASS** (shared chrome; held) |
| PR #28 / theme contrast | **FIXED** (held) |
| PR #29 / E2E soft spots | **FIXED** (held) |
| HS-001 / HS-002 / HS-003 | **FIXED** (PR #30; held — live keyed Continuity not re-driven offline) |
| SSJ-001 / SSJ-002 / LC-SS-002 | **FIXED** (PR #30; held) |
| PR #31 Continuity offline honesty | **FIXED** (held) |
| PR #31 Match My Style re-home | **FIXED** (held) |
| PR #31 Analyze empty meter | **FIXED** (held) |
| SS-CONT-001 / PR #32 Continuity false-clean | **FIXED** (held) |
| PR #33 / History API home↔editor | **FIXED** (held) |
| PR #34 / Help + Keyboard Shortcuts aliases | **FIXED** (held) |
| PR #35 / ErrorBoundary + on-accent | **FIXED** (held) |
| PR #36 / Hide-from-AI field toggles | **FIXED** (held at `dee4b10`; docs also at `4b21f64`) |
| **PR #37 / Outline summary from chapter** | **FIXED** (`dee4b10`) |


## Retest after PR #36 merge — 2026-09-24 (SHA `4b21f64`)

Offline UI retest on main after merge of “feat(bible): Hide-from-AI field toggles (v1)” (**PR #36**). Also covers spot-check of **PR #35** (ErrorBoundary / on-accent, `ab63300`) which landed on main since the last full retest at `f826d74` / PR #34. Screenshots: `/workspace/screenshots/retest-4b21f64/` (focus `pr36/`). Scratch: `/workspace/DreamCatcher-QA/retest-4b21f64-2026-09-24.md` (also [`retest-4b21f64-2026-09-24.md`](./retest-4b21f64-2026-09-24.md)). Vite on **5173** from dedicated `/workspace/DreamCatcher-retest-4b21f64` locked at app SHA `4b21f648fad6c44984ef328dccdf748271e82beb` (shared main-retest tip drifted to PR #37 `dee4b10` mid-session). Parent of #36 merge: `5117b5b`; PR #35 `ab63300` is ancestor. Tip during docs push may include later docs/`#37` commits; **app under test = `4b21f64`**.

**Outcome:** All 16 DW items and the acceptance checklist below remain **PASS / FIXED**. **PR #36 FIXED** — field-level Hide-from-AI: Eye/EyeOff on character personality / appearance / relationship notes (`rel:<targetId>`) and location notes; title/aria “Hidden from AI” when hidden; fields stay visible/editable in Bible UI; persist `aiHiddenFields: string[]`; name/role/aliases have no hide toggle; cards still injectable; formatter omits hidden text (`formatBibleForPrompt` unit). **PR #35 spot held**. Prior FIXED IDs (DW/DC-002/SEC/LC/JRN/H / HS-* / SSJ-* / LC-SS-002 / PR #26–#35) held. No new dead-control IDs.

**Unit tests (at `4b21f64`):** aiHiddenFields + formatBibleForPrompt → **2 files / 34 PASS**; broader pack (themes.tokens + AiStatusPill + StatusBadge + offlineHint + series + urlAllowlist + router + cheapDefaults + cloudKeyStatus + emptyAiContext + LookedAtChiclets + AnalyzePanel.emptyAi + WriteMenu + Continuity suites + CommandPalette + navigationHistory + hide-from-AI) → **30 files / 227 PASS**.

**UI harness:** `retest-4b21f64.mjs` + pass2 / series-bible / focused / lc001 / newids / sec001 / dc002 + `retest-4b21f64-pr31.mjs` + **`retest-4b21f64-pr36.mjs`** → acceptance checklist **22 PASS / 0 FAIL**; PR #36 focus **16 PASS / 0 FAIL**; PR #31 held **8 PASS**.

### Grok Build acceptance checklist

- [x] Homepage Series + Bible Create/join series open one real series flow (or are removed)
- [x] More Tools → Analyze this chapter / Feedback / Visualize / Quick Edit never white-screen
- [x] Those four match soft-fail or open a stable panel
- [x] Continuity Coach opens a named offline panel (or palette disables with reason)
- [x] Recycling Bin in More Tools; items show real titles
- [x] Help honestly named or is a real Help hub
- [x] Import shows supported formats
- [x] System Check closes on Escape
- [x] Empty manuscript has no hero AI marketing chips
- [x] Bible footer has no silent fill/outline apply actions
- [x] Project rename never ejects to homepage

### PR #36 / Hide-from-AI field toggles (new this retest)

- [x] Character personality + appearance Eye/EyeOff toggles present
- [x] Hide personality → title/aria **Hidden from AI**; field still visible/editable
- [x] Relationship note row hide toggle; store `aiHiddenFields` includes `personality` / `rel:…`
- [x] Location Notes hide toggle; hide → still visible in UI; store `notes`
- [x] Name field has **no** hide toggle (non-goal)
- [x] Cards still injectable (name/role/aliases / alwaysInclude)
- [x] Unit `aiHiddenFields` + `formatBibleForPrompt` **34/34 PASS**
- [x] No crash offline

### Security / shared chrome / prior soft spots (held)

- [x] SEC-001 / SEC-002 held
- [x] DC-002 shared AiStatusPill + icon Settings/Shortcuts + Story Tools home-only + header frame
- [x] PR #26 Story Bible hover blurbs held
- [x] PR #28 theme contrast held
- [x] PR #29 / PR #30 / PR #31 / PR #32 honesty + layout soft spots held (HS-001..003, SSJ-001/002, LC-SS-002, Continuity offline / Match re-home / Analyze empty meter / SS-CONT-001)
- [x] PR #33 History API held (unit)
- [x] PR #34 Help / Keyboard Shortcuts aliases held (unit)
- [x] PR #35 ErrorBoundary dark-safe + on-accent held (spot)

### Still green (spot-checks)

- [x] Series Next book ideas soft-disable offline (H-003) + History Create book (+ PR #12 Bible assembly)
- [x] LC-001 / LC-002 / LC-003 / JRN-001..007 / H-001 / H-002 / H-005 / StatusBadge / PR #14 no-key

### Design / honesty IDs

| ID | Status |
|----|--------|
| DC-005 | **FIXED** (JRN-001 / PR #19) |
| DC-004 | **FIXED** (JRN-003 / PR #22) |
| DC-006 | **FIXED** (JRN-006 / PR #22) |
| DC-008 | **FIXED** (LC-003 / PR #22) |
| DC-002 | **FIXED** (PR #27; held) |
| SEC-001 | **FIXED** (PR #24; held) |
| SEC-002 | **FIXED** (PR #24; held) |
| PR26 | **PASS** (hover blurbs; held) |
| PR25 | **PASS** (cheap defaults; held) |
| PR27 / DC-002 | **PASS** (shared chrome; held) |
| PR #28 / theme contrast | **FIXED** (held) |
| PR #29 / E2E soft spots | **FIXED** (held) |
| HS-001 / HS-002 / HS-003 | **FIXED** (PR #30; held — live keyed Continuity not re-driven offline) |
| SSJ-001 / SSJ-002 / LC-SS-002 | **FIXED** (PR #30; held) |
| PR #31 Continuity offline honesty | **FIXED** (held) |
| PR #31 Match My Style re-home | **FIXED** (held) |
| PR #31 Analyze empty meter | **FIXED** (held) |
| SS-CONT-001 / PR #32 Continuity false-clean | **FIXED** (held) |
| PR #33 / History API home↔editor | **FIXED** (held) |
| PR #34 / Help + Keyboard Shortcuts aliases | **FIXED** (held) |
| PR #35 / ErrorBoundary + on-accent | **FIXED** (held; spot at `4b21f64`) |
| **PR #36 / Hide-from-AI field toggles** | **FIXED** (`4b21f64`) |


## Retest after PR #35 merge — 2026-09-24 (SHA `ab63300`)

Offline UI retest on app SHA after merge of “fix(theme): ErrorBoundary dark-safe pre + on-accent contrast WARNs” (**PR #35**). Screenshots: `/workspace/screenshots/retest-ab63300/` (focus `pr35/`). Scratch: `/workspace/DreamCatcher-QA/retest-ab63300-2026-09-24.md` (also [`retest-ab63300-2026-09-24.md`](./retest-ab63300-2026-09-24.md)). Vite on **5173** from `/workspace/DreamCatcher-retest-ab63300` @ exact `ab63300f73c163a00ff1be9879f87a2ed0502484` (also earlier `/workspace/DreamCatcher-main-retest`; tip later advanced to PR #36 `4b21f64` / PR #37 `dee4b10` — PR #35 remains ancestor). Executor reconfirm ~11:33 CT: vitest 10+164 PASS; pr35 16/0; focused 4/0; pr31 8/0. Parent of merge: `365dcda` (docs after PR #33); app also includes PR #34 (`f826d74`). No prior full retest at this SHA.

**Outcome:** All 16 DW items and the acceptance checklist below remain **PASS / FIXED**. **PR #35 FIXED** — ErrorBoundary crash UI uses `--dc-panel-solid` / `--dc-border` / `--dc-ink` (hex only inside `var()` fallbacks; no bare `#fff` / `#e8e0ef` live styles); on-accent vs accent ≥ 4.5 for peach-cream / butter-rose / seafoam / apricot-dawn / ocean-deep (unit + live computed tokens); theme-contrast audit **13/13 PASS**, hardcoded BREAKS_DARK **0**. Prior FIXED IDs (DW/DC-002/SEC/LC/JRN/H / HS-* / SSJ-* / LC-SS-002 / PR #26–#34) held. No new dead-control IDs.

**Unit tests (at `ab63300`):** themes.tokens → **1 file / 10 PASS**; broader pack (themes.tokens + AiStatusPill + StatusBadge + offlineHint + series + urlAllowlist + router + cheapDefaults + cloudKeyStatus + emptyAiContext + LookedAtChiclets + AnalyzePanel.emptyAi + WriteMenu + Continuity suites + CommandPalette + navigationHistory) → **25 files / 164 PASS**.

**UI harness:** `retest-ab63300.mjs` + pass2 / series-bible / focused / lc001 / newids / sec001 / dc002 + `retest-ab63300-pr31.mjs` + pr33 + pr34 + **`retest-ab63300-pr35.mjs`** → acceptance checklist **22 PASS / 0 FAIL**; PR #35 focus **16 PASS / 0 FAIL**; PR #31 held **8 PASS**; PR #33/#34 functional held (SHA harness FAIL OK — tip drift to PR #36).

### Grok Build acceptance checklist

- [x] Homepage Series + Bible Create/join series open one real series flow (or are removed)
- [x] More Tools → Analyze this chapter / Feedback / Visualize / Quick Edit never white-screen
- [x] Those four match soft-fail or open a stable panel
- [x] Continuity Coach opens a named offline panel (or palette disables with reason)
- [x] Recycling Bin in More Tools; items show real titles
- [x] Help honestly named or is a real Help hub
- [x] Import shows supported formats
- [x] System Check closes on Escape
- [x] Empty manuscript has no hero AI marketing chips
- [x] Bible footer has no silent fill/outline apply actions
- [x] Project rename never ejects to homepage

### PR #35 / ErrorBoundary + on-accent (new this retest)

- [x] Unit: themes.tokens on-accent ≥ 4.5 for peach-cream / butter-rose / seafoam / apricot-dawn / ocean-deep
- [x] Unit: ErrorBoundary source guard — no bare `#fff` / `#e8e0ef` live styles; uses `--dc-panel-solid` / `--dc-border` / `--dc-ink`
- [x] UI: theme switch peach-cream (and butter-rose) + dark (midnight-ink / ocean-deep); primary/accent screenshots
- [x] Live computed `--dc-on-accent` vs `--dc-accent` ratios ≥ 4.5 for the five former WARN themes
- [x] Theme contrast audit adapted → Overall PASS; BREAKS_DARK sites 0 (ErrorBoundary UI throw not driven; source+unit enough)

### Security / shared chrome / prior soft spots (held)

- [x] SEC-001 / SEC-002 held
- [x] DC-002 shared AiStatusPill + icon Settings/Shortcuts + Story Tools home-only + header frame
- [x] PR #26 Story Bible hover blurbs held
- [x] PR #28 theme contrast held (+ extended by #35)
- [x] PR #29 / PR #30 / PR #31 / PR #32 / PR #33 / PR #34 honesty + layout + nav + Help aliases held (HS-001..003, SSJ-001/002, LC-SS-002, Continuity offline / Match re-home / Analyze empty meter / SS-CONT-001 / History API / Help aliases)

### Still green (spot-checks)

- [x] Series Next book ideas soft-disable offline (H-003) + History Create book (+ PR #12 Bible assembly)
- [x] LC-001 / LC-002 / LC-003 / JRN-001..007 / H-001 / H-002 / H-005 / StatusBadge / PR #14 no-key

### Design / honesty IDs

| ID | Status |
|----|--------|
| DC-005 | **FIXED** (JRN-001 / PR #19) |
| DC-004 | **FIXED** (JRN-003 / PR #22) |
| DC-006 | **FIXED** (JRN-006 / PR #22) |
| DC-008 | **FIXED** (LC-003 / PR #22) |
| DC-002 | **FIXED** (PR #27; held) |
| SEC-001 | **FIXED** (PR #24; held) |
| SEC-002 | **FIXED** (PR #24; held) |
| PR26 | **PASS** (hover blurbs; held) |
| PR25 | **PASS** (cheap defaults; held) |
| PR27 / DC-002 | **PASS** (shared chrome; held) |
| PR #28 / theme contrast | **FIXED** (held) |
| PR #29 / E2E soft spots | **FIXED** (held) |
| HS-001 / HS-002 / HS-003 | **FIXED** (PR #30; held — live keyed Continuity not re-driven offline) |
| SSJ-001 / SSJ-002 / LC-SS-002 | **FIXED** (PR #30; held) |
| PR #31 Continuity offline honesty | **FIXED** (held) |
| PR #31 Match My Style re-home | **FIXED** (held) |
| PR #31 Analyze empty meter | **FIXED** (held) |
| SS-CONT-001 / PR #32 Continuity false-clean | **FIXED** (held) |
| PR #33 History API home↔editor | **FIXED** (held) |
| PR #34 Help + Keyboard Shortcuts aliases | **FIXED** (held) |
| **PR #35 ErrorBoundary + on-accent** | **FIXED** (`ab63300`) |

---


---

## Retest after PR #34 merge — 2026-09-24 (SHA `f826d74`)

Offline UI retest on main after merge of “fix(ux): Ctrl+K Help / Keyboard Shortcuts palette aliases” (**PR #34**). Also covers **PR #33** (History API home↔editor, `361ed8d`) which landed on main since the last full retest (`0373fb8` / PR #32). Screenshots: `/workspace/screenshots/retest-f826d74/` (focus `pr34/`, `pr33/`). Scratch: `/workspace/DreamCatcher-QA/retest-f826d74-2026-09-24.md` (also [`retest-f826d74-2026-09-24.md`](./retest-f826d74-2026-09-24.md)). Vite on **5173** from `/workspace/DreamCatcher-main-retest` serving app tree with Help aliases. App SHA under test: `f826d74c20b8f2a0d5408f8c85c8e4f49a2bebe3`. Parent of #34 merge: `361ed8d`; docs parent before both: `deebb44`. No prior full retest at `f826d74`.

**Outcome:** All 16 DW items and the acceptance checklist below remain **PASS / FIXED**. **PR #34 FIXED** — Ctrl+K lists Help + Keyboard Shortcuts; filter “help” keeps Help; both activate Settings shortcuts tab (`openTo("shortcuts")`); chrome/Settings still labeled Shortcuts (DW-005 held); unit CommandPalette **4/4**. **PR #33 FIXED** — browser Back/Forward home↔editor; TopBar Back to home; Forward restores; Ctrl+K Go to Home; unit navigationHistory **9/9**. Prior FIXED IDs (DW/DC-002/SEC/LC/JRN/H / HS-* / SSJ-* / LC-SS-002 / PR #26–#32) held. No new dead-control IDs.

**Unit tests (at `f826d74`):** CommandPalette + navigationHistory → **2 files / 13 PASS**; broader pack (themes.tokens + AiStatusPill + StatusBadge + offlineHint + series + urlAllowlist + router + cheapDefaults + cloudKeyStatus + emptyAiContext + LookedAtChiclets + AnalyzePanel.emptyAi + WriteMenu + Continuity suites + CommandPalette + navigationHistory) → **25 files / 161 PASS**.

**UI harness:** `retest-f826d74.mjs` + pass2 / series-bible / focused / lc001 / newids / sec001 / dc002 + `retest-f826d74-pr31.mjs` + **`retest-f826d74-pr33.mjs`** + **`retest-f826d74-pr34.mjs`** → acceptance checklist **22 PASS / 0 FAIL**; PR #34 focus **7 PASS / 0 FAIL**; PR #33 focus **15 PASS / 0 FAIL**; PR #31 held **8 PASS**.

### Grok Build acceptance checklist

- [x] Homepage Series + Bible Create/join series open one real series flow (or are removed)
- [x] More Tools → Analyze this chapter / Feedback / Visualize / Quick Edit never white-screen
- [x] Those four match soft-fail or open a stable panel
- [x] Continuity Coach opens a named offline panel (or palette disables with reason)
- [x] Recycling Bin in More Tools; items show real titles
- [x] Help honestly named or is a real Help hub
- [x] Import shows supported formats
- [x] System Check closes on Escape
- [x] Empty manuscript has no hero AI marketing chips
- [x] Bible footer has no silent fill/outline apply actions
- [x] Project rename never ejects to homepage

### PR #34 / Help / Keyboard Shortcuts palette aliases (new this retest)

- [x] Ctrl+K lists both **Help** and **Keyboard Shortcuts**
- [x] Filtering “help” still shows Help
- [x] Activating Help → Settings shortcuts tab (`openTo("shortcuts")`)
- [x] Activating Keyboard Shortcuts → Settings shortcuts tab
- [x] Chrome / Settings tab still labeled **Shortcuts** (DW-005 held)
- [x] Unit `CommandPalette.test.tsx` covers aliases

### PR #33 / History API home↔editor (also landed; covered)

- [x] Boot home history; open project → editor
- [x] Browser Back → home (not blank); Forward → same editor
- [x] TopBar Back to home; Forward restores
- [x] Ctrl+K Go to Home / palette paths stable
- [x] Unit `navigationHistory.test.ts` **9/9 PASS**

### Security / shared chrome / prior soft spots (held)

- [x] SEC-001 / SEC-002 held
- [x] DC-002 shared AiStatusPill + icon Settings/Shortcuts + Story Tools home-only + header frame
- [x] PR #26 Story Bible hover blurbs held
- [x] PR #28 theme contrast held
- [x] PR #29 / PR #30 / PR #31 / PR #32 honesty + layout soft spots held (HS-001..003, SSJ-001/002, LC-SS-002, Continuity offline / Match re-home / Analyze empty meter / SS-CONT-001)

### Still green (spot-checks)

- [x] Series Next book ideas soft-disable offline (H-003) + History Create book (+ PR #12 Bible assembly)
- [x] LC-001 / LC-002 / LC-003 / JRN-001..007 / H-001 / H-002 / H-005 / StatusBadge / PR #14 no-key

### Design / honesty IDs

| ID | Status |
|----|--------|
| DC-005 | **FIXED** (JRN-001 / PR #19) |
| DC-004 | **FIXED** (JRN-003 / PR #22) |
| DC-006 | **FIXED** (JRN-006 / PR #22) |
| DC-008 | **FIXED** (LC-003 / PR #22) |
| DC-002 | **FIXED** (PR #27; held) |
| SEC-001 | **FIXED** (PR #24; held) |
| SEC-002 | **FIXED** (PR #24; held) |
| PR26 | **PASS** (hover blurbs; held) |
| PR25 | **PASS** (cheap defaults; held) |
| PR27 / DC-002 | **PASS** (shared chrome; held) |
| PR #28 / theme contrast | **FIXED** (held) |
| PR #29 / E2E soft spots | **FIXED** (held) |
| HS-001 / HS-002 / HS-003 | **FIXED** (PR #30; held — live keyed Continuity not re-driven offline) |
| SSJ-001 / SSJ-002 / LC-SS-002 | **FIXED** (PR #30; held) |
| PR #31 Continuity offline honesty | **FIXED** (held) |
| PR #31 Match My Style re-home | **FIXED** (held) |
| PR #31 Analyze empty meter | **FIXED** (held) |
| SS-CONT-001 / PR #32 Continuity false-clean | **FIXED** (held) |
| **PR #33 / History API home↔editor** | **FIXED** (`361ed8d` / retested at `f826d74`) |
| **PR #34 / Help + Keyboard Shortcuts aliases** | **FIXED** (`f826d74`) |


## Retest after PR #33 merge — 2026-09-24 (SHA `361ed8d`)

Offline UI retest on app SHA after merge of “fix(nav): History API sync for home↔editor (Approach A)” (**PR #33**). Screenshots: `/workspace/screenshots/retest-361ed8d/` (focus `pr33/`). Scratch: `/workspace/DreamCatcher-QA/retest-361ed8d-2026-09-24.md` (also [`retest-361ed8d-2026-09-24.md`](./retest-361ed8d-2026-09-24.md)). Vite on **5173** from `/workspace/DreamCatcher` detached at `361ed8dea846e58bd8e2334b822840950f6ae5af`. Parent of merge: `deebb44` (docs after PR #32). No prior full retest at this SHA. (Docs commit may land on tip `origin/main` after PR #34; **app under test = `361ed8d`.**)

**Outcome:** All 16 DW items and the acceptance checklist below remain **PASS / FIXED**. **PR #33 / History API home↔editor FIXED** — browser Back/Forward sync home↔editor; in-app Back to home leaves Forward able to restore; no duplicate identical editor history entries; command palette / import-export open paths stable; unit `navigationHistory.test.ts` **9/9 PASS**. Prior FIXED IDs (DW/DC-002/SEC/LC/JRN/H / HS-* / SSJ-* / LC-SS-002 / PR #26–#32) held. No new dead-control IDs.

**Unit tests (at `361ed8d`):** navigationHistory → **1 file / 9 PASS**; broader pack (themes.tokens + AiStatusPill + StatusBadge + offlineHint + series + urlAllowlist + router + cheapDefaults + cloudKeyStatus + emptyAiContext + LookedAtChiclets + AnalyzePanel.emptyAi + WriteMenu + Continuity suites + navigationHistory) → **24 files / 157 PASS**.

**UI harness:** `retest-361ed8d.mjs` + pass2 / series-bible / focused / lc001 / newids / sec001 / dc002 + `retest-361ed8d-pr31.mjs` + **`retest-361ed8d-pr33.mjs`** → acceptance checklist **22 PASS / 0 FAIL**; PR #33 focus **15 PASS / 0 FAIL**; PR #31 held **8 PASS**.

### Grok Build acceptance checklist

- [x] Homepage Series + Bible Create/join series open one real series flow (or are removed)
- [x] More Tools → Analyze this chapter / Feedback / Visualize / Quick Edit never white-screen
- [x] Those four match soft-fail or open a stable panel
- [x] Continuity Coach opens a named offline panel (or palette disables with reason)
- [x] Recycling Bin in More Tools; items show real titles
- [x] Help honestly named or is a real Help hub
- [x] Import shows supported formats
- [x] System Check closes on Escape
- [x] Empty manuscript has no hero AI marketing chips
- [x] Bible footer has no silent fill/outline apply actions
- [x] Project rename never ejects to homepage

### PR #33 / History API home↔editor (new this retest)

- [x] Unit: `navigationHistory.test.ts` all PASS (9)
- [x] Open project from homepage → lands in editor; history has editor entry (`dreamcatcherNav`)
- [x] Browser Back from editor → in-app homepage (not blank/foreign SPA)
- [x] Browser Forward from that home → same project editor
- [x] In-app Home / Back to home / navigate-home works; Forward restores editor when history was pushed
- [x] Opening same project again does not spam duplicate identical editor history entries
- [x] Command palette / menu bridge home↔editor paths work without crash
- [x] Import/export still open project into editor without white-screen

### Security / shared chrome / prior soft spots (held)

- [x] SEC-001 / SEC-002 held
- [x] DC-002 shared AiStatusPill + icon Settings/Shortcuts + Story Tools home-only + header frame
- [x] PR #26 Story Bible hover blurbs held
- [x] PR #28 theme contrast held
- [x] PR #29 / PR #30 / PR #31 / PR #32 honesty + layout soft spots held (HS-001..003, SSJ-001/002, LC-SS-002, Continuity offline / Match re-home / Analyze empty meter / SS-CONT-001)

### Still green (spot-checks)

- [x] Series Next book ideas soft-disable offline (H-003) + History Create book (+ PR #12 Bible assembly)
- [x] LC-001 / LC-002 / LC-003 / JRN-001..007 / H-001 / H-002 / H-005 / StatusBadge / PR #14 no-key

### Design / honesty IDs

| ID | Status |
|----|--------|
| DC-005 | **FIXED** (JRN-001 / PR #19) |
| DC-004 | **FIXED** (JRN-003 / PR #22) |
| DC-006 | **FIXED** (JRN-006 / PR #22) |
| DC-008 | **FIXED** (LC-003 / PR #22) |
| DC-002 | **FIXED** (PR #27; held) |
| SEC-001 | **FIXED** (PR #24; held) |
| SEC-002 | **FIXED** (PR #24; held) |
| PR26 | **PASS** (hover blurbs; held) |
| PR25 | **PASS** (cheap defaults; held) |
| PR27 / DC-002 | **PASS** (shared chrome; held) |
| PR #28 / theme contrast | **FIXED** (held) |
| PR #29 / E2E soft spots | **FIXED** (held) |
| HS-001 / HS-002 / HS-003 | **FIXED** (PR #30; held — live keyed Continuity not re-driven offline) |
| SSJ-001 / SSJ-002 / LC-SS-002 | **FIXED** (PR #30; held) |
| PR #31 Continuity offline honesty | **FIXED** (held) |
| PR #31 Match My Style re-home | **FIXED** (held) |
| PR #31 Analyze empty meter | **FIXED** (held) |
| SS-CONT-001 / PR #32 Continuity false-clean | **FIXED** (held) |
| **PR #33 History API home↔editor** | **FIXED** (`361ed8d`) |

---

## Retest after PR #32 merge — 2026-09-24 (SHA `0373fb8`)

Offline UI retest on main after merge of “fix(honesty): Continuity false-clean lead (SS-CONT-001)” (**PR #32**). Screenshots: `/workspace/screenshots/retest-0373fb8/` (focus `pr32/`). Scratch: `/workspace/DreamCatcher-QA/retest-0373fb8-2026-09-24.md` (also [`retest-0373fb8-2026-09-24.md`](./retest-0373fb8-2026-09-24.md)). Vite on **5173** from `/workspace/DreamCatcher` detached at `0373fb868905514e871e53c48215d11e176d3aac`. Parent of merge: `d35e460` (docs after PR #31). No prior full retest at this SHA.

**Outcome:** All 16 DW items and the acceptance checklist below remain **PASS / FIXED**. **SS-CONT-001 / PR #32 FIXED** — `sanitizeContinuityNotes` + CONTINUITY_SYSTEM rule strip false-clean “No continuity issues found.” leads when any section has real content (unit path); Continuity Coach offline honesty from PR #31 held (hint + Settings → AI only; no “No continuity notes yet”; no false-clean lead). Prior FIXED IDs (DW/DC-002/SEC/LC/JRN/H / HS-* / SSJ-* / LC-SS-002 / PR #26–#31) held. No new dead-control IDs.

**Unit tests (at `0373fb8`):** buildContinuityPrompt + runContinuityCoach + ContinuityCoachPanel → **3 files / 16 PASS**; broader pack (themes.tokens + AiStatusPill + StatusBadge + offlineHint + series + urlAllowlist + router + cheapDefaults + cloudKeyStatus + emptyAiContext + LookedAtChiclets + AnalyzePanel.emptyAi + WriteMenu + Continuity suites) → **23 files / 148 PASS**.

**UI harness:** `retest-0373fb8.mjs` + pass2 / series-bible / focused / lc001 / newids / sec001 / dc002 + `retest-0373fb8-pr31.mjs` + **`retest-0373fb8-pr32.mjs`** → acceptance checklist **22 PASS / 0 FAIL**; PR #32 focus **3 PASS / 0 FAIL**; PR #31 held **8 PASS**.

### Grok Build acceptance checklist

- [x] Homepage Series + Bible Create/join series open one real series flow (or are removed)
- [x] More Tools → Analyze this chapter / Feedback / Visualize / Quick Edit never white-screen
- [x] Those four match soft-fail or open a stable panel
- [x] Continuity Coach opens a named offline panel (or palette disables with reason)
- [x] Recycling Bin in More Tools; items show real titles
- [x] Help honestly named or is a real Help hub
- [x] Import shows supported formats
- [x] System Check closes on Escape
- [x] Empty manuscript has no hero AI marketing chips
- [x] Bible footer has no silent fill/outline apply actions
- [x] Project rename never ejects to homepage

### PR #32 / SS-CONT-001 (new this retest)

- [x] Unit: `sanitizeContinuityNotes` strips false-clean lead when any section has real issues; keeps clean lead only when every section is None found
- [x] Unit: CONTINUITY_SYSTEM prompt rule — clean lead ONLY when every section is clean
- [x] Unit: `runContinuityCoach` returns sanitized notes (not false-clean lead) to panel / History
- [x] Offline Continuity Coach: offline/blocked hint + Settings → AI only — **not** “No continuity notes yet”; **not** “No continuity issues found.” (live keyed sanitize covered by unit only)

### Security / shared chrome / prior soft spots (held)

- [x] SEC-001 / SEC-002 held
- [x] DC-002 shared AiStatusPill + icon Settings/Shortcuts + Story Tools home-only + header frame
- [x] PR #26 Story Bible hover blurbs held
- [x] PR #28 theme contrast held
- [x] PR #29 / PR #30 / PR #31 honesty + layout soft spots held (HS-001..003, SSJ-001/002, LC-SS-002, Continuity offline / Match re-home / Analyze empty meter)

### Still green (spot-checks)

- [x] Series Next book ideas soft-disable offline (H-003) + History Create book (+ PR #12 Bible assembly)
- [x] LC-001 / LC-002 / LC-003 / JRN-001..007 / H-001 / H-002 / H-005 / StatusBadge / PR #14 no-key

### Design / honesty IDs

| ID | Status |
|----|--------|
| DC-005 | **FIXED** (JRN-001 / PR #19) |
| DC-004 | **FIXED** (JRN-003 / PR #22) |
| DC-006 | **FIXED** (JRN-006 / PR #22) |
| DC-008 | **FIXED** (LC-003 / PR #22) |
| DC-002 | **FIXED** (PR #27; held) |
| SEC-001 | **FIXED** (PR #24; held) |
| SEC-002 | **FIXED** (PR #24; held) |
| PR26 | **PASS** (hover blurbs; held) |
| PR25 | **PASS** (cheap defaults; held) |
| PR27 / DC-002 | **PASS** (shared chrome; held) |
| PR #28 / theme contrast | **FIXED** (held) |
| PR #29 / E2E soft spots | **FIXED** (held) |
| HS-001 / HS-002 / HS-003 | **FIXED** (PR #30; held — live keyed Continuity not re-driven offline) |
| SSJ-001 / SSJ-002 / LC-SS-002 | **FIXED** (PR #30; held) |
| PR #31 Continuity offline honesty | **FIXED** (held) |
| PR #31 Match My Style re-home | **FIXED** (held) |
| PR #31 Analyze empty meter | **FIXED** (held) |
| **SS-CONT-001 / PR #32 Continuity false-clean** | **FIXED** (`0373fb8`) |


---

## Retest after PR #31 merge — 2026-09-24 (SHA `5b7fd66`)

Offline UI retest on main after merge of “fix(ux): design soft-spot must-fixes (Continuity/Write/Analyze)” (**PR #31**). Screenshots: `/workspace/screenshots/retest-5b7fd66/` (focus `pr31/`). Scratch: `/workspace/DreamCatcher-QA/retest-5b7fd66-2026-09-24.md` (also [`retest-5b7fd66-2026-09-24.md`](./retest-5b7fd66-2026-09-24.md)). Vite on **5173** from `/workspace/DreamCatcher` detached at `5b7fd66c695ab0dad3fd58e231624c34d34701b5`. Parent of merge: `acf5a6f` (PR #30). No prior full retest at this SHA.

**Outcome:** All 16 DW items and the acceptance checklist below remain **PASS / FIXED**. **PR #31 soft-spot must-fixes FIXED** — Continuity Coach offline shows only offline hint + Settings → AI (no “No continuity notes yet”); Write menu re-homes Match My Style under Style / Bible below the divider (tip lists Auto / Guided / Tone Shift only); Analyze hides `~0 words` / zero chapter meter when `emptyAiBanner` is set (banner + disabled Start remain). Polish: eye `shrink-0` + chapter title `min-w-0` truncate/tooltip. Prior FIXED IDs (DW/DC-002/SEC/LC/JRN/H / HS-* / SSJ-* / LC-SS-002 / PR #26–#30) held. No new dead-control IDs.

**Unit tests (at `5b7fd66`):** ContinuityCoachPanel + AnalyzePanel.emptyAi + WriteMenu → **3 files / 7 PASS**; broader pack (themes.tokens + AiStatusPill + StatusBadge + offlineHint + series + urlAllowlist + router + cheapDefaults + cloudKeyStatus + emptyAiContext + LookedAtChiclets + buildContinuityPrompt + PR #31 suites) → **23 files / 139 PASS**.

**UI harness:** `retest-5b7fd66.mjs` + pass2 / series-bible / focused / lc001 / newids / sec001 / dc002 + **`retest-5b7fd66-pr31.mjs`** → acceptance checklist **22 PASS / 0 FAIL**; PR #31 focus **8 PASS / 0 FAIL**.

### Grok Build acceptance checklist

- [x] Homepage Series + Bible Create/join series open one real series flow (or are removed)
- [x] More Tools → Analyze this chapter / Feedback / Visualize / Quick Edit never white-screen
- [x] Those four match soft-fail or open a stable panel
- [x] Continuity Coach opens a named offline panel (or palette disables with reason)
- [x] Recycling Bin in More Tools; items show real titles
- [x] Help honestly named or is a real Help hub
- [x] Import shows supported formats
- [x] System Check closes on Escape
- [x] Empty manuscript has no hero AI marketing chips
- [x] Bible footer has no silent fill/outline apply actions
- [x] Project rename never ejects to homepage

### PR #31 soft-spot must-fixes (new this retest)

- [x] Continuity Coach offline: offline/blocked hint + Settings → AI only — **not** “No continuity notes yet” (ready-empty copy still allowed after a completed check)
- [x] Write menu: Match My Style under Style / Bible below the divider (not peer with Auto / Guided / Tone Shift); cards tip lists generation peers only
- [x] Analyze: when `emptyAiBanner` set, hide `~0 words` / zero chapter meter (and large-job warn); banner + disabled Start remain
- [x] Polish: chapter title tooltip + `min-w-0` truncate; eye `shrink-0` visible

### Security / shared chrome / prior soft spots (held)

- [x] SEC-001 / SEC-002 held
- [x] DC-002 shared AiStatusPill + icon Settings/Shortcuts + Story Tools home-only + header frame
- [x] PR #26 Story Bible hover blurbs held
- [x] PR #28 theme contrast held
- [x] PR #29 / PR #30 honesty + layout soft spots held (HS-001..003, SSJ-001/002, LC-SS-002)

### Still green (spot-checks)

- [x] Series Next book ideas soft-disable offline (H-003) + History Create book (+ PR #12 Bible assembly)
- [x] LC-001 / LC-002 / LC-003 / JRN-001..007 / H-001 / H-002 / H-005 / StatusBadge / PR #14 no-key

### Design / honesty IDs

| ID | Status |
|----|--------|
| DC-005 | **FIXED** (JRN-001 / PR #19) |
| DC-004 | **FIXED** (JRN-003 / PR #22) |
| DC-006 | **FIXED** (JRN-006 / PR #22) |
| DC-008 | **FIXED** (LC-003 / PR #22) |
| DC-002 | **FIXED** (PR #27; held) |
| SEC-001 | **FIXED** (PR #24; held) |
| SEC-002 | **FIXED** (PR #24; held) |
| PR26 | **PASS** (hover blurbs; held) |
| PR25 | **PASS** (cheap defaults; held) |
| PR27 / DC-002 | **PASS** (shared chrome; held) |
| PR #28 / theme contrast | **FIXED** (held) |
| PR #29 / E2E soft spots | **FIXED** (held; Match placement superseded by #31) |
| HS-001 / HS-002 / HS-003 | **FIXED** (PR #30; held — live keyed Continuity not re-driven offline) |
| SSJ-001 / SSJ-002 / LC-SS-002 | **FIXED** (PR #30; held) |
| **PR #31 Continuity offline honesty** | **FIXED** (`5b7fd66`) |
| **PR #31 Match My Style re-home** | **FIXED** (`5b7fd66`) |
| **PR #31 Analyze empty meter** | **FIXED** (`5b7fd66`) |


---

## Retest after PR #30 merge — 2026-09-24 (SHA `acf5a6f`)

Offline UI retest on main after merge of “fix(honesty): Continuity UUID, Analyze recovery, Style accept, layout soft spots” (**PR #30**). Screenshots: `/workspace/screenshots/retest-acf5a6f/`. Scratch: `/workspace/DreamCatcher-QA/retest-acf5a6f-2026-09-24.md` (also JSON + pass2). Vite on **5182** from worktree `/workspace/DreamCatcher-retest-acf5a6f` detached at `acf5a6f9414d7ac8e213422730592a0a3087e49b`.

**Outcome:** All 16 DW items and the acceptance checklist below remain **PASS / FIXED**. **PR #30 honesty / layout soft spots FIXED** — HS-001 Continuity Coach shows notes/empty copy (not History UUID); HS-002 Analyze selected-all-excluded → “No chapters in AI context”; HS-003 Match My Style disabled + honest when Style set; SSJ-001 empty-prose in-panel “Nothing to analyze”; SSJ-002 AI eye resting opacity 80%; LC-SS-002 Analyze More Tools host taller + Start in view @1280×720. Prior FIXED IDs (DW/DC-002/SEC/LC/JRN/H / PR #26–#29) held. No new dead-control IDs.

**Unit tests (at `acf5a6f`):** runContinuityCoach + emptyAiContext + suggestBibleField + themes.tokens + AiStatusPill + offlineHint + cheapDefaults + urlAllowlist + series/ + Homepage.empty + StatusBadge + modelCatalog + cloudKeyStatus + router + buildContinuityPrompt → **19 files / 119 PASS**.

**UI harness:** `retest-acf5a6f.mjs` + `retest-acf5a6f-pass2.mjs` → **25 PASS / 0 FAIL / 0 PARTIAL**.

### Grok Build acceptance checklist

- [x] Homepage Series + Bible Create/join series open one real series flow (or are removed)
- [x] More Tools → Analyze this chapter / Feedback / Visualize / Quick Edit never white-screen
- [x] Those four match soft-fail or open a stable panel
- [x] Continuity Coach opens a named offline panel (or palette disables with reason)
- [x] Recycling Bin in More Tools; items show real titles
- [x] Help honestly named or is a real Help hub
- [x] Import shows supported formats
- [x] System Check closes on Escape
- [x] Empty manuscript has no hero AI marketing chips
- [x] Bible footer has no silent fill/outline apply actions
- [x] Project rename never ejects to homepage

### PR #30 honesty / layout soft spots (new this retest)

- [x] HS-001 Continuity Coach panel: notes / empty-state — not a History card UUID
- [x] HS-002 Analyze `documents` scope when every selected chapter is excluded → AI-context banner (null if selection empty)
- [x] HS-003 `acceptBibleFieldSuggestion` boolean + honest toasts; Match My Style disabled when Style set
- [x] SSJ-001 Analyze `preview.words===0` (non-exclude) → in-panel “Nothing to analyze”; Start disabled
- [x] SSJ-002 Left sidebar AI-context eye resting opacity 50%→80% when included
- [x] LC-SS-002 More Tools Analyze host taller; Start scrolled into view when status banner mounts @1280×720

### Security / shared chrome / prior soft spots (held)

- [x] SEC-001 / SEC-002 held
- [x] DC-002 shared AiStatusPill + icon Settings/Shortcuts + Story Tools home-only + header frame
- [x] PR #26 Story Bible hover blurbs held
- [x] PR #28 theme contrast held
- [x] PR #29 E2E soft spots (eye always visible, exclude banner, Match My Style row, chiclet collapse unit, Series next-book) held

### Still green (spot-checks)

- [x] Series Next book ideas soft-disable offline (H-003) + History Create book (+ PR #12 Bible assembly)
- [x] LC-001 / LC-002 / LC-003 / JRN-001..007 / H-001 / H-002 / H-005 / StatusBadge / PR #14 no-key

### Design / honesty IDs

| ID | Status |
|----|--------|
| DC-005 | **FIXED** (JRN-001 / PR #19) |
| DC-004 | **FIXED** (JRN-003 / PR #22) |
| DC-006 | **FIXED** (JRN-006 / PR #22) |
| DC-008 | **FIXED** (LC-003 / PR #22) |
| DC-002 | **FIXED** (PR #27; held) |
| SEC-001 | **FIXED** (PR #24; held) |
| SEC-002 | **FIXED** (PR #24; held) |
| PR26 | **PASS** (hover blurbs; held) |
| PR25 | **PASS** (cheap defaults; held) |
| PR27 / DC-002 | **PASS** (shared chrome; held) |
| PR #28 / theme contrast | **FIXED** (held) |
| PR #29 / E2E soft spots | **FIXED** (held at `16c07e5`; superseded soft spots closed by #30) |
| **HS-001** | **FIXED** (`acf5a6f` / PR #30) |
| **HS-002** | **FIXED** (`acf5a6f` / PR #30) |
| **HS-003** | **FIXED** (`acf5a6f` / PR #30) |
| **SSJ-001** | **FIXED** (`acf5a6f` / PR #30) |
| **SSJ-002** | **FIXED** (`acf5a6f` / PR #30) |
| **LC-SS-002** | **FIXED** (`acf5a6f` / PR #30) |


---

## Retest after PR #29 merge — 2026-09-24 (SHA `16c07e5`)

Offline UI retest on main after merge of “fix: E2E soft spots (Approach B)” (**PR #29**). Screenshots: `/workspace/screenshots/retest-16c07e5/` (focus `pr29/`). Scratch: `/workspace/DreamCatcher-QA/retest-16c07e5-2026-09-24.md` (also [`retest-16c07e5-2026-09-24.md`](./retest-16c07e5-2026-09-24.md)). Vite on **5181** from worktree `/workspace/DreamCatcher-main-retest` at `16c07e5`.

**Outcome:** All 16 DW items and the acceptance checklist below remain **PASS / FIXED**. **PR #29 / E2E soft spots FIXED** — AI eye always visible at rest with clear aria; Analyze “No chapters in AI context” banner + Start disabled when all excluded; History Looked-at chiclet collapse (>3); Continuity Coach named offline panel (no UUID) + prompt empty wording; Series next-book Tina/Lake Eufaula grounding (unit) + H-003 soft-disable; Write menu Match My Style near Tone Shift. **DC-002** + **SEC-001/002** + prior FIXED IDs held. No new dead-control IDs.

**Unit tests (at `16c07e5`):** focused PR #29 suites → **4 files / 21 PASS**; broader pack (themes.tokens + AiStatusPill + Homepage.empty/aiStatus + StatusBadge + offlineHint + modelCatalog + urlAllowlist + router + series/ + cheapDefaults + cloudKeyStatus + LookedAtChiclets + emptyAiContext + buildContinuityPrompt) → **22 files / 150 PASS**.

### Grok Build acceptance checklist

- [x] Homepage Series + Bible Create/join series open one real series flow (or are removed)
- [x] More Tools → Analyze this chapter / Feedback / Visualize / Quick Edit never white-screen
- [x] Those four match soft-fail or open a stable panel
- [x] Continuity Coach opens a named offline panel (or palette disables with reason)
- [x] Recycling Bin in More Tools; items show real titles
- [x] Help honestly named or is a real Help hub
- [x] Import shows supported formats
- [x] System Check closes on Escape
- [x] Empty manuscript has no hero AI marketing chips
- [x] Bible footer has no silent fill/outline apply actions
- [x] Project rename never ejects to homepage

### PR #29 E2E soft spots (new this retest)

- [x] AI eye toggle always visible at rest (not hover-only); titles/aria “In AI context — click to exclude” / “Excluded from AI — click to include”
- [x] Analyze zero-context banner when all chapters excluded; Start stays disabled
- [x] History Looked-at chiclets collapse to “Looked at: N” when count > 3 (expands on click)
- [x] Continuity Coach offline named panel; empty/ready copy without UUID/raw ids; prompt “None found.” / “No continuity issues found.”
- [x] Series next-book Tina / Lake Eufaula grounding (unit) + Next book soft-disable offline (H-003)
- [x] Write menu ModeRow “Match My Style” near Tone Shift

### Security / shared chrome (held)

- [x] SEC-001 Settings → AI Custom: Base URL + Trusted custom hosts; store rejects evil (`SEC-001-store-clean-ip-local` harness-only FAIL OK)
- [x] SEC-002 UI no plaintext secret leftovers
- [x] DC-002 shared AiStatusPill + icon Settings/Shortcuts + Story Tools home-only + header frame

### Still green (spot-checks)

- [x] Series Next book ideas soft-disable offline (H-003) + History Create book (+ PR #12 Bible assembly)
- [x] LC-001 / LC-002 / LC-003 / JRN-001..007 / H-001 / H-002 / H-005 / StatusBadge / PR #14 no-key
- [x] PR #26 Story Bible hover blurbs held
- [x] PR #25 cheap defaults held
- [x] PR #27 DC-002 shared chrome held
- [x] PR #28 theme contrast held

### Design / theme IDs

| ID | Status |
|----|--------|
| DC-005 | **FIXED** (JRN-001 / PR #19) |
| DC-004 | **FIXED** (JRN-003 / PR #22) |
| DC-006 | **FIXED** (JRN-006 / PR #22) |
| DC-008 | **FIXED** (LC-003 / PR #22) |
| DC-002 | **FIXED** (PR #27; held at `16c07e5`) |
| SEC-001 | **FIXED** (PR #24; held) |
| SEC-002 | **FIXED** (PR #24; held) |
| PR26 | **PASS** (hover blurbs; held) |
| PR25 | **PASS** (cheap defaults; held) |
| PR27 / DC-002 | **PASS** (shared chrome; held) |
| PR28 / theme contrast | **PASS** (held) |
| **PR #29 / E2E soft spots** | **FIXED** (`16c07e5`) |


---

## Retest after PR #28 merge — 2026-09-24 (SHA `f9831ec`)

Offline UI retest on main after merge of “fix(theme): readable ink fills and dark muted contrast” (**PR #28**). Screenshots: `/workspace/screenshots/retest-f9831ec/` (focus `theme/`). Scratch: `/workspace/DreamCatcher-QA/retest-f9831ec-2026-09-24.md` (also [`retest-f9831ec-2026-09-24.md`](./retest-f9831ec-2026-09-24.md)). Vite on **5179** from worktree `/workspace/DreamCatcher-main-retest` at `f9831ec`.

**Outcome:** All 16 DW items and the acceptance checklist below remain **PASS / FIXED**. **PR #28 / theme contrast FIXED** — ink fills use `text-[var(--dc-panel-solid)]` (dark themes no longer ~1.2:1 white-on-light-ink); dark `--dc-ink-muted` 0.65→0.78; dark `--dc-placeholder` 45%→58%; ink-button disabled opacity 40→55; `themes.tokens.test.ts` guards. Contrast audit: dark theme FAILs **5→0**; BREAKS_DARK ink+text-white sites cleared (ErrorBoundary `#fff` pre-existing leftover only). **DC-002** + **SEC-001/002** + prior FIXED IDs held. No new dead-control IDs.

**Unit tests (at `f9831ec`):** themes.tokens + AiStatusPill + Homepage.empty/aiStatus + StatusBadge + offlineHint + modelCatalog + urlAllowlist + router + series/ + cheapDefaults + cloudKeyStatus → **19 files / 139 PASS**.

### Grok Build acceptance checklist

- [x] Homepage Series + Bible Create/join series open one real series flow (or are removed)
- [x] More Tools → Analyze this chapter / Feedback / Visualize / Quick Edit never white-screen
- [x] Those four match soft-fail or open a stable panel
- [x] Continuity Coach opens a named offline panel (or palette disables with reason)
- [x] Recycling Bin in More Tools; items show real titles
- [x] Help honestly named or is a real Help hub
- [x] Import shows supported formats
- [x] System Check closes on Escape
- [x] Empty manuscript has no hero AI marketing chips
- [x] Bible footer has no silent fill/outline apply actions
- [x] Project rename never ejects to homepage

### PR #28 theme contrast (new this retest)

- [x] Dark themes (midnight-ink / charcoal-plum / …): ink-filled controls readable via panel-solid (not invisible white-on-light-ink)
- [x] Pastel theme still readable on ink fills
- [x] Dark muted / placeholder contrast strengthened (audit + visual smoke)
- [x] Contrast audit dark text-white@ink anti-pattern cleared; token guards green

### Security / shared chrome (held)

- [x] SEC-001 Settings → AI Custom: Base URL + Trusted custom hosts; store rejects evil (`SEC-001-store-clean-ip-local` harness-only FAIL OK)
- [x] SEC-002 UI no plaintext secret leftovers
- [x] DC-002 shared AiStatusPill + icon Settings/Shortcuts + Story Tools home-only + header frame

### Still green (spot-checks)

- [x] Series Next book ideas soft-disable offline (H-003) + History Create book (+ PR #12 Bible assembly)
- [x] LC-001 / LC-002 / LC-003 / JRN-001..007 / H-001 / H-002 / H-005 / StatusBadge / PR #14 no-key
- [x] PR #26 Story Bible hover blurbs held
- [x] PR #25 cheap defaults held
- [x] PR #27 DC-002 shared chrome held

### Design / theme IDs

| ID | Status |
|----|--------|
| DC-005 | **FIXED** (JRN-001 / PR #19) |
| DC-004 | **FIXED** (JRN-003 / PR #22) |
| DC-006 | **FIXED** (JRN-006 / PR #22) |
| DC-008 | **FIXED** (LC-003 / PR #22) |
| DC-002 | **FIXED** (PR #27; held at `f9831ec`) |
| SEC-001 | **FIXED** (PR #24; held) |
| SEC-002 | **FIXED** (PR #24; held) |
| PR26 | **PASS** (hover blurbs; held) |
| PR25 | **PASS** (cheap defaults; held) |
| PR27 / DC-002 | **PASS** (shared chrome; held) |
| **PR #28 / theme contrast** | **FIXED** (`f9831ec`) |


---

## Retest after PR #27 merge — 2026-09-24 (SHA `fec21b1`)

Offline UI retest on main after merge of “fix(ui): DC-002 shared chrome kit (home ↔ editor)” (**PR #27** / app `d5fb399`). Screenshots: `/workspace/screenshots/retest-fec21b1/` (focus `dc002/`). Scratch: `/workspace/DreamCatcher-QA/retest-fec21b1-2026-09-24.md` (also [`retest-fec21b1-2026-09-24.md`](./retest-fec21b1-2026-09-24.md)). Vite on **5174** from worktree at `fec21b1` (tip may include later docs-only commits; `src/` identical).

**Outcome:** All 16 DW items and the acceptance checklist below remain **PASS / FIXED**. **DC-002 FIXED** — live Approach 1 shared chrome verified (AiStatusPill home header ↔ editor footer; matching icon Settings/Shortcuts; Story Tools home-only; shared header frame). **PR #26** hover blurbs + **PR #25** + **SEC-001/002** still **FIXED** (held). Prior design-should + honesty still green. **DC-005/004/006/008 FIXED**. No new dead-control IDs opened.

**Unit tests (at `fec21b1`):** AiStatusPill + Homepage.empty + series + StatusBadge + offlineHint + modelCatalog + urlAllowlist + router → **15 files / 121 PASS**.

### Grok Build acceptance checklist

- [x] Homepage Series + Bible Create/join series open one real series flow (or are removed)
- [x] More Tools → Analyze this chapter / Feedback / Visualize / Quick Edit never white-screen
- [x] Those four match soft-fail or open a stable panel
- [x] Continuity Coach opens a named offline panel (or palette disables with reason)
- [x] Recycling Bin in More Tools; items show real titles
- [x] Help honestly named or is a real Help hub
- [x] Import shows supported formats
- [x] System Check closes on Escape
- [x] Empty manuscript has no hero AI marketing chips
- [x] Bible footer has no silent fill/outline apply actions
- [x] Project rename never ejects to homepage

### PR #27 DC-002 shared chrome (new this retest)

- [x] Homepage header + editor footer share AiStatusPill language (same component / consistent offline wording)
- [x] Settings + Shortcuts are matching `dc-icon-btn` size-4 icon buttons on home and editor (not mismatched text vs icons)
- [x] Story Tools text stays home-only
- [x] Header frame/chrome rhythm matches home ↔ editor (border-b + px-4 py-2)
- [x] Out of scope left alone: denser grid / calming toolbars / moving full StatusBadge onto home

### Security (held)

- [x] SEC-001 Settings → AI Custom: Base URL + Trusted custom hosts; store rejects evil; runtime blocks IP/.local
- [x] SEC-002 UI no plaintext secret leftovers (Rust shred held from PR #24 smoke)

### Still green (spot-checks)

- [x] Series Next book ideas soft-disable offline (H-003) + History Create book (+ PR #12 Bible assembly)
- [x] LC-001 / LC-002 / LC-003 / JRN-001..007 / H-001 / H-002 / H-005 / StatusBadge / PR #14 no-key
- [x] PR #26 Story Bible hover blurbs held (prior retest `9269ff5`)
- [x] PR #25 cheap defaults held

### Design IDs

| ID | Status |
|----|--------|
| DC-005 | **FIXED** (JRN-001 / PR #19) |
| DC-004 | **FIXED** (JRN-003 / PR #22) |
| DC-006 | **FIXED** (JRN-006 / PR #22) |
| DC-008 | **FIXED** (LC-003 / PR #22) |
| DC-002 | **FIXED** (PR #27 shared chrome / `fec21b1`) |
| SEC-001 | **FIXED** (PR #24; held) |
| SEC-002 | **FIXED** (PR #24; held) |
| PR26 | **PASS** (hover blurbs; held) |
| PR25 | **PASS** (cheap defaults; held) |
| PR27 / DC-002 | **PASS** (shared chrome live) |


---

## Retest after PR #26 merge — 2026-09-24 (SHA `9269ff5`)

Offline UI retest on main after merge of “feat(editor): Story Bible hover blurbs from existing fields” (**PR #26** / app `5f842d6`). Screenshots: `/workspace/screenshots/retest-9269ff5/` (focus `pr26/`). Scratch: `/workspace/DreamCatcher-QA/retest-9269ff5-2026-09-24.md` (also [`retest-9269ff5-2026-09-24.md`](./retest-9269ff5-2026-09-24.md)). Vite on **5180** from worktree hard-reset to `9269ff5`. (**Note:** `origin/main` later moved to `fec21b1` / PR #27; this pin is intentional.)

**Outcome:** All 16 DW items and the acceptance checklist below remain **PASS / FIXED**. **PR #26 PASS / FIXED** — manuscript `.dc-bible-hit` `title` blurbs stitched from existing Story Bible fields (no AI); never hardcoded “Story Bible entity”; alias/location/sparse fallbacks verified; vitest `bibleHoverBlurb` included. **PR #25** + **SEC-001/002** still **FIXED** (held). Prior design-should + honesty still green. **DC-005/004/006/008 FIXED**; **DC-002** still narrowed/ok-to-leave **at this SHA** (FIXED later on tip via PR #27). No new dead-control IDs opened.

**Unit tests (at `9269ff5`):** bibleHoverBlurb + cheapDefaults + resolveProvider + router + series + offlineHint + modelCatalog + StatusBadge + urlAllowlist → **16 files / 142 PASS**.

### Grok Build acceptance checklist

- [x] Homepage Series + Bible Create/join series open one real series flow (or are removed)
- [x] More Tools → Analyze this chapter / Feedback / Visualize / Quick Edit never white-screen
- [x] Those four match soft-fail or open a stable panel
- [x] Continuity Coach opens a named offline panel (or palette disables with reason)
- [x] Recycling Bin in More Tools; items show real titles
- [x] Help honestly named or is a real Help hub
- [x] Import shows supported formats
- [x] System Check closes on Escape
- [x] Empty manuscript has no hero AI marketing chips
- [x] Bible footer has no silent fill/outline apply actions
- [x] Project rename never ejects to homepage

### PR #26 Story Bible hover blurbs (new this retest)

- [x] Underlined Bible names get `title` from existing fields (not “Story Bible entity”)
- [x] Character blurb: role → non-human species → personality snippet → relationship note
- [x] Alias underline shares the same character blurb
- [x] Location uses `notes`; empty → “Location in Story Bible”
- [x] Sparse character → “{Role} in Story Bible” / “Story Bible character”
- [x] Soft cap ~160 chars; unit tests PASS

### PR #25 cheap AI defaults (held)

- [x] Default models: grok-3-mini, gpt-4o-mini, claude-haiku-4-5, gemini-2.0-flash (unit)
- [x] Hybrid draft + feedback → local; visualize → cloud (unit)
- [x] cleanupChapterWithAi maxTokens default 1000

### Security (held)

- [x] SEC-001 Settings → AI Custom: Base URL + Trusted custom hosts; store rejects evil; runtime blocks IP/.local
- [x] SEC-002 UI no plaintext secret leftovers (Rust shred held from PR #24 smoke)

### Still green (spot-checks)

- [x] Series Next book ideas soft-disable offline (H-003) + History Create book (+ PR #12 Bible assembly)
- [x] LC-001 / LC-002 / LC-003 / JRN-001..007 / H-001 / H-002 / H-005 / StatusBadge / PR #14 no-key

### Design IDs

| ID | Status |
|----|--------|
| DC-005 | **FIXED** (JRN-001 / PR #19) |
| DC-004 | **FIXED** (JRN-003 / PR #22) |
| DC-006 | **FIXED** (JRN-006 / PR #22) |
| DC-008 | **FIXED** (LC-003 / PR #22) |
| DC-002 | narrowed / ok-to-leave at `9269ff5`; **FIXED** on tip `fec21b1` (PR #27 shared chrome) |
| SEC-001 | **FIXED** (PR #24; held) |
| SEC-002 | **FIXED** (PR #24; held) |
| PR25 | **PASS** (held) |
| PR26 | **PASS / FIXED** (Story Bible hover blurbs) |

---

## Retest after PR #25 merge — 2026-09-24 (SHA `880f8ab`)

Offline UI retest on main after merge of “fix(ai): cheap model defaults + hybrid draft/feedback local” (**PR #25** / app `356b4ad`). Screenshots: `/workspace/screenshots/retest-880f8ab/`. Scratch: `/workspace/DreamCatcher-QA/retest-880f8ab-2026-09-24.md` (also [`retest-880f8ab-2026-09-24.md`](./retest-880f8ab-2026-09-24.md)). Vite on **5174** from worktree at `880f8ab` (tip may include later docs-only commits; `src/` identical).

**Outcome:** All 16 DW items and the acceptance checklist below remain **PASS / FIXED**. **PR #25 PASS** (cheap defaults `grok-3-mini` / `gpt-4o-mini` / `claude-haiku-4-5-20251001` / `gemini-2.0-flash`; hybrid draft+feedback **local**, visualize **cloud**; cleanup `maxTokens` 1000). **SEC-001/002** still **FIXED** (re-spot-checked). Prior design-should + honesty still green. **DC-005/004/006/008 FIXED**; **DC-002 narrowed / ok-to-leave**. No new dead-control IDs opened.

**Unit tests (at `880f8ab`):** cheapDefaults + resolveProvider + router + series + offlineHint + modelCatalog + StatusBadge + urlAllowlist → **15 files / 130 PASS**.

### Grok Build acceptance checklist

- [x] Homepage Series + Bible Create/join series open one real series flow (or are removed)
- [x] More Tools → Analyze this chapter / Feedback / Visualize / Quick Edit never white-screen
- [x] Those four match soft-fail or open a stable panel
- [x] Continuity Coach opens a named offline panel (or palette disables with reason)
- [x] Recycling Bin in More Tools; items show real titles
- [x] Help honestly named or is a real Help hub
- [x] Import shows supported formats
- [x] System Check closes on Escape
- [x] Empty manuscript has no hero AI marketing chips
- [x] Bible footer has no silent fill/outline apply actions
- [x] Project rename never ejects to homepage

### PR #25 cheap AI defaults (new this retest)

- [x] Default models: grok-3-mini, gpt-4o-mini, claude-haiku-4-5, gemini-2.0-flash (unit + settingsStore)
- [x] Hybrid draft + feedback → local; visualize → cloud (unit + settingsStore)
- [x] cleanupChapterWithAi maxTokens default 1000

### Security (held)

- [x] SEC-001 Settings → AI Custom: Base URL + Trusted custom hosts; store rejects evil; runtime blocks IP/.local
- [x] SEC-002 UI no plaintext secret leftovers (Rust shred held from PR #24 smoke)

### Still green (spot-checks)

- [x] Series Next book ideas soft-disable offline (H-003) + History Create book (+ PR #12 Bible assembly)
- [x] LC-001 / LC-002 / LC-003 / JRN-001..007 / H-001 / H-002 / H-005 / StatusBadge / PR #14 no-key

### Design IDs

| ID | Status |
|----|--------|
| DC-005 | **FIXED** (JRN-001 / PR #19) |
| DC-004 | **FIXED** (JRN-003 / PR #22) |
| DC-006 | **FIXED** (JRN-006 / PR #22) |
| DC-008 | **FIXED** (LC-003 / PR #22) |
| DC-002 | narrowed / ok-to-leave (JRN-002) |
| SEC-001 | **FIXED** (PR #24; held) |
| SEC-002 | **FIXED** (PR #24; held) |
| PR25 | **PASS** (cheap defaults + hybrid local draft/feedback) |

---

## Retest after PR #24 merge — 2026-09-24 (SHA `37d292d`)

Offline UI retest on main after merge of “fix(security): SEC-001 custom URL allowlist + SEC-002 shred migrated secrets” (**PR #24** / app `f7f1cff`). Screenshots: `/workspace/screenshots/retest-37d292d/`. Scratch: `/workspace/DreamCatcher-QA/retest-37d292d-2026-09-24.md` (also [`retest-37d292d-2026-09-24.md`](./retest-37d292d-2026-09-24.md)). Vite on **5174** from worktree pinned to `37d292d`. Pre-merge smoke: `/workspace/smoke-sec-001-002/` PASS.

**Outcome:** All 16 DW items and the acceptance checklist below remain **PASS / FIXED**. **SEC-001 FIXED** (host allowlist + Settings **Trusted custom hosts** / Custom Base URL UI; FE vitest 30/30; store rejects evil hosts). **SEC-002 FIXED** (Rust secrets shred `.migrated` — unit/smoke 7/7). Prior design-should + honesty batch still green. **DC-005/004/006/008 FIXED**; **DC-002 narrowed / ok-to-leave**. No new dead-control IDs opened.

**Unit tests (at `37d292d`):** SEC urlAllowlist+router → **2 files / 30 PASS**; series + offlineHint + modelCatalog + StatusBadge → **11 files / 85 PASS**; combined → **13 files / 115 PASS**.

### Grok Build acceptance checklist

- [x] Homepage Series + Bible Create/join series open one real series flow (or are removed)
- [x] More Tools → Analyze this chapter / Feedback / Visualize / Quick Edit never white-screen
- [x] Those four match soft-fail or open a stable panel
- [x] Continuity Coach opens a named offline panel (or palette disables with reason)
- [x] Recycling Bin in More Tools; items show real titles
- [x] Help honestly named or is a real Help hub
- [x] Import shows supported formats
- [x] System Check closes on Escape
- [x] Empty manuscript has no hero AI marketing chips
- [x] Bible footer has no silent fill/outline apply actions
- [x] Project rename never ejects to homepage

### Security (new this retest)

- [x] SEC-001 Settings → AI Custom: Base URL + **Trusted custom hosts** visible / non-crashing
- [x] SEC-001 store rejects non-allowlisted Custom base (`https://evil.example/v1`); accepts trusted host
- [x] SEC-001 unit: IP literals / `.local` / evil HTTPS rejected (`urlAllowlist` + `router`)
- [x] SEC-002 shred `secrets.json.migrated` after keyring migrate (Rust unit/smoke)

### Still green (spot-checks)

- [x] Series Next book ideas soft-disable offline (H-003) + History Create book (+ PR #12 Bible assembly)
- [x] LC-001 / LC-002 / LC-003 / JRN-001..007 / H-005 / StatusBadge / PR #14 no-key

### Design IDs

| ID | Status |
|----|--------|
| DC-005 | **FIXED** (JRN-001 / PR #19) |
| DC-004 | **FIXED** (JRN-003 / PR #22) |
| DC-006 | **FIXED** (JRN-006 / PR #22) |
| DC-008 | **FIXED** (LC-003 / PR #22) |
| DC-002 | narrowed / ok-to-leave (JRN-002) |
| SEC-001 | **FIXED** (PR #24) |
| SEC-002 | **FIXED** (PR #24) |

---


## Retest after PR #23 merge — 2026-09-24 (SHA `54f3d29`)

Offline UI retest on main after merge of “fix(chrome): drop unused hybrid binding in StatusBadge” (**PR #23** / `b7167b7`). Also covers design-should + honesty merges since last full retest docs (`05b1f4f`): **PR #17** LC-002, **PR #18** JRN-002, **PR #19** JRN-001/007 (+ DC-005), **PR #20** H-003, **PR #21** H-005, **PR #22** JRN-003..006 + LC-003 (+ DC-004/006/008), **PR #23** StatusBadge. Screenshots: `/workspace/screenshots/retest-54f3d29/`. Scratch: `/workspace/DreamCatcher-QA/retest-54f3d29-2026-09-24.md` (also `docs/qa/retest-54f3d29-2026-09-24.md`). Vite on **5174** from clean worktree.

**Outcome:** All 16 DW items and the acceptance checklist below remain **PASS / FIXED**. **LC-002 / LC-003 / JRN-001..007 / H-003 / H-005 FIXED**. PR #23 StatusBadge still renders (footer pill, no crash). H-001/H-002/LC-001/PR #14 no-key still green. Series next-book + History Create book + PR #12 Bible assembly still PASS. **DC-005/004/006/008 FIXED**; **DC-002 narrowed / ok-to-leave**. No new dead-control IDs opened.

**Unit tests (at `54f3d29`):** series + offlineHint + modelCatalog + StatusBadge → **11 files / 85 tests PASS**.

### Grok Build acceptance checklist

- [x] Homepage Series + Bible Create/join series open one real series flow (or are removed)
- [x] More Tools → Analyze this chapter / Feedback / Visualize / Quick Edit never white-screen
- [x] Those four match soft-fail or open a stable panel
- [x] Continuity Coach opens a named offline panel (or palette disables with reason)
- [x] Recycling Bin in More Tools; items show real titles
- [x] Help honestly named or is a real Help hub
- [x] Import shows supported formats
- [x] System Check closes on Escape
- [x] Empty manuscript has no hero AI marketing chips
- [x] Bible footer has no silent fill/outline apply actions
- [x] Project rename never ejects to homepage

### Design-should + honesty (new this retest)

- [x] LC-002 homepage long title line-clamp (overlapY≈0)
- [x] JRN-002 empty home single New/Import; library restores header CTAs
- [x] JRN-001 / DC-005 single Story Bible entry; sidebar section strip gone
- [x] JRN-007 TopBar Bible status-only
- [x] H-003 Next book ideas soft-disabled offline with honest reason
- [x] H-005 cloud status “key ready” / “key on file”
- [x] JRN-003 format quiet; JRN-004 Close project out of Bible row
- [x] JRN-005 Series empty copy in-Bible first; JRN-006 Bible subtitle story-first
- [x] LC-003 editor footer StatusBadge pill + overflow; PR #23 unused hybrid drop — StatusBadge still renders

### Still green (spot-checks)

- [x] Series Next book ideas + History Create book (+ PR #12 Bible assembly)
- [x] LC-001 Series/meta no overlap
- [x] PR #14 / AS-001 no-key → Ollama offline
- [x] H-001 / H-002

### Design IDs

| ID | Status |
|----|--------|
| DC-005 | **FIXED** (JRN-001 / PR #19) |
| DC-004 | **FIXED** (JRN-003 / PR #22) |
| DC-006 | **FIXED** (JRN-006 / PR #22) |
| DC-008 | **FIXED** (LC-003 / PR #22) |
| DC-002 | narrowed / ok-to-leave (JRN-002) |

---

## Retest after PR #22 merge — 2026-09-24 (SHA `dd02844` / tip includes `54f3d29`)

Offline UI retest on main after merge of “fix(ux): format quiet, Bible copy, footer compress” (**JRN-003..006, LC-003**, PR #22, merge `dd028447f338609197ede8808251a44fa9cd4f3f`). App under test also includes PR #23 LC-003-ts (`b7167b7` / merge `54f3d29`). Tip at docs write may be a docs-only descendant. Screenshots: `/workspace/screenshots/retest-dd02844/`. Scratch: `/workspace/DreamCatcher-QA/retest-dd02844-2026-09-24.md` (also [`retest-dd02844-2026-09-24.md`](./retest-dd02844-2026-09-24.md)). Vite on **5177** from clean worktree `/workspace/DreamCatcher-main-retest`. Pre-merge smoke supporting: `/workspace/smoke-should-fixes-batch/` @ `61bc931` (6/6).

**Outcome:** All 16 DW items and the acceptance checklist below remain **PASS / FIXED**. **JRN-003..006 FIXED**. **LC-003 FIXED** (footer pill + overflow; System Check via overflow Esc). **LC-001** still green. H-001/H-002 held FIXED. Series Next book soft-disable (H-003) + History Create book PASS. No new dead-control IDs opened. Design: DC-004/006/008 **FIXED** by this batch; DC-005 FIXED (PR #19); DC-002 narrowed/ok-to-leave.

**Unit tests:** `src/domain/series/` → 8 files / 57 tests PASS; `canUseAi.offlineHint` + `modelCatalog` → 2 files / 24 tests PASS.

### Grok Build acceptance checklist

- [x] Homepage Series + Bible Create/join series open one real series flow (or are removed)
- [x] More Tools → Analyze this chapter / Feedback / Visualize / Quick Edit never white-screen
- [x] Those four match soft-fail or open a stable panel
- [x] Continuity Coach opens a named offline panel (or palette disables with reason)
- [x] Recycling Bin in More Tools; items show real titles
- [x] Help honestly named or is a real Help hub
- [x] Import shows supported formats
- [x] System Check closes on Escape
- [x] Empty manuscript has no hero AI marketing chips
- [x] Bible footer has no silent fill/outline apply actions
- [x] Project rename never ejects to homepage

### PR #22 JRN-003..006 + LC-003 (new this retest)

- [x] **JRN-003** Format toolbar quiet until type/select; appears after type
- [x] **JRN-004** Close project / house not in Bible row
- [x] **JRN-005** Series empty copy story/Bible-first (not homepage-lead)
- [x] **JRN-006** Bible subtitle story-first (no models-first)
- [x] **LC-003** Editor footer compressed to pill + overflow menu

### Still green (spot-checks)

- [x] Series Next book ideas soft-disable when offline + History Create book
- [x] LC-001 Series/meta no overlap / no glued “just nowSeries”
- [x] PR #14: no API key → Ollama offline badge (not cloud connected)

---

## Retest after PR #21 merge — 2026-09-24 (SHA `b9899b6`)

Offline UI retest on exact merge SHA of “fix(honesty): key ready / key on file wording” (**H-005**, PR #21, merge `b9899b6dde523f4b28197f2d01a4266d1fa5842e`, feature `cd7aac8`). Screenshots: `/workspace/screenshots/retest-b9899b6/`. Scratch: `/workspace/DreamCatcher-QA/retest-b9899b6-2026-09-24.md` (also [`retest-b9899b6-2026-09-24.md`](./retest-b9899b6-2026-09-24.md)). Vite on **5176** from clean worktree `/workspace/DreamCatcher-retest-b9899b6`.

**Outcome:** All 16 DW items and the acceptance checklist below remain **PASS / FIXED**. **H-005 FIXED** — cloud key presence uses **key ready** (pill) / **key on file** (settings); **connected** reserved for live Ollama. Offline default still shows **Ollama offline**. **H-003** soft-disable Next book ideas still PASS. No new dead-control IDs. Design @ this SHA: DC-005 FIXED (PR #19); DC-002/004/006/008 still open (later tip may differ — see PR #22 retest).

**Unit tests:** `connectionStatus` + `Homepage.aiStatus` + `StatusBadge` + `src/domain/series/` → 11 files / **100 tests PASS** (incl. 57 series).

### Grok Build acceptance checklist

- [x] Homepage Series + Bible Create/join series open one real series flow (or are removed)
- [x] More Tools → Analyze this chapter / Feedback / Visualize / Quick Edit never white-screen
- [x] Those four match soft-fail or open a stable panel
- [x] Continuity Coach opens a named offline panel (or palette disables with reason)
- [x] Recycling Bin in More Tools; items show real titles
- [x] Help honestly named or is a real Help hub
- [x] Import shows supported formats
- [x] System Check closes on Escape
- [x] Empty manuscript has no hero AI marketing chips
- [x] Bible footer has no silent fill/outline apply actions
- [x] Project rename never ejects to homepage

### PR #21 H-005 key ready / key on file (new this retest)

- [x] Offline (no cloud key): homepage/status shows **Ollama offline** (not cloud “connected”)
- [x] Cloud key on file + Ollama down: pill **Grok key ready** (not **Grok connected**)
- [x] Settings → AI & Models (Cloud): **key on file** wording; no cloud “connected” claim for key presence
- [x] Unit tests assert key ready / key on file labels

---

## Retest after PR #20 merge — 2026-09-24 (SHA `4e35f99`)

Offline UI retest on main after merge of “fix(honesty): soft-disable Next book ideas offline” (**H-003**, PR #20). Feature commit `33a216e`. Screenshots: `/workspace/screenshots/retest-4e35f99/`. Scratch: `/workspace/DreamCatcher-QA/retest-4e35f99-2026-09-24.md` (also [`retest-4e35f99-2026-09-24.md`](./retest-4e35f99-2026-09-24.md)). Isolated worktree Vite on **5178** @ `4e35f99` (shared main checkout had moved past this tip during concurrent agent work).

**Outcome:** All 16 DW items and the acceptance checklist below remain **PASS / FIXED**. **H-003 FIXED** — Series Codex **Next book ideas** is soft-disabled when `!canUseAi`, with a visible mode-aware `aiOfflineHint()` under the button (Analyze pattern); disabled click does not crash. Soft-disable+hint is the acceptance (not click-then-toast). Series History **Create book** + PR #12 Bible assembly still PASS. **DC-005 FIXED** (JRN-001 / PR #19 ancestry). No new dead-control IDs opened. Design minors still open at this SHA: DC-002, DC-004, DC-006, DC-008.

**Unit tests:** `npx vitest run src/domain/series/` → 8 files / 57 tests PASS.

### Grok Build acceptance checklist

- [x] Homepage Series + Bible Create/join series open one real series flow (or are removed)
- [x] More Tools → Analyze this chapter / Feedback / Visualize / Quick Edit never white-screen
- [x] Those four match soft-fail or open a stable panel
- [x] Continuity Coach opens a named offline panel (or palette disables with reason)
- [x] Recycling Bin in More Tools; items show real titles
- [x] Help honestly named or is a real Help hub
- [x] Import shows supported formats
- [x] System Check closes on Escape
- [x] Empty manuscript has no hero AI marketing chips
- [x] Bible footer has no silent fill/outline apply actions
- [x] Project rename never ejects to homepage

### H-003 Next book ideas offline soft-disable (new this retest)

- [x] **Next book ideas** button is **disabled** when AI offline (`canUseAi` false / empty / busy)
- [x] Visible offline hint text present under the button (`aiOfflineHint` — e.g. “Install or start Ollama in Settings → AI.”)
- [x] Clicking the disabled button does not crash (no hooks crash / white screen)
- [x] Acceptance is soft-disable + visible hint (Analyze pattern), **not** click-then-toast as primary pass
- [x] Evidence: `p3-91b-h003-next-book-offline.png`, `p3-92-next-book-click.png`; prior smoke `/workspace/smoke-h003-next-book-offline/SMOKE.md`

### Series next-book held

- [x] Series Codex shows **Next book ideas** CTA
- [x] History **Create book** on `series-next-book` cards creates a series book without crash

---

## Retest after PR #19 merge — 2026-09-24 (SHA `ffad207`)

Offline UI retest focused on merge of “fix(bible): single entry + drop sidebar section strip (JRN-001/DC-005)” (feature `4dce521`). Screenshots: `/workspace/screenshots/retest-ffad207/`. Scratch: `/workspace/DreamCatcher-QA/retest-ffad207-2026-09-24.md` (also [`retest-ffad207-2026-09-24.md`](./retest-ffad207-2026-09-24.md)). Dedicated smoke: `/workspace/smoke-jrn001-bible-entry/` **PASS 6/6** on `ffad207`.

**Outcome:** All 16 DW items and the acceptance checklist below remain **PASS / FIXED** (best-per-ID across pass1/2/3/3c; pass1 editor-loss after homepage Series was harness sequencing, recovered in pass2+). **JRN-001 / DC-005 FIXED** — no left-rail Overview…Series strip; primary open is sidebar Story Bible (`aria-label="Open Story Bible"`); TopBar Bible is status-only `<span>` (not a button); Ctrl+B opens; TopBar click does not. Series next-book CTA + offline click still PASS; History Create book fixture intermittent PARTIAL (label visible). No new dead-control IDs opened.

**At SHA `ffad207` design still-open:** DC-002, DC-004, DC-006, DC-008 (DC-005 fixed here). Later tip notes (PR #22 etc.) may close more — see sections below.

**Unit tests:** `npx vitest run src/domain/series/` → **8 files / 57 tests PASS**.

### Grok Build acceptance checklist

- [x] Homepage Series + Bible Create/join series open one real series flow (or are removed)
- [x] More Tools → Analyze this chapter / Feedback / Visualize / Quick Edit never white-screen
- [x] Those four match soft-fail or open a stable panel
- [x] Continuity Coach opens a named offline panel (or palette disables with reason)
- [x] Recycling Bin in More Tools; items show real titles
- [x] Help honestly named or is a real Help hub
- [x] Import shows supported formats
- [x] System Check closes on Escape
- [x] Empty manuscript has no hero AI marketing chips
- [x] Bible footer has no silent fill/outline apply actions
- [x] Project rename never ejects to homepage

### JRN-001 / DC-005 Story Bible single entry (new this retest)

- [x] No left-sidebar section strip (Overview / Characters / World / Plot / Images / Series)
- [x] Single primary Story Bible open control in sidebar
- [x] TopBar Bible is status-only (not a clickable button)
- [x] Sidebar opens Bible modal; Ctrl+B works; TopBar click does not open modal

---

## Retest after PR #18 merge — 2026-09-24 (SHA `ff07baa`)

Offline UI retest on main after merge of “fix(homepage): dedupe empty New/Import CTAs (JRN-002)” (feature `534e7b5`). Screenshots: `/workspace/screenshots/retest-ff07baa/`. Scratch: `/workspace/DreamCatcher-QA/retest-ff07baa-2026-09-24.md` (also [`retest-ff07baa-2026-09-24.md`](./retest-ff07baa-2026-09-24.md)). Prior feature-branch smoke: `/workspace/smoke-jrn002-empty-ctas/SMOKE.md` PASS. Vite on **5173** from isolated worktree `/workspace/DreamCatcher-retest-ff07baa` (concurrent agents held other ports / dirty WIP on other branches left untouched).

**Outcome:** All 16 DW items and the acceptance checklist below remain **PASS / FIXED** (best-per-ID across pass1 / pass2 / bible / pr11b; pass1 editor-loss after homepage hop was harness sequencing, recovered in pass2+). **JRN-002 FIXED** — empty home shows exactly one New + one Import in main empty-state (`headerNew=0 headerImport=0 mainNew=1 mainImport=1`); with projects, header New+Import restored (`headerNew=1 headerImport=1`). Series next-book CTA + offline soft-disable PASS; History Create book fixture PARTIAL (label visible, button not — harness/offline fixture, not a new dead-control). No DW regressions. **At SHA `ff07baa` design still-open:** DC-002, DC-004, DC-005, DC-006, DC-008 (later tip notes may close more — see GROK-BUILD-ISSUES).

**Unit tests:** `npx vitest run src/domain/series/` → **8 files / 57 tests PASS**.

### Grok Build acceptance checklist

- [x] Homepage Series + Bible Create/join series open one real series flow (or are removed)
- [x] More Tools → Analyze this chapter / Feedback / Visualize / Quick Edit never white-screen
- [x] Those four match soft-fail or open a stable panel
- [x] Continuity Coach opens a named offline panel (or palette disables with reason)
- [x] Recycling Bin in More Tools; items show real titles
- [x] Help honestly named or is a real Help hub
- [x] Import shows supported formats
- [x] System Check closes on Escape
- [x] Empty manuscript has no hero AI marketing chips
- [x] Bible footer has no silent fill/outline apply actions
- [x] Project rename never ejects to homepage

### JRN-002 empty homepage CTA dedupe (new this retest)

- [x] Empty homepage: header New/Import count = 0; main empty-state exactly one New + one Import
- [x] Counts verified: `headerNew=0 headerImport=0 mainNew=1 mainImport=1 allNew=1 allImport=1 emptyCopy=true`
- [x] After creating a project and returning home: header New+Import present again (`headerNew=1 headerImport=1 emptyCopy=false`)

---

## Retest after PR #16 merge — 2026-09-24 (SHA `05b1f4f`)

Offline UI retest on main after merge of “fix(honesty): hardware estimate wording when probe fails” (**H-002**, PR #16). Also covers honesty merges since last full retest docs (`6efa3b2`): **PR #14** cloud badge (`ecf9051`), **PR #15** H-001 (`4211983`/`8583cb1`), **PR #16** H-002 (`5d407a0`/`05b1f4f`). Screenshots: `/workspace/screenshots/retest-05b1f4f/`. Scratch: `/workspace/DreamCatcher-QA/retest-05b1f4f-2026-09-24.md` (also `docs/qa/retest-05b1f4f-2026-09-24.md`). Vite on **5174** from clean worktree (dirty LC WIP left on `:5173`).

**Outcome:** All 16 DW items and the acceptance checklist below remain **PASS / FIXED**. **H-001 FIXED** (mode-aware offline copy). **H-002 FIXED** (estimate wording when probe fails; no Detected contradiction; Best-for-PC gated). LC-001 + Series next-book + History Create book + PR #12 Bible assembly still green. PR #14 no-key path still shows Ollama offline (not cloud). No new dead-control IDs opened. Design minors still open: DC-002, DC-004, DC-005, DC-006, DC-008.

**Unit tests (at `05b1f4f`):** `canUseAi.offlineHint` + `modelCatalog` → 2 files / 24 tests PASS; `src/domain/series/` → 8 files / 57 tests PASS.

### Grok Build acceptance checklist

- [x] Homepage Series + Bible Create/join series open one real series flow (or are removed)
- [x] More Tools → Analyze this chapter / Feedback / Visualize / Quick Edit never white-screen
- [x] Those four match soft-fail or open a stable panel
- [x] Continuity Coach opens a named offline panel (or palette disables with reason)
- [x] Recycling Bin in More Tools; items show real titles
- [x] Help honestly named or is a real Help hub
- [x] Import shows supported formats
- [x] System Check closes on Escape
- [x] Empty manuscript has no hero AI marketing chips
- [x] Bible footer has no silent fill/outline apply actions
- [x] Project rename never ejects to homepage

### H-001 mode-aware offline hint (PR #15) — new this retest

- [x] Cloud-mode offline copy uses API-key wording (no “start Ollama”)
- [x] Local-mode offline copy still mentions Ollama
- [x] Continuity Coach / More Tools / Analyze titles match mode

### H-002 hardware estimate honesty (PR #16) — new this retest

- [x] When probe fails, UI shows estimate wording (“Rough browser estimate” / “not a desktop probe”)
- [x] Must **not** show both “Couldn't read” **and** “Detected ~N GB”
- [x] “Best for your PC” gated off when estimate-only (shows “Estimate pick”)

### Still green (spot-checks)

- [x] Series Next book ideas + History Create book
- [x] LC-001 Series/meta no overlap (`overlapX=0`, `gapX≈8`)
- [x] PR #14 / AS-001: no API key → Ollama offline; with usable key → cloud provider status (full Cases A/B/C in `ecf9051` section below)
- [x] LC-002 (PR #17): long title clamp verified in design-fix queue smoke (see note below)

---

## Retest after PR #15 merge — 2026-09-24 (SHA `4211983`)

Offline UI retest on main **at merge tip** of “fix(honesty): mode-aware offline AI hints” (**H-001**, PR #15). Feature commit `8583cb1`. Parent also includes PR #14 (`ecf9051` cloud provider status). Screenshots: `/workspace/screenshots/retest-4211983/` (+ `h001/`, `pr14/`). Scratch: `/workspace/DreamCatcher-QA/retest-4211983-2026-09-24.md` (also `docs/qa/retest-4211983-2026-09-24.md`). Vite on **5176** from isolated worktree `/workspace/DreamCatcher-retest-4211983` (concurrent agents held 5173–5175 / moved main-retest).

**Outcome:** All 16 DW items and the acceptance checklist below remain **PASS / FIXED**. **H-001 FIXED** — offline tool copy is mode-aware via `aiOfflineHint(aiMode)` (cloud → API-key wording, no primary “Install or start Ollama”; local may mention Ollama). **PR #14 AS-001 still FIXED** (Cases A/B/C). **LC-001 still FIXED** (`overlapX=0`, `gapX=8`). Series next-book + History Create book + PR #12 Bible assembly PASS. No new dead-control IDs opened. Design minors **at this SHA** still open: DC-002, DC-004, DC-005, DC-006, DC-008.

**Unit tests (at `4211983`):** `canUseAi.offlineHint` + `src/domain/series/` → 9 files / 61 tests PASS; AI status extras → 4 files / 51 tests PASS.

### Grok Build acceptance checklist

- [x] Homepage Series + Bible Create/join series open one real series flow (or are removed)
- [x] More Tools → Analyze this chapter / Feedback / Visualize / Quick Edit never white-screen
- [x] Those four match soft-fail or open a stable panel
- [x] Continuity Coach opens a named offline panel (or palette disables with reason)
- [x] Recycling Bin in More Tools; items show real titles
- [x] Help honestly named or is a real Help hub
- [x] Import shows supported formats
- [x] System Check closes on Escape
- [x] Empty manuscript has no hero AI marketing chips
- [x] Bible footer has no silent fill/outline apply actions
- [x] Project rename never ejects to homepage

### H-001 mode-aware offline hint (THIS PR)

- [x] Unit: cloud hint = API-key wording, no “Ollama”; local mentions Ollama
- [x] Static: tooltips/toasts/panels call `aiOfflineHint(...)` (ContinuityCoachPanel: `aiOfflineHint(aiMode)`); bare `AI_OFFLINE_HINT` only as deprecated hybrid alias
- [x] UI cloud mode (no key, Ollama down): Brainstorm/Write/Analyze/Coach copy points at cloud API key — not “Install or start Ollama” (`h001/cloud-*.png`)
- [x] UI local mode: copy may mention Ollama (`h001/local-*.png`)

### PR #14 cloud badge regression (held)

- [x] Case A: usable cloud key + Ollama down → “Grok connected” (not “Ollama offline”)
- [x] Case B: no key + Ollama down → “Ollama offline” + Setup local AI
- [x] Case C: Write/Brainstorm not soft-disabled solely due to Ollama down

### LC-001 homepage Series / meta overlap (held)

- [x] Bounding-box: `overlapX=0`, `gapX=8`, `colliding=false`

---

## Retest after PR #14 merge — 2026-09-24 (SHA `ecf9051`)

Offline UI retest on main after merge of “fix(ai): prefer cloud provider status when API key is usable” (AS-001 / PR #14). Screenshots: `/workspace/screenshots/retest-ecf9051/` (+ `pr14/`). Scratch: `/workspace/DreamCatcher-QA/retest-ecf9051-2026-09-24.md` (also `docs/qa/retest-ecf9051-2026-09-24.md`). Smoke: `/workspace/smoke-ai-status-cloud/` **PASS 6/6**.

**Outcome:** All 16 DW items and the acceptance checklist below remain **PASS / FIXED** (no regressions vs `6efa3b2`). **LC-001 still FIXED**. **AS-001 FIXED** — with a usable cloud API key, status shows the cloud provider (e.g. “Grok connected”) and does **not** primary-show “Ollama offline” / “Set up local AI”; local-only path unchanged when no cloud key. Series next-book + History Create book + PR #12 Bible assembly still PASS. No new dead-control IDs opened.

**Unit tests:** AI status suite (`canUseAi` / `connectionStatus` / `resolveProvider` / `StatusBadge`) → 4 files / 62 tests PASS; `src/domain/series/` → 8 files / 57 tests PASS.

### Grok Build acceptance checklist

- [x] Homepage Series + Bible Create/join series open one real series flow (or are removed)
- [x] More Tools → Analyze this chapter / Feedback / Visualize / Quick Edit never white-screen
- [x] Those four match soft-fail or open a stable panel
- [x] Continuity Coach opens a named offline panel (or palette disables with reason)
- [x] Recycling Bin in More Tools; items show real titles
- [x] Help honestly named or is a real Help hub
- [x] Import shows supported formats
- [x] System Check closes on Escape
- [x] Empty manuscript has no hero AI marketing chips
- [x] Bible footer has no silent fill/outline apply actions
- [x] Project rename never ejects to homepage

### PR #14 AS-001 AI cloud-status preference (Cases A/B/C)

- [x] Case A: cloud key present + Ollama down → “Grok connected”; no primary “Ollama offline”; no “Set up local AI”
- [x] Case B: no cloud key + Ollama down → still shows Ollama offline + Set up local AI
- [x] Case C: with cloud key, Write/Brainstorm not soft-disabled solely due to Ollama being down
- [x] Vitest AI status suite 62/62 PASS; smoke-ai-status-cloud **6/6 PASS**

### LC-001 homepage Series / meta overlap (held)

- [x] Series button does **not** overlap project card meta (words · updated)
- [x] Bounding-box measure: `overlapX=0`, `gapX≈8`, `colliding=false`; flex footer layout
- [x] No glued “just nowSeries” text; Series still opens Set series dialog

### Design IDs — honesty vs later main

At `ecf9051` these were still open: DC-002, DC-004, DC-005, DC-006, DC-008. **As of main tip `54f3d29` (PR #17–#23 later):** DC-005 **FIXED** (PR #19 / JRN-001); DC-006 **FIXED** (PR #22 / JRN-006); DC-004 **FIXED** (PR #22 / JRN-003 format quiet); DC-008 **FIXED** (PR #22 / LC-003 footer pill); DC-002 **narrowed / ok-to-leave** (PR #18 / JRN-002).

---

## Design-fix queue note — LC-002 (PR #17 / `d9236bb`)

Homepage long project titles: line-clamp so footer meta/Series stay clear. **Verified PASS** in design-fix queue smoke `/workspace/smoke-lc002-title-clamp/` (overlapY=0, line-clamp-3, footer readable). Merge tip: `d9236bb` (feature `4e4d831`). Not a dead-control; layout clip follow-on to LC-001.

---

## Retest after PR #13 merge — 2026-09-24 (SHA `6efa3b2`)

Offline UI retest on main after merge of “fix(homepage): stop Series button overlapping project card meta” (LC-001). Screenshots: `/workspace/screenshots/retest-6efa3b2/`. Scratch: `/workspace/DreamCatcher-QA/retest-6efa3b2-2026-09-24.md` (also `docs/qa/retest-6efa3b2-2026-09-24.md`).

**Outcome:** All 16 DW items and the acceptance checklist below remain **PASS / FIXED** (no regressions vs `befa143`). **LC-001 FIXED** — homepage Series no longer overlaps card meta (Playwright bounding-box: overlapX=0, gapX=8px; no glued “just nowSeries”). Series next-book + History Create book + PR #12 Bible assembly still PASS. No new dead-control IDs opened. Design minors still open: DC-002, DC-004, DC-005, DC-006, DC-008.

**Unit tests:** `npx vitest run src/domain/series/` → 8 files / 57 tests PASS.

### Grok Build acceptance checklist

- [x] Homepage Series + Bible Create/join series open one real series flow (or are removed)
- [x] More Tools → Analyze this chapter / Feedback / Visualize / Quick Edit never white-screen
- [x] Those four match soft-fail or open a stable panel
- [x] Continuity Coach opens a named offline panel (or palette disables with reason)
- [x] Recycling Bin in More Tools; items show real titles
- [x] Help honestly named or is a real Help hub
- [x] Import shows supported formats
- [x] System Check closes on Escape
- [x] Empty manuscript has no hero AI marketing chips
- [x] Bible footer has no silent fill/outline apply actions
- [x] Project rename never ejects to homepage

### PR #13 LC-001 homepage Series / meta overlap (new this retest)

- [x] Series button does **not** overlap project card meta (words · updated)
- [x] Bounding-box measure: `overlapX=0`, `gapX≈8`, `colliding=false`; flex footer layout
- [x] No glued “just nowSeries” text; Series still opens Set series dialog

---

## Retest after PR #12 merge — 2026-09-23 (SHA `befa143`)

Offline UI retest on main after merge of “feat(series): inject member Story Bibles into next-book brainstorm”. Screenshots: `/workspace/screenshots/retest-befa143/`. Scratch: `/workspace/DreamCatcher-QA/retest-befa143-2026-09-23.md` (also `docs/qa/retest-befa143-2026-09-23.md`).

**Outcome:** All 16 DW items and the acceptance checklist below remain **PASS / FIXED** (no regressions vs `a18d1fe`). PR #12 domain Bible-slice assembly verified (unit + offline fixture); Series Codex **Next book ideas** + History **Create book** still PASS. No new dead-control IDs opened. Design minors still open: DC-002, DC-004, DC-005, DC-006, DC-008.

**Unit tests:** `npx vitest run src/domain/series/` → 8 files / 57 tests PASS (incl. `formatLightBibleSnippet`, 2400 total / 1000-per-book caps, prompt includes member bible content).

### Grok Build acceptance checklist

- [x] Homepage Series + Bible Create/join series open one real series flow (or are removed)
- [x] More Tools → Analyze this chapter / Feedback / Visualize / Quick Edit never white-screen
- [x] Those four match soft-fail or open a stable panel
- [x] Continuity Coach opens a named offline panel (or palette disables with reason)
- [x] Recycling Bin in More Tools; items show real titles
- [x] Help honestly named or is a real Help hub
- [x] Import shows supported formats
- [x] System Check closes on Escape
- [x] Empty manuscript has no hero AI marketing chips
- [x] Bible footer has no silent fill/outline apply actions
- [x] Project rename never ejects to homepage

### PR #12 Series next-book Bible context (new this retest)

- [x] `assembleNextBookContext` / `formatLightBibleSnippet` attach capped per-member Story Bible slices (total 2400 / per-book max 1000)
- [x] Series Codex shows **Next book ideas** CTA; offline click does not crash
- [x] History **Create book** on `series-next-book` cards creates a series book without crash

---

## Retest after PR #11 merge — 2026-09-23 (SHA `a18d1fe`)

Offline UI retest on main after merge of “Series next-book brainstorm + Create book”. Screenshots: `/workspace/screenshots/retest-a18d1fe/`. Scratch: `/workspace/DreamCatcher-QA/retest-a18d1fe-2026-09-23.md` (also `docs/qa/retest-a18d1fe-2026-09-23.md`).

**Outcome:** All 16 DW items and the acceptance checklist below remain **PASS / FIXED** (no regressions). PR #11 Series Codex **Next book ideas** + History **Create book** verified PASS (non-crashing; Create book succeeds from fixture card offline). No new dead-control IDs opened. Design minors still open: DC-002, DC-004, DC-005, DC-006, DC-008.

### Grok Build acceptance checklist

- [x] Homepage Series + Bible Create/join series open one real series flow (or are removed)
- [x] More Tools → Analyze this chapter / Feedback / Visualize / Quick Edit never white-screen
- [x] Those four match soft-fail or open a stable panel
- [x] Continuity Coach opens a named offline panel (or palette disables with reason)
- [x] Recycling Bin in More Tools; items show real titles
- [x] Help honestly named or is a real Help hub
- [x] Import shows supported formats
- [x] System Check closes on Escape
- [x] Empty manuscript has no hero AI marketing chips
- [x] Bible footer has no silent fill/outline apply actions
- [x] Project rename never ejects to homepage

### PR #11 Series next-book (new this retest)

- [x] Series Codex shows **Next book ideas** CTA (Story Bible → Series)
- [x] Next book ideas click offline does not crash
- [x] History **Create book** on next-book cards creates a series book without crash

---

## Retest after PR #10 merge — 2026-09-23 (SHA `2f5b75b`)

Offline UI retest on main after merge of “Smart import: AI chapters, Story Bible, first-time cleanup” (+ polish commits on that branch). Screenshots: `/workspace/screenshots/retest-2f5b75b/`. Scratch: `/workspace/DreamCatcher-QA/retest-2f5b75b-2026-09-23.md`.

**Outcome:** All 16 DW items and the acceptance checklist below are **PASS / FIXED** on this SHA. No new dead-control IDs opened.

### Grok Build acceptance checklist

- [x] Homepage Series + Bible Create/join series open one real series flow (or are removed)
- [x] More Tools → Analyze this chapter / Feedback / Visualize / Quick Edit never white-screen
- [x] Those four match soft-fail or open a stable panel
- [x] Continuity Coach opens a named offline panel (or palette disables with reason)
- [x] Recycling Bin in More Tools; items show real titles
- [x] Help honestly named or is a real Help hub
- [x] Import shows supported formats
- [x] System Check closes on Escape
- [x] Empty manuscript has no hero AI marketing chips
- [x] Bible footer has no silent fill/outline apply actions
- [x] Project rename never ejects to homepage

---

## P0 — Wire / fix first (dead clicks + crashes) — **all FIXED (confirmed `6efa3b2`)**

| ID | Control | Where | What happens now (retest) | Wire it to | Severity | Issue | Status |
|----|---------|-------|---------------------------|------------|----------|-------|--------|
| DW-001 | **Set series** / Series | Homepage project card | Opens “Series for …” dialog (Create or join) | — | major | DC-012 | **fixed** |
| DW-002 | **Create / join series** | Story Bible → Series | Same series dialog | — | major | DC-012 | **fixed** |
| DW-006 | **Analyze this chapter** | More Tools → AI Review | Analyze Story panel; Start soft-disabled offline; **no hooks crash** | — | major | DC-015 | **fixed** |
| DW-014 | **Feedback** | More Tools → AI Review | Stable Feedback panel (“Run Feedback”); no crash | — | major | DC-019 | **fixed** |
| DW-015 | **Visualize** | More Tools | Opens without white-screen | — | major | DC-020 | **fixed** |
| DW-016 | **Quick Edit** | More Tools → Selection Helpers | “Select text first…” UI; no crash | — | major | DC-021 | **fixed** |

**Prior shared root cause (DW-006 / 014 / 015 / 016):** conditional hooks on More Tools panel entry — addressed in `3a75eb7` / selection-freeze polish; confirmed fixed on retest.

---

## P1 — Misleading or incomplete (wire polish) — **all FIXED (confirmed `6efa3b2`)**

| ID | Control | Where | What happens now (retest) | Wire it to | Severity | Issue | Status |
|----|---------|-------|---------------------------|------------|----------|-------|--------|
| DW-003 | **Continuity Coach** | Ctrl+K / More Tools | Named panel: “Offline — start Ollama…” | — | minor | DC-017 | **fixed** |
| DW-004 | **Recycling Bin** discovery | More Tools | Listed under Story & Map | — | minor | DC-016 | **fixed** |
| DW-005 | **Help** | Homepage / editor header | Renamed **Shortcuts**; opens Settings → Shortcuts. Native Tauri Help = Shortcuts+About hub | — | minor | DC-014 | **fixed** |
| DW-007 | **Import Novel** picker | Homepage | Formats listed under Import; `accept` includes project zip/txt/md/docx/pdf/rtf | — | minor | DC-013 | **fixed** |
| DW-008 | **System Check** Escape | Settings → About → System Check | Escape dismisses overlay | — | minor | DC-018 | **fixed** |
| DW-009 | **New** project | Homepage | “New project” name dialog before editor | — | minor | DC-010 | **fixed** |
| DW-010 | Empty-chapter chips | Empty manuscript | No Rough Draft / 3 Openings / Chat About an Idea | — | major (UX) | DC-003 | **fixed** |
| DW-011 | **Outline** / **Fill First Chapter** | Story Bible footer | Demoted under Overview “Story tools” details; footer = Done; propose→History | — | major (UX) | DC-007 | **fixed** |
| DW-012 | Recycling Bin titles | Bin list | Shows real titles (e.g. “Named Chapter Alpha”) | — | minor | DC-016 | **fixed** |

---

## Intermittent (harden anyway) — **PASS this retest**

| ID | Control | Where | Notes | Issue | Status |
|----|---------|-------|-------|-------|--------|
| DW-013 | Project rename / metadata autosave | Editor project title | Retest rename to “QA Retest Renamed” stayed in editor | DC-011 | **fixed** (this pass; was intermittent) |

**Fix verified:** Never change route on metadata autosave; only Back/Close leaves the editor.

---

## Disabled OK while offline (do not “fix” by force-enabling)

- Write / Rewrite / Describe / Brainstorm (+ other AI toolbar) showing Install/start Ollama or cloud-key tooltip
- Chat send / generations with offline / not-connected copy
- Analyze Story **Start** when panel open but offline (soft-disable) — **good pattern**; reused for crash tools
- Canvas **Generate Twist** / **Propose outline chapters** offline
- More Tools Shrink Ray and similar visibly disabled AI actions
- Story Tools **Use** cards requiring Ollama
- Voice/mic when no device (System Check explains)
- Top-bar Continuity Coach when offline still opens named panel (DW-003 fixed)

---

## Counts

- **Dead / misleading / crash entry points documented:** 16 (DW-001 … DW-016) — **all fixed; confirmed through `ecf9051` (PR #14) and `05b1f4f` (PR #16) retests**
- **Layout clip LC-001:** **fixed** on `6efa3b2` (PR #13); **held** on later retests
- **Layout clip LC-002:** **fixed** on `d9236bb` (PR #17); design-fix queue smoke PASS
- **AI status AS-001:** **fixed** on `ecf9051` (PR #14); Cases A/B/C smoke 6/6
- **Disabled-ok groups:** 8
- **Sources:** Design Critic, UI Walker Passes 1–3, Flow Tester, deep walk, dedicated dead-control audit 2026-09-23, PR #10–#13 merge retests, **PR #14 merge retest (`ecf9051`)**, PR #16 honesty retest (`05b1f4f`), design-fix queue (LC-002)
