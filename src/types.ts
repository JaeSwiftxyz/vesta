export type Role = "system" | "user" | "assistant";

export interface ChatMessage {
  id: string;
  role: Role;
  content: string;
  images?: string[];
  modelId?: string;
  /** The model id Venice actually reported serving this reply, from the
   * response stream's own "model" field. May differ from modelId when
   * Venice serves a different model than requested. Falls back to modelId
   * when no stream chunk carried a model field. */
  servedModelId?: string;
  usage?: TokenUsage;
  costUsd?: number;
  /** True when costUsd could not be computed because the served model's
   * pricing was unavailable. Distinct from costUsd === 0. */
  costUnknown?: boolean;
  createdAt: number;
}

export interface ModelPricing {
  inputPerMillionUsd: number;
  outputPerMillionUsd: number;
  extended?: {
    contextTokenThreshold: number;
    inputPerMillionUsd: number;
    outputPerMillionUsd: number;
  } | null;
}

// Raw Venice model_spec.capabilities booleans/strings (supportsVision,
// supportsReasoning, optimizedForCode, supportsMultipleImages,
// supportsFunctionCalling, supportsWebSearch, supportsE2EE,
// supportsTeeAttestation, quantization, and so on). Kept as an open record
// so Vesta never has to invent a field Venice has not documented.
export type ModelCapabilities = Record<string, boolean | string | undefined>;

// Venice's own data-handling classification for a model. "unknown" means
// Venice did not report a privacy value for this model.
export type ModelPrivacy = "private" | "anonymized" | "unknown";

export interface VeniceModel {
  id: string;
  name: string;
  supportsVision: boolean;
  uncensored?: boolean;
  contextTokens?: number;
  pricing: ModelPricing;
  privacy?: ModelPrivacy;
  capabilities?: ModelCapabilities;
  /** Reference only. Venice's documented trait examples are role labels like
   * "default" or "fastest". Never used to decide Auto routing eligibility. */
  traits?: string[];
}

// The reserved model id value meaning "let Vesta's Auto router pick a
// model" (AUTO_MODEL_ID) lives in lib/autoRouter.js, not here, so plain
// Node scripts can unit test the router without a TypeScript loader.
// Callers should still call isAutoSentinelSafe() before trusting that a
// real Venice model id is never literally "auto".

export interface AutoIntent {
  /** User opted in: prefer models suited to code or step-by-step reasoning. */
  needsCodeOrReasoning: boolean;
  /** User opted in: prefer Venice's less-restrictive (uncensored) models. */
  lessRestrictive: boolean;
}

export interface AutoRouteResult {
  modelId: string | null;
  /** Short plain English reason, shown to the user when nothing qualifies,
   * or available for display when a model was chosen. */
  reason: string;
}

export interface PriceCeilingSettings {
  enabled: boolean;
  maxUsd: number;
}

export type CeilingVerdict =
  | { ok: true }
  | { ok: false; kind: "unknown-pricing" }
  | { ok: false; kind: "over-ceiling"; estimatedUsd: number; ceilingUsd: number };

export interface TokenUsage {
  promptTokens: number;
  completionTokens: number;
}

export interface ChatSession {
  id: string;
  title: string;
  model: string;
  systemPrompt: string;
  presetId?: string | null;
  messages: ChatMessage[];
  usage: TokenUsage;
  spentUsd?: number;
  lastReplyUsd?: number | null;
  /** True when lastReplyUsd could not be computed because the served
   * model's pricing was unavailable. lastReplyUsd stays 0 in that case. */
  lastReplyCostUnknown?: boolean;
  meterKey?: string;
  meterTokens?: number;
  temperature?: number;
  maxTokens?: number | null;
  /** Only meaningful when model === AUTO_MODEL_ID. Both default to false. */
  autoIntent?: AutoIntent;
  createdAt: number;
  updatedAt: number;
}

export interface PromptPreset {
  id: string;
  name: string;
  prompt: string;
}

export interface ReplyUsage {
  promptTokens: number;
  completionTokens: number;
  costUsd: number;
  /** True when costUsd could not be computed because the served model's
   * pricing was unavailable. */
  costUnknown?: boolean;
}

export interface ModelsResponse {
  defaultModel: string;
  models: VeniceModel[];
}

export interface ChatsStore {
  chats: ChatSession[];
  activeId: string | null;
}
