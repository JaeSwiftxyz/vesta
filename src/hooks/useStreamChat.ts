import { deepEffort } from "../lib/chatRequest";
import { attachmentInfo } from "../lib/attachments.js";
import type { AttachedFile } from "../lib/attachments.js";
import { rememberFiles } from "../lib/fileContext";
import type { RefusalCandidate } from "../lib/autoRouter";
import { PlanError } from "../lib/planErrors";
import { SEARCH_USD, searchCost } from "../lib/searchCost";
import { runChatAttempts } from "../lib/refusalFallback";
import type { WebMode } from "../types";
import { useRef, useState } from "react";
import { streamChat } from "../api";
import { modelLabel, track, trackError, trackFirstUse } from "../lib/analytics";
import { fileCategory } from "../../analytics/schema.js";
import { replyCostUsd } from "../lib/pricing";
import type { ReplyStream } from "../lib/streamParser";
import type { ChatMessage, ReplyUsage, VeniceModel } from "../types";

function uid(): string {
  return crypto.randomUUID();
}

type ApiMessage = {
  role: string;
  content: string | Array<{ type: string; text?: string; image_url?: { url: string } }>;
};

function toApiMessages(systemPrompt: string, messages: ChatMessage[], requestText: string): ApiMessage[] {
  const apiMessages: ApiMessage[] = [];
  if (systemPrompt.trim()) {
    apiMessages.push({ role: "system", content: systemPrompt.trim() });
  }
  for (const [index, msg] of messages.entries()) {
    const text = index === messages.length - 1 ? requestText : msg.content;
    if (msg.role === "user" && msg.images?.length) {
      apiMessages.push({
        role: "user",
        content: [
          { type: "text", text: text || " " },
          ...msg.images.map((url) => ({
            type: "image_url",
            image_url: { url },
          })),
        ],
      });
    } else {
      apiMessages.push({ role: msg.role, content: text });
    }
  }
  return apiMessages;
}

type Options = {
  route?: "send" | "retry" | "follow_up";
  candidates: string[];
  refusalCandidates: RefusalCandidate[];
  ceiling?: number;
  auto: boolean;
  web: WebMode;
  deep: boolean;
  systemPrompt: string;
  requestText: string;
  history: ChatMessage[];
  temperature: number;
  maxTokens: number | null;
  models: VeniceModel[];
  onMessages: (messages: ChatMessage[]) => void;
  onUsage: (usage: ReplyUsage) => void;
  onSettled?: () => void;
};

// Never attach this to ChatMessage. Chat messages are saved, exported and sent to Venice.
export type Thought = { text: string; seconds?: number };
type Outcome = "ok" | "error" | "stopped" | "empty" | "no_model";

function reportReply(options: Options, outcome: Outcome, model: string, fallback: boolean) {
  const last = options.history[options.history.length - 1];
  track("chat_reply", {
    route: options.route ?? "send", auto: options.auto, outcome, web: options.web, deep: options.deep, fallback,
    images: !!last?.images?.length, docs: !!last?.attachments?.length,
    csv: !!last?.attachments?.some(file => fileCategory(file.name) === "csv"),
    model: modelLabel(model, options.models),
  });
  if (outcome === "ok") trackFirstUse("chat");
}

export function useStreamChat() {
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const [thoughts, setThoughts] = useState<Record<string, Thought>>({});

  function stop() {
    abortRef.current?.abort();
  }

  async function complete(options: Options, shown: ChatMessage[]) {
    const controller = new AbortController();
    if (abortRef.current) return;
    abortRef.current = controller;
    setError(null);
    setStreaming(true);
    const id = uid();
    const createdAt = Date.now();
    const messages = toApiMessages(options.systemPrompt, options.history, options.requestText);
    let started: number | undefined;
    let thought = "";
    let seconds: number | undefined;
    function publishThought(finished: boolean) {
      if (!thought) return;
      started ??= performance.now();
      if (finished) seconds ??= Math.round((performance.now() - started) / 1000);
      const value = { text: thought, seconds };
      setThoughts(previous => ({ ...previous, [id]: value }));
    }
    let received = false;
    let outcome: Outcome = "ok";
    let attempted = "";
    let fallback = false;
    let totalUsage: ReplyUsage | undefined;
    function recordAttempt(result: ReplyStream, model: string) {
      const served = options.models.find(m => m.id === (result.model || model));
      const usage = result.usage;
      const base = usage ? replyCostUsd(usage.promptTokens, usage.completionTokens, served?.pricing) : null;
      const fees = searchCost(options.web, result.searches);
      const costUsd = (base ?? 0) + fees.searchFee;
      totalUsage = {
        promptTokens: (totalUsage?.promptTokens ?? 0) + (usage?.promptTokens ?? 0),
        completionTokens: (totalUsage?.completionTokens ?? 0) + (usage?.completionTokens ?? 0),
        costUsd: (totalUsage?.costUsd ?? 0) + costUsd,
        costUnknown: !!totalUsage?.costUnknown || base == null,
      };
      return { fees, spent: base == null ? null : costUsd + (fees.searchUncertain ? SEARCH_USD : 0) };
    }
    try {
      const result = await runChatAttempts({ ...options, shown, signal: controller.signal }, async (model, note, publish) => {
        received = false;
        attempted = model;
        fallback ||= !!note.refusalRetried;
        if (thought) {
          thought = "";
          started = seconds = undefined;
          setThoughts(previous => {
            const next = { ...previous };
            delete next[id];
            return next;
          });
        }
        const selected = options.models.find(m => m.id === model);
        const effort = options.deep ? deepEffort(selected) : undefined;
        const message: ChatMessage = { id, createdAt, modelId: model, webOff: options.web === "off", role: "assistant", content: "", ...note };
        publish(message);
        let lastState: ReplyStream | undefined;
        try {
          const result = await streamChat({
            model, messages, web: options.web, effort,
            temperature: options.auto ? undefined : Math.round(options.temperature * 10) / 10,
            maxTokens: options.auto ? null : options.maxTokens,
          }, controller.signal, state => {
            lastState = state;
            received ||= !!(state.content || state.reasoning || state.usage || state.sources.length || state.searches);
            if (state.reasoning !== thought || (thought && seconds == null && state.content.trimStart())) {
              thought = state.reasoning;
              publishThought(!!state.content.trimStart());
            }
            if (message.content !== state.content || message.servedModelId !== state.model ||
                message.sources !== state.sources) {
              message.content = state.content;
              message.servedModelId = state.model;
              message.sources = state.sources;
              publish(message);
            }
          });
          const { fees, spent } = recordAttempt(result, model);
          message.completed = !!result.content && !controller.signal.aborted;
          Object.assign(message, fees);
          publish(message);
          return { ...result, spent };
        } catch (err) {
          if (err instanceof PlanError && options.auto && !note.refusalRetried && !received && !controller.signal.aborted) return;
          if (lastState && (lastState.usage || lastState.searches)) recordAttempt(lastState, model);
          throw err;
        }
      });
      if (!result) {
        outcome = "no_model";
        trackError("chat", null, "plan_required");
        setError("Auto could not find another suitable model included in your Venice plan. Try a different model or change your settings.");
        options.onMessages(shown);
      } else if (!result.content) {
        outcome = "empty";
        if (!thought) options.onMessages(shown);
        setError("Venice did not return a final answer. Try again.");
      } else attempted = result.model || attempted;
    } catch (err) {
      if (!received) options.onMessages(shown);
      outcome = controller.signal.aborted || (err as Error).name === "AbortError" ? "stopped" : "error";
      if (outcome === "error") {
        trackError("chat", err, err instanceof PlanError ? "plan_required" : undefined);
        setError(err instanceof Error ? err.message : "The reply was interrupted. You can try again.");
      }
    } finally {
      reportReply(options, outcome, attempted, fallback);
      if (totalUsage) options.onUsage(totalUsage);
      publishThought(true);
      setStreaming(false);
      abortRef.current = null;
      options.onSettled?.();
    }
  }

  function send(options: Options & { userText: string; images?: string[]; files?: AttachedFile[] }) {
    const user: ChatMessage = {
      id: uid(), role: "user", createdAt: Date.now(), content: options.userText,
      images: options.images?.length ? options.images : undefined,
      attachments: options.files?.length ? options.files.map(attachmentInfo) : undefined,
    };
    if (options.files?.length) rememberFiles(user.id, options.files);
    const history = [...options.history, user];
    return complete({ ...options, history }, history);
  }

  function retry(options: Options & { shown: ChatMessage[] }) {
    return complete({ ...options, route: "retry" }, options.shown);
  }

  return { streaming, error, setError, send, retry, stop, thoughts };
}
