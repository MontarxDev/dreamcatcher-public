import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { OverlayDialog } from "@/components/ui/OverlayDialog";
import { useSeriesStore } from "@/stores/seriesStore";
import { toast } from "@/stores/toastStore";

/** Create, join, or clear a project's series. Shared by homepage and Story Bible. */
export function SeriesAssignDialog({
  open,
  onClose,
  projectId,
  projectName,
}: {
  open: boolean;
  onClose: () => void;
  projectId: string | null;
  projectName: string;
}) {
  const seriesById = useSeriesStore((s) => s.seriesById);
  const projectToSeriesId = useSeriesStore((s) => s.projectToSeriesId);
  const setProjectSeriesByName = useSeriesStore((s) => s.setProjectSeriesByName);
  const addProjectToSeries = useSeriesStore((s) => s.addProjectToSeries);
  const clearSeries = useSeriesStore((s) => s.clearSeries);
  const [name, setName] = useState("");
  const [result, setResult] = useState<string | null>(null);

  const seriesList = useMemo(
    () =>
      Object.values(seriesById).sort((a, b) => a.name.localeCompare(b.name)),
    [seriesById],
  );
  const currentId = projectId ? projectToSeriesId[projectId] : undefined;
  const current = currentId ? (seriesById[currentId] ?? null) : null;
  const others = seriesList.filter((s) => s.id !== current?.id);
  const bookLabel = projectName.trim() || "this book";

  useEffect(() => {
    if (!open) return;
    setName("");
    setResult(null);
  }, [open, projectId]);

  const needProject = () => {
    setResult("Open a project before assigning a series.");
  };

  const assignByName = () => {
    if (!projectId) {
      needProject();
      return;
    }
    const trimmed = name.trim();
    if (!trimmed) {
      setResult("Enter a series name to create or join.");
      return;
    }
    const match = seriesList.find(
      (s) => s.name.trim().toLowerCase() === trimmed.toLowerCase(),
    );
    if (match && current?.id === match.id) {
      setResult(`Already in “${match.name}”.`);
      return;
    }
    setProjectSeriesByName(projectId, trimmed);
    const message = match
      ? `Joined series “${match.name}”.`
      : `Created series “${trimmed}”.`;
    setResult(message);
    toast(message, "success");
    setName("");
  };

  const joinExisting = (seriesId: string) => {
    if (!projectId) {
      needProject();
      return;
    }
    const series = seriesById[seriesId];
    if (!series) {
      setResult("That series is no longer available.");
      return;
    }
    if (current?.id === series.id) {
      setResult(`Already in “${series.name}”.`);
      return;
    }
    addProjectToSeries(seriesId, projectId);
    const message = `Joined series “${series.name}”.`;
    setResult(message);
    toast(message, "success");
  };

  const clear = () => {
    if (!projectId) {
      needProject();
      return;
    }
    if (!current) {
      setResult("This book is not in a series.");
      return;
    }
    clearSeries(projectId);
    const message = "Series cleared.";
    setResult(message);
    toast(message, "success");
  };

  return (
    <OverlayDialog
      open={open}
      onClose={onClose}
      titleId="dc-series-assign-title"
      zClass="z-[var(--dc-z-modal)]"
      panelClassName="flex max-h-[90vh] w-full max-w-md flex-col overflow-hidden rounded-2xl bg-[var(--dc-panel-solid,#fff)] p-6 shadow-xl"
    >
      <h2
        id="dc-series-assign-title"
        className="dc-serif text-xl text-[var(--dc-ink)]"
      >
        Series for {bookLabel}
      </h2>
      <p className="mt-2 text-sm text-[var(--dc-ink-muted)]">
        Create a series, join one that already exists, or clear this book.
        The same name shares the series Codex.
      </p>
      <p className="mt-3 text-sm text-[var(--dc-ink)]">
        {current ? (
          <>
            Currently in{" "}
            <span className="font-medium">“{current.name}”</span>.
          </>
        ) : (
          <span className="text-[var(--dc-ink-muted)]">Not in a series.</span>
        )}
      </p>
      {result ? (
        <p role="status" className="mt-2 text-sm text-[var(--dc-accent-text)]">
          {result}
        </p>
      ) : null}

      <form
        className="mt-4"
        onSubmit={(e) => {
          e.preventDefault();
          assignByName();
        }}
      >
        <label className="block text-sm font-medium" htmlFor="dc-series-name">
          Series name
        </label>
        <input
          id="dc-series-name"
          className="dc-field mt-1"
          value={name}
          placeholder="New or existing series"
          autoComplete="off"
          onChange={(e) => setName(e.target.value)}
        />
        <Button
          type="submit"
          className="mt-2"
          disabled={!projectId || !name.trim()}
        >
          Create or join
        </Button>
      </form>

      <div className="mt-4 min-h-0">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-[var(--dc-ink-muted)]">
          Join an existing series
        </h3>
        {others.length === 0 ? (
          <p className="mt-1 text-sm text-[var(--dc-ink-muted)]">
            {seriesList.length === 0
              ? "No series yet. Create one with a name above."
              : "No other series to join."}
          </p>
        ) : (
          <ul className="mt-2 max-h-40 space-y-1 overflow-auto">
            {others.map((s) => (
              <li key={s.id}>
                <button
                  type="button"
                  className="flex w-full items-center justify-between gap-2 rounded-lg border border-[var(--dc-border)] px-3 py-2 text-left text-sm hover:bg-[var(--dc-hover-fill)]"
                  disabled={!projectId}
                  onClick={() => joinExisting(s.id)}
                >
                  <span className="min-w-0 truncate font-medium">{s.name}</span>
                  <span className="shrink-0 text-xs text-[var(--dc-ink-muted)]">
                    Join · {s.memberProjectIds.length} book
                    {s.memberProjectIds.length === 1 ? "" : "s"}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      <div className="mt-5 flex flex-wrap items-center justify-between gap-2">
        <Button
          type="button"
          variant="outline"
          disabled={!projectId || !current}
          title={current ? "Remove this book from the series" : "Not in a series"}
          onClick={clear}
        >
          Clear series
        </Button>
        <Button type="button" onClick={onClose}>
          Done
        </Button>
      </div>
    </OverlayDialog>
  );
}
