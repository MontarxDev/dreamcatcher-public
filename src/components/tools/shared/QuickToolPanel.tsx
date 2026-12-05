import type { ReactNode } from "react";
import { ThinkingLabel } from "@/components/ui/ThinkingLabel";
import { cn } from "@/lib/utils";

export type QuickPreset = {
  id: string;
  label: string;
  description?: string;
  /** Hover help: what this option does to your text. */
  help?: string;
};

type QuickToolPanelProps = {
  title: string;
  /** One line under the title saying what this tool is for. */
  subtitle?: string;
  presets: QuickPreset[];
  activePresetId?: string;
  disabled?: boolean;
  /** Shown when disabled so greyed presets aren't a mystery. */
  disabledReason?: string;
  /** When set, the shared "Writing…" shimmer replaces a busy spinner. */
  thinkingLabel?: string;
  onSelectPreset: (id: string) => void;
  /**
   * Configure-before-run strip (card count, etc.) — rendered **above** presets
   * so users can set options before a click-to-run preset fires.
   */
  beforePresets?: ReactNode;
  /** Secondary options below presets (intensity, senses, …). */
  footer?: ReactNode;
  className?: string;
};

/**
 * Shared preset list for Describe / Expand spark tools.
 * Presets still fire on click; put Cards (and similar) in `beforePresets`.
 */
export function QuickToolPanel({
  title,
  subtitle,
  presets,
  activePresetId,
  disabled,
  disabledReason,
  thinkingLabel,
  onSelectPreset,
  beforePresets,
  footer,
  className,
}: QuickToolPanelProps) {
  return (
    <div
      className={cn(
        "w-72 rounded-xl border border-[var(--dc-border)] bg-[var(--dc-panel-solid,#fff)] p-3 shadow-lg",
        className,
      )}
    >
      <p className={subtitle ? "text-sm font-semibold" : "mb-2 text-sm font-semibold"}>{title}</p>
      {subtitle ? <p className="mb-2 text-xs text-[var(--dc-ink-muted)]">{subtitle}</p> : null}
      {disabledReason ? (
        thinkingLabel ? (
          <p className="sr-only">{disabledReason}</p>
        ) : (
          <p className="dc-banner-warn mb-2 rounded-lg px-2 py-1.5 text-xs leading-snug">
            {disabledReason}
          </p>
        )
      ) : null}
      {thinkingLabel ? (
        <div className="mb-2">
          <ThinkingLabel label={thinkingLabel} />
        </div>
      ) : null}
      {beforePresets ? (
        <div className="mb-2 space-y-2 border-b border-[var(--dc-border)] pb-2">
          {beforePresets}
          <p className="text-xs leading-snug text-[var(--dc-ink-muted)]">
            Set cards (and options below), then click a style to run.
          </p>
        </div>
      ) : null}
      <div className="max-h-64 space-y-0.5 overflow-auto">
        {presets.map((preset) => (
          <button
            key={preset.id}
            type="button"
            disabled={disabled}
            title={disabled ? disabledReason : undefined}
            data-tooltip={disabled ? undefined : preset.help}
            onClick={() => onSelectPreset(preset.id)}
            className={cn(
              "flex w-full flex-col rounded-lg px-2.5 py-2 text-left text-sm hover:bg-[var(--dc-hover-fill)] disabled:opacity-40",
              activePresetId === preset.id &&
                "bg-[var(--dc-surface)] ring-1 ring-[var(--dc-accent)]",
            )}
          >
            <span className="font-medium">{preset.label}</span>
            {preset.description && (
              <span className="text-xs text-[var(--dc-ink-muted)]">
                {preset.description}
              </span>
            )}
          </button>
        ))}
      </div>
      {footer && (
        <div className="mt-3 space-y-2 border-t border-[var(--dc-border)] pt-3">
          {footer}
        </div>
      )}
    </div>
  );
}
