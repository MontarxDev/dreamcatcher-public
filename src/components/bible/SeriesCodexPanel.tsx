import { useMemo, useState } from "react";
import { aiOfflineHint, useCanUseAi } from "@/ai/canUseAi";
import { Button } from "@/components/ui/button";
import { VoiceTextarea } from "@/components/voice/VoiceTextarea";
import {
  newEmptyCharacter,
  newId,
  type BibleCharacter,
  type BibleLocation,
} from "@/domain/bible/types";
import { startSeriesNextBookBrainstorm } from "@/domain/series/startSeriesNextBookBrainstorm";
import {
  newSeriesTimelineEntry,
  type SeriesRecord,
  type SeriesTimelineEntry,
} from "@/domain/series/types";
import { useHistoryStore } from "@/stores/historyStore";
import { useProjectStore } from "@/stores/projectStore";
import { useSeriesStore } from "@/stores/seriesStore";
import { Lightbulb, Plus, Trash2 } from "lucide-react";

/**
 * Series Codex editor (Q10): shared cast/world, book synopsis, timeline.
 * Project-local Bible remains separate — merge is prompt-time only.
 */
export function SeriesCodexPanel({
  series,
  projectId,
  onChangeSeries,
}: {
  series: SeriesRecord;
  projectId: string | null;
  onChangeSeries?: () => void;
}) {
  const updateSeriesCodex = useSeriesStore((s) => s.updateSeriesCodex);
  const setInjectCodex = useSeriesStore((s) => s.setInjectCodex);
  const setInjectPriorBooks = useSeriesStore((s) => s.setInjectPriorBooks);
  const setBookSynopsis = useSeriesStore((s) => s.setBookSynopsis);
  const setTimeline = useSeriesStore((s) => s.setTimeline);
  const renameSeries = useSeriesStore((s) => s.renameSeries);
  const setMemberOrder = useSeriesStore((s) => s.setMemberOrder);
  const projects = useProjectStore((s) => s.projects);
  const canAi = useCanUseAi();
  const historyBusy = useHistoryStore((s) => s.activeAbort != null);
  const [brainstorming, setBrainstorming] = useState(false);

  const memberNames = useMemo(() => {
    const map = new Map(projects.map((p) => [p.id, p.name]));
    return series.memberProjectIds.map((id) => ({
      id,
      name: map.get(id) ?? id.slice(0, 8),
    }));
  }, [projects, series.memberProjectIds]);

  const synopsis =
    projectId != null ? (series.bookSynopses[projectId] ?? "") : "";

  const patchCodex = (
    fn: (codex: SeriesRecord["codex"]) => SeriesRecord["codex"],
  ) => {
    updateSeriesCodex(series.id, fn);
  };

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-[var(--dc-border)] bg-[var(--dc-panel-solid,#fff)] p-4">
        <h3 className="dc-serif text-lg">Series · {series.name}</h3>
        <p className="mt-1 text-sm text-[var(--dc-ink-muted)]">
          Shared Codex injects into this book&apos;s AI prompts when enabled.
          Project Bible always wins on same character/location names — no silent
          overwrites.
        </p>
        <label className="mt-3 flex flex-col gap-1 text-sm">
          <span className="text-xs font-semibold uppercase tracking-wide text-[var(--dc-ink-muted)]">
            Series name
          </span>
          <input
            className="rounded-lg border border-[var(--dc-border)] px-3 py-1.5 outline-none focus:ring-2 focus:ring-[var(--dc-accent)]"
            value={series.name}
            onChange={(e) => renameSeries(series.id, e.target.value)}
          />
        </label>
        <div className="mt-3 flex flex-wrap gap-4 text-sm">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={series.injectCodex}
              onChange={(e) => setInjectCodex(series.id, e.target.checked)}
            />
            Inject series Characters + World into prompts
          </label>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={series.injectPriorBooks}
              onChange={(e) =>
                setInjectPriorBooks(series.id, e.target.checked)
              }
            />
            Inject prior-book synopsis into Write
          </label>
        </div>
        {onChangeSeries ? (
          <Button
            type="button"
            variant="outline"
            className="mt-3"
            aria-haspopup="dialog"
            onClick={onChangeSeries}
          >
            Change or leave series
          </Button>
        ) : null}
      </section>

      <section className="rounded-xl border border-[var(--dc-border)] bg-[var(--dc-panel-solid,#fff)] p-4">
        <h4 className="text-sm font-semibold">Books in reading order</h4>
        <p className="mt-1 text-xs text-[var(--dc-ink-muted)]">
          Prior books (above the current) supply cross-book continuity for Write.
        </p>
        <ul className="mt-2 space-y-1">
          {memberNames.map((m, index) => (
            <li
              key={m.id}
              className="flex items-center gap-2 rounded-lg border border-[var(--dc-border)] px-2 py-1.5 text-sm"
            >
              <span className="w-6 text-[var(--dc-ink-muted)]">{index + 1}.</span>
              <span className="flex-1 font-medium">
                {m.name}
                {m.id === projectId ? (
                  <span className="ml-2 text-xs text-[var(--dc-accent-text)]">
                    (this book)
                  </span>
                ) : null}
              </span>
              <button
                type="button"
                className="rounded px-1.5 text-xs hover:bg-[var(--dc-hover-fill)] disabled:opacity-30"
                disabled={index === 0}
                aria-label="Move up"
                onClick={() => {
                  const next = [...series.memberProjectIds];
                  [next[index - 1], next[index]] = [next[index]!, next[index - 1]!];
                  setMemberOrder(series.id, next);
                }}
              >
                ↑
              </button>
              <button
                type="button"
                className="rounded px-1.5 text-xs hover:bg-[var(--dc-hover-fill)] disabled:opacity-30"
                disabled={index === memberNames.length - 1}
                aria-label="Move down"
                onClick={() => {
                  const next = [...series.memberProjectIds];
                  [next[index], next[index + 1]] = [next[index + 1]!, next[index]!];
                  setMemberOrder(series.id, next);
                }}
              >
                ↓
              </button>
            </li>
          ))}
        </ul>
        <div className="mt-3 flex flex-col gap-1.5">
          <Button
            type="button"
            variant="outline"
            className="gap-1.5 self-start"
            disabled={
              !canAi ||
              series.memberProjectIds.length === 0 ||
              brainstorming ||
              historyBusy
            }
            title={
              series.memberProjectIds.length === 0
                ? "Add a book to this series first."
                : !canAi
                  ? aiOfflineHint()
                  : "Propose next volumes from this series' pattern"
            }
            onClick={() => {
              if (series.memberProjectIds.length === 0 || !canAi) return;
              setBrainstorming(true);
              void startSeriesNextBookBrainstorm(series.id).finally(() =>
                setBrainstorming(false),
              );
            }}
          >
            <Lightbulb className="size-4" />
            {brainstorming ? "Brainstorming next books…" : "Next book ideas"}
          </Button>
          {series.memberProjectIds.length === 0 ? (
            <p className="text-xs text-[var(--dc-ink-muted)]">
              Add a book to this series first.
            </p>
          ) : !canAi ? (
            <p className="text-xs leading-snug break-words text-[var(--dc-warn-fg)]">
              {aiOfflineHint()}
            </p>
          ) : series.memberProjectIds.length === 1 ? (
            <p className="text-xs text-[var(--dc-ink-muted)]">
              More books = clearer pattern.
            </p>
          ) : null}
        </div>
      </section>

      {projectId && (
        <section className="rounded-xl border border-[var(--dc-border)] bg-[var(--dc-panel-solid,#fff)] p-4">
          <h4 className="text-sm font-semibold">This book · series synopsis</h4>
          <p className="mt-1 text-xs text-[var(--dc-ink-muted)]">
            Used as prior-book context when later volumes generate Write cards.
          </p>
          <VoiceTextarea
            aria-label="Book synopsis"
            fieldId={`series-synopsis-${projectId}`}
            className="mt-2 min-h-[5rem] w-full rounded-lg border border-[var(--dc-border)] px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[var(--dc-accent)]"
            placeholder="Short spoiler-safe synopsis of what is established in this book…"
            value={synopsis}
            onValueChange={(v) => setBookSynopsis(series.id, projectId, v)}
          />
        </section>
      )}

      <section className="rounded-xl border border-[var(--dc-border)] bg-[var(--dc-panel-solid,#fff)] p-4">
        <div className="mb-2 flex items-center justify-between">
          <h4 className="text-sm font-semibold">Shared characters</h4>
          <Button
            type="button"
            variant="outline"
            className="gap-1"
            onClick={() =>
              patchCodex((c) => ({
                ...c,
                characters: [
                  ...c.characters,
                  newEmptyCharacter({
                    name: "Series character",
                    role: "Supporting",
                    alwaysInclude: true,
                  }),
                ],
              }))
            }
          >
            <Plus className="size-4" />
            Add
          </Button>
        </div>
        <div className="space-y-3">
          {series.codex.characters.length === 0 && (
            <p className="text-sm text-[var(--dc-ink-muted)]">
              No shared cast yet — add series-wide characters (appear in all
              member books when inject is on).
            </p>
          )}
          {series.codex.characters.map((ch) => (
            <SeriesCharacterRow
              key={ch.id}
              character={ch}
              onChange={(next) =>
                patchCodex((c) => ({
                  ...c,
                  characters: c.characters.map((x) =>
                    x.id === ch.id ? next : x,
                  ),
                }))
              }
              onRemove={() =>
                patchCodex((c) => ({
                  ...c,
                  characters: c.characters.filter((x) => x.id !== ch.id),
                }))
              }
            />
          ))}
        </div>
      </section>

      <section className="rounded-xl border border-[var(--dc-border)] bg-[var(--dc-panel-solid,#fff)] p-4">
        <div className="mb-2 flex items-center justify-between">
          <h4 className="text-sm font-semibold">Shared locations</h4>
          <Button
            type="button"
            variant="outline"
            className="gap-1"
            onClick={() =>
              patchCodex((c) => ({
                ...c,
                world: {
                  ...c.world,
                  locations: [
                    ...c.world.locations,
                    {
                      id: newId("loc"),
                      name: "Series location",
                      notes: "",
                    } satisfies BibleLocation,
                  ],
                },
              }))
            }
          >
            <Plus className="size-4" />
            Add
          </Button>
        </div>
        <div className="space-y-2">
          {series.codex.world.locations.map((loc) => (
            <div
              key={loc.id}
              className="flex flex-wrap gap-2 rounded-lg border border-[var(--dc-border)] p-2"
            >
              <input
                className="min-w-[8rem] flex-1 rounded border border-[var(--dc-border)] px-2 py-1 text-sm"
                value={loc.name}
                placeholder="Name"
                onChange={(e) =>
                  patchCodex((c) => ({
                    ...c,
                    world: {
                      ...c.world,
                      locations: c.world.locations.map((l) =>
                        l.id === loc.id
                          ? { ...l, name: e.target.value }
                          : l,
                      ),
                    },
                  }))
                }
              />
              <input
                className="min-w-[12rem] flex-[2] rounded border border-[var(--dc-border)] px-2 py-1 text-sm"
                value={loc.notes}
                placeholder="Notes"
                onChange={(e) =>
                  patchCodex((c) => ({
                    ...c,
                    world: {
                      ...c.world,
                      locations: c.world.locations.map((l) =>
                        l.id === loc.id
                          ? { ...l, notes: e.target.value }
                          : l,
                      ),
                    },
                  }))
                }
              />
              <button
                type="button"
                className="dc-icon-btn-sm text-[var(--dc-ink-muted)] hover:bg-[var(--dc-hover-fill)]"
                aria-label="Remove location"
                onClick={() =>
                  patchCodex((c) => ({
                    ...c,
                    world: {
                      ...c.world,
                      locations: c.world.locations.filter(
                        (l) => l.id !== loc.id,
                      ),
                    },
                  }))
                }
              >
                <Trash2 className="size-4" />
              </button>
            </div>
          ))}
        </div>
        <label className="mt-3 block text-sm">
          <span className="text-xs font-semibold uppercase tracking-wide text-[var(--dc-ink-muted)]">
            Series world rules
          </span>
          <VoiceTextarea
            aria-label="Series world rules"
            fieldId={`series-magic-${series.id}`}
            className="mt-1 min-h-[4rem] w-full rounded-lg border border-[var(--dc-border)] px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[var(--dc-accent)]"
            value={series.codex.world.magicRules}
            onValueChange={(v) =>
              patchCodex((c) => ({
                ...c,
                world: { ...c.world, magicRules: v },
              }))
            }
            placeholder="Magic systems, physics, constraints…"
          />
        </label>
        <label className="mt-3 block text-sm">
          <span className="text-xs font-semibold uppercase tracking-wide text-[var(--dc-ink-muted)]">
            Series freeform timeline
          </span>
          <VoiceTextarea
            aria-label="Series freeform timeline"
            fieldId={`series-world-tl-${series.id}`}
            className="mt-1 min-h-[3rem] w-full rounded-lg border border-[var(--dc-border)] px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-[var(--dc-accent)]"
            value={series.codex.world.timeline}
            onValueChange={(v) =>
              patchCodex((c) => ({
                ...c,
                world: { ...c.world, timeline: v },
              }))
            }
            placeholder="High-level era notes…"
          />
        </label>
      </section>

      <section className="rounded-xl border border-[var(--dc-border)] bg-[var(--dc-panel-solid,#fff)] p-4">
        <div className="mb-2 flex items-center justify-between">
          <h4 className="text-sm font-semibold">Series timeline / beats</h4>
          <Button
            type="button"
            variant="outline"
            className="gap-1"
            onClick={() => {
              const entry = newSeriesTimelineEntry({
                title: "New beat",
                projectId: projectId ?? undefined,
                sortOrder: series.timeline.length,
              });
              setTimeline(series.id, [...series.timeline, entry]);
            }}
          >
            <Plus className="size-4" />
            Add beat
          </Button>
        </div>
        <p className="mb-2 text-xs text-[var(--dc-ink-muted)]">
          Shared beats across the series. Tag a book when relevant for prior-book
          inject.
        </p>
        <div className="space-y-2">
          {[...series.timeline]
            .sort((a, b) => a.sortOrder - b.sortOrder)
            .map((entry) => (
              <TimelineRow
                key={entry.id}
                entry={entry}
                members={memberNames}
                onChange={(next) =>
                  setTimeline(
                    series.id,
                    series.timeline.map((t) =>
                      t.id === entry.id ? next : t,
                    ),
                  )
                }
                onRemove={() =>
                  setTimeline(
                    series.id,
                    series.timeline.filter((t) => t.id !== entry.id),
                  )
                }
              />
            ))}
        </div>
      </section>
    </div>
  );
}

function SeriesCharacterRow({
  character,
  onChange,
  onRemove,
}: {
  character: BibleCharacter;
  onChange: (c: BibleCharacter) => void;
  onRemove: () => void;
}) {
  return (
    <div className="rounded-lg border border-[var(--dc-border)] p-3">
      <div className="flex flex-wrap gap-2">
        <input
          className="min-w-[8rem] flex-1 rounded border border-[var(--dc-border)] px-2 py-1 text-sm font-medium"
          value={character.name}
          onChange={(e) => onChange({ ...character, name: e.target.value })}
          placeholder="Name"
        />
        <input
          className="w-32 rounded border border-[var(--dc-border)] px-2 py-1 text-sm"
          value={character.role}
          onChange={(e) => onChange({ ...character, role: e.target.value })}
          placeholder="Role"
        />
        <label className="flex items-center gap-1 text-xs">
          <input
            type="checkbox"
            checked={character.alwaysInclude}
            onChange={(e) =>
              onChange({ ...character, alwaysInclude: e.target.checked })
            }
          />
          Always include
        </label>
        <button
          type="button"
          className="dc-icon-btn-sm ml-auto text-[var(--dc-ink-muted)] hover:bg-[var(--dc-hover-fill)]"
          aria-label="Remove character"
          onClick={onRemove}
        >
          <Trash2 className="size-4" />
        </button>
      </div>
      <textarea
        className="mt-2 min-h-[2.5rem] w-full rounded border border-[var(--dc-border)] px-2 py-1 text-sm"
        value={character.personality}
        onChange={(e) =>
          onChange({ ...character, personality: e.target.value })
        }
        placeholder="Personality / notes"
      />
    </div>
  );
}

function TimelineRow({
  entry,
  members,
  onChange,
  onRemove,
}: {
  entry: SeriesTimelineEntry;
  members: { id: string; name: string }[];
  onChange: (e: SeriesTimelineEntry) => void;
  onRemove: () => void;
}) {
  return (
    <div className="flex flex-wrap gap-2 rounded-lg border border-[var(--dc-border)] p-2">
      <input
        className="min-w-[8rem] flex-1 rounded border border-[var(--dc-border)] px-2 py-1 text-sm"
        value={entry.title}
        onChange={(e) => onChange({ ...entry, title: e.target.value })}
        placeholder="Beat title"
      />
      <select
        className="rounded border border-[var(--dc-border)] px-2 py-1 text-sm"
        value={entry.projectId ?? ""}
        onChange={(e) =>
          onChange({
            ...entry,
            projectId: e.target.value || undefined,
          })
        }
      >
        <option value="">Any book</option>
        {members.map((m) => (
          <option key={m.id} value={m.id}>
            {m.name}
          </option>
        ))}
      </select>
      <input
        className="min-w-[12rem] flex-[2] rounded border border-[var(--dc-border)] px-2 py-1 text-sm"
        value={entry.summary}
        onChange={(e) => onChange({ ...entry, summary: e.target.value })}
        placeholder="Summary"
      />
      <button
        type="button"
        className="dc-icon-btn-sm text-[var(--dc-ink-muted)] hover:bg-[var(--dc-hover-fill)]"
        aria-label="Remove beat"
        onClick={onRemove}
      >
        <Trash2 className="size-4" />
      </button>
    </div>
  );
}
