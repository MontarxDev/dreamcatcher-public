import type { ChapterScanSummary } from "@/domain/bibleScan/planScan";
import type { BibleScanStatus, ScanAiReason } from "@/stores/bibleScanStore";

export type ChipTone = "ok" | "busy" | "warn" | "muted";

export type ChipText = { text: string; tooltip: string; tone: ChipTone };

type Today = BibleScanStatus["today"];

/** "1 chapter" / "3 chapters". */
function plural(n: number, one: string, many = `${one}s`): string {
  return `${n} ${n === 1 ? one : many}`;
}

/** Chapters the engine can check (not hidden from AI, not empty). */
export function checkableChapters(s: Pick<BibleScanStatus, "counts">): number {
  return Math.max(0, s.counts.chapters - s.counts.hidden - s.counts.empty);
}

function progress(s: BibleScanStatus): string {
  const total = checkableChapters(s);
  if (!total) return "no chapters to check";
  return `${s.counts.upToDate}/${total} chapter${total === 1 ? "" : "s"}`;
}

function countsTooltip(s: BibleScanStatus): string {
  const total = checkableChapters(s);
  const parts = [total ? `${s.counts.upToDate} of ${plural(total, "chapter")} up to date` : "No chapters to check yet"];
  if (s.counts.localOnly) parts.push(`${s.counts.localOnly} checked locally (AI check pending)`);
  if (s.counts.waiting) parts.push(`${s.counts.waiting} waiting`);
  if (s.counts.failed) parts.push(`${s.counts.failed} failed (will retry)`);
  if (s.counts.hidden) parts.push(`${s.counts.hidden} hidden from AI (skipped)`);
  if (s.counts.empty) parts.push(`${s.counts.empty} empty`);
  return parts.join(" · ");
}

/** "daily limit reached (30 of 30)", or "daily limit of 10 reached" when usage is above a lowered limit. */
function limitReached(t: Pick<Today, "aiCalls" | "cap">): string {
  return t.aiCalls > t.cap ? `daily limit of ${t.cap} reached` : `daily limit reached (${t.aiCalls} of ${t.cap})`;
}

function reviewWaiting(n: number): string {
  return `${plural(n, "item")} waiting in Review`;
}

/** Short reason the AI tier is paused (the local tier keeps checking names). Chip wording. */
export function aiReasonText(reason: ScanAiReason, s: BibleScanStatus): string {
  switch (reason) {
    case "offline":
      return "names checked locally · AI offline";
    case "no_key":
      return "names checked locally · no API key";
    case "mode_local":
      return "names checked locally (AI checks off)";
    case "import_hold":
      return "names checked locally · cloud AI waiting for your OK";
    case "ollama_off":
      return "names checked locally · Ollama background checks off";
    case "breaker":
      return "AI paused after repeated errors · Resume in Story Bible";
    case "budget":
      return `AI paused: ${limitReached(s.today)} · resumes tomorrow`;
    case "queue_full":
      return `paused: ${reviewWaiting(s.reviewPending)}`;
  }
}

const STILL_LOCAL = "New names are still checked locally.";

/** Background sync panel sentence for an AI pause (no repeated "checked locally"). */
export function aiPauseLine(reason: ScanAiReason, s: BibleScanStatus): string {
  switch (reason) {
    case "offline":
      return `AI checks paused: AI offline. ${STILL_LOCAL}`;
    case "no_key":
      return `AI checks paused: no API key (Settings → AI). ${STILL_LOCAL}`;
    case "mode_local":
      return `AI checks are off (Settings → AI: local names only). ${STILL_LOCAL}`;
    case "import_hold":
      return `Cloud AI checks are waiting for your OK (you chose “Not now” after importing). Nothing has been sent to the cloud. ${STILL_LOCAL}`;
    case "ollama_off":
      return `AI checks paused: Ollama background checks are off (Settings → AI). ${STILL_LOCAL}`;
    case "breaker":
      return `AI checks paused after 3 errors in a row. Press Resume AI checks to try again. ${STILL_LOCAL}`;
    case "budget":
      return `AI checks paused: ${limitReached(s.today)}, resumes tomorrow. ${STILL_LOCAL}`;
    case "queue_full":
      return `Paused: ${reviewWaiting(s.reviewPending)}. Parts with new names wait until you review some; parts without new names are still checked.`;
  }
}

/**
 * Editor chip wording (honest: counts and reasons only, never a percentage
 * or a fake progress bar). `null` = hidden (setting off, Bible off, no project).
 */
export function chipText(s: BibleScanStatus): ChipText | null {
  if (s.state === "off" || !s.projectId) return null;
  const tip = countsTooltip(s);
  if (s.state === "paused") {
    return { text: "Bible · paused by you", tooltip: `Background sync paused. ${tip}`, tone: "muted" };
  }
  if (s.state === "scanning" && s.current) {
    const part = s.current.parts > 1 ? ` (part ${s.current.part} of ${s.current.parts})` : "";
    const tier = s.current.tier === "ai" ? "AI" : "local";
    return {
      text: `Bible · checking ${clip(s.current.title)}${part} · ${tier}`,
      tooltip: `${tier === "AI" ? `Asking ${s.modelLabel ?? "the AI"} about this part only.` : "Checking names locally (no AI)."} ${tip}`,
      tone: "busy",
    };
  }
  if (s.state === "starting") {
    // Honest while warming up: say up front that the AI tier won't run (QA r4).
    if (s.aiReason === "offline" || s.aiReason === "no_key" || s.aiReason === "mode_local") {
      return {
        text: `Bible · ${aiReasonText(s.aiReason, s)}`,
        tooltip: `Local name checks start about a minute after the project opens. ${aiPauseLine(s.aiReason, s)}`,
        tone: "muted",
      };
    }
    return { text: "Bible · background sync starting", tooltip: "Starts about a minute after the project opens.", tone: "muted" };
  }
  if (s.aiReason === "queue_full" || s.aiReason === "budget" || s.aiReason === "breaker") {
    return { text: `Bible · ${aiReasonText(s.aiReason, s)}`, tooltip: tip, tone: "warn" };
  }
  if (s.aiReason) {
    return { text: `Bible · ${aiReasonText(s.aiReason, s)}`, tooltip: `${progress(s)} · ${tip}`, tone: "muted" };
  }
  if (!checkableChapters(s)) return { text: "Bible · no chapters to check", tooltip: tip, tone: "muted" };
  return { text: `Bible ✓ ${progress(s)}`, tooltip: tip, tone: "ok" };
}

function clip(title: string, max = 28): string {
  const t = title.trim() || "Untitled";
  return t.length > max ? `${t.slice(0, max - 1).trimEnd()}…` : t;
}

const LOCAL_REASON: Record<string, string> = {
  offline: "AI offline",
  no_key: "no API key",
  mode_local: "AI checks off",
  import_hold: "waiting for your OK",
  ollama_off: "Ollama background checks off",
  breaker: "AI paused after errors",
  budget: "daily limit reached",
  queue_full: "review queue full",
};

function when(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

/** One line per chapter for the Background sync panel. */
export function chapterLine(c: ChapterScanSummary): string {
  const parts = c.parts > 1 ? ` · ${c.parts} parts` : "";
  const progressParts =
    c.parts > 1 && c.partsDone ? ` · ${c.partsDone} of ${c.parts} parts done` : parts;
  switch (c.kind) {
    case "hidden":
      return "Hidden from AI · skipped";
    case "empty":
      return "Empty · nothing to check";
    case "waiting_edit":
      return `Waiting while you edit (or a quiet update is pending)${parts}`;
    case "waiting":
      return `Waiting for a check${progressParts}`;
    case "failed": {
      const why = (c.reason ?? "").replace(/^error:/, "").trim();
      const retry = c.retryAt ? ` · retry ${when(c.retryAt)}` : " · will retry";
      return `AI check failed${why ? ` (${why})` : ""}${retry}${progressParts}`;
    }
    case "local": {
      const why = LOCAL_REASON[c.reason ?? ""];
      return `Checked locally · AI check pending${why ? ` (${why})` : ""}${progressParts}`;
    }
    case "ai":
      return `AI-checked${c.aiModel ? ` · ${c.aiModel}` : ""}${c.aiAt ? ` · ${when(c.aiAt)}` : ""}${parts}`;
    case "ai_not_needed":
      return `Checked locally · no new names${parts}`;
  }
}

/** Token estimate: "7", "210", "3.8k", "12k" (never false precision like "206"). */
export function tokens(n: number): string {
  const v = Math.max(0, Math.round(n));
  if (v < 100) return String(v);
  if (v < 995) return String(Math.round(v / 10) * 10);
  return `${(v / 1000).toFixed(v < 9_950 ? 1 : 0)}k`;
}

/** Today line of the panel: used of limit, tokens labelled as estimates. */
export function todayLine(s: BibleScanStatus): string {
  const t = s.today;
  const used =
    t.aiCalls > t.cap
      ? `${t.aiCalls} (limit ${t.cap} reached, resumes tomorrow)`
      : t.aiCalls === t.cap
        ? `${t.aiCalls} of ${t.cap} (daily limit reached, resumes tomorrow)`
        : `${t.aiCalls} of ${t.cap}`;
  const est =
    t.aiCalls > 0 || t.estIn > 0
      ? ` · ~${tokens(t.estIn)} tokens sent, ~${tokens(t.estOut)} received (estimated from text length; your provider's bill may differ)`
      : "";
  return `AI checks today: ${used}${est}`;
}

/** Auto-create line: "4 of 20", or an explicit sentence when the limit is 0 or reached. */
export function autoCreatesLine(t: Pick<Today, "autoCreates" | "autoCap">): string {
  if (t.autoCap <= 0) {
    const earlier = t.autoCreates > 0 ? `; ${t.autoCreates} added earlier today` : "";
    return `Adding new cards automatically is off (limit 0 in Settings${earlier}). New names go to Review.`;
  }
  if (t.autoCreates > t.autoCap) {
    return `Daily limit for new cards reached (${t.autoCreates} added today, limit ${t.autoCap}). New names go to Review until tomorrow.`;
  }
  if (t.autoCreates === t.autoCap) {
    return `Daily limit for new cards reached (${t.autoCreates} of ${t.autoCap}). New names go to Review until tomorrow.`;
  }
  return `New cards added automatically today: ${t.autoCreates} of ${t.autoCap}. After that, new names go to Review.`;
}

export type RecheckEstimate = {
  parts: number;
  estInTokens: number;
  maxOutTokens: number;
  callsLeftToday: number;
  hidden: number;
  model: string | null;
};

/** Re-check all confirm text (estimates labelled; days from calls left today + daily limit). */
export function recheckConfirmText(e: RecheckEstimate, cap: number): string {
  const perDay = Math.max(1, cap);
  if (e.parts <= 0) return "There are no chapter parts to check. Chapters hidden from AI are always skipped.";
  const out: string[] = [];
  out.push(`${plural(e.parts, "part")} will be asked again, one at a time${e.model ? `, with ${e.model}` : ""}.`);
  out.push(
    `~${tokens(e.estInTokens)} tokens sent and at most ~${tokens(e.maxOutTokens)} received (estimated from text length; your provider's bill may differ).`,
  );
  const left = Math.max(0, e.callsLeftToday);
  if (left >= e.parts) {
    out.push(`${left} of ${cap} AI checks left today, enough for all of them.`);
  } else if (left === 0) {
    const days = Math.ceil(e.parts / perDay);
    out.push(`No AI checks left today (limit ${cap}), so this starts tomorrow and takes about ${plural(days, "day")}.`);
  } else {
    const rest = e.parts - left;
    const next = Math.ceil(rest / perDay);
    out.push(
      `${left} of ${cap} AI checks left today; the other ${plural(rest, "part")} continue over the next ${plural(next, "day")} (about ${plural(next + 1, "day")} in total).`,
    );
  }
  if (e.hidden) out.push(`${plural(e.hidden, "chapter")} hidden from AI ${e.hidden === 1 ? "stays" : "stay"} skipped.`);
  out.push("Existing cards are never changed.");
  return out.join(" ");
}
