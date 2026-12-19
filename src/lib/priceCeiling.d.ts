import type { ChatMessage, CeilingVerdict, VeniceModel } from "../types";

export function totalImageCount(messages: ChatMessage[], pendingImageCount: number): number;

export function estimateRequestPromptTokens(
  systemPrompt: string,
  messages: ChatMessage[],
  draftText: string,
  pendingImageCount: number,
  pendingFileChars?: number
): number;

export function estimateRequestCostUsd(
  request: {
    systemPrompt: string;
    messages: ChatMessage[];
    draftText: string;
    pendingImageCount: number;
    pendingFileChars?: number;
    web?: string;
    deep?: boolean;
    maxTokens: number | null;
  },
  model: VeniceModel | null
): number | "unknown";

export function ceilingVerdict(estimateOrUnknown: number | "unknown", ceilingUsd: number): CeilingVerdict;

export const limitPrompt: string;
export function validLimit(value: number): boolean;
export function enabledLimit(value: number): number;
