import { AttachmentError, MAX_TOTAL_CHARS } from "./attachments.js";

export const MAX_PDF_PAGES = 500;

export const scannedMessage = name =>
  `${name} has no selectable text. It may be a scan or a set of pictures. Vesta cannot read scanned PDFs yet. Try a PDF with selectable text, or attach screenshots of the pages as images.`;

/**
 * Pulls readable text out of a PDF on this device. `pdfjs` is the loaded
 * pdf.js module. Throws AttachmentError with a plain English message.
 */
export async function extractPdfText(buffer, name, pdfjs) {
  const task = pdfjs.getDocument({
    data: new Uint8Array(buffer), isEvalSupported: false, disableFontFace: true,
    useSystemFonts: false, stopAtErrors: false, verbosity: 0,
  });
  let doc;
  try {
    doc = await task.promise;
  } catch (err) {
    await task.destroy().catch(() => {});
    if (err?.name === "PasswordException") {
      throw new AttachmentError(`${name} is password protected. Remove the password and attach it again.`);
    }
    throw new AttachmentError(`Vesta could not read ${name}. The PDF may be damaged.`);
  }
  try {
    const pages = Math.min(doc.numPages, MAX_PDF_PAGES);
    const parts = [];
    let chars = 0;
    let readable = 0;
    for (let number = 1; number <= pages; number++) {
      const page = await doc.getPage(number);
      const content = await page.getTextContent();
      let text = "";
      for (const item of content.items) {
        if (typeof item.str !== "string") continue;
        text += item.str + (item.hasEOL ? "\n" : "");
      }
      text = text.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim();
      page.cleanup();
      if (!text) continue;
      readable += text.length;
      parts.push(pages > 1 ? `[Page ${number}]\n${text}` : text);
      chars += text.length;
      if (chars > MAX_TOTAL_CHARS) break;
    }
    if (readable < 20) throw new AttachmentError(scannedMessage(name));
    return {
      text: parts.join("\n\n"),
      ...(doc.numPages > MAX_PDF_PAGES && { note: `Only the first ${MAX_PDF_PAGES} pages were read.` }),
    };
  } catch (err) {
    if (err instanceof AttachmentError) throw err;
    throw new AttachmentError(`Vesta could not read ${name}. The PDF may be damaged.`);
  } finally {
    await task.destroy().catch(() => {});
  }
}
