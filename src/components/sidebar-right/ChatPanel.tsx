import { MarkdownText } from "@/components/ui/MarkdownText";
import { useEffect, useRef, useState } from "react";
import { MicButton } from "@/components/voice/MicButton";
import { TextareaDictationOverlay } from "@/components/voice/TextareaDictationOverlay";
import { VoiceFieldFrame } from "@/components/voice/VoiceFieldFrame";
import { aiOfflineHint, useCanUseAi } from "@/ai/canUseAi";
import {
  applyChatEditActionResult,
  describeChatEditAction,
  getChatSelectionAnchor,
  parseChatEditActions,
  resolveChatReplaceTarget,
  withSelectionAnchor,
  proseForEditorInsert,
  stripChatEditActionsFence,
  type ChatEditAction,
  type ChatReplaceTarget,
} from "@/domain/chat/chatEditActions";
import { sendChatMessage } from "@/domain/chat/sendChatMessage";
import { cn } from "@/lib/utils";
import { insertIntoEditor } from "@/lib/editorRegistry";
import {
  CHAT_THREAD_CAP_WARN_AT,
  MAX_CHAT_THREADS,
  useChatStore,
} from "@/stores/chatStore";
import { useProjectStore } from "@/stores/projectStore";
import { toast } from "@/stores/toastStore";
import { BookPlus, CornerDownRight, LoaderCircle, Plus, Send, Square, X } from "lucide-react";
import { useAnalyzeStore } from "@/stores/analyzeStore";

/** Display prose only — hide raw ```json action fences from the bubble. */
function displayMessageContent(content: string, role: string): string {
  if (role !== "assistant") return content;
  return stripChatEditActionsFence(content);
}

function formatThreadDate(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    return d.toLocaleDateString(undefined, {
      month: "short",
      day: "numeric",
    });
  } catch {
    return "";
  }
}

/** Exact text being replaced (or inserted) and the replacement — nothing else. */
function ChatEditBeforeAfter({
  before,
  beforeLabel,
  after,
}: {
  before?: string;
  beforeLabel?: string;
  after: string;
}) {
  return (
    <span className="mt-1 block space-y-1 text-xs">
      {before != null && (
        <span className="block">
          <span className="block text-[var(--dc-ink-muted)]">{beforeLabel ?? "Before"}</span>
          <span
            data-testid="chat-edit-before"
            className="dc-diff-del block max-h-28 overflow-auto whitespace-pre-wrap break-words rounded-md border border-[var(--dc-border)] px-2 py-1"
          >
            {before}
          </span>
        </span>
      )}
      <span className="block">
        <span className="block text-[var(--dc-ink-muted)]">{before != null ? "Becomes" : "Text to insert"}</span>
        <span
          data-testid="chat-edit-after"
          className="dc-diff-add block max-h-28 overflow-auto whitespace-pre-wrap break-words rounded-md border border-[var(--dc-border)] px-2 py-1"
        >
          {after}
        </span>
      </span>
    </span>
  );
}

export function ChatPanel() {
  const analyzeRunning = useAnalyzeStore((s) => s.phase === "running");
  const projectId = useProjectStore((s) => s.activeProjectId);
  const project = useProjectStore((s) => s.activeProject());
  const ensureThread = useChatStore((s) => s.ensureThread);
  const newChat = useChatStore((s) => s.newChat);
  const setActiveThread = useChatStore((s) => s.setActiveThread);
  const threadsForProject = useChatStore((s) => s.threadsForProject);
  const activeThread = useChatStore((s) => s.activeThread);
  const totalThreads = useChatStore((s) => s.threads.length);
  const busy = useChatStore((s) => s.busy);
  const cancelActive = useChatStore((s) => s.cancelActive);
  const pendingDraft = useChatStore((s) => s.pendingDraft);
  const setPendingDraft = useChatStore((s) => s.setPendingDraft);
  const canChat = useCanUseAi();
  const [draft, setDraft] = useState("");
  const [allowEdits, setAllowEdits] = useState(false);
  /** Full Story Bible injection (default slim for tokens). */
  const [fullBible, setFullBible] = useState(false);
  /** Multi-select checklist for proposed chat edits (null = closed). */
  const [editReview, setEditReview] = useState<{
    actions: ChatEditAction[];
    selected: boolean[];
    /** replace_editor: what the live chapter holds right now (null = other action types). */
    targets: (ChatReplaceTarget | null)[];
  } | null>(null);
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    ensureThread(projectId);
  }, [projectId, ensureThread]);

  useEffect(() => {
    if (pendingDraft == null) return;
    setDraft(pendingDraft);
    setPendingDraft(null);
    queueMicrotask(() => inputRef.current?.focus());
  }, [pendingDraft, setPendingDraft]);

  const thread = activeThread();
  const messages = thread?.messages ?? [];
  const projectThreads = threadsForProject(projectId);
  const nearCap = totalThreads >= CHAT_THREAD_CAP_WARN_AT;

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages.length, messages[messages.length - 1]?.content]);

  const onSend = async (text?: string) => {
    const payload = (text ?? draft).trim();
    if (!payload || busy) return;
    setDraft("");
    await sendChatMessage(payload, { allowEdits, fullBible });
  };

  const openEditReview = (content: string, messageId?: string) => {
    const actions = withSelectionAnchor(
      parseChatEditActions(content),
      messageId ? getChatSelectionAnchor(messageId) : undefined,
    );
    if (actions.length === 0) {
      toast("No structured edit proposals in this reply", "error");
      return;
    }
    // Resolve every in-place replace against the live chapter NOW, so the
    // dialog shows the exact text that will be swapped (or why it can't be).
    const targets = actions.map((a) =>
      a.type === "replace_editor" ? resolveChatReplaceTarget(a) : null,
    );
    setEditReview({
      actions,
      targets,
      selected: actions.map((_, i) => targets[i] == null || targets[i]!.ok),
    });
  };

  const applySelectedEdits = () => {
    if (!editReview) return;
    const chosen = editReview.actions
      .map((a, i) => ({ a, t: editReview.targets[i] }))
      .filter((_, i) => editReview.selected[i]);
    if (chosen.length === 0) {
      toast("Select at least one action", "error");
      return;
    }
    // Each in-place replace re-finds its text by content (not by a stale
    // position) and refuses if it no longer equals what the preview showed.
    const results = chosen.map(({ a, t }) =>
      applyChatEditActionResult(a, {
        expectedBefore: a.type === "replace_editor" && t?.ok ? t.before : undefined,
      }),
    );
    setEditReview(null);
    const failed = results.filter((r) => !r.ok);
    toast(
      results.map((r) => r.message).join(" · "),
      failed.length === results.length ? "error" : "success",
    );
  };

  const onNewChat = () => {
    if (totalThreads >= MAX_CHAT_THREADS - 1) {
      toast(
        `Near thread cap (${MAX_CHAT_THREADS}). Oldest chats may be dropped from storage.`,
        "info",
        { ttlMs: 5000 },
      );
    }
    newChat(projectId);
  };

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between gap-2 border-b border-[var(--dc-border)] px-3 py-2">
        <div className="min-w-0 flex-1">
          <p className="truncate text-xs text-[var(--dc-ink-muted)]">
            {project ? `Chat · ${project.name}` : "Chat · no project"}
          </p>
          {projectThreads.length > 0 && (
            <label className="mt-1 block min-w-0">
              <span className="sr-only">Chat thread</span>
              <select
                className="w-full max-w-full truncate rounded-md border border-[var(--dc-border)] bg-transparent px-1.5 py-0.5 text-xs text-[var(--dc-ink)]"
                value={thread?.id ?? ""}
                onChange={(e) => {
                  if (e.target.value) setActiveThread(e.target.value);
                }}
                aria-label="Chat threads"
              >
                {projectThreads.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title || "New chat"}
                    {t.updatedAt ? ` · ${formatThreadDate(t.updatedAt)}` : ""}
                  </option>
                ))}
              </select>
            </label>
          )}
          {nearCap && (
            <p className="mt-0.5 text-xs text-[var(--dc-caution-text)]">
              Near thread cap ({totalThreads}/{MAX_CHAT_THREADS})
            </p>
          )}
          <label className="mt-1 flex items-center gap-1.5 text-xs text-[var(--dc-ink-muted)]">
            <input
              type="checkbox"
              checked={allowEdits}
              onChange={(e) => setAllowEdits(e.target.checked)}
            />
            Allow edits (confirm before apply)
          </label>
          <label
            className="mt-0.5 flex items-center gap-1.5 text-xs text-[var(--dc-ink-muted)]"
            title="Default is slim Story Bible (cast/world facts). Full includes style, premise, and synopsis."
          >
            <input
              type="checkbox"
              checked={fullBible}
              onChange={(e) => setFullBible(e.target.checked)}
            />
            Full Story Bible
          </label>
        </div>
        <button
          type="button"
          title="New chat"
          aria-label="New chat"
          onClick={onNewChat}
          className="dc-icon-btn-sm shrink-0 hover:bg-[var(--dc-tool-bar)]"
        >
          <Plus className="size-4" />
        </button>
      </div>

      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex -- named scroll region must be keyboard reachable (axe scrollable-region-focusable) */}
      <div tabIndex={0} role="log" aria-label="Chat messages" className="flex-1 space-y-3 overflow-auto p-3">
        {messages.length === 0 ? (
          <p className="text-sm text-[var(--dc-ink-muted)]">
            Start a conversation… Ask anything about your story. Chat uses a
            slim Story Bible by default (toggle Full Story Bible if needed) and
            the last ~300 words in the editor. Enable{" "}
            <strong>Allow edits</strong> so the AI can propose Bible/editor
            changes you confirm. Use the mic to talk instead of typing.
          </p>
        ) : (
          messages.map((m) => {
            const display = m.content
              ? displayMessageContent(m.content, m.role)
              : "";
            const hasEdits =
              m.role === "assistant" &&
              m.content?.trim() &&
              parseChatEditActions(m.content).length > 0;
            return (
              <div
                key={m.id}
                className={cn(
                  "rounded-xl px-3 py-2 text-sm leading-relaxed whitespace-pre-wrap",
                  m.role === "user"
                    ? "ml-4 bg-[var(--dc-chat-user)]"
                    : "mr-2 bg-[var(--dc-chat-assistant)]",
                )}
              >
                {display ? (
                  m.role === "assistant" ? <MarkdownText text={display} className="whitespace-normal" /> : display
                ) : (
                  m.content ? (
                    // Assistant may be only a JSON fence while streaming finishes.
                    <span className="text-[var(--dc-ink-muted)]">…</span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[var(--dc-ink-muted)]">
                      <LoaderCircle className="size-3 animate-spin" />
                      Thinking…
                    </span>
                  )
                )}
                {m.role === "assistant" && m.content?.trim() && (
                  <div className="mt-2 flex flex-wrap justify-end gap-2 border-t border-[var(--dc-well)] pt-1.5">
                    {hasEdits && (
                      <button
                        type="button"
                        className="inline-flex items-center gap-1 rounded-full bg-[var(--dc-edit-chip-bg)] px-2 py-0.5 text-xs text-[var(--dc-edit-chip-fg)] hover:bg-[var(--dc-edit-chip-hover)]"
                        onClick={() => openEditReview(m.content, m.id)}
                      >
                        Review & apply edits
                      </button>
                    )}
                    <button
                      type="button"
                      className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs text-[var(--dc-muted)] hover:bg-[var(--dc-panel)]"
                      title="Turn this answer into Story Bible / outline entries (you review before anything is added)"
                      disabled={analyzeRunning}
                      onClick={() => void useAnalyzeStore.getState().extractFromChat(m.content)}
                    >
                      <BookPlus className="size-3" />
                      Add to Bible / Outline
                    </button>
                    <button
                      type="button"
                      className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs text-[var(--dc-muted)] hover:bg-[var(--dc-panel)]"
                      title="Insert into manuscript at cursor (opt-in)"
                      onClick={() => {
                        const prose = proseForEditorInsert(m.content);
                        if (!prose) {
                          toast("Nothing to insert", "error");
                          return;
                        }
                        if (insertIntoEditor(prose)) {
                          toast("Inserted chat reply into editor", "success");
                        } else {
                          toast("No editor focused", "error");
                        }
                      }}
                    >
                      <CornerDownRight className="size-3" />
                      Insert into editor
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {editReview && (
        <div
          className="fixed inset-0 z-[180] flex items-center justify-center bg-[var(--dc-scrim,rgb(0_0_0/0.68))] p-4"
          role="presentation"
          onClick={() => setEditReview(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="dc-chat-edits-title"
            className="max-h-[min(85vh,34rem)] w-full max-w-md overflow-auto rounded-2xl bg-[var(--dc-panel-solid,#fff)] p-5 shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-start justify-between gap-2">
              <div>
                <h2
                  id="dc-chat-edits-title"
                  className="dc-serif text-lg text-[var(--dc-ink)]"
                >
                  Apply chat edits?
                </h2>
                <p className="mt-1 text-xs text-[var(--dc-ink-muted)]">
                  Choose which proposals to apply. Unchecked actions are skipped.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close"
                className="dc-icon-btn-sm hover:bg-[var(--dc-tool-bar)]"
                onClick={() => setEditReview(null)}
              >
                <X className="size-4" />
              </button>
            </div>
            <ul className="space-y-2">
              {editReview.actions.map((action, i) => {
                const target = editReview.targets[i];
                const blocked = target != null && !target.ok;
                return (
                  <li key={`${action.type}-${i}`}>
                    <label
                      className={cn(
                        "flex items-start gap-2 rounded-lg border border-[var(--dc-border)] px-3 py-2 text-sm",
                        blocked
                          ? "cursor-not-allowed"
                          : "cursor-pointer hover:bg-[var(--dc-tool-bar)]/40",
                      )}
                    >
                      <input
                        type="checkbox"
                        className="mt-0.5"
                        disabled={blocked}
                        checked={editReview.selected[i] ?? false}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setEditReview((prev) => {
                            if (!prev) return prev;
                            const selected = [...prev.selected];
                            selected[i] = checked;
                            return { ...prev, selected };
                          });
                        }}
                      />
                      <span className="min-w-0 flex-1 leading-snug">
                        {action.type === "replace_editor" ? (
                          <>
                            <span className="font-medium">Replace in editor</span>
                            {target?.ok ? (
                              <ChatEditBeforeAfter
                                beforeLabel="Replaces this text"
                                before={target.before}
                                after={action.text}
                              />
                            ) : (
                              <span
                                role="alert"
                                className="mt-1 block rounded-md bg-[var(--dc-warn-bg,#fffbeb)] px-2 py-1 text-xs text-[var(--dc-warn-fg,#78350f)]"
                              >
                                {target?.message}
                              </span>
                            )}
                          </>
                        ) : action.type === "insert_editor" ? (
                          <>
                            <span className="font-medium">Insert into editor at the cursor</span>
                            <ChatEditBeforeAfter after={action.text} />
                          </>
                        ) : (
                          describeChatEditAction(action)
                        )}
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                className="rounded-xl border border-[var(--dc-border)] px-3 py-1.5 text-sm hover:bg-[var(--dc-tool-bar)]"
                onClick={() => setEditReview(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="rounded-xl bg-[var(--dc-ink)] px-3 py-1.5 text-sm text-[var(--dc-panel-solid,#fff)] disabled:opacity-55"
                disabled={!editReview.selected.some(Boolean)}
                onClick={applySelectedEdits}
              >
                Apply selected
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="border-t border-[var(--dc-border)] p-3">
        <div className="flex gap-2">
          <VoiceFieldFrame
            className="min-w-0 flex-1"
            fieldId="chat-draft"
            overlay={
              <TextareaDictationOverlay
                fieldId="chat-draft"
                textareaRef={inputRef}
              />
            }
            mic={
              <MicButton
                fieldId="chat-draft"
                target={{
                  kind: "chat",
                  getDraft: () => draftRef.current,
                  setDraft,
                  send: (text) => onSend(text),
                }}
              />
            }
          >
            <textarea
              ref={inputRef}
              rows={3}
              aria-label="Message to the assistant"
              className="w-full resize-none rounded-xl border border-[var(--dc-border)] bg-transparent px-3 py-2 pr-10 text-sm outline-none focus:ring-2 focus:ring-[var(--dc-accent)]"
              placeholder={
                canChat
                  ? "Ask a question… (Ctrl+Enter to send)"
                  : aiOfflineHint()
              }
              value={draft}
              disabled={busy || !canChat}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                  e.preventDefault();
                  void onSend();
                }
              }}
            />
          </VoiceFieldFrame>
          {busy ? (
            <button
              type="button"
              onClick={() => cancelActive()}
              className="inline-flex items-center justify-center gap-1 self-end rounded-xl border border-[var(--dc-border)] bg-[var(--dc-panel)] px-3 py-2 text-sm text-[var(--dc-ink)] hover:bg-[var(--dc-tool-bar)]"
              aria-label="Cancel"
              title="Cancel generation"
            >
              <Square className="size-3.5 fill-current" />
              Cancel
            </button>
          ) : (
            <button
              type="button"
              disabled={!canChat || !draft.trim()}
              onClick={() => void onSend()}
              className="inline-flex items-center justify-center self-end rounded-xl bg-[var(--dc-ink)] px-3 py-2 text-[var(--dc-panel-solid,#fff)] disabled:opacity-55"
              aria-label="Send"
            >
              <Send className="size-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
