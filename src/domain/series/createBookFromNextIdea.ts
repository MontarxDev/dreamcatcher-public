/**
 * Create an empty project from a next-book idea and attach it to the series.
 * Does not run smart import / Analyze.
 */

import { projectsApi } from "@/domain/projects/api";
import type { Project } from "@/domain/projects/types";
import type { SeriesNextBookIdea } from "@/domain/series/runSeriesNextBookBrainstorm";
import { useProjectStore } from "@/stores/projectStore";
import { useSeriesStore } from "@/stores/seriesStore";

export function sanitizeBookTitle(title: string): string {
  const t = title.trim();
  return t || "Untitled book";
}

export type CreateBookFromNextIdeaDeps = {
  createProject: (name: string) => Promise<Pick<Project, "id" | "name">>;
  addProjectToSeries: (seriesId: string, projectId: string) => void;
  setBookSynopsis: (
    seriesId: string,
    projectId: string,
    synopsis: string,
  ) => void;
};

/**
 * Default create: new project via API, prepend to homepage list **without**
 * switching the active project (keeps user on Series surface).
 */
async function defaultCreateProject(
  name: string,
): Promise<Pick<Project, "id" | "name">> {
  const project = await projectsApi.createProject(name);
  useProjectStore.setState((state) => ({
    projects: [project, ...state.projects.filter((p) => p.id !== project.id)],
  }));
  return project;
}

function defaultDeps(): CreateBookFromNextIdeaDeps {
  return {
    createProject: defaultCreateProject,
    addProjectToSeries: (seriesId, projectId) =>
      useSeriesStore.getState().addProjectToSeries(seriesId, projectId),
    setBookSynopsis: (seriesId, projectId, synopsis) =>
      useSeriesStore.getState().setBookSynopsis(seriesId, projectId, synopsis),
  };
}

export async function createBookFromNextIdea(
  args: { seriesId: string; idea: SeriesNextBookIdea },
  deps?: Partial<CreateBookFromNextIdeaDeps>,
): Promise<{ projectId: string }> {
  const d: CreateBookFromNextIdeaDeps = { ...defaultDeps(), ...deps };
  const title = sanitizeBookTitle(args.idea.title);
  const project = await d.createProject(title);
  d.addProjectToSeries(args.seriesId, project.id);
  d.setBookSynopsis(args.seriesId, project.id, args.idea.premise.trim());
  return { projectId: project.id };
}
