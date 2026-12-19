import type { ExtractPdf } from "./attachments.js";

export const MAX_PDF_PAGES: number;
export function scannedMessage(name: string): string;
export function extractPdfText(
  buffer: ArrayBuffer,
  name: string,
  pdfjs: unknown
): ReturnType<ExtractPdf>;
