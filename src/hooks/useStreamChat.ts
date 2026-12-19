import { deepEffort } from "../lib/chatRequest";
import { attachmentInfo } from "../lib/attachments.js";
import type { AttachedFile } from "../lib/attachments.js";
import { expandedContent, rememberFiles } from "../lib/fileContext";
import { PlanError } from "../lib/planErrors";
import { searchCost } from "../lib/searchCost";
import type { WebMode } from "../types";
import { useRef, useState } from "react";
import { streamChat } from "../api";
import { replyCostUsd } from "../lib/pricing";
import type { ChatMessage, ReplyUsage, VeniceModel } from "../types";

function uid(): string {
  return crypto.randomUUID();
}

type ApiMessage = {
  role: string;
  content: string | Array<{ type: string; text?: string; image_url?: { url: string } }>;
};

function toApiMessages(systemPrompt: string, messages: ChatMessage[]): ApiMessage[] {
  const apiMessages: ApiMessage[] = [];
  if (systemPrompt.trim()) {
    apiMessages.push({ role: "system", content: systemPrompt.trim() });
  }
  for (const msg of messages) {
    const text = expandedContent(msg);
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
  candidates: string[];
  auto: boolean;
  web: WebMode;
  deep: boolean;
  systemPrompt: string;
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
    const messages = toApiMessages(options.systemPrompt, options.history);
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
    try {
      const attempts = options.candidates.slice(0, options.auto ? 3 : 1);
      for (const model of attempts) {
        controller.signal.throwIfAborted();
        const selected = options.models.find(m => m.id === model);
        const effort = options.deep ? deepEffort(selected) : undefined;
        const message: ChatMessage = { id, createdAt, modelId: model, webOff: options.web === "off", role: "assistant", content: "" };
        const publish = () => options.onMessages([...shown, { ...message }]);
        publish();
        try {
          const result = await streamChat({
            model, messages, web: options.web, effort,
            temperature: options.auto ? undefined : Math.round(options.temperature * 10) / 10,
            maxTokens: options.auto ? null : options.maxTokens,
          }, controller.signal, state => {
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
              publish();
            }
          });
          if (model !== attempts[0]) message.fallbackFrom = attempts[0];
          const served = options.models.find(m => m.id === (result.model || model));
          const usage = result.usage;
          const base = usage ? replyCostUsd(usage.promptTokens, usage.completionTokens, served?.pricing) : null;
          const fees = searchCost(options.web, result.searches);
          message.completed = !!result.content && !controller.signal.aborted;
          Object.assign(message, fees);
          publish();
          options.onUsage({
            promptTokens: usage?.promptTokens ?? 0, completionTokens: usage?.completionTokens ?? 0,
            costUsd: (base ?? 0) + fees.searchFee, costUnknown: base == null,
          });
          if (!result.content) {
            if (!thought) options.onMessages(shown);
            setError("Venice did not return a final answer. Try again.");
          }
          return;
        } catch (err) {
          if (err instanceof PlanError && options.auto && !received && !controller.signal.aborted) continue;
          throw err;
        }
      }
      setError("Auto could not find another suitable model included in your Venice plan. Try a different model or change your settings.");
      options.onMessages(shown);
    } catch (err) {
      if (!received) options.onMessages(shown);
      if (!controller.signal.aborted && (err as Error).name !== "AbortError")
        setError(err instanceof Error ? err.message : "The reply was interrupted. You can try again.");
    } finally {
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
    return complete(options, options.shown);
  }

  return { streaming, error, setError, send, retry, stop, thoughts };
}
