import type { FileAnalysis } from "./fileAnalysis.js";

export const MAX_FILES: number;
export const MAX_IMAGES: number;
export const MAX_FILE_BYTES: number;
export const MAX_TOTAL_CHARS: number;
export const TEXT_EXTENSIONS: string[];
export const IMAGE_EXTENSIONS: string[];
export const ACCEPT: string;

export class AttachmentError extends Error {}

export interface AttachedFile {
  id: string;
  name: string;
  size: number;
  kind: "text" | "pdf";
  text: string;
  chars: number;
  tokens: number;
  note?: string;
  analysis?: FileAnalysis;
}

export interface AttachmentInfo {
  id: string;
  name: string;
  size: number;
  kind: "text" | "pdf";
  chars: number;
  tokens: number;
  rows?: number;
  columns?: number;
}

export type ExtractPdf = (buffer: ArrayBuffer, name: string) => Promise<{ text: string; note?: string }>;
export type AnalyzeAttachment = (file: Pick<AttachedFile, "id" | "name" | "text">) => Promise<FileAnalysis>;

export function fileKind(name: string, type?: string): "image" | "pdf" | "text" | null;
export function roughTokens(chars: number): number;
export function formatSize(bytes: number): string;
export function formatCount(tokens: number): string;
export function unsupportedMessage(name: string): string;
export function decodeText(buffer: ArrayBuffer, name: string): string;
export function readAttachment(
  file: File,
  options?: { extractPdf?: ExtractPdf; analyze?: AnalyzeAttachment }
): Promise<{ ok: true; attachment: AttachedFile } | { ok: false; error: string }>;
export function addAttachments(
  current: AttachedFile[],
  incoming: AttachedFile[]
): { files: AttachedFile[]; errors: string[] };
export function defaultPrompt(imageCount: number, fileCount: number): string;
export function fileBlock(name: string, text: string): string;
export function buildMessageText(
  userText: string,
  files?: Array<{ name: string; text: string }>,
  missing?: string[]
): string;
export function attachmentInfo(file: AttachedFile): AttachmentInfo;
