import { expect, test } from "@playwright/test";

for (const width of [390, 1440]) {
  test(`controls default and keyboard preference at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");
    const toggle = page.locator(".controls-toggle");
    const initiallyCollapsed = width === 390;
    await expect(toggle).toHaveAttribute("aria-expanded", String(!initiallyCollapsed));
    await expect(toggle).toHaveAccessibleName(initiallyCollapsed ? "Connect your key USD unavailable Show controls" : "Hide controls");
    expect((await toggle.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await toggle.focus();
    await page.keyboard.press("Space");
    await expect(toggle).toHaveAttribute("aria-expanded", String(initiallyCollapsed));
    await expect(page.getByRole("button", { name: "Instructions", exact: true })).toHaveCount(initiallyCollapsed ? 1 : 0);
    await page.reload();
    await expect(toggle).toHaveAttribute("aria-expanded", String(initiallyCollapsed));
    await page.setViewportSize({ width: width === 390 ? 1440 : 390, height: 900 });
    await expect(toggle).toHaveAttribute("aria-expanded", String(initiallyCollapsed));
  });
}

test("long preset stays on one line without covering Save chat", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto("/");
  const toggle = page.getByRole("button", { name: /Show controls$/ });
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  await toggle.click();
  const expandedToggle = page.getByRole("button", { name: "Hide controls", exact: true });
  await expect(expandedToggle).toHaveAttribute("aria-expanded", "true");

  await page.getByRole("button", { name: "Instructions", exact: true }).click();
  await page.locator("#instructions textarea").fill("Use plain English.");
  const name = "Plain English for a long conversation";
  await page.getByLabel("Name this preset").fill(name);
  await page.getByRole("button", { name: "Save as preset" }).click();
  await page.getByRole("button", { name: "Done" }).click();
  for (const width of [390, 1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(expandedToggle).toHaveAttribute("aria-expanded", "true");
    const preset = page.getByRole("button", { name: `Instructions: ${name}` });
    await expect(preset).toHaveAttribute("title", name);
    const value = preset.locator(".instruction-label > span");
    await expect(value).toHaveCSS("text-overflow", "ellipsis");
    expect(await value.evaluate(el => el.scrollWidth > el.clientWidth)).toBe(true);
    const saveTip = page.getByRole("button", { name: "About Save chat", exact: true });
    await expect(saveTip).toBeVisible();
    const box = (await saveTip.boundingBox())!;
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    expect(await saveTip.evaluate(el => {
      const { x, y, width, height } = el.getBoundingClientRect();
      const hit = document.elementFromPoint(x + width / 2, y + height / 2);
      return !!hit && el.contains(hit);
    })).toBe(true);
  }
});
