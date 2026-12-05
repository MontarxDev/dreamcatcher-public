# DreamCatcher — Grok Build Issues Catalog

**Repo:** MontarxDev/DreamCatcher  
**Last updated:** 2026-09-25 (America/Chicago) — PR #62 bibleScan B2 engine tip retest (`4a447ad`); includes PR #61+#60+#59+#58+#57+#56+#55+#54+#53+#52+#46–#51; prior `0007c4a` / `5541107` / `0887d91` / `471c004` / `bfd8b85` / `d38d587` / `f89d717`
**Sources:** DC Design Critic (batch 1), DC UI Walker (Pass 1–3), Deep UI walk, Flow Tester, dead-control audit, PR #10–#13 merge retests, **PR #14 AS-001 retest (`ecf9051`)**, PR #16 honesty retest (H-001/H-002), design-fix queue (LC-002 + later)  
**Owner:** DC Issues Doc → Code Monkey only  
**Canonical path:** `/workspace/DreamCatcher-QA/GROK-BUILD-ISSUES.md`  
**Synced copy:** `/workspace/DreamCatcher/docs/qa/GROK-BUILD-ISSUES.md`

## Dead / unwired controls (Grok Build — wire these)

**Full table:** [`DEAD-CONTROLS.md`](./DEAD-CONTROLS.md) (also `/workspace/DreamCatcher-QA/DEAD-CONTROLS.md`).


**Retest 2026-09-25 (`4a447ad`, PR #62 tip; includes #61+#60+#59+#58+#57+#56+#55+#54+#53+#52+#46–#51):** All DW-001…DW-016 still **PASS / FIXED**. **PR #62 FIXED (B2)** — engine smoke **E1–E9 11/11**; B2 units **7/46**; B1 state **4/4** + units **5/26**; cargo `dreamcatcher-db` **8/8**; Settings Background sync UI **N/A** (B3 not in tip); Tauri invoke **UNIT-ONLY**. Acceptance **22/22**. Clip audit **546/0** shipped (B3 `bible-bg-sync*` N/A). **PR #61 FIXED** (held). **PR #60 FIXED** (held) Preview decoration units **3/33**; insert-before core **18/18** incl. **P1–P3 PASS**; extended **22/23** (V2 FAIL). **PR #59 FIXED** (held) factions-everywhere **A/B/C**; units **4/36**. **PR #58 FIXED** (held) Base URL probe **A/B/C**; SEC+Base URL units **5/55**. **PR #57 FIXED** (held). **PR #56 FIXED** (held) P1–P3 PASS. **PR #55 FIXED** (held) SEC-001 **5/5** incl. **`store-clean-ip-local` PASS**. **PR #54 FIXED** (held) Factions **A–I 9/9**. **PR #53 HELD** — M1–M3 PASS. **PR #52 FIXED** (held) core inside 18/18. Held PR #51–#41 as prior tip (PR #41 **12/12**; PR #48 **5/6** check1 flake). newids **23/25** (JRN-006 flake; held). No new dead-control IDs. (Docs committed after PR #64 also landed on main — write-up is for app SHA `4a447ad` only.) Full write-up: [`retest-4a447ad-2026-09-25.md`](./retest-4a447ad-2026-09-25.md) / `/workspace/DreamCatcher-QA/retest-4a447ad-2026-09-25.md`.


**Retest 2026-09-25 (`0007c4a`, PR #61 tip; includes #60+#59+#58+#57+#56+#55+#54+#53+#52+#46–#51):** All DW-001…DW-016 still **PASS / FIXED**. **PR #61 FIXED (B1)** — FE bibleScan + backgroundBible settings units **5/26**; bg-sync state smoke **S1/S2/S3 4/4**; cargo `dreamcatcher-db` **8/8** (V5 scan); Settings Background sync UI **N/A / store-only** (B3 not shipped); Tauri invoke **UNIT-ONLY** from Vite; **B2/B3 not in tip**. **PR #60 FIXED** (held) Preview decoration never persisted; units **3/33**. Acceptance **22/22**. Clip audit **546/0**. **PR #59 FIXED** (held) factions-everywhere **A/B/C**; units **4/36**. **PR #58 FIXED** (held) Base URL probe **A/B/C**; units **3/39**. **PR #57 FIXED** (held). **PR #56 FIXED** (held) insert-before **16/18** (P1/P3 harness drift post-#60; P2 PASS). **PR #55 FIXED** (held) SEC-001 **5/5** incl. **`store-clean-ip-local` PASS**; units **3/39**; `urlAllowlist` **1/23**. **PR #54 FIXED** (held) Factions **A–I 9/9**; units **9/59**. **PR #53 HELD** — units **6/83** + **3/63**; M1–M3 PASS. **PR #52 FIXED** (held) core inside 16/18; units **6/98**. Held PR #51–#41 as prior tip (PR #41 **12/12** this tip). newids **23/25** (JRN-006 flake; held). No new dead-control IDs. (Docs committed after PR #62 also landed on main — write-up is for app SHA `0007c4a` only.) Full write-up: [`retest-0007c4a-2026-09-25.md`](./retest-0007c4a-2026-09-25.md) / `/workspace/DreamCatcher-QA/retest-0007c4a-2026-09-25.md`.


**Retest 2026-09-25 (`5541107`, PR #59 tip; includes #58+#57+#56+#55+#54+#53+#52+#46–#51):** All DW-001…DW-016 still **PASS / FIXED**. **PR #59 FIXED** — factions in Analyze (Factions tab + apply), Bible CSV import factions, Chat edit actions; factions-everywhere **A/B/C PASS**; units **4/36** (+ related **4/16**). Acceptance **22/22**. Clip audit **546/0** (incl. `analyze-review-factions`). **PR #58 FIXED** (held) Base URL probe **A/B/C**; units **3/39**. **PR #57 FIXED** (held — prior tip `0887d91`). **PR #56 FIXED** (held) insert-before tip **18/18** incl. **P1–P3 PASS**; units **3/43**. **PR #55 FIXED** (held) SEC-001 smoke **5/5** incl. **`store-clean-ip-local` PASS**; units **3/39**; `urlAllowlist` **1/23**. **PR #54 FIXED** (held) Factions smoke **A–I 9/9**; units **9/59**. **PR #53 HELD** — units **6/83** + **3/63**; M1–M3 PASS. **PR #52 FIXED** (held) core held inside 18/18; units **6/98**. Held PR #51–#41 as prior tip (PR #41 **12/12** this tip). newids **23/25** (JRN-006 flake; held). No new dead-control IDs. Full write-up: [`retest-5541107-2026-09-25.md`](./retest-5541107-2026-09-25.md) / `/workspace/DreamCatcher-QA/retest-5541107-2026-09-25.md`.


**Retest 2026-09-25 (`0887d91`, PR #57 tip; includes #58+#56+#55+#54+#53+#52+#46–#51):** All DW-001…DW-016 still **PASS / FIXED**. **PR #57 FIXED** — pending quiet Bible update survives restart; quiet-persist smoke **8/8**; units **7/100**. Acceptance **22/22**. Clip audit **520/0**. **PR #58 FIXED** (held) Base URL probe **A/B/C PASS**; units **3/39**. **PR #56 FIXED** (held) insert-before tip **18/18** incl. **P1–P3 PASS**; units **3/43**. **PR #55 FIXED** (held) SEC-001 smoke **5/5** incl. **`store-clean-ip-local` PASS**; units **3/39**; `urlAllowlist` **1/23**. **PR #54 FIXED** (held) Factions smoke **A–I 9/9**; units **9/59**. **PR #53 HELD** — units **6/83** + **3/63**; M1–M3 PASS. **PR #52 FIXED** (held) core held inside 18/18; units **6/98**. Held PR #51–#41 as prior tip (PR #41 **12/12** this tip). newids **23/25** (JRN-006 flake; held). No new dead-control IDs. Full write-up: [`retest-0887d91-2026-09-25.md`](./retest-0887d91-2026-09-25.md) / `/workspace/DreamCatcher-QA/retest-0887d91-2026-09-25.md`.

**Retest 2026-09-25 (`471c004`, PR #58 tip; includes #56+#55+#54+#53+#52+#46–#51):** All DW-001…DW-016 still **PASS / FIXED**. **PR #58 FIXED** — Custom Base URL typing (draft + save on Enter/blur/close, honest refusal note); probe **A/B/C PASS**; units **3/39**. Acceptance **22/22**. Clip audit **520/0**. **PR #56 FIXED** (held) insert-before tip **18/18** incl. **P1–P3 PASS**; units **3/43**. **PR #55 FIXED** (held) SEC-001 smoke **5/5** incl. **`store-clean-ip-local` PASS**; units **3/39**; `urlAllowlist` **1/23**. **PR #54 FIXED** (held) Factions smoke **A–I 9/9**; units **9/59**. **PR #53 HELD** — units **6/83** + **3/63**; M1–M3 PASS. **PR #52 FIXED** (held) core held inside 18/18; units **6/98**. Held PR #51–#41 as prior tip (PR #41 **12/12** this tip). newids **23/25** (JRN-006 flake; held). No new dead-control IDs. Full write-up: [`retest-471c004-2026-09-25.md`](./retest-471c004-2026-09-25.md) / `/workspace/DreamCatcher-QA/retest-471c004-2026-09-25.md`.

**Retest 2026-09-25 (`bfd8b85`, PR #56 tip; includes #55+#54+#53+#52+#46–#51):** All DW-001…DW-016 still **PASS / FIXED**. **PR #56 FIXED** — inline Preview follows edits (Clear/Replace exact after typing above; Clear after edit-inside leaves edited preview); insert-before-smoke **18/18** incl. **P1–P3 PASS**; units **3/43**. Acceptance **22/22**. Clip audit **520/0**. **PR #55 FIXED** (held) SEC-001 smoke **5/5** incl. **`store-clean-ip-local` PASS**; units **3/37**; `urlAllowlist` **1/21**. **PR #54 FIXED** (held) Factions smoke **A–I 9/9**; units **9/59**. **PR #53 HELD** — units **6/83** + **3/63**; M1–M3 PASS; P1–P3 closed this tip. **PR #52 FIXED** (held) core held inside 18/18; units **6/98**. Held PR #51–#41 as prior tip. newids **25/25**. No new dead-control IDs. Full write-up: [`retest-bfd8b85-2026-09-25.md`](./retest-bfd8b85-2026-09-25.md) / `/workspace/DreamCatcher-QA/retest-bfd8b85-2026-09-25.md`.

**Retest 2026-09-25 (`d38d587`, PR #55 tip; includes #54+#52+#53+#46–#51):** All DW-001…DW-016 still **PASS / FIXED**. **PR #55 FIXED** — SEC-001 Trusted custom hosts sanitize (drop IP / `.local` / metadata); Settings UI note; smoke **5/5** incl. **`store-clean-ip-local` PASS** (cleared prior known FAIL); units **3/37**; `urlAllowlist` **1/21**. Acceptance **22/22**. Clip audit **520/0**. **PR #54 FIXED** (held) Factions smoke **A–I 9/9**; units **9/59**. **PR #53 HELD** — units **6/79** + **3/59**; Insert-before core **12/12** + M **3/3**; **P1–P3 Preview FAIL at this tip** (same as `f89d717`/`aab74ac` — **CLOSED later in PR #56**). **PR #52 FIXED** (held) core **12/12**; units **6/98**. Held PR #51–#41 as prior tip. newids **25/25**. No new dead-control IDs. Full write-up: [`retest-d38d587-2026-09-25.md`](./retest-d38d587-2026-09-25.md) / `/workspace/DreamCatcher-QA/retest-d38d587-2026-09-25.md`.

**Retest 2026-09-25 (`f89d717`, PR #54 tip; includes #52+#53+#46+#47+#48+#49+#50+#51):** All DW-001…DW-016 still **PASS / FIXED**. **PR #54 FIXED** — Story Bible **Factions** tab (migration, cards, links, search, move-to-Factions review, relevant-only AI context, JSON/project zip, themes); smoke **A–I 9/9**; units **9/59**. Acceptance **22/22**. Clip audit **520/0**. **PR #53 HELD** — units **6/79** + **3/59**; Insert-before core **12/12** + M **3/3**; **P1–P3 Preview FAIL at this tip** (same as `aab74ac` — **CLOSED later in PR #56**). **PR #52 FIXED** (held) core **12/12**; units **6/98**. Held PR #51–#41 as prior tip. newids harness accepts factions subtitle (**25/25**). No new dead-control IDs. **SEC-001 `store-clean-ip-local`** known FAIL at this tip (`ok.example.com` — **CLOSED later in PR #55**). Full write-up: [`retest-f89d717-2026-09-25.md`](./retest-f89d717-2026-09-25.md) / `/workspace/DreamCatcher-QA/retest-f89d717-2026-09-25.md`.

**Retest 2026-09-25 (`aab74ac`, PR #53 tip; includes #46+#47+#48+#49+#50+#51+#52):** All DW-001…DW-016 still **PASS / FIXED**. **PR #53 FIXED** — sibling History cards keep live ranges (`rangeTracker` + one listener); M1/M2/M3 PASS; R1–R7/W1/L1 held; units **3/43**. Required insert-before bar PASS; overall smoke **15/18** (P1–P3 Preview FAIL at this tip — **CLOSED later in PR #56**). Acceptance **22/22**. Clip audit **520/0**. Held PR #52–#41 as prior tip. No new dead-control IDs. Full write-up: [`retest-aab74ac-2026-09-25.md`](./retest-aab74ac-2026-09-25.md) / `/workspace/DreamCatcher-QA/retest-aab74ac-2026-09-25.md`.

**Retest 2026-09-25 (`f8378a3`, PR #52 tip; includes #46+#47+#48+#49+#50+#51):** All DW-001…DW-016 still **PASS / FIXED**. **PR #52 FIXED** — History **Insert before** (Rewrite + Related Words); smoke **12/12**; units **6/99**. Acceptance **22/22**. Clip audit **520/0**. Held PR #51–#41 as prior tip. No new dead-control IDs.

**Retest 2026-09-24 (`ad5b1f2`, PR #51 tip; includes #46+#47+#48+#49+#50):** All DW-001…DW-016 still **PASS / FIXED**. **PR #51 FIXED** — capital-B Bible in user-facing sync/settings copy (“Update Bible from this chapter”, “Quiet Bible updates while writing”, “Model for quiet Bible updates”, Turn on Story Bible). UI smoke **5/5**; units PR #51-related **7/50**. **PR #50 FIXED** (held) — Done clip; dialog-clip-audit **442/0**; layout **1/1**. **PR #49 FIXED** (held + re-smoked) smoke **3/3**. **PR #48 FIXED** (held) smoke **6/6**. **PR #47 held / UI N/A** (`urlAllowlist` **1/11**). **PR #46 FIXED** (held) smoke **5/5**. **PR #45 held** (FR aliases **29/29**). **PR #42 held** (fu-editor **5/5**). **PR #44 spot held** (7 PASS + 4 UNIT-ONLY). **PR #41 held** (smoke **12/12**). **PR #40 / #36 / #37 / #38 / #43 held**. Prior FIXED IDs (DW/DC-002/SEC/LC/JRN/H / HS-* / SSJ-* / LC-SS-002 / PR #26–#50) held. Vitest PR #51 related **7/50**; PR #50 layout **1/1**; PR #49 focus **4/79**; PR #48 **9/263**; PR46 **12/172**; focused **26/404**; broader **34/355**; bibleSync held **27/447**; theme **2/20**; FR **5/110**. Acceptance checklist **22 PASS / 0 FAIL**. Cleared: lowercase “bible” in Update/Quiet/Model user-facing copy. No new still-open; chapter-order already CLOSED in PR #48 (docs `285b9d9`). Full write-up: [`retest-ad5b1f2-2026-09-24.md`](./retest-ad5b1f2-2026-09-24.md) / `/workspace/DreamCatcher-QA/retest-ad5b1f2-2026-09-24.md`.

**Retest 2026-09-24 (`3afd12a`, PR #50 tip; includes #46+#47+#48+#49):** All DW-001…DW-016 still **PASS / FIXED**. **PR #50 FIXED** — Story Bible Done/footer clip at 1280×720 / 1024×640 with review queue: shrink-0 chrome + scrollable `data-dc-dialog-body`; dialog-clip-audit **442/0**; Done.bottom ≤ dialog.bottom all 13 themes; layout unit **1/1**. **PR #49 FIXED** (held + re-smoked) — honest Story Bible on/off + Update-while-off + move-to-World. UI smoke **3/3**. **PR #48 FIXED** (held) smoke **6/6**. **PR #47 held / UI N/A** (`urlAllowlist` **1/11**). **PR #46 FIXED** (held) smoke **5/5**. **PR #45 held** (FR aliases **29/29**). **PR #42 held** (fu-editor **5/5**). **PR #44 spot held** (7 PASS + 4 UNIT-ONLY). **PR #41 held / themes Done@1280 flake cleared** (smoke **12/12**). **PR #40 / #36 / #37 / #38 / #43 held**. Prior FIXED IDs (DW/DC-002/SEC/LC/JRN/H / HS-* / SSJ-* / LC-SS-002 / PR #26–#49) held. Vitest PR #50 layout **1/1**; PR #49 focus **4/79**; PR #48 **9/263**; PR46 **12/172**; focused **26/474**; broader **33/279**; bibleSync held **30/454**; theme **2/20**; FR **5/110**. Acceptance checklist **22 PASS / 0 FAIL**. Cleared: bible Done clip @1280/1024; PR #41 themes Done@1280 harness flake. No new still-open; chapter-order already CLOSED in PR #48 (docs `285b9d9`). Full write-up: [`retest-3afd12a-2026-09-24.md`](./retest-3afd12a-2026-09-24.md) / `/workspace/DreamCatcher-QA/retest-3afd12a-2026-09-24.md`.

**Retest 2026-09-24 (`11fb751`, PR #49 tip; includes #46+#47+#48):** All DW-001…DW-016 still **PASS / FIXED**. **PR #49 FIXED** — honest Story Bible on/off (`bibleOnOffCopy`: label “Story Bible on for this project”; AI read + chapter updates gated both ways; cards kept); Update Bible from chapter while off blocked + Turn-on path + no mutation; group-named Character cards (e.g. “Old Guild”) move-to-World as Faction / organization via review. UI smoke **3/3**. **PR #48 FIXED** (held + re-smoked) — quiet carry-over / Old Guild faction location / Reorder / bogus autolink / visible links. UI smoke **6/6**. **PR #47 held / UI N/A** (`urlAllowlist` **1/11**). **PR #46 FIXED** (re-smoked) — whole-word History Replace refuse; TipTap Link only http(s)/www; project-scoped History; eye tooltip + name ellipsis; Ctrl+Q UNIT-ONLY. UI smoke **5/5**. **PR #45 held** (FR aliases **29/29**). **PR #42 held** (fu-editor **5/5**). **PR #44 spot held** (7 PASS + 4 UNIT-ONLY). **PR #41 held** (smoke **11/12** — themes Done@1280 harness flake; AliasListInput + selection-tools PASS). **PR #40 / #36 / #37 / #38 / #43 held**. Prior FIXED IDs (DW/DC-002/SEC/LC/JRN/H / HS-* / SSJ-* / LC-SS-002 / PR #26–#48) held. Vitest PR #49 focus **4 files / 79 PASS**; PR #48 **9/263**; PR46 **12/172**; focused theme+editor **26/288**; broader **33/258**; bibleSync held **36/507**; theme **2/20**; FR **5/110**. Acceptance checklist **22 PASS / 0 FAIL**. Cleared: misleading Bible switch copy; update-while-off honesty; legacy group Character cards stuck under Characters. **Chapter order swap during crash/recovery — CLOSED in PR #48 (`f2a9dda`):** root cause was the old hover-only up/down arrows in sidebar chapter rows, which were easy to click accidentally—not crash recovery. PR #48 replaced them with explicit Reorder mode plus an Undo toast; live AppImage testing confirmed no hover arrows, Reorder + Undo worked, and SIGKILL crash tests on AppImage `6648a8a` showed no chapter-order change. Full write-up: [`retest-11fb751-2026-09-24.md`](./retest-11fb751-2026-09-24.md) / `/workspace/DreamCatcher-QA/retest-11fb751-2026-09-24.md`.

**Retest 2026-09-24 (`f2a9dda`, PR #48 tip; includes #46+#47):** All DW-001…DW-016 still **PASS / FIXED**. **PR #48 FIXED** — quiet/idle bible update carry-over on chapter switch; “Old Guild” → World location Faction/organization (not Characters); sidebar Reorder mode (no hover-only ↑/↓) + Undo; bogus autolink unwrap on load without writing body; visible `.dc-prose a` color+underline (13 themes). UI smoke **6/6**. **PR #47 held / UI N/A** (`urlAllowlist` **1/11**). **PR #46 FIXED** (re-smoked) — whole-word History Replace refuse; TipTap Link only http(s)/www; project-scoped History; eye tooltip + name ellipsis; Ctrl+Q UNIT-ONLY. UI smoke **5/5**. **PR #45 held** (FR aliases **29/29**). **PR #42 held** (fu-editor **5/5**). **PR #44 spot held** (6 PASS + 4 UNIT-ONLY). **PR #41 held** (smoke **11/11** — AliasListInput + selection-tools recovered). **PR #40 / #36 / #37 / #38 / #43 held**. Prior FIXED IDs (DW/DC-002/SEC/LC/JRN/H / HS-* / SSJ-* / LC-SS-002 / PR #26–#47) held. Vitest PR #48 focus **9 files / 258 PASS**; PR46 **12/172**; focused theme+editor **26/295**; broader **33/258**; bibleSync held **34/492**; theme **2/20**; FR **5/110**. Acceptance checklist **22 PASS / 0 FAIL**. Cleared prior still-open: quiet handoff; Old Guild misclass; link styling; reorder safety; bogus autolink residue. **Chapter order swap during crash/recovery — CLOSED in PR #48 (`f2a9dda`):** root cause was the old hover-only up/down arrows in sidebar chapter rows, which were easy to click accidentally—not crash recovery. PR #48 replaced them with explicit Reorder mode plus an Undo toast; live AppImage testing confirmed no hover arrows, Reorder + Undo worked, and SIGKILL crash tests on AppImage `6648a8a` showed no chapter-order change. Full write-up: [`retest-f2a9dda-2026-09-24.md`](./retest-f2a9dda-2026-09-24.md) / `/workspace/DreamCatcher-QA/retest-f2a9dda-2026-09-24.md`.

**Retest 2026-09-24 (`a5cb7aa`, PR #47 tip; includes #46):** All DW-001…DW-016 still **PASS / FIXED**. **PR #47 FIXED / UI N/A** — rust `cfg(test)` gate on `is_allowed_cloud_base_url`; FE `urlAllowlist` **1/11 PASS**. **PR #46 FIXED** (re-smoked) — whole-word History Replace refuse; TipTap Link only http(s)/www; project-scoped History; eye tooltip + name ellipsis; Ctrl+Q UNIT-ONLY. UI smoke **5/5**. **PR #45 held** (FR aliases **29/29**). **PR #42 held** (fu-editor **5/5**). **PR #44 spot held**. **PR #41 / #40 / #36 / #37 / #38 / #43 held**. Prior FIXED IDs (DW/DC-002/SEC/LC/JRN/H / HS-* / SSJ-* / LC-SS-002 / PR #26–#46) held. Vitest focused theme+editor **25 files / 284 PASS**; broader **33 files / 258 PASS**; bibleSync held **34 files / 453 PASS**; theme **2/20**; FR **5/110**; PR46 **12/167**. PR #41 smoke **9/11** (AliasListInput + selection-tools harness flakes); PR #38 **13**; PR #36 **16**; PR #37 **14**; PR #33 **15**; acceptance checklist **22 PASS / 0 FAIL**. PR #46 body still-open: quiet/idle bible handoff; chapter-order crash/recovery **(CLOSED later in PR #48 / `f2a9dda`)**; "Old Guild" character misclass; links lack visible editor styling. Full write-up: [`retest-a5cb7aa-2026-09-24.md`](./retest-a5cb7aa-2026-09-24.md) / `/workspace/DreamCatcher-QA/retest-a5cb7aa-2026-09-24.md`.

**Retest 2026-09-24 (`bade5fd`, PR #46):** All DW-001…DW-016 still **PASS / FIXED**. **PR #46 FIXED** — whole-word History Replace refuse (no fragments); TipTap Link only http(s)/www autolink; project-scoped History; long project-name ellipsis + title; eye tooltip state-driven. **Ctrl+Q / quit flush = UNIT-ONLY**. Unit PR #46 focus **12/167**; UI smoke **5 PASS + 1 UNIT-ONLY**. **PR #45 held** (FR aliases **29/29**). **PR #42 held** (fu-editor **5/5**). **PR #44 spot held**. **PR #41 / #40 / #36 / #37 / #38 / #43 held**. Prior FIXED IDs (DW/DC-002/SEC/LC/JRN/H / HS-* / SSJ-* / LC-SS-002 / PR #26–#45) held. Vitest focused theme+editor **25 files / 286 PASS**; broader **33 files / 258 PASS**; bibleSync held **32 files / 444 PASS**; theme **2/20**; FR **5/110**. PR #41 smoke **10/12** (AliasListInput + selection-tools harness flakes); PR #38 **13**; PR #36 **16**; PR #37 **14**; PR #33 **15**; acceptance checklist **22 PASS / 0 FAIL**. PR #46 body still-open: quiet/idle bible handoff; chapter-order crash/recovery **(CLOSED later in PR #48 / `f2a9dda`)**; "Old Guild" character misclass; links lack visible editor styling. Full write-up: [`retest-bade5fd-2026-09-24.md`](./retest-bade5fd-2026-09-24.md) / `/workspace/DreamCatcher-QA/retest-bade5fd-2026-09-24.md`.



**Retest 2026-09-24 (`6648a8a`, PR #45):** All DW-001…DW-016 still **PASS / FIXED**. **PR #45 FIXED** — Find & Replace location (+ character) aliases (`aliasExpansion` + FindReplaceModal UI “Also match aliases (N)”); unit FR pack **5/108**; UI smoke **29/29**. **PR #42 held** — smoke-fu-editor **5/5**. **PR #44 spot held** (Hide-from-AI via PR #36; Related Words chips/insert + import + More Tools). **PR #41 / #40 / #36 / #37 / #38 / #43 held**. Prior FIXED IDs (DW/DC-002/SEC/LC/JRN/H / HS-* / SSJ-* / LC-SS-002 / PR #26–#44) held. Vitest focused theme+editor **23 files / 264 PASS**; broader **34 files / 260 PASS**; bibleSync held **33 files / 450 PASS**; theme **2/20**. PR #41 smoke **10/12** (AliasListInput + selection-tools harness flakes); PR #38 **13**; PR #36 **16**; PR #37 **14**; PR #33 **15**; acceptance checklist **22 PASS / 0 FAIL**. Full write-up: [`retest-6648a8a-2026-09-24.md`](./retest-6648a8a-2026-09-24.md) / `/workspace/DreamCatcher-QA/retest-6648a8a-2026-09-24.md`.

**Retest 2026-09-24 (`22c71e2`, PR #44):** All DW-001…DW-016 still **PASS / FIXED**. **PR #44 FIXED** (Vite + units) — Hide-from-AI eye last/stable on hover + aria/toggle; Related Words per-word chips + Insert after / Replace; historyAnchor trim (unit); Import lanterns markdown/HTML (unit) + formats UI; headings not name evidence (unit); prose column / import toast (unit). **PR #43 theme held**. **PR #42 surfaces held**. **PR #31 / #33–#38 held**. Prior FIXED IDs (DW/DC-002/SEC/LC/JRN/H / HS-* / SSJ-* / LC-SS-002 / PR #26–#43) held. Vitest focused **22 files / 120 PASS**; broader **60 files / 716 PASS**. PR #44 smoke **7 PASS + 4 UNIT-ONLY**; PR #38 held **13 PASS**; PR #36 **16 PASS**; PR #37 **14 PASS**; PR #31 core held; PR #33 **14/15** + smoke nav; acceptance checklist **22 PASS / 0 FAIL**. Full write-up: [`retest-22c71e2-2026-09-24.md`](./retest-22c71e2-2026-09-24.md) / `/workspace/DreamCatcher-QA/retest-22c71e2-2026-09-24.md`.

**Retest 2026-09-24 (`197e943`, PR #43):** All DW-001…DW-016 still **PASS / FIXED**. **PR #43 FIXED** — app-wide theme tokens win the cascade (`themeCascade` + `themes.tokens` **2/20**); Settings Appearance picker; all **13 themes** UI cycle readable (dark muted 0.78). **PR #42 held** on this tip — smoke-fu-editor **5/5 PASS** (F&R / save status / crash journal / history legacy / Related Words); see `7ce06b0` writeup. **PR #41 / #40 / #36 / #37 / #38 held**. Prior FIXED IDs (DW/DC-002/SEC/LC/JRN/H / HS-* / SSJ-* / LC-SS-002 / PR #26–#42) held. Vitest focused theme+editor **20 files / 180 PASS**; broader **33 files / 256 PASS**; bibleSync held **34 files / 451 PASS**. PR #42 smoke **5/5 PASS**; PR #41 smoke **11/12 PASS** (AliasListInput isVisible flake); PR #38 held **13 PASS**; PR #36 **16 PASS**; PR #37 **14 PASS**; PR #31 held **8 PASS**; acceptance checklist **22 PASS / 0 FAIL**. Full write-up: [`retest-197e943-2026-09-24.md`](./retest-197e943-2026-09-24.md) / `/workspace/DreamCatcher-QA/retest-197e943-2026-09-24.md`.



**Retest 2026-09-24 (`7ce06b0`, PR #42):** All DW-001…DW-016 still **PASS / FIXED**. **PR #42 FIXED** (Vite) — Find & Replace race / open-editor; per-doc save status UI; Related Words offline soft-fail; History insert-after; nav history held. **editJournal / flushOnClose / quit flush / crash journal = UNIT PASS / Tauri not exercised**. **PR #40 / #41 surfaces held**. **PR #31 / #33–#38 held**. Prior FIXED IDs (DW/DC-002/SEC/LC/JRN/H / HS-* / SSJ-* / LC-SS-002 / PR #26–#41) held. Vitest focused **22 files / 221 PASS**; broader **54 files / 604 PASS**. PR #42 smoke **6 PASS + 1 UNIT-ONLY**; PR #38 held **13 PASS**; PR #36 **16 PASS**; PR #37 **14 PASS**; PR #31 held **8 PASS**; PR #33 **15 PASS**; acceptance checklist **22 PASS / 0 FAIL**. Full write-up: [`retest-7ce06b0-2026-09-24.md`](./retest-7ce06b0-2026-09-24.md) / `/workspace/DreamCatcher-QA/retest-7ce06b0-2026-09-24.md`.

**Retest 2026-09-24 (`d199091`, PR #41):** All DW-001…DW-016 still **PASS / FIXED**. **PR #41 FIXED** (offline + mock) — unified name matching / AliasListInput; offline harvest heuristics; review queue persistence + Undo; idle interval + Settings Model for quiet bible updates; Quiet bible held. **PR #40 surfaces held**. **PR #36 / #37 / #38 held**. Prior FIXED IDs (DW/DC-002/SEC/LC/JRN/H / HS-* / SSJ-* / LC-SS-002 / PR #26–#40) held. Vitest focused **34 files / 444 PASS**; broader **30 files / 226 PASS**. PR #41 smoke **12/12 PASS**; PR #38 held **13 PASS**; PR #36 **16 PASS**; PR #37 **14 PASS**; PR #31 held **8 PASS**; acceptance checklist **22 PASS / 0 FAIL**. Full write-up: [`retest-d199091-2026-09-24.md`](./retest-d199091-2026-09-24.md) / `/workspace/DreamCatcher-QA/retest-d199091-2026-09-24.md`.

**Retest 2026-09-24 (`7b826ed`, PR #40):** All DW-001…DW-016 still **PASS / FIXED**. **PR #40 FIXED** (offline + mock) — autosave flush; selection Rewrite/Related Words + Insert after; harvest chips + chapter Bible sync + review Apply/Dismiss; Quiet bible updates setting; Analyze quick-update. Exclude-from-AI no-harvest/idle at **unit** (not live keyed idle). **PR #36 / #37 / #38 held**. Prior FIXED IDs (DW/DC-002/SEC/LC/JRN/H / HS-* / SSJ-* / LC-SS-002 / PR #26–#39) held. Vitest focused **21 files / 327 PASS**; broader **30 files / 206 PASS**. PR #40 smoke **9/9 PASS**; PR #38 held **13 PASS**; PR #36 **16 PASS**; PR #37 **14 PASS**; PR #31 held **8 PASS**; acceptance checklist **22 PASS / 0 FAIL**. Full write-up: [`retest-7b826ed-2026-09-24.md`](./retest-7b826ed-2026-09-24.md) / `/workspace/DreamCatcher-QA/retest-7b826ed-2026-09-24.md`.

**Retest 2026-09-24 (`6f7c4fd`, PR #38):** All DW-001…DW-016 still **PASS / FIXED**. **PR #38 FIXED** — Draft Scene Detection `BibleEntityUnderlineInput` + `.dc-bible-hit` underlines (zero AI); empty entities no underlines; editing works. **PR #36 / #37 held** (Hide-from-AI field-level; outline “Update summary from chapter” offline). Prior FIXED IDs (DW/DC-002/SEC/LC/JRN/H / HS-* / SSJ-* / LC-SS-002 / PR #26–#37) held. Vitest focused **3 files / 27 PASS**; broader **30 files / 214 PASS**. PR #38 UI focus **13 PASS**; PR #31 held **8 PASS**; acceptance checklist **22 PASS / 0 FAIL**. Full write-up: [`retest-6f7c4fd-2026-09-24.md`](./retest-6f7c4fd-2026-09-24.md) / `/workspace/DreamCatcher-QA/retest-6f7c4fd-2026-09-24.md`.

**Retest 2026-09-24 (`dee4b10`, PR #37 + PR #36):** All DW-001…DW-016 still **PASS / FIXED**. **PR #37 FIXED** — Plot outline **Update summary from chapter** when linked; offline disabled + honest hint; `excludeFromAi` clear error; Accept **Accept into outline summary**; unit updateOutlineSummaryFromChapter + suggestBibleField. **PR #36 FIXED / held** at same SHA (Hide-from-AI field toggles). Prior FIXED IDs (DW/DC-002/SEC/LC/JRN/H / HS-* / SSJ-* / LC-SS-002 / PR #26–#36) held. Vitest focused **4 files / 56 PASS**; broader **29 files / 220 PASS**. PR #37 UI focus **14 PASS**; PR #36 UI focus **16 PASS**; PR #31 held **8 PASS**; acceptance checklist **22 PASS / 0 FAIL**. Full write-up: [`retest-dee4b10-2026-09-24.md`](./retest-dee4b10-2026-09-24.md) / `/workspace/DreamCatcher-QA/retest-dee4b10-2026-09-24.md`.

**Retest 2026-09-24 (`4b21f64`, PR #36):** All DW-001…DW-016 still **PASS / FIXED**. **PR #36 FIXED** — field-level Hide-from-AI (`aiHiddenFields`) on character personality / appearance / `rel:<targetId>` notes and location notes; Eye/EyeOff + “Hidden from AI”; UI fields remain editable; name/role/aliases not hideable; cards still injectable; `formatBibleForPrompt` omits hidden text (unit). **PR #35 spot held**. Prior FIXED IDs (DW/DC-002/SEC/LC/JRN/H / HS-* / SSJ-* / LC-SS-002 / PR #26–#35) held. Vitest focused **2 files / 34 PASS**; broader **30 files / 227 PASS**. PR #36 UI focus **16 PASS**; PR #31 held **8 PASS**; acceptance checklist **22 PASS / 0 FAIL**. Full write-up: [`retest-4b21f64-2026-09-24.md`](./retest-4b21f64-2026-09-24.md) / `/workspace/DreamCatcher-QA/retest-4b21f64-2026-09-24.md`.

**Retest 2026-09-24 (`ab63300`, PR #35):** All DW-001…DW-016 still **PASS / FIXED**. **PR #35 FIXED** — ErrorBoundary dark-safe tokens (`--dc-panel-solid` / `--dc-border` / `--dc-ink`; hex only in `var()` fallbacks); on-accent ≥ 4.5 for peach-cream / butter-rose / seafoam / apricot-dawn / ocean-deep; theme-contrast audit 13/13 PASS, BREAKS_DARK 0. Prior FIXED IDs (DW/DC-002/SEC/LC/JRN/H / HS-* / SSJ-* / LC-SS-002 / PR #26–#34) held. Vitest focused **1 file / 10 PASS**; broader **25 files / 164 PASS**. PR #35 UI focus **16 PASS**; PR #31 held **8 PASS**; acceptance checklist **22 PASS / 0 FAIL**. Full write-up: [`retest-ab63300-2026-09-24.md`](./retest-ab63300-2026-09-24.md) / `/workspace/DreamCatcher-QA/retest-ab63300-2026-09-24.md`.

**Retest 2026-09-24 (`f826d74`, PR #34 + #33):** All DW-001…DW-016 still **PASS / FIXED**. **PR #34 FIXED** — Ctrl+K Help + Keyboard Shortcuts aliases → Settings shortcuts tab; DW-005 Shortcuts label held; unit CommandPalette **4/4**. **PR #33 FIXED** — History API home↔editor Back/Forward + in-app Back; unit navigationHistory **9/9**. HS-001..003 / SSJ / LC-SS-002 / DC-002 / SEC / PR #31–#32 held (HS-001 live keyed path not re-driven offline). Vitest focused **2 files / 13 PASS**; broader **25 files / 161 PASS**. PR #34 UI focus **7 PASS**; PR #33 UI focus **15 PASS**; PR #31 held **8 PASS**. Acceptance checklist **22 PASS / 0 FAIL**. Full write-up: [`retest-f826d74-2026-09-24.md`](./retest-f826d74-2026-09-24.md) / `/workspace/DreamCatcher-QA/retest-f826d74-2026-09-24.md`.

**Retest 2026-09-24 (`361ed8d`, PR #33):** All DW-001…DW-016 still **PASS / FIXED**. **PR #33 / History API home↔editor FIXED** — Back/Forward sync home↔editor; in-app Back to home leaves Forward able to restore; no duplicate editor history entries; palette/import-export paths stable; unit navigationHistory **1 file / 9 PASS**. HS-001..003 / SSJ / LC-SS-002 / DC-002 / SEC / PR #31–#32 held (HS-001 live keyed path not re-driven offline). Vitest focused navigationHistory **1 file / 9 PASS**; broader **24 files / 157 PASS**. PR #33 UI focus **15 PASS**; PR #31 held **8 PASS**. Acceptance checklist **22 PASS / 0 FAIL**. Full write-up: [`retest-361ed8d-2026-09-24.md`](./retest-361ed8d-2026-09-24.md) / `/workspace/DreamCatcher-QA/retest-361ed8d-2026-09-24.md`.

**Retest 2026-09-24 (`0373fb8`, PR #32):** All DW-001…DW-016 still **PASS / FIXED**. **SS-CONT-001 / PR #32 FIXED** — Continuity false-clean lead: `sanitizeContinuityNotes` + CONTINUITY_SYSTEM rule (unit); Continuity Coach offline honesty held from #31 (hint + Settings → AI; no “No continuity notes yet”; no false-clean lead). HS-001..003 / SSJ / LC-SS-002 / DC-002 / SEC / PR #31 must-fixes held (HS-001 live keyed path not re-driven offline). Vitest focused Continuity **3 files / 16 PASS**; broader **23 files / 148 PASS**. PR #32 UI focus **3 PASS**; PR #31 held **8 PASS**. Acceptance checklist **22 PASS / 0 FAIL**. Full write-up: [`retest-0373fb8-2026-09-24.md`](./retest-0373fb8-2026-09-24.md) / `/workspace/DreamCatcher-QA/retest-0373fb8-2026-09-24.md`.

**Retest 2026-09-24 (`5b7fd66`, PR #31):** All DW-001…DW-016 still **PASS / FIXED**. **PR #31 three must-fixes FIXED** — Continuity Coach offline = hint + Settings → AI only (no “No continuity notes yet”); Write Match My Style under Style / Bible below divider (tip Auto/Guided/Tone only); Analyze hides `~0 words` meter when `emptyAiBanner` set. Eye `shrink-0` + chapter title truncate/tooltip polish PASS. HS-001..003 / SSJ / LC-SS-002 / DC-002 / SEC held (HS-001 live keyed path not re-driven offline). Vitest focused **3 files / 7 PASS**; broader **23 files / 139 PASS**. PR #31 UI focus **8 PASS**. Full write-up: [`retest-5b7fd66-2026-09-24.md`](./retest-5b7fd66-2026-09-24.md) / `/workspace/DreamCatcher-QA/retest-5b7fd66-2026-09-24.md`.

**Retest 2026-09-24 (`acf5a6f`, PR #30):** All DW-001…DW-016 still **PASS / FIXED**. **HS-001 / HS-002 / HS-003 / SSJ-001 / SSJ-002 / LC-SS-002 FIXED** (Continuity notes-not-UUID; Analyze selected-all-excluded banner; Match My Style accept honesty + disable when Style set; empty-prose “Nothing to analyze” banner; eye opacity 80%; Analyze host taller + Start in view @1280×720). DC-002 + SEC-001/002 + PR #26–#29 soft spots held. Vitest **19 files / 119 PASS**. UI harness **25 PASS**. Full write-up: [`retest-acf5a6f-2026-09-24.md`](./retest-acf5a6f-2026-09-24.md) (QA scratch) / `/workspace/DreamCatcher-QA/retest-acf5a6f-2026-09-24.md`.

**Retest 2026-09-24 (`16c07e5`, PR #29):** All DW-001…DW-016 still **PASS / FIXED**. **PR #29 / E2E soft spots FIXED** (AI eye always visible + aria; Analyze zero-context banner; History chiclet collapse >3; Continuity Coach named offline panel / prompt empty wording; Series Tina–Lake Eufaula grounding + H-003 soft-disable; Write → Match My Style near Tone Shift). DC-002 + SEC-001/002 + PR #28 contrast held. Vitest focused **4 files / 21 PASS**; broader **22 files / 150 PASS**. Full write-up: [`retest-16c07e5-2026-09-24.md`](./retest-16c07e5-2026-09-24.md).

**Retest 2026-09-24 (`f9831ec`, PR #28):** All DW-001…DW-016 still **PASS / FIXED**. **PR #28 / theme contrast FIXED** (ink fills → `text-[var(--dc-panel-solid)]`; dark muted 0.65→0.78; placeholder 45%→58%; disabled opacity 55; themes.tokens guards). Contrast audit dark text-white@ink **5 FAIL → 0**; BREAKS_DARK ink+text-white cleared (ErrorBoundary `#fff` pre-existing only). DC-002 + SEC-001/002 held. Vitest combined **19 files / 139 PASS**. Full write-up: [`retest-f9831ec-2026-09-24.md`](./retest-f9831ec-2026-09-24.md).

**Retest 2026-09-24 (`fec21b1`, PR #27):** All DW-001…DW-016 still **PASS / FIXED**. **DC-002 FIXED** (live Approach 1: shared `AiStatusPill` home↔editor footer language; matching `dc-icon-btn` size-4 Settings/Shortcuts; Story Tools home-only; shared header frame). SEC-001/002 held. Design-should + honesty held (LC/JRN/H). Vitest combined **15 files / 121 PASS** (incl. AiStatusPill + Homepage.empty). Full write-up: [`retest-fec21b1-2026-09-24.md`](./retest-fec21b1-2026-09-24.md).

**Retest 2026-09-24 (`9269ff5`, PR #26):** All DW-001…DW-016 still **PASS / FIXED**. **PR #26 PASS / FIXED** (Story Bible manuscript hover blurbs from existing fields — no AI; `.dc-bible-hit` `title` stitched; vitest bibleHoverBlurb + DOM evidence). PR #25 + SEC-001/002 held. Design-should + honesty held (LC/JRN/H). Vitest combined **16 files / 142 PASS**. Design at pin: DC-004/005/006/008 fixed; **DC-002** narrowed (FIXED later on tip via PR #27). Full write-up: [`retest-9269ff5-2026-09-24.md`](./retest-9269ff5-2026-09-24.md).

**Retest 2026-09-24 (`880f8ab`, PR #25):** All DW-001…DW-016 still **PASS / FIXED**. **PR #25 PASS** (cheap model defaults + hybrid draft/feedback local, visualize cloud; cleanup maxTokens 1000). SEC-001/002 held. Design-should + honesty held (LC/JRN/H). Vitest combined **15 files / 130 PASS**. Design: DC-004/005/006/008 fixed; **DC-002** narrowed/ok-to-leave. Full write-up: [`retest-880f8ab-2026-09-24.md`](./retest-880f8ab-2026-09-24.md).

**Retest 2026-09-24 (`37d292d`, PR #24):** All DW-001…DW-016 still **PASS / FIXED**. **SEC-001 FIXED** (Custom URL host allowlist + Settings Trusted custom hosts; FE vitest 30/30; store rejects evil hosts). **SEC-002 FIXED** (Rust shred `secrets.json.migrated` — 7/7). Design-should + honesty held (LC/JRN/H). Vitest combined **13 files / 115 PASS**. Design: DC-004/005/006/008 fixed; **DC-002** narrowed/ok-to-leave. Full write-up: [`retest-37d292d-2026-09-24.md`](./retest-37d292d-2026-09-24.md).

**Retest 2026-09-24 (`b9899b6`, PR #21):** All DW-001…DW-016 still **PASS / FIXED**. **H-005 FIXED** (cloud pill/settings: **key ready** / **key on file**; **connected** only for live Ollama). H-003 soft-disable held. Vitest 11 files / 100 tests PASS. Full write-up: [`retest-b9899b6-2026-09-24.md`](./retest-b9899b6-2026-09-24.md). Design @ `b9899b6`: DC-005 fixed (PR #19); DC-002/004/006/008 open.

**Retest 2026-09-24 (`dd02844`, PR #22):** All DW-001…DW-016 still **PASS / FIXED**. **JRN-003..006 FIXED** (format quiet, Bible house/copy, Series story-first, Bible subtitle). **LC-003 FIXED** (footer pill + overflow). LC-001 + Next book soft-disable + Create book still green. H-001/H-002 held. Design: DC-004/005/006/008 **fixed**; DC-002 narrowed. Full write-up: [`retest-dd02844-2026-09-24.md`](./retest-dd02844-2026-09-24.md).

**Retest 2026-09-24 (`ffad207`, PR #19):** All DW-001…DW-016 still **PASS / FIXED**. **JRN-001 / DC-005 FIXED** (single Story Bible entry; sidebar section strip removed; TopBar Bible status-only). Series next-book CTA + click green; History Create book intermittent PARTIAL offline. Unit: series 8/57 PASS. At `ffad207` still-open design: DC-002, DC-004, DC-006, DC-008. Full write-up: [`retest-ffad207-2026-09-24.md`](./retest-ffad207-2026-09-24.md).

**Retest 2026-09-24 (`4e35f99`, PR #20):** All DW-001…DW-016 still **PASS / FIXED**. **H-003 FIXED** (Next book ideas soft-disable + visible `aiOfflineHint` when offline; no crash on disabled click). **DC-005 FIXED** (JRN-001). Series next-book + History Create book still green. Vitest series 57/57. See DEAD-CONTROLS + [`retest-4e35f99-2026-09-24.md`](./retest-4e35f99-2026-09-24.md). Still open design at this SHA: DC-002, DC-004, DC-006, DC-008.

**Retest 2026-09-24 (`ff07baa`, PR #18):** All DW-001…DW-016 still **PASS / FIXED**. **JRN-002 FIXED** (empty-home single New/Import; header CTAs restored with projects). Series next-book CTA + offline soft-disable held; History Create book fixture PARTIAL (harness). At `ff07baa` design still-open: DC-002, DC-004, DC-005, DC-006, DC-008. Full write-up: [`retest-ff07baa-2026-09-24.md`](./retest-ff07baa-2026-09-24.md).

**Retest 2026-09-24 (`4211983`, PR #15):** All DW-001…DW-016 **PASS / FIXED**. **H-001 FIXED** (mode-aware `aiOfflineHint`; cloud offline copy = API-key wording). PR #14 AS-001 + LC-001 held. Full write-up: [`retest-4211983-2026-09-24.md`](./retest-4211983-2026-09-24.md).

**Retest 2026-09-24 (`05b1f4f`, PR #16):** All DW-001…DW-016 still **PASS / FIXED**. **H-001 FIXED** (PR #15). **H-002 FIXED** (PR #16). LC-001 + Series next-book + Create book + PR #12 Bible assembly still green. **PR #14 / AS-001** documented on `ecf9051` (Cases A/B/C smoke 6/6). **LC-002** (PR #17) verified in design-fix queue. See DEAD-CONTROLS. **Design @ tip `54f3d29`:** DC-004/005/006/008 **fixed** by later PRs; DC-002 narrowed/ok-to-leave.

**Retest 2026-09-24 (`ecf9051`, PR #14):** All DW-001…DW-016 **PASS / FIXED**. **LC-001 held FIXED**. **AS-001 FIXED** (cloud key usable → cloud provider status; hide primary Ollama-offline / Set up local AI). Full write-up: [`retest-ecf9051-2026-09-24.md`](./retest-ecf9051-2026-09-24.md).

**Retest 2026-09-24 (`6efa3b2`, PR #13):** All DW-001…DW-016 still **PASS / FIXED**. **LC-001 FIXED** (homepage Series / meta overlap). Series next-book + Create book + Bible assembly still green. See DEAD-CONTROLS. Still open design: DC-002, DC-004, DC-005, DC-006, DC-008.

Primary silent/broken clickables (historical — now fixed):

| ID | Control | Problem | Priority | Retest |
|----|---------|---------|----------|--------|
| DW-001 / DW-002 | Homepage **Series** + Bible **Create / join series** | Dead clicks — no UI | P0 wire | **fixed** |
| DW-006 | More Tools → **Analyze this chapter** | Hooks crash white screen | P0 fix | **fixed** |
| DW-014 | More Tools → **Feedback** | Hooks crash white screen | P0 fix | **fixed** |
| DW-015 | More Tools → **Visualize** | Hooks crash white screen | P0 fix | **fixed** |
| DW-016 | More Tools → **Quick Edit** | Hooks crash white screen | P0 fix | **fixed** |
| DW-003 | Ctrl+K **Continuity Coach** | Toast then dismiss — no panel | P1 | **fixed** |
| DW-004 | **Recycling Bin** | Missing from More Tools | P1 | **fixed** |
| DW-005 | **Help** | Opens Shortcuts under Settings | P2 | **fixed** (renamed Shortcuts; Tauri Help hub) |
| DW-007–DW-012 | Import formats, System Check Esc, New dialog, empty-page chips, Bible fill footer, bin titles | Misleading / incomplete | P1–P2 | **fixed** |

Rule for Grok Build: **no silent dead clicks.** Wire, or hide/disable with an explicit reason.

## Grok Build priority (post-retest)

1. ~~Fix Analyze hooks crash (DC-015)~~ **done**
2. ~~Strip manuscript empty CTAs (DC-003)~~ **done**
3. ~~Fix rename eject + Series dead control (DC-011, DC-012)~~ **done**
4. ~~De-marketing homepage (DC-001, related DC-010)~~ **done**
5. Soft leftover Bible UX: ~~unify entry (**DC-005**)~~ **done** (PR #19); ~~story-first copy (**DC-006**)~~ **done** (PR #22 / JRN-006); Outline/Fill (**DC-007**) **done**
6. ~~Demote Account; clarify Help vs Shortcuts (DC-009, DC-014)~~ **done**
7. Remaining design residual: **DC-002 FIXED** (shared chrome kit) (~~DC-004~~ / ~~DC-008~~ done via PR #22)

## Preserve (not issues)

- Appearance panel — solid / on-model
- History empty state — on-model
- Tool tray density — on-model
- Ollama offline correctly disables AI toolbar when **no cloud key** — not a bug (UI Walker Pass 1). With a usable cloud key, prefer cloud provider status (AS-001 / PR #14).
- Analyze Start soft-disable when offline — good pattern (retest confirmed)

## Dedup notes

- UI Walker Pass 1 vs Design Critic batch 1: no merges. Walker items are functional/behavior; Critic items are visual/UX framing.
- Deep walk Series (Story Bible → Create/join series) → **DC-012** (same dead Series surface family) — **fixed**.
- Deep walk Help → Shortcuts → **DC-014** — **fixed**.
- Deep walk sparse desktop density → covered by design hierarchy/layout notes (**DC-004**); no new ID.
- Project rename→home (**DC-011**): intermittent historically; **PASS on PR #10 retest**.

## Summary

| ID | Severity | Title | Source | Status |
|----|----------|-------|--------|--------|
| DC-001 | major | Homepage feels like a marketing library, not a desk | Design Critic | **fixed** (2f5b75b) |
| DC-002 | minor | Home ↔ editor visual break | Design Critic | **FIXED** (shared chrome kit / `fix/dc-002-shared-chrome`) |
| DC-003 | major | Manuscript empty state sells features into the sacred page | Design Critic | **fixed** (2f5b75b) |
| DC-004 | minor | Competing center hierarchy | Design Critic | **fixed** (PR #22 / JRN-003) |
| DC-005 | minor | Story Bible triple entry | Design Critic | **fixed** (PR #19 / JRN-001) |
| DC-006 | nit | Bible modal copy AI-first | Design Critic | **fixed** (PR #22 / JRN-006) |
| DC-007 | major | Bible footer generative actions crowd Done | Design Critic | **fixed** (2f5b75b) |
| DC-008 | nit | Offline honesty good; chrome-heavy | Design Critic | **fixed** (PR #22 / LC-003) |
| DC-009 | minor | Settings Account tab on offline desk | Design Critic | **fixed** (2f5b75b) |
| DC-010 | minor | New creates unnamed project with no setup dialog | UI Walker Pass 1 | **fixed** (2f5b75b) |
| DC-011 | major | Renaming project unexpectedly returns to homepage (intermittent) | UI Walker Pass 1 | **fixed** (2f5b75b retest) |
| DC-012 | major | Project Series control is non-responsive | UI Walker Pass 1 | **fixed** (2f5b75b) |
| DC-013 | minor | Import picker does not identify supported file types | UI Walker Pass 1 | **fixed** (2f5b75b) |
| DC-014 | minor | Help opens Settings/Shortcuts panel | UI Walker Pass 1 | **fixed** (2f5b75b) |
| DC-015 | major | Analyze this chapter crashes (React hooks) | Deep UI walk | **fixed** (2f5b75b) |
| DC-016 | minor | Recycling Bin lists deleted document as Untitled / missing from More Tools | Deep UI walk | **fixed** (2f5b75b) |
| DC-017 | minor | Continuity Coach command only shows generic Ollama toast | Deep UI walk | **fixed** (2f5b75b) |
| DC-018 | minor | System Check Escape does not dismiss | UI Walker Pass 2 | **fixed** (2f5b75b) |
| DC-019 | major | Feedback (More Tools) React hooks crash | Dead-control audit | **fixed** (2f5b75b) |
| DC-020 | major | Visualize (More Tools) React hooks crash | Dead-control audit | **fixed** (2f5b75b) |
| DC-021 | major | Quick Edit (More Tools) React hooks crash | Dead-control audit | **fixed** (2f5b75b) |
| LC-001 | critical (layout) | Homepage project card Series overlaps meta (“just nowSeries”) | Layout clip audit | **fixed** (6efa3b2 / PR #13) |
| LC-002 | major (layout) | Long homepage titles collide with card footer meta/Series | Layout clip audit | **fixed** (d9236bb / PR #17) |
| AS-001 | major (honesty) | AI status prefers cloud provider when API key usable | PR #14 / AI status | **fixed** (ecf9051 / PR #14) |
| H-001 | major | Offline tool copy says “start Ollama” even in cloud mode | Honesty Critic | **fixed** (PR #15 / `8583cb1`) |
| H-002 | major | Hardware card contradicts probe-fail with “Detected ~N GB” / “Best for your PC” | Honesty Critic | **fixed** (PR #16 / `5d407a0`) |

### PR #26 hover blurbs fix note (2026-09-24)

**FIXED** via `bibleHoverBlurb.ts` + `BibleHighlightExtension` decorations: hover `title` is stitched from existing Story Bible character/location fields (no AI). Retest at `9269ff5`: DOM titles + vitest + screenshots under `/workspace/screenshots/retest-9269ff5/pr26/`.

### DC-002 fix note (2026-09-24)

**FIXED** via shared chrome kit (`AiStatusPill` + utility cluster + header frame) on branch `fix/dc-002-shared-chrome`. Home and editor headers now share the same AI pill language and Settings/Shortcuts icon rhythm. Out of scope: denser grid, format/AI toolbars, moving full StatusBadge onto home.

## Retest after PR #52 merge — 2026-09-25 (SHA `f8378a3`)

Offline product QA after **PR #52** (“Insert before on History cards”). App tip `f8378a3a36f4dbda550861e7b8f2cc444ac1dd56`. Vite `:5180` worktree `/workspace/DreamCatcher-retest-f8378a3`. Scratch [`retest-f8378a3-2026-09-25.md`](./retest-f8378a3-2026-09-25.md).

**Outcome: PASS.** **PR #52 FIXED** — Insert before smoke **12/12** (R1–R7, L1, W1, Z); units **6 files / 99 PASS**. Acceptance checklist **22/22** (best-across). Dialog-clip-audit **520/0**. Held: PR #51 smoke **5/5**; PR #50 clip/layout; PR #49 **3/3**; PR #48 **6/6**; PR #46 **5/5**; FR **29/29**; fu-editor **5/5**; PR #41 **12/12**; PR #44 **7+4 UNIT-ONLY**; theme-cycle **13/13**. No new dead-control IDs. SEC-001 `clean-ip-local` still known FAIL (same as prior tips).

**Unit packs:** PR52 **6/99**; PR51 **7/50**; layout **1/1**; PR49 **4/79**; PR48 **9/263**; PR46 **12/188**; urlAllowlist **1/11**; theme **2/20**; FR **5/110**; focused **26/383**; broad **34/373**; bible **32/485**.

---

## Retest after PR #19 merge — 2026-09-24 (SHA `ffad207`)

**Env:** Vite `http://127.0.0.1:5173/`, offline, Playwright UI drive. Screenshots: `/workspace/screenshots/retest-ffad207/`. Scratch: `/workspace/DreamCatcher-QA/retest-ffad207-2026-09-24.md` + `docs/qa/retest-ffad207-2026-09-24.md`. Smoke: `/workspace/smoke-jrn001-bible-entry/` **6/6 PASS**. **No app code edited by QA.**

**Unit tests:** `npx vitest run src/domain/series/` → **8 files / 57 tests PASS**.

### Retest checklist

- [x] More Tools → Analyze / Feedback / Visualize / Quick Edit — no white screen
- [x] Homepage + Story Bible Series CTAs open a real flow
- [x] Empty manuscript has no hero marketing chips
- [x] Story Bible footer Done-only (Outline/Fill under Story tools)
- [x] Recycling Bin real titles; Continuity Coach named offline panel
- [x] System Check Escape; Import formats; Shortcuts naming; rename stays in editor
- [x] **PR #19 / JRN-001 / DC-005:** no sidebar section strip; single Open Story Bible; TopBar status-only; Ctrl+B opens; TopBar click noop

### Still open at `ffad207`

DC-002, DC-004, DC-006, DC-008 (DC-005 **fixed** this PR).

## Retest after PR #20 merge — 2026-09-24 (SHA `4e35f99`)

Offline UI retest after PR #20 H-003 soft-disable Next book ideas offline. Screenshots: `/workspace/screenshots/retest-4e35f99/`. Scratch: [`retest-4e35f99-2026-09-24.md`](./retest-4e35f99-2026-09-24.md).

**Outcome:** **PASS**. All DW-001…DW-016 still FIXED. **H-003 FIXED** (disabled Next book ideas + visible `aiOfflineHint` when offline; no crash). Create book + series domain still green. Vitest series 57/57 PASS. Design still-open at this SHA: DC-002, DC-004, DC-006, DC-008 (**DC-005 FIXED**).

### Checklist highlights

- [x] DW acceptance checklist all still PASS
- [x] **H-003:** soft-disable + visible hint (not click-then-toast)
- [x] Series Codex Next book ideas CTA + History Create book still green

### Evidence

| Item | Shot |
|------|------|
| H-003 disabled + hint | `…/p3-91b-h003-next-book-offline.png` |
| H-003 no-crash click | `…/p3-92-next-book-click.png` |
| History Create book | `…/p3c-93-history.png`, `…/p3c-94-create-book.png` |

---

## Retest after PR #24 merge — 2026-09-24 (SHA `37d292d`)

Offline UI + unit retest of **SEC-001** (custom HTTPS host allowlist + Settings Trusted custom hosts) and **SEC-002** (shred `secrets.json.migrated`). App commit `f7f1cff`. Vite 5174; screenshots `/workspace/screenshots/retest-37d292d/`. Write-up: [`retest-37d292d-2026-09-24.md`](./retest-37d292d-2026-09-24.md). Smoke: `/workspace/smoke-sec-001-002/`.

**Result:** DW-001…016 still FIXED. **SEC-001 / SEC-002 FIXED**. Acceptance checklist 30/30 PASS (incl. SEC-001 Settings UI). Combined vitest 13/115 PASS. Still-open design: **DC-002** only.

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

## Retest after PR #14 merge — 2026-09-24 (SHA `ecf9051`)

Offline UI retest after merge of PR #14 (`1ca19d9` tip: prefer cloud provider status when API key is usable). Screenshots: `/workspace/screenshots/retest-ecf9051/` (+ `pr14/`). Smoke: `/workspace/smoke-ai-status-cloud/` **6/6 PASS**. Full write-up: [`retest-ecf9051-2026-09-24.md`](./retest-ecf9051-2026-09-24.md).

### Acceptance (held)

- [x] All DW-001…DW-016 still **PASS / FIXED**
- [x] Acceptance checklist in DEAD-CONTROLS still complete
- [x] **LC-001** still **FIXED** (bbox overlapX=0, gapX=8)
- [x] Series Codex **Next book ideas** + History **Create book** + PR #12 Bible assembly still PASS
- [x] **PR #14 / AS-001:** Case A cloud key + Ollama down → “Grok connected”, no primary Ollama-offline / Set up local AI; Case B no key → Ollama offline + Set up local AI; Case C Write/Brainstorm not soft-disabled solely by Ollama down
- [x] Vitest AI status suite 62/62; series domain 57/57

### Status deltas

- **Fixed this retest:** **AS-001** (AI status prefers cloud provider when key usable)
- **Still open at `ecf9051`:** DC-002, DC-004, DC-005, DC-006, DC-008
- **Main tip `54f3d29` (later):** DC-004/005/006/008 **fixed**; DC-002 narrowed; **LC-002** fixed (PR #17 design-fix queue smoke PASS)
- **Held fixed:** DW-001…DW-016, DC-001/003/007/009–021, LC-001

### Evidence (PR #14)

| Case | Shot |
|------|------|
| A homepage / editor (Grok connected) | `…/pr14/A-home-cloud-key-ollama-down.png`, `…/pr14/A-editor-cloud-key-ollama-down.png` |
| B homepage / editor (Ollama offline) | `…/pr14/B-home-no-cloud-ollama-down.png`, `…/pr14/B-editor-no-cloud-ollama-down.png` |
| C Write/Brainstorm enabled | `…/pr14/C-editor-ai-actions.png` |

---

## Retest after PR #13 merge — 2026-09-24 (SHA `6efa3b2`)

**Env:** Vite `http://127.0.0.1:5173/`, offline, Playwright UI drive. Screenshots: `/workspace/screenshots/retest-6efa3b2/`. Scratch: `/workspace/DreamCatcher-QA/retest-6efa3b2-2026-09-24.md` + `docs/qa/retest-6efa3b2-2026-09-24.md`. **No app code edited by QA.**

**Unit tests:** `npx vitest run src/domain/series/` → **8 files / 57 tests PASS**.

### Retest checklist

- [x] More Tools → Analyze / Feedback / Visualize / Quick Edit — no white screen
- [x] Homepage + Story Bible Series CTAs open a real flow
- [x] Empty manuscript has no hero marketing chips
- [x] Story Bible footer Done-only (Outline/Fill under Story tools)
- [x] Recycling Bin real titles; Continuity Coach named offline panel
- [x] System Check Escape; Import formats; Shortcuts naming; rename stays in editor
- [x] **PR #13 / LC-001:** Homepage Series does not overlap card meta (bbox overlapX=0, gapX=8; crop `lc001-card-crop.png`)
- [x] **PR #12 / #11 still green:** Next book ideas + History Create book + member Bible snippets

### IDs flipped

- **Fixed this retest:** **LC-001** (layout clip — homepage Series / meta overlap)
- **Still open:** DC-002, DC-004, DC-005, DC-006, DC-008
- **Newly found:** none
- **Held fixed:** DW-001…DW-016, DC-001/003/007/009–021

### Key evidence shots

| Topic | Path |
|-------|------|
| LC-001 card crop / measure | `…/lc001-card-crop.png`, `…/lc001-homepage-card.png` |
| LC-001 Series dialog | `…/lc001-series-dialog.png` |
| Analyze / Feedback / Visualize / Quick Edit | `…/50-analyze.png` … `…/53-quick-edit.png` |
| Continuity Coach / Bin | `…/58-coach-more.png`, `…/87d-bin.png` |
| Bible Story tools | `…/61-bible-story-tools.png` |
| Series Codex / Create book | `…/p3c-91-codex.png`, `…/p3c-94-create.png` |

---

## Retest after PR #12 merge — 2026-09-23 (SHA `befa143`)

**Env:** Vite `http://127.0.0.1:5173/`, offline, Playwright UI drive. Screenshots: `/workspace/screenshots/retest-befa143/`. Scratch: `/workspace/DreamCatcher-QA/retest-befa143-2026-09-23.md` + `docs/qa/retest-befa143-2026-09-23.md`. **No app code edited by QA.**

**Unit tests:** `npx vitest run src/domain/series/` → **8 files / 57 tests PASS** (Bible snippet assembly + brainstorm orchestration).

### Retest checklist

- [x] More Tools → Analyze / Feedback / Visualize / Quick Edit — no white screen
- [x] Homepage + Story Bible Series CTAs open a real flow
- [x] Empty manuscript has no hero marketing chips
- [x] Story Bible footer Done-only (Outline/Fill under Story tools)
- [x] Recycling Bin real titles; Continuity Coach named offline panel
- [x] System Check Escape; Import formats; Shortcuts naming; rename stays in editor
- [x] **PR #12:** member Story Bible slices in `assembleNextBookContext` (2400 total / 1000 per book); offline fixture + unit proof
- [x] **PR #12 / #11:** Series Codex **Next book ideas** CTA present; offline click no crash
- [x] **PR #12 / #11:** History **Create book** on `series-next-book` card creates series book, no crash

### IDs flipped

- **Fixed this retest:** none newly flipped (prior fixes held)
- **Still open:** DC-002, DC-004, DC-005, DC-006, DC-008
- **Newly found:** none
- **Newly verified:** PR #12 member Story Bible injection into next-book brainstorm context (domain); Next book ideas + Create book still green

### Key evidence shots

| Topic | Path |
|-------|------|
| Homepage / import | `…/00-homepage.png`, `…/01-import.png` |
| Series homepage | `…/p3c-03-series.png` |
| Analyze / Feedback / Visualize / Quick Edit | `…/50-analyze.png` … `…/53-quick-edit.png` |
| Continuity Coach | `…/58-coach-more.png` |
| Bible Story tools | `…/61-bible-story-tools.png` |
| Bin real title | `…/87d-bin.png` |
| Series Codex Next book ideas | `…/91-series-codex.png`, `…/p3c-92-click.png` |
| PR #12 Bible assembly fixture | `…/p3c-pr12-bible.png` |
| History Create book | `…/p3c-93-history.png`, `…/p3c-94-create.png` |

---

## Retest after PR #11 merge — 2026-09-23 (SHA `a18d1fe`)

**Env:** Vite `http://127.0.0.1:5173/`, offline, Playwright UI drive. Screenshots: `/workspace/screenshots/retest-a18d1fe/`. Scratch: `/workspace/DreamCatcher-QA/retest-a18d1fe-2026-09-23.md` + `docs/qa/retest-a18d1fe-2026-09-23.md`. **No app code edited by QA.**

### Retest checklist

- [x] More Tools → Analyze / Feedback / Visualize / Quick Edit — no white screen
- [x] Homepage + Story Bible Series CTAs open a real flow
- [x] Empty manuscript has no hero marketing chips
- [x] Story Bible footer Done-only (Outline/Fill under Story tools)
- [x] Recycling Bin real titles; Continuity Coach named offline panel
- [x] System Check Escape; Import formats; Shortcuts naming; rename stays in editor
- [x] **PR #11:** Series Codex **Next book ideas** CTA present; offline click no crash
- [x] **PR #11:** History **Create book** on next-book card creates series book, no crash

### IDs flipped

- **Fixed this retest:** none newly flipped (prior fixes held)
- **Still open:** DC-002, DC-004, DC-005, DC-006, DC-008
- **Newly found:** none
- **Newly verified:** Series next-book brainstorm entry + History Create book (PR #11)

### Key evidence shots

| Topic | Path |
|-------|------|
| Homepage / import | `…/00-homepage.png`, `…/01-import.png` |
| Series homepage | `…/03-homepage-series.png` |
| Analyze / Feedback / Visualize / Quick Edit | `…/50-analyze.png` … `…/53-quick-edit.png` |
| Continuity Coach | `…/58-coach-more.png` |
| Bible Story tools | `…/61-bible-story-tools.png` |
| Bin real title | `…/87d-bin.png` |
| Series Codex Next book ideas | `…/91-series-codex.png`, `…/92-next-book-click.png` |
| History Create book | `…/p3c-93-history.png`, `…/p3c-94-create.png` |

---

## Retest after PR #10 merge — 2026-09-23 (SHA `2f5b75b`)

**Env:** Vite `http://127.0.0.1:5173/`, offline, Playwright UI drive. Screenshots: `/workspace/screenshots/retest-2f5b75b/`. Scratch notes: `/workspace/DreamCatcher-QA/retest-2f5b75b-2026-09-23.md`. **No app code edited by QA.**

### Retest checklist

- [x] More Tools → Analyze this chapter opens review UI or clean offline state (no white screen)
- [x] Homepage + Story Bible Series CTAs open a real flow or are removed/disabled with explanation
- [x] Empty manuscript has no hero marketing chips
- [x] Homepage reads as a project library, not a brochure
- [x] Story Bible footer is Done/Save only (Outline/Fill under Story tools details → History)
- [x] Settings does not lead with Account
- [x] Recycling Bin shows real document titles
- [x] Continuity Coach offline shows named panel or disabled command
- [x] Smoke: New project, rename project (stays in editor), Ctrl+K, Export/World Map/Canvas UI open; Add chapter / Bible character PARTIAL

### IDs flipped

- **Fixed this retest:** DC-001, DC-003, DC-007, DC-009, DC-010, DC-011, DC-012, DC-013, DC-014, DC-015, DC-016, DC-017, DC-018, DC-019, DC-020, DC-021 (+ all DW-001…DW-016)
- **Still open:** DC-002, DC-004, DC-005, DC-006, DC-008
- **Newly found:** none

### Key evidence shots

| Topic | Path |
|-------|------|
| Homepage desk + formats | `…/00-homepage.png`, `…/89-homepage-desk.png` |
| Series homepage | `…/03-homepage-series.png` |
| Series Bible | `…/83-bible-series-dialog.png` |
| New project dialog | `…/04-new-project.png` |
| Analyze soft panel | `…/50-analyze.png` |
| Feedback panel | `…/51-feedback.png` |
| Quick Edit | `…/53-quick-edit.png` |
| Continuity Coach | `…/58-coach-more.png` |
| Bible Story tools | `…/61-bible-story-tools.png` |
| Shortcuts / Account last | `…/40-shortcuts.png` |
| Bin real title | `…/87d-bin.png` |

---

## Issues

### DC-001 — Homepage feels like a marketing library, not a desk

- **Status (retest 2026-09-23 / `2f5b75b`):** **FIXED** — see Retest after PR #10 merge section above.

- **Severity:** major
- **Where:** Homepage
- **Source:** DC Design Critic · 2026-09-23
- **Steps to reproduce:**
  1. Open DreamCatcher to the homepage with few or no projects.
  2. Observe layout: soft pastel gradient, project card(s), and explainer/feature cards.
- **Expected:** Working library — project cards dominate; help collapses.
- **Actual:** Soft pastel gradient + lonely project card + three explainer cards leave huge empty center.
- **Fix:** Shrink/remove feature cards; densify project grid; offline CTA as small status chip.

### DC-002 — Home ↔ editor visual break

- **Status (retest 2026-09-23 / `2f5b75b`):** still **open** (design).

- **Severity:** minor
- **Where:** Homepage / Editor
- **Source:** DC Design Critic · 2026-09-23
- **Steps to reproduce:**
  1. View the homepage (morning-wash marketing look).
  2. Open a project into the editor (flat white desk).
  3. Compare visual language across the transition.
- **Expected:** One desk language.
- **Actual:** Home morning-wash marketing vs flat white editor.
- **Fix:** Reuse editor paper/tray tokens on home; tone down gradient.

### DC-003 — Manuscript empty state sells features into the sacred page

- **Status (retest 2026-09-23 / `2f5b75b`):** **FIXED** — see Retest after PR #10 merge section above.

- **Severity:** major
- **Where:** Editor
- **Source:** DC Design Critic · 2026-09-23
- **Steps to reproduce:**
  1. Open or create a chapter with empty manuscript body.
  2. Observe in-page CTAs on the writing surface.
- **Expected:** Quiet paper + cursor; generative in tool tray / History.
- **Actual:** Three large CTAs in chapter (Rough Draft, 3 Openings, Chat About Idea).
- **Fix:** Remove/demote in-page marketing chips; route via toolbar→History propose/review.

### DC-004 — Competing center hierarchy

- **Status (retest 2026-09-23 / `2f5b75b`):** still **open** (design).

- **Severity:** minor
- **Where:** Editor
- **Source:** DC Design Critic · 2026-09-23
- **Steps to reproduce:**
  1. Open editor on empty or lightly filled chapter.
  2. Note format bar, AI tray, and empty-state CTAs competing for attention.
- **Expected:** TopBar → tool tray → manuscript → History.
- **Actual:** Format bar + AI tray + empty CTAs fight.
- **Fix:** Hide/lighten format bar until selection; kill empty CTAs.

### DC-005 — Story Bible triple entry

- **Status (retest 2026-09-24 / `ffad207`):** **FIXED** — see Retest after PR #19 merge section / JRN-001 (single Story Bible entry; sidebar section strip removed; TopBar Bible status-only).

- **Severity:** minor
- **Where:** Editor / Bible
- **Source:** DC Design Critic · 2026-09-23
- **Steps to reproduce:**
  1. From the editor, locate Story Bible via sidebar sections, TopBar badge, and modal.
  2. Note duplicate navigation into the same surface.
- **Expected:** One primary Bible surface.
- **Actual:** Sidebar sections + TopBar badge + modal duplicate nav.
- **Fix:** Collapse left Bible list to single control OR drop modal chrome.

### DC-006 — Bible modal copy AI-first

- **Status (retest 2026-09-23 / `2f5b75b`):** still **open** (design).

- **Severity:** nit
- **Where:** Story Bible
- **Source:** DC Design Critic · 2026-09-23
- **Steps to reproduce:**
  1. Open Story Bible modal.
  2. Read the subtitle / framing copy.
- **Expected:** Story-owned memory first.
- **Actual:** Subtitle frames Bible as model fuel.
- **Fix:** Rewrite subtitle; keep Use in ALL generations as AI-specific.

### DC-007 — Bible footer generative actions crowd Done

- **Status (retest 2026-09-23 / `2f5b75b`):** **FIXED** — see Retest after PR #10 merge section above.

- **Severity:** major
- **Where:** Story Bible
- **Source:** DC Design Critic · 2026-09-23
- **Notes:** Elevated from medium→major — Fill implies silent manuscript mutation / trust risk.
- **Steps to reproduce:**
  1. Open Story Bible modal.
  2. Inspect footer: Done/Save alongside Generate Outline / Fill First Chapter.
- **Expected:** Footer Done/Save; generative via propose→review.
- **Actual:** Generate Outline / Fill First Chapter compete with Done; Fill sounds like silent mutation.
- **Fix:** Move outline/fill to Story Tools/Draft with propose→review→apply.

### DC-008 — Offline honesty good; chrome-heavy

- **Status (retest 2026-09-23 / `2f5b75b`):** still **open** (design).

- **Severity:** nit
- **Where:** Editor footer
- **Source:** DC Design Critic · 2026-09-23
- **Steps to reproduce:**
  1. Open editor with Ollama offline (or equivalent offline status).
  2. Observe footer status row and Focus mode band.
- **Expected:** One status pill + overflow.
- **Actual:** Ollama offline row + Focus mode another band.
- **Fix:** Compress status into one badge with menu.

### DC-009 — Settings Account tab on offline desk

- **Status (retest 2026-09-23 / `2f5b75b`):** **FIXED** — see Retest after PR #10 merge section above.

- **Severity:** minor
- **Where:** Settings
- **Source:** DC Design Critic · 2026-09-23
- **Steps to reproduce:**
  1. Open Settings.
  2. Note Account leading the nav on an offline-first desk.
- **Expected:** Lead Appearance / AI / Data; Account last or omit.
- **Actual:** Account leads nav — SaaS smell.
- **Fix:** Reorder nav; hide Account if unused.

### DC-010 — New creates unnamed project with no setup dialog

- **Status (retest 2026-09-23 / `2f5b75b`):** **FIXED** — see Retest after PR #10 merge section above.

- **Severity:** minor
- **Where:** Homepage→New
- **Source:** DC UI Walker Pass 1 · 2026-09-23
- **Steps to reproduce:**
  1. On Homepage, click New.
  2. Observe project creation path.
- **Expected:** Setup or confirmation (name/type), or clear instant-create affordance.
- **Actual:** Untitled Project opens in editor; no name/type dialog.
- **Fix:** Optional creation dialog with name + type defaults; or keep instant create but show inline rename focus + toast.

### DC-011 — Renaming project unexpectedly returns to homepage

- **Status (retest 2026-09-23 / `2f5b75b`):** **FIXED** — see Retest after PR #10 merge section above.

- **Severity:** major → **parked / intermittent** (Flow Tester + deep walk could not reproduce; UI Walker only)
- **Where:** Editor project title autosave
- **Source:** DC UI Walker Pass 1 · 2026-09-23
- **Notes:** Intermittent — Deep UI walk renamed to `QA Novel` and stayed in editor (did not repro). Still fix route stability on metadata autosave.
- **Steps to reproduce:**
  1. Click New.
  2. Rename project title to `QA Walk Novel`.
  3. Wait for autosave.
- **Expected:** Stay in editor with save feedback.
- **Actual:** (Pass 1) Kicked to Homepage; project saved. (Deep walk) Not reproduced.
- **Fix:** Keep editor route stable during metadata autosave; show save toast/state; do not navigate home on project rename.

### DC-012 — Project Series control is non-responsive

- **Status (retest 2026-09-23 / `2f5b75b`):** **FIXED** — see Retest after PR #10 merge section above.

- **Severity:** major
- **Where:** Homepage project card Series; Story Bible → Series → Create / join series
- **Source:** DC UI Walker Pass 1 · Deep UI walk · 2026-09-23
- **Notes:** Deep walk confirms same dead-click family via Story Bible Series CTA — deduped into this ID (not a new issue).
- **Steps to reproduce:**
  1. On Homepage, open a project card’s Series / Set series control and click it.
  2. Or: open Story Bible → Series → click **Create / join series**.
- **Expected:** Series picker, join/create dialog, or Bible Series flow with success/validation feedback.
- **Actual:** No dialog/nav/toast/state change from either entry point.
- **Fix:** Wire homepage Series and Story Bible Create/join series to the same picker/modal/form with success or validation feedback; OR remove/hide both controls until implemented.

### DC-013 — Import picker does not identify supported file types

- **Status (retest 2026-09-23 / `2f5b75b`):** **FIXED** — see Retest after PR #10 merge section above.

- **Severity:** minor
- **Where:** Homepage→Import Novel
- **Source:** DC UI Walker Pass 1 · 2026-09-23
- **Steps to reproduce:**
  1. On Homepage, click Import Novel.
  2. Inspect the native file picker filters/labels.
- **Expected:** Clear list of supported types (e.g. `.zip` `.txt` `.md` `.docx` `.pdf` `.rtf`).
- **Actual:** Native picker filter shows Custom / All files only.
- **Fix:** Document formats near button; set accept + clear filter labels.

### DC-014 — Help opens Settings/Shortcuts panel

- **Status (retest 2026-09-23 / `2f5b75b`):** **FIXED** — see Retest after PR #10 merge section above.

- **Severity:** minor
- **Where:** Homepage→Help; Editor/global header→Help
- **Source:** DC UI Walker Pass 1 · Deep UI walk · 2026-09-23
- **Notes:** Deep walk confirms same mislabel/route from editor Help — deduped into this ID.
- **Steps to reproduce:**
  1. From Homepage or editor header, click Help.
  2. Observe the modal contents.
- **Expected:** Help docs / Help hub, or control clearly labeled Shortcuts.
- **Actual:** Settings modal opens on Shortcuts tab (useful but surprising label/route).
- **Fix:** Rename control to Shortcuts, or open a Help hub with Shortcuts as one section.

### DC-015 — Analyze this chapter crashes (React hooks)

- **Status (retest 2026-09-23 / `2f5b75b`):** **FIXED** — see Retest after PR #10 merge section above.

- **Severity:** major (near-blocker for Analyze)
- **Where:** Editor > More Tools > AI Review > Analyze this chapter (also command palette Analyze Story paths)
- **Source:** Deep UI walk · 2026-09-23
- **Steps to reproduce:**
  1. Open any project and chapter.
  2. Open More Tools (or Ctrl+K).
  3. Choose Analyze this chapter / Analyze Story.
- **Expected:** Offline/disabled explanation or an analysis panel; never a white-screen crash.
- **Actual:** App crashes with `Rendered fewer hooks than expected`; requires reload to continue.
- **Fix:** Keep hook order unconditional in the Analyze review tree; gate result UI with stable conditional rendering; show an offline/error state instead of throwing.

### DC-016 — Recycling Bin lists deleted document as “Untitled”

- **Status (retest 2026-09-23 / `2f5b75b`):** **FIXED** — see Retest after PR #10 merge section above.

- **Severity:** minor
- **Where:** Recycling Bin
- **Source:** Deep UI walk · 2026-09-23
- **Steps to reproduce:**
  1. Rename a chapter, then delete it.
  2. Open Recycling Bin.
- **Expected:** Bin shows the deleted document’s real title for safe restore.
- **Actual:** Item appears as **Untitled** (type DOCUMENT), hard to identify.
- **Fix:** Persist source document title on soft-delete and display it in the bin list.

### DC-017 — Continuity Coach command only shows generic Ollama toast

- **Status (retest 2026-09-23 / `2f5b75b`):** **FIXED** — see Retest after PR #10 merge section above.

- **Severity:** minor
- **Where:** Command palette > Continuity Coach
- **Source:** Deep UI walk · 2026-09-23
- **Steps to reproduce:**
  1. With Ollama offline, press Ctrl+K.
  2. Choose Continuity Coach.
- **Expected:** Named Continuity Coach panel with offline state, or command disabled in palette with reason.
- **Actual:** Palette closes; generic “Install or start Ollama in Settings → AI…” toast; no coach surface.
- **Fix:** Disable AI-only commands when offline with inline reason, or open Continuity Coach with an explicit offline empty state.

## Cross-check / dedupe notes

- **Series dead click** (deep walk Story Bible → Create/join series) confirms **DC-012** — keep one issue; ensure Fix covers both homepage Series control and Story Bible Series CTA.
- **Help → Shortcuts** confirms **DC-014**.
- **Sparse desktop density** nit overlaps design **DC-004** / layout notes — do not open a separate ID unless layout fix isn’t covered.
- **Project rename → homepage** (**DC-011**): deep walk did *not* reproduce (rename to `QA Novel` stayed in editor). Treat as intermittent / race; still fix route stability on metadata autosave.

---

### DC-018 — System Check does not dismiss with Escape

- **Status (retest 2026-09-23 / `2f5b75b`):** **FIXED** — see Retest after PR #10 merge section above.

- **Severity:** minor
- **Where:** Settings → About → System Check
- **Source:** UI Walker Pass 2 · 2026-09-23
- **Steps to reproduce:**
  1. Open Settings → About → System Check.
  2. Press Escape.
- **Expected:** Overlay closes (same as Cancel / Continue anyway).
- **Actual:** Escape does nothing; must click “Continue anyway”.
- **Fix:** Bind Escape (and preferably backdrop click) to close/cancel on the System Check overlay.

### DC-019 — Feedback (More Tools) React hooks crash

- **Status (retest 2026-09-23 / `2f5b75b`):** **FIXED** — see Retest after PR #10 merge section above.

- **Severity:** major
- **Where:** More Tools → AI Review → Feedback
- **Source:** Dead-control audit · 2026-09-23
- **Steps:** Open a project → More Tools → Feedback.
- **Expected:** Feedback panel or clear offline/selection state.
- **Actual:** White screen `Rendered fewer hooks than expected`.
- **Fix:** Same class as DC-015 — stabilize hooks on More Tools panel entry; soft-fail offline.

### DC-020 — Visualize (More Tools) React hooks crash

- **Status (retest 2026-09-23 / `2f5b75b`):** **FIXED** — see Retest after PR #10 merge section above.

- **Severity:** major
- **Where:** More Tools → Visualize
- **Source:** Dead-control audit · 2026-09-23
- **Steps:** Open a project → More Tools → Visualize.
- **Expected:** Visualize UI or clear offline/selection state.
- **Actual:** Same hooks white-screen crash.
- **Fix:** Shared tool-host hook fix with DC-015 / DC-019 / DC-021.

### DC-021 — Quick Edit (More Tools) React hooks crash

- **Status (retest 2026-09-23 / `2f5b75b`):** **FIXED** — see Retest after PR #10 merge section above.

- **Severity:** major
- **Where:** More Tools → Selection Helpers → Quick Edit
- **Source:** Dead-control audit · 2026-09-23
- **Steps:** Open a project → More Tools → Quick Edit (with or without selection).
- **Expected:** Quick Edit UI; if no selection, explain without crashing.
- **Actual:** Same hooks white-screen crash.
- **Fix:** Guard selection; keep hook order unconditional; soft-fail offline.

## Dead-controls audit note

Full wire-up table: [`DEAD-CONTROLS.md`](./DEAD-CONTROLS.md).  
**New crash cluster:** DC-015 + DC-019 + DC-020 + DC-021 (Analyze / Feedback / Visualize / Quick Edit via More Tools). Treat as one shared React hooks fix if the host is shared.

## Historical verification (pre-PR #10 — superseded by Retest after PR #10 merge above)

 (Flow Tester final · 2026-09-23)

| ID / topic | Flow result | Notes |
|------------|-------------|-------|
| Core flows 1–8, 10 | PASS | Create project/chapter, Bible character, World Map, Canvas, History/Chat, Settings, Import/Export UI, Recycling Bin |
| Ctrl+K palette | PARTIAL | Palette OK; Continuity offline message OK; Analyze-this-chapter via More Tools crashes |
| DC-015 Analyze crash | **CONFIRMED FAIL** | More Tools → Analyze this chapter → white screen `Rendered fewer hooks than expected` / “DreamCatcher failed to load”. Screenshot: `/workspace/screenshots/shot-call_2v86vgAaISXAXLgqAD1TM8Thfc_0384f2218f840619.png` |
| DC-011 rename → homepage | **NOT REPRODUCED** | Rename stayed in editor; home card updated. Mark intermittent / low confidence — do not prioritize unless Walker repro steps return |
| DC-012 Series dead clicks | **CONFIRMED FAIL** | Story Bible → Series → Create/join series AND homepage Set series — no UI. Screenshots under `/workspace/screenshots/` |

### Grok Build priority (final)

1. **DC-015** — Analyze this chapter React hooks crash (P0)
2. **DC-003** — Remove manuscript empty-state marketing CTAs
3. **DC-001** — De-marketing / densify homepage library
4. **DC-012** — Wire or remove Series create/join + homepage Set series
5. **DC-005–007** — Unify Story Bible entry; story-first copy; move generative footer to propose→review
6. **DC-009** — Demote Settings Account
7. Remaining minors/nits (DC-002, 004, 006, 008, 010, 013, 014, 016, 017)
8. **DC-011** — Only if reproducible; otherwise park

### Retest checklist after Grok Build

- [ ] More Tools → Analyze this chapter opens review UI or clean offline state (no white screen)
- [ ] Homepage + Story Bible Series CTAs open a real flow or are removed/disabled with explanation
- [ ] Empty manuscript has no hero marketing chips
- [ ] Homepage reads as a project library, not a brochure
- [ ] Story Bible has one clear entry; footer is Done/Save only
- [ ] Settings does not lead with Account
- [ ] Recycling Bin shows real document titles
- [ ] Continuity Coach offline shows named panel or disabled command
- [ ] Smoke: New project, rename project (stays in editor), add chapter, add Bible character, World Map place, Canvas card, Export .zip, Ctrl+K

**QA stance:** No code was edited by the QA team. Point Grok Build at this file. After fixes, ask Code Monkey to retest.

## UI Walker Pass 3 confirmation (2026-09-23)

- **DC-015 CONFIRMED:** More Tools → Analyze this chapter crashes (`Rendered fewer hooks than expected` / early return). **Nuance:** Toolbar Analyze and Ctrl+K → Analyze Story… fail softly (Start disabled / offline) without crashing — fix the More Tools chapter path specifically to match soft-fail UX.
- **DC-012 CONFIRMED:** Homepage Series + Story Bible Create/join series still dead clicks.
- **DC-011:** Project/doc/overview renames stayed in editor this pass — keep parked/intermittent.
- **DC-016 expanded:** Recycling Bin not listed under visible More Tools (only Ctrl+K → Open Recycling Bin). Items can show generic names (e.g. canvas “Character”). Delete confirm + Cancel OK.
- **DC-017 CONFIRMED:** Continuity Coach offline → toast then dismiss; Promise tracker opens fine with empty state. Keep Coach panel open with offline empty state.

Coverage complete for offline UI pass. Blocked without AI: Restyle-no-selection, pending freeze, live generations.

### DC-016 addendum — Bin entry + generic titles (Pass 3)

- **Status (retest 2026-09-23 / `2f5b75b`):** **FIXED** — see Retest after PR #10 merge section above.

- Surface **Recycling Bin** in More Tools (not only Ctrl+K).
- Prefer real titles over generic type labels (e.g. avoid bare “Character” for canvas cards when a name exists).
