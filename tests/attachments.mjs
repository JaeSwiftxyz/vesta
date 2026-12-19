import { test } from "node:test";
import assert from "node:assert/strict";
import {
  AttachmentError, MAX_FILES, MAX_FILE_BYTES, MAX_TOTAL_CHARS, addAttachments, attachmentInfo, buildMessageText,
  creditWarning, defaultPrompt, fileBlock, fileKind, formatSize, readAttachment, roughTokens, TEXT_EXTENSIONS,
} from "../src/lib/attachments.js";
import { chooseAutoModel } from "../src/lib/autoRouter.js";
import { estimateRequestPromptTokens } from "../src/lib/priceCeiling.js";
import { ENTER_SENDS_KEY, sendShortcut, shouldSend } from "../src/lib/enterKey.js";

const read = (name, content, type = "") => readAttachment(new File([content], name, { type }));

test("every supported text and code extension is recognized", () => {
  for (const ext of TEXT_EXTENSIONS) assert.equal(fileKind("sample" + ext), "text", ext);
  assert.equal(fileKind("config.env.example"), "text");
  assert.equal(fileKind("REPORT.MD"), "text");
});

test("images, PDFs and unsupported files are told apart", () => {
  for (const name of ["a.png", "a.jpg", "a.jpeg", "a.webp", "a.gif"]) assert.equal(fileKind(name), "image", name);
  assert.equal(fileKind("paper.pdf"), "pdf");
  assert.equal(fileKind("blob", "application/pdf"), "pdf");
  assert.equal(fileKind("archive.zip"), null);
  assert.equal(fileKind("program.exe"), null);
  // A bare .env file may hold secrets, so it is not accepted.
  assert.equal(fileKind(".env"), null);
});

test("reads plain text and keeps its content", async () => {
  const result = await read("notes.txt", "Buy milk\nCall Sam");
  assert.equal(result.ok, true);
  assert.equal(result.attachment.text, "Buy milk\nCall Sam");
  assert.equal(result.attachment.kind, "text");
  assert.equal(result.attachment.chars, 17);
  assert.equal(result.attachment.tokens, roughTokens(17));
});

test("reads code, CSV and JSON files", async () => {
  const code = await read("main.py", "def add(a, b):\n    return a + b\n");
  const csv = await read("people.csv", "name,age\nAda,36\nLin,29\n");
  const json = await read("data.json", JSON.stringify({ items: [1, 2, 3] }, null, 2));
  for (const result of [code, csv, json]) assert.equal(result.ok, true);
  assert.match(code.attachment.text, /return a \+ b/);
  assert.match(csv.attachment.text, /Ada,36/);
  assert.deepEqual(JSON.parse(json.attachment.text), { items: [1, 2, 3] });
});

test("strips a byte order mark and keeps non English text", async () => {
  const bom = new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode("Caf\u00e9 \u65e5\u672c\u8a9e")]);
  const result = await read("menu.txt", bom);
  assert.equal(result.attachment.text, "Caf\u00e9 \u65e5\u672c\u8a9e");
});

test("rejects empty, binary and non UTF-8 files in plain English", async () => {
  const empty = await read("empty.txt", "  \n");
  assert.equal(empty.ok, false);
  assert.match(empty.error, /empty\.txt is empty/);
  const binary = await read("data.log", new Uint8Array([0, 1, 2, 3, 255, 254, 0]));
  assert.equal(binary.ok, false);
  const latin = await read("old.txt", new Uint8Array([0x63, 0x61, 0x66, 0xe9]));
  assert.equal(latin.ok, false);
  assert.match(latin.error, /plain text file/);
  const utf16 = await read("wide.txt", new Uint8Array([0xff, 0xfe, 0x41, 0x00]));
  assert.equal(utf16.ok, false);
  assert.match(utf16.error, /UTF-8/);
});

test("rejects unsupported file types", async () => {
  const result = await read("setup.exe", "MZ");
  assert.equal(result.ok, false);
  assert.match(result.error, /setup\.exe/);
});

test("rejects files over the size limit before reading them", async () => {
  let opened = false;
  const big = { name: "huge.txt", type: "text/plain", size: MAX_FILE_BYTES + 1, arrayBuffer: async () => { opened = true; } };
  const result = await readAttachment(big);
  assert.equal(result.ok, false);
  assert.match(result.error, /huge\.txt is 10\.0 MB\. Files can be up to 10\.0 MB\./);
  assert.equal(opened, false);
});

test("rejects text that is too long for any model", async () => {
  const result = await read("book.txt", "a".repeat(MAX_TOTAL_CHARS + 1));
  assert.equal(result.ok, false);
  assert.match(result.error, /more than Vesta can send/);
});

test("PDF reading reports its own errors and never throws", async () => {
  const failing = { extractPdf: async () => { throw new AttachmentError("scan.pdf has no selectable text."); } };
  const result = await readAttachment(new File(["%PDF"], "scan.pdf"), failing);
  assert.deepEqual(result, { ok: false, error: "scan.pdf has no selectable text." });
  const crashing = { extractPdf: async () => { throw new TypeError("boom"); } };
  const crashed = await readAttachment(new File(["%PDF"], "odd.pdf"), crashing);
  assert.deepEqual(crashed, { ok: false, error: "Vesta could not read odd.pdf." });
});

test("allows up to four files and skips duplicates", async () => {
  const make = async name => (await read(name, "x " + name)).attachment;
  const four = await Promise.all(["a.txt", "b.txt", "c.txt", "d.txt"].map(make));
  const first = addAttachments([], four);
  assert.equal(first.files.length, MAX_FILES);
  assert.deepEqual(first.errors, []);
  const fifth = addAttachments(first.files, [await make("e.txt")]);
  assert.equal(fifth.files.length, MAX_FILES);
  assert.match(fifth.errors[0], /up to 4 files/);
  const again = addAttachments(first.files.slice(0, 1), [four[0]]);
  assert.equal(again.files.length, 1);
});

test("refuses files that together are too large", () => {
  const big = name => ({ name, size: 1, chars: MAX_TOTAL_CHARS - 10, id: name });
  const result = addAttachments([big("a.txt")], [{ name: "b.txt", size: 1, chars: 100, id: "b" }]);
  assert.equal(result.files.length, 1);
  assert.match(result.errors[0], /b\.txt was not added/);
});

test("warns about extra credits only for large attachments", () => {
  assert.equal(creditWarning([{ chars: 4000 }]), "");
  assert.match(creditWarning([{ chars: 400_000 }]), /about 100,000 tokens.*more credits/);
});

test("formats sizes", () => {
  assert.equal(formatSize(512), "512 B");
  assert.equal(formatSize(2048), "2.0 KB");
  assert.equal(formatSize(300 * 1024), "300 KB");
  assert.equal(formatSize(5 * 1024 * 1024), "5.0 MB");
});

test("the request text puts each file before the question", () => {
  const text = buildMessageText("What is the total?", [{ name: "sales.csv", text: "a,b\n1,2" }]);
  assert.equal(text, "File: sales.csv\n```\na,b\n1,2\n```\n\nWhat is the total?");
});

test("the request text stays well formed when a file contains code fences", () => {
  const block = fileBlock("readme.md", "Use:\n```js\nrun()\n```");
  assert.ok(block.startsWith("File: readme.md\n````\n"));
  assert.ok(block.endsWith("\n````"));
});

test("several files keep their order and a message without files is unchanged", () => {
  const text = buildMessageText("Compare them", [{ name: "a.txt", text: "one" }, { name: "b.txt", text: "two" }]);
  assert.ok(text.indexOf("File: a.txt") < text.indexOf("File: b.txt"));
  assert.ok(text.endsWith("\n\nCompare them"));
  assert.equal(buildMessageText("Hello"), "Hello");
});

test("files that are no longer in memory are mentioned, not silently dropped", () => {
  const text = buildMessageText("Continue", [], ["report.pdf"]);
  assert.match(text, /"report\.pdf" was attached earlier but is no longer available/);
});

test("saved attachment details never include the file text", async () => {
  const { attachment } = await read("secret.txt", "private contents");
  const info = attachmentInfo(attachment);
  assert.deepEqual(Object.keys(info).sort(), ["chars", "id", "kind", "name", "size", "tokens"]);
  assert.doesNotMatch(JSON.stringify(info), /private contents/);
});

test("default prompts fit the attachment", () => {
  assert.equal(defaultPrompt(1, 0), "What do you see in this image?");
  assert.match(defaultPrompt(0, 1), /attached file and/);
  assert.match(defaultPrompt(1, 2), /attached files/);
});

const model = overrides => ({
  id: "m", name: "M", supportsVision: false, privacy: "private", capabilities: {}, traits: [],
  pricing: { inputPerMillionUsd: 1, outputPerMillionUsd: 1 }, ...overrides,
});

test("Auto does not require a vision model when only files are attached", () => {
  const models = [model({ id: "text-only" }), model({ id: "vision", supportsVision: true, pricing: { inputPerMillionUsd: 9, outputPerMillionUsd: 9 } })];
  const route = chooseAutoModel(models, { draftText: "Summarize this", pendingImageCount: 0, pendingFileChars: 20_000 });
  assert.equal(route.modelId, "text-only");
});

test("Auto still requires a vision model when an image is attached with files", () => {
  const models = [model({ id: "text-only" }), model({ id: "vision", supportsVision: true })];
  const route = chooseAutoModel(models, { draftText: "Compare", pendingImageCount: 1, pendingFileChars: 20_000 });
  assert.equal(route.modelId, "vision");
});

test("attached file text counts toward the context check", () => {
  const small = model({ id: "small", contextTokens: 8000 });
  const large = model({ id: "large", contextTokens: 200_000, pricing: { inputPerMillionUsd: 5, outputPerMillionUsd: 5 } });
  const route = chooseAutoModel([small, large], { draftText: "Summarize", pendingFileChars: 100_000 });
  assert.equal(route.modelId, "large");
  const blocked = chooseAutoModel([small], { draftText: "Summarize", pendingFileChars: 100_000 });
  assert.equal(blocked.modelId, null);
  assert.match(blocked.reason, /too long/);
});

test("file characters add about one token per four characters", () => {
  const base = estimateRequestPromptTokens("", [], "", 0);
  assert.equal(estimateRequestPromptTokens("", [], "", 0, 4000) - base, 1000);
});

const key = (init = {}) => ({ key: "Enter", ...init });

test("Enter adds a new line by default on desktop", () => {
  assert.equal(shouldSend(key()), false);
  assert.equal(shouldSend(key({ shiftKey: true })), false);
});

test("Ctrl+Enter and Cmd+Enter send", () => {
  assert.equal(shouldSend(key({ ctrlKey: true })), true);
  assert.equal(shouldSend(key({ metaKey: true })), true);
});

test("Enter sends on desktop only after opting in, and Shift+Enter still adds a line", () => {
  const on = { enterSends: true };
  assert.equal(shouldSend(key(), on), true);
  assert.equal(shouldSend(key({ shiftKey: true }), on), false);
  assert.equal(shouldSend(key({ altKey: true }), on), false);
});

test("on touch screens Enter never sends, even with the setting on", () => {
  assert.equal(shouldSend(key(), { enterSends: true, touch: true }), false);
  assert.equal(shouldSend(key(), { touch: true }), false);
  assert.equal(shouldSend(key({ ctrlKey: true }), { touch: true }), true);
});

test("other keys and IME composition never send", () => {
  assert.equal(shouldSend({ key: "a", ctrlKey: true }), false);
  assert.equal(shouldSend(key({ isComposing: true, ctrlKey: true }), { enterSends: true }), false);
  assert.equal(shouldSend(key({ keyCode: 229 }), { enterSends: true }), false);
});

test("the send shortcut label and the new storage key", () => {
  assert.equal(sendShortcut(false), "Ctrl+Enter");
  assert.equal(sendShortcut(true), "Cmd+Enter");
  assert.equal(ENTER_SENDS_KEY, "venice-chat-enter-sends");
});
