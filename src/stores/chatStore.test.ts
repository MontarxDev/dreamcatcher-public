import { beforeEach, describe, expect, it } from "vitest";
import {
  MAX_CHAT_THREADS,
  MAX_MESSAGES_PER_THREAD,
  useChatStore,
} from "@/stores/chatStore";

describe("chatStore message caps", () => {
  beforeEach(() => {
    useChatStore.setState({
      threads: [],
      activeThreadId: null,
      busy: false,
      activeAbort: null,
      pendingDraft: null,
    });
  });

  it("caps thread messages to last MAX_MESSAGES_PER_THREAD on add", () => {
    const id = useChatStore.getState().newChat("proj-1");
    for (let i = 0; i < MAX_MESSAGES_PER_THREAD + 25; i++) {
      useChatStore.getState().addMessage(id, "user", `msg-${i}`);
    }
    const thread = useChatStore.getState().threads.find((t) => t.id === id);
    expect(thread?.messages).toHaveLength(MAX_MESSAGES_PER_THREAD);
    expect(thread?.messages[0]?.content).toBe("msg-25");
    const msgs = thread?.messages ?? [];
    expect(msgs[msgs.length - 1]?.content).toBe(
      `msg-${MAX_MESSAGES_PER_THREAD + 24}`,
    );
  });

  it("lists threads for project newest first and caps global thread list", () => {
    const a = useChatStore.getState().newChat("p1");
    useChatStore.getState().addMessage(a, "user", "first thread");
    const b = useChatStore.getState().newChat("p1");
    useChatStore.getState().addMessage(b, "user", "second thread");
    useChatStore.getState().newChat("p2");

    const forP1 = useChatStore.getState().threadsForProject("p1");
    expect(forP1).toHaveLength(2);
    expect(forP1[0]?.id).toBe(b);
    expect(forP1[0]?.title).toMatch(/second/i);

    for (let i = 0; i < MAX_CHAT_THREADS + 5; i++) {
      useChatStore.getState().newChat("p-cap");
    }
    expect(useChatStore.getState().threads.length).toBeLessThanOrEqual(
      MAX_CHAT_THREADS,
    );
  });
});
