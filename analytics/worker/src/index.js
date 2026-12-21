import { MAX_BYTES, assetPlatform, cleanBatch, dataPoint } from "../../schema.js";

// Receives anonymous usage counts from Vesta and stores one row per allowed event
// in Workers Analytics Engine. Nothing about the request itself is kept: no IP
// address, headers, cookies or timestamps beyond the row's own write time.

const SITE = "https://vesta.theblockchaingods.com";
const REPO = "TheBlockchainGods/vesta";
const RELEASES = 30;

const reply = status => new Response(null, { status, headers: { "Cache-Control": "no-store" } });

async function readBody(request) {
  const declared = Number(request.headers.get("Content-Length"));
  if (declared > MAX_BYTES) return null;
  const text = await request.text();
  if (text.length > MAX_BYTES) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

async function receive(request, env) {
  if (request.method !== "POST") return new Response(null, { status: 405, headers: { Allow: "POST" } });
  // Desktop and the local helper send without an Origin. Browsers must come from the official site.
  const origin = request.headers.get("Origin");
  if (origin && origin !== SITE) return reply(403);
  if (!(request.headers.get("Content-Type") ?? "").startsWith("application/json")) return reply(415);
  const batch = cleanBatch(await readBody(request));
  if (!batch) return reply(400);
  for (const event of batch.events) env.EVENTS.writeDataPoint(dataPoint(batch.app, batch.v, event));
  return reply(204);
}

// Hourly snapshot of public GitHub Releases download totals, one row per release and platform.
async function snapshot(env) {
  const headers = { Accept: "application/vnd.github+json", "User-Agent": "vesta-analytics", "X-GitHub-Api-Version": "2022-11-28" };
  if (env.GITHUB_TOKEN) headers.Authorization = "Bearer " + env.GITHUB_TOKEN;
  const response = await fetch(`https://api.github.com/repos/${REPO}/releases?per_page=${RELEASES}`, { headers });
  if (!response.ok) return;
  const releases = await response.json();
  for (const release of Array.isArray(releases) ? releases : []) {
    const tag = String(release.tag_name ?? "").slice(0, 32);
    if (!tag || release.draft) continue;
    const totals = new Map();
    for (const asset of release.assets ?? []) {
      const platform = assetPlatform(asset.name);
      totals.set(platform, (totals.get(platform) ?? 0) + (Number(asset.download_count) || 0));
    }
    for (const [platform, count] of totals) {
      env.EVENTS.writeDataPoint({ indexes: ["downloads"], blobs: ["github", tag, platform], doubles: [count] });
    }
  }
}

export default {
  fetch: receive,
  scheduled(_controller, env, ctx) {
    ctx.waitUntil(snapshot(env));
  },
};
