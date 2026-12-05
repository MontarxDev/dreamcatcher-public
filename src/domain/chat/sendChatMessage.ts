import { callAI } from "@/ai/router";
import {
  chatBibleContextText,
  chatBibleFormatOptions,
  contentHash,
  getCachedFormattedBible,
  getThreadBibleHash,
  resolveChatBibleBlock,
  setThreadBibleHash,
} from "@/domain/chat/chatBibleContext";
import {
  CHAT_EDIT_PROTOCOL,
  setChatSelectionAnchor,
  stripChatEditActionsFence,
} from "@/domain/chat/chatEditActions";
import { STYLE_LINE_PREFIX } from "@/domain/prompt/formatBibleForPrompt";
import {
  getActiveEditorDocumentId,
  getExactEditorSelection,
  getRecentEditorText,
} from "@/lib/editorRegistry";
import { useBibleStore } from "@/stores/bibleStore";
import { useChatStore } from "@/stores/chatStore";
import { useProjectStore } from "@/stores/projectStore";
import { useSettingsStore } from "@/stores/settingsStore";

/** Cap each prior message when building the prompt (tokens). */
const HISTORY_MSG_CHARS = 700;
/** Max prior turns (user+assistant pairs roughly). */
const HISTORY_MSG_COUNT = 12;

function clipHistoryMessage(role: string, content: string): string {
  // Drop JSON action fences from assistant history so protocol doesn't bloat turns.
  const body =
    role === "assistant" ? stripChatEditActionsFence(content) : content.trim();
  if (body.length <= HISTORY_MSG_CHARS) return body;
  return `${body.slice(0, HISTORY_MSG_CHARS - 1)}…`;
}

export type SendChatMessageOpts = {
  allowEdits?: boolean;
  /**
   * When true, inject full Story Bible (default is slim for token efficiency).
   * UI: optional "Full Story Bible" toggle on ChatPanel.
   */
  fullBible?: boolean;
};

/**
 * Send a project-aware chat message (Bible + last ~300 editor words).
 * When allowEdits is true, invite optional fenced JSON actions (user confirms later).
 * Story Bible defaults to slim; full block is injected every turn.
 * Cancel via useChatStore.getState().cancelActive() while busy.
 */
export async function sendChatMessage(
  userText: string,
  opts?: SendChatMessageOpts,
): Promise<void> {
  const text = userText.trim();
  if (!text) return;

  const projectId = useProjectStore.getState().activeProjectId;
  const project = useProjectStore.getState().activeProject();
  const chat = useChatStore.getState();
  const threadId = chat.ensureThread(projectId);
  const settings = useSettingsStore.getState();
  const allowEdits = opts?.allowEdits === true;
  const fullBible = opts?.fullBible === true;

  chat.addMessage(threadId, "user", text);
  const assistantId = chat.addMessage(threadId, "assistant", "");
  // Allow-edits: remember what the writer had selected so "replace the selected
  // text" can be applied in place later (verified again at Apply time).
  const sel =
    allowEdits && !useProjectStore.getState().activeDocument()?.excludeFromAi
      ? getExactEditorSelection()
      : null;
  setChatSelectionAnchor(
    assistantId,
    sel
      ? { from: sel.from, to: sel.to, docId: getActiveEditorDocumentId(), text: sel.text }
      : null,
  );
  const controller = new AbortController();
  chat.setBusy(true);
  chat.setAbort(controller);

  const bible = useBibleStore.getState();
  const formatOpts = chatBibleFormatOptions({ fullBible });
  let bibleSystemSection = "Story Bible: (off or empty)";

  const activeDoc = useProjectStore.getState().activeDocument();
  const recent = activeDoc?.excludeFromAi
    ? ""
    : getRecentEditorText(300);

  // Mention-gate on the question too ("What does the Iron Company want?").
  const gateText = chatBibleContextText(text, recent);
  if (bible.enabled) {
    // Cache key covers data snapshot + format mode + context so mention-gate is stable.
    const cacheKey = contentHash(
      `${fullBible ? "full" : "slim"}|${JSON.stringify(bible.data)}|${gateText}`,
    );
    const formattedBlock = getCachedFormattedBible(cacheKey, () =>
      bible.formatForPrompt(undefined, {
        ...formatOpts,
        contextText: gateText,
      }),
    );
    const blockHash = contentHash(formattedBlock);
    const thread = useChatStore.getState().threads.find((t) => t.id === threadId);
    const priorCount = (thread?.messages ?? []).filter(
      (m) => m.id !== assistantId && m.content.trim(),
    ).length;
    // hasPriorTurns kept for resolveChatBibleBlock API; full bible always injected.
    const hasPriorTurns = priorCount > 1;

    const resolved = resolveChatBibleBlock({
      enabled: true,
      formattedBlock,
      blockHash,
      previousThreadHash: getThreadBibleHash(threadId),
      hasPriorTurns,
    });
    bibleSystemSection = resolved.systemBibleSection;
    // nextThreadHash for metrics / tracking only (never elides bible from request).
    setThreadBibleHash(threadId, resolved.nextThreadHash);
  } else {
    setThreadBibleHash(threadId, null);
  }

  const editProtocol = allowEdits
    ? CHAT_EDIT_PROTOCOL
    : "Chat-only mode: do not claim to edit the manuscript or Story Bible. Suggest text the user can insert themselves.";

  // Explicit instruction only when a style was actually injected above.
  const styleInstruction = bibleSystemSection.includes(STYLE_LINE_PREFIX)
    ? "When you write, rewrite, or continue story prose for the user, match the style described in the Story Bible above."
    : "";

  const system = [
    "You are DreamCatcher Chat, a helpful fiction-writing assistant.",
    "Answer clearly and specifically about the user's project.",
    "Do not invent Bible facts that contradict provided Story Bible context.",
    editProtocol,
    project ? `Project name: ${project.name}` : "No project open.",
    bibleSystemSection,
    styleInstruction,
    sel
      ? `The writer has this text selected in the editor (to change it, use replace_editor with target "selection"):\n"""\n${sel.text.slice(0, 4000)}\n"""`
      : "",
    recent
      ? `Recent editor prose (last ~300 words):\n"""\n${recent}\n"""`
      : "Recent editor prose: (empty)",
  ]
    .filter(Boolean)
    .join("\n\n");

  const thread = useChatStore.getState().threads.find((t) => t.id === threadId);
  const history = (thread?.messages ?? [])
    .filter((m) => m.id !== assistantId && m.content.trim())
    .slice(-HISTORY_MSG_COUNT)
    .map(
      (m) =>
        `${m.role === "user" ? "User" : "Assistant"}: ${clipHistoryMessage(m.role, m.content)}`,
    )
    .join("\n\n");

  const prompt = `${history}\n\nUser: ${text}\n\nAssistant:`;

  try {
    const result = await callAI({
      tool: "chat",
      prompt,
      system,
      options: {
        stream: true,
        temperature: settings.defaultTemperature,
        maxTokens: settings.defaultMaxTokens,
        signal: controller.signal,
        onToken: (full) => {
          useChatStore
            .getState()
            .setMessageContent(threadId, assistantId, full);
        },
      },
    });
    if (result.kind === "text" && result.text) {
      useChatStore
        .getState()
        .setMessageContent(threadId, assistantId, result.text);
    }
  } catch (err) {
    const aborted =
      (err instanceof DOMException && err.name === "AbortError") ||
      (err instanceof Error && err.name === "AbortError") ||
      controller.signal.aborted;
    const current =
      useChatStore
        .getState()
        .threads.find((t) => t.id === threadId)
        ?.messages.find((m) => m.id === assistantId)?.content ?? "";
    if (aborted) {
      useChatStore.getState().setMessageContent(
        threadId,
        assistantId,
        current.trim()
          ? `${current}\n\n[Cancelled]`
          : "[Cancelled]",
      );
    } else {
      const msg = err instanceof Error ? err.message : "Chat failed";
      useChatStore.getState().setMessageContent(
        threadId,
        assistantId,
        current
          ? `${current}\n\n[Error: ${msg}]`
          : `Sorry — ${msg}`,
      );
    }
  } finally {
    const store = useChatStore.getState();
    if (store.activeAbort === controller) {
      store.setAbort(null);
    }
    store.setBusy(false);
  }
}
