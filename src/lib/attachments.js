// Pure helpers for chat file attachments. Everything here runs on the user's
// device. Plain JavaScript so Node unit tests can import it directly.

export const MAX_FILES = 4;
export const MAX_IMAGES = 4;
export const MAX_FILE_BYTES = 10 * 1024 * 1024;
// About 375k tokens. Larger than this cannot fit in any current model.
export const MAX_TOTAL_CHARS = 1_500_000;
export const WARN_TOKENS = 50_000;

export const TEXT_EXTENSIONS = [
  ".txt", ".md", ".markdown", ".csv", ".tsv", ".json", ".xml", ".yaml", ".yml", ".log", ".html", ".css",
  ".c", ".cpp", ".h", ".hpp", ".cs", ".java", ".kt", ".swift", ".rb", ".php", ".mjs", ".cjs",
  ".js", ".ts", ".tsx", ".jsx", ".py", ".sql", ".sh", ".ps1", ".rs", ".go", ".env.example",
];
export const IMAGE_EXTENSIONS = [".png", ".jpg", ".jpeg", ".webp", ".gif"];
export const ACCEPT = [...IMAGE_EXTENSIONS, ".pdf", ...TEXT_EXTENSIONS].join(",");

export class AttachmentError extends Error {
  constructor(message) {
    super(message);
    this.name = "AttachmentError";
  }
}

const endsWithAny = (name, list) => list.some(ext => name.endsWith(ext));

/** @returns {"image" | "pdf" | "text" | null} */
export function fileKind(name, type = "") {
  const lower = String(name).toLowerCase();
  if (endsWithAny(lower, IMAGE_EXTENSIONS) || /^image\/(png|jpeg|webp|gif)$/.test(type)) return "image";
  if (lower.endsWith(".pdf") || type === "application/pdf") return "pdf";
  if (endsWithAny(lower, TEXT_EXTENSIONS)) return "text";
  return null;
}

export const roughTokens = chars => Math.ceil(Math.max(0, chars) / 4);

export function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10240 ? 1 : 0)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function formatCount(tokens) {
  return tokens >= 1000 ? `${(tokens / 1000).toFixed(tokens >= 10000 ? 0 : 1)}k` : String(tokens);
}

export const unsupportedMessage = name =>
  `Vesta cannot read ${name}. Attach a text, code, data or PDF file, or a PNG, JPG, WebP or GIF image.`;

/** Decodes a text file strictly. Rejects binary files and non UTF-8 text. */
export function decodeText(buffer, name) {
  const bytes = new Uint8Array(buffer);
  if ((bytes[0] === 0xff && bytes[1] === 0xfe) || (bytes[0] === 0xfe && bytes[1] === 0xff)) {
    throw new AttachmentError(`${name} is not UTF-8 text. Save it as UTF-8 and attach it again.`);
  }
  let text;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new AttachmentError(`${name} does not look like a plain text file. Save it as UTF-8 text and attach it again.`);
  }
  if (text.includes("\u0000")) throw new AttachmentError(`${name} looks like a binary file, not text.`);
  return text.replace(/^\uFEFF/, "");
}

let counter = 0;
const nextId = () => `file-${Date.now().toString(36)}-${(counter++).toString(36)}`;

/**
 * Reads one file. Resolves to { ok: true, attachment } or { ok: false, error }.
 * Never throws for bad input. `extractPdf` receives an ArrayBuffer and returns
 * { text, note? }, throwing AttachmentError with a plain English message.
 */
export async function readAttachment(file, { extractPdf } = {}) {
  const name = file.name || "file";
  const kind = fileKind(name, file.type);
  if (kind !== "text" && kind !== "pdf") return { ok: false, error: unsupportedMessage(name) };
  if (file.size > MAX_FILE_BYTES) {
    return { ok: false, error: `${name} is ${formatSize(file.size)}. Files can be up to ${formatSize(MAX_FILE_BYTES)}.` };
  }
  try {
    const buffer = await file.arrayBuffer();
    let text;
    let note;
    if (kind === "pdf") {
      if (!extractPdf) throw new AttachmentError("PDF reading is not available here.");
      ({ text, note } = await extractPdf(buffer, name));
    } else {
      text = decodeText(buffer, name);
      if (!text.trim()) throw new AttachmentError(`${name} is empty.`);
    }
    if (text.length > MAX_TOTAL_CHARS) {
      throw new AttachmentError(`${name} has about ${formatCount(roughTokens(text.length))} tokens, which is more than Vesta can send. Attach a smaller file or part of it.`);
    }
    return { ok: true, attachment: {
      id: nextId(), name, size: file.size, kind, text, chars: text.length, tokens: roughTokens(text.length),
      ...(note && { note }),
    } };
  } catch (err) {
    if (err instanceof AttachmentError) return { ok: false, error: err.message };
    return { ok: false, error: `Vesta could not read ${name}.` };
  }
}

/** Adds files to an existing list within the limits. Returns the new list and any warnings. */
export function addAttachments(current, incoming) {
  const next = [...current];
  const errors = [];
  for (const item of incoming) {
    if (next.length >= MAX_FILES) {
      errors.push(`You can attach up to ${MAX_FILES} files to one message.`);
      break;
    }
    if (next.some(f => f.name === item.name && f.size === item.size)) continue;
    const chars = next.reduce((sum, f) => sum + f.chars, 0) + item.chars;
    if (chars > MAX_TOTAL_CHARS) {
      errors.push(`${item.name} was not added. Together your files would be more than Vesta can send in one message.`);
      continue;
    }
    next.push(item);
  }
  return { files: next, errors: [...new Set(errors)] };
}

export const totalFileChars = files => files.reduce((sum, f) => sum + f.chars, 0);

/** A plain English heads up when attached text will use many credits, else "". */
export function creditWarning(files) {
  const tokens = roughTokens(totalFileChars(files));
  return tokens > WARN_TOKENS
    ? `Your files add about ${tokens.toLocaleString()} tokens. This message will use more credits than usual.`
    : "";
}

export const defaultPrompt = (imageCount, fileCount) =>
  fileCount ? (fileCount === 1 && !imageCount ? "Please read the attached file and summarize it."
    : "Please read the attached files and summarize them.") : "What do you see in this image?";

const fence = text => {
  let longest = 2;
  for (const run of text.matchAll(/`+/g)) longest = Math.max(longest, run[0].length);
  return "`".repeat(longest + 1);
};

/** The block of request text for one file. */
export function fileBlock(name, text) {
  const ticks = fence(text);
  return `File: ${name}\n${ticks}\n${text}\n${ticks}`;
}

/**
 * The text sent to Venice for one user message. `files` are { name, text }.
 * `missing` are names whose text is no longer in memory.
 */
export function buildMessageText(userText, files = [], missing = []) {
  const parts = files.map(f => fileBlock(f.name, f.text));
  if (missing.length) {
    parts.push(`Note: ${missing.map(name => `"${name}"`).join(", ")} ${missing.length === 1 ? "was" : "were"} attached earlier but ${missing.length === 1 ? "is" : "are"} no longer available.`);
  }
  return parts.length ? `${parts.join("\n\n")}\n\n${userText}` : userText;
}

/** Metadata saved with a sent message. The file text itself is never saved. */
export const attachmentInfo = f => ({ id: f.id, name: f.name, size: f.size, kind: f.kind, chars: f.chars, tokens: f.tokens });
