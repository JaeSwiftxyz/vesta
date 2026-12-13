import { useEffect, useMemo, useRef, useState } from "react";
import { fetchHealth, fetchModels } from "./api";
import { BalanceBadge } from "./components/BalanceBadge";
import { ChatWindow } from "./components/ChatWindow";
import { Composer } from "./components/Composer";
import { CostBadge } from "./components/CostBadge";
import { Help } from "./components/Help";
import { InfoTip } from "./components/InfoTip";
import { ModelSelect } from "./components/ModelSelect";
import { PresetBar } from "./components/PresetBar";
import { Sidebar } from "./components/Sidebar";
import { Credit, Support } from "./components/Support";
import { useBalance, usePresets, useSpend } from "./hooks/useAccount";
import { useChats } from "./hooks/useChats";
import { useStreamChat } from "./hooks/useStreamChat";
import { downloadChatMarkdown } from "./lib/exportChat";
import { conversationKey, estimateConversationTokens } from "./lib/tokens";
import type { ChatSession, ReplyUsage, VeniceModel } from "./types";

const FALLBACK_DEFAULT = "deepseek-v4-1-flash-1017-uncensored";

export default function App() {
  const [models, setModels] = useState<VeniceModel[]>([]);
  const [defaultModel, setDefaultModel] = useState(FALLBACK_DEFAULT);
  const [bootError, setBootError] = useState<string | null>(null);
  const [hasKey, setHasKey] = useState(true);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [showSystem, setShowSystem] = useState(false);
  const instructionsButton = useRef<HTMLButtonElement>(null);
  const [balanceTick, setBalanceTick] = useState(0);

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

  const { streaming, error, setError, send, retry, stop } = useStreamChat();
  const balance = useBalance(balanceTick);
  const { totalUsd, addSpend } = useSpend();
  const { presets, savePreset, deletePreset } = usePresets();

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

  const instructionsOn = Boolean(activeChat?.systemPrompt.trim());
  const preset = instructionsOn ? presets.find((item) => activeChat?.presetId === undefined
    ? item.prompt === activeChat?.systemPrompt
    : item.id === activeChat.presetId) : undefined;
  const edited = Boolean(preset && preset.prompt !== activeChat?.systemPrompt);
  const presetLabel = preset ? preset.name + (edited ? " (edited)" : "") : "Custom";

  function closeInstructions() {
    setShowSystem(false);
    instructionsButton.current?.focus({ preventScroll: true });
  }

  const meter = useMemo(() => describeTokens(activeChat, selectedModel), [activeChat, selectedModel]);

  function recordUsage(usage: ReplyUsage) {
    appendUsage(usage);
    void addSpend(usage.costUsd);
  }

  function settle() {
    setBalanceTick((n) => n + 1);
  }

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
            <div className="chat-tools">
              <div className="action-pair instruction-action">
                <button
                  ref={instructionsButton}
                  type="button"
                  className={`btn btn-ghost ${showSystem ? "active" : ""}`}
                  aria-label={instructionsOn ? `Instructions: ${presetLabel}` : "Instructions"}
                  aria-expanded={showSystem}
                  aria-controls="instructions"
                  onClick={() => showSystem ? closeInstructions() : setShowSystem(true)}
                >
                  {instructionsOn ? (
                    <span className="instruction-label">Instructions: <span>{preset?.name ?? "Custom"}</span></span>
                  ) : "Instructions"}
                </button>
                <InfoTip label="Instructions" text="Optional standing rules the model follows for this whole chat." />
              </div>
              <div className="action-pair">
                <button
                  type="button"
                  className="btn btn-ghost"
                  aria-label="Download this chat as Markdown"
                  disabled={!activeChat?.messages.length}
                  onClick={() => activeChat && downloadChatMarkdown(activeChat)}
                >
                  Save chat
                </button>
                <InfoTip label="Save chat" text="Download this conversation as a Markdown file." />
              </div>
            </div>
          </div>

          <div className="topbar-stats">
            <BalanceBadge usd={balance.usd} diem={balance.diem} />
            {activeChat && (
              <CostBadge
                lastReplyUsd={activeChat.lastReplyUsd ?? null}
                chatUsd={activeChat.spentUsd || 0}
                allTimeUsd={totalUsd}
                hasReply={activeChat.messages.some((message) => message.role === "assistant")}
              />
            )}
          </div>
          <Help />
          <Support />
        </header>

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

        <div className="conversation">
          {showSystem && activeChat && (
            <PresetBar
              key={activeChat.id}
              trigger={instructionsButton}
              presets={presets}
              selected={preset}
              edited={edited}
              prompt={activeChat.systemPrompt}
              disabled={streaming}
              onChange={(systemPrompt, presetId) => updateActive({ systemPrompt, presetId })}
              onSave={(name) => updateActive({ presetId: savePreset(name, activeChat.systemPrompt) })}
              onDelete={deletePreset}
              onClose={closeInstructions}
            />
          )}
          <ChatWindow
            messages={activeChat?.messages || []}
            streaming={streaming}
            models={hasKey && ready ? models : []}
            onRetry={(modelId) => {
              if (!activeChat || streaming) return;
              const shown = activeChat.messages;
              let end = shown.length;
              while (end > 0 && shown[end - 1].role === "assistant") end -= 1;
              const history = shown.slice(0, end);
              if (!history.length || history[history.length - 1].role !== "user") return;
              void retry({
                model: modelId,
                systemPrompt: activeChat.systemPrompt,
                shown,
                history,
                temperature: activeChat.temperature ?? 0.7,
                maxTokens: activeChat.maxTokens ?? null,
                pricing: models.find((model) => model.id === modelId)?.pricing ?? null,
                onMessages: setMessages,
                onUsage: recordUsage,
                onSettled: settle,
              });
            }}
          />
        </div>

        <Composer
          disabled={!ready || !hasKey || !activeChat}
          streaming={streaming}
          supportsVision={Boolean(selectedModel?.supportsVision)}
          tokenText={meter.text}
          tokenWarn={meter.warn}
          temperature={activeChat?.temperature ?? 0.7}
          maxTokens={activeChat?.maxTokens ?? null}
          onTemperature={(value) => updateActive({ temperature: value })}
          onMaxTokens={(value) => updateActive({ maxTokens: value })}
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
              temperature: activeChat.temperature ?? 0.7,
              maxTokens: activeChat.maxTokens ?? null,
              pricing: selectedModel?.pricing ?? null,
              onMessages: setMessages,
              onUsage: recordUsage,
              onSettled: settle,
            });
          }}
        />
        <Credit />
      </main>
    </div>
  );
}

function describeTokens(chat: ChatSession | null, model: VeniceModel | null) {
  if (!chat || (!chat.messages.length && !chat.systemPrompt.trim())) return { text: "", warn: false };
  const key = conversationKey(chat.systemPrompt, chat.messages);
  const exact = chat.meterKey === key && typeof chat.meterTokens === "number";
  const tokens = exact ? chat.meterTokens || 0 : estimateConversationTokens(chat.systemPrompt, chat.messages);
  const limit = model?.contextTokens || 0;
  const count = tokens.toLocaleString();
  const prefix = exact ? "" : "About ";
  const base = limit ? `${prefix}${count} / ${limit.toLocaleString()} tokens` : `${prefix}${count} tokens`;
  const ratio = limit ? tokens / limit : 0;
  const warning = ratio >= 1 ? " Over the context limit." : ratio >= 0.8 ? " Near the context limit." : "";
  return { text: `${base}${warning}`, warn: ratio >= 0.8 };
}
