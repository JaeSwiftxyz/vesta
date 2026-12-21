import { invoke } from "@tauri-apps/api/core";
import { browser, desktop } from "../config/mode";
import {
  MAX_EVENTS, afterBucket, ageBucket, cleanEvent, daysBetween, errorKind, fileCategory, isModelId, isoWeek, sourceFrom,
  utcDay, utcMonth, type App, type Batch, type UsageEvent, type Value,
} from "../../analytics/schema.js";

// Anonymous usage counts. This is the only module that talks to the counter, and
// every event passes the allowlist in analytics/schema.js before it is queued.
// Never pass keys, prompts, messages, file names or other user text in here.

const OFF_KEY = "vesta-analytics-off";
const NOTEBOOK_KEY = "vesta-analytics-v1";
const PING_MS = 5 * 60_000;
const app: App = desktop ? "desktop" : browser ? "browser" : "local";

// Stays on this device. Only yes or no answers and fixed labels derived from it are sent.
type Notebook = {
  first: string; cohort: string; src: string; done: string[];
  day?: string; week?: string; month?: string; used?: string;
};
type Start = { hasKey: boolean; remembered: boolean; helperAllows?: boolean };

let started = false;
let lastStart: Start | undefined;
let helperOff = false;
let choice: boolean | undefined;
let hasKey = false;
let notebook: Notebook | null = null;
let queue: UsageEvent[] = [];
let timer: ReturnType<typeof setTimeout> | undefined;
let lastPing = 0;

export function privacySignal() {
  const nav = navigator as Navigator & { globalPrivacyControl?: boolean; doNotTrack?: string | null };
  return nav.globalPrivacyControl === true || nav.doNotTrack === "1" || (window as { doNotTrack?: string }).doNotTrack === "1";
}

function optedOut() {
  if (choice !== undefined) return !choice;
  try {
    return localStorage.getItem(OFF_KEY) === "true";
  } catch {
    return false;
  }
}

// Desktop builds without a published revision are local test builds.
const official = () => !desktop || !!__REVISION__;
const enabled = () => official() && !helperOff && !privacySignal() && !optedOut();

export function sharingState() {
  return { on: !optedOut(), blockedBy: privacySignal() ? "browser" as const : helperOff ? "helper" as const : null };
}

export function setSharing(on: boolean) {
  choice = on;
  try {
    if (on) localStorage.removeItem(OFF_KEY);
    else localStorage.setItem(OFF_KEY, "true");
  } catch { /* The choice still applies for this session. */ }
  if (!on) {
    queue = [];
    clearTimeout(timer);
    timer = undefined;
  } else if (lastStart) startAnalytics(lastStart);
}

export function startAnalytics(options: Start) {
  lastStart = options;
  helperOff = options.helperAllows === false;
  hasKey = options.hasKey;
  if (started || !enabled()) return;
  started = true;
  notebook = openNotebook();
  stripTags();
  track("open", { os: os() });
  milestone("m_landed");
  if (hasKey) milestone("m_key_saved", { remember: options.remembered });
  tick();
  setInterval(tick, 60_000);
  document.addEventListener("visibilitychange", tick);
  document.addEventListener("click", trackLink, true);
  addEventListener("pagehide", flush);
}

export function track(e: string, p: Record<string, Value> = {}) {
  if (!started || !enabled()) return;
  const allowed = Object.fromEntries(Object.entries(p).filter(([key, value]) => cleanEvent({ e, p: { [key]: value } })));
  const event = cleanEvent({ e, p: allowed });
  if (!event) return;
  queue.push(event);
  if (queue.length >= MAX_EVENTS) flush();
  else timer ??= setTimeout(flush, 2000);
}

export function trackToggle(name: string, value: boolean | "auto" | "on" | "off") {
  track("toggle", { name, value: typeof value === "boolean" ? (value ? "on" : "off") : value });
}

export function trackKeySaved(remember: boolean) {
  hasKey = true;
  milestone("m_key_saved", { remember });
}

export function trackKeyValid() {
  hasKey = true;
  milestone("m_key_valid");
}

export function trackFirstUse(kind: "chat" | "video") {
  if (!notebook || !enabled()) return;
  notebook.used ??= utcDay(new Date());
  if (!notebook.done.includes("m_first_use")) milestone("m_first_use", { kind });
  else save();
}

export function trackError(area: string, error: unknown, kind?: string) {
  const status = (error as { status?: unknown } | null)?.status;
  const code = typeof status === "number" && Number.isInteger(status) ? status : 0;
  track("error", { area, status: code, kind: kind ?? errorKind(code) });
}

export function trackFiles(names: string[]) {
  const counts = new Map<string, number>();
  for (const name of names) {
    const kind = fileCategory(name);
    counts.set(kind, (counts.get(kind) ?? 0) + 1);
  }
  for (const [kind, count] of counts) track("files_added", { kind, count: String(Math.min(count, 4)) });
}

// Only IDs from Venice's public model lists are sent. Anything else becomes "other".
export function modelLabel(id: string | undefined, models: readonly { id: string }[]) {
  return id && isModelId(id) && models.some(model => model.id === id) ? id : "other";
}

function milestone(e: string, extra: Record<string, Value> = {}) {
  const book = notebook;
  if (!book || !enabled() || book.done.includes(e)) return;
  book.done.push(e);
  save();
  track(e, { src: book.src, cohort: book.cohort, ...extra });
}

function openNotebook(): Notebook | null {
  const now = new Date();
  let book: Notebook | null = null;
  try {
    const saved = JSON.parse(localStorage.getItem(NOTEBOOK_KEY) ?? "null");
    if (saved && typeof saved.first === "string" && typeof saved.cohort === "string" && Array.isArray(saved.done)) book = saved;
  } catch { /* Start a new notebook below. */ }
  book ??= { first: utcDay(now), cohort: isoWeek(now), src: firstSource(), done: [] };
  // Without storage every visit would look new, so unique and milestone counts are skipped.
  return save(book) ? book : null;
}

function save(book = notebook) {
  if (!book) return false;
  try {
    localStorage.setItem(NOTEBOOK_KEY, JSON.stringify(book));
    return true;
  } catch {
    return false;
  }
}

function markActive() {
  const book = notebook;
  if (!book) return;
  const now = new Date();
  const today = utcDay(now), week = isoWeek(now), month = utcMonth(now);
  if (book.day !== today) {
    book.day = today;
    track("active_day", { returning: book.first !== today, age: ageBucket(daysBetween(book.first, today)), key: hasKey, cohort: book.cohort });
  }
  if (book.week !== week) {
    book.week = week;
    track("active_week", { returning: book.cohort !== week, cohort: book.cohort });
  }
  if (book.month !== month) {
    book.month = month;
    track("active_month", { returning: book.first.slice(0, 7) !== month, cohort: book.cohort });
  }
  save();
  if (book.used && book.used < today) milestone("m_returned", { after: afterBucket(daysBetween(book.used, today)) });
}

function tick() {
  if (!enabled()) return;
  markActive();
  if (document.visibilityState !== "visible") {
    flush();
  } else if (Date.now() - lastPing >= PING_MS - 5000) {
    lastPing = Date.now();
    track("ping");
  }
}

function flush() {
  clearTimeout(timer);
  timer = undefined;
  if (!enabled()) {
    queue = [];
    return;
  }
  while (queue.length) send({ app, v: __APP_VERSION__, events: queue.splice(0, MAX_EVENTS) });
}

function send(batch: Batch) {
  if (desktop) {
    void invoke("track", { batch }).catch(() => {});
    return;
  }
  void fetch(browser ? "/api/e" : "/api/track", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(batch),
    keepalive: true,
    credentials: "omit",
    cache: "no-store",
    referrerPolicy: "no-referrer",
  }).catch(() => {});
}

function firstSource() {
  if (desktop) return "download";
  if (!browser) return "source_code";
  return sourceFrom(location.search, document.referrer, location.hostname);
}

function stripTags() {
  if (!browser) return;
  const url = new URL(location.href);
  const tags = [...url.searchParams.keys()].filter(key => key === "ref" || key.startsWith("utm_"));
  if (!tags.length) return;
  for (const key of tags) url.searchParams.delete(key);
  history.replaceState(history.state, "", url.pathname + url.search + url.hash);
}

function os() {
  const agent = navigator.userAgent;
  if (/iPhone|iPad|iPod/.test(agent)) return "ios";
  if (/Android/.test(agent)) return "android";
  if (/Windows/.test(agent)) return "windows";
  if (/Macintosh|Mac OS X/.test(agent)) return "mac";
  if (/Linux|CrOS/.test(agent)) return "linux";
  return "other";
}

const LINKS: [RegExp, string][] = [
  [/^https:\/\/venice\.ai\/chat\?ref=/, "venice_referral"],
  [/^https:\/\/venice\.ai\/settings\/api/, "venice_api_settings"],
  [/^https:\/\/github\.com\/TheBlockchainGods\/vesta\/releases/, "desktop_download"],
  [/^https:\/\/github\.com\/TheBlockchainGods(\/vesta)?\/?$/, "github"],
  [/^https:\/\/buy\.stripe\.com\//, "tip_stripe"],
];

function trackLink(event: MouseEvent) {
  const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
  if (!(link instanceof HTMLAnchorElement)) return;
  const to = LINKS.find(([pattern]) => pattern.test(link.href))?.[1];
  if (to) track("click", { to });
}
