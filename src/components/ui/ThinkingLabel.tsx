import { LoaderCircle } from "lucide-react";
import { cn } from "@/lib/utils";

/** One small spinner shared by AI chrome (transform only; still under reduced motion). */
export function ThinkingSpinner({ className }: { className?: string }) {
  return (
    <LoaderCircle
      className={cn("dc-thinking-spin size-3.5 shrink-0", className)}
      aria-hidden
    />
  );
}

/**
 * The one "thinking" state for AI tools: a shimmering verb plus one spinner.
 * Reduced motion keeps the text and drops the sheen and the spin (CSS).
 */
export function ThinkingLabel({
  label = "Writing…",
  className,
}: {
  label?: string;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-2 text-[var(--dc-ink-muted)]",
        className,
      )}
      role="status"
    >
      <ThinkingSpinner />
      <span className="dc-thinking-label font-medium">{label}</span>
    </span>
  );
}

/** Verb for a history card / tool id. Image jobs stay "Imagining…". */
export function thinkingVerb(tool: string | undefined, image = false): string {
  if (image) return "Imagining…";
  switch (tool) {
    case "rewrite":
      return "Rewriting…";
    case "expand":
      return "Expanding…";
    case "describe":
      return "Describing…";
    case "brainstorm":
      return "Brainstorming…";
    case "analyze":
      return "Reading…";
    default:
      return "Writing…";
  }
}
