import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import {
  ChevronRight,
  ClipboardPaste,
  Copy,
  Scissors,
  TextSelect,
  Pin,
} from "lucide-react";
import type { Editor } from "@tiptap/core";
import { cn } from "@/lib/utils";
import { FloatingLayer } from "@/components/ui/FloatingLayer";
import { useDismissOnOutsidePointer } from "@/components/ui/useDismissOnOutsidePointer";
import type { FloatRect } from "@/lib/floatingPosition";
import { isSingleWordSelection } from "@/lib/wordCount";
import {
  copySelection,
  cutSelection,
  pasteFromClipboard,
  selectAllText,
  type ClipboardResult,
} from "@/lib/editorClipboard";
import type { SelectionActionId } from "@/domain/shell/selectionActions";
import {
  SENTENCE_PRIMARY_ACTIONS,
  SENTENCE_SECONDARY_ACTIONS,
  WORD_PRIMARY_ACTIONS,
  WORD_SECONDARY_ACTIONS,
} from "@/domain/shell/toolbarLayout";
import { ACTION_META, type SelectionMenuState } from "@/components/selection/SelectionMenu";
import { toast } from "@/stores/toastStore";
import { ACTION_HELP } from "@/content/helpText";
import { pinAsCanon, sentenceAt } from "@/domain/canon/canonPins";

export type EditorContextMenuState = NonNullable<SelectionMenuState>;

type Props = {
  state: SelectionMenuState;
  /** Live editor (clipboard actions read the ProseMirror selection). */
  editor: Editor | null;
  onAction: (action: SelectionActionId, selectedText: string) => void;
  onDismiss: () => void;
  /** Put the caret back in the manuscript (Escape, after an action). */
  onReturnFocus?: () => void;
  /** Misspelling under the pointer, when the manuscript-language dictionary flagged it. */
  spell?: { word: string; suggestions: string[] } | null;
  onSpellReplace?: (suggestion: string) => void;
  onSpellAdd?: () => void;
  onSpellIgnore?: () => void;
};

const itemClass =
  "flex w-full min-h-8 items-center gap-2 px-3 py-1.5 text-left text-sm text-[var(--dc-ink)] hover:bg-[var(--dc-hover-fill)] focus-visible:bg-[var(--dc-hover-fill)] disabled:cursor-default disabled:text-[var(--dc-ink-muted)] disabled:opacity-60 disabled:hover:bg-transparent";
const hintClass = "ml-auto pl-4 text-xs text-[var(--dc-ink-muted)]";

function Item({
  children,
  onClick,
  disabled,
  hint,
  testId,
  ...rest
}: {
  children: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  hint?: string;
  testId?: string;
} & Record<string, unknown>) {
  return (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      data-testid={testId}
      className={itemClass}
      onMouseDown={(e) => {
        // Keep the manuscript focused so its selection survives the click.
        e.preventDefault();
        e.stopPropagation();
      }}
      onClick={(e) => {
        e.stopPropagation();
        onClick?.();
      }}
      {...rest}
    >
      {children}
      {hint ? <span className={hintClass}>{hint}</span> : null}
    </button>
  );
}

/**
 * The editor's own right-click / Shift+F10 / Menu-key menu: Cut, Copy, Paste,
 * Select all, then the same AI actions as the selection pill. It replaces the
 * native WebKit menu inside the manuscript (which sat on top of our pill,
 * finding F8) and is built on FloatingLayer, so it flips and shifts to stay
 * fully on screen at every window edge.
 */
export function EditorContextMenu({
  state,
  editor,
  onAction,
  onDismiss,
  onReturnFocus,
  spell,
  onSpellReplace,
  onSpellAdd,
  onSpellIgnore,
}: Props) {
  const [moreOpen, setMoreOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const subRef = useRef<HTMLDivElement | null>(null);
  const moreRef = useRef<HTMLButtonElement | null>(null);
  const open = !!state && state.kind === "context";
  const focusFirst = !!state?.focusFirst;

  useEffect(() => {
    if (!open) setMoreOpen(false);
  }, [open]);

  // Keyboard-opened (Shift+F10 / Menu key): focus the first item. Mouse-opened
  // (right-click): the menu itself takes focus so ArrowDown / Home / End /
  // Enter / Escape reach it instead of moving the caret in the manuscript.
  // Focusing the menu never changes the ProseMirror selection (it lives in
  // editor state), so Cut / Copy still act on what was selected.
  useEffect(() => {
    if (!open) return;
    const menu = menuRef.current;
    if (!menu) return;
    if (focusFirst) {
      menu.querySelector<HTMLButtonElement>("button:not(:disabled)")?.focus();
    } else {
      menu.focus({ preventScroll: true });
    }
  }, [open, focusFirst, state]);

  useDismissOnOutsidePointer(open, [menuRef, subRef], onDismiss);

  // A context menu closes when the page scrolls (its point anchor would drift).
  useEffect(() => {
    if (!open || state?.getAnchor) return;
    const onScroll = (e: Event) => {
      const t = e.target;
      if (t instanceof Node && (menuRef.current?.contains(t) || subRef.current?.contains(t))) return;
      onDismiss();
    };
    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("wheel", onDismissWheel, { passive: true, capture: true });
    function onDismissWheel(e: WheelEvent) {
      const t = e.target;
      if (t instanceof Node && (menuRef.current?.contains(t) || subRef.current?.contains(t))) return;
      onDismiss();
    }
    return () => {
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("wheel", onDismissWheel, true);
    };
  }, [open, state?.getAnchor, onDismiss]);

  const pointAnchor = useCallback((): FloatRect | null => {
    if (!state) return null;
    const top = state.top ?? 0;
    const left = state.left ?? 0;
    return { top, bottom: top, left, right: left };
  }, [state]);

  const submenuAnchor = useCallback((): FloatRect | null => {
    const el = moreRef.current;
    if (!el || !el.isConnected) return null;
    const r = el.getBoundingClientRect();
    const vw = window.innerWidth || 0;
    const vh = window.innerHeight || 0;
    if ((r.width > 0 || r.height > 0) && vw > 0 && vh > 0) {
      if (r.bottom <= 0 || r.right <= 0 || r.top >= vh || r.left >= vw) return null;
    }
    return { top: r.top, bottom: r.bottom, left: r.left, right: r.right };
  }, []);

  if (!state || state.kind !== "context") return null;

  const hasSelection = state.text.trim().length > 0;
  const wordMode = hasSelection && isSingleWordSelection(state.text);
  const primary = hasSelection
    ? wordMode
      ? WORD_PRIMARY_ACTIONS
      : SENTENCE_PRIMARY_ACTIONS
    : [];
  const secondary = hasSelection
    ? wordMode
      ? WORD_SECONDARY_ACTIONS
      : SENTENCE_SECONDARY_ACTIONS
    : [];

  const finish = (r: ClipboardResult | Promise<ClipboardResult>) => {
    onDismiss();
    void Promise.resolve(r).then((res) => {
      onReturnFocus?.();
      if (!res.ok) toast(res.message, "info");
    });
  };

  const runAction = (id: SelectionActionId) => {
    // The menu may hold focus (mouse-opened): give it back to the manuscript
    // first so the action (and any panel it opens) starts from a sane place.
    if (
      menuRef.current?.contains(document.activeElement) ||
      subRef.current?.contains(document.activeElement)
    ) {
      onReturnFocus?.();
    }
    onAction(id, state.text);
    onDismiss();
  };

  const items = () =>
    Array.from(
      menuRef.current?.querySelectorAll<HTMLButtonElement>("button:not(:disabled)") ?? [],
    );

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const list = items();
    if (!list.length) return;
    const i = list.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === "ArrowDown") {
      e.preventDefault();
      list[(i + 1) % list.length]?.focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      // From the menu itself (nothing focused yet) go to the last item.
      list[i < 0 ? list.length - 1 : (i - 1 + list.length) % list.length]?.focus();
    } else if (e.key === "Home") {
      e.preventDefault();
      list[0]?.focus();
    } else if (e.key === "End") {
      e.preventDefault();
      list[list.length - 1]?.focus();
    } else if (
      document.activeElement === moreRef.current &&
      (e.key === "ArrowRight" || e.key === "Enter" || e.key === " ")
    ) {
      e.preventDefault();
      setMoreOpen(true);
      requestAnimationFrame(() =>
        subRef.current?.querySelector<HTMLButtonElement>("button")?.focus(),
      );
    } else if (e.key === "Escape") {
      e.preventDefault();
      e.stopPropagation();
      onDismiss();
      onReturnFocus?.();
    } else if ((e.key === "Enter" || e.key === " ") && i >= 0) {
      e.preventDefault();
      list[i].click();
    } else if (e.key === "Tab") {
      onDismiss();
    } else if ((e.key.length === 1 && !e.altKey) || e.ctrlKey || e.metaKey) {
      // Typing / a shortcut (Ctrl+C, Ctrl+V...) while the menu holds focus
      // (mouse-opened): hand focus back to the manuscript and close, so the
      // browser's default action (copy, paste, undo) runs on the editor.
      onReturnFocus?.();
      onDismiss();
    }
  };

  const onSubKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const list = Array.from(
      e.currentTarget.querySelectorAll<HTMLButtonElement>("button"),
    );
    const i = list.indexOf(document.activeElement as HTMLButtonElement);
    if (e.key === "Escape" || e.key === "ArrowLeft") {
      e.preventDefault();
      e.stopPropagation();
      setMoreOpen(false);
      moreRef.current?.focus();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      list[(i + 1) % list.length]?.focus();
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      list[(i - 1 + list.length) % list.length]?.focus();
    } else if ((e.key === "Enter" || e.key === " ") && i >= 0) {
      e.preventDefault();
      list[i].click();
    }
  };

  const mode = !hasSelection ? "none" : wordMode ? "word" : "sentence";

  return (
    <>
      <FloatingLayer
        ref={menuRef}
        anchor={state.getAnchor ?? pointAnchor}
        onAnchorLost={state.getAnchor ? onDismiss : undefined}
        align="start"
        gap={2}
        role="menu"
        aria-label="Editor menu"
        tabIndex={-1}
        data-editor-context-menu=""
        data-menu-mode={mode}
        className="z-50 flex min-w-[14rem] max-w-[min(92vw,20rem)] flex-col rounded-xl border-[var(--dc-border)] bg-[var(--dc-panel-solid,#fff)] py-1 shadow-lg outline-none"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={onKeyDown}
      >
        {spell ? (
          <>
            {spell.suggestions.map((suggestion) => (
              <Item
                key={suggestion}
                testId={`ctx-suggest-${suggestion}`}
                onClick={() => onSpellReplace?.(suggestion)}
              >
                {suggestion}
              </Item>
            ))}
            {spell.suggestions.length === 0 ? (
              <Item disabled>No suggestions</Item>
            ) : null}
            <Item testId="ctx-add-dictionary" onClick={() => onSpellAdd?.()}>
              Add to dictionary
            </Item>
            <Item testId="ctx-ignore-spelling" onClick={() => onSpellIgnore?.()}>
              Ignore
            </Item>
            <div
              role="separator"
              aria-orientation="horizontal"
              className="my-1 h-px bg-[var(--dc-border)]"
            />
          </>
        ) : null}
        <Item
          testId="ctx-cut"
          disabled={!hasSelection}
          hint="Ctrl+X"
          onClick={() => editor && finish(cutSelection(editor))}
        >
          <Scissors className="size-3.5" /> Cut
        </Item>
        <Item
          testId="ctx-copy"
          disabled={!hasSelection}
          hint="Ctrl+C"
          onClick={() => editor && finish(copySelection(editor))}
        >
          <Copy className="size-3.5" /> Copy
        </Item>
        <Item
          testId="ctx-paste"
          hint="Ctrl+V"
          onClick={() => editor && finish(pasteFromClipboard(editor))}
        >
          <ClipboardPaste className="size-3.5" /> Paste
        </Item>
        <Item
          testId="ctx-select-all"
          hint="Ctrl+A"
          onClick={() => editor && finish(selectAllText(editor))}
        >
          <TextSelect className="size-3.5" /> Select all
        </Item>
        <Item
          testId="ctx-pin-canon"
          data-tooltip="Save this sentence to Story Bible → Key Details, tagged with its chapter. Every AI request keeps to it. Your text is not changed."
          onClick={() => {
            let text = state.text;
            if (!text.trim() && editor) {
              const { $from } = editor.state.selection;
              text = sentenceAt($from.parent.textContent, $from.parentOffset);
            }
            onDismiss();
            onReturnFocus?.();
            pinAsCanon(text);
          }}
        >
          <Pin className="size-3.5" /> {hasSelection ? "Pin as canon" : "Pin this sentence as canon"}
        </Item>
        {primary.length > 0 && (
          <div
            role="separator"
            aria-orientation="horizontal"
            className="my-1 h-px bg-[var(--dc-border)]"
          />
        )}
        {primary.map((id) => (
          <Item key={id} onClick={() => runAction(id)} data-tooltip={ACTION_HELP[id]}>
            {ACTION_META[id].icon}
            {ACTION_META[id].label}
          </Item>
        ))}
        {secondary.length > 0 && (
          <button
            ref={moreRef}
            type="button"
            role="menuitem"
            aria-haspopup="menu"
            aria-expanded={moreOpen}
            className={cn(itemClass, moreOpen && "bg-[var(--dc-surface)]")}
            onMouseDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
            }}
            onClick={(e) => {
              e.stopPropagation();
              setMoreOpen((v) => !v);
            }}
          >
            More
            <ChevronRight className="ml-auto size-3.5 opacity-60" />
          </button>
        )}
      </FloatingLayer>
      {secondary.length > 0 && moreOpen && (
        <FloatingLayer
          ref={subRef}
          placement="beside"
          anchor={submenuAnchor}
          role="menu"
          aria-label="More selection tools"
          data-submenu="selection-more"
          className="flex min-w-[11rem] flex-col rounded-xl border border-[var(--dc-border)] bg-[var(--dc-panel-solid,#fff)] py-1 shadow-lg"
          style={{ zIndex: 140 }}
          onMouseDown={(e) => e.preventDefault()}
          onClick={(e) => e.stopPropagation()}
          onKeyDown={onSubKey}
        >
          {secondary.map((id) => (
            <Item key={id} onClick={() => runAction(id)}>
              {ACTION_META[id].icon}
              {ACTION_META[id].label}
            </Item>
          ))}
        </FloatingLayer>
      )}
    </>
  );
}
