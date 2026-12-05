import { useEffect, useMemo, useState } from "react";
import { useSttStore } from "@/stores/sttStore";
import { cn } from "@/lib/utils";

/** Soft caret marker for textarea/chat — not inserted into the value. */
export function TextareaDictationOverlay({
  fieldId,
  textareaRef,
}: {
  fieldId: string;
  textareaRef: React.RefObject<HTMLTextAreaElement | null>;
}) {
  const status = useSttStore((s) => s.status);
  const activeFieldId = useSttStore((s) => s.activeFieldId);
  const partialText = useSttStore((s) => s.partialText);
  const anchor = useSttStore((s) => s.anchor);
  const [coords, setCoords] = useState<{ top: number; left: number } | null>(
    null,
  );

  const active =
    activeFieldId === fieldId &&
    (status === "listening" ||
      status === "paused" ||
      status === "transcribing");

  const caretIndex = useMemo(() => {
    if (anchor?.kind === "textarea" || anchor?.kind === "chat") {
      return anchor.start;
    }
    return 0;
  }, [anchor]);

  useEffect(() => {
    if (!active) {
      setCoords(null);
      return;
    }
    const el = textareaRef.current;
    if (!el) return;

    const measure = () => {
      const style = window.getComputedStyle(el);
      const div = document.createElement("div");
      const props = [
        "boxSizing",
        "width",
        "fontSize",
        "fontFamily",
        "fontWeight",
        "lineHeight",
        "letterSpacing",
        "padding",
        "border",
        "whiteSpace",
        "wordWrap",
        "overflowWrap",
      ] as const;
      div.style.position = "absolute";
      div.style.visibility = "hidden";
      div.style.whiteSpace = "pre-wrap";
      div.style.wordWrap = "break-word";
      for (const p of props) {
        div.style[p] = style[p];
      }
      div.style.width = `${el.clientWidth}px`;
      const text = el.value.slice(0, caretIndex);
      div.textContent = text || " ";
      const span = document.createElement("span");
      span.textContent = "\u200b";
      div.appendChild(span);
      document.body.appendChild(div);
      const top =
        span.offsetTop - el.scrollTop + parseFloat(style.paddingTop || "0");
      const left =
        span.offsetLeft - el.scrollLeft + parseFloat(style.paddingLeft || "0");
      document.body.removeChild(div);
      setCoords({ top: Math.max(0, top), left: Math.max(0, left) });
    };

    measure();
    el.addEventListener("scroll", measure);
    window.addEventListener("resize", measure);
    return () => {
      el.removeEventListener("scroll", measure);
      window.removeEventListener("resize", measure);
    };
  }, [active, caretIndex, textareaRef, partialText, status]);

  if (!active || !coords) return null;

  return (
    <div
      className="pointer-events-none absolute z-[5]"
      style={{ top: coords.top, left: coords.left }}
    >
      {partialText.trim() ? (
        <span className="dc-dictation-provisional text-sm">
          {partialText.trim()}
        </span>
      ) : (
        <span
          className={cn(
            "dc-dictation-bars inline-flex",
            status === "paused" && "dc-dictation-bars-paused",
          )}
        >
          <span className="dc-dictation-bar" />
          <span className="dc-dictation-bar" />
          <span className="dc-dictation-bar" />
        </span>
      )}
    </div>
  );
}
