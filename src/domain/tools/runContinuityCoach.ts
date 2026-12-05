import { getRewriteSourceText, getRecentEditorText } from "@/lib/editorRegistry";
import { runGeneration } from "@/domain/history/runGeneration";
import {
  buildContinuityPrompt,
  CONTINUITY_SYSTEM,
  sanitizeContinuityNotes,
  windowPassage,
} from "@/domain/tools/buildContinuityPrompt";
import {
  captureToolSource,
  resolveToolSource,
} from "@/domain/tools/resolveToolSource";
import { useBibleStore } from "@/stores/bibleStore";
import { useHistoryStore } from "@/stores/historyStore";
import { useProjectStore } from "@/stores/projectStore";
import { useSettingsStore } from "@/stores/settingsStore";
import { useSparkSettings } from "@/stores/sparkSettings";

function passageForCoach(explicit?: string): string {
  if (explicit?.trim()) return windowPassage(explicit.trim());

  // One-shot freeze (toolbar / More Tools) — same pattern as Feedback/Sensory.
  const settings = useSparkSettings.getState();
  if (!settings.pendingSource?.text?.trim()) {
    const captured = captureToolSource(settings.pendingSource);
    if (captured?.text?.trim()) settings.setPendingSource(captured);
  }
  const frozen = resolveToolSource({
    pending: useSparkSettings.getState().pendingSource,
    allowCursorExpand: true,
  });
  if (frozen?.text?.trim()) return windowPassage(frozen.text.trim());

  const sel = getRewriteSourceText()?.text.trim();
  if (sel) return windowPassage(sel);
  // Research / exclude-from-AI docs must not silently feed Continuity (like Feedback/Write).
  const activeDoc = useProjectStore.getState().activeDocument();
  if (activeDoc?.excludeFromAi) return "";
  return windowPassage(getRecentEditorText(1200) || "");
}

/**
 * Continuity Coach — advisory History card only. Never mutates manuscript/Bible.
 * Returns the card content text (not the card id).
 */
export async function runContinuityCoach(options?: {
  text?: string;
}): Promise<string> {
  const text = passageForCoach(options?.text);
  if (!text.trim()) {
    throw new Error("Select a passage or write some prose first.");
  }

  const bibleEnabled = useBibleStore.getState().enabled;
  const settings = useSettingsStore.getState();
  const userPrompt = buildContinuityPrompt(text, {
    hasBibleHint: bibleEnabled,
  });

  const cardId = await runGeneration({
    tool: "continuity",
    label: "Continuity Coach",
    userPrompt,
    useBible: true,
    // Slim cast/world/timeline — passage already carries prose voice.
    bibleFormat: { mode: "slim", maxWords: 700, contextText: text },
    system: CONTINUITY_SYSTEM,
    temperature: 0.35,
    maxTokens: Math.min(1200, settings.defaultMaxTokens + 400),
    beforeSnippet: text.slice(0, 400),
  });

  const card = useHistoryStore.getState().cards.find((c) => c.id === cardId);
  const raw = (card?.content ?? "").trim();
  const sanitized = sanitizeContinuityNotes(raw).trim();
  if (card && sanitized !== raw) {
    useHistoryStore.getState().updateCard(cardId, { content: sanitized });
  }
  return sanitized;
}
