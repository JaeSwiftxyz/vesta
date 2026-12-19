import { expect, test, type Page } from "@playwright/test";

// Phase 1 Auto, image gating, served-model cost tracking and price ceiling
// coverage. All network access is mocked; no real Venice key is used.

const WIDTHS = [390, 1440];

const cheapText = {
  id: "cheap-private-text",
  name: "Cheap Private Text",
  supportsVision: false,
  uncensored: false,
  privacy: "private",
  capabilities: {},
  traits: ["default"],
  contextTokens: 32000,
  pricing: { inputPerMillionUsd: 0.1, outputPerMillionUsd: 0.2, extended: null },
};

const priceyVision = {
  id: "pricey-private-vision",
  name: "Pricey Private Vision",
  supportsVision: true,
  uncensored: false,
  privacy: "private",
  capabilities: { supportsVision: true, supportsMultipleImages: true },
  traits: [],
  contextTokens: 32000,
  pricing: { inputPerMillionUsd: 5, outputPerMillionUsd: 6, extended: null },
};

const noPricePrivate = {
  id: "no-price-private",
  name: "No Price Private",
  supportsVision: false,
  uncensored: false,
  privacy: "private",
  capabilities: {},
  traits: [],
  contextTokens: 32000,
  pricing: { inputPerMillionUsd: 0, outputPerMillionUsd: 0, extended: null },
};

type LocalFixtureOptions = {
  models: Array<Record<string, unknown>>;
  defaultModel: string;
  chatModel?: string;
  chatMessages?: unknown[];
  chatAutoIntent?: { needsCodeOrReasoning: boolean };
  sse?: (body: unknown) => string;
};

const timestamp = 1_765_000_000_000;

function sseEvent(data: Record<string, unknown>): string {
  return `data: ${JSON.stringify(data)}\n\n`;
}

// Mocks all /api/** endpoints the way local (run-it-yourself) mode's
// helper server would answer them, following the same pattern already
// used for "local" mode in tests/popups.spec.ts.
async function mockLocal(page: Page, options: LocalFixtureOptions, chatRequests: unknown[]) {
  const chat = {
    activeId: "fixture-chat",
    chats: [
      {
        id: "fixture-chat",
        title: "Example chat",
        model: options.chatModel ?? "auto",
        systemPrompt: "",
        usage: { promptTokens: 0, completionTokens: 0 },
        autoIntent: options.chatAutoIntent,
        createdAt: timestamp,
        updatedAt: timestamp,
        messages: options.chatMessages ?? [],
      },
    ],
  };
  await page.route("**/api/**", async (route) => {
    const url = new URL(route.request().url());
    const name = url.pathname.split("/").pop();
    if (name === "chat") {
      chatRequests.push(route.request().postDataJSON());
      const body = route.request().postDataJSON();
      const sse = options.sse ? options.sse(body) : sseEvent({ choices: [{ delta: { content: "ok" } }] });
      return route.fulfill({ contentType: "text/event-stream", body: sse + "data: [DONE]\n\n" });
    }
    const data: Record<string, unknown> = {
      health: { ok: true, hasKey: true },
      models: { defaultModel: options.defaultModel, models: options.models },
      chats: chat,
      presets: { presets: [] },
      spend: { totalUsd: 0 },
    };
    return route.fulfill({ json: data[name as string] ?? {} });
  });
}

test.describe("Auto model picker and image gating", () => {
  for (const width of WIDTHS) {
    test(`Auto appears, enables images, and a plain text reply shows the served model at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      const requests: unknown[] = [];
      await mockLocal(
        page,
        {
          models: [cheapText, priceyVision],
          defaultModel: cheapText.id,
          chatModel: "auto",
          sse: () =>
            sseEvent({
              model: cheapText.id,
              choices: [{ delta: { content: "Hello back" } }],
              usage: { prompt_tokens: 10, completion_tokens: 5 },
            }),
        },
        requests
      );
      await page.goto("/local/");
      if (width === 390) await page.getByRole("button", { name: /Show controls$/ }).click();

      await expect(page.locator(".model-pill > button").first()).toContainText("Auto");
      await expect(page.getByRole("button", { name: "About Auto" })).toBeVisible();

      // Auto drives supportsVision even though no specific model is selected.
      const imageButton = page.getByRole("button", { name: "Attach", exact: true });
      await expect(imageButton).toBeVisible();
      await page.getByRole("button", { name: "About Attach" }).hover();
      await expect(page.getByRole("tooltip")).toHaveText(/Images need a model that can read them, and Auto will choose one/);

      await page.locator(".composer textarea").fill("Hello there");
      await page.getByRole("button", { name: "Send", exact: true }).click();
      await expect(page.locator(".bubble.assistant .bubble-who")).toHaveText(cheapText.id);
      const lastReplyLine = page.locator(".cost-line").filter({ hasText: "Last reply" });
      await expect(lastReplyLine).toContainText("$");
      expect(requests).toMatchObject([{ model: cheapText.id }]);
    });
  }
});

test.describe("Auto with no eligible model", () => {
  const tinyPngBase64 =
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";

  test("blocks the send and explains why in plain English when no private vision model exists", async ({ page }) => {
    const requests: unknown[] = [];
    await mockLocal(page, { models: [cheapText], defaultModel: cheapText.id, chatModel: "auto" }, requests);
    await page.goto("/local/");
    // Auto is active (no specific model selected), so the Attach button is
    // enabled even though the only model Venice reports cannot read images.
    await page.locator('input[type="file"]').setInputFiles({
      name: "pixel.png",
      mimeType: "image/png",
      buffer: Buffer.from(tinyPngBase64, "base64"),
    });
    await expect(page.locator(".composer-previews img")).toHaveCount(1);
    await page.locator(".composer textarea").fill("What is in this picture?");
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await expect(page.locator(".banner")).toContainText("read images");
    expect(requests).toEqual([]);
    // The draft text and the attached image both survive the block so the
    // user can fix the request instead of retyping it.
    await expect(page.locator(".composer textarea")).toHaveValue("What is in this picture?");
    await expect(page.locator(".composer-previews img")).toHaveCount(1);
  });
});

test.describe("Served model pricing (not the requested model)", () => {
  for (const width of WIDTHS) {
    test(`uses the served model's rate, and shows Unknown when the served model is not in the list, at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      const requests: unknown[] = [];
      await mockLocal(
        page,
        {
          models: [cheapText],
          defaultModel: cheapText.id,
          chatModel: cheapText.id,
          sse: () =>
            sseEvent({
              model: "mystery-model-not-in-list",
              choices: [{ delta: { content: "Served by someone else" } }],
              usage: { prompt_tokens: 100, completion_tokens: 100 },
            }),
        },
        requests
      );
      await page.goto("/local/");
      if (width === 390) await page.getByRole("button", { name: /Show controls$/ }).click();
      await page.locator(".composer textarea").fill("Hello");
      await page.getByRole("button", { name: "Send", exact: true }).click();
      await expect(page.locator(".bubble.assistant .bubble-who")).toHaveText("mystery-model-not-in-list");
      const lastReplyLine = page.locator(".cost-line").filter({ hasText: "Last reply" });
      await expect(lastReplyLine).toContainText("Unknown");
    });
  }
});

test.describe("Price ceiling", () => {
  test("blocks and sends nothing when the estimated cost is over the ceiling", async ({ page }) => {
    const requests: unknown[] = [];
    await mockLocal(page, { models: [priceyVision], defaultModel: priceyVision.id, chatModel: priceyVision.id }, requests);
    await page.goto("/local/");
    await page.getByRole("button", { name: "Advanced", exact: true }).click();
    await page.getByRole("checkbox", { name: "Price ceiling" }).check();
    await page.getByLabel("Price ceiling in US dollars").fill("0.0001");
    await page.locator(".composer textarea").fill("Please write a long and thoughtful reply about the weather.");
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await expect(page.locator(".banner")).toContainText("was not sent");
    await expect(page.locator(".banner")).toContainText("price ceiling");
    expect(requests).toEqual([]);
    await expect(page.locator(".composer textarea")).toHaveValue("Please write a long and thoughtful reply about the weather.");
  });

  test("blocks with an unknown-pricing message and sends nothing when the model has no usable price", async ({ page }) => {
    const requests: unknown[] = [];
    await mockLocal(page, { models: [noPricePrivate], defaultModel: noPricePrivate.id, chatModel: noPricePrivate.id }, requests);
    await page.goto("/local/");
    await page.getByRole("button", { name: "Advanced", exact: true }).click();
    await page.getByRole("checkbox", { name: "Price ceiling" }).check();
    await page.getByLabel("Price ceiling in US dollars").fill("1");
    await page.locator(".composer textarea").fill("Hello");
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await expect(page.locator(".banner")).toContainText("could not find a price");
    expect(requests).toEqual([]);
  });

  test("is off by default and does not block an ordinary send", async ({ page }) => {
    const requests: unknown[] = [];
    await mockLocal(page, { models: [priceyVision], defaultModel: priceyVision.id, chatModel: priceyVision.id }, requests);
    await page.goto("/local/");
    await page.getByRole("button", { name: "Advanced", exact: true }).click();
    await expect(page.getByRole("checkbox", { name: "Price ceiling" })).not.toBeChecked();
    await page.locator(".composer textarea").fill("Hello");
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await expect(page.locator(".banner")).toHaveCount(0);
    expect(requests.length).toBe(1);
  });
});

test.describe("Pending images survive a pre-key send", () => {
  const tinyPngBase64 =
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=";
  const seededChats = {
    activeId: "fixture-chat",
    chats: [
      {
        id: "fixture-chat",
        title: "New chat",
        // Auto was selected and saved for this chat on an earlier visit
        // (with a key connected), so the Attach button is already enabled
        // through autoSelected even though no key is connected right now
        // and the model list has not loaded yet.
        model: "auto",
        systemPrompt: "",
        usage: { promptTokens: 0, completionTokens: 0 },
        createdAt: timestamp,
        updatedAt: timestamp,
        messages: [],
      },
    ],
  };

  test("keeps the draft text and the attached image, then sends both once a key is saved", async ({ page, context }) => {
    const sent: unknown[] = [];
    await context.route("https://api.venice.ai/api/v1/**", async (route) => {
      const path = new URL(route.request().url()).pathname;
      if (path.endsWith("/models")) {
        return route.fulfill({
          json: { data: [{ id: "example-model", model_spec: { privacy: "private", capabilities: { supportsVision: true } } }] },
        });
      }
      if (path.endsWith("/rate_limits")) return route.fulfill({ json: { data: {} } });
      sent.push(route.request().postDataJSON());
      return route.fulfill({
        contentType: "text/event-stream",
        body: 'data: {"model":"example-model","choices":[{"delta":{"content":"Nice picture"}}]}\n\ndata: [DONE]\n\n',
      });
    });

    await page.goto("/fixture");
    await page.evaluate(async (chats) => {
      await new Promise<void>((resolve, reject) => {
        const request = indexedDB.open("venice-chat", 1);
        request.onupgradeneeded = () => request.result.createObjectStore("records");
        request.onerror = () => reject(request.error);
        request.onsuccess = () => {
          const db = request.result;
          const transaction = db.transaction("records", "readwrite");
          transaction.objectStore("records").put(chats, "chats");
          transaction.oncomplete = () => {
            db.close();
            resolve();
          };
          transaction.onerror = () => reject(transaction.error);
        };
      });
    }, seededChats);
    await page.goto("/");

    await page.locator('input[type="file"]').setInputFiles({
      name: "pixel.png",
      mimeType: "image/png",
      buffer: Buffer.from(tinyPngBase64, "base64"),
    });
    await expect(page.locator(".composer-previews img")).toHaveCount(1);
    const composer = page.locator(".composer textarea");
    await composer.fill("What is this?");
    await page.getByRole("button", { name: "Send", exact: true }).click();

    const dialog = page.getByRole("dialog", { name: "Settings", exact: true });
    await expect(dialog).toBeVisible();
    // The draft text and the image attachment are both still here while
    // the user is connecting their key.
    await expect(composer).toHaveValue("What is this?");
    await expect(page.locator(".composer-previews img")).toHaveCount(1);

    await dialog.locator("input[type=password]").fill("dummy-test-only");
    await dialog.getByRole("button", { name: "Save key" }).click();

    await expect(page.getByText("Nice picture")).toBeVisible();
    await expect(composer).toHaveValue("");
    await expect(page.locator(".composer-previews img")).toHaveCount(0);
    expect(sent).toHaveLength(1);
    const [request] = sent as Array<{ messages: Array<{ role: string; content: unknown }> }>;
    const userMessage = request.messages.find((message) => message.role === "user")!;
    expect(Array.isArray(userMessage.content)).toBe(true);
    const content = userMessage.content as Array<{ type: string; image_url?: { url: string } }>;
    expect(content.some((part) => part.type === "image_url" && part.image_url?.url.startsWith("data:image/png"))).toBe(true);
  });
});


test("local helper retries only eligible models and forwards search settings", async ({ page }) => {
  const calls: any[] = [];
  await mockLocal(page, { models: [cheapText, priceyVision], defaultModel: cheapText.id }, []);
  await page.route("**/api/chat", route => {
    calls.push(route.request().postDataJSON());
    if (calls.length === 1) return route.fulfill({ status: 401, json: { code: "PRO_ONLY_MODEL" } });
    return route.fulfill({ contentType: "text/event-stream", body:
      sseEvent({ choices: [{ delta: { content: "Local answer" } }] }) + "data: [DONE]\n\n" });
  });
  await page.goto("/local/");
  await page.getByRole("button", { name: "Web: Auto" }).click();
  await page.locator(".composer textarea").fill("Hello");
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.locator(".assistant .markdown")).toHaveText("Local answer");
  expect(calls.map(call => call.model)).toEqual([cheapText.id, priceyVision.id]);
  expect(calls.every(call => call.web === "on")).toBe(true);
});
