// The complete list of anonymous usage counts Vesta can send. The app, the local
// helper and the counter Worker all check events against this file, and anything
// not listed here is dropped. Values are fixed labels, yes or no, public Venice
// model IDs, or HTTP status numbers. There is no field for free text.

export const ENDPOINT = "https://vesta.theblockchaingods.com/api/e";
export const MAX_EVENTS = 25;
export const MAX_BYTES = 16384;

export const APPS = ["browser", "desktop", "local"];
export const SOURCES = ["x", "reddit", "github", "google", "bing", "duckduckgo", "venice", "telegram", "linkedin",
  "facebook", "youtube", "hackernews", "producthunt", "download", "source_code", "direct", "other"];
const OS = ["windows", "mac", "linux", "ios", "android", "other"];
const AGE = ["0d", "1d", "2-6d", "7-13d", "14-29d", "30d+"];
const AFTER = ["1d", "2-6d", "7-29d", "30d+"];
const INPUT = ["text", "animate", "reference"];
const FILE_KINDS = ["csv", "pdf", "text", "code", "json", "markdown", "image"];
export const ERROR_KINDS = ["plan_required", "key_rejected", "low_balance", "denied", "rate_limited", "bad_request",
  "not_found", "timeout", "server", "network", "no_model", "empty", "price_changed", "storage", "other"];
export const TOGGLES = ["web", "deep", "private_only", "uncensored_only", "price_ceiling", "enter_sends",
  "enhance_prompt", "video_manual"];
export const LINKS = ["venice_referral", "venice_api_settings", "desktop_download", "github", "tip_stripe", "tip_crypto"];

const bool = "bool", cohort = "cohort", model = "model", status = "status", duration = "duration", resolution = "resolution";

// Property order is also the storage order on the counter, so only append new properties.
export const EVENTS = {
  open: { os: OS },
  active_day: { returning: bool, age: AGE, key: bool, cohort },
  active_week: { returning: bool, cohort },
  active_month: { returning: bool, cohort },
  ping: {},
  m_landed: { src: SOURCES, cohort },
  m_key_saved: { src: SOURCES, cohort, remember: bool },
  m_key_valid: { src: SOURCES, cohort },
  m_first_use: { src: SOURCES, cohort, kind: ["chat", "video"] },
  m_returned: { src: SOURCES, cohort, after: AFTER },
  chat_reply: { route: ["send", "retry", "follow_up"], auto: bool, outcome: ["ok", "error", "stopped", "empty", "no_model"],
    web: ["auto", "on", "off"], deep: bool, fallback: bool, images: bool, docs: bool, csv: bool, model },
  files_added: { kind: FILE_KINDS, count: ["1", "2", "3", "4"] },
  video_quote: { mode: ["auto", "manual", "compare", "shorter", "frame"], input: INPUT, enhance: bool,
    outcome: ["ok", "none", "over_ceiling", "error"] },
  video_enhance: { outcome: ["ok", "kept_original", "failed"] },
  frame_made: { outcome: ["ok", "failed"], model },
  frame_used: {},
  video_done: { outcome: ["completed", "failed", "timeout"], model, input: INPUT, duration, resolution, sound: bool },
  toggle: { name: TOGGLES, value: ["on", "off", "auto"] },
  model_pick: { where: ["chat", "video"], model },
  error: { area: ["chat", "video", "frame", "models", "key_storage"], status, kind: ERROR_KINDS },
  click: { to: LINKS },
  export_chat: {},
};

const own = (object, key) => Object.prototype.hasOwnProperty.call(object, key);

function valid(rule, value) {
  if (Array.isArray(rule)) return rule.includes(value);
  if (rule === bool) return typeof value === "boolean";
  if (rule === status) return Number.isInteger(value) && value >= 0 && value < 600;
  if (typeof value !== "string") return false;
  if (rule === cohort) return /^\d{4}-W(0[1-9]|[1-4]\d|5[0-3])$/.test(value);
  if (rule === model) return /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,63}$/.test(value);
  if (rule === duration) return /^\d{1,3}s$/.test(value);
  if (rule === resolution) return /^[A-Za-z0-9]{1,8}$/.test(value);
  return false;
}

export const isModelId = value => valid(model, value);

export function cleanEvent(event) {
  if (!event || typeof event !== "object" || Array.isArray(event)) return null;
  if (Object.keys(event).some(key => key !== "e" && key !== "p")) return null;
  const rules = typeof event.e === "string" && own(EVENTS, event.e) ? EVENTS[event.e] : null;
  const props = event.p ?? {};
  if (!rules || !props || typeof props !== "object" || Array.isArray(props)) return null;
  for (const [key, value] of Object.entries(props)) if (!own(rules, key) || !valid(rules[key], value)) return null;
  return { e: event.e, p: Object.fromEntries(Object.keys(rules).filter(key => own(props, key)).map(key => [key, props[key]])) };
}

export function cleanBatch(batch, app = batch?.app) {
  if (!batch || typeof batch !== "object" || Array.isArray(batch)) return null;
  if (Object.keys(batch).some(key => !["app", "v", "events"].includes(key))) return null;
  if (!APPS.includes(app) || batch.app !== app) return null;
  if (typeof batch.v !== "string" || !/^\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(batch.v)) return null;
  if (!Array.isArray(batch.events) || !batch.events.length || batch.events.length > MAX_EVENTS) return null;
  const events = batch.events.map(cleanEvent).filter(Boolean);
  return events.length ? { app, v: batch.v, events } : null;
}

// One counter row per event: index is the event name, then app, version and the
// event's properties in schema order. Missing properties are stored as "".
export function dataPoint(app, v, { e, p }) {
  return { indexes: [e], blobs: [app, v, ...Object.keys(EVENTS[e]).map(key => own(p, key) ? String(p[key]) : "")], doubles: [1] };
}

export function blobColumn(event, prop) {
  const index = Object.keys(EVENTS[event]).indexOf(prop);
  if (index < 0) throw new Error("Unknown property");
  return "blob" + (index + 3);
}

export const utcDay = date => date.toISOString().slice(0, 10);
export const utcMonth = date => date.toISOString().slice(0, 7);

export function isoWeek(date) {
  const day = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  day.setUTCDate(day.getUTCDate() + 4 - (day.getUTCDay() || 7));
  const yearStart = Date.UTC(day.getUTCFullYear(), 0, 1);
  const week = Math.ceil(((day.getTime() - yearStart) / 86400000 + 1) / 7);
  return day.getUTCFullYear() + "-W" + String(week).padStart(2, "0");
}

export function daysBetween(from, to) {
  return Math.max(0, Math.round((Date.parse(to) - Date.parse(from)) / 86400000));
}

export function ageBucket(days) {
  return days < 1 ? "0d" : days < 2 ? "1d" : days < 7 ? "2-6d" : days < 14 ? "7-13d" : days < 30 ? "14-29d" : "30d+";
}

export function afterBucket(days) {
  return days < 2 ? "1d" : days < 7 ? "2-6d" : days < 30 ? "7-29d" : "30d+";
}

const TAG_ALIASES = { twitter: "x", hn: "hackernews", ph: "producthunt", tg: "telegram", fb: "facebook", yt: "youtube", gh: "github" };
const HOSTS = [
  [/(^|\.)(x\.com|twitter\.com|t\.co)$/, "x"],
  [/(^|\.)(reddit\.com|redd\.it)$/, "reddit"],
  [/(^|\.)github\.(com|io)$/, "github"],
  [/(^|\.)google\.[a-z.]+$/, "google"],
  [/(^|\.)bing\.com$/, "bing"],
  [/(^|\.)duckduckgo\.com$/, "duckduckgo"],
  [/(^|\.)venice\.ai$/, "venice"],
  [/(^|\.)(t\.me|telegram\.org)$/, "telegram"],
  [/(^|\.)(linkedin\.com|lnkd\.in)$/, "linkedin"],
  [/(^|\.)(facebook\.com|fb\.com|fb\.me)$/, "facebook"],
  [/(^|\.)(youtube\.com|youtu\.be)$/, "youtube"],
  [/^news\.ycombinator\.com$/, "hackernews"],
  [/(^|\.)producthunt\.com$/, "producthunt"],
];

// Turns a ?ref= tag or the referring site into one fixed label. The full address is never kept.
export function sourceFrom(search, referrer, ownHost) {
  const params = new URLSearchParams(search);
  const tag = (params.get("ref") || params.get("utm_source") || "").trim().toLowerCase();
  if (tag) {
    const label = TAG_ALIASES[tag] ?? tag;
    return SOURCES.includes(label) && label !== "download" && label !== "source_code" && label !== "direct" ? label : "other";
  }
  let host = "";
  try { host = new URL(referrer).hostname.toLowerCase(); } catch { /* No referrer. */ }
  if (!host || host === ownHost) return "direct";
  return HOSTS.find(([pattern]) => pattern.test(host))?.[1] ?? "other";
}

const CODE = new Set(["c", "cpp", "h", "hpp", "cs", "java", "kt", "swift", "rb", "php", "mjs", "cjs", "js", "ts", "tsx",
  "jsx", "py", "sql", "sh", "ps1", "rs", "go", "html", "css", "xml", "yaml", "yml"]);
const IMAGES = new Set(["png", "jpg", "jpeg", "webp", "gif"]);

// Only the file type leaves this function. File names never do.
export function fileCategory(name) {
  const extension = String(name).toLowerCase().split(".").pop() ?? "";
  if (extension === "csv" || extension === "tsv") return "csv";
  if (extension === "pdf") return "pdf";
  if (extension === "json") return "json";
  if (extension === "md" || extension === "markdown") return "markdown";
  if (IMAGES.has(extension)) return "image";
  if (CODE.has(extension)) return "code";
  return "text";
}

export function errorKind(code) {
  if (code === 401) return "key_rejected";
  if (code === 402) return "low_balance";
  if (code === 403) return "denied";
  if (code === 404) return "not_found";
  if (code === 408 || code === 504) return "timeout";
  if (code === 429) return "rate_limited";
  if (code >= 400 && code < 500) return "bad_request";
  if (code >= 500) return "server";
  if (code === 0) return "network";
  return "other";
}

export function assetPlatform(name) {
  const lower = String(name).toLowerCase();
  if (lower === "sha256sums.txt") return "checksums";
  if (/\.(exe|msi)$/.test(lower)) return "windows";
  if (/aarch64\.dmg$|arm64\.dmg$/.test(lower)) return "mac_arm";
  if (/\.dmg$/.test(lower)) return "mac_intel";
  if (/\.(appimage|deb|rpm)$/.test(lower)) return "linux";
  return "other";
}
