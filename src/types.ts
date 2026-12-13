export type Role = "system" | "user" | "assistant";

export interface ChatMessage {
  id: string;
  role: Role;
  content: string;
  images?: string[];
  modelId?: string;
  usage?: TokenUsage;
  costUsd?: number;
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

export interface VeniceModel {
  id: string;
  name: string;
  supportsVision: boolean;
  uncensored?: boolean;
  contextTokens?: number;
  pricing: ModelPricing;
}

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
  meterKey?: string;
  meterTokens?: number;
  temperature?: number;
  maxTokens?: number | null;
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
}

export interface ModelsResponse {
  defaultModel: string;
  models: VeniceModel[];
}

export interface ChatsStore {
  chats: ChatSession[];
  activeId: string | null;
}
