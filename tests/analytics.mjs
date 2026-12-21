// Plain Node tests for anonymous usage counts: the shared allowlist, the counter
// Worker and the dashboard's Access check. Run with: node tests/analytics.mjs

import assert from "node:assert/strict";
import {
  EVENTS, MAX_BYTES, MAX_EVENTS, afterBucket, ageBucket, assetPlatform, blobColumn, cleanBatch, cleanEvent, dataPoint,
  errorKind, fileCategory, isoWeek, sourceFrom,
} from "../analytics/schema.js";
import counter from "../analytics/worker/src/index.js";
import dashboard from "../analytics/dashboard/src/index.js";

let passed = 0;
async function test(name, fn) {
  try {
    await fn();
    passed++;
  } catch (err) {
    console.error(`FAIL: ${name}`);
    throw err;
  }
}

const batch = (events, extra = {}) => ({ app: "browser", v: "1.4.0", events, ...extra });

await test("cleanEvent keeps allowed events and puts properties in schema order", () => {
  assert.deepEqual(cleanEvent({ e: "toggle", p: { value: "on", name: "web" } }), { e: "toggle", p: { name: "web", value: "on" } });
  assert.deepEqual(cleanEvent({ e: "ping" }), { e: "ping", p: {} });
  assert.deepEqual(cleanEvent({ e: "error", p: { area: "chat", status: 429, kind: "rate_limited" } }),
    { e: "error", p: { area: "chat", status: 429, kind: "rate_limited" } });
});

await test("cleanEvent refuses anything that could carry user text", () => {
  for (const event of [
    { e: "unknown" },
    { e: "toggle", p: { name: "web", value: "maybe" } },
    { e: "toggle", p: { name: "web", value: "on", note: "hi" } },
    { e: "chat_reply", p: { model: "my secret prompt" } },
    { e: "chat_reply", p: { model: "a".repeat(65) } },
    { e: "chat_reply", p: { auto: "true" } },
    { e: "error", p: { status: 600 } },
    { e: "error", p: { status: 4.5 } },
    { e: "active_day", p: { cohort: "2026-W54" } },
    { e: "video_done", p: { duration: "five seconds" } },
    { e: "files_added", p: { kind: "notes.txt" } },
    { e: "ping", extra: 1 },
    { e: "ping", p: [] },
    { e: "toString" },
    { e: "ping", p: { constructor: "x" } },
    null, "ping", [],
  ]) assert.equal(cleanEvent(event), null, JSON.stringify(event));
});

await test("cleanBatch checks the envelope and drops bad events one at a time", () => {
  assert.deepEqual(cleanBatch(batch([{ e: "ping" }, { e: "nope" }])), batch([{ e: "ping", p: {} }]));
  assert.equal(cleanBatch(batch([{ e: "nope" }])), null);
  assert.equal(cleanBatch(batch([])), null);
  assert.equal(cleanBatch(batch(Array(MAX_EVENTS + 1).fill({ e: "ping" }))), null);
  assert.equal(cleanBatch(batch([{ e: "ping" }], { id: "abc" })), null);
  assert.equal(cleanBatch(batch([{ e: "ping" }], { app: "web" })), null);
  assert.equal(cleanBatch(batch([{ e: "ping" }], { v: "1.4.0-beta" })), null);
  assert.equal(cleanBatch(batch([{ e: "ping" }]), "local"), null);
  assert.ok(cleanBatch(batch([{ e: "ping" }], { app: "local" }), "local"));
});

await test("every event fits in one Analytics Engine row", () => {
  for (const [name, props] of Object.entries(EVENTS)) {
    const point = dataPoint("desktop", "1.4.0", { e: name, p: {} });
    assert.deepEqual(point.indexes, [name]);
    assert.ok(point.blobs.length <= 20 && point.blobs.length === Object.keys(props).length + 2);
  }
  const point = dataPoint("browser", "1.4.0", { e: "active_day", p: { returning: true, cohort: "2026-W51" } });
  assert.deepEqual(point, { indexes: ["active_day"], blobs: ["browser", "1.4.0", "true", "", "", "2026-W51"], doubles: [1] });
  assert.equal(blobColumn("active_day", "returning"), "blob3");
  assert.equal(blobColumn("chat_reply", "model"), "blob12");
  assert.throws(() => blobColumn("ping", "x"));
});

await test("date buckets", () => {
  assert.equal(isoWeek(new Date("2026-12-20T12:00:00Z")), "2026-W51");
  assert.equal(isoWeek(new Date("2021-01-03T00:00:00Z")), "2020-W53");
  assert.equal(isoWeek(new Date("2024-12-30T00:00:00Z")), "2025-W01");
  assert.deepEqual([0, 1, 3, 10, 20, 45].map(ageBucket), ["0d", "1d", "2-6d", "7-13d", "14-29d", "30d+"]);
  assert.deepEqual([1, 5, 12, 31].map(afterBucket), ["1d", "2-6d", "7-29d", "30d+"]);
});

await test("sources become fixed labels and never keep the address", () => {
  const own = "vesta.theblockchaingods.com";
  assert.equal(sourceFrom("?ref=reddit", "", own), "reddit");
  assert.equal(sourceFrom("?utm_source=Twitter", "", own), "x");
  assert.equal(sourceFrom("?ref=my-private-newsletter", "", own), "other");
  assert.equal(sourceFrom("?ref=download", "", own), "other");
  assert.equal(sourceFrom("", "https://www.google.co.uk/search?q=secret", own), "google");
  assert.equal(sourceFrom("", "https://old.reddit.com/r/x/comments/abc", own), "reddit");
  assert.equal(sourceFrom("", "https://example.org/private/page", own), "other");
  assert.equal(sourceFrom("", "https://vesta.theblockchaingods.com/", own), "direct");
  assert.equal(sourceFrom("", "", own), "direct");
});

await test("files, errors and release assets map to categories", () => {
  assert.deepEqual(["Q3 budget.csv", "secret.PDF", "notes", "a.tsx", "x.json", "r.md", "pic.jpeg", "data.tsv"].map(fileCategory),
    ["csv", "pdf", "text", "code", "json", "markdown", "image", "csv"]);
  assert.deepEqual([0, 401, 402, 403, 404, 408, 429, 400, 500, 504, 302].map(errorKind),
    ["network", "key_rejected", "low_balance", "denied", "not_found", "timeout", "rate_limited", "bad_request", "server", "timeout", "other"]);
  assert.deepEqual(["Vesta_1.4.0_x64-setup.exe", "Vesta_1.4.0_aarch64.dmg", "Vesta_1.4.0_x64.dmg", "SHA256SUMS.txt", "latest.json"].map(assetPlatform),
    ["windows", "mac_arm", "mac_intel", "checksums", "other"]);
});

function counterEnv() {
  const rows = [];
  return { rows, env: { EVENTS: { writeDataPoint: row => rows.push(row) } } };
}
const post = (body, headers = {}) => new Request("https://vesta.theblockchaingods.com/api/e", {
  method: "POST", headers: { "Content-Type": "application/json", ...headers }, body: typeof body === "string" ? body : JSON.stringify(body),
});

await test("counter Worker stores only allowed events", async () => {
  const { rows, env } = counterEnv();
  const response = await counter.fetch(post(batch([{ e: "open", p: { os: "mac" } }, { e: "nope" }]), { Origin: "https://vesta.theblockchaingods.com" }), env);
  assert.equal(response.status, 204);
  assert.deepEqual(rows, [{ indexes: ["open"], blobs: ["browser", "1.4.0", "mac"], doubles: [1] }]);
});

await test("counter Worker refuses other sites, methods and oversized or invalid bodies", async () => {
  const { rows, env } = counterEnv();
  const ok = batch([{ e: "ping" }]);
  assert.equal((await counter.fetch(new Request("https://vesta.theblockchaingods.com/api/e"), env)).status, 405);
  assert.equal((await counter.fetch(post(ok, { Origin: "https://evil.example" }), env)).status, 403);
  assert.equal((await counter.fetch(post(ok, { "Content-Type": "text/plain" }), env)).status, 415);
  assert.equal((await counter.fetch(post("{not json"), env)).status, 400);
  assert.equal((await counter.fetch(post(JSON.stringify(ok) + " ".repeat(MAX_BYTES)), env)).status, 400);
  assert.equal((await counter.fetch(post(batch([{ e: "chat_reply", p: { model: "tell me a secret" } }])), env)).status, 400);
  assert.equal(rows.length, 0);
  assert.equal((await counter.fetch(post({ ...ok, app: "desktop" }), env)).status, 204);
  assert.equal(rows.length, 1);
});

await test("dashboard refuses every request until Access is configured and verified", async () => {
  const request = new Request("https://stats.theblockchaingods.com/api/live", { headers: { "Cf-Access-Jwt-Assertion": "a.b.c" } });
  assert.equal((await dashboard.fetch(request, {})).status, 403);
  const env = { ACCESS_TEAM_DOMAIN: "team.cloudflareaccess.com", ACCESS_AUD: "aud", ACCOUNT_ID: "id", ANALYTICS_TOKEN: "token" };
  assert.equal((await dashboard.fetch(new Request("https://stats.theblockchaingods.com/"), env)).status, 403);
  const forged = [{ alg: "none" }, { iss: "https://team.cloudflareaccess.com", aud: "aud", exp: Date.now() / 1000 + 60 }]
    .map(part => Buffer.from(JSON.stringify(part)).toString("base64url")).join(".") + ".sig";
  const response = await dashboard.fetch(new Request("https://stats.theblockchaingods.com/", { headers: { "Cf-Access-Jwt-Assertion": forged } }), env);
  assert.equal(response.status, 403);
});

await test("dashboard accepts only a correctly signed Access token for this app", async () => {
  const { privateKey, publicKey } = await crypto.subtle.generateKey(
    { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" }, true, ["sign", "verify"]);
  const jwk = { ...(await crypto.subtle.exportKey("jwk", publicKey)), kid: "k1" };
  const issuer = "https://team.cloudflareaccess.com";
  const env = { ACCESS_TEAM_DOMAIN: "team.cloudflareaccess.com", ACCESS_AUD: "aud", ACCOUNT_ID: "id", ANALYTICS_TOKEN: "token" };
  const queries = [];
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (url === issuer + "/cdn-cgi/access/certs") return Response.json({ keys: [jwk] });
    queries.push(init.body);
    return Response.json({ data: [{ app: "browser", live: "3", opens_hour: "5", today: "9", week: "20", month: "40" }] });
  };
  const encode = part => Buffer.from(JSON.stringify(part)).toString("base64url");
  async function token(claims, header = { alg: "RS256", kid: "k1" }) {
    const signed = encode(header) + "." + encode(claims);
    const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", privateKey, new TextEncoder().encode(signed));
    return signed + "." + Buffer.from(signature).toString("base64url");
  }
  const call = async jwt => dashboard.fetch(new Request("https://stats.theblockchaingods.com/api/live", { headers: { "Cf-Access-Jwt-Assertion": jwt } }), env);
  const now = Math.floor(Date.now() / 1000);
  try {
    const good = await call(await token({ iss: issuer, aud: ["aud"], exp: now + 60 }));
    assert.equal(good.status, 200);
    assert.deepEqual(await good.json(), [{ app: "browser", live: 3, opens_hour: 5, today: 9, week: 20, month: 40 }]);
    assert.match(queries[0], /FROM vesta_events/);
    assert.equal((await call(await token({ iss: issuer, aud: ["other-app"], exp: now + 60 }))).status, 403);
    assert.equal((await call(await token({ iss: issuer, aud: ["aud"], exp: now - 1 }))).status, 403);
    assert.equal((await call(await token({ iss: "https://evil.cloudflareaccess.com", aud: ["aud"], exp: now + 60 }))).status, 403);
    const valid = await token({ iss: issuer, aud: ["aud"], exp: now + 60 });
    const [head, , signature] = valid.split(".");
    assert.equal((await call([head, encode({ iss: issuer, aud: ["aud"], exp: now + 9999 }), signature].join("."))).status, 403);
    assert.equal(queries.length, 1);
  } finally {
    globalThis.fetch = realFetch;
  }
});

console.log(`analytics: ${passed} tests passed`);
