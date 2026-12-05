import { useEffect, useMemo, useRef } from "react";
import { X } from "lucide-react";
import {
  countSelected,
  expandReplacement,
  isValidFindPattern,
  matchLocationLabel,
  setAllMatchesSelected,
  setMatchSelected,
} from "@/domain/findReplace/findReplace";
import { resolveFindAliasExpansion } from "@/domain/findReplace/aliasExpansion";
import {
  applySelectedFindReplace,
  searchActiveProject,
} from "@/domain/findReplace/runFindReplace";
import { Button } from "@/components/ui/button";
import { OverlayDialog, useOverlayPresence } from "@/components/ui/OverlayDialog";
import { cn } from "@/lib/utils";
import {
  findReplaceResultsAreFresh,
  useFindReplaceStore,
} from "@/stores/findReplaceStore";
import { useBibleStore } from "@/stores/bibleStore";
import { useProjectStore } from "@/stores/projectStore";
import { toast } from "@/stores/toastStore";

/** Host: skip heavy body when closed. */
export function FindReplaceModal() {
  const open = useFindReplaceStore((s) => s.open);
  const presence = useOverlayPresence(open);
  if (!presence.mounted) return null;
  return <FindReplaceModalBody open={open} onExited={presence.onExited} />;
}

function FindReplaceModalBody({
  open,
  onExited,
}: {
  open: boolean;
  onExited: () => void;
}) {
  const closeModal = useFindReplaceStore((s) => s.closeModal);
  const query = useFindReplaceStore((s) => s.query);
  const replacement = useFindReplaceStore((s) => s.replacement);
  const caseSensitive = useFindReplaceStore((s) => s.caseSensitive);
  const wholeWord = useFindReplaceStore((s) => s.wholeWord);
  const useRegex = useFindReplaceStore((s) => s.useRegex);
  const includeBible = useFindReplaceStore((s) => s.includeBible);
  const includeTitles = useFindReplaceStore((s) => s.includeTitles);
  const includeAliases = useFindReplaceStore((s) => s.includeAliases);
  const resultsAliasTerms = useFindReplaceStore((s) => s.resultsAliasTerms);
  const matches = useFindReplaceStore((s) => s.matches);
  const searched = useFindReplaceStore((s) => s.searched);
  const resultsCriteria = useFindReplaceStore((s) => s.resultsCriteria);
  const busy = useFindReplaceStore((s) => s.busy);
  const setQuery = useFindReplaceStore((s) => s.setQuery);
  const setReplacement = useFindReplaceStore((s) => s.setReplacement);
  const setCaseSensitive = useFindReplaceStore((s) => s.setCaseSensitive);
  const setWholeWord = useFindReplaceStore((s) => s.setWholeWord);
  const setUseRegex = useFindReplaceStore((s) => s.setUseRegex);
  const setIncludeBible = useFindReplaceStore((s) => s.setIncludeBible);
  const setIncludeTitles = useFindReplaceStore((s) => s.setIncludeTitles);
  const setIncludeAliases = useFindReplaceStore((s) => s.setIncludeAliases);
  const setMatches = useFindReplaceStore((s) => s.setMatches);
  const setSearchResults = useFindReplaceStore((s) => s.setSearchResults);
  const setBusy = useFindReplaceStore((s) => s.setBusy);

  const activeProjectId = useProjectStore((s) => s.activeProjectId);
  const bibleProjectId = useBibleStore((s) => s.projectId);
  const bibleData = useBibleStore((s) => s.data);
  const findRef = useRef<HTMLInputElement>(null);
  const replaceRef = useRef<HTMLInputElement>(null);
  const focusField = useFindReplaceStore((s) => s.focusField);
  const focusTick = useFindReplaceStore((s) => s.focusTick);

  // Focus on open and whenever Ctrl+F / Ctrl+H is pressed again with the dialog up.
  useEffect(() => {
    const t = window.setTimeout(() => {
      const el = focusField === "replace" ? replaceRef.current : findRef.current;
      el?.focus();
      el?.select();
    }, 20);
    return () => window.clearTimeout(t);
  }, [focusField, focusTick]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        closeModal();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [closeModal]);

  const selectedCount = useMemo(() => countSelected(matches), [matches]);

  // Query is exactly a Bible character/location name or alias → offer its
  // other names ("Also match aliases (N)").
  const aliasExpansion = useMemo(
    () =>
      resolveFindAliasExpansion({
        query,
        useRegex,
        activeProjectId,
        bibleProjectId,
        bible: bibleData,
      }),
    [query, useRegex, activeProjectId, bibleProjectId, bibleData],
  );

  const resultsFresh = useMemo(
    () =>
      findReplaceResultsAreFresh({
        searched,
        matches,
        resultsCriteria,
        query,
        caseSensitive,
        wholeWord,
        useRegex,
        includeBible,
        includeTitles,
        includeAliases,
      }),
    [
      searched,
      matches,
      resultsCriteria,
      query,
      caseSensitive,
      wholeWord,
      useRegex,
      includeBible,
      includeTitles,
      includeAliases,
    ],
  );

  const expandOpts = useMemo(
    () => ({
      query: query.trim(),
      caseSensitive,
      wholeWord,
      useRegex,
      aliasTerms: resultsAliasTerms,
    }),
    [query, caseSensitive, wholeWord, useRegex, resultsAliasTerms],
  );

  const runSearch = () => {
    if (!activeProjectId) {
      toast("Open a project first", "error");
      return;
    }
    const q = query.trim();
    if (!q) {
      toast(useRegex ? "Enter a regular expression" : "Enter text to find", "error");
      return;
    }
    if (
      !isValidFindPattern(q, {
        caseSensitive,
        wholeWord,
        useRegex,
      })
    ) {
      toast("Invalid regular expression", "error");
      return;
    }
    const result = searchActiveProject({
      query: q,
      caseSensitive,
      wholeWord,
      useRegex,
      includeBible,
      includeTitles,
      includeAliases,
    });
    setSearchResults(result.matches, result.aliasTerms);
    if (result.matches.length === 0) {
      toast("No matches in project", "info");
    }
  };

  const onApply = async () => {
    if (!activeProjectId) {
      toast("Open a project first", "error");
      return;
    }
    // Results cleared / fingerprint invalidated when query/options change.
    if (!resultsFresh) {
      toast("Run Find all before replacing", "error");
      return;
    }
    if (selectedCount === 0) {
      toast("Select at least one match to replace", "error");
      return;
    }
    const q = query.trim();
    if (
      useRegex &&
      !isValidFindPattern(q, { caseSensitive, wholeWord, useRegex })
    ) {
      toast("Invalid regular expression", "error");
      return;
    }
    setBusy(true);
    try {
      const result = await applySelectedFindReplace(matches, replacement, {
        query: q,
        caseSensitive,
        wholeWord,
        useRegex,
        aliasTerms: resultsAliasTerms,
      });
      if (result.appliedCount === 0) {
        toast(
          "No replacements applied — criteria may have changed; run Find all again",
          "error",
        );
        return;
      }
      const parts: string[] = [];
      if (result.documentsPatched > 0) {
        parts.push(
          `${result.documentsPatched} document${result.documentsPatched === 1 ? "" : "s"}`,
        );
      }
      if (result.bibleFieldsTouched) parts.push("Story Bible");
      toast(
        parts.length
          ? `Replaced ${result.appliedCount} match${result.appliedCount === 1 ? "" : "es"} in ${parts.join(" · ")}`
          : `Applied ${result.appliedCount} replacement${result.appliedCount === 1 ? "" : "s"}`,
        "success",
      );
      // Refresh preview from post-apply state (re-stamp criteria fingerprint)
      const refreshed = searchActiveProject({
        query: q,
        caseSensitive,
        wholeWord,
        useRegex,
        includeBible,
        includeTitles,
        includeAliases,
      });
      setSearchResults(refreshed.matches, refreshed.aliasTerms);
    } catch (err) {
      toast(
        err instanceof Error ? err.message : "Replace failed",
        "error",
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <OverlayDialog
      open={open}
      onClose={closeModal}
      onExited={onExited}
      titleId="dc-find-replace-title"
      zClass="z-[var(--dc-z-overlay)]"
      panelClassName="flex h-[min(90vh,40rem)] w-[min(96vw,42rem)] flex-col rounded-2xl border border-[var(--dc-border)] bg-[var(--dc-panel-solid,#fff)] shadow-xl"
    >
        <div className="flex shrink-0 items-center justify-between border-b border-[var(--dc-border)] px-4 py-3">
          <div>
            <h2
              id="dc-find-replace-title"
              className="dc-serif text-xl text-[var(--dc-ink)]"
            >
              Find &amp; Replace
            </h2>
            <p className="text-xs text-[var(--dc-ink-muted)]">
              Project-wide · preview before apply · no silent mass replace
              {useRegex ? " · regex" : ""}
            </p>
          </div>
          <button
            type="button"
            className="dc-icon-btn-sm opacity-60 hover:opacity-100"
            onClick={closeModal}
            aria-label="Close"
          >
            <X className="size-5" />
          </button>
        </div>

        <div className="shrink-0 space-y-3 border-b border-[var(--dc-border)] px-4 py-3">
          {!activeProjectId && (
            <p className="rounded-lg bg-[var(--dc-warn-bg)] px-3 py-2 text-xs text-[var(--dc-warn-fg)]">
              Open a project to search documents and Story Bible fields.
            </p>
          )}
          <label className="block text-sm">
            <span className="mb-1 block font-medium">
              Find{useRegex ? " (regex)" : ""}
            </span>
            <input
              ref={findRef}
              className="w-full rounded-lg border border-[var(--dc-border)] bg-transparent px-3 py-2 font-mono text-sm outline-none focus:border-[var(--dc-accent)]"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  runSearch();
                }
              }}
              placeholder={useRegex ? "Regular expression…" : "Text to find…"}
              spellCheck={!useRegex}
              disabled={busy}
              aria-invalid={
                useRegex &&
                query.trim().length > 0 &&
                !isValidFindPattern(query.trim(), {
                  caseSensitive,
                  wholeWord,
                  useRegex,
                })
              }
            />
          </label>
          <label className="block text-sm">
            <span className="mb-1 block font-medium">
              Replace with{useRegex ? " ($1, $& ok)" : ""}
            </span>
            <input
              ref={replaceRef}
              className="w-full rounded-lg border border-[var(--dc-border)] bg-transparent px-3 py-2 font-mono text-sm outline-none focus:border-[var(--dc-accent)]"
              value={replacement}
              onChange={(e) => setReplacement(e.target.value)}
              placeholder={
                useRegex
                  ? "Replacement ($1 = group 1, may be empty)"
                  : "Replacement (may be empty)"
              }
              disabled={busy}
            />
          </label>
          <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs text-[var(--dc-ink)]">
            <label className="inline-flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={useRegex}
                onChange={(e) => setUseRegex(e.target.checked)}
                disabled={busy}
              />
              Regex
            </label>
            <label className="inline-flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={caseSensitive}
                onChange={(e) => setCaseSensitive(e.target.checked)}
                disabled={busy}
              />
              Case sensitive
            </label>
            <label className="inline-flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={wholeWord}
                onChange={(e) => setWholeWord(e.target.checked)}
                disabled={busy}
              />
              Whole word
            </label>
            <label className="inline-flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={includeTitles}
                onChange={(e) => setIncludeTitles(e.target.checked)}
                disabled={busy}
              />
              Document titles
            </label>
            <label className="inline-flex items-center gap-1.5">
              <input
                type="checkbox"
                checked={includeBible}
                onChange={(e) => setIncludeBible(e.target.checked)}
                disabled={busy}
              />
              Story Bible fields
            </label>
          </div>
          {aliasExpansion && (
            <div className="flex min-w-0 items-center gap-2 text-xs text-[var(--dc-ink)]">
              <label
                className="inline-flex shrink-0 items-center gap-1.5"
                title={`Also find ${aliasExpansion.extraTerms.join(", ")} (whole names)`}
              >
                <input
                  type="checkbox"
                  checked={includeAliases}
                  onChange={(e) => setIncludeAliases(e.target.checked)}
                  disabled={busy}
                />
                Also match aliases ({aliasExpansion.extraTerms.length})
              </label>
              <span className="min-w-0 truncate text-[var(--dc-ink-muted)]">
                {aliasExpansion.entity === "location" ? "Location" : "Character"}
                {" · "}
                {aliasExpansion.extraTerms.join(", ")}
              </span>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={runSearch}
              disabled={busy || !activeProjectId}
            >
              Find all
            </Button>
            <Button
              type="button"
              onClick={() => void onApply()}
              disabled={
                busy ||
                !activeProjectId ||
                !resultsFresh ||
                selectedCount === 0
              }
            >
              {busy
                ? "Applying…"
                : `Replace selected${selectedCount ? ` (${selectedCount})` : ""}`}
            </Button>
            {searched && (
              <span className="text-xs text-[var(--dc-ink-muted)]">
                {matches.length} match{matches.length === 1 ? "" : "es"}
                {selectedCount !== matches.length
                  ? ` · ${selectedCount} selected`
                  : ""}
              </span>
            )}
          </div>
        </div>

        <div className="flex min-h-0 flex-1 flex-col">
          {searched && matches.length > 0 && (
            <div className="flex shrink-0 items-center gap-2 border-b border-[var(--dc-border)] px-4 py-2 text-xs">
              <button
                type="button"
                className="text-[var(--dc-accent-text)] underline-offset-2 hover:underline"
                onClick={() => setMatches(setAllMatchesSelected(matches, true))}
                disabled={busy}
              >
                Select all
              </button>
              <span className="text-[var(--dc-ink-muted)]">·</span>
              <button
                type="button"
                className="text-[var(--dc-accent-text)] underline-offset-2 hover:underline"
                onClick={() =>
                  setMatches(setAllMatchesSelected(matches, false))
                }
                disabled={busy}
              >
                Select none
              </button>
            </div>
          )}
          <ul className="min-h-0 flex-1 overflow-y-auto p-2">
            {!searched && (
              <li className="px-3 py-10 text-center text-sm text-[var(--dc-ink-muted)]">
                Enter a search term and click Find all. Soft-deleted items and
                secrets are never touched.
              </li>
            )}
            {searched && matches.length === 0 && (
              <li className="px-3 py-10 text-center text-sm text-[var(--dc-ink-muted)]">
                No matches. Try different options or include Story Bible fields.
              </li>
            )}
            {searched &&
              matches.map((m) => {
                const previewRepl = expandReplacement(
                  m.match.matchText,
                  replacement,
                  expandOpts,
                );
                const showPreview =
                  m.selected && previewRepl !== m.match.matchText;
                return (
                  <li key={m.id}>
                    <label
                      className={cn(
                        "flex cursor-pointer gap-3 rounded-xl px-3 py-2.5 text-sm",
                        m.selected
                          ? "bg-[var(--dc-tool-bar)]/80"
                          : "hover:bg-[var(--dc-hover-fill)]",
                      )}
                    >
                      <input
                        type="checkbox"
                        className="mt-1 shrink-0"
                        checked={m.selected}
                        disabled={busy}
                        onChange={(e) =>
                          setMatches(
                            setMatchSelected(matches, m.id, e.target.checked),
                          )
                        }
                      />
                      <span className="min-w-0 flex-1">
                        <span className="block text-xs font-medium uppercase tracking-wide text-[var(--dc-ink-muted)]">
                          {matchLocationLabel(m)}
                        </span>
                        <span className="mt-0.5 block break-words text-[var(--dc-ink)]">
                          {m.snippet}
                        </span>
                        {showPreview && (
                          <span className="mt-0.5 block text-xs text-[var(--dc-success-fg)]">
                            → «{previewRepl || "∅"}»
                          </span>
                        )}
                      </span>
                    </label>
                  </li>
                );
              })}
          </ul>
        </div>
    </OverlayDialog>
  );
}
