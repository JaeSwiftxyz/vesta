import { test } from "node:test";
import assert from "node:assert/strict";
import { extractPdfText, MAX_PDF_PAGES } from "../src/lib/pdfText.js";
import { readAttachment } from "../src/lib/attachments.js";
import { makePdf } from "./pdf-fixture.mjs";

const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");

const extract = bytes => extractPdfText(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), "sample.pdf", pdfjs);

test("extracts readable text from a one page PDF", async () => {
  const { text } = await extract(makePdf([["Quarterly report", "Revenue grew by twelve percent"]]));
  assert.match(text, /Quarterly report/);
  assert.match(text, /Revenue grew by twelve percent/);
  assert.doesNotMatch(text, /\[Page/);
});

test("labels pages in a longer PDF and keeps their order", async () => {
  const { text } = await extract(makePdf([["First page text goes here"], ["Second page text goes here"]]));
  assert.ok(text.indexOf("[Page 1]") < text.indexOf("First page"));
  assert.ok(text.indexOf("First page") < text.indexOf("[Page 2]"));
  assert.ok(text.indexOf("[Page 2]") < text.indexOf("Second page"));
});

test("rejects a PDF with no selectable text in plain English", async () => {
  await assert.rejects(extract(makePdf([[], []])), error => {
    assert.equal(error.name, "AttachmentError");
    assert.match(error.message, /no selectable text/);
    assert.match(error.message, /scan/);
    return true;
  });
});

test("rejects a damaged PDF without throwing a raw error", async () => {
  await assert.rejects(extract(new TextEncoder().encode("this is not a pdf")), error => {
    assert.equal(error.name, "AttachmentError");
    assert.match(error.message, /could not read sample\.pdf/);
    return true;
  });
});

test("readAttachment returns the PDF text with size and token counts", async () => {
  const bytes = makePdf([["Invoice number 4821 is due on Friday"]]);
  const file = new File([bytes], "invoice.pdf", { type: "application/pdf" });
  const result = await readAttachment(file, { extractPdf: (buffer, name) => extractPdfText(buffer, name, pdfjs) });
  assert.equal(result.ok, true);
  assert.equal(result.attachment.kind, "pdf");
  assert.match(result.attachment.text, /Invoice number 4821/);
  assert.equal(result.attachment.tokens, Math.ceil(result.attachment.chars / 4));
});

test("readAttachment turns a scanned PDF into a clear error", async () => {
  const file = new File([makePdf([[]])], "scan.pdf", { type: "application/pdf" });
  const result = await readAttachment(file, { extractPdf: (buffer, name) => extractPdfText(buffer, name, pdfjs) });
  assert.equal(result.ok, false);
  assert.match(result.error, /scan\.pdf has no selectable text/);
});

test("the page limit is a sensible number", () => {
  assert.ok(MAX_PDF_PAGES >= 100);
});
