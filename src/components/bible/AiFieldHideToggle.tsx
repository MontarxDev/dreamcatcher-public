import { Eye, EyeOff } from "lucide-react";
import { cn } from "@/lib/utils";

/** Eye toggle for field-level Hide-from-AI (spoiler fields stay visible in Bible UI). */
export function AiFieldHideToggle({
  hidden,
  onToggle,
  fieldLabel,
}: {
  hidden: boolean;
  onToggle: () => void;
  fieldLabel: string;
}) {
  return (
    <button
      type="button"
      className={cn(
        "dc-icon-btn-sm shrink-0 text-[var(--dc-ink-muted)] hover:bg-[var(--dc-hover-fill)] hover:text-[var(--dc-ink)]",
        hidden && "text-[var(--dc-warn-fg)] opacity-90",
      )}
      title={hidden ? "Hidden from AI" : `Visible to AI — click to hide ${fieldLabel}`}
      aria-label={hidden ? "Hidden from AI" : `Hide ${fieldLabel} from AI`}
      aria-pressed={hidden}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onToggle();
      }}
    >
      {hidden ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
    </button>
  );
}
