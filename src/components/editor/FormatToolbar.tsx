import type { Editor } from "@tiptap/react";
import type { ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Heading1,
  Heading2,
  Heading3,
  Italic,
  Underline,
} from "lucide-react";
import { MicButton } from "@/components/voice/MicButton";
import { RecordingTray } from "@/components/voice/RecordingTray";
import { cn } from "@/lib/utils";
import { useSttStore } from "@/stores/sttStore";

type FormatToolbarProps = {
  editor: Editor | null;
};

/** True when the manuscript has text or a non-empty selection (JRN-003). */
function shouldShowFormatTools(editor: Editor): boolean {
  const { from, to, empty } = editor.state.selection;
  if (!empty && to > from) return true;
  const text = editor.state.doc.textContent.replace(/\s+/g, "");
  return text.length > 0;
}

/**
 * Contextual format bar. It sits in an always-reserved band above the manuscript
 * scroller (so showing or hiding it never moves the text, and scrolled text
 * never slides under it), and appears only while
 * the writer is editing: the editor has focus, the bar itself has focus or the
 * pointer, or dictation is running. When it is hidden its controls are inert,
 * so Tab never lands on an invisible button; Shift+Tab from the editor reaches
 * it (it is visible while the editor is focused).
 */
export function FormatToolbar({ editor }: FormatToolbarProps) {
  const [showFormat, setShowFormat] = useState(false);
  const [editorFocused, setEditorFocused] = useState(false);
  const [barFocused, setBarFocused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const barRef = useRef<HTMLDivElement>(null);
  const sttStatus = useSttStore((s) => s.status);
  const sttField = useSttStore((s) => s.activeFieldId);
  const dictating =
    sttField === "document-editor" &&
    (sttStatus === "listening" ||
      sttStatus === "paused" ||
      sttStatus === "transcribing");

  useEffect(() => {
    if (!editor) return;
    const sync = () => setShowFormat(shouldShowFormatTools(editor));
    const onFocus = () => setEditorFocused(true);
    const onBlur = ({ event }: { event?: FocusEvent }) => {
      const to = event?.relatedTarget;
      // Focus moving onto the bar itself (Shift+Tab) is not "stopped editing".
      if (to instanceof Node && barRef.current?.contains(to)) return;
      setEditorFocused(false);
    };
    sync();
    setEditorFocused(editor.isFocused);
    editor.on("selectionUpdate", sync);
    editor.on("update", sync);
    editor.on("focus", onFocus);
    editor.on("focus", sync);
    editor.on("blur", onBlur);
    return () => {
      editor.off("selectionUpdate", sync);
      editor.off("update", sync);
      editor.off("focus", onFocus);
      editor.off("focus", sync);
      editor.off("blur", onBlur);
    };
  }, [editor]);

  if (!editor) return null;

  const visible = editorFocused || barFocused || hovered || dictating;

  return (
    <div
      className="pointer-events-none relative z-20 flex min-h-10 shrink-0 items-center justify-center gap-3 px-3 py-1"
      data-testid="format-toolbar-band"
    >
      <div
        ref={barRef}
        className={cn(
          "dc-format-bar pointer-events-auto flex flex-wrap items-center gap-0.5 rounded-full border border-[var(--dc-border)] bg-[var(--dc-panel-solid)] px-2 py-0.5 text-[var(--dc-ink-muted)] shadow-[var(--dc-shadow-sm)] transition-opacity",
          visible ? "opacity-100" : "pointer-events-none opacity-0",
        )}
        role="toolbar"
        aria-label="Formatting"
        data-testid="format-toolbar"
        data-visible={visible ? "true" : "false"}
        data-format-visible={showFormat ? "true" : "false"}
        inert={!visible}
        // Buttons must not steal focus from the manuscript (selection stays).
        onMouseDown={(e) => e.preventDefault()}
        onPointerEnter={() => setHovered(true)}
        onPointerLeave={() => setHovered(false)}
        onFocus={() => setBarFocused(true)}
        onBlur={(e) => {
          const to = e.relatedTarget;
          if (to instanceof Node && barRef.current?.contains(to)) return;
          setBarFocused(false);
        }}
      >
        {showFormat && (
          <>
            <ToolBtn
              label="Bold"
              active={editor.isActive("bold")}
              onClick={() => editor.chain().focus().toggleBold().run()}
            >
              <Bold className="size-4" />
            </ToolBtn>
            <ToolBtn
              label="Italic"
              active={editor.isActive("italic")}
              onClick={() => editor.chain().focus().toggleItalic().run()}
            >
              <Italic className="size-4" />
            </ToolBtn>
            <ToolBtn
              label="Underline"
              active={editor.isActive("underline")}
              onClick={() => editor.chain().focus().toggleUnderline().run()}
            >
              <Underline className="size-4" />
            </ToolBtn>
            <span className="mx-1 h-4 w-px bg-[var(--dc-border)]" />
            <ToolBtn
              label="Heading 1"
              active={editor.isActive("heading", { level: 1 })}
              onClick={() =>
                editor.chain().focus().toggleHeading({ level: 1 }).run()
              }
            >
              <Heading1 className="size-4" />
            </ToolBtn>
            <ToolBtn
              label="Heading 2"
              active={editor.isActive("heading", { level: 2 })}
              onClick={() =>
                editor.chain().focus().toggleHeading({ level: 2 }).run()
              }
            >
              <Heading2 className="size-4" />
            </ToolBtn>
            <ToolBtn
              label="Heading 3"
              active={editor.isActive("heading", { level: 3 })}
              onClick={() =>
                editor.chain().focus().toggleHeading({ level: 3 }).run()
              }
            >
              <Heading3 className="size-4" />
            </ToolBtn>
            <span className="mx-1 h-4 w-px bg-[var(--dc-border)]" />
            <ToolBtn
              label="Align left"
              active={editor.isActive({ textAlign: "left" })}
              onClick={() => editor.chain().focus().setTextAlign("left").run()}
            >
              <AlignLeft className="size-4" />
            </ToolBtn>
            <ToolBtn
              label="Align center"
              active={editor.isActive({ textAlign: "center" })}
              onClick={() =>
                editor.chain().focus().setTextAlign("center").run()
              }
            >
              <AlignCenter className="size-4" />
            </ToolBtn>
            <ToolBtn
              label="Align right"
              active={editor.isActive({ textAlign: "right" })}
              onClick={() =>
                editor.chain().focus().setTextAlign("right").run()
              }
            >
              <AlignRight className="size-4" />
            </ToolBtn>
            <span className="mx-1 h-4 w-px bg-[var(--dc-border)]" />
          </>
        )}
        <MicButton
          fieldId="document-editor"
          target={{ kind: "tiptap" }}
          showLabel
        />
      </div>
      <RecordingTray fieldId="document-editor" className="pointer-events-auto" />
    </div>
  );
}

function ToolBtn({
  label,
  active,
  onClick,
  children,
}: {
  label: string;
  active?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={active}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
      className={cn(
        "rounded p-1.5 hover:bg-[var(--dc-hover-fill)]",
        active && "bg-[var(--dc-accent)]/20 text-[var(--dc-ink)]",
      )}
    >
      {children}
    </button>
  );
}
