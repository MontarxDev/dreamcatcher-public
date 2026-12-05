import { analyzedCharacterRole } from "@/domain/analyze/genreEvidence";
import type { EntityMemory } from "@/domain/analyze/entityMemory";
import { matchName, normalizeName, textContains } from "@/domain/analyze/normalizeName";
import type {
  AnalyzeDepth,
  AnalyzeSurfaces,
  ExtractRelationship,
  MergeFields,
  MergeTarget,
  ProposalRow,
  ProjectAnalyzeProposal,
} from "@/domain/analyze/types";
import {
  bibleOverlapIndex,
  codexOverlaps,
  matchFactionName,
  overlappingCards,
  pendingSupersets,
  type OverlapEntity,
} from "@/domain/analyze/nameOverlap";
import { hasPlaceHead, type KnownNameSource } from "@/domain/bibleSync/names";
import type { BibleCharacter, StoryBibleData } from "@/domain/bible/types";
import type { CanvasCard } from "@/stores/canvasStore";
import type { DraftScene } from "@/stores/draftStore";
import { TONE_TAGS } from "@/stores/writeSettings";
import type { ProjectWorldMap } from "@/domain/worldmap/types";
import { emptyProjectWorldMap } from "@/domain/worldmap/types";

function pid(prefix: string, key: string): string {
  return `${prefix}:${normalizeName(key) || key}`;
}

export type BuildProposalInput = {
  memory: EntityMemory;
  bible: StoryBibleData;
  canvasCards: CanvasCard[];
  draftScenes: DraftScene[];
  draftExtra: string;
  depth: AnalyzeDepth;
  surfaces: AnalyzeSurfaces;
  /** Existing world map (for edge/journey no-op skip). Optional. */
  worldMap?: ProjectWorldMap;
  /** Series Codex names (known elsewhere: rows start unselected). */
  series?: KnownNameSource | null;
};

type OverlapDecision = {
  action: "create" | "merge";
  selected: boolean;
  summary: string | null;
  fields: MergeFields;
};

/**
 * New (unmatched) name → merge suggestion when it overlaps existing
 * same-kind cards (shared NameIndex: fragments, aliases, per-kind place
 * rule) or is a fragment of a fuller same-batch new name; Codex-known names
 * start unselected. Otherwise a plain create.
 */
function decideNewName(
  name: string,
  entity: OverlapEntity,
  ctx: {
    bible: StoryBibleData;
    index: ReturnType<typeof bibleOverlapIndex>;
    series: KnownNameSource | null | undefined;
    batchNames: string[];
  },
): OverlapDecision {
  const quote = (n: string) => `“${n}”`;
  const existing = overlappingCards(ctx.index, ctx.bible, name, entity);
  const pending: MergeTarget[] = existing.length
    ? []
    : pendingSupersets(
        name,
        ctx.batchNames.filter(
          // A person never merges into a place-headed name ("Victoria Station").
          (n) => n !== name && (entity === "location" || !hasPlaceHead(n)),
        ),
      ).map((n) => ({ id: "", name: n }));
  const candidates = existing.length ? existing : pending;
  if (candidates.length === 1) {
    // A fragment / overlap is only a guess ("Hale" vs "Eleanor Hale"): the
    // target is pre-chosen but the row starts unticked (exact name/alias
    // matches already took the update path).
    return {
      action: "merge",
      selected: false,
      summary: `may be ${quote(candidates[0]!.name)} — tick to merge (adds ${quote(name)} as an alias)`,
      fields: { mergeCandidates: candidates, mergeInto: candidates[0]! },
    };
  }
  if (candidates.length > 1) {
    return {
      action: "merge",
      selected: false,
      summary: `overlaps ${candidates.map((c) => quote(c.name)).join(", ")} — choose a card to merge into or keep as new`,
      fields: { mergeCandidates: candidates, mergeInto: null },
    };
  }
  const codex = codexOverlaps(ctx.series, name, entity);
  if (codex.length) {
    const note = `In Series Codex as ${codex.slice(0, 3).map(quote).join(", ")}`;
    return {
      action: "create",
      selected: false,
      summary: `${note} — not selected`,
      fields: { codexNote: note },
    };
  }
  return { action: "create", selected: true, summary: null, fields: {} };
}

/** Filter relationships payload to only net-new ones (keeps apply lean on re-analyze). */
function onlyNewRelationships(
  existing: BibleCharacter | undefined,
  incoming: ExtractRelationship[],
  allChars: BibleCharacter[],
): ExtractRelationship[] {
  if (!existing) return incoming;
  const cands = allChars.map((x) => ({
    id: x.id,
    name: x.name,
    aliases: x.aliases ?? [],
  }));
  return incoming.filter((r) => {
    if (!r.targetName.trim()) return false;
    const target = matchName(r.targetName, cands);
    if (!target) return true;
    const link = existing.relationshipLinks.find((l) => l.targetId === target.id);
    if (!link) return true;
    if (r.note.trim() && !textContains(link.note, r.note)) return true;
    return false;
  });
}

function overviewRow(
  field: string,
  title: string,
  value: string,
  existing: string,
): ProposalRow | null {
  const v = value.trim();
  if (!v) return null;
  if (field === "styleSample" || field === "genre" || field === "subgenre") {
    if (existing.trim()) return null; // fill-empty only
    return {
      proposalId: pid("ov", field),
      kind: "overviewField",
      title,
      summary: `new: ${v.slice(0, 80)}`,
      action: "create",
      selected: true,
      payload: { field, value: v },
    };
  }
  if (existing.trim() && textContains(existing, v)) return null;
  const action = existing.trim() ? "append" : "create";
  return {
    proposalId: pid("ov", field),
    kind: "overviewField",
    title,
    summary:
      action === "append" ? `append: ${v.slice(0, 60)}` : `new: ${v.slice(0, 80)}`,
    action,
    selected: true,
    payload: { field, value: v },
  };
}

type NameCand = { id: string; name: string; aliases: string[] };

/**
 * Faction rows (groups never become Character / World cards):
 * - exact name/alias match → update row only when something is new
 *   (description, empty type, aliases, members);
 * - an existing Character card with the same name (filed before group
 *   routing) → unticked create row pointing at the Story Bible
 *   "Move to Factions" review item (Analyze never changes that card);
 * - otherwise the shared overlap rules (merge suggestion / Codex / create).
 */
function factionRows(
  memory: EntityMemory,
  bible: StoryBibleData,
  overlapIndex: ReturnType<typeof bibleOverlapIndex>,
  series: KnownNameSource | null | undefined,
  charCands: NameCand[],
): ProposalRow[] {
  const out: ProposalRow[] = [];
  const factions = bible.factions ?? [];
  const facCands: NameCand[] = factions.map((f) => ({
    id: f.id,
    name: f.name,
    aliases: f.aliases ?? [],
  }));
  const matchFaction = (f: { name: string; aliases: string[] }) =>
    matchFactionName(f.name, facCands) ??
    f.aliases.map((a) => matchFactionName(a, facCands)).find(Boolean) ??
    null;
  const batchCharNames = memory.characters.map((c) => normalizeName(c.name));
  const list = memory.factions ?? [];
  const newNames = list.filter((f) => f.name.trim() && !matchFaction(f)).map((f) => f.name);
  for (const f of list) {
    if (!f.name.trim()) continue;
    const match = matchFaction(f);
    const existing = match ? factions.find((x) => x.id === match.id) : undefined;
    const payload = {
      name: f.name,
      aliases: f.aliases,
      type: f.type,
      notes: f.notes,
      members: f.members,
    };
    if (existing) {
      const bits: string[] = [];
      if (f.notes.trim()) {
        if (!existing.description.trim()) bits.push("description");
        else if (!textContains(existing.description, f.notes)) bits.push("description+=");
      }
      if (f.type.trim() && !existing.type.trim()) bits.push("type");
      const bare = (n: string) => normalizeName(n.trim().replace(/^the\s+/i, ""));
      const known = [existing.name, ...(existing.aliases ?? [])].map(bare);
      if ([f.name, ...f.aliases].some((a) => a.trim() && !known.includes(bare(a)))) {
        bits.push("aliases");
      }
      const newMember = f.members.some((m) => {
        const c = matchName(m, charCands);
        if (c) return !existing.memberIds.includes(c.id);
        return batchCharNames.includes(normalizeName(m));
      });
      if (newMember) bits.push("members");
      if (bits.length === 0) continue;
      out.push({
        proposalId: pid("faction", f.name),
        kind: "faction",
        title: f.name,
        summary: bits.join(", "),
        action: "update",
        selected: true,
        payload,
      });
      continue;
    }
    const charCard = bible.characters.find(
      (c) => normalizeName(c.name) === normalizeName(f.name),
    );
    if (charCard) {
      const note = `A Character card “${charCard.name}” has this name — use “Move to Factions” in Story Bible review to convert it`;
      out.push({
        proposalId: pid("faction", f.name),
        kind: "faction",
        title: f.name,
        summary: `${note} — not selected`,
        action: "create",
        selected: false,
        payload: { ...payload, characterCardNote: note },
      });
      continue;
    }
    const decision = decideNewName(f.name, "faction", {
      bible,
      index: overlapIndex,
      series,
      batchNames: newNames,
    });
    out.push({
      proposalId: pid("faction", f.name),
      kind: "faction",
      title: f.name,
      summary: decision.summary ?? (f.type ? `new faction (${f.type})` : "new faction"),
      action: decision.action,
      selected: decision.selected,
      payload: { ...decision.fields, ...payload },
    });
  }
  return out;
}

/**
 * Fold EntityMemory (+ synthesis/packaging) into reviewable proposal rows.
 */
export function buildProposalFromMemory(
  input: BuildProposalInput,
): ProjectAnalyzeProposal {
  const { memory, bible, depth, surfaces } = input;
  const rows: ProposalRow[] = [];
  const synth = memory.synthesis;

  if (surfaces.bible || surfaces.style) {
    const genre = synth?.genre || memory.overviewHints.genre;
    const subgenre = synth?.subgenre || memory.overviewHints.subgenre;
    const synopsis = synth?.synopsis || memory.overviewHints.synopsisBeat;
    const braindump = synth?.braindump || memory.overviewHints.braindumpBeat;
    const styleSample = surfaces.style ? synth?.styleSample ?? "" : "";
    const magic = synth?.magicRules || memory.worldHints.magicRulesHint;
    const timeline = synth?.timeline || memory.worldHints.timelineHint;
    const keyDetails = [
      ...(synth?.keyDetails ?? []),
      ...memory.overviewHints.keyDetails,
    ];

    if (surfaces.style || surfaces.bible) {
      const styleRow = overviewRow(
        "styleSample",
        "Writing style",
        styleSample,
        bible.overview.styleSample,
      );
      if (styleRow && surfaces.style) rows.push(styleRow);
    }

    if (surfaces.bible) {
      for (const r of [
        overviewRow("genre", "Genre", genre, bible.overview.genre),
        overviewRow("subgenre", "Subgenre", subgenre, bible.overview.subgenre),
        overviewRow("synopsis", "Synopsis", synopsis, bible.plot.synopsis),
        overviewRow("braindump", "Braindump", braindump, bible.overview.braindump),
      ]) {
        if (r) rows.push(r);
      }

      if (magic.trim()) {
        const existing = bible.world.magicRules;
        if (!existing.trim() || !textContains(existing, magic)) {
          rows.push({
            proposalId: pid("world", "magicRules"),
            kind: "worldField",
            title: "Magic / rules",
            summary: existing.trim() ? `append: ${magic.slice(0, 60)}` : `new: ${magic.slice(0, 80)}`,
            action: existing.trim() ? "append" : "create",
            selected: true,
            payload: { field: "magicRules", value: magic.trim() },
          });
        }
      }
      if (timeline.trim()) {
        const existing = bible.world.timeline;
        if (!existing.trim() || !textContains(existing, timeline)) {
          rows.push({
            proposalId: pid("world", "timeline"),
            kind: "worldField",
            title: "Timeline",
            summary: existing.trim()
              ? `append: ${timeline.slice(0, 60)}`
              : `new: ${timeline.slice(0, 80)}`,
            action: existing.trim() ? "append" : "create",
            selected: true,
            payload: { field: "timeline", value: timeline.trim() },
          });
        }
      }

      const existingKd = new Set(
        bible.keyDetails
          .split("\n")
          .map((l) => normalizeName(l))
          .filter(Boolean),
      );
      for (const line of keyDetails) {
        if (!line.trim()) continue;
        if (existingKd.has(normalizeName(line))) continue;
        rows.push({
          proposalId: pid("kd", line),
          kind: "keyDetail",
          title: "Key detail",
          summary: line.slice(0, 100),
          action: "create",
          selected: true,
          payload: { line: line.trim() },
        });
        existingKd.add(normalizeName(line));
      }

      const overlapIndex = bibleOverlapIndex(bible);
      const charCands = bible.characters.map((x) => ({
        id: x.id,
        name: x.name,
        aliases: x.aliases ?? [],
      }));
      const newCharNames = memory.characters
        .filter((c) => c.name.trim() && !matchName(c.name, charCands))
        .map((c) => c.name);
      for (const c of memory.characters) {
        if (!c.name.trim()) continue;
        const match = matchName(c.name, charCands);
        const existing = match
          ? bible.characters.find((x) => x.id === match.id)
          : undefined;
        const bits: string[] = [];
        const newRels = onlyNewRelationships(
          existing,
          c.relationships,
          bible.characters,
        );
        if (!existing) bits.push("new character");
        else {
          if (!existing.personality.trim() && c.personality) bits.push("personality");
          else if (c.personality && !textContains(existing.personality, c.personality)) {
            bits.push("personality+=");
          }
          if (!existing.appearance.trim() && c.appearance) bits.push("appearance");
          else if (c.appearance && !textContains(existing.appearance, c.appearance)) {
            bits.push("appearance+=");
          }
          if (!existing.species?.trim() && c.species.trim()) bits.push("species");
          if (c.role && existing.role !== c.role && !existing.role) bits.push("role");
          const existingAliases = existing.aliases ?? [];
          if (
            c.aliases.some(
              (a) =>
                a.trim() &&
                !existingAliases.some(
                  (e) => normalizeName(e) === normalizeName(a),
                ),
            )
          ) {
            bits.push("aliases");
          }
          // Only flag relationships when net-new vs Bible links (re-analyze noise).
          if (newRels.length) bits.push("relationships");
        }
        // Skip pure no-ops (already fully present with no field deltas).
        if (existing && bits.length === 0) continue;
        const decision = existing
          ? null
          : decideNewName(c.name, "character", {
              bible,
              index: overlapIndex,
              series: input.series,
              batchNames: newCharNames,
            });
        rows.push({
          proposalId: pid("char", c.name),
          kind: "character",
          title: c.name,
          summary: decision?.summary ?? bits.join(", "),
          action: existing ? "update" : decision!.action,
          selected: decision ? decision.selected : true,
          payload: {
            ...(decision?.fields ?? {}),
            name: c.name,
            aliases: c.aliases,
            role: analyzedCharacterRole(c.role),
            species: c.species,
            humanoidForm: c.humanoidForm,
            personality: c.personality,
            appearance: c.appearance,
            // Only ship net-new relationships so re-apply is a no-op on links.
            relationships: existing ? newRels : c.relationships,
          },
        });
      }

      const locCands = bible.world.locations.map((x) => ({
        id: x.id,
        name: x.name,
        aliases: x.aliases ?? [],
      }));
      const newLocNames = memory.locations
        .filter((l) => l.name.trim() && !matchName(l.name, locCands))
        .map((l) => l.name);
      for (const loc of memory.locations) {
        if (!loc.name.trim()) continue;
        const match = matchName(loc.name, locCands);
        if (match) {
          const existing = bible.world.locations.find((x) => x.id === match.id);
          const notes = loc.notes.trim();
          if (!notes) continue; // already exists, no note delta
          if (
            existing?.notes.trim() &&
            textContains(existing.notes, notes)
          ) {
            continue;
          }
        }
        const decision = match
          ? null
          : decideNewName(loc.name, "location", {
              bible,
              index: overlapIndex,
              series: input.series,
              batchNames: newLocNames,
            });
        rows.push({
          proposalId: pid("loc", loc.name),
          kind: "location",
          title: loc.name,
          summary:
            decision?.summary ??
            (match ? (loc.notes ? "update notes" : "already exists") : "new location"),
          action: match ? "update" : decision!.action,
          selected: decision ? decision.selected : true,
          payload: { ...(decision?.fields ?? {}), name: loc.name, notes: loc.notes },
        });
      }

      rows.push(
        ...factionRows(memory, bible, overlapIndex, input.series, charCands),
      );

      for (const b of memory.beats) {
        if (!b.title.trim()) continue;
        const match = matchName(
          b.title,
          bible.plot.beats.map((x) => ({ id: x.id, name: x.title })),
        );
        if (match) {
          const existing = bible.plot.beats.find((x) => x.id === match.id);
          const summary = (b.summary ?? "").trim();
          if (!summary) continue;
          if (existing?.summary?.trim() && textContains(existing.summary, summary)) {
            continue;
          }
          rows.push({
            proposalId: pid("beat", b.title),
            kind: "beat",
            title: b.title,
            summary: `summary: ${summary.slice(0, 80)}`,
            action: "update",
            selected: true,
            payload: { title: b.title, summary },
          });
          continue;
        }
        rows.push({
          proposalId: pid("beat", b.title),
          kind: "beat",
          title: b.title,
          summary: b.summary.slice(0, 80) || "new beat",
          action: "create",
          selected: true,
          payload: { title: b.title, summary: b.summary },
        });
      }

      for (const s of memory.scenes) {
        if (!s.title.trim()) continue;
        const match = matchName(
          s.title,
          bible.plot.scenes.map((x) => ({ id: x.id, name: x.title })),
        );
        if (match) {
          const existing = bible.plot.scenes.find((x) => x.id === match.id);
          const hasDelta =
            (!existing?.pov.trim() && s.pov.trim()) ||
            (!existing?.location.trim() && s.location.trim()) ||
            (!existing?.beat.trim() && s.beat.trim()) ||
            (!existing?.tense.trim() && s.tense.trim());
          if (!hasDelta) continue;
        }
        rows.push({
          proposalId: pid("scene", s.title),
          kind: "scene",
          title: s.title,
          summary: match ? "update scene fields" : "new scene",
          action: match ? "update" : "create",
          selected: true,
          payload: { ...s },
        });
      }
    }
  }

  if (surfaces.canvas) {
    const themes = [
      ...memory.themes,
      ...memory.packagingThemes,
    ].filter(
      (t, i, arr) =>
        t.trim() &&
        arr.findIndex((x) => normalizeName(x) === normalizeName(t)) === i,
    );

    const canvasCards = input.canvasCards;
    /** Skip canvas row when same kind+title already exists with no new body text. */
    const canvasIsNoOp = (
      kind: CanvasCard["kind"],
      title: string,
      body: string,
    ): boolean => {
      const match = matchName(
        title,
        canvasCards
          .filter((c) => c.kind === kind)
          .map((c) => ({ id: c.id, name: c.title })),
      );
      if (!match) return false;
      const existing = canvasCards.find((c) => c.id === match.id);
      if (!existing) return false;
      const b = body.trim();
      // Existing card, no new body (or body already contained) → no-op.
      if (!b) return true;
      return textContains(existing.body, b);
    };

    for (const c of memory.characters) {
      if (!c.name.trim()) continue;
      if (depth === "quick" || depth === "deep") {
        const body = [c.role, c.personality].filter(Boolean).join(" — ");
        if (canvasIsNoOp("character", c.name, body)) continue;
        rows.push({
          proposalId: pid("cc-char", c.name),
          kind: "canvasCard",
          title: `Canvas: ${c.name}`,
          summary: "character card",
          action: "create",
          selected: true,
          payload: {
            kind: "character" as const,
            title: c.name,
            body,
          },
        });
      }
    }
    for (const b of memory.beats) {
      if (!b.title.trim()) continue;
      if (canvasIsNoOp("beat", b.title, b.summary)) continue;
      rows.push({
        proposalId: pid("cc-beat", b.title),
        kind: "canvasCard",
        title: `Canvas: ${b.title}`,
        summary: "beat card",
        action: "create",
        selected: true,
        payload: {
          kind: "beat" as const,
          title: b.title,
          body: b.summary,
        },
      });
    }
    if (depth === "deep") {
      for (const t of themes) {
        if (canvasIsNoOp("theme", t, "")) continue;
        rows.push({
          proposalId: pid("cc-theme", t),
          kind: "canvasCard",
          title: `Theme: ${t}`,
          summary: "theme card",
          action: "create",
          selected: true,
          payload: { kind: "theme" as const, title: t, body: "" },
        });
      }
      for (const n of memory.packagingNotes) {
        if (!n.title.trim() && !n.body.trim()) continue;
        const title = n.title || "Note";
        if (canvasIsNoOp("note", title, n.body)) continue;
        rows.push({
          proposalId: pid("cc-note", n.title || n.body),
          kind: "canvasCard",
          title: `Note: ${title}`,
          summary: n.body.slice(0, 60),
          action: "create",
          selected: true,
          payload: {
            kind: "note" as const,
            title,
            body: n.body,
          },
        });
      }
      for (const img of memory.imagePrompts) {
        if (!img.prompt.trim() && !img.title.trim()) continue;
        const title = img.title || "Image prompt";
        if (canvasIsNoOp("image", title, img.prompt)) continue;
        rows.push({
          proposalId: pid("cc-img", img.title || img.prompt),
          kind: "canvasCard",
          title: `Image: ${img.title || "Prompt"}`,
          summary: img.prompt.slice(0, 60),
          action: "create",
          selected: true,
          payload: {
            kind: "image" as const,
            title,
            body: img.prompt,
          },
        });
      }
    }
  }

  if (surfaces.draft) {
    const sceneSource =
      memory.scenes.length > 0
        ? memory.scenes
        : memory.beats.map((b) => ({
            title: b.title,
            pov: "",
            tense: "Past",
            location: "",
            beat: b.summary || b.title,
          }));
    for (const s of sceneSource) {
      if (!s.title.trim()) continue;
      // Skip when draft already has same-titled scene and no empty-field fills.
      const existingDraft = input.draftScenes.find(
        (d) => normalizeName(d.title) === normalizeName(s.title),
      );
      if (existingDraft) {
        const fillsEmpty =
          (!existingDraft.pov.trim() && (s.pov ?? "").trim()) ||
          (!existingDraft.location.trim() && (s.location ?? "").trim()) ||
          (!existingDraft.beat.trim() && (s.beat ?? "").trim()) ||
          (!existingDraft.tense.trim() && (s.tense ?? "").trim());
        if (!fillsEmpty) continue;
      }
      rows.push({
        proposalId: pid("draft", s.title),
        kind: "draftScene",
        title: `Draft: ${s.title}`,
        summary: [s.pov, s.location, s.beat].filter(Boolean).join(" · ") || "scene",
        action: "create",
        selected: true,
        payload: {
          title: s.title,
          pov: s.pov ?? "",
          tense: s.tense ?? "Past",
          location: s.location ?? "",
          beat: s.beat ?? "",
        },
      });
    }
    const extra = synth?.draftExtraInstructions?.trim() ?? "";
    if (extra) {
      // Skip when draft extras already contain this text.
      if (
        input.draftExtra.trim() &&
        textContains(input.draftExtra, extra)
      ) {
        // no-op
      } else {
        rows.push({
          proposalId: "draft:extra",
          kind: "draftExtra",
          title: "Draft instructions",
          summary: extra.slice(0, 80),
          action: input.draftExtra.trim() ? "append" : "create",
          selected: true,
          payload: { text: extra },
        });
      }
    }
  }

  if (surfaces.worldMap) {
    const map = input.worldMap ?? emptyProjectWorldMap();
    const locById = new Map(
      bible.world.locations.map((l) => [l.id, l] as const),
    );
    const edgeExists = (
      fromName: string,
      toName: string,
      kind: string,
    ): boolean => {
      const from = matchName(
        fromName,
        bible.world.locations.map((l) => ({ id: l.id, name: l.name })),
      );
      const to = matchName(
        toName,
        bible.world.locations.map((l) => ({ id: l.id, name: l.name })),
      );
      if (!from || !to) return false;
      return map.edges.some(
        (e) =>
          e.kind === kind &&
          ((e.sourceLocationId === from.id && e.targetLocationId === to.id) ||
            (e.sourceLocationId === to.id && e.targetLocationId === from.id)),
      );
    };

    // Collect endpoint names that need Bible location creates (no silent auto-add).
    const missingEndpointNames = new Set<string>();
    const noteMissing = (name: string) => {
      const n = name.trim();
      if (!n) return;
      const match = matchName(
        n,
        bible.world.locations.map((l) => ({ id: l.id, name: l.name })),
      );
      // Also skip if memory/proposal will already create from locations extract
      // under bible surface — still emit if not in Bible so map apply can resolve.
      if (!match) missingEndpointNames.add(n);
    };

    // Quick: short travel edges when both ends known. Deep: edges + journeys.
    for (const t of memory.travels) {
      if (!t.fromName.trim() || !t.toName.trim()) continue;
      if (edgeExists(t.fromName, t.toName, t.kind)) continue;
      noteMissing(t.fromName);
      noteMissing(t.toName);
      rows.push({
        proposalId: pid("edge", `${t.fromName}->${t.toName}-${t.kind}`),
        kind: "mapEdge",
        title: `${t.fromName} → ${t.toName}`,
        summary: t.kind + (t.label ? `: ${t.label}` : ""),
        action: "create",
        selected: true,
        payload: { ...t },
      });
    }
    if (depth === "deep") {
      const journeys =
        memory.packagingJourneys.length > 0
          ? memory.packagingJourneys
          : memory.journeyStops.length >= 2
            ? [
                {
                  title: "Story journey",
                  stops: memory.journeyStops,
                },
              ]
            : [];
      for (const j of journeys) {
        const title = j.title.trim() || "Journey";
        // Skip journey no-op when same title already on map with same stop count/order-ish.
        const existingJ = map.journeys.find(
          (x) => normalizeName(x.title) === normalizeName(title),
        );
        if (existingJ) {
          const existingNames = existingJ.stopLocationIds
            .map((id) => locById.get(id)?.name ?? "")
            .filter(Boolean)
            .map(normalizeName);
          const incomingNames = j.stops
            .map((s) => normalizeName(s.locationName))
            .filter(Boolean);
          const allPresent =
            incomingNames.length > 0 &&
            incomingNames.every((n) => existingNames.includes(n));
          if (allPresent) {
            // Still need location creates for any missing endpoints.
            for (const s of j.stops) noteMissing(s.locationName);
            continue;
          }
        }
        for (const s of j.stops) noteMissing(s.locationName);
        rows.push({
          proposalId: pid("journey", j.title),
          kind: "mapJourney",
          title: j.title || "Journey",
          summary: `${j.stops.length} stops`,
          action: "create",
          selected: true,
          payload: { title: j.title, stops: j.stops },
        });
      }
    }

    // Explicit location create rows for map endpoints not already in Bible.
    // Prefer selected location proposals over silent auto-add on map apply.
    // Only skip names that already have a location proposal row (or exist in Bible —
    // noteMissing already excluded Bible hits).
    const alreadyLocProposed = new Set<string>();
    for (const row of rows) {
      if (row.kind === "location") {
        alreadyLocProposed.add(normalizeName(row.title));
      }
    }
    for (const name of missingEndpointNames) {
      if (alreadyLocProposed.has(normalizeName(name))) continue;
      rows.push({
        proposalId: pid("loc-map", name),
        kind: "location",
        title: name,
        summary: "map endpoint (needed for edge/journey)",
        action: "create",
        selected: true,
        payload: {
          name,
          notes: "(from Analyze map edge/journey)",
        },
      });
      alreadyLocProposed.add(normalizeName(name));
    }
  }

  // Tone suggestions — default unchecked
  const tones = (synth?.suggestedTones ?? []).filter((t) =>
    (TONE_TAGS as readonly string[]).some(
      (tag) => normalizeName(tag) === normalizeName(t),
    ),
  );
  for (const tone of tones) {
    const canonical =
      (TONE_TAGS as readonly string[]).find(
        (tag) => normalizeName(tag) === normalizeName(tone),
      ) ?? tone;
    rows.push({
      proposalId: pid("tone", canonical),
      kind: "toneSuggestion",
      title: `Tone: ${canonical}`,
      summary: "optional Write tone (global)",
      action: "create",
      selected: false,
      payload: { tone: canonical },
    });
  }

  return { rows: uniquifyProposalIds(rows), depth, surfaces };
}

/** Always suffix index so React list keys stay unique even when titles collide. */
function uniquifyProposalIds(rows: ProposalRow[]): ProposalRow[] {
  return rows.map((row, index) => ({
    ...row,
    proposalId: `${row.proposalId}#${index}`,
  }));
}
