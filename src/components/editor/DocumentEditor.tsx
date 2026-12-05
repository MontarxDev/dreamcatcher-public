import { useCallback, useEffect, useRef, useState } from "react";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import { buildProseStarterKit } from "@/lib/proseStarterKit";
import Placeholder from "@tiptap/extension-placeholder";
import TextAlign from "@tiptap/extension-text-align";
import { BibleHighlightExtension } from "@/components/editor/BibleHighlightExtension";
import { BibleHoverCard } from "@/components/editor/BibleHoverCard";
import { DictationPlaceholderExtension } from "@/components/editor/DictationPlaceholderExtension";
import { LiveSpellExtension, requestLiveSpellRefresh } from "@/components/editor/LiveSpellExtension";
import { TypewriterScroll } from "@/components/editor/TypewriterScroll";
import { BeatNote } from "@/components/editor/BeatNote";
import { RepetitionExtension, requestRepetitionRefresh } from "@/components/editor/RepetitionExtension";
import { parseWatchList } from "@/domain/editor/repetition";
import { RewritePreviewExtension } from "@/lib/rewritePreview";
import { DreamcatcherImage } from "@/components/editor/DreamcatcherImage";
import { replaceContentExternally } from "@/lib/replaceContentExternally";
import { attachHistoryRangeTracking } from "@/domain/history/rangeTracker";
import { useBibleStore } from "@/stores/bibleStore";
import { FormatToolbar } from "@/components/editor/FormatToolbar";
import { EmptyChapterHint } from "@/components/editor/EmptyChapterHint";
import { FIRST_CHAPTER_PLACEHOLDER, OTHER_CHAPTER_PLACEHOLDER } from "@/components/editor/emptyChapterCopy";
import {
  SelectionMenuTriggers,
  type SelectionMenuOpenRequest,
} from "@/components/editor/SelectionMenuTriggers";
import { selectionAnchor } from "@/components/editor/selectionAnchor";
import { wordRangeAt } from "@/lib/wordAtPos";
import { misspelledWith, suggestionsWith } from "@/domain/cleanup/spellEngine";
import { loadSpeller } from "@/domain/cleanup/spellSession";
import { ignoreSpelling, spellLanguageSupported } from "@/domain/editor/spellLanguage";
import type { FloatRect } from "@/lib/floatingPosition";
import { useIdleBibleSync } from "@/components/editor/useIdleBibleSync";
import {
  SelectionMenu,
  type SelectionMenuState,
} from "@/components/selection/SelectionMenu";
import { EditorContextMenu } from "@/components/selection/EditorContextMenu";
import type { SelectionActionId } from "@/domain/shell/selectionActions";
import { FloatingBrainstormPanel } from "@/components/tools/brainstorm/BrainstormButton";
import { FloatingDescribePanel } from "@/components/tools/describe/DescribeButton";
import { FloatingExpandPanel } from "@/components/tools/expand/ExpandPanel";
import { FloatingRewritePanel } from "@/components/tools/rewrite/RewriteButton";
import { runContinuityCoach } from "@/domain/tools/runContinuityCoach";
import { runRelatedWords } from "@/domain/tools/runSpark";
import { editJournal } from "@/lib/editJournal";
import { bodyToEditorHtml, countWords } from "@/lib/wordCount";
import { resolveToolSource } from "@/domain/tools/resolveToolSource";
import {
  clearRewritePreview,
  getExactEditorSelection,
  registerActiveEditor,
} from "@/lib/editorRegistry";
import {
  flushAllPendingSaves,
  registerManuscriptFlush,
  registerPendingProbe,
  unregisterManuscriptFlush,
  unregisterPendingProbe,
} from "@/lib/flushPendingSaves";
import { useAnalyzeStore } from "@/stores/analyzeStore";
import { useChatStore } from "@/stores/chatStore";
import { aiOfflineHint, useCanUseAi } from "@/ai/canUseAi";
import { useProjectStore } from "@/stores/projectStore";
import { useRewriteSettings } from "@/stores/rewriteSettings";
import { useSettingsStore } from "@/stores/settingsStore";
import { useShellStore } from "@/stores/shellStore";
import { useSparkSettings } from "@/stores/sparkSettings";
import { useSttStore } from "@/stores/sttStore";
import { toast } from "@/stores/toastStore";
import { useWriteSettings } from "@/stores/writeSettings";

const AUTOSAVE_MS = 600;
/** Word count runs after the keystroke has painted. */
const WORD_COUNT_DELAY_MS = 48;

type DocumentEditorProps = {
  documentId: string;
  title: string;
  body: string;
};

export function DocumentEditor({ documentId, title, body }: DocumentEditorProps) {
  const persistDocumentBody = useProjectStore((s) => s.persistDocumentBody);
  const renameDocument = useProjectStore((s) => s.renameDocument);
  const setLiveWordCount = useProjectStore((s) => s.setLiveWordCount);
  const setOpenTool = useShellStore((s) => s.setOpenTool);
  const setMoreToolsSection = useShellStore((s) => s.setMoreToolsSection);
  const setRightSidebarTab = useShellStore((s) => s.setRightSidebarTab);
  const setPendingDraft = useChatStore((s) => s.setPendingDraft);
  const setPendingToneSource = useWriteSettings((s) => s.setPendingToneSource);
  const setPendingSource = useRewriteSettings((s) => s.setPendingSource);
  const setSparkSource = useSparkSettings((s) => s.setPendingSource);
  const canAi = useCanUseAi();
  const sttStatus = useSttStore((s) => s.status);
  const sttFieldId = useSttStore((s) => s.activeFieldId);
  const sttAnchor = useSttStore((s) => s.anchor);
  const sttPartial = useSttStore((s) => s.partialText);

  const [menu, setMenu] = useState<SelectionMenuState>(null);
  const [spellMenu, setSpellMenu] = useState<{
    word: string;
    from: number;
    to: number;
    suggestions: string[];
  } | null>(null);
  const menuRef = useRef<SelectionMenuState>(null);
  menuRef.current = menu;
  const [rewriteFloat, setRewriteFloat] = useState<{
    top: number;
    left: number;
    anchor?: () => FloatRect | null;
  } | null>(null);
  const [sparkFloat, setSparkFloat] = useState<{
    tool: "describe" | "expand" | "brainstorm";
    top: number;
    left: number;
    anchor?: () => FloatRect | null;
  } | null>(null);
  // sparkFloat.tool === "brainstorm" opens FloatingBrainstormPanel
  const saveTimer = useRef<number | null>(null);
  const docIdRef = useRef(documentId);
  docIdRef.current = documentId;
  /**
   * Autosave dirty tracking (C1). `dirtyRef` is set only by the editor's own
   * update transactions (onUpdate: typing, paste, AI apply) and cleared after a
   * save attempt of the latest edit, or when external content is loaded.
   * A flush without a genuine edit writes nothing, so the editor can never
   * write stale content over a body rewritten by other code.
   */
  const dirtyRef = useRef(false);
  const editGenRef = useRef(0);
  const pendingBodyRef = useRef<string | null>(null);
  /** The store body this editor last produced or loaded (external-change detector). */
  const lastSyncedBodyRef = useRef(body);
  // Quiet chapter Bible sync: latest body from the store (kept current by
  // scheduleSave's setDocumentBodyLocal), so the editor instance isn't needed.
  // Keyed by the doc the pending update is for (a carried update after a
  // chapter switch must read its own chapter, not the one now open).
  const noteIdleBibleEdit = useIdleBibleSync(
    documentId,
    (id) => useProjectStore.getState().documents.find((d) => d.id === id)?.body ?? "",
  );

  /**
   * Persist the latest editor edit if (and only if) there is one. The HTML is
   * read from the editor here (not on each keystroke) and put in the store
   * before the write, so a failed write keeps the text in memory.
   */
  const wordTimer = useRef<number | null>(null);
  const editorInstRef = useRef<NonNullable<ReturnType<typeof useEditor>> | null>(null);
  const captureHtml = useCallback((): string | null => {
    const ed = editorInstRef.current;
    if (!ed || ed.isDestroyed) return pendingBodyRef.current;
    const html = ed.getHTML();
    const body = html === "<p></p>" ? "" : html;
    pendingBodyRef.current = body;
    lastSyncedBodyRef.current = body;
    return body;
  }, []);

  const flushNow = useCallback(async () => {
    if (saveTimer.current) {
      window.clearTimeout(saveTimer.current);
      saveTimer.current = null;
    }
    if (!dirtyRef.current) return;
    const captured = captureHtml();
    if (captured === null) return;
    pendingBodyRef.current = captured;
    const id = docIdRef.current;
    const pending = pendingBodyRef.current;
    useProjectStore.getState().setDocumentBodyLocal(id, pending);
    const gen = editGenRef.current;
    const store = useProjectStore.getState();
    if (store.documents.find((d) => d.id === id)?.body !== pending) {
      store.setDocumentBodyLocal(id, pending);
    }
    // Failure is handed to the store's retry queue, so dirty clears either way.
    await persistDocumentBody(id, pending);
    if (editGenRef.current === gen) {
      dirtyRef.current = false;
      return;
    }
    // Keys landed while this write was in flight. Put that HTML in the store
    // before the flush returns so Find & Replace (and anything else that
    // reads the store next) patches the newer text instead of the snapshot
    // this save just wrote.
    const newer = captureHtml();
    if (newer == null) return;
    const current = useProjectStore.getState().documents.find((d) => d.id === id)?.body;
    if (current !== newer) {
      useProjectStore.getState().setDocumentBodyLocal(id, newer);
    }
  }, [captureHtml, persistDocumentBody]);
  const flushNowRef = useRef(flushNow);
  flushNowRef.current = flushNow;

  const scheduleSave = useCallback(() => {
    const id = docIdRef.current;
    dirtyRef.current = true;
    editGenRef.current += 1;
    const rev = useProjectStore.getState().bumpLocalRevision(id);
    const projectId =
      useProjectStore.getState().documents.find((d) => d.id === id)?.projectId ??
      useProjectStore.getState().activeProjectId;
    if (projectId) {
      // Serialize HTML when the journal writes, not on the keystroke.
      editJournal.noteLocalBody(projectId, id, rev, () => captureHtml() ?? "");
    }
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      saveTimer.current = null;
      void flushNowRef.current();
    }, AUTOSAVE_MS);
  }, [captureHtml]);

  const scheduleWordCount = useCallback(
    (ed: NonNullable<ReturnType<typeof useEditor>>) => {
      if (wordTimer.current != null) return;
      wordTimer.current = window.setTimeout(() => {
        wordTimer.current = null;
        if (ed.isDestroyed) return;
        setLiveWordCount(countWords(ed.getText()));
      }, WORD_COUNT_DELAY_MS);
    },
    [setLiveWordCount],
  );

  // Selection tools anchor on the live selection rect: FloatingLayer keeps
  // them on screen near every edge and closes them if the text scrolls away.
  const updateSelectionMenu = useCallback(
    (
      editorInstance: NonNullable<ReturnType<typeof useEditor>>,
      req?: SelectionMenuOpenRequest,
    ) => {
      const { from, to, empty } = editorInstance.state.selection;
      if (req?.context) {
        // In-app context menu (right-click / Shift+F10 / Menu key). It opens
        // even with nothing selected (Paste / Select all still make sense).
        const text = empty ? "" : editorInstance.state.doc.textBetween(from, to, " ");
        setMenu({
          kind: "context",
          text: text.trim() ? text : "",
          // Keyboard: hang the menu off the selection/caret. Pointer: open at
          // the click point (static; the menu closes on scroll).
          ...(req.point
            ? { top: req.point.y, left: req.point.x }
            : { getAnchor: selectionAnchor(editorInstance) }),
          focusFirst: !!req.focusFirst,
        });
        setSpellMenu(null);
        const pos = req.pos ?? editorInstance.state.selection.from;
        const range = wordRangeAt(editorInstance.state.doc, pos);
        if (range) {
          const word = editorInstance.state.doc.textBetween(range.from, range.to);
          const lang = useSettingsStore.getState().manuscriptLanguage;
          if (spellLanguageSupported(lang) && word) {
            void loadSpeller(lang).then((spell) => {
              if (!spell) return;
              const custom = new Set(
                useSettingsStore.getState().customDictionary.map((w) => w.toLowerCase()),
              );
              if (!misspelledWith(spell, word, custom)) return;
              setSpellMenu({
                word,
                from: range.from,
                to: range.to,
                suggestions: suggestionsWith(spell, word, custom),
              });
            });
          }
        }
        return;
      }
      if (empty) {
        if (!req?.onlyIfClosed) setMenu(null);
        return;
      }
      const text = editorInstance.state.doc.textBetween(from, to, " ");
      if (!text.trim()) {
        if (!req?.onlyIfClosed) setMenu(null);
        return;
      }
      setMenu((prev) =>
        req?.onlyIfClosed && prev
          ? prev
          : {
              text,
              getAnchor: selectionAnchor(editorInstance),
              focusFirst: !!req?.focusFirst,
            },
      );
    },
    [],
  );
  const isOnlyChapter = useProjectStore(
    (s) => s.documents.filter((d) => d.kind === "document" && !d.deletedAt).length === 1,
  );
  const isOnlyChapterRef = useRef(isOnlyChapter);
  isOnlyChapterRef.current = isOnlyChapter;

  const editor = useEditor({
    extensions: [
      // Link autolink limited to explicit http(s):// / www. URLs ("stern.At").
      // StarterKit (TipTap 3) already ships Underline; adding it again logged a duplicate-extension warning.
      buildProseStarterKit(),
      TextAlign.configure({
        types: ["heading", "paragraph"],
      }),
      Placeholder.configure({
        // Read live so the first-chapter invitation goes away once a second
        // chapter exists (the editor is not rebuilt for that).
        placeholder: () =>
          isOnlyChapterRef.current ? FIRST_CHAPTER_PLACEHOLDER : OTHER_CHAPTER_PLACEHOLDER,
      }),
      DreamcatcherImage,
      LiveSpellExtension.configure({
        language: () => useSettingsStore.getState().manuscriptLanguage,
        customWords: () => useSettingsStore.getState().customDictionary,
      }),
      DictationPlaceholderExtension,
      BeatNote,
      TypewriterScroll.configure({ enabled: () => useSettingsStore.getState().typewriterMode }),
      RepetitionExtension.configure({
        enabled: () => useSettingsStore.getState().repetitionCheck,
        watch: () => parseWatchList(useSettingsStore.getState().repetitionWatch),
        ignore: () => useSettingsStore.getState().customDictionary,
      }),
      // Right-click a word / Shift+F10 / Menu key open the selection tools.
      SelectionMenuTriggers.configure({
        onOpen: (req) => {
          const ed = editorInstRef.current;
          if (ed && !ed.isDestroyed) updateSelectionMenu(ed, req);
        },
      }),
      // History card Preview: a decoration, never saved (rewritePreview.ts).
      RewritePreviewExtension,
      BibleHighlightExtension.configure({
        enabled: true,
        getBible: () =>
          useBibleStore.getState().enabled
            ? useBibleStore.getState().data
            : null,
      }),
    ],
    content: bodyToEditorHtml(body),
    editorProps: {
      attributes: {
        class:
          "dc-prose min-h-[40vh] focus:outline-none",
      },
      handleKeyDown: (_view, event) => {
        if (event.key === "Escape") {
          setMenu(null);
          return false;
        }
        // Typing (or any real key) closes an open context menu. Modifiers and
        // the menu keys themselves are left alone.
        if (
          !["Shift", "Control", "Alt", "Meta", "ContextMenu", "F10"].includes(event.key)
        ) {
          setMenu((prev) => (prev?.kind === "context" ? null : prev));
        }
        return false;
      },
    },
    onUpdate: ({ editor: ed, transaction }) => {
      if (!transaction.docChanged) return;
      // HTML serialization and the documents-array update wait for autosave.
      // Save status is marked dirty inside scheduleSave, on this keystroke.
      scheduleSave();
      scheduleWordCount(ed);
      noteIdleBibleEdit();
    },
    onSelectionUpdate: ({ editor: ed }) => {
      // Clicking a portaled tool focuses that button and can collapse the
      // DOM selection before click fires. Keep the menu mounted until the
      // action runs.
      const active = document.activeElement;
      if (
        active instanceof Element &&
        active.closest("[data-floating-layer], [data-submenu], [data-anchored-menu]")
      ) {
        return;
      }
      // A context menu (right-click / Shift+F10) stays open across the
      // selection sync the browser does around the click; only its Cut/Copy
      // enablement follows the live selection. It closes on outside press,
      // Escape, typing or scrolling instead.
      const cur = menuRef.current;
      if (cur?.kind === "context") {
        const { from, to, empty } = ed.state.selection;
        const text = empty ? "" : ed.state.doc.textBetween(from, to, " ");
        const next = text.trim() ? text : "";
        if (next !== cur.text) setMenu({ ...cur, text: next });
        return;
      }
      updateSelectionMenu(ed);
    },
  });

  editorInstRef.current = editor;

  const editorIsEmpty = useEditorState({
    editor,
    selector: ({ editor: ed }) => (ed ? ed.isEmpty : false),
  });
  const showEmptyHint = isOnlyChapter && editorIsEmpty;

  useEffect(() => {
    registerActiveEditor(editor, documentId);
    return () => registerActiveEditor(null);
  }, [editor, documentId]);

  // Keep History cards anchored in this chapter on their text as it changes
  // (one listener for all cards; exact mapping, session-only).
  useEffect(
    () => (editor ? attachHistoryRangeTracking(editor, documentId) : undefined),
    [editor, documentId],
  );

  // Bible names changed: start a chunked underline scan. The plugin paints a
  // few paragraphs per frame; this dispatch does not rebuild the chapter.
  const manuscriptLanguage = useSettingsStore((s) => s.manuscriptLanguage);
  const customDictionary = useSettingsStore((s) => s.customDictionary);
  useEffect(() => {
    if (!editor) return;
    requestLiveSpellRefresh();
  }, [editor, manuscriptLanguage, customDictionary]);

  const repetitionCheck = useSettingsStore((s) => s.repetitionCheck);
  const repetitionWatch = useSettingsStore((s) => s.repetitionWatch);
  useEffect(() => {
    if (!editor) return;
    requestRepetitionRefresh();
  }, [editor, repetitionCheck, repetitionWatch, customDictionary]);

  const bibleData = useBibleStore((s) => s.data);
  const bibleEnabled = useBibleStore((s) => s.enabled);
  useEffect(() => {
    if (!editor) return;
    const id = window.setTimeout(() => {
      if (editor.isDestroyed) return;
      const tr = editor.state.tr.setMeta("bibleHighlightRefresh", true);
      editor.view.dispatch(tr);
    }, 220);
    return () => window.clearTimeout(id);
  }, [editor, bibleData, bibleEnabled]);

  // Reload content when switching documents
  useEffect(() => {
    if (!editor) return;
    const html = bodyToEditorHtml(body);
    const current = editor.getHTML();
    if (html !== current && html !== (current === "<p></p>" ? "" : current)) {
      replaceContentExternally(editor, html);
    }
    const text = editor.getText();
    setLiveWordCount(countWords(text));
    setMenu(null);
    setRewriteFloat(null);
    setSparkFloat(null);
    // Stale selection anchors must not follow the user into another doc
    setPendingSource(null);
    setSparkSource(null);
    setPendingToneSource(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- intentional: switch docs by id
  }, [documentId, editor]);

  // External body change for the open doc (Draft "also create document",
  // First-time Cleanup, Find & Replace, failed-save retry…): reload it when
  // the editor has no unsaved edit. With an unsaved edit the user's newer text
  // wins and is saved (never lose typed text); external writers flush first.
  useEffect(() => {
    if (!editor) return;
    return useProjectStore.subscribe((state) => {
      const doc = state.documents.find((d) => d.id === docIdRef.current);
      if (!doc) return;
      const next = doc.body ?? "";
      if (next === lastSyncedBodyRef.current) return;
      if (dirtyRef.current) return;
      lastSyncedBodyRef.current = next;
      if (editor.isDestroyed) return;
      const html = bodyToEditorHtml(next);
      const current = editor.getHTML();
      if (html === current || html === (current === "<p></p>" ? "" : current)) {
        return;
      }
      replaceContentExternally(editor, html);
      setLiveWordCount(countWords(editor.getText()));
    });
  }, [editor, setLiveWordCount]);

  useEffect(() => {
    const flush = () => flushNow();
    const probe = () => dirtyRef.current;
    registerManuscriptFlush(flush);
    registerPendingProbe("manuscript", probe);
    // Unmount flush is a no-op unless an edit is still unsaved (no double write).
    return () => {
      if (wordTimer.current != null) {
        window.clearTimeout(wordTimer.current);
        wordTimer.current = null;
      }
      // Unregister sync before async flush so keyed remount's new registrant survives
      unregisterManuscriptFlush(flush);
      unregisterPendingProbe("manuscript", probe);
      void flushNow();
    };
  }, [flushNow]);

  useEffect(() => {
    const onBlur = () => {
      void flushAllPendingSaves();
    };
    const onVis = () => {
      if (document.visibilityState === "hidden") void flushAllPendingSaves();
    };
    window.addEventListener("blur", onBlur);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.removeEventListener("blur", onBlur);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as HTMLElement | null;
      // The selection toolbar and its side submenu are portaled separately.
      if (
        target?.closest(
          "[data-selection-mode], [data-submenu], [data-floating-layer], [data-anchored-menu], [data-rewrite-panel], [data-spark-panel]",
        )
      ) {
        return;
      }
      if (target?.closest(".ProseMirror")) return;
      setMenu(null);
      setRewriteFloat(null);
      setSparkFloat(null);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenu(null);
        setRewriteFloat(null);
        setSparkFloat(null);
        clearRewritePreview();
      }
    };
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  /** Tool panels open beside the selection they act on (collision-aware). */
  const floatPos = () => {
    const ed = editorInstRef.current;
    const sel = ed && !ed.isDestroyed ? ed.state.selection : null;
    return {
      top: 120,
      left: 200,
      anchor:
        ed && sel && !sel.empty
          ? selectionAnchor(ed, { from: sel.from, to: sel.to })
          : undefined,
    };
  };

  /** Freeze selection text+range before the floating menu dismisses. */
  const captureSparkSource = (text: string) => {
    const exact = getExactEditorSelection();
    if (exact) {
      setSparkSource(exact);
      return exact;
    }
    // Text without a live range: store prose only — never synthesize 0…len.
    if (text.trim()) {
      const fallback = { text };
      setSparkSource(fallback);
      return fallback;
    }
    return null;
  };

  const captureRewriteSource = (text: string) => {
    const exact = getExactEditorSelection();
    if (exact) {
      setPendingSource(exact);
      return exact;
    }
    if (text.trim()) {
      const fallback = { text };
      setPendingSource(fallback);
      return fallback;
    }
    const expanded = resolveToolSource({ allowCursorExpand: true });
    if (expanded) setPendingSource(expanded);
    return expanded;
  };

  const onSelectionAction = (action: SelectionActionId, text: string) => {
    if (action === "rewrite") {
      captureRewriteSource(text);
      setRewriteFloat(floatPos());
      setSparkFloat(null);
      setMenu(null);
      return;
    }

    if (action === "describe") {
      captureSparkSource(text);
      setSparkFloat({ tool: "describe", ...floatPos() });
      setRewriteFloat(null);
      setMenu(null);
      return;
    }

    if (action === "expand") {
      captureSparkSource(text);
      setSparkFloat({ tool: "expand", ...floatPos() });
      setRewriteFloat(null);
      setMenu(null);
      return;
    }

    if (action === "brainstorm") {
      captureSparkSource(text);
      setSparkFloat({ tool: "brainstorm", ...floatPos() });
      setRewriteFloat(null);
      setMenu(null);
      return;
    }

    if (action === "relatedWords") {
      const source = captureSparkSource(text);
      setMenu(null);
      if (!canAi) {
        toast(aiOfflineHint(), "error", {
          action: {
            label: "Settings → AI",
            onClick: () => useSettingsStore.getState().openTo("ai"),
          },
        });
        return;
      }
      // Thread full ToolSource (text + range) so History Replace anchors the word.
      void runRelatedWords(source ?? { text }).catch((err) =>
        toast(
          err instanceof Error ? err.message : "Related words failed",
          "error",
        ),
      );
      return;
    }

    if (action === "comment") {
      setMenu(null);
      setPendingDraft(
        `Editorial note on this selection:\n"${text.slice(0, 1200)}"\n\n`,
      );
      setRightSidebarTab("chat");
      useShellStore.getState().openRightSidebar();
      return;
    }

    if (action === "quickEdit") {
      captureSparkSource(text);
      setMenu(null);
      setMoreToolsSection("quickEdit");
      setOpenTool("more");
      return;
    }

    if (action === "visualize") {
      // Keep selection text available if PM selection blurs on panel open
      captureSparkSource(text);
      setMenu(null);
      setOpenTool("visualize");
      return;
    }

    if (action === "feedback") {
      captureSparkSource(text);
      setMenu(null);
      setOpenTool("feedback");
      return;
    }

    if (action === "analyze") {
      setMenu(null);
      useAnalyzeStore.getState().openPanel({
        scope: "selection",
        selectionText: text,
      });
      return;
    }

    if (action === "continuity") {
      setMenu(null);
      if (!canAi) {
        toast(aiOfflineHint(), "error", {
          action: {
            label: "Settings → AI",
            onClick: () => useSettingsStore.getState().openTo("ai"),
          },
        });
        return;
      }
      void runContinuityCoach({ text }).catch((err) =>
        toast(
          err instanceof Error ? err.message : "Continuity Coach failed",
          "error",
        ),
      );
      return;
    }
  };

  useEffect(() => {
    if (!editor) return;
    const active =
      sttFieldId === "document-editor" &&
      (sttStatus === "listening" ||
        sttStatus === "paused" ||
        sttStatus === "transcribing");
    if (!active) {
      editor.commands.clearDictationPlaceholder();
      return;
    }
    const from = sttAnchor?.kind === "tiptap" ? sttAnchor.from : 1;
    const to = sttAnchor?.kind === "tiptap" ? sttAnchor.to : from;
    const mode =
      sttStatus === "paused"
        ? "paused"
        : sttStatus === "transcribing"
          ? "transcribing"
          : "recording";
    editor.commands.setDictationPlaceholder({
      active: true,
      from,
      to,
      mode,
      provisionalText: sttPartial,
    });
  }, [editor, sttStatus, sttFieldId, sttAnchor, sttPartial]);

  return (
    <div className="relative flex h-full flex-col">
      <FormatToolbar editor={editor} />

      <div className="dc-prose-frame relative flex-1 overflow-auto px-5 py-6 min-[1000px]:px-10 min-[1000px]:py-8">
        {/*
          Title shares the body's column: `.dc-prose-column` measures 72ch in
          the prose font size, so the title's left edge lines up with the
          paragraphs at any window width (72ch at text-2xl was wider and sat
          ~50px left of the body on wide windows).
        */}
        <div className="dc-prose-column">
          <input
            aria-label="Document title"
            title={title}
            className="dc-serif mb-4 block w-full truncate bg-transparent text-xl text-ellipsis outline-none min-[1000px]:text-2xl"
            value={title}
            onChange={(e) => void renameDocument(documentId, e.target.value)}
            onKeyDown={(e) => {
              // Enter finishes the title and drops the caret into the body, so
              // typing on never lands on the hint's Import button via Tab.
              if (e.key === "Enter" && !e.nativeEvent.isComposing) {
                e.preventDefault();
                editor?.commands.focus("start");
              }
            }}
          />
        </div>
        {showEmptyHint && (
          <div className="dc-prose-column">
            <EmptyChapterHint />
          </div>
        )}
        <EditorContent editor={editor} />
        <BibleHoverCard editor={editor} />
      </div>

      <SelectionMenu
        state={menu}
        onAction={onSelectionAction}
        onDismiss={() => setMenu(null)}
        onReturnFocus={() => editor?.view.focus()}
      />
      <EditorContextMenu
        state={menu}
        editor={editor}
        spell={spellMenu}
        onSpellReplace={(suggestion) => {
          if (!editor || !spellMenu) return;
          editor
            .chain()
            .focus()
            .insertContentAt({ from: spellMenu.from, to: spellMenu.to }, suggestion)
            .run();
          setSpellMenu(null);
          setMenu(null);
        }}
        onSpellAdd={() => {
          if (!spellMenu) return;
          useSettingsStore.getState().addCustomDictionaryWord(spellMenu.word);
          requestLiveSpellRefresh();
          setSpellMenu(null);
          setMenu(null);
        }}
        onSpellIgnore={() => {
          if (!spellMenu) return;
          ignoreSpelling(spellMenu.word);
          requestLiveSpellRefresh();
          setSpellMenu(null);
          setMenu(null);
        }}
        onAction={onSelectionAction}
        onDismiss={() => {
          setSpellMenu(null);
          setMenu(null);
        }}
        onReturnFocus={() => editor?.view.focus()}
      />
      {rewriteFloat && (
        <FloatingRewritePanel
          top={rewriteFloat.top}
          left={rewriteFloat.left}
          anchor={rewriteFloat.anchor}
          onClose={() => setRewriteFloat(null)}
        />
      )}
      {sparkFloat?.tool === "describe" && (
        <FloatingDescribePanel
          top={sparkFloat.top}
          left={sparkFloat.left}
          anchor={sparkFloat.anchor}
          onClose={() => setSparkFloat(null)}
        />
      )}
      {sparkFloat?.tool === "expand" && (
        <FloatingExpandPanel
          top={sparkFloat.top}
          left={sparkFloat.left}
          anchor={sparkFloat.anchor}
          onClose={() => setSparkFloat(null)}
        />
      )}
      {sparkFloat?.tool === "brainstorm" && (
        <FloatingBrainstormPanel
          top={sparkFloat.top}
          left={sparkFloat.left}
          anchor={sparkFloat.anchor}
          onClose={() => setSparkFloat(null)}
        />
      )}
    </div>
  );
}
