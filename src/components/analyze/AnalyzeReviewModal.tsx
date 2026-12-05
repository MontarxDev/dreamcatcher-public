import { useMemo, useState } from "react";
import { X } from "lucide-react";
import type {
  MergeFields,
  MergeTarget,
  ProposalRow,
  ProposalRowKind,
} from "@/domain/analyze/types";
import { useAnalyzeStore } from "@/stores/analyzeStore";
import { useBibleStore } from "@/stores/bibleStore";
import { useCanvasStore } from "@/stores/canvasStore";
import { useDraftStore } from "@/stores/draftStore";
import { useWorldMapStore } from "@/stores/worldMapStore";
import { toast } from "@/stores/toastStore";
import { OverlayDialog } from "@/components/ui/OverlayDialog";
import { cn } from "@/lib/utils";

const TABS: Array<{ id: string; label: string; kinds: ProposalRowKind[] }> = [
  {
    id: "overview",
    label: "Overview & style",
    kinds: ["overviewField", "keyDetail"],
  },
  { id: "characters", label: "Characters", kinds: ["character"] },
  {
    id: "world",
    label: "Locations & world",
    kinds: ["location", "worldField"],
  },
  { id: "factions", label: "Factions", kinds: ["faction"] },
  { id: "plot", label: "Plot", kinds: ["beat", "scene"] },
  { id: "canvas", label: "Canvas", kinds: ["canvasCard"] },
  { id: "draft", label: "Draft", kinds: ["draftScene", "draftExtra"] },
  { id: "map", label: "World Map", kinds: ["mapEdge", "mapJourney"] },
  { id: "tones", label: "Tones", kinds: ["toneSuggestion"] },
];

/** Stable empty list — never allocate `[]` per render when closed. */
const EMPTY_ROWS: ProposalRow[] = [];

/** Host: closed path must not subscribe to the large proposal (React #185). */
export function AnalyzeReviewModal() {
  const reviewOpen = useAnalyzeStore((s) => s.reviewOpen);
  if (!reviewOpen) return null;
  return <AnalyzeReviewModalBody />;
}

function AnalyzeReviewModalBody() {
  const proposal = useAnalyzeStore((s) => s.proposal);
  const closeReview = useAnalyzeStore((s) => s.closeReview);
  const setRowSelected = useAnalyzeStore((s) => s.setRowSelected);
  const setTabSelected = useAnalyzeStore((s) => s.setTabSelected);
  const selectCreatesOnly = useAnalyzeStore((s) => s.selectCreatesOnly);
  const setRowMergeInto = useAnalyzeStore((s) => s.setRowMergeInto);
  const apply = useAnalyzeStore((s) => s.apply);
  const [tab, setTab] = useState(TABS[0].id);
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const rows = proposal?.rows ?? EMPTY_ROWS;
  const active = TABS.find((t) => t.id === tab) ?? TABS[0];
  const activeKinds = active.kinds;
  const tabRows = useMemo(
    () => rows.filter((r) => activeKinds.includes(r.kind)),
    [rows, activeKinds],
  );

  if (!proposal) return null;

  const selectedCount = rows.filter((r) => r.selected).length;

  const onApply = () => {
    const result = apply();
    if (!result) return;
    const mapNote =
      result.mapSkipped > 0
        ? ` (${result.mapSkipped} map edge/stop(s) skipped — missing locations)`
        : "";
    toast(
      `Applied ${result.bibleRows} Bible, ${result.canvasRows} canvas, ${result.draftRows} draft, ${result.mapRows} map${mapNote}`,
      "success",
      {
        ttlMs: 7000,
        action: {
          label: "Open Bible",
          onClick: () => useBibleStore.getState().openModal(),
        },
      },
    );
    if (result.canvasRows > 0) {
      useCanvasStore.getState().setBoardOpen(true);
    }
    if (result.draftRows > 0) {
      useDraftStore.getState().setPanelOpen(true);
    }
    if (result.mapRows > 0) {
      useWorldMapStore.getState().setPanelOpen(true);
    }
  };

  return (
    <OverlayDialog
      open
      onClose={closeReview}
      titleId="dc-analyze-review-title"
      zClass="z-[var(--dc-z-overlay)]"
      panelClassName="flex h-[min(92vh,56rem)] w-[min(96vw,72rem)] flex-col rounded-2xl border border-[var(--dc-border)] bg-[var(--dc-panel-solid,#fff)] shadow-xl"
    >
        <div className="flex shrink-0 items-center justify-between border-b border-[var(--dc-border)] px-4 py-3">
          <div>
            <h2 id="dc-analyze-review-title" className="dc-serif text-xl">Review Analyze proposals</h2>
            <p className="text-xs text-[var(--dc-muted)]">
              {selectedCount} of {rows.length} selected · non-destructive apply
            </p>
          </div>
          <button
            type="button"
            className="dc-icon-btn-sm opacity-60 hover:opacity-100"
            onClick={closeReview}
            aria-label="Close"
          >
            <X className="size-5" />
          </button>
        </div>

        <div className="flex min-h-0 flex-1">
          <nav className="flex w-52 shrink-0 flex-col gap-0.5 overflow-y-auto border-r border-[var(--dc-border)] bg-[var(--dc-surface)]/40 p-2 sm:w-56">
            {TABS.map((t) => {
              const count = rows.filter((r) => t.kinds.includes(r.kind)).length;
              if (count === 0 && t.id !== "overview") return null;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setTab(t.id);
                    setExpandedId(null);
                  }}
                  className={cn(
                    "rounded-lg px-3 py-2 text-left text-sm",
                    tab === t.id
                      ? "bg-[var(--dc-ink)] text-[var(--dc-panel-solid,#fff)]"
                      : "text-[var(--dc-ink)] hover:bg-[var(--dc-panel)]",
                  )}
                >
                  <span className="block leading-snug">{t.label}</span>
                  {count > 0 && (
                    <span
                      className={cn(
                        "text-xs",
                        tab === t.id ? "text-[color-mix(in_oklab,var(--dc-panel-solid,#fff)_70%,transparent)]" : "text-[var(--dc-muted)]",
                      )}
                    >
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>

          <div className="flex min-h-0 min-w-0 flex-1 flex-col">
            {tab === "map" && (
              <p className="shrink-0 px-4 pt-3 text-xs text-[var(--dc-muted)]">
                Locations sync from Story Bible when you apply. Quick Analyze
                proposes travel edges; Deep adds full journeys. Prefer Deep for
                rich routes.
              </p>
            )}

            <div className="flex shrink-0 flex-wrap items-center gap-3 px-4 py-2 text-xs">
              <button
                type="button"
                className="underline"
                onClick={() => setTabSelected(activeKinds, true)}
              >
                Select all in section
              </button>
              <button
                type="button"
                className="underline"
                onClick={() => setTabSelected(activeKinds, false)}
              >
                Clear section
              </button>
              <button
                type="button"
                className="underline"
                onClick={() => selectCreatesOnly(activeKinds)}
              >
                Select creates only
              </button>
              <span className="text-[var(--dc-muted)]">
                {tabRows.length} in view · click a row to expand
              </span>
            </div>

            <div className="min-h-0 flex-1 overflow-auto px-4 pb-3">
              {tabRows.length === 0 ? (
                <p className="py-8 text-center text-sm text-[var(--dc-muted)]">
                  Nothing in this section.
                </p>
              ) : (
                <ul className="space-y-2">
                  {tabRows.map((r) => {
                    const expanded = expandedId === r.proposalId;
                    return (
                      <li
                        key={r.proposalId}
                        className="flex items-start gap-2 rounded-lg border border-[var(--dc-border)] px-3 py-2.5 text-sm"
                      >
                        <input
                          type="checkbox"
                          className="mt-1 shrink-0"
                          checked={r.selected}
                          onChange={(e) =>
                            setRowSelected(r.proposalId, e.target.checked)
                          }
                        />
                        <div
                          role="button"
                          tabIndex={0}
                          className="min-w-0 flex-1 cursor-pointer text-left"
                          onClick={() =>
                            setExpandedId(expanded ? null : r.proposalId)
                          }
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              setExpandedId(expanded ? null : r.proposalId);
                            }
                          }}
                        >
                          <div className="font-medium text-[var(--dc-ink)]">{r.title}</div>
                          <div
                            className={cn(
                              "mt-0.5 text-xs text-[var(--dc-muted)] whitespace-pre-wrap break-words",
                              !expanded && "line-clamp-2",
                            )}
                          >
                            {proposalSubtitle(r)}
                          </div>
                          <MergeChoices row={r} onChoose={setRowMergeInto} />
                          {expanded && (
                            // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- named scroll region must be keyboard reachable (axe scrollable-region-focusable)
                            <pre tabIndex={0} role="group" aria-label="Excerpt" className="mt-2 max-h-48 overflow-auto rounded-md bg-[var(--dc-surface)]/80 p-2 text-xs leading-snug text-[var(--dc-ink)] whitespace-pre-wrap break-words">
                              {formatProposalPayload(r)}
                            </pre>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          </div>
        </div>

        <div className="flex shrink-0 justify-end gap-2 border-t border-[var(--dc-border)] px-4 py-3">
          <button
            type="button"
            className="rounded-full border border-[var(--dc-border)] px-4 py-1.5 text-sm"
            onClick={closeReview}
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={selectedCount === 0}
            className="rounded-full bg-[var(--dc-ink)] px-4 py-1.5 text-sm text-[var(--dc-panel-solid,#fff)] disabled:opacity-55"
            onClick={onApply}
          >
            Apply selected
          </button>
        </div>
    </OverlayDialog>
  );
}

/**
 * Name-overlap choice (shared bibleSync name index): merge the proposal into
 * one of the overlapping cards (adds its name as an alias) or keep it as a
 * new card.
 */
function MergeChoices({
  row,
  onChoose,
}: {
  row: ProposalRow;
  onChoose: (proposalId: string, target: MergeTarget | null) => void;
}) {
  if (row.kind !== "character" && row.kind !== "location" && row.kind !== "faction") return null;
  const p = (row.payload ?? {}) as MergeFields & { name?: string };
  const cands = p.mergeCandidates ?? [];
  if (cands.length === 0) return null;
  const group = `merge-${row.proposalId}`;
  const current = p.mergeInto;
  const same = (t: MergeTarget) =>
    current != null && current.id === t.id && current.name === t.name;
  return (
    <fieldset
      className="mt-1.5 flex flex-col gap-1 text-xs text-[var(--dc-ink)]"
      onClick={(e) => e.stopPropagation()}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <legend className="sr-only">Merge {row.title}</legend>
      {cands.map((t) => (
        <label key={`${t.id}:${t.name}`} className="flex items-center gap-1.5">
          <input
            type="radio"
            className="accent-[var(--dc-accent)]"
            name={group}
            checked={same(t)}
            onChange={() => onChoose(row.proposalId, t)}
          />
          <span>
            Merge into {t.name}
            {t.id ? "" : " (new in this analysis)"} — adds “{p.name ?? row.title}” as an alias
          </span>
        </label>
      ))}
      <label className="flex items-center gap-1.5">
        <input
          type="radio"
          className="accent-[var(--dc-accent)]"
          name={group}
          checked={current === null && row.selected}
          onChange={() => onChoose(row.proposalId, null)}
        />
        <span>Keep as a new card</span>
      </label>
    </fieldset>
  );
}

/** Kind-specific expandable payload for review (not blind Apply-all). */
function formatProposalPayload(r: ProposalRow): string {
  const p = r.payload as Record<string, unknown>;
  if (r.kind === "character") {
    const rels = Array.isArray(p.relationships)
      ? (p.relationships as Array<{ targetName?: string; note?: string }>)
          .map((x) => `  → ${x.targetName ?? "?"}: ${x.note ?? ""}`)
          .join("\n")
      : "";
    const aliases = Array.isArray(p.aliases)
      ? (p.aliases as string[]).join(", ")
      : "";
    return [
      aliases ? `Aliases: ${aliases}` : "",
      p.role ? `Role: ${p.role}` : "",
      p.species ? `Species: ${p.species}` : "",
      p.personality ? `Personality: ${p.personality}` : "",
      p.appearance ? `Appearance: ${p.appearance}` : "",
      rels ? `Relationships:\n${rels}` : "",
    ]
      .filter(Boolean)
      .join("\n");
  }
  if (r.kind === "location") {
    return `Notes: ${String(p.notes ?? "")}`;
  }
  if (r.kind === "faction") {
    const list = (v: unknown) => (Array.isArray(v) ? (v as string[]).join(", ") : "");
    return [
      list(p.aliases) ? `Aliases: ${list(p.aliases)}` : "",
      p.type ? `Type: ${p.type}` : "",
      p.notes ? `Description: ${p.notes}` : "",
      list(p.members) ? `Members: ${list(p.members)}` : "",
      p.characterCardNote ? String(p.characterCardNote) : "",
    ]
      .filter(Boolean)
      .join("\n");
  }
  if (r.kind === "mapEdge") {
    return `${p.fromName} → ${p.toName} (${p.kind ?? "road"})${p.label ? `\n${p.label}` : ""}`;
  }
  if (r.kind === "mapJourney") {
    const stops = Array.isArray(p.stops)
      ? (p.stops as Array<{ locationName?: string; note?: string }>)
          .map((s, i) => `${i + 1}. ${s.locationName ?? "?"}${s.note ? ` — ${s.note}` : ""}`)
          .join("\n")
      : "";
    return stops || String(p.title ?? "Journey");
  }
  if (r.kind === "overviewField" || r.kind === "worldField") {
    return `${p.field}: ${String(p.value ?? "").slice(0, 800)}`;
  }
  if (r.kind === "beat") {
    return `Summary: ${String(p.summary ?? "")}`;
  }
  if (r.kind === "canvasCard") {
    return `${p.kind}: ${String(p.body ?? "").slice(0, 600)}`;
  }
  try {
    return JSON.stringify(p, null, 2).slice(0, 1200);
  } catch {
    return r.summary;
  }
}

/**
 * Row subtitle "action · summary" with the action shown once: a summary that
 * already starts with the action word ("update scene fields", legacy/fixture
 * "create · new: …") has it stripped before the prefix is added.
 */
export function proposalSubtitle(row: Pick<ProposalRow, "action" | "summary">): string {
  const lead = new RegExp(`^${row.action}\\b\\s*(?:[·:\\-–—]\\s*)?`, "i");
  const rest = (row.summary ?? "").trim().replace(lead, "").trim();
  return rest ? `${row.action} · ${rest}` : row.action;
}
