import { expect, test } from "@playwright/test";

// Covers the "What's new" button and modal: the notification dot shows
// before the first open and clears after, on both phone and desktop widths.
// No real Venice key or network access is needed, since the button and
// modal render before any key is connected.

for (const width of [390, 1440]) {
  test(`what's new modal opens and clears the dot at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: width === 390 ? 740 : 900 });
    await page.goto("/");

    const trigger = page.getByRole("button", { name: "What's new", exact: true });
    const dot = trigger.locator(".whats-new-dot");
    await expect(trigger).toBeVisible();
    await expect(dot).toBeVisible();

    await trigger.click();
    const dialog = page.getByRole("dialog", { name: "What's new in Vesta v1.3.0" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("heading", { name: "What's new in Vesta v1.3.0" })).toBeVisible();
    await expect(dialog.getByText("Updated December 19, 2026")).toBeVisible();
    await expect(dot).toBeHidden();

    await dialog.getByRole("button", { name: "Close" }).click();
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();
    await expect(dot).toBeHidden();

    // The dot stays cleared after a reload, since "seen" is remembered.
    await page.reload();
    await expect(page.getByRole("button", { name: "What's new", exact: true }).locator(".whats-new-dot")).toHaveCount(0);
  });
}
