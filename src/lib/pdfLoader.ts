import workerUrl from "pdfjs-dist/build/pdf.worker.min.mjs?url";
import type { ExtractPdf } from "./attachments.js";
import { extractPdfText } from "./pdfText.js";

// pdf.js loads only when someone attaches a PDF, so it adds nothing to the
// first page load. The reader runs in a same-origin worker.
export const extractPdf: ExtractPdf = async (buffer, name) => {
  const pdfjs = await import("pdfjs-dist/build/pdf.min.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
  return extractPdfText(buffer, name, pdfjs);
};
