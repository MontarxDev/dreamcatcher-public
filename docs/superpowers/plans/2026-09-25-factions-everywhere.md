# Factions everywhere (Analyze, Bible CSV import, Chat edit actions) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:test-driven-development for every task. Steps use checkbox (`- [ ]`) syntax.

**Goal:** The three places left out of #54 learn about Faction cards: Analyze proposes/merges Faction cards for groups (never World/Characters), the Bible CSV import accepts factions (older CSVs unchanged), and Chat "Allow edits" can add/update Faction cards.

**Architecture:** Reuse the #54 building blocks — `groupNameHead` / `isGroupTypeHint` (bibleSync/groupNames), `factionTypeForName` + `migrateFactionWorldCards` (bible/factionMigration), the shared `NameIndex` (already indexes factions), `newEmptyFaction`, `addFactionMember`. All three paths stay non-destructive (fill-empty / append / add-link; never overwrite or delete).

**Tech stack:** TypeScript, zustand, vitest.

## Safety rules (unchanged, applied to factions)
- Analyze rows are reviewed; overlapping names start unticked with merge choices; Codex-known names start unticked; bulk / import auto-apply skip rows needing a name decision.
- A faction name that matches an existing **Character** card never changes that card: the faction row starts unticked and points to the Story Bible "Move to Factions" review item.
- Chat actions are always user-confirmed; updates only fill empty fields / append / add links.

## Task 1 — Analyze extract + memory
Files: `src/domain/analyze/types.ts`, `parseExtractJson.ts`, `entityMemory.ts`, `titleGrounding.ts`, `analyzeLogMetrics.ts`, `buildAnalyzePrompt.ts`.
- [ ] Tests: `parseChunkExtract` reads optional `factions[{name,type,notes,members[]}]`; a character with a group name ("Old Guild") or a group role hint ("faction") is moved to `factions` (type from `factionTypeForName`, notes from personality); older JSON without `factions` still parses.
- [ ] Tests: `seedMemoryFromBible` seeds factions (member ids → names); `mergeChunkIntoMemory` merges by name/alias (fill-empty type, fillOrAppend notes, union aliases/members); `formatEntityBrief` lists `- Faction:` lines; title-only faction names are dropped.
- [ ] Implement; prompt schema gains a compact `factions` entry (+ "groups go in factions, never characters").

## Task 2 — Analyze proposal + merge
Files: `buildProposalFromMemory.ts`, `nameOverlap.ts`, `mergeBibleProposal.ts`, `applySelectedProposal.ts`, `runAnalyzeStory.ts`, `components/analyze/AnalyzeReviewModal.tsx`.
- [ ] Tests: new faction → `faction` create row (selected); existing faction with deltas → update row, pure no-op skipped; fragment overlap → merge row (unticked); name equal to an existing Character card → unticked row with a Move-to-Factions note (and `needsNameDecision`); no canvas/character row for groups.
- [ ] Tests: `mergeBibleProposal` creates a Faction card (type, description, aliases, members linked to existing or same-batch characters), updates fill-empty/append only, merges into a chosen target as alias; `selectBibleRowsForApply` / import auto-apply include factions but skip undecided ones.
- [ ] Implement; Analyze review gets a **Factions** tab; summary counts factions.

## Task 3 — Bible CSV import
Files: `src/domain/import/importBibleCsv.ts`, `components/settings/SettingsModal.tsx`.
- [ ] Tests: `detectCsvKind(header)` (characters / locations / factions); factions CSV `name,type,description,goals,members,aliases` (members `;`-separated, linked to existing characters by name/alias; unknown names reported); mixed CSV with a `section`/`kind` column; section marker lines (`[Factions]` / `# Factions`) each followed by their own header; quoted commas/newlines + BOM; legacy "Faction / organization" location rows become factions; old characters/locations CSVs import exactly as before; duplicates skipped.
- [ ] Implement; Settings uses the detector and a per-kind result note.

## Task 4 — Chat edit actions
Files: `src/domain/chat/chatEditActions.ts`, `sendChatMessage.ts`.
- [ ] Tests: parse `add_faction` / `update_faction`; apply add (dedupe by name/alias, members linked), update (fill-empty type, append description/goals, add aliases/members, never replace; unknown faction → honest message); `add_character` with a group name becomes a faction (description says so).
- [ ] Implement; edit protocol lists the new actions (`kind` = faction type); Chat's Bible mention-gate also sees the user's question.

## Verification
- [ ] `npx vitest run`, `npx tsc --noEmit`, `npm run build`.
- [ ] Playwright smoke `/workspace/DreamCatcher-QA/factions-everywhere-smoke.mjs` (Vite 5190-5199, mock AI): Analyze review Factions tab + apply, CSV import of factions, chat add/update faction. Screenshots `/workspace/screenshots/factions-everywhere/`.
- [ ] `dialog-clip-audit.mjs` 0 failures.
