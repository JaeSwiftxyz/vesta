import { useEffect, useMemo, useState } from "react";
import { fetchHealth, fetchModels } from "./api";
import { ChatWindow } from "./components/ChatWindow";
import { Composer } from "./components/Composer";
import { CostBadge } from "./components/CostBadge";
import { ModelSelect } from "./components/ModelSelect";
import { Sidebar } from "./components/Sidebar";
import { SystemPrompt } from "./components/SystemPrompt";
import { useChats } from "./hooks/useChats";
import { useStreamChat } from "./hooks/useStreamChat";
import type { VeniceModel } from "./types";

const FALLBACK_DEFAULT = "deepseek-v4-1-flash-1017-uncensored";

export default function App() {
  const [models, setModels] = useState<VeniceModel[]>([]);
  const [defaultModel, setDefaultModel] = useState(FALLBACK_DEFAULT);
  const [bootError, setBootError] = useState<string | null>(null);
  const [hasKey, setHasKey] = useState(true);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [showSystem, setShowSystem] = useState(false);

  const {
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
  } = useChats(defaultModel);

  const { streaming, error, setError, send, stop } = useStreamChat();

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const health = await fetchHealth();
        if (cancelled) return;
        setHasKey(health.hasKey);
        if (!health.hasKey) {
          setBootError(
            "No API key yet. Open the .env file in the project folder and paste your Venice key after VENICE_API_KEY="
          );
          return;
        }
        const data = await fetchModels();
        if (cancelled) return;
        setModels(data.models);
        setDefaultModel(data.defaultModel || FALLBACK_DEFAULT);
        setBootError(null);
      } catch (err) {
        if (cancelled) return;
        setBootError(err instanceof Error ? err.message : "Could not load models.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const selectedModel = useMemo(() => {
    const id = activeChat?.model || defaultModel;
    return models.find((m) => m.id === id) || null;
  }, [models, activeChat?.model, defaultModel]);

  useEffect(() => {
    if (!ready || !activeChat || !models.length) return;
    const exists = models.some((m) => m.id === activeChat.model);
    if (!exists) updateActive({ model: defaultModel });
  }, [ready, activeChat, models, defaultModel, updateActive]);

  return (
    <div className="app-shell">
      <Sidebar
        chats={chats}
        activeId={activeId}
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        onSelect={setActiveId}
        onNew={() => createChat(selectedModel?.id || defaultModel)}
        onRename={renameChat}
        onDelete={deleteChat}
      />

      <main className="main">
        <header className="topbar">
          <button
            type="button"
            className="btn btn-ghost menu-btn"
            onClick={() => setSidebarOpen(true)}
            aria-label="Open chats"
          >
            Chats
          </button>

          <div className="topbar-center">
            <ModelSelect
              models={models}
              value={activeChat?.model || defaultModel}
              disabled={streaming || !hasKey}
              onChange={(id) => updateActive({ model: id })}
            />
            <button
              type="button"
              className={`btn btn-ghost ${showSystem ? "active" : ""}`}
              onClick={() => setShowSystem((v) => !v)}
            >
              System
            </button>
          </div>

          {activeChat && (
            <CostBadge usage={activeChat.usage} pricing={selectedModel?.pricing} />
          )}
        </header>

        {showSystem && activeChat && (
          <div className="system-wrap">
            <SystemPrompt
              value={activeChat.systemPrompt}
              disabled={streaming}
              onChange={(value) => updateActive({ systemPrompt: value })}
            />
          </div>
        )}

        {(bootError || error) && (
          <div className="banner" role="alert">
            <span>{error || bootError}</span>
            {error && (
              <button type="button" className="btn btn-ghost tiny" onClick={() => setError(null)}>
                Dismiss
              </button>
            )}
          </div>
        )}

        <ChatWindow messages={activeChat?.messages || []} streaming={streaming} />

        <Composer
          disabled={!ready || !hasKey || !activeChat}
          streaming={streaming}
          supportsVision={Boolean(selectedModel?.supportsVision)}
          onStop={stop}
          onSend={(text, images) => {
            if (!activeChat) return;
            maybeAutoTitle(text);
            void send({
              model: activeChat.model || defaultModel,
              systemPrompt: activeChat.systemPrompt,
              history: activeChat.messages,
              userText: text,
              images,
              onMessages: setMessages,
              onUsage: (promptTokens, completionTokens) =>
                appendUsage({ promptTokens, completionTokens }),
            });
          }}
        />
      </main>
    </div>
  );
}
