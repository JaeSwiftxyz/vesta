import { expect, test, type Page } from "@playwright/test";

const catalog = [
  { id: "quick", model_spec: { name: "Quick", privacy: "private", pricing: { input: 1, output: 2 }, traits: ["fastest"] } },
  { id: "expert", model_spec: { name: "Expert", privacy: "anonymized", pricing: { input: 3, output: 6 },
    capabilities: { supportsReasoning: true, supportsReasoningEffort: true, reasoningEffortOptions: ["low", "high"] } } },
  { id: "vision", model_spec: { name: "Studio Vision", privacy: "private", uncensored: true,
    capabilities: { supportsVision: true, supportsMultipleImages: true }, pricing: { input: 2, output: 4 } } },
];
const citation = "https://docs.venice.ai/guides/tools/web-retrieval";
const reply = [
  { venice_parameters: { web_search_citations: [{ url: citation }, { url: citation }] } },
  { choices: [{ delta: { reasoning_content: "Session detail" } }] },
  { choices: [{ delta: { content: "<thi" } }] },
  { choices: [{ delta: { content: "nk>more detail</think>Here is the answer." } }] },
  { usage: { prompt_tokens: 100, completion_tokens: 100 } },
].map(part => "data: " + JSON.stringify(part) + "\n\n").join("") + "data: [DONE]\n\n";

async function setup(page: Page, restriction = "") {
  const calls: Record<string, any>[] = [];
  await page.addInitScript(() => sessionStorage.setItem("venice-chat-credential", "dummy-test-only"));
  await page.route("https://api.venice.ai/**", route => {
    const url = route.request().url();
    if (url.endsWith("/models")) return route.fulfill({ json: { data: catalog } });
    if (url.endsWith("/rate_limits")) return route.fulfill({ json: { balances: { USD: 10 } } });
    const body = route.request().postDataJSON();
    calls.push(body);
    if (restriction && (body.model === "expert" || restriction === "all"))
      return route.fulfill({ status: 401, json: { error: { code: restriction === "all" ? "PRO_ONLY_MODEL" : restriction } } });
    return route.fulfill({ contentType: "text/event-stream", body: reply });
  });
  await page.goto("/");
  await expect(page.locator(".model-pill > button").first()).toBeEnabled();
  await allowStandardModels(page);
  return calls;
}

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
async function allowStandardModels(page: Page) {
  await button(page, "Advanced").click();
  await page.getByRole("checkbox", { name: "Uncensored only" }).uncheck();
  await button(page, "Advanced").click();
}

async function send(page: Page, text = "Compare two approaches") {
  await page.locator(".composer textarea").fill(text);
  await button(page, "Send").click();
}

for (const width of [390, 1440]) {
  test.describe("Composer at " + width, () => {
    test.use({ viewport: { width, height: width === 390 ? 844 : 900 } });
    test("picker, Advanced, Private only, Web Off and new chat", async ({ page }) => {
      const calls = await setup(page);
      const trigger = page.locator(".model-pill > button").first();
      await expect(trigger).toContainText("Auto");
      await expect(page.locator(".composer-actions > .pill > button").filter({ hasText: "Uncensored" })).toHaveCount(0);
      await button(page, "Advanced").click();
      await expect(page.getByLabel("Temperature", { exact: true })).toBeDisabled();
      await expect(page.getByLabel("Max tokens", { exact: true })).toBeDisabled();
      await page.getByRole("checkbox", { name: "Private only" }).check();
      await page.screenshot({ path: "test-results/advanced-" + width + ".png" });
      await button(page, "Advanced").click();
      await button(page, "Web: Auto").click();
      await button(page, "Web: On").click();
      await button(page, "About Web").hover();
      await expect(page.getByRole("tooltip")).toHaveText("Venice will not search the web or open links in your message.");
      await send(page);
      await expect(page.locator(".assistant .markdown")).toContainText("Here is the answer.");
      expect(calls[0].model).toBe("quick");
      expect(calls[0].venice_parameters).toMatchObject({ enable_web_search: "off", enable_web_scraping: false });
      expect(calls[0]).not.toHaveProperty("temperature");
      await trigger.click();
      const picker = page.locator("#model-picker");
      await expect(picker).toBeInViewport({ ratio: .99 });
      await page.screenshot({ path: "test-results/picker-" + width + ".png" });
      await picker.getByRole("button", { name: "Uncensored", exact: true }).click();
      await expect(picker.locator(".model-results button")).toHaveCount(1);
      await expect(picker.locator(".model-results button")).toContainText("Studio Vision");
      await picker.getByRole("button", { name: "Private", exact: true }).click();
      await expect(picker.getByText("Anonymized")).toHaveCount(0);
      await picker.getByRole("button", { name: "Vision", exact: true }).click();
      await expect(picker.locator(".model-results button")).toHaveCount(1);
      await picker.getByRole("button", { name: "All", exact: true }).click();
      await picker.locator("input").fill("expert");
      await picker.locator(".model-results button").click();
      await expect(trigger).toContainText("Expert");
      await expect(trigger).toBeFocused();
      if (width === 390) await button(page, "Open chats").click();
      await button(page, "New chat").first().click();
      await expect(trigger).toContainText("Auto");
    });

    test("Deep, visible sources, copy and session-only reasoning", async ({ page, context }) => {
      await context.grantPermissions(["clipboard-read", "clipboard-write"]);
      const calls = await setup(page);
      await button(page, "Deep").click();
      await send(page);
      await expect(page.locator(".assistant .markdown")).toHaveText("Here is the answer.");
      expect(calls[0]).toMatchObject({ model: "expert", reasoning_effort: "high",
        venice_parameters: { enable_web_search: "auto", enable_web_citations: true, enable_web_scraping: true } });
      await expect(page.locator(".sources button")).toHaveCount(1);
      await expect(page.locator(".copy-row small")).toContainText("$0.01");
      if (width === 1440) await expect(page.locator(".cost-line").filter({ hasText: "Last reply" })).toContainText("$0.0109");
      await page.screenshot({ path: "test-results/reply-" + width + ".png" });
      await page.getByRole("button", { name: /Thought for/ }).click();
      await expect(page.locator(".thought-body")).toContainText("Session detail");
      await page.locator(".sources button").click();
      await expect(page.locator("dialog:modal .address")).toHaveText(citation);
      await button(page, "Cancel").click();
      for (const [role, text] of [["user", "Compare two approaches"], ["assistant", "Here is the answer."]]) {
        const copy = page.locator("." + role + " .copy-row button");
        await copy.click();
        await expect(copy).toHaveText("Copied");
        expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(text);
      }
      await send(page, "Tell me more");
      await expect(page.locator(".assistant .markdown")).toHaveCount(2);
      expect(JSON.stringify(calls[1].messages)).not.toContain("detail");
      await page.reload();
      await expect(page.locator(".assistant .markdown").first()).toHaveText("Here is the answer.");
      await expect(page.locator(".thought-body")).toHaveCount(0);
      expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true);
    });

    test("blank ceiling, focus and correction", async ({ page }) => {
      const calls = await setup(page);
      await button(page, "Advanced").click();
      const toggle = page.getByRole("checkbox", { name: "Price ceiling" });
      await toggle.check();
      const input = page.getByLabel("Price ceiling in US dollars");
      await expect(input).toBeFocused();
      await expect(input).toHaveValue("0.05");
      await input.fill("");
      await expect(page.locator("#limit-error")).toHaveText("Enter a dollar limit greater than $0, or turn Price ceiling off.");
      await page.screenshot({ path: "test-results/limit-" + width + ".png" });
      await send(page);
      await expect(page.locator(".banner")).toContainText("Enter a dollar limit");
      await expect(page.locator(".banner")).not.toContainText("$0.0000");
      expect(calls).toHaveLength(0);
      await toggle.uncheck();
      await toggle.check();
      await expect(input).toHaveValue("0.05");
      await expect(page.locator("#limit-error")).toHaveCount(0);
      await button(page, "Advanced").click();
      await send(page);
      await expect(page.locator(".assistant .markdown")).toContainText("Here is the answer.");
      expect(calls).toHaveLength(1);
    });

    test("cited prose, math and code with outside link confirmation", async ({ page }) => {
      await setup(page);
      const urls = Array.from({ length: 7 }, (_, i) => citation + "#" + (i + 1));
      const chunk = {
        venice_parameters: { web_search_citations: urls },
        choices: [{ delta: { content: "Venice supports web search.^4,6^ ^7^\n\nMath 2^8 and x^2. Inline \x60^4^\x60\n\n\x60\x60\x60\n^7^\n\x60\x60\x60" } }],
      };
      await page.route("**/chat/completions", route => route.fulfill({
        contentType: "text/event-stream", body: "data: " + JSON.stringify(chunk) + "\n\ndata: [DONE]\n\n",
      }));
      await send(page, "How does web search work?");
      const badges = page.locator(".markdown sup button");
      await expect(badges).toHaveText(["[4]", "[6]", "[7]"]);
      await expect(page.locator(".markdown p").first()).not.toContainText("^");
      await expect(page.locator(".markdown")).toContainText("2^8 and x^2");
      await expect(page.locator(".markdown code")).toHaveText(["^4^", "^7^"]);
      await expect(page.locator(".sources button")).toHaveCount(7);
      expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true);
      await page.screenshot({ path: "test-results/citations-" + width + ".png" });
      await badges.nth(1).click();
      await expect(page.locator("dialog:modal .address")).toHaveText(urls[5]);
      await button(page, "Cancel").click();
    });

    test("welcome, live preview, table and immediate follow-up", async ({ page }) => {
      const calls = await setup(page);
      const bar = page.locator(".composer-bar");
      const initial = (await bar.boundingBox())!;
      const header = (await page.locator(".topbar").boundingBox())!;
      const footer = (await page.locator(".credit").boundingBox())!;
      const middle = (header.y + header.height + footer.y) / 2;
      expect(Math.abs(initial.y + initial.height / 2 - middle)).toBeLessThan(105);
      await page.screenshot({ path: "test-results/welcome-" + width + ".png", animations: "disabled" });
      await page.evaluate(() => {
        const original = window.fetch;
        window.fetch = (input, options) => {
          if (!String(input).endsWith("/chat/completions")) return original(input, options);
          window.fetch = original;
          (window as any).first = JSON.parse(String(options?.body));
          return Promise.resolve(new Response(new ReadableStream({
            start(controller) {
              (window as any).emit = (delta: object | null) => {
                const data = delta ? JSON.stringify({ choices: [{ delta }] }) : "[DONE]";
                controller.enqueue(new TextEncoder().encode("data: " + data + "\n\n"));
                if (!delta) controller.close();
              };
            },
          })));
        };
      });
      const emit = (delta: object | null) => page.evaluate(value => (window as any).emit(value), delta);
      await send(page, "Write a Python function to sort a list");
      await expect(button(page, "Stop")).toBeVisible();
      const first = await page.evaluate(() => (window as any).first);
      expect(first.venice_parameters).toMatchObject({ enable_web_search: "off", enable_web_scraping: false });
      expect(first.messages[0]).toMatchObject({ role: "system", content: expect.stringContaining("Markdown tables") });
      await emit({ reasoning_content: "Checking the inputs.\n".repeat(18) + "Checking the result." });
      const preview = page.locator(".live-thought");
      await expect(preview).toBeVisible();
      await expect.poll(async () => (await bar.boundingBox())!.y).toBeGreaterThan(initial.y + 70);
      await expect.poll(async () => Math.abs((await bar.boundingBox())!.y + (await bar.boundingBox())!.height - footer.y)).toBeLessThan(3);
      const compact = await preview.evaluate(el => [el.clientHeight / parseFloat(getComputedStyle(el).lineHeight),
        el.scrollHeight - el.clientHeight - el.scrollTop]);
      expect(compact[0]).toBeCloseTo(5, 1);
      expect(compact[1]).toBeLessThan(2);
      await page.screenshot({ path: "test-results/thinking-" + width + ".png" });
      await button(page, "Show all").click();
      await expect(preview).toHaveClass(/expanded/);
      await button(page, "See less").click();
      await button(page, "Show all").click();
      const answer = "## Sorting options\n\n| Method | Memory | Stable | Best use |\n| --- | ---: | --- | --- |\n" +
        "| sorted() | Extra list | Yes | Keep the input unchanged |\n| list.sort() | In place | Yes | Update the original list |";
      await emit({ content: answer });
      await expect(page.getByRole("button", { name: /Thought for/ })).toHaveAttribute("aria-expanded", "false");
      await expect(page.locator("table")).toBeVisible();
      await expect(page.locator(".follow-ups")).toHaveCount(0);
      await emit(null);
      const chips = page.locator(".follow-ups button");
      await expect(chips).toHaveCount(3);
      await expect(page.locator(".markdown")).not.toContainText("Compare the trade-offs");
      expect(await page.evaluate(() => document.body.scrollWidth <= innerWidth)).toBe(true);
      const table = page.locator(".table-scroll");
      await expect(table).toHaveCSS("overflow-x", "auto");
      if (width === 390) expect(await table.evaluate(el => el.scrollWidth > el.clientWidth)).toBe(true);
      await page.screenshot({ path: "test-results/table-" + width + ".png" });
      const prompt = await chips.first().innerText();
      await chips.first().click();
      await expect(page.locator(".bubble.user")).toHaveCount(2);
      await expect(page.locator(".assistant .markdown").last()).toHaveText("Here is the answer.");
      expect(calls).toHaveLength(1);
      expect(calls[0].messages.at(-1).content).toBe(prompt);
      expect(calls[0].messages.at(-2).content).toBe(answer);
      await expect(chips).toHaveCount(0);
    });

    test("reduced motion docks immediately and interrupted replies omit chips", async ({ page }) => {
      await page.emulateMedia({ reducedMotion: "reduce" });
      await setup(page);
      await page.evaluate(() => {
        const original = window.fetch;
        window.fetch = (input, options) => {
          if (!String(input).endsWith("/chat/completions")) return original(input, options);
          return Promise.resolve(new Response(new ReadableStream({
            start(controller) {
              const content = "## Overview\n" + "This is a substantive but incomplete answer. ".repeat(6);
              const chunk = { choices: [{ delta: { content } }] };
              controller.enqueue(new TextEncoder().encode("data: " + JSON.stringify(chunk) + "\n\n"));
              options?.signal?.addEventListener("abort", () => controller.error(new DOMException("Stopped", "AbortError")));
              (window as any).interrupt = () => controller.close();
            },
          })));
        };
      });
      await send(page);
      await expect(page.locator(".assistant .markdown")).toContainText("incomplete answer");
      expect(await page.locator(".composer-bar").evaluate(el => el.getAnimations().length)).toBe(0);
      await button(page, "Stop").click();
      await expect(button(page, "Send")).toBeVisible();
      await expect(page.locator(".follow-ups")).toHaveCount(0);
      await send(page);
      await expect(page.locator(".assistant .markdown")).toHaveCount(2);
      await page.evaluate(() => (window as any).interrupt());
      await expect(page.locator(".banner")).toBeVisible();
      await button(page, "Dismiss").click();
      await expect(page.locator(".follow-ups")).toHaveCount(0);
    });

    test("long answer ends with a reachable Copy button", async ({ page, context }) => {
      await context.grantPermissions(["clipboard-read", "clipboard-write"]);
      await setup(page);
      const answer = Array.from({ length: 80 }, (_, i) => "Paragraph " + (i + 1) + " of the long reply.").join("\n\n");
      await page.route("**/chat/completions", route => route.fulfill({
        contentType: "text/event-stream",
        body: "data: " + JSON.stringify({ choices: [{ delta: { content: answer } }] }) + "\n\ndata: [DONE]\n\n",
      }));
      await send(page);
      const bottom = page.locator(".assistant .copy-row button");
      await expect(bottom).toBeInViewport();
      await expect(button(page, "Copy reply")).not.toBeInViewport();
      await bottom.click();
      // Windows clipboard converts line breaks to CRLF.
      const copied = await page.evaluate(() => navigator.clipboard.readText());
      expect(copied.replace(/\r\n/g, "\n")).toBe(answer);
    });

    test("plan fallback, no duplicate messages, ceiling on comparison", async ({ page }) => {
      const calls = await setup(page, "PRO_ONLY_MODEL");
      await send(page);
      await expect(page.locator(".reply-note")).toContainText("Auto used quick");
      await expect.poll(() => calls.map(c => c.model)).toEqual(["expert", "quick"]);
      await expect(page.locator(".bubble.user")).toHaveCount(1);
      await button(page, "Advanced").click();
      await page.getByRole("checkbox", { name: "Price ceiling" }).check();
      await page.getByLabel("Price ceiling in US dollars").fill("0.005");
      await button(page, "Advanced").click();
      await button(page, "Ask another model").click();
      await page.locator("dialog:modal .compare-results button").first().click();
      await expect(page.locator(".banner")).toContainText("price ceiling");
      expect(calls).toHaveLength(2);
    });
  });
}

test("manual plan restriction does not select another model", async ({ page }) => {
  const calls = await setup(page, "PRO_ONLY_MODEL");
  await page.locator(".model-pill > button").first().click();
  await page.locator(".model-results button").filter({ hasText: "Expert" }).click();
  await send(page);
  await expect(page.locator(".banner")).toContainText("paid Venice plan");
  expect(calls).toHaveLength(1);
});
test("invalid credentials never retried", async ({ page }) => {
  const calls = await setup(page, "INVALID_API_KEY");
  await send(page);
  await expect(page.locator(".banner")).toContainText("key");
  expect(calls).toHaveLength(1);
});
test("automatic plan retries are bounded", async ({ page }) => {
  const calls = await setup(page, "all");
  await send(page);
  await expect(page.locator(".banner")).toContainText("included in your Venice plan");
  expect(calls).toHaveLength(3);
});


test("desktop bridge forwards Web Off, handles a plan rejection and streams one answer", async ({ page }) => {
  await page.addInitScript(({ catalog, reply }) => {
    const calls: any[] = [];
    Object.assign(window, { calls, __TAURI_INTERNALS__: {
      transformCallback: () => 1,
      invoke: async (name: string, args: any) => {
        if (name === "status") return [true, false];
        if (name === "models") return { data: catalog };
        if (name === "chat") {
          calls.push(args.payload);
          if (calls.length === 1) throw { code: "PRO_ONLY_MODEL" };
          args.output.onmessage(Array.from(new TextEncoder().encode(reply)));
          args.output.onmessage([]);
        }
        return {};
      },
    } });
  }, { catalog, reply });
  await page.goto("/desktop/");
  await expect(page.locator(".model-pill > button").first()).toBeEnabled();
  await allowStandardModels(page);
  await button(page, "Web: Auto").click();
  await button(page, "Web: On").click();
  await send(page);
  await expect(page.locator(".reply-note")).toContainText("Auto used quick");
  await expect(page.locator(".assistant .markdown")).toHaveText("Here is the answer.");
  const calls = await page.evaluate(() => (window as any).calls);
  expect(calls.map((call: any) => call.model)).toEqual(["expert", "quick"]);
  for (const call of calls) expect(call.venice_parameters).toMatchObject({ enable_web_search: "off", enable_web_scraping: false });
});

test("a plan error after a partial answer cannot replay the request", async ({ page }) => {
  await setup(page);
  let count = 0;
  await page.route("**/chat/completions", route => {
    count++;
    return route.fulfill({ contentType: "text/event-stream",
      body: 'data: {"choices":[{"delta":{"content":"Partial answer"}}]}\n\ndata: {"error":{"code":"PRO_ONLY_MODEL"}}\n\n' });
  });
  await send(page);
  await expect(page.locator(".banner")).toBeVisible();
  await expect(page.locator(".assistant .markdown")).toHaveText("Partial answer");
  expect(count).toBe(1);
});

test("after Stop no fallback is sent", async ({ page }) => {
  await setup(page);
  let count = 0;
  let release!: () => void;
  const held = new Promise<void>(resolve => { release = resolve; });
  await page.route("**/chat/completions", async route => {
    count++;
    await held;
    await route.fulfill({ status: 401, json: { code: "PRO_ONLY_MODEL" } });
  });
  await send(page);
  await expect.poll(() => count).toBe(1);
  await button(page, "Stop").click();
  release();
  await expect(button(page, "Send")).toBeVisible();
  await expect(page.locator(".assistant")).toHaveCount(0);
  expect(count).toBe(1);
});
