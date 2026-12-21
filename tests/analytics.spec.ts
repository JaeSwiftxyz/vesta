import { expect, test, type Page } from "@playwright/test";
import { cleanBatch } from "../analytics/schema.js";

// Browser mode against the real Content Security Policy. Venice is mocked and
// every usage batch is captured so we can prove nothing personal is in it.
const KEY = "canary-key-7f3a";
const PROMPT = "canary prompt about my private plans";
const FILE = "canary-private-file.csv";
const CANARIES = /canary|private plans|7f3a/i;
const catalog = [{ id: "quick", model_spec: { name: "Quick", privacy: "private", uncensored: true, pricing: { input: 1, output: 2 }, availableContextTokens: 128000 } }];
const reply = "data: " + JSON.stringify({ choices: [{ delta: { content: "Got it." } }] }) + "\n\ndata: [DONE]\n\n";

async function setup(page: Page) {
  const usage: string[] = [];
  const venice: string[] = [];
  await page.route("**/api/e", route => {
    usage.push(route.request().postData() ?? "");
    return route.fulfill({ status: 204 });
  });
  await page.route("https://api.venice.ai/**", route => {
    const url = route.request().url();
    if (url.endsWith("/models")) return route.fulfill({ json: { data: catalog } });
    if (url.endsWith("/rate_limits")) return route.fulfill({ json: { balances: { USD: 10 } } });
    venice.push(route.request().postData() ?? "");
    return route.fulfill({ contentType: "text/event-stream", body: reply });
  });
  return { usage, venice, events: () => usage.flatMap(sent => JSON.parse(sent).events as Array<{ e: string; p: Record<string, unknown> }>) };
}

async function chat(page: Page) {
  await page.getByRole("button", { name: "I already have a Venice API key" }).click();
  const dialog = page.getByRole("dialog", { name: "Settings", exact: true });
  await dialog.locator("input[type=password]").fill(KEY);
  await dialog.getByRole("button", { name: "Save key" }).click();
  await expect(page.locator(".model-pill > button").first()).toBeEnabled();
  await page.locator('input[type="file"]').setInputFiles({ name: FILE, mimeType: "text/csv", buffer: Buffer.from("name,secret\nAda,canary") });
  await page.locator(".composer textarea").fill(PROMPT);
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.locator(".assistant .markdown").last()).toContainText("Got it.");
}

test("usage counts are anonymous labels only and stop when turned off", async ({ page }) => {
  const { usage, venice, events } = await setup(page);
  await page.goto("/?ref=reddit&utm_medium=post");
  await expect(page).toHaveURL(/\/$/);
  await chat(page);
  expect(venice.join("")).toContain(PROMPT);
  await expect.poll(() => events().map(event => event.e)).toEqual(expect.arrayContaining(["chat_reply", "files_added"]));

  const names = events().map(event => event.e);
  expect(names).toEqual(expect.arrayContaining(["open", "active_day", "m_landed", "m_key_saved", "m_key_valid", "m_first_use", "ping"]));
  expect(events().find(event => event.e === "m_landed")?.p).toMatchObject({ src: "reddit" });
  expect(events().find(event => event.e === "chat_reply")?.p).toMatchObject({ outcome: "ok", route: "send", csv: true, model: "quick" });
  expect(events().find(event => event.e === "files_added")?.p).toEqual({ kind: "csv", count: "1" });
  for (const sent of usage) {
    const batch = JSON.parse(sent);
    expect(cleanBatch(batch)).toEqual(batch);
    expect(sent).not.toMatch(CANARIES);
  }
  const stored = await page.evaluate(() => JSON.stringify(localStorage) + JSON.stringify(sessionStorage));
  expect(JSON.parse(await page.evaluate(() => localStorage.getItem("vesta-analytics-v1") ?? "{}"))).toMatchObject({ src: "reddit" });
  expect(stored).not.toContain("utm_medium");

  await page.locator(".topbar").getByRole("button", { name: "Settings" }).click();
  const share = page.getByRole("checkbox", { name: "Share anonymous usage counts" });
  await expect(share).toBeChecked();
  await share.uncheck();
  await page.keyboard.press("Escape");
  const before = usage.length;
  await page.locator(".composer textarea").fill("another canary");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.locator(".assistant .markdown")).toHaveCount(2);
  await page.reload();
  await expect(page.locator(".assistant .markdown").first()).toBeVisible();
  await page.waitForTimeout(2500);
  expect(usage.length).toBe(before);
  expect(await page.evaluate(() => localStorage.getItem("vesta-analytics-off"))).toBe("true");
});

test("a browser privacy signal sends nothing and explains why", async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(Navigator.prototype, "globalPrivacyControl", { get: () => true }));
  const { usage } = await setup(page);
  await page.goto("/");
  await chat(page);
  await page.waitForTimeout(2500);
  await page.reload();
  await expect(page.locator(".assistant .markdown").first()).toBeVisible();
  expect(usage).toEqual([]);
  await page.locator(".topbar").getByRole("button", { name: "Settings" }).click();
  await expect(page.getByRole("checkbox", { name: "Share anonymous usage counts" })).toBeDisabled();
  await expect(page.getByText("Off because your browser asks sites not to track.")).toBeVisible();
});
