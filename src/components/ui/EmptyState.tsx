import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export type EmptyStateProps = {
  /** Optional leading icon (e.g. a Lucide icon element). */
  icon?: ReactNode;
  /** Primary heading — required. */
  title: ReactNode;
  /** Supporting description. */
  body?: ReactNode;
  /**
   * CTA label. When set with `onAction`, renders a primary Button.
   * Ignored when `action` is provided.
   */
  actionLabel?: string;
  /** CTA click handler (used with `actionLabel`). */
  onAction?: () => void;
  /** Disable the default CTA button. */
  actionDisabled?: boolean;
  /** Custom action slot; takes precedence over `actionLabel` / `onAction`. */
  action?: ReactNode;
  className?: string;
  /** Padding / density. Default `md`. */
  size?: "sm" | "md";
};

/**
 * Shared empty-list / empty-panel placeholder.
 * Icon optional; title required; body and CTA optional.
 */
export function EmptyState({
  icon,
  title,
  body,
  actionLabel,
  onAction,
  actionDisabled,
  action,
  className,
  size = "md",
}: EmptyStateProps) {
  const cta =
    action !== undefined
      ? action
      : actionLabel
        ? (
            <Button
              type="button"
              size="sm"
              disabled={actionDisabled}
              onClick={onAction}
            >
              {actionLabel}
            </Button>
          )
        : null;

  return (
    <div
      role="status"
      className={cn(
        "rounded-xl border border-dashed border-[var(--dc-border)] bg-[var(--dc-panel-solid,#fff)] text-center text-[var(--dc-ink)]",
        size === "sm" ? "p-5" : "p-8",
        className,
      )}
    >
      {icon != null && (
        <div
          className="mx-auto flex size-10 items-center justify-center text-[var(--dc-ink-muted)] [&_svg]:size-8"
          aria-hidden
        >
          {icon}
        </div>
      )}
      <p
        className={cn(
          "text-sm font-medium",
          icon != null ? "mt-3" : undefined,
        )}
      >
        {title}
      </p>
      {body != null && body !== "" && (
        <p className="mt-1 text-sm leading-relaxed text-[var(--dc-ink-muted)]">
          {body}
        </p>
      )}
      {cta != null && <div className="mt-4 flex justify-center">{cta}</div>}
    </div>
  );
}
