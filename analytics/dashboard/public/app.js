const LIVE_MS = 30_000;
const SUMMARY_MS = 5 * 60_000;
const DOWNLOADS_MS = 30 * 60_000;
const STEPS = [["m_landed", "Opened"], ["m_key_saved", "Saved key"], ["m_key_valid", "Key worked"], ["m_first_use", "First reply or video"], ["m_returned", "Came back"]];

const state = { days: 7, app: "all", live: [], summary: null, downloads: null };
const $ = id => document.getElementById(id);
const format = new Intl.NumberFormat("en-US");
const fmt = value => format.format(Math.round(value || 0));
const pct = (part, whole) => whole ? Math.round(part / whole * 100) + "%" : "";

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (key === "class") node.className = value;
    else node.setAttribute(key, value);
  }
  for (const child of children) node.append(child instanceof Node ? child : String(child));
  return node;
}

function table(headers, rows, empty = "Nothing yet for this range.") {
  if (!rows.length) return el("p", { class: "empty" }, empty);
  return el("table", {},
    el("thead", {}, el("tr", {}, ...headers.map((h, i) => el("th", i ? { class: "num" } : {}, h)))),
    el("tbody", {}, ...rows.map(row => el("tr", {}, ...row.map((cell, i) => el("td", i ? { class: "num" } : {}, cell))))));
}

function put(id, ...nodes) {
  $(id).replaceChildren(...nodes);
}

async function get(path) {
  const response = await fetch(path, { credentials: "same-origin", cache: "no-store" });
  if (response.status === 403) throw new Error("Your Access session ended. Reload the page to sign in again.");
  if (!response.ok) throw new Error((await response.json().catch(() => ({}))).message || "Request failed with " + response.status);
  return response.json();
}

const pick = rows => state.app === "all" ? rows : rows.filter(row => row.app === state.app);
const events = name => pick(state.summary?.events ?? []).filter(row => row.event === name);
const total = rows => rows.reduce((sum, row) => sum + row.n, 0);

function group(rows, key) {
  const map = new Map();
  for (const row of rows) {
    const label = typeof key === "function" ? key(row) : row.props[key] ?? "unknown";
    map.set(label, (map.get(label) ?? 0) + row.n);
  }
  return [...map].sort((a, b) => b[1] - a[1]);
}

function renderLive() {
  const rows = pick(state.live);
  const sum = key => rows.reduce((value, row) => value + (row[key] || 0), 0);
  $("live").textContent = fmt(sum("live"));
  $("opens").textContent = fmt(sum("opens_hour"));
  $("today").textContent = fmt(sum("today"));
  $("week").textContent = fmt(sum("week"));
  $("month").textContent = fmt(sum("month"));
}

function renderChart() {
  const byDay = new Map();
  for (const row of pick(state.summary.daily)) {
    const day = row.day.slice(0, 10);
    const entry = byDay.get(day) ?? { users: 0, returning: 0, new_users: 0, replies: 0, videos: 0, errors: 0 };
    for (const key of Object.keys(entry)) entry[key] += row[key] || 0;
    byDay.set(day, entry);
  }
  const days = [...byDay].sort(([a], [b]) => a.localeCompare(b));
  const max = Math.max(1, ...days.map(([, d]) => d.users));
  const width = 720, height = 180, gap = 4;
  const bar = days.length ? Math.max(2, (width - gap * days.length) / days.length) : 0;
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", `0 0 ${width} ${height + 20}`);
  svg.setAttribute("role", "img");
  svg.setAttribute("aria-label", "Daily users");
  days.forEach(([day, d], i) => {
    const x = i * (bar + gap);
    const g = document.createElementNS(svg.namespaceURI, "g");
    const title = document.createElementNS(svg.namespaceURI, "title");
    title.textContent = `${day}: ${fmt(d.users)} users, ${fmt(d.returning)} returning, ${fmt(d.replies)} replies, ${fmt(d.videos)} videos`;
    g.append(title);
    for (const [value, cls] of [[d.users, "bar"], [d.returning, "bar returning"]]) {
      const h = value / max * height;
      const rect = document.createElementNS(svg.namespaceURI, "rect");
      Object.entries({ x, y: height - h, width: bar, height: h, rx: Math.min(3, bar / 2), class: cls }).forEach(([k, v]) => rect.setAttribute(k, v));
      g.append(rect);
    }
    if (days.length <= 14 || i % Math.ceil(days.length / 10) === 0) {
      const label = document.createElementNS(svg.namespaceURI, "text");
      Object.entries({ x: x + bar / 2, y: height + 15, class: "tick" }).forEach(([k, v]) => label.setAttribute(k, v));
      label.textContent = day.slice(5);
      g.append(label);
    }
    svg.append(g);
  });
  put("chart", days.length ? svg : el("p", { class: "empty" }, "No visits recorded in this range yet."));
  const sum = key => days.reduce((value, [, d]) => value + d[key], 0);
  put("totals", ...[["New devices", sum("new_users")], ["Replies", sum("replies")], ["Videos", sum("videos")], ["Errors", sum("errors")]]
    .map(([label, value]) => el("div", {}, el("span", {}, label), el("strong", {}, fmt(value)))));
}

function renderFunnel() {
  const sources = new Map();
  for (const [step] of STEPS) {
    for (const row of events(step)) {
      const src = row.props.src ?? "unknown";
      const counts = sources.get(src) ?? Object.fromEntries(STEPS.map(([name]) => [name, 0]));
      counts[step] += row.n;
      sources.set(src, counts);
    }
  }
  const all = Object.fromEntries(STEPS.map(([name]) => [name, 0]));
  for (const counts of sources.values()) for (const [name] of STEPS) all[name] += counts[name];
  const rows = [["All sources", all], ...[...sources].sort((a, b) => b[1].m_landed - a[1].m_landed)];
  put("funnel", table(["Source", ...STEPS.map(([, label]) => label)], all.m_landed || all.m_key_saved ? rows.map(([src, c]) =>
    [src, ...STEPS.map(([name], i) => i ? `${fmt(c[name])} ${pct(c[name], c.m_landed) ? "(" + pct(c[name], c.m_landed) + ")" : ""}` : fmt(c[name]))]) : []));
}

function renderChat() {
  const replies = events("chat_reply");
  const ok = replies.filter(row => row.props.outcome === "ok");
  const share = flag => pct(total(ok.filter(row => row.props[flag] === "true")), total(ok));
  put("chat",
    table(["Outcome", "Replies"], group(replies, "outcome").map(([k, n]) => [k, fmt(n)])),
    table(["Successful replies used", "Share"], [["Auto model", share("auto")], ["Deep", share("deep")], ["Images", share("images")],
      ["Documents", share("docs")], ["CSV", share("csv")], ["Fallback after refusal", share("fallback")],
      ...group(ok, row => "Web " + (row.props.web ?? "unknown")).map(([k, n]) => [k, pct(n, total(ok))])].filter(([, v]) => v), ""),
    table(["Route", "Replies"], group(replies, "route").map(([k, n]) => [k.replace("_", " "), fmt(n)]), ""));
  put("models", table(["Model", "Replies", "Picked"], (() => {
    const picks = new Map(group(events("model_pick").filter(row => row.props.where === "chat"), "model"));
    const seen = new Map(group(replies, "model"));
    for (const key of picks.keys()) if (!seen.has(key)) seen.set(key, 0);
    return [...seen].sort((a, b) => b[1] - a[1]).slice(0, 15).map(([model, n]) => [model, fmt(n), fmt(picks.get(model) ?? 0)]);
  })()));
}

function renderVideo() {
  const done = events("video_done");
  put("video",
    table(["Quotes", "Count"], group(events("video_quote"), row => `${row.props.mode} ${row.props.outcome}`).map(([k, n]) => [k.replace("_", " "), fmt(n)])),
    table(["Finished", "Count"], [
      ...group(done, "outcome").map(([k, n]) => [k, fmt(n)]),
      ...group(events("video_enhance"), row => "Enhance " + row.props.outcome.replace("_", " ")).map(([k, n]) => [k, fmt(n)]),
      ...group(events("frame_made"), row => "Frame " + row.props.outcome).map(([k, n]) => [k, fmt(n)]),
      ["Frames used", fmt(total(events("frame_used")))],
    ].filter(([, n]) => n !== "0"), ""),
    table(["Input", "Videos"], group(done, "input").map(([k, n]) => [k, fmt(n)]), ""));
  put("videoModels", table(["Model", "Finished", "Failed"], (() => {
    const models = new Map();
    for (const row of done) {
      const entry = models.get(row.props.model ?? "unknown") ?? [0, 0];
      entry[row.props.outcome === "completed" ? 0 : 1] += row.n;
      models.set(row.props.model ?? "unknown", entry);
    }
    return [...models].sort((a, b) => b[1][0] - a[1][0]).slice(0, 12).map(([model, [ok, bad]]) => [model, fmt(ok), fmt(bad)]);
  })()));
}

function renderErrors() {
  const rows = group(events("error"), row => [row.props.area, row.props.status || "none", (row.props.kind ?? "").replace("_", " ")].join("|"));
  put("errors", table(["Where", "Status", "Kind", "Count"],
    rows.slice(0, 20).map(([key, n]) => [...key.split("|"), fmt(n)]), "No errors in this range."));
}

function renderToggles() {
  const rows = new Map();
  for (const row of events("toggle")) {
    const entry = rows.get(row.props.name) ?? { on: 0, off: 0, auto: 0 };
    entry[row.props.value] += row.n;
    rows.set(row.props.name, entry);
  }
  put("toggles", table(["Setting", "On", "Off", "Auto"], [...rows].sort((a, b) => (b[1].on + b[1].off) - (a[1].on + a[1].off))
    .map(([name, c]) => [name.replace("_", " "), fmt(c.on), fmt(c.off), c.auto ? fmt(c.auto) : ""])));
}

function renderExtras() {
  put("extras",
    table(["Files added", "Count"], group(events("files_added"), "kind").map(([k, n]) => [k, fmt(n)]), "No files added."),
    table(["Link", "Clicks"], group(events("click"), "to").map(([k, n]) => [k.replaceAll("_", " "), fmt(n)]), "No tracked clicks."),
    table(["Other", "Count"], [["Chats saved", fmt(total(events("export_chat")))]], ""));
}

function renderCohorts() {
  const cohorts = new Map();
  for (const row of events("active_week")) {
    const entry = cohorts.get(row.props.cohort) ?? { first: 0, back: 0 };
    entry[row.props.returning === "true" ? "back" : "first"] += row.n;
    cohorts.set(row.props.cohort, entry);
  }
  put("cohorts", table(["First week", "New", "Active again later"], [...cohorts].sort(([a], [b]) => b.localeCompare(a)).slice(0, 12)
    .map(([week, c]) => [week, fmt(c.first), fmt(c.back)]), "Weekly data appears after the first full week."));
}

function renderPlatforms() {
  const opens = events("open");
  put("platforms",
    table(["App version", "Opens"], group(opens, row => `${row.app} ${row.version}`).slice(0, 10).map(([k, n]) => [k, fmt(n)])),
    table(["System", "Opens"], group(opens, "os").map(([k, n]) => [k, fmt(n)]), ""));
}

function renderDownloads() {
  if (!state.downloads) return;
  const key = row => row.tag + " " + row.platform;
  const before = new Map(state.downloads.weekAgo.map(row => [key(row), row.total]));
  const tags = new Map();
  const platforms = new Map();
  for (const row of state.downloads.now) {
    if (row.platform === "checksums") continue;
    const recent = row.total - (before.get(key(row)) ?? row.total);
    const tag = tags.get(row.tag) ?? [0, 0];
    tag[0] += row.total;
    tag[1] += recent;
    tags.set(row.tag, tag);
    platforms.set(row.platform, (platforms.get(row.platform) ?? 0) + row.total);
  }
  put("downloads",
    table(["Release", "All time", "Last 7 days"], [...tags].sort(([a], [b]) => b.localeCompare(a, undefined, { numeric: true })).slice(0, 10)
      .map(([tag, [all, recent]]) => [tag, fmt(all), fmt(recent)]), "The first snapshot runs within an hour of deploying."),
    table(["Platform", "All time"], [...platforms].sort((a, b) => b[1] - a[1]).map(([k, n]) => [k.replace("_", " "), fmt(n)]), ""));
}

function renderSummary() {
  if (!state.summary) return;
  renderChart();
  renderFunnel();
  renderChat();
  renderVideo();
  renderErrors();
  renderToggles();
  renderExtras();
  renderCohorts();
  renderPlatforms();
}

function status(text, error = false) {
  $("status").textContent = text;
  $("status").classList.toggle("error", error);
}

async function load(kind) {
  try {
    if (kind === "live") state.live = await get("/api/live");
    if (kind === "summary") state.summary = await get("/api/summary?days=" + state.days);
    if (kind === "downloads") state.downloads = await get("/api/downloads");
    if (kind === "live") renderLive();
    else if (kind === "summary") renderSummary();
    else renderDownloads();
    status("Updated " + new Date().toLocaleTimeString());
  } catch (error) {
    status(error.message, true);
  }
}

const timers = [];
function schedule() {
  timers.splice(0).forEach(clearInterval);
  if (document.visibilityState !== "visible") return;
  timers.push(setInterval(() => load("live"), LIVE_MS), setInterval(() => load("summary"), SUMMARY_MS), setInterval(() => load("downloads"), DOWNLOADS_MS));
}

document.querySelectorAll("[data-days]").forEach(button => button.addEventListener("click", () => {
  state.days = Number(button.dataset.days);
  document.querySelectorAll("[data-days]").forEach(other => other.setAttribute("aria-pressed", String(other === button)));
  load("summary");
}));
$("app").addEventListener("change", event => {
  state.app = event.target.value;
  renderLive();
  renderSummary();
});
$("refresh").addEventListener("click", () => ["live", "summary", "downloads"].forEach(load));
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") load("live");
  schedule();
});

["live", "summary", "downloads"].forEach(load);
schedule();
