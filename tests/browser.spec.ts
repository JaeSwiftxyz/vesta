import { test, expect } from "@playwright/test";

test("frame and policy", async ({ page }) => {
  await page.goto("/frame");
  const child = page.frameLocator("iframe");
  await expect(child.getByText("Open Venice Chat directly")).toBeVisible();
  await expect(child.locator("input")).toHaveCount(0);
  await page.goto("/");
  const violation = await page.evaluate(() => new Promise<string>(resolve => {
    document.addEventListener("securitypolicyviolation", (e) => resolve(e.effectiveDirective), { once: true });
    void fetch("https://example.invalid/probe").catch(() => {});
  }));
  expect(violation).toBe("connect-src");
  await expect(page.locator("script:not([src])")).toHaveCount(0);
});

test("browser controls, storage and safe links with dummy data", async ({ page, context }) => {
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(e.name));
  const reply = "[Outside](https://example.org/path?q=1) [Blocked](file:///hello) [Script](javascript:alert) [Custom](wallet:pay) [Data](data:text/plain,hi) [Official](https://venice.ai) ![Image](https://example.org/pixel)";
  let body;
  let leaks = 0;
  await context.route("**/*", async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === "http://127.0.0.1:48123" && !url.pathname.startsWith("/api/")) return route.continue();
    if (url.hostname !== "api.venice.ai") {
      if (!request.isNavigationRequest()) leaks++;
      return route.fulfill({ body: "test" });
    }
    if (url.pathname.endsWith("/models")) return route.fulfill({ json: { data: [
      { id: "sample-uncensored", model_spec: { pricing: { input: 1, output: 2 } } }, { id: "second" }
    ] } });
    if (url.pathname.endsWith("/rate_limits")) return route.fulfill({ json: { balances: { USD: 10, DIEM: 5 } } });
    body = request.postDataJSON();
    const data = { choices: [{ delta: { content: reply } }], usage: { prompt_tokens: 5, completion_tokens: 10 } };
    await route.fulfill({ contentType: "text/event-stream", body: "data: " + JSON.stringify(data) + "\n\ndata: [DONE]\n\n" });
  });
  await page.goto("/");
  const click = (name: string) => page.getByRole("button", { name, exact: true }).first().click();
  const input = page.locator("input[type=password]").first();
  await expect(input).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  for (const [width, height] of [[360,800],[768,1024],[1440,900]]) {
    await page.setViewportSize({ width, height });
    await expect(page.getByText("Save key")).toBeInViewport();
    expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: "test-results/browser-" + width + ".png" });
  }
  await click("Is this safe?");
  await expect(page.locator("dialog:modal")).toContainText("GitHub Actions");
  await page.keyboard.press("Escape");
  await input.fill("dummy-test-only");
  await click("Save key");
  await expect(page.getByText("Settings", {exact:true}).last()).toBeVisible();
  const stores = () => page.evaluate(() => [sessionStorage.length, localStorage.length]);
  expect(await stores()).toEqual([1,0]);
  await page.reload();
  await click("Settings");
  await page.locator("dialog:modal input[type=checkbox]").check();
  await click("Save key");
  await expect.poll(stores).toEqual([0,1]);
  await page.reload();
  await click("Settings");
  await page.locator("dialog:modal input[type=checkbox]").uncheck();
  await click("Save key");
  await expect.poll(stores).toEqual([1,0]);
  await page.reload();
  await click("Instructions");
  await page.locator("#instructions textarea").fill("Be brief.");
  await page.getByLabel("Name this preset").fill("Short");
  await click("Save as preset");
  await click("Close instructions");
  await click("Advanced");
  await page.getByLabel("Temperature", { exact: true }).fill("0");
  await page.getByLabel("Max tokens", { exact: true }).fill("100");
  await click("Advanced");
  await page.locator(".composer textarea").fill("Hello http://example.org/hi");
  await click("Send");
  await expect(page.getByText("Outside", { exact: true })).toBeVisible();
  expect(body).toMatchObject({ temperature: 0, max_completion_tokens: 100, stream_options: { include_usage: true },
    venice_parameters: { include_venice_system_prompt: false }, messages: [
      {role:"system",content:"Be brief."},{role:"user",content:"Hello http://example.org/hi"}
    ] });
  await click("Ask another model");
  await page.getByLabel("Search models").fill("second");
  await page.keyboard.press("Escape");
  await click("Outside");
  await expect(page.locator("dialog:modal .address")).toHaveText("https://example.org/path?q=1");
  await expect(page.getByRole("button", { name: "Cancel", exact:true })).toBeFocused();
  await page.keyboard.press("Escape");
  for (const blocked of ["Blocked","Script","Custom","Data"]) {
    await click(blocked);
    await expect(page.locator("dialog:modal")).toContainText("This type of link can't be opened from Venice Chat.");
    await click("Cancel");
  }
  await click("http://example.org/hi");
  const tab = context.waitForEvent("page");
  await click("Open link");
  const opened = await tab;
  expect(await opened.evaluate(() => !opener && !document.referrer)).toBe(true);
  await opened.close();
  const official = context.waitForEvent("page");
  await click("Official");
  await (await official).close();
  await page.reload();
  await expect(page.locator(".assistant")).toContainText("Outside");
  await expect(page.locator(".instruction-label")).toContainText("Short");
  await click("Settings");
  await click("Forget key");
  await expect.poll(stores).toEqual([0,0]);
  await input.fill("dummy-test-only");
  await page.locator(".remember input").check();
  await click("Save key");
  await click("Settings");
  await click("Forget key");
  await expect(input).toBeVisible();
  expect(await stores()).toEqual([0,0]);
  expect(errors).toEqual([]);
  expect(leaks).toBe(0);
});
