import type { RefusalCandidate } from "./autoRouter.js";
import type { ChatMessage } from "../types";

export function isRefusal(content: string): boolean;
export function runChatAttempts<T extends { content: string; model?: string; spent: number | null }>(options: {
  candidates: string[];
  refusalCandidates: RefusalCandidate[];
  auto: boolean;
  ceiling?: number;
  signal: AbortSignal;
  shown: ChatMessage[];
  onMessages: (messages: ChatMessage[]) => void;
}, attempt: (model: string, note: Pick<ChatMessage, "fallbackFrom" | "refusalRetried">,
  publish: (message: ChatMessage) => void) => Promise<T | undefined>): Promise<T | undefined>;
