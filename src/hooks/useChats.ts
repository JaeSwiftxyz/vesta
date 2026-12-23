import { standalone } from "../config/mode";
import { flushPendingWrites, readRecord, writeRecord } from "../lib/indexedDb";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { loadFileStore, loadLocalStore, saveFileStore, saveLocalStore } from "../lib/storage";
import { conversationKey } from "../lib/tokens";
import type { ChatMessage, ChatSession, ChatsStore, ReplyUsage, TokenUsage } from "../types";

function uid(): string {
  return crypto.randomUUID();
}

function blankChat(model: string): ChatSession {
  const now = Date.now();
  return {
    id: uid(),
    title: "New chat",
    model,
    systemPrompt: "",
    messages: [],
    usage: { promptTokens: 0, completionTokens: 0 },
    createdAt: now,
    updatedAt: now,
  };
}

export function useChats(defaultModel: string) {
  const [chats, setChats] = useState<ChatSession[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const saveTimer = useRef<number | null>(null);
  const latest = useRef<ChatsStore>({ chats: [], activeId: null });
  latest.current = { chats, activeId };

  const defaultModelRef = useRef(defaultModel);
  defaultModelRef.current = defaultModel;

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const idbStore = standalone ? (await readRecord<ChatsStore>("chats") ?? null) : null;
      const localStore = loadLocalStore();
      const local = standalone ? pickFresher(idbStore, localStore) : localStore;
      const file = standalone ? null : await loadFileStore();
      const store = pickFresher(local, file);
      if (cancelled) return;

      if (store && store.chats.length) {
        setChats(store.chats);
        setActiveId(store.activeId || store.chats[0].id);
      } else {
        const first = blankChat(
          defaultModelRef.current
        );
        setChats([first]);
        setActiveId(first.id);
      }
      setReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useLayoutEffect(() => {
    if (!ready) return;
    const store: ChatsStore = { chats, activeId };
    if (standalone) {
      saveLocalStore(store);
      void writeRecord("chats", store);
      return;
    }
    saveLocalStore(store);
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      void saveFileStore(store);
    }, 400);
  }, [chats, activeId, ready]);

  useEffect(() => {
    if (!ready || !standalone) return;
    const flush = () => {
      saveLocalStore(latest.current);
      void writeRecord("chats", latest.current);
      flushPendingWrites();
    };
    const onHide = () => {
      if (document.visibilityState === "hidden") flush();
    };
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", onHide);
    };
  }, [ready]);

  const activeChat = useMemo(
    () => chats.find((c) => c.id === activeId) || null,
    [chats, activeId]
  );

  function createChat(model: string) {
    const chat = blankChat(model || defaultModel);
    setChats((prev) => [chat, ...prev]);
    setActiveId(chat.id);
  }

  function renameChat(id: string, title: string) {
    const next = title.trim() || "Untitled chat";
    setChats((prev) =>
      prev.map((c) => (c.id === id ? { ...c, title: next, updatedAt: Date.now() } : c))
    );
  }

  function deleteChat(id: string) {
    setChats((prev) => {
      const remaining = prev.filter((c) => c.id !== id);
      if (!remaining.length) {
        const fallback = blankChat(defaultModel);
        setActiveId(fallback.id);
        return [fallback];
      }
      if (activeId === id) setActiveId(remaining[0].id);
      return remaining;
    });
  }

  // Only adds. A chat that is already here is never overwritten.
  function restoreChats(incoming: ChatSession[]) {
    const seen = new Set(latest.current.chats.map((c) => c.id));
    const added = incoming.filter((c) => !seen.has(c.id) && !!seen.add(c.id));
    if (added.length) setChats((prev) => [...prev, ...added]);
    return added;
  }

  function updateActive(patch: Partial<ChatSession>) {
    if (!activeId) return;
    setChats((prev) =>
      prev.map((c) => (c.id === activeId ? { ...c, ...patch, updatedAt: Date.now() } : c))
    );
  }

  function setMessages(messages: ChatMessage[]) {
    updateActive({ messages });
  }

  function appendUsage(delta: ReplyUsage) {
    if (!activeId) return;
    setChats((prev) =>
      prev.map((c) => {
        if (c.id !== activeId) return c;
        const usage: TokenUsage = c.usage || { promptTokens: 0, completionTokens: 0 };
        const messages = c.messages.map((message, index) =>
          index === c.messages.length - 1 && message.role === "assistant"
            ? {
                ...message,
                costUsd: delta.costUsd,
                costUnknown: delta.costUnknown,
                usage: {
                  promptTokens: delta.promptTokens,
                  completionTokens: delta.completionTokens,
                },
              }
            : message
        );
        return {
          ...c,
          messages,
          usage: {
            promptTokens: usage.promptTokens + delta.promptTokens,
            completionTokens: usage.completionTokens + delta.completionTokens,
          },
          // Unknown-priced replies add 0 to the running totals, since
          // there is no known rate to add. The last reply badge still
          // shows "Unknown" rather than $0, see lastReplyCostUnknown.
          spentUsd: (c.spentUsd || 0) + delta.costUsd,
          lastReplyUsd: delta.costUsd,
          lastReplyCostUnknown: delta.costUnknown,
          meterTokens: delta.promptTokens + delta.completionTokens || undefined,
          meterKey: conversationKey(c.systemPrompt, messages),
          updatedAt: Date.now(),
        };
      })
    );
  }

  function maybeAutoTitle(firstUserText: string) {
    if (!activeChat || activeChat.title !== "New chat") return;
    const title = firstUserText.replace(/\s+/g, " ").trim().slice(0, 42) || "New chat";
    renameChat(activeChat.id, title);
  }

  return {
    ready,
    chats,
    activeId,
    activeChat,
    setActiveId,
    createChat,
    renameChat,
    deleteChat,
    restoreChats,
    updateActive,
    setMessages,
    appendUsage,
    maybeAutoTitle,
  };
}

function pickFresher(a: ChatsStore | null, b: ChatsStore | null): ChatsStore | null {
  if (!a) return b;
  if (!b) return a;
  const aTime = Math.max(0, ...a.chats.map((c) => c.updatedAt || 0));
  const bTime = Math.max(0, ...b.chats.map((c) => c.updatedAt || 0));
  return bTime > aTime ? b : a;
}
