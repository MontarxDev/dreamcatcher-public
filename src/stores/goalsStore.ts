import { create } from "zustand";
import { persist } from "zustand/middleware";
import { localDate, type GoalDay, type ProjectGoal } from "@/domain/goals/goals";

type PerProject = {
  goal?: ProjectGoal;
  day?: GoalDay;
  /** date → words written that day (net, never below 0). Kept 60 days. */
  history: Record<string, number>;
};

export type Sprint = { projectId: string; endsAt: number; startWords: number; minutes: number; finishedWords?: number };

type GoalsState = {
  byProject: Record<string, PerProject>;
  sprint: Sprint | null;
  setGoal: (projectId: string, goal: ProjectGoal | null) => void;
  /** Feed the current project total (called as the writer types). */
  observe: (projectId: string, totalWords: number, today?: string) => void;
  startSprint: (projectId: string, minutes: number, totalWords: number, now?: number) => void;
  finishSprint: (totalWords: number) => void;
  clearSprint: () => void;
};

const empty: PerProject = { history: {} };

export const useGoalsStore = create<GoalsState>()(
  persist(
    (set, get) => ({
      byProject: {},
      sprint: null,
      setGoal: (projectId, goal) =>
        set((s) => ({
          byProject: { ...s.byProject, [projectId]: { ...(s.byProject[projectId] ?? empty), goal: goal ?? undefined } },
        })),
      observe: (projectId, total, today = localDate()) => {
        const cur = get().byProject[projectId] ?? empty;
        const day = cur.day?.date === today ? cur.day : { date: today, startWords: total };
        const written = Math.max(0, total - day.startWords);
        if (cur.day === day && cur.history[today] === written) return;
        const history = { ...cur.history, [today]: written };
        const keys = Object.keys(history).sort();
        for (const k of keys.slice(0, Math.max(0, keys.length - 60))) delete history[k];
        set((s) => ({ byProject: { ...s.byProject, [projectId]: { ...cur, day, history } } }));
      },
      startSprint: (projectId, minutes, totalWords, now = Date.now()) =>
        set({ sprint: { projectId, minutes, startWords: totalWords, endsAt: now + minutes * 60_000 } }),
      finishSprint: (totalWords) => {
        const sp = get().sprint;
        if (sp && sp.finishedWords == null) set({ sprint: { ...sp, finishedWords: Math.max(0, totalWords - sp.startWords) } });
      },
      clearSprint: () => set({ sprint: null }),
    }),
    { name: "dreamcatcher.goals", partialize: (s) => ({ byProject: s.byProject }) },
  ),
);
