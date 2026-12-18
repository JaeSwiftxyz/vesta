import { browser, standalone } from "./config/mode";
import { changeCredential, watchCredentials } from "./services/credentials";
import { GetStarted, Safety, Settings } from "./components/Trust";
import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { fetchHealth, fetchModels } from "./api";
import { BalanceBadge } from "./components/BalanceBadge";
import { ChatWindow } from "./components/ChatWindow";
import { Composer } from "./components/Composer";
import { CostBadge } from "./components/CostBadge";
import { Help } from "./components/Help";
import { InfoTip } from "./components/InfoTip";
import { ModelSelect } from "./components/ModelSelect";
import { PresetBar } from "./components/PresetBar";
import { openPopup, Popup } from "./components/Popup";
import { Sidebar } from "./components/Sidebar";
import { Credit, Support } from "./components/Support";
import { useBalance, usePresets, useSpend } from "./hooks/useAccount";
import { useChats } from "./hooks/useChats";
import { useStreamChat } from "./hooks/useStreamChat";
import { downloadChatMarkdown } from "./lib/exportChat";
import { conversationKey, estimateConversationTokens } from "./lib/tokens";
import { formatBalanceAmount, formatUsd } from "./lib/pricing";
import { AUTO_MODEL_ID, chooseAutoModel, isAutoSentinelSafe } from "./lib/autoRouter";
import { ceilingVerdict, estimateRequestCostUsd, totalImageCount } from "./lib/priceCeiling";
import type { AutoIntent, CeilingVerdict, ChatSession, PriceCeilingSettings, ReplyUsage, VeniceModel } from "./types";

const FALLBACK_DEFAULT = "deepseek-v4-1-flash-1017-uncensored";
const CONTROLS_PREFERENCE = "venice-chat-controls-collapsed";
const COMPACT_CONTROLS = "(max-width: 768px)";
// New storage key for Phase 1's optional price ceiling. Does not reuse or
// rename any existing key.
const PRICE_CEILING_PREFERENCE = "venice-chat-price-ceiling";
const DEFAULT_AUTO_INTENT: AutoIntent = { needsCodeOrReasoning: false, lessRestrictive: false };
const DEFAULT_PRICE_CEILING: PriceCeilingSettings = { enabled: false, maxUsd: 0 };

function readControlsPreference() {
  try {
    const value = localStorage.getItem(CONTROLS_PREFERENCE);
    if (value === "true" || value === "false") return value === "true";
  } catch { /* The responsive default also works without storage. */ }
}

function readPriceCeilingPreference(): PriceCeilingSettings {
  try {
    const raw = localStorage.getItem(PRICE_CEILING_PREFERENCE);
    if (!raw) return DEFAULT_PRICE_CEILING;
    const parsed = JSON.parse(raw) as Partial<PriceCeilingSettings>;
    const enabled = parsed.enabled === true;
    const maxUsd = Number.isFinite(parsed.maxUsd) && (parsed.maxUsd as number) >= 0 ? (parsed.maxUsd as number) : 0;
    return { enabled, maxUsd };
  } catch {
    return DEFAULT_PRICE_CEILING;
  }
}

// Plain English explanation shown in the banner when the price ceiling
// stops a message from sending. Estimates stay clearly separate from
// Venice's own exact charges, per the Phase 1 cost badge wording.
function describeCeilingBlock(verdict: CeilingVerdict, autoSelected: boolean): string {
  if (verdict.ok) return "";
  if (verdict.kind === "unknown-pricing") {
    const subject = autoSelected ? "the model Auto would use" : "this model";
    return `This message was not sent. Vesta could not find a price for ${subject}, so it cannot check your price ceiling. Turn off the price ceiling, or pick a specific model instead.`;
  }
  return `This message was not sent. Its estimated cost is about ${formatUsd(verdict.estimatedUsd)}, which is more than your price ceiling of ${formatUsd(verdict.ceilingUsd)}. Raise the price ceiling, write a shorter message, remove an image, or pick a cheaper model.`;
}

export default function App() {
  const [models, setModels] = useState<VeniceModel[]>([]);
  const [defaultModel, setDefaultModel] = useState(FALLBACK_DEFAULT);
  const [bootError, setBootError] = useState<string | null>(null);
  const [hasKey, setHasKey] = useState<boolean | null>(standalone ? null : true);
  const [remembered, setRemembered] = useState(false);
  const [generation, refresh] = useState(0);
  const [credentialError, setCredentialError] = useState(false);
  const [unsaved, setUnsaved] = useState(false);
  const settings = useRef<HTMLDialogElement>(null);
  const settingsGear = useRef<SVGSVGElement>(null);
  const safety = useRef<HTMLDialogElement>(null);
  const [draft, setDraft] = useState("");
  const pendingDraft = useRef<{ chatId: string; confirmed: boolean } | null>(null);
  const sidebar = useRef<HTMLDialogElement>(null);
  const [showSystem, setShowSystem] = useState(false);
  const instructionsButton = useRef<HTMLButtonElement>(null);
  const [balanceTick, setBalanceTick] = useState(0);
  const [controlsPreference, setControlsPreference] = useState(readControlsPreference);
  const [compactControls, setCompactControls] = useState(() => matchMedia(COMPACT_CONTROLS).matches);
  const controlsCollapsed = controlsPreference ?? compactControls;
  const [images, setImages] = useState<string[]>([]);
  const [priceCeiling, setPriceCeiling] = useState<PriceCeilingSettings>(readPriceCeilingPreference);

  function updatePriceCeiling(next: PriceCeilingSettings) {
    setPriceCeiling(next);
    try {
      localStorage.setItem(PRICE_CEILING_PREFERENCE, JSON.stringify(next));
    } catch { /* The ceiling still works for this session without storage. */ }
  }

  useEffect(() => {
    const media = matchMedia(COMPACT_CONTROLS);
    const update = () => setCompactControls(media.matches);
    media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);

  function toggleControls() {
    const collapsed = !controlsCollapsed;
    setControlsPreference(collapsed);
    try {
      localStorage.setItem(CONTROLS_PREFERENCE, String(collapsed));
    } catch { /* Keep the choice for this page. */ }
  }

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
  const balance = useBalance(balanceTick, !standalone || hasKey === true);
  const { totalUsd, addSpend } = useSpend();
  const { presets, savePreset, deletePreset } = usePresets();

  const needsKey = standalone && hasKey === false;

  function openSettings(opener?: HTMLElement) {
    setCredentialError(false);
    openPopup(settings.current, opener);
  }
  const onSettingsClick: React.MouseEventHandler<HTMLButtonElement> = (event) => openSettings(event.currentTarget);

  function openSafety(event: React.MouseEvent<HTMLButtonElement>) {
    openPopup(safety.current, event.currentTarget);
  }

  function discardSettings() {
    settings.current?.querySelector("form")?.reset();
    settings.current?.close();
  }

  function resetAccount() {
    stop();
    setError(null);
    setBootError(null);
    setHasKey(null);
    setRemembered(false);
    setModels([]);
    refresh((n) => n + 1);
    setBalanceTick((n) => n + 1);
  }

  async function save(value: string | null, remember: boolean) {
    try {
      await changeCredential(value, remember);
      setCredentialError(false);
      if (pendingDraft.current) pendingDraft.current.confirmed = value !== null;
      resetAccount();
      return true;
    } catch {
      if (pendingDraft.current) pendingDraft.current.confirmed = false;
      resetAccount();
      setCredentialError(true);
      return false;
    }
  }

  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const style = document.documentElement.style;
    const resize = () => {
      style.setProperty("--popup-view-height", `${viewport.height}px`);
      style.setProperty("--popup-view-top", `${viewport.offsetTop}px`);
    };
    resize();
    viewport.addEventListener("resize", resize);
    viewport.addEventListener("scroll", resize);
    return () => {
      viewport.removeEventListener("resize", resize);
      viewport.removeEventListener("scroll", resize);
      style.removeProperty("--popup-view-height");
      style.removeProperty("--popup-view-top");
    };
  }, []);

  useEffect(() => {
    if (!standalone) return;
    const warn = () => setUnsaved(true);
    window.addEventListener("venice-storage-error", warn);
    const unwatch = browser ? watchCredentials(() => {
      if (pendingDraft.current) pendingDraft.current.confirmed = false;
      resetAccount();
    }) : undefined;
    return () => {
      window.removeEventListener("venice-storage-error", warn);
      unwatch?.();
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const health = await fetchHealth();
        if (cancelled) return;
        setHasKey(health.hasKey);
        setRemembered(!!health.remembered);
        if (!health.hasKey) {
          if (standalone) return;
          setBootError(
            "No API key yet. Open the .env file in the project folder, paste your Venice key after VENICE_API_KEY= and save. Then restart Vesta."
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
        setHasKey((current) => current ?? false);
        setBootError(err instanceof Error ? err.message : "Could not load models.");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [generation]);

  const selectedModel = useMemo(() => {
    const id = activeChat?.model || defaultModel;
    return models.find((m) => m.id === id) || null;
  }, [models, activeChat?.model, defaultModel]);

  const autoSelected = (activeChat?.model || defaultModel) === AUTO_MODEL_ID && isAutoSentinelSafe(models);

  useEffect(() => {
    if (!ready || !activeChat || !models.length) return;
    if (activeChat.model === AUTO_MODEL_ID && isAutoSentinelSafe(models)) return;
    const exists = models.some((m) => m.id === activeChat.model);
    if (!exists) updateActive({ model: defaultModel });
  }, [ready, activeChat, models, defaultModel, updateActive]);

  const instructionsOn = Boolean(activeChat?.systemPrompt.trim());
  const preset = instructionsOn ? presets.find((item) => activeChat?.presetId === undefined
    ? item.prompt === activeChat?.systemPrompt
    : item.id === activeChat.presetId) : undefined;
  const edited = Boolean(preset && preset.prompt !== activeChat?.systemPrompt);
  const presetLabel = preset ? preset.name + (edited ? " (edited)" : "") : "Custom";
  const modelLabel = hasKey ? (autoSelected ? "Auto" : selectedModel?.name || activeChat?.model || defaultModel) : "Connect your key";
  const usdLabel = balance.usd == null ? "USD unavailable" : `$${formatBalanceAmount(balance.usd)} USD`;
  const controlsLabel = controlsCollapsed ? "Show controls" : "Hide controls";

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

  function sendMessage(text: string, newImages: string[], opener?: HTMLElement) {
    if (!activeChat) return false;
    if (standalone && !hasKey) {
      pendingDraft.current = { chatId: activeChat.id, confirmed: false };
      openSettings(opener);
      return false;
    }

    let resolvedModelId: string;
    if (autoSelected) {
      const imageCount = totalImageCount(activeChat.messages, newImages.length);
      const route = chooseAutoModel(models, {
        imageCount,
        needsCodeOrReasoning: Boolean(activeChat.autoIntent?.needsCodeOrReasoning),
        lessRestrictive: Boolean(activeChat.autoIntent?.lessRestrictive),
      });
      if (!route.modelId) {
        setError(route.reason);
        return false;
      }
      resolvedModelId = route.modelId;
    } else {
      const model = selectedModel ?? (standalone ? models.find((item) => item.id === defaultModel) : null);
      resolvedModelId = standalone && model ? model.id : activeChat.model || defaultModel;
    }

    if (priceCeiling.enabled) {
      const resolvedModel = models.find((item) => item.id === resolvedModelId) || null;
      const estimate = estimateRequestCostUsd(
        {
          systemPrompt: activeChat.systemPrompt,
          messages: activeChat.messages,
          draftText: text,
          pendingImageCount: newImages.length,
          maxTokens: activeChat.maxTokens ?? null,
        },
        resolvedModel
      );
      const verdict = ceilingVerdict(estimate, priceCeiling.maxUsd);
      if (!verdict.ok) {
        setError(describeCeilingBlock(verdict, autoSelected));
        return false;
      }
    }

    pendingDraft.current = null;
    setDraft("");
    setImages([]);
    maybeAutoTitle(text);
    void send({
      model: resolvedModelId,
      systemPrompt: activeChat.systemPrompt,
      history: activeChat.messages,
      userText: text,
      images: newImages,
      temperature: activeChat.temperature ?? 0.7,
      maxTokens: activeChat.maxTokens ?? null,
      models,
      onMessages: setMessages,
      onUsage: recordUsage,
      onSettled: settle,
    });
    return true;
  }

  const sendSavedDraft = useEffectEvent(() => sendMessage(draft.trim(), images));
  useEffect(() => {
    const pending = pendingDraft.current;
    if (!pending) return;
    if (pending.chatId !== activeChat?.id) {
      pendingDraft.current = null;
    } else if (pending.confirmed && hasKey && models.length && !streaming) {
      sendSavedDraft();
    }
  }, [activeChat?.id, hasKey, models, streaming]);

  return (
    <div className="app-shell">
      <Sidebar
        chats={chats}
        activeId={activeId}
        drawer={sidebar}
        onSelect={setActiveId}
        onNew={() => createChat(selectedModel?.id || defaultModel)}
        onRename={renameChat}
        onDelete={deleteChat}
      />

      <main className="main">
        <header className="topbar">
          <div className="topbar-row">
          <button
            type="button"
            className="btn btn-ghost menu-btn"
            onClick={(event) => openPopup(sidebar.current, event.currentTarget)}
            aria-label="Open chats"
            aria-haspopup="dialog"
          >
            Chats
          </button>
          <button className="btn btn-ghost controls-toggle" type="button" aria-controls="chat-controls"
            aria-expanded={!controlsCollapsed}
            aria-label={controlsCollapsed ? `${modelLabel} ${usdLabel} ${controlsLabel}` : controlsLabel}
            onClick={toggleControls}>
            {controlsCollapsed && <span className="controls-summary">
              <span className="controls-model" title={hasKey ? modelLabel : undefined}>{modelLabel}</span>{" "}
              {usdLabel}
            </span>}{" "}
            <span className="controls-action">
              <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6">
                <path d="m4 6 4 4 4-4" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              {controlsLabel}
            </span>
          </button>

          <div className="header-actions">
            {standalone && <>
              <button className={`btn btn-ghost header-action${needsKey ? " settings-highlight" : ""}`}
                type="button" aria-label="Settings" aria-haspopup="dialog" onClick={onSettingsClick}>
                <svg ref={settingsGear} aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round">
                  <path d="M10 3h4l.7 2.5 2 .9 2.3-1.2 2 3.5-1.8 1.8v2.9l1.8 1.8-2 3.5-2.3-1.2-2 .9L14 21h-4l-.7-2.6-2-.9L5 18.7l-2-3.5 1.8-1.8v-2.9L3 8.7l2-3.5 2.3 1.2 2-.9L10 3Z" />
                  <circle cx="12" cy="12" r="3" />
                </svg>
                <span>Settings</span>
              </button>
              <button className="btn btn-ghost header-action" type="button" aria-label="Is this safe?"
                aria-haspopup="dialog" onClick={openSafety}>
                <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M12 22s7-3.5 7-10V5l-7-3-7 3v7c0 6.5 7 10 7 10Z" /><path d="m9 12 2 2 4-4" />
                </svg>
                <span>Is this safe?</span>
              </button>
            </>}
            <Help />
            <Support />
          </div>
          </div>

          <div id="chat-controls" className="controls-panel" data-collapsed={controlsCollapsed}
            aria-hidden={controlsCollapsed} inert={controlsCollapsed}>
          <div className="controls-inner">
          <div className="topbar-center">
            <ModelSelect
              models={models}
              value={activeChat?.model || defaultModel}
              disabled={streaming || !hasKey}
              needsKey={standalone && !hasKey}
              onChange={(id) => updateActive({ model: id })}
            />
            <div className="chat-tools">
              <div className="action-pair instruction-action">
                <button
                  ref={instructionsButton}
                  type="button"
                  className={`btn btn-ghost ${showSystem ? "active" : ""}`}
                  aria-label={instructionsOn ? `Instructions: ${presetLabel}` : "Instructions"}
                  title={instructionsOn ? presetLabel : undefined}
                  aria-expanded={showSystem}
                  aria-controls="instructions" aria-haspopup="dialog"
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
                  aria-label="Save chat as Markdown"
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
            <BalanceBadge usd={balance.usd} diem={balance.diem} needsKey={standalone && !hasKey} />
            <CostBadge
              lastReplyUsd={activeChat?.lastReplyUsd ?? null}
              lastReplyCostUnknown={activeChat?.lastReplyCostUnknown}
              chatUsd={activeChat?.spentUsd || 0}
              allTimeUsd={totalUsd}
              hasReply={Boolean(activeChat?.messages.some((message) => message.role === "assistant"))}
            />
          </div>
          </div>
          </div>
        </header>

        <Popup panel={settings} className="trust settings-popup" label="Settings" onDismiss={discardSettings}>
          <Settings connected={!!hasKey} remembered={remembered} failed={credentialError}
            save={save} close={() => settings.current?.close()} cancel={discardSettings} openSafety={openSafety} />
        </Popup>
        <Safety panel={safety} />
        {unsaved && <div className="banner" role="alert">Some changes could not be saved. Save important chats before closing and check your storage space.</div>}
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
            empty={needsKey ? <GetStarted gear={settingsGear} openSettings={onSettingsClick} openSafety={openSafety} /> : undefined}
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
                models,
                onMessages: setMessages,
                onUsage: recordUsage,
                onSettled: settle,
              });
            }}
          />
        </div>

        <Composer
          disabled={!ready || (!standalone && !hasKey) || !activeChat}
          text={draft}
          onText={(text) => {
            pendingDraft.current = null;
            setDraft(text);
          }}
          streaming={streaming}
          supportsVision={autoSelected || Boolean(selectedModel?.supportsVision)}
          images={images}
          onImagesChange={setImages}
          isAuto={autoSelected}
          autoIntent={activeChat?.autoIntent ?? DEFAULT_AUTO_INTENT}
          onAutoIntent={(intent) => updateActive({ autoIntent: intent })}
          priceCeiling={priceCeiling}
          onPriceCeiling={updatePriceCeiling}
          tokenText={meter.text}
          tokenWarn={meter.warn}
          temperature={activeChat?.temperature ?? 0.7}
          maxTokens={activeChat?.maxTokens ?? null}
          onTemperature={(value) => updateActive({ temperature: value })}
          onMaxTokens={(value) => updateActive({ maxTokens: value })}
          onStop={stop}
          onSend={sendMessage}
        />
        <Credit openSettings={onSettingsClick} openSafety={openSafety} />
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
