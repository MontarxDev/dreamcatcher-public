import { create } from "zustand";
import { persist } from "zustand/middleware";

/** Cap messages per thread so localStorage does not grow without bound. */
export const MAX_MESSAGES_PER_THREAD = 100;
/** Soft cap on persisted threads (partialize keeps this many). */
export const MAX_CHAT_THREADS = 40;
/** Warn when project-scoped thread count approaches the global cap. */
export const CHAT_THREAD_CAP_WARN_AT = 35;

export type ChatMessage = {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  createdAt: string;
};

export type ChatThread = {
  id: string;
  projectId: string | null;
  title: string;
  messages: ChatMessage[];
  updatedAt: string;
};

function capThreadMessages(messages: ChatMessage[]): ChatMessage[] {
  if (messages.length <= MAX_MESSAGES_PER_THREAD) return messages;
  return messages.slice(-MAX_MESSAGES_PER_THREAD);
}

type ChatState = {
  threads: ChatThread[];
  activeThreadId: string | null;
  busy: boolean;
  /** In-flight generation abort (session-only, not persisted). */
  activeAbort: AbortController | null;
  pendingDraft: string | null;
  setPendingDraft: (text: string | null) => void;
  ensureThread: (projectId: string | null) => string;
  newChat: (projectId: string | null) => string;
  setActiveThread: (id: string) => void;
  /** Threads for a project, newest first. */
  threadsForProject: (projectId: string | null) => ChatThread[];
  addMessage: (
    threadId: string,
    role: ChatMessage["role"],
    content: string,
  ) => string;
  setMessageContent: (threadId: string, messageId: string, content: string) => void;
  appendToMessage: (threadId: string, messageId: string, chunk: string) => void;
  setBusy: (busy: boolean) => void;
  setAbort: (controller: AbortController | null) => void;
  /** Abort in-flight chat generation and clear busy. */
  cancelActive: () => void;
  clearActive: () => void;
  activeThread: () => ChatThread | null;
};

function emptyThread(projectId: string | null): ChatThread {
  const id = crypto.randomUUID();
  return {
    id,
    projectId,
    title: "New chat",
    messages: [],
    updatedAt: new Date().toISOString(),
  };
}

export const useChatStore = create<ChatState>()(
  persist(
    (set, get) => ({
      threads: [],
      activeThreadId: null,
      busy: false,
      activeAbort: null,
      pendingDraft: null,
      setPendingDraft: (text) => set({ pendingDraft: text }),

      ensureThread: (projectId) => {
        const { threads, activeThreadId } = get();
        const active = threads.find((t) => t.id === activeThreadId);
        if (active && active.projectId === projectId) return active.id;
        const existing = threads.find((t) => t.projectId === projectId);
        if (existing) {
          set({ activeThreadId: existing.id });
          return existing.id;
        }
        const thread = emptyThread(projectId);
        set({
          threads: [thread, ...threads],
          activeThreadId: thread.id,
        });
        return thread.id;
      },

      newChat: (projectId) => {
        const thread = emptyThread(projectId);
        set((state) => ({
          threads: [thread, ...state.threads].slice(0, MAX_CHAT_THREADS),
          activeThreadId: thread.id,
        }));
        return thread.id;
      },

      setActiveThread: (id) => set({ activeThreadId: id }),

      threadsForProject: (projectId) =>
        get()
          .threads.filter((t) => t.projectId === projectId)
          .sort(
            (a, b) =>
              new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
          ),

      addMessage: (threadId, role, content) => {
        const id = crypto.randomUUID();
        const msg: ChatMessage = {
          id,
          role,
          content,
          createdAt: new Date().toISOString(),
        };
        set((state) => ({
          threads: state.threads.map((t) => {
            if (t.id !== threadId) return t;
            const title =
              t.messages.length === 0 && role === "user"
                ? content.slice(0, 40) || "New chat"
                : t.title;
            return {
              ...t,
              title,
              messages: capThreadMessages([...t.messages, msg]),
              updatedAt: new Date().toISOString(),
            };
          }),
        }));
        return id;
      },

      setMessageContent: (threadId, messageId, content) =>
        set((state) => ({
          threads: state.threads.map((t) =>
            t.id !== threadId
              ? t
              : {
                  ...t,
                  messages: t.messages.map((m) =>
                    m.id === messageId ? { ...m, content } : m,
                  ),
                  updatedAt: new Date().toISOString(),
                },
          ),
        })),

      appendToMessage: (threadId, messageId, chunk) =>
        set((state) => ({
          threads: state.threads.map((t) =>
            t.id !== threadId
              ? t
              : {
                  ...t,
                  messages: t.messages.map((m) =>
                    m.id === messageId
                      ? { ...m, content: m.content + chunk }
                      : m,
                  ),
                  updatedAt: new Date().toISOString(),
                },
          ),
        })),

      setBusy: (busy) => set({ busy }),

      setAbort: (controller) => {
        if (get().activeAbort === controller) return;
        set({ activeAbort: controller });
      },

      cancelActive: () => {
        get().activeAbort?.abort();
        set({ activeAbort: null, busy: false });
      },

      clearActive: () => {
        const { activeThreadId } = get();
        if (!activeThreadId) return;
        set((state) => ({
          threads: state.threads.map((t) =>
            t.id === activeThreadId
              ? { ...t, messages: [], title: "New chat" }
              : t,
          ),
        }));
      },

      activeThread: () => {
        const { threads, activeThreadId } = get();
        return threads.find((t) => t.id === activeThreadId) ?? null;
      },
    }),
    {
      name: "dreamcatcher.chat",
      partialize: (s) => ({
        threads: s.threads.slice(0, MAX_CHAT_THREADS).map((t) => ({
          ...t,
          messages: capThreadMessages(t.messages),
        })),
        activeThreadId: s.activeThreadId,
      }),
    },
  ),
);
