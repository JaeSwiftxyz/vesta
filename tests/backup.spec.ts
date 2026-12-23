import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";

test("chats can be backed up, deleted and restored without overwriting", async ({ page }) => {
  await page.route("https://api.venice.ai/**", route => route.fulfill({ json: { data: [] } }));
  await page.goto("/");
  const backup = (title: string) => JSON.stringify({ app: "vesta", version: 1, chats: [{ id: "a", title, model: "auto",
    systemPrompt: "", createdAt: 1, updatedAt: 2, usage: { promptTokens: 0, completionTokens: 0 },
    messages: [{ id: "m", role: "user", content: "hello", createdAt: 1 }] }] });
  const restore = async (body: string) => {
    const chooser = page.waitForEvent("filechooser");
    await page.getByRole("button", { name: "Restore", exact: true }).click();
    await (await chooser).setFiles({ name: "b.json", mimeType: "application/json", buffer: Buffer.from(body) });
  };
  const status = page.locator(".backup-status");

  await restore(backup("Restored chat"));
  await expect(status).toHaveText("Restored 1 chat.");
  await restore(backup("Changed title"));
  await expect(status).toHaveText("Those chats are already here.");
  await expect(page.locator(".chat-title", { hasText: "Restored chat" })).toHaveCount(1);
  await restore("broken");
  await expect(status).toHaveText("This file is not a Vesta chat backup.");

  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Back up chats" }).click();
  const saved = readFileSync(await (await download).path(), "utf8");
  expect(saved).toContain("Restored chat");
  await expect(status).toHaveText("Backup saved. Check your Downloads folder.");

  await page.reload();
  await expect(page.locator(".chat-title", { hasText: "Restored chat" })).toHaveCount(1);
  await page.locator(".chat-item", { hasText: "Restored chat" }).getByRole("button", { name: "Delete chat" }).click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.locator(".chat-title", { hasText: "Restored chat" })).toHaveCount(0);
  await restore(saved);
  await expect(page.locator(".chat-title", { hasText: "Restored chat" })).toHaveCount(1);
});
