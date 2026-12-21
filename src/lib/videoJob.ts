export const maxBytes = 256 * 1024 * 1024;

export async function validateMp4(file: Blob) {
  // Read box headers only. Reject truncated responses before deleting the upstream copy.
  let movie = false, media = false, offset = 0;
  for (let count=0; offset < file.size && count < 10000; count++) {
    const header = new DataView(await file.slice(offset,offset+16).arrayBuffer());
    if (header.byteLength < 8) return false;
    const type = header.getUint32(4);
    let size = header.getUint32(0);
    if (size === 1) {
      if (header.byteLength < 16) return false;
      size = Number(header.getBigUint64(8));
      if (size < 16) return false;
    }
    if (!offset && (type !== 0x66747970 || size < 16)) return false; // ftyp
    if (size < 8 || offset+size > file.size) return false;
    if (type === 0x6d6f6f76 && size > 16) movie = true; // moov
    if (type === 0x6d646174 && size > 8) media = true; // mdat
    offset += size;
  }
  return movie && media && offset === file.size;
}
export async function readVideo(res: Response, limit = maxBytes) {
  const length = Number(res.headers.get("content-length"));
  const reader = res.body?.getReader();
  if (!reader || length > limit || !/^video\/mp4\b/i.test(res.headers.get("content-type") || "")) {
    await reader?.cancel();
    throw new Error("Unavailable video");
  }
  const chunks: BlobPart[] = [];
  let bytes = 0;
  try {
    for (;;) {
      let expired = false;
      const timer = setTimeout(() => {
        expired = true;
        void reader.cancel().catch(()=>{});
      },60000);
      const chunk = await reader.read().finally(()=>clearTimeout(timer));
      if (expired) throw new Error("Interrupted");
      if (chunk.done) break;
      bytes += chunk.value.length;
      if (bytes > limit) throw new Error("Too large");
      chunks.push(chunk.value as BlobPart);
    }
    if (length && bytes !== length) throw new Error("Interrupted");
    return new Blob(chunks,{type:"video/mp4"});
  } finally { await reader.cancel().catch(()=>{}); }
}
export function progress(data: {average_execution_time?: number; execution_duration?:number}) {
  const {average_execution_time:a,execution_duration:d} = data;
  return a && a>0 && d!=null && d>=0 && Number.isFinite(d/a) ? Math.min(99,Math.floor(100*d/a)) : undefined;
}
export function safeLink(value: unknown) {
  if (typeof value !== "string") return;
  try {
    const u = new URL(value);
    if (u.origin === "https://api.venice.ai" && !u.username && !u.password) return u.href;
  } catch { return; }
}
type ErrorBody = {retryAfter?:string; retryable?:boolean; credits_refunded?:boolean; message?:unknown; error?:unknown; detail?:unknown};

/** A short, plain text summary of what Venice said was wrong with a request.
 * Accepts the shapes Venice and Vesta's own proxies use. Never returns
 * markup, links, long encoded data or anything that looks like a secret. */
export function errorDetail(body: ErrorBody | null | undefined) {
  const error = body?.error;
  const raw = [body?.message, body?.detail, typeof error === "string" ? error : (error as {message?:unknown} | null | undefined)?.message]
    .find(v => typeof v === "string" && v.trim());
  if (typeof raw !== "string") return "";
  let text = raw;
  for (let prev = ""; prev !== text;) {
    prev = text;
    text = text.replace(/<[^<>]*>/g, "");
  }
  text = text.replace(/[<>]/g, "")
    .replace(/data:[^\s"']+/gi, " ")
    .replace(/\bhttps?:\/\/\S+/gi, " ")
    .replace(/\b(?:Bearer|Basic)\s+\S+/gi, " ")
    .replace(/\b[A-Za-z0-9+/_-]{32,}={0,2}/g, " ")
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/[\p{C}\p{So}\p{Sk}]/gu, " ")
    .replace(/\s+/g, " ").trim();
  if ([...text].length > 160) text = [...text].slice(0, 157).join("").trimEnd() + "...";
  return text && !/[.!?]$/.test(text) ? text + "." : text;
}

export class VideoError extends Error {
  delay: number;
  retry: boolean;
  status: number;
  constructor(status: number, body: ErrorBody = {}) {
    const rejected = status===422 || status===400;
    const detail = rejected ? errorDetail(body) : "";
    const reason = status===401 ? "Check your Venice API key." : status===402 ? "Check your Venice balance." :
      status===413 ? "The image or request is too large." : status===429 ? "Venice is busy. Try again later." :
      rejected ? "Venice could not use these settings." + (detail ? " Venice said: " + detail : "") : "Venice could not finish the request.";
    super(reason + (body.credits_refunded===true ? " Credits were refunded." :
      body.credits_refunded===false ? " Credits were not refunded." : ""));
    this.status=status;
    this.delay=body.retryAfter ? Math.max(0,(Number(body.retryAfter)*1000 || Date.parse(body.retryAfter)-Date.now())||0) : 0;
    this.retry = body.credits_refunded !== true && (typeof body.retryable === "boolean"
      ? body.retryable : [429,502,503,504].includes(status));
  }
}
