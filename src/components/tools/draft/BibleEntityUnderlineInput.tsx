import {
  useMemo,
  type CSSProperties,
  type InputHTMLAttributes,
  type ReactNode,
  type Ref,
} from "react";
import {
  findBibleEntityRanges,
  type BibleEntityRange,
} from "@/domain/bible/bibleEntityMentions";
import { cn } from "@/lib/utils";

export type BibleEntityUnderlineInputProps = Omit<
  InputHTMLAttributes<HTMLInputElement>,
  "value" | "onChange" | "style"
> & {
  value: string;
  onChange: (value: string) => void;
  /** Bible entity names (longer-first preferred). Empty → no underlines. */
  entityNames: readonly string[];
  inputRef?: Ref<HTMLInputElement>;
  style?: CSSProperties;
};

/**
 * Text input that underlines Story Bible entity mentions via a mirror overlay
 * (same `.dc-bible-hit` look as manuscript Detection). Zero AI.
 */
export function BibleEntityUnderlineInput({
  value,
  onChange,
  entityNames,
  className,
  inputRef,
  style,
  ...rest
}: BibleEntityUnderlineInputProps) {
  const ranges = useMemo(
    () => findBibleEntityRanges(value, entityNames),
    [value, entityNames],
  );

  const placeholder = rest.placeholder;

  return (
    <div className="relative min-w-0 flex-1">
      <div
        aria-hidden
        className={cn(
          "pointer-events-none absolute inset-0 overflow-hidden rounded-md px-2 py-1",
          className,
        )}
      >
        <MirrorText value={value} ranges={ranges} />
      </div>
      {!value && placeholder ? (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-0 truncate px-2 py-1 text-[var(--dc-placeholder)]"
        >
          {placeholder}
        </span>
      ) : null}
      <input
        ref={inputRef}
        {...rest}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={cn(
          "relative z-[1] w-full min-w-0 bg-transparent caret-[var(--dc-ink)] text-transparent",
          className,
        )}
        style={{
          ...style,
          WebkitTextFillColor: "transparent",
        }}
      />
    </div>
  );
}

function MirrorText({
  value,
  ranges,
}: {
  value: string;
  ranges: BibleEntityRange[];
}) {
  if (!value) {
    return <span className="whitespace-pre">{"\u00a0"}</span>;
  }
  if (ranges.length === 0) {
    return (
      <span className="whitespace-pre text-[var(--dc-ink)]">{value}</span>
    );
  }
  const nodes: ReactNode[] = [];
  let cursor = 0;
  for (const r of ranges) {
    if (r.start > cursor) {
      nodes.push(
        <span
          key={`t-${cursor}`}
          className="whitespace-pre text-[var(--dc-ink)]"
        >
          {value.slice(cursor, r.start)}
        </span>,
      );
    }
    nodes.push(
      <span
        key={`h-${r.start}`}
        className="dc-bible-hit whitespace-pre text-[var(--dc-ink)]"
        data-testid="bible-entity-hit"
      >
        {r.matched}
      </span>,
    );
    cursor = r.end;
  }
  if (cursor < value.length) {
    nodes.push(
      <span
        key={`t-${cursor}`}
        className="whitespace-pre text-[var(--dc-ink)]"
      >
        {value.slice(cursor)}
      </span>,
    );
  }
  return <>{nodes}</>;
}
