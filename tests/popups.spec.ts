import { expect, test, type Locator } from "@playwright/test";

const preset = { id: "short", name: "Short", prompt: "Be brief." };
const timestamp = 1_765_000_000_000;
const chats = {
  activeId: "fixture-chat",
  chats: [{
    id: "fixture-chat", title: "Example chat", model: "primary", presetId: preset.id,
    systemPrompt: preset.prompt, usage: { promptTokens: 0, completionTokens: 0 },
    createdAt: timestamp, updatedAt: timestamp,
    messages: [
      { id: "question", role: "user", content: "Show me a link", createdAt: timestamp },
      { id: "reply", role: "assistant", content: "[Outside example](https://example.org)", modelId: "primary", createdAt: timestamp },
    ],
  }],
};
const models = [{ id: "primary" }, { id: "second" }];

for (const mode of ["browser", "desktop", "local"]) {
  for (const width of [390, 1440]) {
    test(`${mode} popups close and restore focus at ${width}px`, async ({ page, context }) => {
      test.setTimeout(60_000);
      await page.setViewportSize({ width, height: width === 390 ? 680 : 900 });
      if (mode === "desktop") {
        await context.addInitScript((fixture) => {
          Object.defineProperty(window, "__TAURI_INTERNALS__", {
            value: { invoke: async (name: string) => {
              if (name === "status") return [true, false];
              if (name === "models") return { data: fixture };
              return { data: {} };
            } },
          });
        }, models);
      }
      if (mode === "local") {
        await page.route("https://fonts.googleapis.com/**", (route) => route.abort());
        await page.route("**/api/**", (route) => {
          const name = new URL(route.request().url()).pathname.split("/").pop();
          const data = {
            health: { ok: true, hasKey: true },
            models: { defaultModel: "primary", models: models.map(model => ({
              ...model, name: model.id, supportsVision: false,
              pricing: { inputPerMillionUsd: 0, outputPerMillionUsd: 0 },
            })) },
            chats, presets: { presets: [preset] },
          };
          return route.fulfill({ json: data[name as keyof typeof data] ?? {} });
        });
      } else {
        await page.goto("/fixture");
        await page.evaluate(async ({ chats, preset, browser }) => {
          if (browser) sessionStorage.setItem("venice-chat-credential", "dummy-test-only");
          await new Promise<void>((resolve, reject) => {
            const request = indexedDB.open("venice-chat", 1);
            request.onupgradeneeded = () => request.result.createObjectStore("records");
            request.onerror = () => reject(request.error);
            request.onsuccess = () => {
              const db = request.result;
              const transaction = db.transaction("records", "readwrite");
              transaction.objectStore("records").put(chats, "chats");
              transaction.objectStore("records").put([preset], "presets");
              transaction.oncomplete = () => { db.close(); resolve(); };
              transaction.onerror = () => reject(transaction.error);
            };
          });
        }, { chats, preset, browser: mode === "browser" });
        await page.route("https://api.venice.ai/api/v1/**", (route) => route.fulfill({
          json: { data: route.request().url().endsWith("/models") ? models : {} },
        }));
      }
      await page.goto(mode === "browser" ? "/" : `/${mode}/`);

      const button = (name: string) => page.getByRole("button", { name, exact: true });
      const dialog = (name: string) => page.getByRole("dialog", { name, exact: true });
      const backdrop = () => page.mouse.click(width - 4, 4);
      async function check(opener: Locator, name: string) {
        for (const dismiss of ["x", "backdrop", "escape"]) {
          await opener.click();
          const popup = dialog(name);
          await expect(popup).toBeVisible();
          await expect.poll(() => popup.evaluate((el) => el.contains(document.activeElement))).toBe(true);
          await expect(page.locator("html")).toHaveCSS("overflow", "hidden");
          const box = (await popup.boundingBox())!;
          expect(box.height + box.y).toBeLessThanOrEqual(page.viewportSize()!.height);
          expect(box.x + box.width).toBeLessThanOrEqual(width);
          const close = popup.locator(":scope > .popup-surface > .popup-close");
          await expect(close).toHaveAccessibleName("Close");
          if (dismiss === "x") await close.click();
          if (dismiss === "backdrop") await backdrop();
          if (dismiss === "escape") await page.keyboard.press("Escape");
          await expect(popup).toBeHidden();
          await expect(opener).toBeFocused();
        }
      }

      const footer = page.locator("footer");
      const settings = footer.getByRole("button", { name: "Settings" });
      const safety = footer.getByRole("button", { name: "Is this safe?" });
      await check(settings, "Settings");
      await check(safety, "Is this safe?");
      await check(button("Help"), "Vesta guide");
      await check(button("Support"), "Free forever. Tips keep it going.");
      await check(button("Outside example"), "You're leaving Vesta");
      await check(button("Ask another model"), "Choose another model");

      const instructions = button("Instructions: Short");
      if (width === 390) await page.getByRole("button", { name: /Show controls$/ }).click();
      await check(instructions, "Instructions for this chat");
      await instructions.click();
      await check(button("Delete preset"), "Delete preset Short?");
      await dialog("Instructions for this chat").getByRole("button", { name: "Done" }).click();

      const drawer = button("Open chats");
      if (width === 390) {
        await check(drawer, "Chats");
        await drawer.click();
      }
      await check(button("Rename chat"), "Rename chat");
      await check(button("Delete chat"), "Delete “Example chat”?");
      if (width === 390) await page.keyboard.press("Escape");

      if (mode !== "local") {
        const field = dialog("Settings").locator("input[type=password]");
        await settings.click();
        await field.fill("unsaved-test-value");
        await backdrop();
        await settings.click();
        await expect(field).toHaveValue("unsaved-test-value");
        await page.keyboard.press("Escape");
        await settings.click();
        await expect(field).toHaveValue("unsaved-test-value");
        await dialog("Settings").evaluate((el: HTMLDialogElement) => el.requestClose());
        await settings.click();
        await expect(field).toHaveValue("unsaved-test-value");
        await dialog("Settings").getByRole("button", { name: "Close" }).click();
        await settings.click();
        await expect(field).toHaveValue("");
        await field.fill("discard-on-cancel");
        await button("Cancel").click();
        await settings.click();
        await expect(field).toHaveValue("");
        await button("Cancel").click();
      }

      if (mode === "browser") {
        await safety.click();
        const popup = dialog("Is this safe?");
        const scroll = popup.locator(".popup-scroll");
        const hint = popup.getByText("Scroll for more", { exact: true });
        const close = popup.locator(".popup-close");
        if (width === 390) {
          await expect(hint).toBeVisible();
          const top = await close.boundingBox();
          await scroll.evaluate(el => { el.scrollTop = el.scrollHeight; });
          await expect(hint).toBeHidden();
          expect(await close.boundingBox()).toEqual(top);
        } else {
          await page.keyboard.press("Escape");
          await settings.click();
          await expect(dialog("Settings").locator(".popup-scroll-hint")).toBeHidden();
        }
      }
    });
  }

  test(`${mode} help keeps Close visible while scrolling on a phone`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 480 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(mode === "browser" ? "/" : `/${mode}/`);

    const opener = page.getByRole("button", { name: "Help", exact: true });
    await opener.click();
    const popup = page.getByRole("dialog", { name: "Vesta guide" });
    const scroll = popup.locator(".popup-scroll");
    const hint = popup.getByText("Scroll for more", { exact: true });
    const close = popup.locator(".popup-close");
    await expect(hint).toBeVisible();
    const top = await close.boundingBox();
    await scroll.evaluate(element => { element.scrollTop = element.scrollHeight; });
    await expect(hint).toBeHidden();
    expect(await close.boundingBox()).toEqual(top);
    await close.click();
    await expect(popup).toBeHidden();
    await expect(opener).toBeFocused();
  });
}
