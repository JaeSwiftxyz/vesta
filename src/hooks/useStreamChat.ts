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
    if (msg.role === "user" && msg.images?.length) {
      apiMessages.push({
        role: "user",
        content: [
          { type: "text", text: msg.content || " " },
          ...msg.images.map((url) => ({
            type: "image_url",
            image_url: { url },
          })),
        ],
      });
    } else {
      apiMessages.push({ role: msg.role, content: msg.content });
    }
  }
  return apiMessages;
}

type CompleteOptions = {
  model: string;
  systemPrompt: string;
  shown: ChatMessage[];
  apiSource: ChatMessage[];
  temperature: number;
  maxTokens: number | null;
  /** The current Venice model list, used to look up pricing for whichever
   * model id ends up serving the reply (see servedModelId below), not only
   * the model that was requested. */
  models: VeniceModel[];
  onMessages: (messages: ChatMessage[]) => void;
  onUsage: (usage: ReplyUsage) => void;
  onSettled?: () => void;
};

export function useStreamChat() {
  const [streaming, setStreaming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  function stop() {
    abortRef.current?.abort();
    abortRef.current = null;
    setStreaming(false);
  }

  async function complete(options: CompleteOptions) {
    setError(null);
    const assistantMessage: ChatMessage = {
      id: uid(),
      role: "assistant",
      content: "",
      modelId: options.model,
      createdAt: Date.now(),
    };
    const nextMessages = [...options.shown, assistantMessage];
    options.onMessages(nextMessages);

    const controller = new AbortController();
    abortRef.current = controller;
    setStreaming(true);

    let assembled = "";
    let recorded = false;
    let servedModelId: string | undefined;
    let replyMeta: Pick<ChatMessage, "costUsd" | "costUnknown" | "usage" | "servedModelId"> = {};

    const publish = () => {
      options.onMessages(
        nextMessages.map((message) =>
          message.id === assistantMessage.id
            ? { ...message, content: assembled, servedModelId, ...replyMeta }
            : message
        )
      );
    };

    try {
      await streamChat({
        model: options.model,
        messages: toApiMessages(options.systemPrompt, options.apiSource),
        temperature: Math.round(options.temperature * 10) / 10,
        maxTokens: options.maxTokens,
        signal: controller.signal,
        handlers: {
          onDelta: (text) => {
            assembled += text;
            publish();
          },
          onServedModel: (modelId) => {
            if (servedModelId) return;
            servedModelId = modelId;
            publish();
          },
          onUsage: (promptTokens, completionTokens) => {
            if (recorded) return;
            recorded = true;
            // Price using whichever model actually served the reply.
            // Falls back to the originally requested model id when no
            // stream chunk ever reported a served model.
            const pricedModelId = servedModelId || options.model;
            const pricing = options.models.find((model) => model.id === pricedModelId)?.pricing ?? null;
            if (pricing) {
              const costUsd = replyCostUsd(promptTokens, completionTokens, pricing);
              replyMeta = { costUsd, usage: { promptTokens, completionTokens } };
              publish();
              options.onUsage({ promptTokens, completionTokens, costUsd });
            } else {
              replyMeta = { costUnknown: true, usage: { promptTokens, completionTokens } };
              publish();
              options.onUsage({ promptTokens, completionTokens, costUsd: 0, costUnknown: true });
            }
          },
          onDone: () => {
            setStreaming(false);
            abortRef.current = null;
          },
          onError: (message) => {
            setError(message);
          },
        },
      });
    } catch (err) {
      if ((err as Error).name === "AbortError") {
        setStreaming(false);
        return;
      }
      const message = err instanceof Error ? err.message : "Request failed.";
      setError(message);
      if (!assembled) {
        assembled = message;
        publish();
      }
    } finally {
      setStreaming(false);
      abortRef.current = null;
      options.onSettled?.();
    }
  }

  function send(options: {
    model: string;
    systemPrompt: string;
    history: ChatMessage[];
    userText: string;
    images?: string[];
    temperature: number;
    maxTokens: number | null;
    models: VeniceModel[];
    onMessages: (messages: ChatMessage[]) => void;
    onUsage: (usage: ReplyUsage) => void;
    onSettled?: () => void;
  }) {
    const userMessage: ChatMessage = {
      id: uid(),
      role: "user",
      content: options.userText,
      images: options.images?.length ? options.images : undefined,
      createdAt: Date.now(),
    };
    const thread = [...options.history, userMessage];
    return complete({
      model: options.model,
      systemPrompt: options.systemPrompt,
      shown: thread,
      apiSource: thread,
      temperature: options.temperature,
      maxTokens: options.maxTokens,
      models: options.models,
      onMessages: options.onMessages,
      onUsage: options.onUsage,
      onSettled: options.onSettled,
    });
  }

  function retry(options: {
    model: string;
    systemPrompt: string;
    shown: ChatMessage[];
    history: ChatMessage[];
    temperature: number;
    maxTokens: number | null;
    models: VeniceModel[];
    onMessages: (messages: ChatMessage[]) => void;
    onUsage: (usage: ReplyUsage) => void;
    onSettled?: () => void;
  }) {
    return complete({
      model: options.model,
      systemPrompt: options.systemPrompt,
      shown: options.shown,
      apiSource: options.history,
      temperature: options.temperature,
      maxTokens: options.maxTokens,
      models: options.models,
      onMessages: options.onMessages,
      onUsage: options.onUsage,
      onSettled: options.onSettled,
    });
  }

  return { streaming, error, setError, send, retry, stop };
}
