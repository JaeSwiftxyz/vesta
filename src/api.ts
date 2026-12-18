import { chatRequest, type ChatRequest } from "./lib/chatRequest";
import { PlanError, isPlanError } from "./lib/planErrors";
import { readStream, type ReplyStream } from "./lib/streamParser";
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

export async function streamChat(request: ChatRequest, signal: AbortSignal, update: (state: ReplyStream) => void) {
  const res = standalone ? await venice.chat(chatRequest(request), signal) : await fetch("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...request, stream: true }),
    signal,
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    if (isPlanError(data)) throw new PlanError();
    throw new Error(messageFromErrorPayload(res.status, data));
  }
  if (!res.body) throw new Error("Venice did not send a reply.");
  return readStream(res.body, update);
}
