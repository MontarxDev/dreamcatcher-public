import { useEffect, useMemo, useRef, useState } from "react";
import { callAI } from "@/ai/router";
import { cloudProviderLabel } from "@/ai/connectionStatus";
import { manuscriptAiRouteReady, type ManuscriptAiRoute } from "@/ai/manuscriptAiRoute";
import { OverlayDialog } from "@/components/ui/OverlayDialog";
import {
  applyFollowUps,
  applyPovResults,
  defaultNarrator,
  lastPovGroup,
  povBibleBlock,
  povChapters,
  povFollowUps,
  undoPovChange,
  type PovFollowUps,
} from "@/domain/pov/applyPov";
import {
  runPovConversion,
  samplePovConversion,
  type PovChapterResult,
  type PovSample,
} from "@/domain/pov/convertPov";
import { estimatePov, POV_LABELS, type PovTarget } from "@/domain/pov/povCore";
import { useBibleStore } from "@/stores/bibleStore";
import { usePovStore } from "@/stores/povStore";
import { toast } from "@/stores/toastStore";

type Phase =
  | { kind: "setup" }
  | { kind: "sampling" }
  | { kind: "preview"; sample: PovSample }
  | { kind: "running"; done: number; total: number; chapter: string }
  | { kind: "review"; results: PovChapterResult[] }
  | { kind: "applied"; follow: PovFollowUps; groupId: string; chapters: number }
  | { kind: "error"; message: string };

const TARGETS = Object.keys(POV_LABELS) as PovTarget[];

export function ChangePovPanel() {
  const open = usePovStore((s) => s.panelOpen);
  const setOpen = usePovStore((s) => s.setPanelOpen);
  if (!open) return null;
  return <ChangePovDialog onClose={() => setOpen(false)} />;
}

export function ChangePovDialog({ onClose }: { onClose: () => void }) {
  const bible = useBibleStore((s) => s.data);
  const characters = bible.characters.map((c) => c.name).filter(Boolean);
  const [target, setTarget] = useState<PovTarget>("first");
  const [narrator, setNarrator] = useState(() => defaultNarrator(bible));
  const [phase, setPhase] = useState<Phase>({ kind: "setup" });
  const [route, setRoute] = useState<ManuscriptAiRoute | null>(null);
  const [rejected, setRejected] = useState<Set<string>>(new Set());
  const [pickStyle, setPickStyle] = useState(true);
  const [pickBible, setPickBible] = useState<Set<string>>(new Set());
  const abort = useRef<AbortController | null>(null);
  const chapters = useMemo(() => povChapters(), []);
  const est = useMemo(() => estimatePov(chapters), [chapters]);
  const last = lastPovGroup();

  useEffect(() => {
    void manuscriptAiRouteReady().then(setRoute);
    return () => abort.current?.abort();
  }, []);

  const provider = route?.kind === "local" ? "ollama" : route?.kind === "cloud" ? route.provider : undefined;
  const common = () => ({
    projectId: useBibleStore.getState().projectId ?? "",
    target,
    narrator: narrator.trim(),
    chapters,
    bible: povBibleBlock(useBibleStore.getState().data, narrator.trim()),
    call: callAI,
    provider,
  });

  const sample = async () => {
    abort.current = new AbortController();
    setPhase({ kind: "sampling" });
    try {
      const s = await samplePovConversion({ ...common(), signal: abort.current.signal });
      setPhase({ kind: "preview", sample: s });
    } catch (e) {
      setPhase(isAbort(e) ? { kind: "setup" } : { kind: "error", message: msg(e) });
    }
  };

  const run = async () => {
    abort.current = new AbortController();
    setPhase({ kind: "running", done: 0, total: est.requests, chapter: "" });
    try {
      const results = await runPovConversion({
        ...common(),
        signal: abort.current.signal,
        onProgress: (p) => setPhase({ kind: "running", done: p.done, total: p.total, chapter: p.chapterTitle }),
      });
      setRejected(new Set());
      setPhase({ kind: "review", results });
    } catch (e) {
      if (isAbort(e)) {
        toast("Point of view change cancelled. Nothing was changed; finished parts are kept so you can resume.", "info");
        setPhase({ kind: "setup" });
      } else setPhase({ kind: "error", message: msg(e) });
    }
  };

  const apply = async (results: PovChapterResult[]) => {
    const keep = results.filter((r) => !rejected.has(r.documentId));
    const done = await applyPovResults(keep, target, narrator.trim());
    const follow = povFollowUps(keep, target, narrator.trim());
    setPickBible(new Set(follow.bible.map((b) => b.id)));
    setPickStyle(Boolean(follow.style));
    setPhase({ kind: "applied", follow, groupId: done.groupId, chapters: done.chapters });
  };

  const undo = async (groupId: string) => {
    const n = await undoPovChange(groupId);
    toast(`Point of view change undone in ${n} chapter${n === 1 ? "" : "s"}.`, "success");
    onClose();
  };

  const unavailable = route?.kind === "unavailable";
  const busy = phase.kind === "sampling" || phase.kind === "running";

  return (
    <OverlayDialog open onClose={busy ? () => undefined : onClose} titleId="dc-pov-title" panelClassName="w-full max-w-2xl rounded-2xl bg-[var(--dc-panel-solid,#fff)] p-5 shadow-xl">
      <h2 id="dc-pov-title" className="dc-serif mb-1 text-lg">Change point of view</h2>
      <p className="mb-3 text-sm text-[var(--dc-ink-muted)]">
        Rewrites the narration of the whole story a few hundred words at a time. Dialogue is left exactly as written.
      </p>

      {phase.kind === "setup" && (
        <div className="space-y-3" data-testid="pov-setup">
          <label className="block text-sm">
            New point of view
            <select aria-label="New point of view" className="mt-1 w-full rounded-md border p-2" value={target} onChange={(e) => setTarget(e.target.value as PovTarget)}>
              {TARGETS.map((t) => (
                <option key={t} value={t}>{POV_LABELS[t]}</option>
              ))}
            </select>
          </label>
          <label className="block text-sm">
            Character
            <input aria-label="Character" list="dc-pov-chars" className="mt-1 w-full rounded-md border p-2" value={narrator} onChange={(e) => setNarrator(e.target.value)} placeholder="Who tells the story?" />
            <datalist id="dc-pov-chars">
              {characters.map((c) => <option key={c} value={c} />)}
            </datalist>
          </label>
          <p className="text-xs text-[var(--dc-ink-muted)]" data-testid="pov-estimate">
            {est.chapters} chapter{est.chapters === 1 ? "" : "s"}, {est.words.toLocaleString("en-US")} words, about {est.requests} request{est.requests === 1 ? "" : "s"}.{" "}
            {route?.kind === "cloud"
              ? `Text is sent to ${cloudProviderLabel(route.provider)} (${route.model}) with your key and uses your API credit.`
              : route?.kind === "local"
                ? `Runs on this computer (${route.model}); nothing leaves it.`
                : ""}
            {" "}Chapters hidden from AI are skipped.
          </p>
          {unavailable && <p className="text-sm text-[var(--dc-danger-fg)]">No AI is available. Set one up in Settings → AI.</p>}
          {last && (
            <button type="button" className="text-sm underline" onClick={() => void undo(last.groupId)}>
              Undo POV change ({last.label})
            </button>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" className="rounded-md px-3 py-1.5 text-sm" onClick={onClose}>Cancel</button>
            <button type="button" className="rounded-md bg-[var(--dc-ink)] px-3 py-1.5 text-sm font-semibold text-[var(--dc-panel-solid,#fff)]" disabled={unavailable || !route || !narrator.trim() || !chapters.length} onClick={() => void sample()}>
              Show a sample
            </button>
          </div>
        </div>
      )}

      {phase.kind === "sampling" && <p className="text-sm" role="status">Writing a short sample…</p>}

      {phase.kind === "preview" && (
        <div className="space-y-3" data-testid="pov-preview">
          <div className="grid max-h-[50vh] grid-cols-2 gap-3 overflow-auto text-sm">
            <div><p className="mb-1 font-semibold">Before</p>{phase.sample.before.map((p, i) => <p key={i} className="mb-2">{p}</p>)}</div>
            <div><p className="mb-1 font-semibold">After</p>{phase.sample.after.map((p, i) => <p key={i} className="mb-2">{p}</p>)}</div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" className="rounded-md px-3 py-1.5 text-sm" onClick={() => setPhase({ kind: "setup" })}>Cancel</button>
            <button type="button" className="rounded-md bg-[var(--dc-ink)] px-3 py-1.5 text-sm font-semibold text-[var(--dc-panel-solid,#fff)]" onClick={() => void run()}>
              Looks good, convert the story
            </button>
          </div>
        </div>
      )}

      {phase.kind === "running" && (
        <div className="space-y-2" data-testid="pov-running">
          <progress className="w-full" max={Math.max(1, phase.total)} value={phase.done} aria-label="Conversion progress" />
          <p className="text-sm" role="status">{phase.done} of {phase.total} parts{phase.chapter ? ` · ${phase.chapter}` : ""}</p>
          <div className="flex justify-end">
            <button type="button" className="rounded-md border px-3 py-1.5 text-sm" onClick={() => abort.current?.abort()}>Cancel</button>
          </div>
        </div>
      )}

      {phase.kind === "review" && (
        <div className="space-y-3" data-testid="pov-review">
          <p className="text-sm">All chapters are converted. Nothing has changed in your story yet.</p>
          <details>
            <summary className="cursor-pointer text-sm">Review chapter by chapter (optional)</summary>
            <ul className="mt-2 max-h-[40vh] space-y-2 overflow-auto text-sm">
              {phase.results.map((r) => (
                <li key={r.documentId} className="rounded border p-2">
                  <label className="flex items-center gap-2 font-medium">
                    <input type="checkbox" checked={!rejected.has(r.documentId)} onChange={(e) => {
                      const next = new Set(rejected);
                      if (e.target.checked) next.delete(r.documentId); else next.add(r.documentId);
                      setRejected(next);
                    }} />
                    {r.title}
                    {r.keptChunks > 0 && <span className="text-xs text-[var(--dc-ink-muted)]">({r.keptChunks} part{r.keptChunks === 1 ? "" : "s"} left as written)</span>}
                  </label>
                  <details className="mt-1"><summary className="cursor-pointer text-xs">Show new text</summary><p className="mt-1 whitespace-pre-wrap text-xs">{r.after.slice(0, 2000)}{r.after.length > 2000 ? "…" : ""}</p></details>
                </li>
              ))}
            </ul>
          </details>
          <div className="flex justify-end gap-2">
            <button type="button" className="rounded-md px-3 py-1.5 text-sm" onClick={onClose}>Discard</button>
            <button type="button" className="rounded-md bg-[var(--dc-ink)] px-3 py-1.5 text-sm font-semibold text-[var(--dc-panel-solid,#fff)]" onClick={() => void apply(phase.results)}>
              Apply to my story
            </button>
          </div>
        </div>
      )}

      {phase.kind === "applied" && (
        <div className="space-y-3" data-testid="pov-applied">
          <p className="text-sm">Done: {phase.chapters} chapter{phase.chapters === 1 ? "" : "s"} changed. A snapshot was saved first.</p>
          {(phase.follow.style || phase.follow.bible.length > 0) && (
            <fieldset className="space-y-1 text-sm">
              <legend className="font-medium">Suggested updates (your choice)</legend>
              {phase.follow.style && (
                <label className="flex gap-2"><input type="checkbox" checked={pickStyle} onChange={(e) => setPickStyle(e.target.checked)} />Update Match My Style from the new text</label>
              )}
              {phase.follow.bible.map((b) => (
                <label key={b.id} className="flex gap-2"><input type="checkbox" checked={pickBible.has(b.id)} onChange={(e) => {
                  const next = new Set(pickBible);
                  if (e.target.checked) next.add(b.id); else next.delete(b.id);
                  setPickBible(next);
                }} />{b.label}</label>
              ))}
            </fieldset>
          )}
          <div className="flex justify-between gap-2">
            <button type="button" className="rounded-md border px-3 py-1.5 text-sm" onClick={() => void undo(phase.groupId)}>Undo POV change</button>
            <button type="button" className="rounded-md bg-[var(--dc-ink)] px-3 py-1.5 text-sm font-semibold text-[var(--dc-panel-solid,#fff)]" onClick={() => {
              void applyFollowUps({
                style: pickStyle ? phase.follow.style : null,
                bible: phase.follow.bible.filter((b) => pickBible.has(b.id)),
              }).then(onClose);
            }}>
              Save and close
            </button>
          </div>
        </div>
      )}

      {phase.kind === "error" && (
        <div className="space-y-2">
          <p className="text-sm text-[var(--dc-danger-fg)]">{phase.message}</p>
          <button type="button" className="rounded-md border px-3 py-1.5 text-sm" onClick={() => setPhase({ kind: "setup" })}>Back</button>
        </div>
      )}
    </OverlayDialog>
  );
}

function isAbort(e: unknown): boolean {
  return e instanceof Error && (e.name === "AbortError" || /abort|cancel/i.test(e.message));
}
function msg(e: unknown): string {
  return e instanceof Error ? e.message : "Something went wrong.";
}
