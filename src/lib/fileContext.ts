import { buildMessageText } from "./attachments.js";
import type { AttachedFile } from "./attachments.js";
import type { ChatMessage } from "../types";

// File text lives only in memory for the current session. It is never saved
// with the chat, so reloading the page forgets it.
const store = new Map<string, Array<{ id: string; name: string; text: string }>>();

export function rememberFiles(messageId: string, files: AttachedFile[]) {
  store.set(messageId, files.map(({ id, name, text }) => ({ id, name, text })));
}

export function hasFileText(message: ChatMessage): boolean {
  const kept = store.get(message.id);
  return !!message.attachments?.every(info => kept?.some(f => f.id === info.id));
}

/** The text Venice receives for a message, with attached files included. */
export function expandedContent(message: ChatMessage): string {
  if (message.role !== "user" || !message.attachments?.length) return message.content;
  const kept = store.get(message.id) ?? [];
  const files = message.attachments.flatMap(info => kept.filter(f => f.id === info.id));
  const missing = message.attachments.filter(info => !kept.some(f => f.id === info.id)).map(info => info.name);
  return buildMessageText(message.content, files, missing);
}
