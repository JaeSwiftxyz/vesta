export type Role = "system" | "user" | "assistant";

export interface ChatMessage {
  id: string;
  role: Role;
  content: string;
  images?: string[];
  createdAt: number;
}

export interface ModelPricing {
  inputPerMillionUsd: number;
  outputPerMillionUsd: number;
}

export interface VeniceModel {
  id: string;
  name: string;
  supportsVision: boolean;
  pricing: ModelPricing;
  preferred?: boolean;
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
  messages: ChatMessage[];
  usage: TokenUsage;
  createdAt: number;
  updatedAt: number;
}

export interface ModelsResponse {
  defaultModel: string;
  models: VeniceModel[];
}

export interface ChatsStore {
  chats: ChatSession[];
  activeId: string | null;
}
