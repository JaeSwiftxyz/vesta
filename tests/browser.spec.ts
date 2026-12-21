import { test, expect } from "@playwright/test";
import { cleanBatch } from "../analytics/schema.js";

test("frame and policy", async ({ page }) => {
  await page.goto("/frame");
  const child = page.frameLocator("iframe");
  await expect(child.getByText("Open Vesta directly")).toBeVisible();
  await expect(child.locator("input")).toHaveCount(0);
  await page.goto("/");
  const violation = await page.evaluate(() => new Promise<string>(resolve => {
    document.addEventListener("securitypolicyviolation", (e) => resolve(e.effectiveDirective), { once: true });
    void fetch("https://example.invalid/probe").catch(() => {});
  }));
  expect(violation).toBe("connect-src");
  await expect(page.locator('script:not([src]):not([type="application/ld+json"])')).toHaveCount(0);
});

test("first run opens the complete app and sends the draft after Settings saves", async ({ page, context }) => {
  const sent: unknown[] = [];
  await context.route("https://api.venice.ai/api/v1/**", async route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith("/models")) return route.fulfill({ json: { data: [{ id: "example-model", model_spec: { privacy: "private", uncensored: true } }] } });
    if (path.endsWith("/rate_limits")) return route.fulfill({ json: { data: {} } });
    sent.push(route.request().postDataJSON());
    return route.fulfill({ contentType: "text/event-stream", body: 'data: {"choices":[{"delta":{"content":"Test reply"}}]}\n\ndata: [DONE]\n\n' });
  });
  await page.goto("/");
  await expect(page).toHaveTitle("Vesta: A Private, Open Source App for Venice AI");
  const onboarding = page.getByRole("region", { name: "Get started with Vesta" });
  await expect(onboarding).toBeVisible();
  await expect(onboarding.getByText("A private, open source app for Venice AI", { exact: true })).toBeVisible();
  await expect(page.locator(".sidebar")).toBeVisible();
  await expect(page.locator(".model-pill > button").first()).toBeDisabled();
  await expect(page.locator(".stat-status")).toHaveText("Connect your key to see this");

  for (const [name, url] of [
    ["Venice API settings", "https://venice.ai/settings/api"],
    ["Need a key? Get one on Venice", "https://venice.ai/chat?ref=LY8mU5"],
    ["Tip by card with Stripe", "https://buy.stripe.com/3cIfZbf4pegd8KH54k4ZG03"],
  ]) {
    if (name.startsWith("Tip")) await page.getByRole("button", { name: "Support" }).click();
    await context.route(url, route => route.fulfill({ body: "External page" }));
    const tab = context.waitForEvent("page");
    await page.getByRole("link", { name, exact: true }).click();
    const opened = await tab;
    await expect(opened).toHaveURL(url);
    await opened.close();
    await expect(page.getByRole("dialog", { name: "You're leaving Vesta" })).toHaveCount(0);
  }
  await page.keyboard.press("Escape");

  const balanceTip = page.getByRole("button", { name: "About Venice balance" });
  const costTip = page.getByRole("button", { name: "About Estimated cost" });
  await balanceTip.hover();
  await expect(page.getByRole("tooltip")).toHaveText(/as reported by Venice/);
  await balanceTip.click();
  await costTip.click();
  await expect(page.getByRole("tooltip")).toHaveCount(2);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("tooltip")).toHaveCount(0);
  await page.keyboard.press("Shift+Tab");
  await expect(balanceTip).toBeFocused();
  await expect(page.getByRole("tooltip")).toBeVisible();

  await page.getByRole("button", { name: "I already have a Venice API key" }).click();
  const dialog = page.getByRole("dialog", { name: "Settings", exact: true });
  await expect(dialog).toBeVisible();
  await expect(dialog.locator("input[type=password]")).toBeFocused();
  await dialog.getByRole("button", { name: "Is this safe?" }).click();
  const safety = page.getByRole("dialog", { name: "Is this safe?", exact: true });
  await expect(safety).toContainText("Vesta is an independent project and is not made by or affiliated with Venice.ai.");
  await safety.getByRole("button", { name: "Close", exact: true }).last().click();
  await expect(safety).toBeHidden();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  const composer = page.locator(".composer textarea");
  await composer.fill("Keep this draft");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(composer).toHaveValue("Keep this draft");
  expect(sent).toEqual([]);
  await page.locator(".topbar").getByRole("button", { name: "Settings" }).click();
  await dialog.locator("input[type=password]").fill("dummy-test-only");
  await dialog.getByRole("button", { name: "Save key" }).click();
  await expect(page.getByText("Test reply")).toBeVisible();
  await expect(composer).toHaveValue("");
  await expect(page.locator(".settings-highlight, .get-started")).toHaveCount(0);
  await expect(page.locator(".stat-status")).toHaveText("Not available");
  expect(sent).toMatchObject([{ model: "example-model", messages: [
    { role: "system", content: expect.stringContaining("Markdown tables") },
    { role: "user", content: "Keep this draft" },
  ] }]);
});

test("browser controls, storage and safe links with dummy data", async ({ page, context }) => {
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(e.name));
  const reply = "[Outside](https://example.org/path?q=1) [Blocked](file:///hello) [Script](javascript:alert) [Custom](wallet:pay) [Data](data:text/plain,hi) [Official](https://venice.ai) ![Image](https://example.org/pixel)";
  let body;
  let leaks = 0;
  const usage: string[] = [];
  await context.route("**/*", async route => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin === "http://127.0.0.1:48123" && url.pathname === "/api/e" && request.method() === "POST") {
      usage.push(request.postData() ?? "");
      return route.fulfill({ status: 204 });
    }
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
  const footer = page.locator(".credit");
  await expect(page.getByRole("heading", { name: "Get started" })).toBeVisible();
  await expect(footer.getByText("Local preview", { exact: true })).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready);
  for (const [width, height] of [[360,800],[390,844],[768,1024],[1440,900]]) {
    await page.setViewportSize({ width, height });
    await expect(page.getByRole("heading", { name: "Get started" })).toBeInViewport();
    expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true);
    if (width <= 390) {
      await expect(footer.locator(".credit-byline")).toHaveText("Made by Josh Walker AKA JUST G");
      for (const [name, href] of [
        ["X: @TBG_JUST_G, Josh Walker on X", "https://x.com/TBG_JUST_G"],
        ["Josh Walker on LinkedIn", "https://linkedin.com/in/joshua-walker-2166103bb"],
        ["theblockchaingods.com", "https://theblockchaingods.com"],
        ["claudewar.info", "https://claudewar.info"],
      ]) {
        const link = footer.getByRole("link", { name: `${name} (opens in new tab)`, exact: true });
        await expect(link).toHaveAttribute("href", href);
        await expect(link.locator("svg")).toBeVisible();
      }
      const positions = await footer.locator("a, button").evaluateAll((items) => items.map((item) => {
        const { left, right, top, height } = item.getBoundingClientRect();
        return { left, right, center: top + height / 2 };
      }));
      for (const item of positions) {
        expect(item.left).toBeGreaterThanOrEqual(0);
        expect(item.right).toBeLessThanOrEqual(width);
        expect(Math.abs(item.center - positions[0].center)).toBeLessThan(1);
      }
    } else {
      await expect(footer.locator(".credit-link-label").first()).toBeVisible();
      await expect(footer.locator(".credit-link-icon").first()).toBeHidden();
    }
    await page.screenshot({ path: "test-results/browser-" + width + ".png" });
  }
  await click("Is this safe?");
  await expect(page.locator("dialog:modal")).toContainText("GitHub Actions");
  await page.keyboard.press("Escape");
  await click("I already have a Venice API key");
  await input.fill("dummy-test-only");
  await click("Save key");
  await expect(page.getByText("Settings", {exact:true}).last()).toBeVisible();
  const stores = () => page.evaluate(() => [
    sessionStorage.getItem("venice-chat-credential") ? 1 : 0,
    localStorage.getItem("venice-chat-credential") ? 1 : 0,
  ]);
  expect(await stores()).toEqual([1,0]);
  await page.reload();
  await click("Settings");
  await page.locator("dialog:modal .remember input").check();
  await click("Save key");
  await expect.poll(stores).toEqual([0,1]);
  await page.reload();
  await click("Settings");
  await page.locator("dialog:modal .remember input").uncheck();
  await click("Save key");
  await expect.poll(stores).toEqual([1,0]);
  await page.reload();
  await click("Instructions");
  await page.locator("#instructions textarea").fill("Be brief.");
  await page.getByLabel("Name this preset").fill("Short");
  await click("Save as preset");
  await page.getByRole("dialog", { name: "Instructions for this chat" }).getByRole("button", { name: "Close", exact: true }).click();
  await page.locator(".model-pill > button").first().click();
  await page.locator(".model-row").filter({ hasText: "sample-uncensored" }).click();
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
  await page.locator("dialog:modal").getByLabel("Search models").fill("second");
  await page.keyboard.press("Escape");
  await click("Outside");
  await expect(page.locator("dialog:modal .address")).toHaveText("https://example.org/path?q=1");
  await expect(page.getByRole("button", { name: "Cancel", exact:true })).toBeFocused();
  await page.keyboard.press("Escape");
  for (const blocked of ["Blocked","Script","Custom","Data"]) {
    await click(blocked);
    await expect(page.locator("dialog:modal")).toContainText("This type of link can't be opened from Vesta.");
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
  await click("Settings");
  await input.fill("dummy-test-only");
  await page.locator(".remember input").check();
  await click("Save key");
  await click("Settings");
  await click("Forget key");
  await expect(page.locator("dialog:modal")).toHaveCount(0);
  expect(await stores()).toEqual([0,0]);
  expect(errors).toEqual([]);
  expect(leaks).toBe(0);
  expect(usage.length).toBeGreaterThan(0);
  for (const sent of usage) {
    const batch = JSON.parse(sent);
    expect(cleanBatch(batch)).toEqual(batch);
    expect(sent).not.toMatch(/dummy-test-only|Hello|example\.org|Be brief|Outside/);
  }
});
