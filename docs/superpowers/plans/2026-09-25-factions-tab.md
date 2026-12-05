# Factions Tab Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the Story Bible a real Factions tab (between World and Plot) and route every group name (guilds, companies, orders, houses…) to Faction cards instead of World cards typed "Faction / organization".

**Architecture:** A new `factions: BibleFaction[]` array on `StoryBibleData`. `parseBibleData` normalizes it and runs an idempotent migration that turns World cards whose notes start with `Faction / organization` into Faction cards (same id, name, aliases, notes → description, hide-from-AI, reference image). bibleSync gains a third create/update entity `"faction"` that flows through the same policy chokepoint (`applySafeCreates`), name index, review queue and planners as characters/locations. Prompt packing adds a compact, mention-gated `Factions:` line.

**Tech Stack:** React 19 + TypeScript, zustand, vitest (+ happy-dom / testing-library), Tailwind theme tokens (`--dc-*`), Playwright smoke against the Vite dev server.

## Global Constraints

- Tab order: Overview, Characters, World, **Factions**, Plot, Images, Series.
- Faction fields: name, aliases (reuse `AliasListInput`), type (free text + suggestions `guild, company, order, house, crew, government, church, gang, other`), description, goals, members (Character ids, pick from list), allies + rivals (other Faction ids), per-field hide-from-AI (`aiHiddenFields`, keys `description`, `goals`).
- Migration: one-time on load, idempotent, no data loss; old `data_json` without `factions` loads fine; a migrated Bible is written back once (same path as the portrait migration, never clearing the crash journal).
- Safety: only safe NEW creates auto-apply (Supporting characters, locations, factions); existing cards are never auto-changed; heuristic group names are held for review; `moveToFaction` is review-only; accepting it sends the Character card to the Recycling Bin.
- Review item copy: "Move to Factions". Existing dismissals of the old move-to-World item must keep holding (stable key `world|<name>|move-to-faction`).
- Search Bible, Export JSON, Import JSON and `.zip` import/export include factions; older exports without factions still import (and migrate).
- AI context: only factions named in the context text or with a member named there; hide-from-AI respected; capped (≤ 6 factions, short clips). No whole-list dump, no manuscript.
- Must not touch History-card apply code (`HistoryCardView.tsx` apply paths). Must not touch the real DB under `~/.local/share/DreamCatcher`.
- Vite dev server ports 5190-5199 only.
- Gates before merge: `npx vitest run` green, `npx tsc --noEmit` clean, `npm run build` clean, Playwright smoke + `dialog-clip-audit.mjs` 0 failures.

## File Structure

- `src/domain/bible/types.ts` — `BibleFaction`, `FACTION_TYPE_SUGGESTIONS`, `newEmptyFaction`, `migrateFaction`, `StoryBibleData.factions`, trash kind `faction`, chiclet kind `faction`; `parseBibleData` calls the migration.
- `src/domain/bible/factionMigration.ts` (new) — `isLegacyFactionLocation`, `factionFromLegacyLocation`, `migrateFactionWorldCards`, `hasLegacyFactionWorldCards`, `factionTypeForName`. Type-only imports from `types.ts` (no runtime cycle).
- `src/domain/bible/factionLinks.ts` (new) — `setFactionRelation`, `addFactionMember`, `removeFactionMember`, `factionRelation` (symmetric allies/rivals).
- `src/domain/bible/bibleTrash.ts` — `softDeleteFaction`, restore faction, character delete drops memberships.
- `src/components/bible/FactionsTab.tsx` (new) — cards reusing `AliasListInput`, `VoiceTextarea`, `AiFieldHideToggle`, `ImageRefEditor`, `PickImageDialog`, theme tokens.
- `src/components/bible/BibleModal.tsx` + `src/stores/bibleStore.ts` — tab wiring, search, migration write-back + one-time toast.
- `src/domain/bibleSync/{names,applyPolicy,groupNames,harvestProperNames,harvestAdd,chapterSync,reviewQueue,reviewResolve,knownNames,types}.ts` — faction entity.
- `src/components/bibleSync/HarvestChips.tsx` — "as a faction" label.
- `src/domain/prompt/formatBibleForPrompt.ts` — `relevantFactions` + `Factions:` line + chiclets.
- `src/domain/bible/{bibleEntityMentions,bibleHoverBlurb}.ts`, `src/domain/findReplace/aliasExpansion.ts` — factions keep the highlight/hover/alias behavior the World cards had.
- `src/domain/export/exportImport.ts` — `importedStoryBible` normalizes via `parseBibleData`.
- Recycle bin: `src/domain/delete/{trashTypes,emptyRecycleBin,recycleTitles}.ts`, `src/stores/recycleStore.ts`, `src/components/recycle/RecyclingBinPanel.tsx`.
- QA: `/workspace/DreamCatcher-QA/factions-smoke.mjs`, `dialog-clip-audit.mjs` (+ `factions` scenarios).

---

### Task 1: Faction data model + migration

**Files:**
- Create: `src/domain/bible/factionMigration.ts`, `src/domain/bible/factionMigration.test.ts`
- Modify: `src/domain/bible/types.ts`

**Interfaces:**
- Produces:
  - `type BibleFaction = { id: string; name: string; aliases?: string[]; type: string; description: string; goals: string; memberIds: string[]; allyIds: string[]; rivalIds: string[]; referenceImageId?: string; aiHiddenFields?: string[] }`
  - `FACTION_TYPE_SUGGESTIONS: readonly string[]`
  - `newEmptyFaction(patch?: Partial<BibleFaction>): BibleFaction`
  - `migrateFaction(raw: unknown): BibleFaction | null`
  - `StoryBibleData.factions: BibleFaction[]`
  - `migrateFactionWorldCards(data: StoryBibleData): { data: StoryBibleData; moved: number }`
  - `hasLegacyFactionWorldCards(json: string): boolean`
  - `factionTypeForName(name: string): string`

- [ ] **Step 1: Write the failing tests** (`factionMigration.test.ts`)

```ts
import { describe, expect, it } from "vitest";
import { emptyStoryBibleData, parseBibleData } from "@/domain/bible/types";
import { hasLegacyFactionWorldCards, migrateFactionWorldCards, factionTypeForName } from "@/domain/bible/factionMigration";

const legacy = () => ({
  characters: [{ id: "c1", name: "Mara Voss", role: "Protagonist" }],
  world: { locations: [
    { id: "loc-guild", name: "Old Guild", aliases: ["the Guild"], notes: "Faction / organization — Controls the harbor charts", aiHiddenFields: ["notes"], referenceImageId: "img-1" },
    { id: "loc-port", name: "Port Ashen", notes: "harbor" },
  ], magicRules: "", timeline: "" },
});

describe("faction migration", () => {
  it("turns World cards typed Faction / organization into Faction cards (no data loss)", () => {
    const data = parseBibleData(JSON.stringify(legacy()));
    expect(data.world.locations.map((l) => l.id)).toEqual(["loc-port"]);
    expect(data.factions).toEqual([{ id: "loc-guild", name: "Old Guild", aliases: ["the Guild"], type: "guild", description: "Controls the harbor charts", goals: "", memberIds: [], allyIds: [], rivalIds: [], referenceImageId: "img-1", aiHiddenFields: ["description"] }]);
  });
  it("is idempotent", () => {
    const once = parseBibleData(JSON.stringify(legacy()));
    expect(parseBibleData(JSON.stringify(once))).toEqual(once);
    expect(migrateFactionWorldCards(once).moved).toBe(0);
  });
  it("loads old data_json without factions", () => {
    expect(parseBibleData(JSON.stringify({ characters: [] })).factions).toEqual([]);
  });
  it("detects legacy cards cheaply", () => {
    expect(hasLegacyFactionWorldCards(JSON.stringify(legacy()))).toBe(true);
    expect(hasLegacyFactionWorldCards(JSON.stringify(emptyStoryBibleData()))).toBe(false);
  });
  it("prunes dangling member / ally / rival ids and self links", () => { /* factions referencing missing ids */ });
  it("guesses a type from the head noun", () => {
    expect(factionTypeForName("Iron Company")).toBe("company");
    expect(factionTypeForName("House Veyle")).toBe("house");
    expect(factionTypeForName("Harbor Council")).toBe("government");
    expect(factionTypeForName("Tidewardens")).toBe("");
  });
});
```

- [ ] **Step 2:** `npx vitest run src/domain/bible/factionMigration.test.ts` → FAIL (module missing).
- [ ] **Step 3: Implement.** Add types to `types.ts`; `parseBibleData` builds `factions` via `migrateFaction`, then returns `migrateFactionWorldCards(result).data` with dangling ids pruned. Legacy detection: `notes.trim().toLowerCase().startsWith("faction / organization")`; description = notes minus that prefix and a leading `—`/`-`/`:`; `aiHiddenFields` `notes` → `description`. Collision: a faction with the same id already present → the World card is still removed only if the faction exists (never lose it: keep the World card otherwise).
- [ ] **Step 4:** tests PASS; `npx tsc --noEmit` shows the fixtures/literals that now need `factions` — fix them (`emptyStoryBibleData()` already includes `factions: []`).
- [ ] **Step 5:** Commit `feat(bible): faction data model + one-time World→Factions migration`.

### Task 2: Faction links + trash

**Files:** Create `src/domain/bible/factionLinks.ts`, `factionLinks.test.ts`; Modify `bibleTrash.ts`, `bibleTrash.test.ts`, recycle bin files.

**Interfaces:**
- `setFactionRelation(data, aId, bId, rel: "ally" | "rival" | null): StoryBibleData` — symmetric; ally and rival are exclusive; self ignored.
- `addFactionMember(data, factionId, characterId)`, `removeFactionMember(data, factionId, characterId)`.
- `softDeleteFaction(data, id): StoryBibleData` — trash item kind `faction`; other factions drop ally/rival ids to it.
- `softDeleteCharacter` also removes the character from every faction's `memberIds`.

- [ ] Tests:

```ts
it("ally links are symmetric and exclusive with rivals", () => {
  let d = withFactions("f-a", "f-b");
  d = setFactionRelation(d, "f-a", "f-b", "ally");
  expect(get(d, "f-b").allyIds).toEqual(["f-a"]);
  d = setFactionRelation(d, "f-b", "f-a", "rival");
  expect(get(d, "f-a").allyIds).toEqual([]); expect(get(d, "f-a").rivalIds).toEqual(["f-b"]);
});
it("deleting a faction drops links to it and restores from the bin", () => { /* softDeleteFaction + restoreBibleTrashItem */ });
it("deleting a character drops its memberships", () => { /* softDeleteCharacter */ });
```

- [ ] Implement, run, commit `feat(bible): faction links and Recycling Bin support`.

### Task 3: Factions tab UI

**Files:** Create `src/components/bible/FactionsTab.tsx`, `FactionsTab.test.tsx`; Modify `BibleModal.tsx` (tab list, search filter), `bibleStore.ts` (`BibleTabId` + `"factions"`), `BibleModal.layout.test.tsx` if it asserts the tab list.

- [ ] Tests (happy-dom + testing-library): renders "Add Faction"; adding creates "New Faction"; editing name/type updates data; type input has a datalist with the 9 suggestions; member select lists characters and adds chip; removing chip; ally select lists other factions; hide-description toggle flips `aiHiddenFields`; BibleModal shows tabs in order Overview, Characters, World, Factions, Plot, Images, Series; search filters factions by name/alias/description.
- [ ] Implement with the same card chrome as `CharacterCard` (`details.rounded-xl bg-[var(--dc-panel-solid,#fff)] p-4 shadow-sm`, inputs `rounded-lg border border-[var(--dc-border)]`), delete via `requestConfirm(softDeleteCopy(name))` + `softDeleteFaction`.
- [ ] Commit `feat(bible): Factions tab`.

### Task 4: Load-time migration write-back

**Files:** Modify `bibleStore.ts`, add `bibleStore.factionMigration.test.ts`.

- [ ] Test: `loadForProject` with a legacy record saves once via `bibleApi.saveStoryBible` (not `saveBible`), toasts `Moved 1 faction card from World to the new Factions tab.`, and a second load of the saved data does not save again.
- [ ] Implement next to the portrait migration (`hasLegacyFactionWorldCards(record.dataJson)`), commit.

### Task 5: bibleSync faction entity (detection routing)

**Files:** Modify `names.ts`, `applyPolicy.ts`, `groupNames.ts`, `harvestProperNames.ts`, `harvestAdd.ts`, `chapterSync.ts`, `knownNames.ts`, `types.ts` (bibleSync), `HarvestChips.tsx`; update `groupNames.test.ts`, `chapterSync.test.ts`, harvest tests.

**Interfaces:**
- `SyncAction` create gains `{ type: "create"; entity: "faction"; name; note?; source?; reviewReason? }`; update entity `"character" | "location" | "faction"`.
- `KnownEntry.entity` gains `"faction"`; `KnownNameSource.factions?`.
- `applySafeCreates(...)` result gains `addedFactions: number`; `SafeCreateResult.addedFactions`.
- `rerouteGroupCreate(action, typeHint?)` → faction create (note kept, no prefix).
- `NameEvidence.kind` / `HarvestCandidate.kind` gain `"faction"`.
- `buildBibleSyncSeed` lists `F1=Name` (≤ 20) and maps refs to `entity: "faction"`.

- [ ] Tests (rewrite the World expectations): group character create → `entity: "faction"`; AI `entity:"faction"` and role hint "Faction" → faction create; heuristic "Old Guild" evidence kind `faction`, held for review with reason `"Old Guild" looks like a faction / organization (heuristic only)`; `applySafeCreates` auto-adds a safe AI faction into `data.factions` (description = note) and counts `addedFactions`; exact existing faction name → `skippedExisting`; faction vs existing character name → ambiguous review; harvest chip kind faction adds a faction ("as a faction"); a legacy location chip for a group name adds a faction; seed lists `F1=Old Guild`; AI `update` with `F1` resolves to the faction id; existing faction never auto-changed.
- [ ] Implement, run the bibleSync test folder, commit `feat(bibleSync): group names create/suggest Faction cards`.

### Task 6: Review queue + planners ("Move to Factions")

**Files:** Modify `reviewQueue.ts`, `reviewResolve.ts`; update `groupCardReview.test.ts`, `reviewResolve.test.ts`, `reviewApply.test.ts` as needed.

- [ ] Tests: move item kind `faction`, label "Factions", title `Old Guild looks like a group — move to Factions?`, key stays `world|old guild|move-to-faction`, apply label "Move to Factions"; plan creates a Faction (aliases kept, description = personality + appearance) and trashes the Character; existing same-name faction is reused (no duplicate); a persisted old item (title "move to World as …") shows the new title/label; create-faction review items offer "Create faction"/"Create faction anyway"; update-faction items apply `description`/`goals`/`aliases` with append semantics; legacy `create location` payloads noted `Faction / organization` are treated as faction creates; undo of a faction update restores fields.
- [ ] Implement, commit `feat(bibleSync): Move to Factions review + faction review planners`.

### Task 7: AI context packing

**Files:** Modify `formatBibleForPrompt.ts`, `formatBibleForPrompt.test.ts` (or new `formatBibleFactions.test.ts`).

**Interfaces:** `relevantFactions(data, { contextText, excludeIds }): BibleFaction[]`.

- [ ] Tests: no context → no `Factions:` line; faction named (or alias) in context → line `Factions: Iron Company [company] — mercenaries; goals: …; members: Mara Voss; rivals: Old Guild`; faction whose member is named → included; unrelated factions never included; hidden description/goals omitted; `faction:<id>` exclude honored; max 6; chiclets kind `faction`; Bible off → nothing.
- [ ] Implement, commit `feat(prompt): compact relevant-factions context`.

### Task 8: Import/export, search, highlight/hover/alias parity

**Files:** Modify `exportImport.ts`, `importBibleEnabled.test.ts`/`projectZip.test.ts`, `bibleEntityMentions.ts`, `bibleHoverBlurb.ts`, `aliasExpansion.ts` (+ tests).

- [ ] Tests: project zip round-trip keeps factions; `importedStoryBible` of an old archive (World faction card, no `factions`) yields a migrated Bible with `factions` array; `bibleStore.importJson` of old JSON migrates; export JSON contains `factions`; faction names are highlighted and hover shows `Faction (guild) — …`; alias expansion lists faction aliases.
- [ ] Implement, commit.

### Task 9: QA scripts, smoke, audit, review, PR

- [ ] Update QA scripts that assert World faction behavior (pr49 smoke move-to-World copy) — new copies saved as `factions-smoke.mjs` checks.
- [ ] `factions-smoke.mjs`: seed project with a legacy World faction card + group-named Character; verify tab order, migration, add/edit/link members/allies, Move to Factions review, export/import round-trip, themes screenshots → `/workspace/screenshots/factions/`.
- [ ] Add `factions` / `bible-review-factions` scenarios to `dialog-clip-audit.mjs`; run on port 519x; 0 failures.
- [ ] Full gates, code review (requesting-code-review template), fix findings, open PR, merge with `--match-head-commit`.
