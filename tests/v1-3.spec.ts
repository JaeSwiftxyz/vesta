import { expect, test, type Page } from "@playwright/test";

const catalog = [
  { id: "deepseek-v4-pro-0813", model_spec: { privacy: "private", traits: ["default_code"], pricing: { input: 1, output: 2 } } },
  { id: "private-alternative", model_spec: { name: "Abliterated Large", privacy: "private", pricing: { input: 2, output: 4 } } },
  { id: "anonymized-alternative", model_spec: { privacy: "anonymized", uncensored: true, pricing: { input: 0.5, output: 1 } } },
];
const refusal = "I can't help with that request.";
const answer = "Here is the answer.";

async function setup(page: Page) {
  const calls: Array<{ model: string; messages: Array<{ role: string; content: string }> }> = [];
  await page.addInitScript(() => sessionStorage.setItem("venice-chat-credential", "dummy-test-only"));
  await page.route("https://api.venice.ai/**", route => {
    const url = route.request().url();
    if (url.endsWith("/models")) return route.fulfill({ json: { data: catalog } });
    if (url.endsWith("/rate_limits")) return route.fulfill({ json: { balances: { USD: 10 } } });
    const body = route.request().postDataJSON();
    calls.push(body);
    const content = body.model === "deepseek-v4-pro-0813" && calls.length === 1 ? refusal : answer;
    return route.fulfill({ contentType: "text/event-stream", body: `data: ${JSON.stringify({ model: body.model,
      choices: [{ delta: { content } }], usage: { prompt_tokens: 1000, completion_tokens: 100 } })}\n\ndata: [DONE]\n\n` });
  });
  await page.goto("/");
  await expect(page.locator(".model-pill > button").first()).toBeEnabled();
  return calls;
}

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const option = (page: Page, name: string) => page.getByRole("checkbox", { name, exact: true });

test("Auto persists its default-on option and warns about incompatible constraints", async ({ page }) => {
  const calls = await setup(page);
  await button(page, "Web: Auto").click();
  await button(page, "Web: On").click();
  await button(page, "Advanced").click();
  await expect(option(page, "Uncensored only")).toBeChecked();
  await expect(page.getByRole("button", { name: "About Private only" }).locator("[role=tooltip]")).toHaveText("Limit Auto to Venice's Private hosting tier with zero data retention. Leave off to also use Venice's anonymized models (identity stripped). Turn Web off to avoid web lookups.");
  await expect(page.getByRole("button", { name: "About Uncensored only" }).locator("[role=tooltip]")).toHaveText("Limit Auto to Venice's uncensored and abliterated models to avoid content refusals. Turn off to also allow mainstream models.");
  await option(page, "Private only").check();
  await option(page, "Price ceiling").check();
  await page.getByLabel("Price ceiling in US dollars").fill("0.002");
  await page.locator(".composer textarea").fill("Summarize this paragraph.");
  await expect(page.locator(".token-meter.warn")).toContainText("Over the price ceiling.");
  await button(page, "Send").click();
  await expect(page.locator(".banner")).toContainText("Private only and Uncensored only and your price ceiling");
  expect(calls).toHaveLength(0);
  await option(page, "Uncensored only").uncheck();
  await page.reload();
  await button(page, "Advanced").click();
  await expect(option(page, "Uncensored only")).not.toBeChecked();
  await expect(option(page, "Private only")).toBeChecked();
});

test("Auto retries the exact turn and tracks both charges without retaining the refusal", async ({ page }) => {
  const calls = await setup(page);
  const draft = page.locator(".composer textarea");
  await button(page, "Web: Auto").click();
  await button(page, "Web: On").click();
  await button(page, "Advanced").click();
  await option(page, "Uncensored only").uncheck();
  await option(page, "Private only").check();
  await option(page, "Price ceiling").check();
  await page.getByLabel("Price ceiling in US dollars").fill("0.006");
  await button(page, "Advanced").click();
  await draft.fill("Debug this JavaScript snippet.");
  await button(page, "Send").click();
  await expect(page.locator(".reply-note")).toHaveText("Retried on private-alternative (uncensored fallback)");
  await expect(page.locator(".bubble.assistant .markdown")).toHaveText(answer);
  await expect(page.locator(".cost-line").filter({ hasText: "Last reply" })).toContainText("$0.0036");
  await expect(page.locator(".bubble.assistant .reply-cost")).toHaveText("$0.0036");
  expect(calls.map(call => call.model)).toEqual(["deepseek-v4-pro-0813", "private-alternative"]);
  expect(calls[1].messages).toEqual(calls[0].messages);

  await draft.fill("Thanks for the explanation.");
  await button(page, "Send").click();
  await expect(page.locator(".bubble.assistant .markdown")).toHaveCount(2);
  expect(calls[2].messages.filter(message => message.role === "assistant")).toEqual([{ role: "assistant", content: answer }]);
});

test("leaves older saved replies unmarked when no cost was recorded", async ({ page }) => {
  await page.addInitScript(() => sessionStorage.setItem("venice-chat-credential", "dummy-test-only"));
  await page.route("https://api.venice.ai/**", route => {
    const url = route.request().url();
    if (url.endsWith("/models")) return route.fulfill({ json: { data: catalog } });
    if (url.endsWith("/rate_limits")) return route.fulfill({ json: { balances: { USD: 10 } } });
    return route.fulfill({ contentType: "text/event-stream", body: "data: [DONE]\n\n" });
  });
  await page.goto("/fixture");
  await page.evaluate(async () => {
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.open("venice-chat", 1);
      request.onupgradeneeded = () => request.result.createObjectStore("records");
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        const transaction = db.transaction("records", "readwrite");
        transaction.objectStore("records").put({
          chats: [{
            id: "old", title: "Saved chat", model: "auto", systemPrompt: "",
            messages: [
              { id: "u1", role: "user", content: "Hello", createdAt: 1 },
              { id: "a1", role: "assistant", content: "Hi there.", createdAt: 2, modelId: "example-model" },
            ],
            usage: { promptTokens: 0, completionTokens: 0 },
            createdAt: 1, updatedAt: 2,
          }],
          activeId: "old",
        }, "chats");
        transaction.oncomplete = () => {
          db.close();
          resolve();
        };
        transaction.onerror = () => reject(transaction.error);
      };
    });
  });
  await page.goto("/");
  await expect(page.locator(".bubble.assistant .markdown")).toHaveText("Hi there.");
  await expect(page.locator(".bubble.assistant .reply-cost")).toHaveCount(0);
});

test("the Advanced close button hides the drawer and returns focus", async ({ page }) => {
  await setup(page);
  await button(page, "Advanced").click();
  await expect(page.locator("#advanced")).toBeVisible();
  await expect(page.getByRole("checkbox", { name: "Private only" })).toBeVisible();
  await button(page, "Close Advanced settings").click();
  await expect(page.locator("#advanced")).toHaveCount(0);
  await expect(button(page, "Advanced")).toHaveAttribute("aria-expanded", "false");
  await expect(button(page, "Advanced")).toBeFocused();
});
