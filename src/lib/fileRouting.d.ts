import type { AttachedFile, AttachmentInfo } from "./attachments.js";

export const FULL_FILE_CHARS: number;
export const ROUTED_FILE_CHARS: number;
export function routeFileText(text: string, files: Array<AttachmentInfo | AttachedFile>, pendingIds?: Set<string>,
  previous?: string, previousIds?: Set<string>): string;
