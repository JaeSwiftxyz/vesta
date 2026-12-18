import type { VeniceModel, WebMode } from "../types";
export function deepEffort(model?: VeniceModel): string | undefined;
export interface ChatRequest {
  model: string; messages: unknown[]; web: WebMode; effort?: string; temperature?: number; maxTokens?: number | null;
}
export function chatRequest(request: ChatRequest): object;
