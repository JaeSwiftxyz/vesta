import { useEffect, useMemo, useRef, useState } from "react";
import { loadFileStore, loadLocalStore, saveFileStore, saveLocalStore } from "../lib/storage";
import type { ChatMessage, ChatSession, ChatsStore, TokenUsage } from "../types";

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

  const defaultModelRef = useRef(defaultModel);
  defaultModelRef.current = defaultModel;

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const local = loadLocalStore();
      const file = await loadFileStore();
      const store = pickFresher(local, file);
      if (cancelled) return;

      if (store && store.chats.length) {
        setChats(store.chats);
        setActiveId(store.activeId || store.chats[0].id);
      } else {
        const first = blankChat(
          defaultModelRef.current || "deepseek-v4-1-flash-1017-uncensored"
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

  useEffect(() => {
    if (!ready) return;
    const store: ChatsStore = { chats, activeId };
    saveLocalStore(store);
    if (saveTimer.current) window.clearTimeout(saveTimer.current);
    saveTimer.current = window.setTimeout(() => {
      void saveFileStore(store);
    }, 400);
  }, [chats, activeId, ready]);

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

  function updateActive(patch: Partial<ChatSession>) {
    if (!activeId) return;
    setChats((prev) =>
      prev.map((c) => (c.id === activeId ? { ...c, ...patch, updatedAt: Date.now() } : c))
    );
  }

  function setMessages(messages: ChatMessage[]) {
    updateActive({ messages });
  }

  function appendUsage(delta: TokenUsage) {
    if (!activeId) return;
    setChats((prev) =>
      prev.map((c) =>
        c.id === activeId
          ? {
              ...c,
              usage: {
                promptTokens: c.usage.promptTokens + delta.promptTokens,
                completionTokens: c.usage.completionTokens + delta.completionTokens,
              },
              updatedAt: Date.now(),
            }
          : c
      )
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
