/**
 * Best-effort parse of World Map AI journey suggestions into ordered location names.
 * Accepts numbered lists, bullets, and "Title: stops" style lines.
 */
export function parseJourneyFromText(text: string): {
  title: string;
  names: string[];
} {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  let title = "Story journey";
  const names: string[] = [];

  for (const line of lines) {
    const titleMatch = line.match(
      /^(?:journey\s*title|title)\s*[:\-–]\s*(.+)$/i,
    );
    if (titleMatch) {
      title = titleMatch[1].trim();
      continue;
    }
    // "1. London" / "1) London — rationale" / "- Paris"
    const stopMatch = line.match(
      /^(?:\d+[\).\]]\s*|[-*•]\s+)(.+?)(?:\s+[—–\-:].*)?$/,
    );
    if (stopMatch) {
      let name = stopMatch[1].trim();
      // "Place name → tip" layout lines — skip if not a pure stop
      if (/→/.test(name) && !/^\w/.test(name.split("→")[0] ?? "")) continue;
      // Strip trailing placement tips after en-dash variants already handled
      name = name.replace(/\s+\(.*\)$/, "").trim();
      if (name && name.length < 80) names.push(name);
      continue;
    }
  }

  // Fallback: first line as title if we got stops without explicit title
  if (names.length >= 2 && title === "Story journey") {
    const maybeTitle = lines[0];
    if (
      maybeTitle &&
      !/^\d+[\).\]]/.test(maybeTitle) &&
      !/^[-*•]/.test(maybeTitle) &&
      maybeTitle.length < 60
    ) {
      title = maybeTitle.replace(/^#+\s*/, "");
    }
  }

  return { title, names };
}
