import { useEffect, useState, type InputHTMLAttributes } from "react";

/** Comma-separated text → trimmed, non-empty, case-insensitively unique list. */
export function parseAliasList(text: string): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of text.split(",")) {
    const t = raw.trim();
    const k = t.toLowerCase();
    if (!t || seen.has(k)) continue;
    seen.add(k);
    out.push(t);
  }
  return out;
}

function sameList(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((x, i) => x === b[i]);
}

/**
 * Comma-separated alias editor. Keeps the raw draft while typing, so a
 * trailing comma (the start of the next alias) isn't swallowed by the
 * parse → join round trip; commits the parsed list on every change and
 * tidies the text on blur.
 */
export function AliasListInput({
  value,
  onChange,
  ...rest
}: {
  value: string[];
  onChange: (next: string[]) => void;
} & Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange">) {
  const [draft, setDraft] = useState(() => value.join(", "));

  useEffect(() => {
    // External change (another editor, undo, apply): follow it unless the
    // draft already means the same list.
    setDraft((d) => (sameList(parseAliasList(d), value) ? d : value.join(", ")));
  }, [value]);

  return (
    <input
      {...rest}
      value={draft}
      onChange={(e) => {
        const text = e.target.value;
        setDraft(text);
        const next = parseAliasList(text);
        if (!sameList(next, value)) onChange(next);
      }}
      onBlur={(e) => {
        setDraft(parseAliasList(draft).join(", "));
        rest.onBlur?.(e);
      }}
    />
  );
}
