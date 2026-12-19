import type { ChatMessage } from "../types";
import { expandedContent } from "./fileContext";

export function conversationKey(systemPrompt: string, messages: Array<{ id: string }>): string {
  return `${systemPrompt}\n${messages.map((message) => message.id).join("\n")}`;
}

export function estimateConversationTokens(systemPrompt: string, messages: ChatMessage[]): number {
  const text = [systemPrompt, ...messages.map((message) => expandedContent(message) || "")].join("\n");
  const images = messages.reduce((count, message) => count + (message.images?.length || 0), 0);
  return Math.ceil(text.length / 4) + images * 1600;
}
