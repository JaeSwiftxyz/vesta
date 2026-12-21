import { EVENTS } from "../../schema.js";

// Private stats dashboard. Every request must carry a valid Cloudflare Access
// token for this application. If anything is missing it refuses, so a
// misconfigured deploy shows nothing instead of showing everything.

const DATASET = "vesta_events";
const RANGES = new Set([1, 7, 30, 90]);
const PROPS = 10;
const SECURITY = {
  "Content-Security-Policy": "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  "Referrer-Policy": "no-referrer",
  "X-Content-Type-Options": "nosniff",
  "Cache-Control": "no-store",
};

const decoder = new TextDecoder();
const base64url = text => Uint8Array.from(atob(text.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0));
let certs = { issuer: "", keys: new Map(), at: 0 };

async function accessKey(issuer, kid) {
  const fresh = certs.issuer === issuer && Date.now() - certs.at < 3600_000;
  if (!fresh || !certs.keys.has(kid)) {
    const response = await fetch(issuer + "/cdn-cgi/access/certs");
    if (!response.ok) return null;
    const { keys = [] } = await response.json();
    const imported = new Map();
    for (const jwk of keys) {
      imported.set(jwk.kid, await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]));
    }
    certs = { issuer, keys: imported, at: Date.now() };
  }
  return certs.keys.get(kid) ?? null;
}

async function allowed(request, env) {
  if (!env.ACCESS_TEAM_DOMAIN || !env.ACCESS_AUD || !env.ACCOUNT_ID || !env.ANALYTICS_TOKEN) return false;
  const token = request.headers.get("Cf-Access-Jwt-Assertion") ?? "";
  const [head, body, signature, extra] = token.split(".");
  if (!head || !body || !signature || extra !== undefined) return false;
  try {
    const header = JSON.parse(decoder.decode(base64url(head)));
    const claims = JSON.parse(decoder.decode(base64url(body)));
    const issuer = "https://" + env.ACCESS_TEAM_DOMAIN.replace(/^https?:\/\//, "").replace(/\/+$/, "");
    const now = Date.now() / 1000;
    const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    if (header.alg !== "RS256" || claims.iss !== issuer || !audiences.includes(env.ACCESS_AUD)) return false;
    if (!(claims.exp > now) || (claims.nbf !== undefined && claims.nbf > now + 60)) return false;
    const key = await accessKey(issuer, header.kid);
    return !!key && await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, base64url(signature), new TextEncoder().encode(head + "." + body));
  } catch {
    return false;
  }
}

async function sql(env, query) {
  const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${env.ACCOUNT_ID}/analytics_engine/sql`, {
    method: "POST",
    headers: { Authorization: "Bearer " + env.ANALYTICS_TOKEN },
    body: query + " FORMAT JSON",
  });
  if (!response.ok) throw new Error("Analytics Engine returned " + response.status + ": " + (await response.text()).slice(0, 300));
  return (await response.json()).data ?? [];
}

// Analytics Engine returns 64 bit counts as strings.
const TEXT = new Set(["app", "day", "tag", "platform"]);
const numbers = rows => rows.map(row => Object.fromEntries(Object.entries(row).map(([key, value]) => [key, TEXT.has(key) ? value : Number(value)])));

function live(env) {
  return sql(env, `SELECT blob1 AS app,
    sumIf(_sample_interval, index1 = 'ping' AND timestamp > now() - INTERVAL '5' MINUTE) AS live,
    sumIf(_sample_interval, index1 = 'open' AND timestamp > now() - INTERVAL '1' HOUR) AS opens_hour,
    sumIf(_sample_interval, index1 = 'active_day' AND timestamp >= toStartOfDay(now())) AS today,
    sumIf(_sample_interval, index1 = 'active_week' AND timestamp >= toStartOfWeek(now())) AS week,
    sumIf(_sample_interval, index1 = 'active_month' AND timestamp >= toStartOfMonth(now())) AS month
    FROM ${DATASET} WHERE timestamp > now() - INTERVAL '32' DAY AND index1 != 'downloads' GROUP BY app`).then(numbers);
}

async function summary(env, days) {
  const range = `timestamp > now() - INTERVAL '${days}' DAY`;
  const props = Array.from({ length: PROPS }, (_, i) => `blob${i + 3} AS p${i + 1}`);
  const [daily, details] = await Promise.all([
    sql(env, `SELECT toStartOfInterval(timestamp, INTERVAL '1' DAY) AS day, blob1 AS app,
      sumIf(_sample_interval, index1 = 'active_day') AS users,
      sumIf(_sample_interval, index1 = 'active_day' AND blob3 = 'true') AS returning,
      sumIf(_sample_interval, index1 = 'm_landed') AS new_users,
      sumIf(_sample_interval, index1 = 'chat_reply') AS replies,
      sumIf(_sample_interval, index1 = 'video_done') AS videos,
      sumIf(_sample_interval, index1 = 'error') AS errors
      FROM ${DATASET} WHERE ${range} AND index1 != 'downloads' GROUP BY day, app ORDER BY day ASC`),
    sql(env, `SELECT index1 AS event, blob1 AS app, blob2 AS version, ${props.join(", ")}, SUM(_sample_interval) AS n
      FROM ${DATASET} WHERE ${range} AND index1 NOT IN ('ping', 'downloads', 'active_day', 'active_month')
      GROUP BY event, app, version, ${props.map((_, i) => "p" + (i + 1)).join(", ")} ORDER BY n DESC LIMIT 5000`),
  ]);
  return {
    days,
    daily: numbers(daily),
    events: details.filter(row => Object.hasOwn(EVENTS, row.event)).map(row => ({
      event: row.event, app: row.app, version: row.version, n: Number(row.n),
      props: Object.fromEntries(Object.keys(EVENTS[row.event]).map((key, i) => [key, row["p" + (i + 1)]]).filter(([, value]) => value !== "")),
    })),
  };
}

async function downloads(env) {
  const latest = (from, to) => sql(env, `SELECT blob2 AS tag, blob3 AS platform, max(double1) AS total FROM ${DATASET}
    WHERE index1 = 'downloads' AND timestamp > now() - INTERVAL '${from}' DAY${to ? ` AND timestamp <= now() - INTERVAL '${to}' DAY` : ""}
    GROUP BY tag, platform`).then(numbers);
  const [now, weekAgo] = await Promise.all([latest(2), latest(8, 7)]);
  return { now, weekAgo };
}

const json = data => new Response(JSON.stringify(data), { headers: { ...SECURITY, "Content-Type": "application/json" } });

export default {
  async fetch(request, env) {
    if (!(await allowed(request, env))) return new Response("Forbidden", { status: 403, headers: SECURITY });
    const url = new URL(request.url);
    try {
      if (url.pathname === "/api/live") return json(await live(env));
      if (url.pathname === "/api/summary") {
        const days = Number(url.searchParams.get("days"));
        return json(await summary(env, RANGES.has(days) ? days : 7));
      }
      if (url.pathname === "/api/downloads") return json(await downloads(env));
    } catch (error) {
      console.error(JSON.stringify({ message: "query failed", path: url.pathname, error: String(error) }));
      return new Response(JSON.stringify({ message: "Query failed. Check the Worker logs." }), { status: 502, headers: { ...SECURITY, "Content-Type": "application/json" } });
    }
    if (url.pathname.startsWith("/api/")) return new Response("Not found", { status: 404, headers: SECURITY });
    const asset = await env.ASSETS.fetch(request);
    const response = new Response(asset.body, asset);
    for (const [key, value] of Object.entries(SECURITY)) response.headers.set(key, value);
    return response;
  },
};
