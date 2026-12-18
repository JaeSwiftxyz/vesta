import type { TokenUsage } from "../types";
export interface ReplyStream {
  content: string; reasoning: string; sources: string[]; usage?: TokenUsage; searches?: number; model?: string;
}
export function readStream(body: ReadableStream<Uint8Array>, update: (state: ReplyStream) => void): Promise<ReplyStream>;
export function splitThinking(answer: (part: string) => void, thought: (part: string) => void): (text: string, end?: boolean) => void;
