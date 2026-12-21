import "./components/video.css";
import { lazy, Suspense } from "react";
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
import { effectiveWeb } from "./lib/promptIntent";
import { deepEffort } from "./lib/chatRequest";
import { PresetBar } from "./components/PresetBar";
import { openPopup, Popup } from "./components/Popup";
import { Sidebar } from "./components/Sidebar";
import { Credit, Support } from "./components/Support";
import { WhatsNew } from "./components/WhatsNew";
import { useBalance, usePresets, useSpend } from "./hooks/useAccount";
import { useChats } from "./hooks/useChats";
import { useStreamChat } from "./hooks/useStreamChat";
import { downloadChatMarkdown } from "./lib/exportChat";
import { addAttachments, defaultPrompt } from "./lib/attachments.js";
import type { AttachedFile, AttachmentInfo } from "./lib/attachments.js";
import { ENTER_SENDS_KEY } from "./lib/enterKey.js";
import { contextForTurn, filesForMessage, forgetFiles } from "./lib/fileContext";
import { ceilingWarning, estimateInputCostUsd, estimateRequestCostUsd, estimateRequestPromptTokens, formatInputEstimate } from "./lib/priceCeiling";
import { formatBalanceAmount } from "./lib/pricing";
import { AUTO_MODEL_ID, chooseAutoModel, isAutoSentinelSafe } from "./lib/autoRouter";
import { startAnalytics, track, trackError, trackKeySaved, trackKeyValid, trackToggle } from "./lib/analytics";
import type { AutoIntent, ChatMessage, ChatSession, PriceCeilingSettings, ReplyUsage, VeniceModel } from "./types";

const VideoWorkspace = lazy(() => import("./components/VideoWorkspace"));
const CONTROLS_PREFERENCE = "venice-chat-controls-collapsed";
const COMPACT_CONTROLS = "(max-width: 768px)";
// New storage key for Phase 1's optional price ceiling. Does not reuse or
// rename any existing key.
const PRICE_CEILING_PREFERENCE = "venice-chat-price-ceiling";
const DEFAULT_AUTO_INTENT: AutoIntent = { needsCodeOrReasoning: false };
const DEFAULT_PRICE_CEILING: PriceCeilingSettings = { enabled: false, maxUsd: 0 };
const NO_FILES: AttachedFile[] = [];

function readControlsPreference() {
  try {
    const value = localStorage.getItem(CONTROLS_PREFERENCE);
    if (value === "true" || value === "false") return value === "true";
  } catch { /* The responsive default also works without storage. */ }
}

function readEnterSends() {
  try {
    return localStorage.getItem(ENTER_SENDS_KEY) === "true";
  } catch {
    return false;
  }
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

export default function App() {
  const [openedVideo,setOpenedVideo] = useState(false);
  const [video,setVideo] = useState(false);
  const [models, setModels] = useState<VeniceModel[]>([]);
  const defaultModel = AUTO_MODEL_ID;
  const [bootError, setBootError] = useState<string | null>(null);
  const [hasKey, setHasKey] = useState<boolean | null>(standalone ? null : true);
  const [remembered, setRemembered] = useState(false);
  const [generation, refresh] = useState(0);
  const [credentialError, setCredentialError] = useState(false);
  const [unsaved, setUnsaved] = useState(false);
  const settings = useRef<HTMLDialogElement>(null);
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
  const [draftFiles, setDraftFiles] = useState<Record<string, AttachedFile[]>>({});
  const draftFilesRef = useRef(draftFiles);
  const deletedChats = useRef(new Set<string>());
  const [enterSends, setEnterSends] = useState(readEnterSends);

  function updateEnterSends(next: boolean) {
    setEnterSends(next);
    trackToggle("enter_sends", next);
    try {
      localStorage.setItem(ENTER_SENDS_KEY, String(next));
    } catch { /* The choice still applies for this session. */ }
  }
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
  const files = (activeId && draftFiles[activeId]) || NO_FILES;

  function setFiles(next: AttachedFile[], chatId = activeId) {
    if (!chatId) return;
    const updated = { ...draftFilesRef.current };
    if (next.length) updated[chatId] = next;
    else delete updated[chatId];
    draftFilesRef.current = updated;
    setDraftFiles(updated);
  }

  function addFiles(incoming: AttachedFile[]) {
    if (!activeId || deletedChats.current.has(activeId)) return [];
    const result = addAttachments(draftFilesRef.current[activeId] ?? NO_FILES, incoming);
    setFiles(result.files, activeId);
    return result.errors;
  }

  const { streaming, error, setError, send, retry, stop, thoughts } = useStreamChat();
  const balance = useBalance(balanceTick, !standalone || hasKey === true);
  const { video: videoSpend, allTimeUsd, addSpend, addVideoSpend } = useSpend();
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
      if (value !== null) trackKeySaved(remember);
      setCredentialError(false);
      if (pendingDraft.current) pendingDraft.current.confirmed = value !== null;
      resetAccount();
      return true;
    } catch {
      trackError("key_storage", null, "storage");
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
        startAnalytics({ hasKey: health.hasKey, remembered: !!health.remembered, helperAllows: health.analytics });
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
        trackKeyValid();
        if (!isAutoSentinelSafe(data.models)) setError("Auto is unavailable because a model uses that name. Choose a specific model.");
        setBootError(null);
      } catch (err) {
        if (cancelled) return;
        trackError("models", err);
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

  const draftText = draft.trim() || (images.length || files.length ? defaultPrompt(images.length, files.length) : "");
  const meter = useMemo(() => {
    if (!activeChat || (!draftText && !activeChat.messages.length && !activeChat.systemPrompt.trim())) return;
    const plan = planTurn(activeChat, models, priceCeiling, activeChat.messages, draftText, images.length, files,
      autoSelected ? undefined : activeChat.model);
    return describeTokens(plan, models.find(model => model.id === plan.route.estimateModelId) ?? selectedModel);
  }, [activeChat, draftText, images.length, files, models, selectedModel, priceCeiling, autoSelected]);

  function recordUsage(usage: ReplyUsage) {
    appendUsage(usage);
    void addSpend(usage.costUsd);
  }

  function settle() {
    setBalanceTick((n) => n + 1);
  }

  const intent = activeChat?.autoIntent ?? DEFAULT_AUTO_INTENT;

  function prepare(history: ChatMessage[], text: string, imageCount: number, pending: AttachmentInfo[], manualId?: string) {
    if (!activeChat) return;
    const { route, request } = planTurn(activeChat, models, priceCeiling, history, text, imageCount, pending, manualId);
    if (manualId && request.deep && !deepEffort(models.find(m => m.id === manualId))) {
      setError("This model does not offer extra thinking time. Turn Deep off or choose another model.");
      return;
    }
    if (!route.modelId) {
      setError(route.reason);
      return;
    }
    return { ...request, auto: !manualId, candidates: route.candidates, refusalCandidates: route.refusalCandidates };
  }

  function sendMessage(text: string, newImages: string[], newFiles: AttachedFile[], opener?: HTMLElement, route: "send" | "follow_up" = "send") {
    if (!activeChat) return false;
    if (standalone && !hasKey) {
      pendingDraft.current = { chatId: activeChat.id, confirmed: false };
      openSettings(opener);
      return false;
    }

    const plan = prepare(activeChat.messages, text, newImages.length, newFiles, autoSelected ? undefined : activeChat.model);
    if (!plan) return false;

    pendingDraft.current = null;
    setDraft("");
    setImages([]);
    setFiles([]);
    maybeAutoTitle(text);
    void send({
      ...plan,
      route,
      history: activeChat.messages,
      userText: text,
      images: newImages,
      files: newFiles,
      temperature: activeChat.temperature ?? 0.7,
      maxTokens: activeChat.maxTokens ?? null,
      models,
      onMessages: setMessages,
      onUsage: recordUsage,
      onSettled: settle,
    });
    return true;
  }

  const sendSavedDraft = useEffectEvent(() => sendMessage(draft.trim() || defaultPrompt(images.length, files.length), images, files));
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
        onSelect={id=>{setVideo(false);setActiveId(id);}}
        onNew={() => {setVideo(false);createChat(defaultModel);}}
        onRename={renameChat}
        onDelete={id => {
          deletedChats.current.add(id);
          forgetFiles(chats.find(chat => chat.id === id)?.messages ?? []);
          setFiles([], id);
          deleteChat(id);
        }}
      />

      <main className={video?"main showing-video":"main"}>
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
                <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round">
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
            <WhatsNew />
            <Help />
            <Support />
          </div>
          </div>

          <nav className="workspace-nav" aria-label="Workspace">
            <div className="segmented">
              <button type="button" className="btn" aria-pressed={!video} onClick={() => setVideo(false)}>Chat</button>
              <button type="button" className="btn" aria-pressed={video} onClick={() => { pendingDraft.current = null; setOpenedVideo(true); setVideo(true); }}>Video</button>
            </div>
            {video && <div className="topbar-stats workspace-stats">
              <BalanceBadge usd={balance.usd} diem={balance.diem} needsKey={standalone && !hasKey} />
              <CostBadge lastReplyUsd={null} chatUsd={0} allTimeUsd={allTimeUsd} hasReply={false} video={videoSpend} view="video" />
            </div>}
          </nav>          <div id="chat-controls" className="controls-panel" data-collapsed={controlsCollapsed}
            aria-hidden={controlsCollapsed} inert={controlsCollapsed}>
          <div className="controls-inner">
          <div className="topbar-center">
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
                  onClick={() => {
                    if (!activeChat) return;
                    downloadChatMarkdown(activeChat);
                    track("export_chat");
                  }}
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
              allTimeUsd={allTimeUsd}
              hasReply={Boolean(activeChat?.messages.some((message) => message.role === "assistant"))}
              video={videoSpend}
            />
          </div>
          </div>
          </div>

        </header>
        {hasKey ? openedVideo && <Suspense fallback={<div role="status">Opening Video</div>}><VideoWorkspace key={generation} active={video} texts={models} cap={priceCeiling}
          update={updatePriceCeiling} balance={() => setBalanceTick(n => n + 1)} spent={usd => void addVideoSpend(usd)} frameSpent={addSpend} /></Suspense> :
          video && <div className="banner">{standalone ? <button className="btn" onClick={onSettingsClick}>Connect Venice in Settings</button> : "Connect your local Venice account to create a video."}</div>}

        <Popup panel={settings} className="trust settings-popup" label="Settings" onDismiss={discardSettings}>
          <Settings enterSends={enterSends} onEnterSends={updateEnterSends} connected={!!hasKey} remembered={remembered} failed={credentialError}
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

        <div className="chat-work" hidden={video}>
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
          <ChatWindow key={activeChat?.id}
            thoughts={thoughts}
            onFollowUp={hasKey && ready && !error && !draft && !images.length && !files.length ? text => sendMessage(text, [], [], undefined, "follow_up") : undefined}
            messages={activeChat?.messages || []}
            empty={needsKey ? <GetStarted openSettings={onSettingsClick} openSafety={openSafety} /> : undefined}
            streaming={streaming}
            models={hasKey && ready ? models : []}
            onRetry={(modelId) => {
              if (!activeChat || streaming) return;
              const shown = activeChat.messages;
              let end = shown.length;
              while (end > 0 && shown[end - 1].role === "assistant") end -= 1;
              const history = shown.slice(0, end);
              if (!history.length || history[history.length - 1].role !== "user") return;
              const last = history[history.length - 1];
              const plan = prepare(history.slice(0, -1), last.content, last.images?.length ?? 0,
                filesForMessage(last), modelId);
              if (!plan) return;
              void retry({
                ...plan,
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
          chatId={activeId}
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
          files={files}
          onFilesChange={setFiles}
          onFilesAdded={addFiles}
          enterSends={enterSends}
          isAuto={autoSelected}
          models={models}
          modelId={activeChat?.model || defaultModel}
          onModel={(model) => updateActive({ model })}
          autoIntent={intent}
          onAutoIntent={(intent) => updateActive({ autoIntent: intent })}
          priceCeiling={priceCeiling}
          onPriceCeiling={updatePriceCeiling}
          tokenText={meter?.text}
          tokenWarn={meter?.warn}
          temperature={activeChat?.temperature ?? 0.7}
          maxTokens={activeChat?.maxTokens ?? null}
          onTemperature={(value) => updateActive({ temperature: value })}
          onMaxTokens={(value) => updateActive({ maxTokens: value })}
          onStop={stop}
          onSend={(text, sentImages, sentFiles, opener) => sendMessage(text, sentImages, sentFiles, opener)}
        />
        <div className="welcome-space" aria-hidden="true" />
        </div>
        <Credit openSettings={onSettingsClick} openSafety={openSafety} />
      </main>
    </div>
  );
}

function planTurn(chat: ChatSession, models: VeniceModel[], priceCeiling: PriceCeilingSettings, messages: ChatMessage[],
  draftText: string, pendingImageCount: number, files: AttachmentInfo[], manualId?: string) {
  const intent = chat.autoIntent ?? DEFAULT_AUTO_INTENT;
  const systemPrompt = manualId ? chat.systemPrompt.trim() : [
    chat.systemPrompt.trim(),
    "Keep simple answers brief. When useful, organize comparisons, steps, targets or multi-part answers with clear headings and Markdown tables.",
  ].filter(Boolean).join("\n\n");
  const request = {
    ...intent, manualId, draftText, pendingImageCount, messages, systemPrompt,
    web: effectiveWeb(intent.web ?? "auto", draftText),
    deep: intent.needsCodeOrReasoning,
    requestText: draftText ? contextForTurn(messages, draftText, files) : draftText,
    maxTokens: manualId ? chat.maxTokens ?? null : null,
    ceiling: priceCeiling.enabled ? priceCeiling.maxUsd : undefined,
  };
  return { request, route: chooseAutoModel(models, request) };
}

function describeTokens({ request }: ReturnType<typeof planTurn>, model: VeniceModel | null) {
  const tokens = estimateRequestPromptTokens(request.systemPrompt, request.messages, request.requestText, request.pendingImageCount);
  const cost = formatInputEstimate(estimateInputCostUsd(tokens, model?.pricing));
  const budget = ceilingWarning(estimateRequestCostUsd(request, model), request.ceiling);
  const limit = model?.contextTokens || 0;
  const ratio = limit ? tokens / limit : 0;
  const context = ratio >= 1 ? "Over the context limit." : ratio >= 0.8 ? "Near the context limit." : null;
  return { text: [`${tokens.toLocaleString()} tokens (${cost})`, budget, context].filter(Boolean).join(" "), warn: !!budget || !!context };
}
