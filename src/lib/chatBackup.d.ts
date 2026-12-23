import type { ChatSession } from "../types";

export function makeBackup(chats: ChatSession[]): string;
export function readBackup(raw: string): ChatSession[];
