import { standalone } from "./config/mode";
import { status } from "./services/credentials";
import * as venice from "./services/venice";
import { messageFromErrorPayload } from "./lib/errors";
import type { ModelsResponse } from "./types";

export async function fetchModels(): Promise<ModelsResponse> {
  if (standalone) return venice.models();
  const res = await fetch("/api/models");
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(messageFromErrorPayload(res.status, data));
  }
  return data as ModelsResponse;
}

export async function fetchHealth(): Promise<{ ok: boolean; hasKey: boolean; remembered?: boolean }> {
  if (standalone) {
    const [hasKey, remembered] = await status();
    return { ok: true, hasKey, remembered };
  }
  const res = await fetch("/api/health");
  if (!res.ok) throw new Error("Helper server is not responding.");
  return res.json();
}

export type StreamHandlers = {
  onDelta: (text: string) => void;
  onUsage: (promptTokens: number, completionTokens: number) => void;
  /** Called at most once, the first time a stream chunk reports which
   * concrete model Venice actually used to serve this reply. May never
   * fire if Venice never includes a model field in any chunk. */
  onServedModel?: (modelId: string) => void;
  onDone: () => void;
  onError: (message: string) => void;
};

export async function streamChat(options: {
  model: string;
  messages: Array<{
    role: string;
    content:
      | string
      | Array<{ type: string; text?: string; image_url?: { url: string } }>;
  }>;
  temperature: number;
  maxTokens: number | null;
  signal: AbortSignal;
  handlers: StreamHandlers;
}): Promise<void> {
  const res = standalone ? await venice.chat({
    model: options.model,
    messages: options.messages,
    stream: true,
    venice_parameters: { include_venice_system_prompt: false },
    stream_options: { include_usage: true },
    temperature: Math.min(2, Math.max(0, options.temperature)),
    ...(options.maxTokens && options.maxTokens > 0 ? { max_completion_tokens: options.maxTokens } : {}),
  }, options.signal) : await fetch("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: options.model,
      messages: options.messages,
      stream: true,
      temperature: options.temperature,
      ...(options.maxTokens ? { maxTokens: options.maxTokens } : {}),
    }),
    signal: options.signal,
  });

  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(messageFromErrorPayload(res.status, data));
  }

  if (!res.body) {
    throw new Error(standalone ? "Venice did not send a reply." : "No response stream from the helper server.");
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let servedModelReported = false;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const chunks = buffer.split("\n");
    buffer = chunks.pop() || "";

    for (const line of chunks) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith(":")) continue;
      if (!trimmed.startsWith("data:")) continue;
      const payload = trimmed.slice(5).trim();
      if (payload === "[DONE]") {
        options.handlers.onDone();
        return;
      }

      try {
        const json = JSON.parse(payload) as {
          model?: string;
          choices?: Array<{ delta?: { content?: string } }>;
          usage?: {
            prompt_tokens?: number;
            completion_tokens?: number;
            promptTokens?: number;
            completionTokens?: number;
          };
        };
        if (!servedModelReported && typeof json.model === "string" && json.model) {
          servedModelReported = true;
          options.handlers.onServedModel?.(json.model);
        }
        const delta = json.choices?.[0]?.delta?.content;
        if (delta) options.handlers.onDelta(delta);
        if (json.usage) {
          options.handlers.onUsage(
            Number(json.usage.prompt_tokens ?? json.usage.promptTokens ?? 0),
            Number(json.usage.completion_tokens ?? json.usage.completionTokens ?? 0)
          );
        }
      } catch {
        // ignore partial JSON lines
      }
    }
  }

  options.handlers.onDone();
}
