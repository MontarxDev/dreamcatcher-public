/**
 * Store-facing side of Change POV: pick chapters, build the slim Bible block,
 * apply staged results atomically (backup + snapshot group + one History
 * entry), and build PROPOSED follow-ups (Match My Style re-sample, Bible POV
 * fields) that the writer accepts or skips. Nothing here auto-applies Bible edits.
 */
import { htmlToProsePlain } from "@/domain/analyze/htmlToPlain";
import { backupBeforeRisky } from "@/domain/backup/client";
import type { StoryBibleData } from "@/domain/bible/types";
import { plainToHtml } from "@/domain/import/plainToHtml";
import { docsEligibleForAi } from "@/domain/projects/excludeFromAi";
import { snapshotChapters, writeChapterBodies, restoreSnapshots } from "@/domain/snapshots/restoreSnapshots";
import { snapshotGroup } from "@/domain/snapshots/chapterSnapshots";
import { buildProfileFromSamples } from "@/domain/style/fromSamples";
import { newStyleSample } from "@/domain/style/profile";
import type { StyleProfile } from "@/domain/style/profile";
import { useBibleStore } from "@/stores/bibleStore";
import { useHistoryStore } from "@/stores/historyStore";
import { useProjectStore } from "@/stores/projectStore";
import type { PovChapterInput, PovChapterResult } from "./convertPov";
import { POV_SHORT, type PovTarget } from "./povCore";

/** Manuscript chapters that may go to AI (trashed / excluded skipped), in order. */
export function povChapters(): PovChapterInput[] {
  const docs = docsEligibleForAi(useProjectStore.getState().documents).sort(
    (a, b) => a.sortOrder - b.sortOrder,
  );
  return docs
    .map((d) => ({ documentId: d.id, title: d.title, plain: htmlToProsePlain(d.body ?? "") }))
    .filter((c) => c.plain.trim());
}

export function defaultNarrator(data: StoryBibleData): string {
  const lead = data.characters.find((c) => c.role.trim() === "Protagonist") ?? data.characters[0];
  return lead?.name ?? "";
}

/** ≤300 words: genre + main cast one-liners. */
export function povBibleBlock(data: StoryBibleData, narrator: string): string {
  const lines: string[] = [];
  const g = [data.overview.genre, data.overview.subgenre].filter(Boolean).join(" / ");
  if (g) lines.push(`Genre: ${g}`);
  for (const c of data.characters.slice(0, 12)) {
    const bit = [c.role, c.species].filter(Boolean).join(", ");
    lines.push(`- ${c.name}${bit ? ` (${bit})` : ""}${c.name === narrator ? " — narrator" : ""}`);
  }
  const words = lines.join("\n").split(/\s+/);
  return words.slice(0, 300).join(" ");
}

function keepHeading(oldHtml: string, newPlain: string): string {
  const h = oldHtml.match(/^\s*<h1[^>]*>[\s\S]*?<\/h1>/i)?.[0] ?? "";
  return h + plainToHtml(newPlain);
}

export type AppliedPov = { groupId: string; chapters: number; historyId: string };

export async function applyPovResults(
  results: PovChapterResult[],
  target: PovTarget,
  narrator: string,
): Promise<AppliedPov> {
  const changed = results.filter((r) => r.after.trim() && r.after !== r.before);
  await backupBeforeRisky("pov");
  const label = `Change POV • ${POV_SHORT[target]}${narrator ? ` (${narrator})` : ""}`;
  const { groupId } = await snapshotChapters(changed.map((r) => r.documentId), "pov", label);
  const docs = useProjectStore.getState().documents;
  const patches = changed.map((r) => ({
    documentId: r.documentId,
    body: keepHeading(docs.find((d) => d.id === r.documentId)?.body ?? "", r.after),
  }));
  await writeChapterBodies(patches);
  const history = useHistoryStore.getState();
  const historyId = history.addPending({
    projectId: useProjectStore.getState().activeProjectId,
    tool: "change-pov",
    label,
    promptSummary: `Point of view changed in ${changed.length} chapter${changed.length === 1 ? "" : "s"}`,
  });
  history.completeCard(
    historyId,
    `Converted ${changed.length} chapter${changed.length === 1 ? "" : "s"} to ${POV_SHORT[target].toLowerCase()}` +
      `${narrator ? `, narrated by ${narrator}` : ""}. A snapshot of every chapter was saved first: use Undo POV change in the Change point of view panel (or Snapshots) to put it all back.`,
  );
  try {
    localStorage.setItem(lastGroupKey(), JSON.stringify({ groupId, label }));
  } catch {
    /* ignore */
  }
  return { groupId, chapters: changed.length, historyId };
}

const lastGroupKey = () => `dreamcatcher.povLastGroup.${useProjectStore.getState().activeProjectId ?? ""}`;

export function lastPovGroup(): { groupId: string; label: string } | null {
  try {
    const raw = localStorage.getItem(lastGroupKey());
    return raw ? (JSON.parse(raw) as { groupId: string; label: string }) : null;
  } catch {
    return null;
  }
}

/** One-step undo of a whole POV change. */
export async function undoPovChange(groupId: string): Promise<number> {
  const projectId = useProjectStore.getState().activeProjectId ?? "";
  const snaps = await snapshotGroup(projectId, groupId);
  const n = await restoreSnapshots(snaps);
  try {
    localStorage.removeItem(lastGroupKey());
  } catch {
    /* ignore */
  }
  return n;
}

export type BibleProposal = { id: string; label: string; apply: (d: StoryBibleData) => StoryBibleData };

export type PovFollowUps = { style: StyleProfile | null; bible: BibleProposal[] };

/** Re-sample Match My Style from the new text and propose Bible POV fields. */
export function povFollowUps(results: PovChapterResult[], target: PovTarget, narrator: string): PovFollowUps {
  const data = useBibleStore.getState().data;
  const withText = results.filter((r) => r.after.split(/\s+/).length >= 40);
  const picks =
    withText.length <= 3
      ? withText
      : [0, Math.floor(withText.length / 2), withText.length - 1].map((k) => withText[k]!);
  const style = picks.length
    ? buildProfileFromSamples(
        picks.map((r) => newStyleSample({ title: r.title, text: r.after, source: "chapter" })),
        null,
      )
    : null;
  const povText = `${POV_SHORT[target]}${narrator && target !== "third-omniscient" ? ` (${narrator})` : ""}`;
  const ids = new Set(results.map((r) => r.documentId));
  const bible: BibleProposal[] = [];
  const outline = data.plot.outlineChapters.filter((c) => !c.documentId || ids.has(c.documentId));
  if (outline.length) {
    bible.push({
      id: "outline-pov",
      label: `Set POV to “${povText}” on ${outline.length} outline chapter${outline.length === 1 ? "" : "s"}`,
      apply: (d) => ({
        ...d,
        plot: {
          ...d.plot,
          outlineChapters: d.plot.outlineChapters.map((c) =>
            !c.documentId || ids.has(c.documentId) ? { ...c, pov: povText } : c,
          ),
        },
      }),
    });
  }
  if (data.plot.scenes.length) {
    bible.push({
      id: "scene-pov",
      label: `Set POV to “${povText}” on ${data.plot.scenes.length} scene${data.plot.scenes.length === 1 ? "" : "s"}`,
      apply: (d) => ({ ...d, plot: { ...d.plot, scenes: d.plot.scenes.map((s) => ({ ...s, pov: povText })) } }),
    });
  }
  return { style, bible };
}

export async function applyFollowUps(opts: { style: StyleProfile | null; bible: BibleProposal[] }): Promise<void> {
  const store = useBibleStore.getState();
  let data = store.data;
  for (const p of opts.bible) data = p.apply(data);
  if (opts.style) data = { ...data, styleProfile: opts.style };
  store.setData(data);
  await useBibleStore.getState().persist();
}
