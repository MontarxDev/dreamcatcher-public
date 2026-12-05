import {
  useSettingsStore,
  type BackgroundBibleBackfill,
  type BackgroundBibleOllamaPace,
  type BackgroundBibleScanMode,
} from "@/stores/settingsStore";

const field =
  "w-full rounded-lg border border-[var(--dc-border)] bg-transparent px-3 py-2 text-sm";

/** Settings → AI: background whole-project Bible sync (proposal §10 defaults). */
export function BackgroundBibleSyncSettings({ showOllama }: { showOllama: boolean }) {
  const mode = useSettingsStore((s) => s.backgroundBibleScan);
  const backfill = useSettingsStore((s) => s.backgroundBibleBackfill);
  const calls = useSettingsStore((s) => s.backgroundBibleDailyCalls);
  const pace = useSettingsStore((s) => s.backgroundBibleOllamaPace);
  const pauseAt = useSettingsStore((s) => s.backgroundBibleQueuePause);
  const creates = useSettingsStore((s) => s.backgroundBibleDailyAutoCreates);
  const setMode = useSettingsStore((s) => s.setBackgroundBibleScan);
  const setBackfill = useSettingsStore((s) => s.setBackgroundBibleBackfill);
  const setCalls = useSettingsStore((s) => s.setBackgroundBibleDailyCalls);
  const setPace = useSettingsStore((s) => s.setBackgroundBibleOllamaPace);
  const setPauseAt = useSettingsStore((s) => s.setBackgroundBibleQueuePause);
  const setCreates = useSettingsStore((s) => s.setBackgroundBibleDailyAutoCreates);

  return (
    <div className="space-y-2 rounded-lg border border-[var(--dc-border)] p-3" data-testid="settings-bg-bible-sync">
      <label className="block text-sm">
        <span className="mb-1 block font-medium">Background Bible sync (whole project)</span>
        <select
          className={field}
          value={mode}
          onChange={(e) => setMode(e.target.value as BackgroundBibleScanMode)}
          data-testid="settings-bg-bible-mode"
        >
          <option value="gated">Check names locally, ask AI only when unclear</option>
          <option value="local">Check names locally only (no AI)</option>
          <option value="off">Off</option>
        </select>
      </label>
      <p className="text-xs text-[var(--dc-ink-muted)]">
        Goes through every chapter part by part (never the whole manuscript at
        once) and adds new names to the Story Bible. Existing cards are never
        changed; anything unsure goes to Review. Chapters hidden from AI are
        skipped.
      </p>
      {mode !== "off" && (
        <div className="grid gap-2 sm:grid-cols-2">
          {mode === "gated" && (
            <label className="block text-sm">
              <span className="mb-1 block">First AI check of existing chapters</span>
              <select
                className={field}
                value={backfill}
                onChange={(e) => setBackfill(e.target.value as BackgroundBibleBackfill)}
              >
                <option value="newNames">Only parts with unlisted names</option>
                <option value="all">Every part once</option>
                <option value="none">None (new writing only)</option>
              </select>
            </label>
          )}
          {mode === "gated" && (
            <label className="block text-sm">
              <span className="mb-1 block">AI checks per project per day</span>
              <input
                type="number"
                min={1}
                max={500}
                className={field}
                value={calls}
                onChange={(e) => setCalls(Number(e.target.value))}
              />
            </label>
          )}
          {mode === "gated" && showOllama && (
            <label className="block text-sm">
              <span className="mb-1 block">Pace on Ollama</span>
              <select
                className={field}
                value={pace}
                onChange={(e) => setPace(e.target.value as BackgroundBibleOllamaPace)}
              >
                <option value="slow">Slow (≥ 3 min apart)</option>
                <option value="same">Same as cloud</option>
                <option value="off">No background AI on Ollama</option>
              </select>
              {pace === "slow" && (
                <span className="mt-1 block text-xs text-[var(--dc-ink-muted)]">
                  Also waits for 2 minutes without typing.
                </span>
              )}
            </label>
          )}
          {mode === "gated" && (
            <label className="block text-sm">
              <span className="mb-1 block">Pause AI checks at this many review items</span>
              <input
                type="number"
                min={10}
                max={100}
                className={field}
                value={pauseAt}
                onChange={(e) => setPauseAt(Number(e.target.value))}
              />
            </label>
          )}
          <label className="block text-sm">
            <span className="mb-1 block">New cards added automatically per day</span>
            <input
              type="number"
              min={0}
              max={200}
              className={field}
              value={creates}
              onChange={(e) => setCreates(Number(e.target.value))}
            />
            <span className="mt-1 block text-xs text-[var(--dc-ink-muted)]" data-testid="settings-bg-bible-creates-hint">
              {creates === 0
                ? "0 = never add cards automatically; every new name goes to Review."
                : "After this many, new names go to Review until tomorrow. 0 sends every new name to Review."}
            </span>
          </label>
        </div>
      )}
    </div>
  );
}
