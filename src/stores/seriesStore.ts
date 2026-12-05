import { create } from "zustand";
import { persist } from "zustand/middleware";
import {
  createEmptySeries,
  migrateLegacyByProject,
  migrateSeriesCodex,
  migrateSeriesRecord,
  type SeriesCodex,
  type SeriesRecord,
  type SeriesTimelineEntry,
} from "@/domain/series/types";

type SeriesState = {
  seriesById: Record<string, SeriesRecord>;
  projectToSeriesId: Record<string, string>;

  getSeriesById: (seriesId: string | null | undefined) => SeriesRecord | null;
  getSeriesForProject: (
    projectId: string | null | undefined,
  ) => SeriesRecord | null;
  /** Display name for a project card (empty if ungrouped). */
  getSeriesNameForProject: (projectId: string | null | undefined) => string;
  listSeries: () => SeriesRecord[];

  createSeries: (name: string, firstProjectId?: string) => string;
  renameSeries: (seriesId: string, name: string) => void;
  deleteSeries: (seriesId: string) => void;

  /**
   * Assign project to series by name (find-or-create). Empty name removes
   * membership. Same name → same series entity (shared Codex).
   */
  setProjectSeriesByName: (projectId: string, seriesName: string) => void;
  addProjectToSeries: (seriesId: string, projectId: string) => void;
  removeProjectFromSeries: (projectId: string) => void;
  /** Reorder members (reading order for prior-book continuity). */
  setMemberOrder: (seriesId: string, memberProjectIds: string[]) => void;

  updateSeriesCodex: (
    seriesId: string,
    codex: SeriesCodex | ((prev: SeriesCodex) => SeriesCodex),
  ) => void;
  setInjectCodex: (seriesId: string, value: boolean) => void;
  setInjectPriorBooks: (seriesId: string, value: boolean) => void;
  setBookSynopsis: (
    seriesId: string,
    projectId: string,
    synopsis: string,
  ) => void;
  setTimeline: (seriesId: string, entries: SeriesTimelineEntry[]) => void;

  // —— Legacy Homepage API (name-badge era) ——
  /** @deprecated Prefer getSeriesNameForProject */
  getSeries: (projectId: string | null) => string;
  /** @deprecated Prefer setProjectSeriesByName */
  setSeries: (projectId: string, seriesName: string) => void;
  clearSeries: (projectId: string) => void;
};

function touch(series: SeriesRecord): SeriesRecord {
  return { ...series, updatedAt: new Date().toISOString() };
}

function findSeriesIdByName(
  seriesById: Record<string, SeriesRecord>,
  name: string,
): string | null {
  const key = name.trim().toLowerCase();
  if (!key) return null;
  for (const s of Object.values(seriesById)) {
    if (s.name.trim().toLowerCase() === key) return s.id;
  }
  return null;
}

function stripProject(
  state: Pick<SeriesState, "seriesById" | "projectToSeriesId">,
  projectId: string,
): Pick<SeriesState, "seriesById" | "projectToSeriesId"> {
  const seriesId = state.projectToSeriesId[projectId];
  if (!seriesId) {
    const projectToSeriesId = { ...state.projectToSeriesId };
    delete projectToSeriesId[projectId];
    return { seriesById: state.seriesById, projectToSeriesId };
  }

  const seriesById = { ...state.seriesById };
  const series = seriesById[seriesId];
  if (series) {
    const members = series.memberProjectIds.filter((id) => id !== projectId);
    if (members.length === 0) {
      delete seriesById[seriesId];
    } else {
      const bookSynopses = { ...series.bookSynopses };
      delete bookSynopses[projectId];
      seriesById[seriesId] = touch({
        ...series,
        memberProjectIds: members,
        bookSynopses,
      });
    }
  }
  const projectToSeriesId = { ...state.projectToSeriesId };
  delete projectToSeriesId[projectId];
  return { seriesById, projectToSeriesId };
}

export const useSeriesStore = create<SeriesState>()(
  persist(
    (set, get) => ({
      seriesById: {},
      projectToSeriesId: {},

      getSeriesById: (seriesId) =>
        seriesId ? (get().seriesById[seriesId] ?? null) : null,

      getSeriesForProject: (projectId) => {
        if (!projectId) return null;
        const sid = get().projectToSeriesId[projectId];
        return sid ? (get().seriesById[sid] ?? null) : null;
      },

      getSeriesNameForProject: (projectId) => {
        const s = get().getSeriesForProject(projectId);
        return s?.name ?? "";
      },

      listSeries: () =>
        Object.values(get().seriesById).sort((a, b) =>
          a.name.localeCompare(b.name),
        ),

      createSeries: (name, firstProjectId) => {
        const trimmed = name.trim();
        if (!trimmed) return "";
        const existing = findSeriesIdByName(get().seriesById, trimmed);
        if (existing) {
          if (firstProjectId) get().addProjectToSeries(existing, firstProjectId);
          return existing;
        }
        const series = createEmptySeries(trimmed, {
          memberProjectIds: firstProjectId ? [firstProjectId] : [],
        });
        set((s) => {
          const base = firstProjectId
            ? stripProject(s, firstProjectId)
            : { seriesById: s.seriesById, projectToSeriesId: s.projectToSeriesId };
          const seriesById = { ...base.seriesById, [series.id]: series };
          const projectToSeriesId = { ...base.projectToSeriesId };
          if (firstProjectId) {
            projectToSeriesId[firstProjectId] = series.id;
          }
          return { seriesById, projectToSeriesId };
        });
        return series.id;
      },

      renameSeries: (seriesId, name) => {
        const trimmed = name.trim();
        if (!trimmed) return;
        set((s) => {
          const cur = s.seriesById[seriesId];
          if (!cur) return s;
          return {
            seriesById: {
              ...s.seriesById,
              [seriesId]: touch({ ...cur, name: trimmed }),
            },
          };
        });
      },

      deleteSeries: (seriesId) => {
        set((s) => {
          const seriesById = { ...s.seriesById };
          const series = seriesById[seriesId];
          delete seriesById[seriesId];
          const projectToSeriesId = { ...s.projectToSeriesId };
          if (series) {
            for (const pid of series.memberProjectIds) {
              if (projectToSeriesId[pid] === seriesId) {
                delete projectToSeriesId[pid];
              }
            }
          }
          return { seriesById, projectToSeriesId };
        });
      },

      setProjectSeriesByName: (projectId, seriesName) => {
        const trimmed = seriesName.trim();
        if (!trimmed) {
          get().removeProjectFromSeries(projectId);
          return;
        }
        const existing = findSeriesIdByName(get().seriesById, trimmed);
        if (existing) {
          get().addProjectToSeries(existing, projectId);
          return;
        }
        get().createSeries(trimmed, projectId);
      },

      addProjectToSeries: (seriesId, projectId) => {
        if (!projectId || !seriesId) return;
        set((s) => {
          const series = s.seriesById[seriesId];
          if (!series) return s;
          // Leave previous series first
          const stripped = stripProject(s, projectId);
          const cur = stripped.seriesById[seriesId] ?? series;
          const members = cur.memberProjectIds.includes(projectId)
            ? cur.memberProjectIds
            : [...cur.memberProjectIds, projectId];
          return {
            seriesById: {
              ...stripped.seriesById,
              [seriesId]: touch({ ...cur, memberProjectIds: members }),
            },
            projectToSeriesId: {
              ...stripped.projectToSeriesId,
              [projectId]: seriesId,
            },
          };
        });
      },

      removeProjectFromSeries: (projectId) => {
        set((s) => stripProject(s, projectId));
      },

      setMemberOrder: (seriesId, memberProjectIds) => {
        set((s) => {
          const cur = s.seriesById[seriesId];
          if (!cur) return s;
          // Keep only known members; append any missing
          const setIds = new Set(memberProjectIds);
          const ordered = [
            ...memberProjectIds.filter((id) =>
              cur.memberProjectIds.includes(id),
            ),
            ...cur.memberProjectIds.filter((id) => !setIds.has(id)),
          ];
          return {
            seriesById: {
              ...s.seriesById,
              [seriesId]: touch({ ...cur, memberProjectIds: ordered }),
            },
          };
        });
      },

      updateSeriesCodex: (seriesId, codex) => {
        set((s) => {
          const cur = s.seriesById[seriesId];
          if (!cur) return s;
          const nextCodex =
            typeof codex === "function" ? codex(cur.codex) : codex;
          return {
            seriesById: {
              ...s.seriesById,
              [seriesId]: touch({
                ...cur,
                codex: migrateSeriesCodex(nextCodex),
              }),
            },
          };
        });
      },

      setInjectCodex: (seriesId, value) => {
        set((s) => {
          const cur = s.seriesById[seriesId];
          if (!cur) return s;
          return {
            seriesById: {
              ...s.seriesById,
              [seriesId]: touch({ ...cur, injectCodex: value }),
            },
          };
        });
      },

      setInjectPriorBooks: (seriesId, value) => {
        set((s) => {
          const cur = s.seriesById[seriesId];
          if (!cur) return s;
          return {
            seriesById: {
              ...s.seriesById,
              [seriesId]: touch({ ...cur, injectPriorBooks: value }),
            },
          };
        });
      },

      setBookSynopsis: (seriesId, projectId, synopsis) => {
        set((s) => {
          const cur = s.seriesById[seriesId];
          if (!cur) return s;
          return {
            seriesById: {
              ...s.seriesById,
              [seriesId]: touch({
                ...cur,
                bookSynopses: {
                  ...cur.bookSynopses,
                  [projectId]: synopsis,
                },
              }),
            },
          };
        });
      },

      setTimeline: (seriesId, entries) => {
        set((s) => {
          const cur = s.seriesById[seriesId];
          if (!cur) return s;
          return {
            seriesById: {
              ...s.seriesById,
              [seriesId]: touch({ ...cur, timeline: entries }),
            },
          };
        });
      },

      getSeries: (projectId) => get().getSeriesNameForProject(projectId),
      setSeries: (projectId, seriesName) =>
        get().setProjectSeriesByName(projectId, seriesName),
      clearSeries: (projectId) => get().removeProjectFromSeries(projectId),
    }),
    {
      name: "dreamcatcher.series",
      version: 2,
      migrate: (persisted, version) => {
        const raw = (persisted ?? {}) as Record<string, unknown>;

        // v1: { byProject: Record<string, string> }
        if (version < 2 || raw.byProject) {
          const byProject =
            raw.byProject && typeof raw.byProject === "object"
              ? (raw.byProject as Record<string, string>)
              : {};
          // If already has seriesById, prefer it
          if (raw.seriesById && typeof raw.seriesById === "object") {
            return normalizePersisted(raw);
          }
          const migrated = migrateLegacyByProject(byProject);
          return {
            seriesById: migrated.seriesById,
            projectToSeriesId: migrated.projectToSeriesId,
          };
        }
        return normalizePersisted(raw);
      },
    },
  ),
);

function normalizePersisted(raw: Record<string, unknown>): {
  seriesById: Record<string, SeriesRecord>;
  projectToSeriesId: Record<string, string>;
} {
  const seriesById: Record<string, SeriesRecord> = {};
  const rawSeries =
    raw.seriesById && typeof raw.seriesById === "object"
      ? (raw.seriesById as Record<string, unknown>)
      : {};
  for (const [id, rec] of Object.entries(rawSeries)) {
    const m = migrateSeriesRecord(rec, id);
    if (m) seriesById[m.id] = m;
  }

  const projectToSeriesId: Record<string, string> = {};
  const rawMap =
    raw.projectToSeriesId && typeof raw.projectToSeriesId === "object"
      ? (raw.projectToSeriesId as Record<string, string>)
      : {};
  for (const [pid, sid] of Object.entries(rawMap)) {
    if (typeof sid === "string" && seriesById[sid]) {
      projectToSeriesId[pid] = sid;
    }
  }
  // Rebuild map from members if empty
  if (Object.keys(projectToSeriesId).length === 0) {
    for (const s of Object.values(seriesById)) {
      for (const pid of s.memberProjectIds) {
        projectToSeriesId[pid] = s.id;
      }
    }
  }

  return { seriesById, projectToSeriesId };
}
