import { useEffect, useMemo, useRef, useState } from "react";
import { CalmCount } from "@/components/shell/CalmCount";
import { dailyTarget, formatClock, localDate, streak } from "@/domain/goals/goals";
import { countWords } from "@/lib/wordCount";
import { useGoalsStore } from "@/stores/goalsStore";
import { useProjectStore } from "@/stores/projectStore";
import { toast } from "@/stores/toastStore";

/** Whole-manuscript words: live count for the open chapter, stored bodies for the rest. */
export function useProjectTotalWords(): number {
  const docs = useProjectStore((s) => s.documents);
  const unsaved = useProjectStore((s) => s.unsavedBodies);
  const activeId = useProjectStore((s) => s.activeDocumentId);
  const live = useProjectStore((s) => s.liveWordCount);
  const others = useMemo(
    () =>
      docs
        .filter((d) => d.kind === "document" && !d.deletedAt && d.id !== activeId)
        .reduce((n, d) => n + countWords(unsaved[d.id] ?? d.body ?? ""), 0),
    [docs, unsaved, activeId],
  );
  return others + (activeId ? live : 0);
}

function useNow(active: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    setNow(Date.now());
    const t = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(t);
  }, [active]);
  return now;
}

/**
 * Word count in the top bar. Click it for goals and a sprint timer. Nothing
 * extra shows until a goal is set or a sprint runs (calm by default).
 */
export function GoalsControl({ liveWordCount }: { liveWordCount: number }) {
  const projectId = useProjectStore((s) => s.activeProjectId);
  const total = useProjectTotalWords();
  const per = useGoalsStore((s) => (projectId ? s.byProject[projectId] : undefined));
  const sprint = useGoalsStore((s) => (s.sprint && s.sprint.projectId === projectId ? s.sprint : null));
  const [open, setOpen] = useState(false);
  const now = useNow(Boolean(sprint && sprint.finishedWords == null));
  const today = localDate();
  const wrap = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (projectId) useGoalsStore.getState().observe(projectId, total, today);
  }, [projectId, total, today]);

  const sprintLeft = sprint ? Math.min(sprint.minutes * 60_000, sprint.endsAt - now) : 0;
  useEffect(() => {
    if (sprint && sprint.finishedWords == null && sprintLeft <= 0) {
      useGoalsStore.getState().finishSprint(total);
      const n = Math.max(0, total - sprint.startWords);
      toast(`Sprint done: ${n.toLocaleString("en-US")} words in ${sprint.minutes} minutes.`, "success");
    }
  }, [sprint, sprintLeft, total]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const goal = per?.goal;
  const startToday = per?.day?.date === today ? per.day.startWords : total;
  const writtenToday = Math.max(0, total - startToday);
  const target = goal ? dailyTarget(goal, startToday, today) : null;
  const run = goal?.showStreak ? streak(per?.history ?? {}, today) : 0;

  return (
    <span ref={wrap} className="relative">
      <button
        type="button"
        className="dc-nums rounded px-1 hover:bg-[var(--dc-hover-fill)]"
        data-testid="word-count"
        aria-haspopup="dialog"
        aria-expanded={open}
        title="Goals and sprint timer"
        onClick={() => setOpen((v) => !v)}
      >
        Words: <CalmCount value={liveWordCount} />
        {goal && target != null && (
          <span className="ml-1 text-[var(--dc-ink-muted)]" data-testid="goal-today">
            · {writtenToday.toLocaleString("en-US")}/{target.toLocaleString("en-US")} today
          </span>
        )}
        {sprint && sprint.finishedWords == null && (
          <span className="ml-1" data-testid="sprint-clock">· {formatClock(sprintLeft)}</span>
        )}
      </button>
      {open && projectId && (
        <GoalsPopover
          projectId={projectId}
          total={total}
          writtenToday={writtenToday}
          target={target}
          streakDays={run}
          sprintLeft={sprint && sprint.finishedWords == null ? sprintLeft : null}
          sprintWords={sprint ? Math.max(0, total - sprint.startWords) : 0}
        />
      )}
    </span>
  );
}

function GoalsPopover(p: {
  projectId: string;
  total: number;
  writtenToday: number;
  target: number | null;
  streakDays: number;
  sprintLeft: number | null;
  sprintWords: number;
}) {
  const goal = useGoalsStore((s) => s.byProject[p.projectId]?.goal);
  const [words, setWords] = useState(goal ? String(goal.targetWords) : "");
  const [deadline, setDeadline] = useState(goal?.deadline ?? "");
  const [showStreak, setShowStreak] = useState(goal?.showStreak ?? false);
  const store = useGoalsStore.getState();
  const pct = goal ? Math.min(100, Math.round((p.total / Math.max(1, goal.targetWords)) * 100)) : 0;

  return (
    <div role="dialog" aria-label="Goals and sprint" className="absolute right-0 top-full z-[var(--dc-z-overlay)] mt-1 w-72 space-y-3 rounded-xl border border-[var(--dc-border)] bg-[var(--dc-panel-solid,#fff)] p-3 text-left text-sm shadow-xl">
      <p className="text-xs text-[var(--dc-ink-muted)]">
        Whole story: {p.total.toLocaleString("en-US")} words · today {p.writtenToday.toLocaleString("en-US")}
      </p>
      {goal && (
        <div>
          <div className="h-1.5 rounded bg-[var(--dc-border)]"><div className="h-1.5 rounded bg-[var(--dc-accent,#6b4fd8)]" style={{ width: `${pct}%` }} /></div>
          <p className="mt-1 text-xs" data-testid="goal-summary">
            {pct}% of {goal.targetWords.toLocaleString("en-US")}
            {p.target != null ? ` · about ${p.target.toLocaleString("en-US")} words a day to finish by ${goal.deadline}` : ""}
            {goal.showStreak && p.streakDays > 0 ? ` · ${p.streakDays}-day streak` : ""}
          </p>
        </div>
      )}
      <fieldset className="space-y-2">
        <legend className="font-medium">Goal</legend>
        <label className="block text-xs">Story length goal (words)
          <input aria-label="Goal words" inputMode="numeric" className="mt-0.5 w-full rounded border p-1" value={words} onChange={(e) => setWords(e.target.value.replace(/[^\d]/g, ""))} placeholder="e.g. 80000" />
        </label>
        <label className="block text-xs">Deadline (optional)
          <input aria-label="Deadline" type="date" className="mt-0.5 w-full rounded border p-1" value={deadline} onChange={(e) => setDeadline(e.target.value)} />
        </label>
        <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={showStreak} onChange={(e) => setShowStreak(e.target.checked)} />Show my writing streak</label>
        <div className="flex gap-2">
          <button type="button" className="rounded bg-[var(--dc-ink)] px-2 py-1 text-xs font-semibold text-[var(--dc-panel-solid,#fff)]" disabled={!Number(words)} onClick={() => store.setGoal(p.projectId, { targetWords: Number(words), deadline: deadline || undefined, showStreak })}>
            Save goal
          </button>
          {goal && (
            <button type="button" className="rounded px-2 py-1 text-xs" onClick={() => { store.setGoal(p.projectId, null); setWords(""); setDeadline(""); }}>
              Remove goal
            </button>
          )}
        </div>
      </fieldset>
      <fieldset className="space-y-2">
        <legend className="font-medium">Sprint</legend>
        {p.sprintLeft != null ? (
          <div className="flex items-center justify-between">
            <span data-testid="sprint-status">{formatClock(p.sprintLeft)} left · {p.sprintWords.toLocaleString("en-US")} words</span>
            <button type="button" className="rounded px-2 py-1 text-xs" onClick={() => store.clearSprint()}>Stop</button>
          </div>
        ) : (
          <div className="flex gap-2">
            {[15, 25, 45].map((m) => (
              <button key={m} type="button" className="rounded border px-2 py-1 text-xs" onClick={() => store.startSprint(p.projectId, m, p.total)}>
                {m} min
              </button>
            ))}
          </div>
        )}
      </fieldset>
    </div>
  );
}
