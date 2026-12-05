/** @vitest-environment happy-dom */
import { afterEach, describe, expect, it } from "vitest";
import { projectsApi } from "@/domain/projects/api";
import {
  registerBibleFlush,
  registerManuscriptFlush,
} from "@/lib/flushPendingSaves";
import { useProjectStore } from "@/stores/projectStore";

afterEach(() => {
  registerManuscriptFlush(null);
});

describe("openProject / createProject flush pending saves first (M6)", () => {
  it("flushes while the previous project is still active", async () => {
    const a = await projectsApi.createProject("A");
    const b = await projectsApi.createProject("B");
    useProjectStore.setState({ activeProjectId: a.id, projects: [a, b] });
    const seen: (string | null)[] = [];
    registerManuscriptFlush(async () => {
      seen.push(useProjectStore.getState().activeProjectId);
    });
    const bibleSeen: (string | null)[] = [];
    registerBibleFlush(async () => {
      bibleSeen.push(useProjectStore.getState().activeProjectId);
    });
    await useProjectStore.getState().openProject(b.id);
    expect(seen).toEqual([a.id]);
    expect(bibleSeen).toEqual([a.id]);
    expect(useProjectStore.getState().activeProjectId).toBe(b.id);

    await useProjectStore.getState().createProject("C");
    expect(seen).toEqual([a.id, b.id]);
    registerBibleFlush(null);
  });
});
