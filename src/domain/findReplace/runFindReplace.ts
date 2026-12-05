/**
 * Apply selected Find & Replace patches into project + bible stores.
 * Never touches secrets. Skips soft-deleted docs (collector already filters).
 */

import { flushPendingManuscriptSave } from "@/lib/flushPendingSaves";
import { resolveFindAliasExpansion } from "@/domain/findReplace/aliasExpansion";
import type { StoryBibleData } from "@/domain/bible/types";
import {
  applyBibleMatchesCounted,
  applyDocumentMatches,
  collectBibleMatches,
  collectDocumentMatches,
  matchTextFullyMatchesFind,
  type FindMatch,
  type FindReplaceOptions,
} from "@/domain/findReplace/findReplace";
import { getEditorForDocument } from "@/lib/editorRegistry";
import { applyHtmlAsEditorEdit } from "@/lib/applyHtmlToEditor";
import { bodyToEditorHtml } from "@/lib/wordCount";
import { useBibleStore } from "@/stores/bibleStore";
import { useProjectStore } from "@/stores/projectStore";

export type SearchProjectResult = {
  matches: FindMatch[];
  documentCount: number;
  bibleCount: number;
  /** Alias names the search expanded to (empty when not expanded). */
  aliasTerms: string[];
};

export function searchActiveProject(options: {
  query: string;
  caseSensitive: boolean;
  wholeWord: boolean;
  useRegex?: boolean;
  includeBible: boolean;
  includeTitles?: boolean;
  /** Also find the other names of the Bible entry the query names. */
  includeAliases?: boolean;
}): SearchProjectResult {
  const project = useProjectStore.getState();
  const bible = useBibleStore.getState();
  const docs = project.documents.filter((d) => !d.deletedAt);
  const aliasTerms = options.includeAliases
    ? (resolveFindAliasExpansion({
        query: options.query,
        useRegex: options.useRegex ?? false,
        activeProjectId: project.activeProjectId,
        bibleProjectId: bible.projectId,
        bible: bible.data,
      })?.extraTerms ?? [])
    : [];
  const findOpts: FindReplaceOptions & { includeTitles?: boolean } = {
    query: options.query,
    caseSensitive: options.caseSensitive,
    wholeWord: options.wholeWord,
    useRegex: options.useRegex ?? false,
    includeTitles: options.includeTitles ?? true,
    ...(aliasTerms.length ? { aliasTerms } : {}),
  };

  const docMatches = collectDocumentMatches(
    docs.map((d) => ({
      id: d.id,
      title: d.title,
      body: d.body,
      kind: d.kind,
      deletedAt: d.deletedAt,
    })),
    findOpts,
  );

  let bibleMatches: FindMatch[] = [];
  if (options.includeBible) {
    if (bible.projectId && bible.projectId === project.activeProjectId) {
      bibleMatches = collectBibleMatches(bible.data, findOpts);
    }
  }

  return {
    matches: [...docMatches, ...bibleMatches],
    documentCount: docMatches.length,
    bibleCount: bibleMatches.length,
    aliasTerms,
  };
}

export type ApplyFindReplaceResult = {
  documentsPatched: number;
  bibleFieldsTouched: boolean;
  appliedCount: number;
};

export type ApplyFindReplaceOptions = {
  query: string;
  caseSensitive: boolean;
  wholeWord: boolean;
  useRegex?: boolean;
  /** Alias names the search used (from {@link SearchProjectResult.aliasTerms}). */
  aliasTerms?: readonly string[];
};

/**
 * Apply selected matches. Updates document store + optional live editor body;
 * merges Bible carefully via setData (debounced persist).
 * Pass find options so regex replacements can expand `$1` / `$&` per match.
 */
export async function applySelectedFindReplace(
  matches: FindMatch[],
  replacement: string,
  findOptions?: ApplyFindReplaceOptions,
): Promise<ApplyFindReplaceResult> {
  const selected = matches.filter((m) => m.selected);
  if (selected.length === 0) {
    return { documentsPatched: 0, bibleFieldsTouched: false, appliedCount: 0 };
  }

  const expand =
    findOptions != null
      ? {
          query: findOptions.query,
          caseSensitive: findOptions.caseSensitive,
          wholeWord: findOptions.wholeWord,
          useRegex: findOptions.useRegex ?? false,
          ...(findOptions.aliasTerms?.length
            ? { aliasTerms: findOptions.aliasTerms }
            : {}),
        }
      : undefined;

  // Drop hits that no longer fully match current find criteria (stale after
  // query/options change). Prevents $n re-expand against old matchText
  // (e.g. Alice → [A]lice when query shortened to "A").
  const applicable =
    expand != null
      ? selected.filter((m) =>
          matchTextFullyMatchesFind(m.match.matchText, expand),
        )
      : selected;
  if (applicable.length === 0) {
    return { documentsPatched: 0, bibleFieldsTouched: false, appliedCount: 0 };
  }

  // Save any unsaved editor edit first so the store bodies (which the match
  // offsets refer to) hold the newest text.
  await flushPendingManuscriptSave();

  // From here to the editor dispatch there is no await, so no keystroke can
  // land between reading the bodies and patching the open chapter.
  const project = useProjectStore.getState();
  const activeId = project.activeDocumentId;
  const docs = project.documents.filter((d) => !d.deletedAt);
  const patches = applyDocumentMatches(
    docs.map((d) => ({
      id: d.id,
      title: d.title,
      body: d.body,
      kind: d.kind,
      deletedAt: d.deletedAt,
    })),
    applicable,
    replacement,
    expand,
  );

  // Open chapter: apply as an editor transaction (R4). The editor's own
  // autosave persists it, and typing before/after composes with it instead
  // of racing a separate DB write that could undo it. Only into an editor
  // that really shows that chapter (during a chapter switch the previous
  // chapter's editor is still registered — I6); otherwise the store path.
  const editor = activeId ? getEditorForDocument(activeId) : null;
  const openPatch = editor
    ? patches.find((p) => p.documentId === activeId && p.body !== undefined)
    : undefined;
  if (openPatch && editor) {
    applyHtmlAsEditorEdit(editor, bodyToEditorHtml(openPatch.body!));
  }
  let appliedCount = patches.reduce((n, p) => n + (p.applied ?? 0), 0);

  for (const patch of patches) {
    if (patch.title !== undefined) {
      await project.renameDocument(patch.documentId, patch.title);
    }
    if (patch.body !== undefined && patch !== openPatch) {
      // Not open in the editor: nothing can type into it concurrently.
      project.setDocumentBodyLocal(patch.documentId, patch.body);
      await project.persistDocumentBody(patch.documentId, patch.body);
    }
  }
  // Save the open chapter's replacement now (through the editor's flush).
  if (openPatch) await flushPendingManuscriptSave();
  const documentsPatched = patches.length;

  let bibleFieldsTouched = false;
  const bibleSelected = applicable.filter((m) => m.source.kind === "bible");
  if (bibleSelected.length > 0) {
    const bible = useBibleStore.getState();
    if (bible.projectId) {
      const next = applyBibleMatchesCounted(
        bible.data as StoryBibleData,
        bibleSelected,
        replacement,
        expand,
      );
      appliedCount += next.applied;
      if (next.applied > 0) {
        bible.setData(next.data);
        await bible.persist();
        bibleFieldsTouched = true;
      }
    }
  }

  // Only replacements really made (stale matches are skipped — M5).
  return {
    documentsPatched,
    bibleFieldsTouched,
    appliedCount,
  };
}
