import type { AutoIntent, ChatMessage, VeniceModel, AutoRouteResult } from "../types";
export const AUTO_MODEL_ID: "auto";
export function isAutoSentinelSafe(models: VeniceModel[]): boolean;
export function chooseAutoModel(models: VeniceModel[], request: Partial<AutoIntent> & {
  messages?: ChatMessage[]; draftText?: string; systemPrompt?: string; imageCount?: number;
  pendingImageCount?: number; pendingFileChars?: number; maxTokens?: number | null; ceiling?: number; manualId?: string;
  requestText?: string;
}): AutoRouteResult & { candidates: string[]; estimateModelId: string | null; refusalCandidates: RefusalCandidate[] };

export interface RefusalCandidate {
  id: string;
  cost: number | "unknown";
}
