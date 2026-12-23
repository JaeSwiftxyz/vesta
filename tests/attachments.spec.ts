import { expect, test, type Page } from "@playwright/test";
import { makePdf } from "./pdf-fixture.mjs";
import { MAX_FILES } from "../src/lib/attachments.js";

// Browser mode, so the real Content Security Policy applies. Venice is mocked.
const catalog = [
  { id: "quick", model_spec: { name: "Quick", privacy: "private", uncensored: true, pricing: { input: 1, output: 2 }, traits: ["fastest"], availableContextTokens: 128000 } },
  { id: "vision", model_spec: { name: "Studio Vision", privacy: "private", uncensored: true, availableContextTokens: 128000,
    capabilities: { supportsVision: true, supportsMultipleImages: true }, pricing: { input: 2, output: 4 } } },
];
const reply = ["data: " + JSON.stringify({ choices: [{ delta: { content: "Got it." } }] }) + "\n\n",
  "data: " + JSON.stringify({ usage: { prompt_tokens: 10, completion_tokens: 5 } }) + "\n\n", "data: [DONE]\n\n"].join("");
const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=", "base64");

async function setup(page: Page) {
  const calls: Array<{ model: string; messages: Array<{ role: string; content: unknown }> }> = [];
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("console", message => {
    if (message.type() === "error") errors.push(message.text());
  });
  await page.addInitScript(() => sessionStorage.setItem("venice-chat-credential", "dummy-test-only"));
  await page.route("https://api.venice.ai/**", route => {
    const url = route.request().url();
    if (url.endsWith("/models")) return route.fulfill({ json: { data: catalog } });
    if (url.endsWith("/rate_limits")) return route.fulfill({ json: { balances: { USD: 10 } } });
    calls.push(route.request().postDataJSON());
    return route.fulfill({ contentType: "text/event-stream", body: reply });
  });
  await page.goto("/");
  await expect(page.locator(".model-pill > button").first()).toBeEnabled();
  return { calls, errors };
}

const picker = (page: Page) => page.locator('input[type="file"]');
const send = (page: Page) => page.getByRole("button", { name: "Send", exact: true }).click();
const userText = (call: { messages: Array<{ role: string; content: unknown }> }) =>
  call.messages.filter(m => m.role === "user").map(m => m.content).pop() as string;

test("attaches a text file, shows a chip, and sends its contents without filling the bubble", async ({ page }) => {
  const { calls } = await setup(page);
  const lines = Array.from({ length: 300 }, (_, i) => `row ${i},value ${i}`).join("\n");
  await picker(page).setInputFiles({ name: "data.csv", mimeType: "text/csv", buffer: Buffer.from(lines) });
  const chip = page.locator(".composer .file-chip");
  await expect(chip).toHaveCount(1);
  await expect(chip).toContainText("data.csv");
  await expect(chip).toContainText("299 rows, 2 cols");
  await page.locator(".composer textarea").fill("Which row has value 42?");
  await send(page);
  await expect(page.locator(".assistant .markdown")).toContainText("Got it.");

  expect(calls).toHaveLength(1);
  expect(calls[0].model).toBe("quick");
  const body = userText(calls[0]);
  expect(body).toContain("File: data.csv");
  expect(body).toContain("row 299,value 299");
  expect(body.endsWith("Which row has value 42?")).toBe(true);

  const bubble = page.locator(".bubble.user");
  await expect(bubble.locator(".bubble-text")).toHaveText("Which row has value 42?");
  await expect(bubble).not.toContainText("row 299");
  await expect(bubble.locator(".file-chip")).toContainText("data.csv");
  await expect(bubble.locator(".file-chip")).toContainText("Not kept after reload");
  await expect(page.locator(".composer .file-chip")).toHaveCount(0);
});

test("a files only message does not force a vision model", async ({ page }) => {
  const { calls } = await setup(page);
  await picker(page).setInputFiles({ name: "notes.md", mimeType: "text/markdown", buffer: Buffer.from("# Plan\nShip it") });
  await send(page);
  await expect(page.locator(".assistant .markdown")).toContainText("Got it.");
  expect(calls[0].model).toBe("quick");
  expect(userText(calls[0])).toContain("Please read the attached file and summarize it.");
});

test("a relevant later message includes the earlier file only on the current turn", async ({ page }) => {
  const { calls } = await setup(page);
  await picker(page).setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("alpha beta gamma") });
  await page.locator(".composer textarea").fill("First question");
  await send(page);
  await expect(page.locator(".assistant .markdown")).toContainText("Got it.");
  await page.locator(".composer textarea").fill("What does notes.txt say about beta?");
  await send(page);
  await expect(page.locator(".bubble.assistant")).toHaveCount(2);
  expect(calls[1].messages.find(m => m.role === "user")?.content).toBe("First question");
  expect(userText(calls[1])).toContain("alpha beta gamma");
});

test("an image and a file go out together and the image still needs a vision model", async ({ page }) => {
  const { calls } = await setup(page);
  await picker(page).setInputFiles([
    { name: "pixel.png", mimeType: "image/png", buffer: png },
    { name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("see the picture") },
  ]);
  await expect(page.locator(".composer-previews img")).toHaveCount(1);
  await expect(page.locator(".composer .file-chip")).toHaveCount(1);
  await page.locator(".composer textarea").fill("Describe both");
  await send(page);
  await expect(page.locator(".assistant .markdown")).toContainText("Got it.");
  expect(calls[0].model).toBe("vision");
  const content = calls[0].messages.find(m => m.role === "user")!.content as Array<{ type: string; text?: string }>;
  expect(content.find(part => part.type === "text")!.text).toContain("see the picture");
  expect(content.some(part => part.type === "image_url")).toBe(true);
});

test("rejects big, unsupported and unreadable files with plain messages", async ({ page }) => {
  await setup(page);
  await picker(page).setInputFiles({ name: "huge.txt", mimeType: "text/plain", buffer: Buffer.alloc(10 * 1024 * 1024 + 1, "a") });
  await expect(page.getByRole("alert")).toContainText("huge.txt is 10.0 MB. Files can be up to 10.0 MB.");
  await picker(page).setInputFiles({ name: "setup.exe", mimeType: "application/octet-stream", buffer: Buffer.from("MZ") });
  await expect(page.getByRole("alert")).toContainText("Vesta cannot read setup.exe");
  await picker(page).setInputFiles({ name: "blob.log", mimeType: "text/plain", buffer: Buffer.from([0, 1, 2, 255, 0]) });
  await expect(page.getByRole("alert")).toContainText("blob.log");
  await expect(page.locator(".composer .file-chip")).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Send", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: "Dismiss" }).click();
  await expect(page.getByRole("alert")).toHaveCount(0);
});

test("enforces the file limit and lets you remove one", async ({ page }) => {
  await setup(page);
  const files = Array.from({ length: MAX_FILES + 1 }, (_, i) => ({ name: `${i}.txt`, mimeType: "text/plain", buffer: Buffer.from("text " + i) }));
  await picker(page).setInputFiles(files);
  await expect(page.locator(".composer .file-chip")).toHaveCount(MAX_FILES);
  await expect(page.getByRole("alert")).toContainText(`up to ${MAX_FILES} files`);
  await page.getByRole("button", { name: "Remove 1.txt" }).click();
  await expect(page.locator(".composer .file-chip")).toHaveCount(MAX_FILES - 1);
});

test("estimates the selected excerpt when attached text is large", async ({ page }) => {
  await setup(page);
  await picker(page).setInputFiles({ name: "big.txt", mimeType: "text/plain", buffer: Buffer.from("word ".repeat(50_000)) });
  await expect(page.locator(".composer .file-chip")).toHaveCount(1);
  await expect(page.locator(".token-meter")).toContainText(/\d{1,3}(,\d{3})? tokens \(.*est\. input\)/);
  const count = await page.locator(".token-meter").textContent();
  expect(Number(count?.split(" tokens")[0].replace(/,/g, ""))).toBeLessThan(6200);
});

test("routes three large tables locally and drops their excerpts on an unrelated turn", async ({ page }) => {
  const { calls, errors } = await setup(page);
  const box = page.locator(".composer textarea");
  const meter = page.locator(".token-meter");
  await picker(page).setInputFiles(["east", "west", "central"].map(name => ({
    name: `${name}.csv`, mimeType: "text/csv",
    buffer: Buffer.from(`Product,Revenue\n${`${name} supply,5\n`.repeat(30_000)}"Blue Orchid, large",87\n`),
  })));
  await expect(page.locator(".composer .file-chip").filter({ hasText: "30,001 rows, 2 cols" })).toHaveCount(3);
  expect(calls).toHaveLength(0);
  await box.fill("Compare Blue Orchid revenue across all files.");
  const tokens = (label: string | null) => Number(label?.split(" tokens")[0].replace(/,/g, ""));
  const relevantTokens = tokens(await meter.textContent());
  await send(page);
  await expect(page.locator(".bubble.assistant .markdown")).toHaveText("Got it.");
  const sent = userText(calls[0]);
  for (const name of ["east", "west", "central"]) expect(sent).toContain(`File: ${name}.csv`);
  expect(sent).toContain('["Blue Orchid, large","87"]');
  expect(relevantTokens).toBe(Math.ceil(calls[0].messages.map(m => m.content).join("\n").length / 4));
  expect(sent.length).toBeLessThan(24_100);
  await box.fill("Write a haiku about the moon.");
  expect(tokens(await meter.textContent())).toBeLessThan(relevantTokens);
  await send(page);
  await expect(page.locator(".bubble.assistant")).toHaveCount(2);
  expect(JSON.stringify(calls[1].messages)).not.toContain("Blue Orchid, large");
  expect(errors.filter(error => /Content Security Policy|worker/i.test(error))).toEqual([]);
});

test("drag and drop attaches a file", async ({ page }) => {
  await setup(page);
  const data = await page.evaluateHandle(() => {
    const transfer = new DataTransfer();
    transfer.items.add(new File(["dropped words"], "drop.txt", { type: "text/plain" }));
    return transfer;
  });
  await page.locator(".composer").dispatchEvent("dragover", { dataTransfer: data });
  await expect(page.locator(".composer.dragging")).toBeVisible();
  await page.locator(".composer").dispatchEvent("drop", { dataTransfer: data });
  await expect(page.locator(".composer .file-chip")).toContainText("drop.txt");
  await expect(page.locator(".composer.dragging")).toHaveCount(0);
});

test("draft documents stay in the chat that received them", async ({ page }) => {
  const { calls } = await setup(page);
  await picker(page).setInputFiles({ name: "origin.csv", mimeType: "text/csv", buffer: Buffer.from("Name,Quantity\nPaper,6") });
  await expect(page.locator(".composer .file-chip")).toContainText("origin.csv");
  await page.getByRole("button", { name: "New chat", exact: true }).click();
  await expect(page.locator(".composer .file-chip")).toHaveCount(0);
  await page.locator(".composer textarea").fill("Summarize the attached file.");
  await send(page);
  await expect(page.locator(".bubble.assistant .markdown")).toHaveText("Got it.");
  expect(userText(calls[0])).toBe("Summarize the attached file.");
  await page.locator(".chat-list button").filter({ hasText: "New chat" }).first().click();
  await expect(page.locator(".composer .file-chip")).toContainText("origin.csv");
});

test("reads a PDF in the browser under the page security policy", async ({ page }) => {
  const { calls, errors } = await setup(page);
  await picker(page).setInputFiles({ name: "report.pdf", mimeType: "application/pdf",
    buffer: Buffer.from(makePdf([["Quarterly report", "Revenue grew by twelve percent"]])) });
  await expect(page.locator(".composer .file-chip")).toContainText("report.pdf");
  await expect(page.locator(".composer .file-kind")).toHaveText("PDF");
  await page.locator(".composer textarea").fill("Summarize");
  await send(page);
  await expect(page.locator(".assistant .markdown")).toContainText("Got it.");
  expect(userText(calls[0])).toContain("Revenue grew by twelve percent");
  expect(errors.filter(e => /Content Security Policy|worker/i.test(e))).toEqual([]);
});

test("explains a scanned PDF with no selectable text", async ({ page }) => {
  await setup(page);
  await picker(page).setInputFiles({ name: "scan.pdf", mimeType: "application/pdf", buffer: Buffer.from(makePdf([[]])) });
  await expect(page.getByRole("alert")).toContainText("scan.pdf has no selectable text");
  await expect(page.getByRole("alert")).toContainText("scan");
  await expect(page.locator(".composer .file-chip")).toHaveCount(0);
});

test("the PDF reader loads only when a PDF is attached", async ({ page }) => {
  const loaded: string[] = [];
  page.on("request", request => {
    if (/\/assets\/pdf/.test(request.url())) loaded.push(request.url());
  });
  await setup(page);
  await picker(page).setInputFiles({ name: "a.txt", mimeType: "text/plain", buffer: Buffer.from("plain") });
  await expect(page.locator(".composer .file-chip")).toHaveCount(1);
  expect(loaded).toEqual([]);
});

test("the sent file chip survives a reload with a clear note and no file text", async ({ page }) => {
  await setup(page);
  await picker(page).setInputFiles({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("remember me") });
  await send(page);
  await expect(page.locator(".assistant .markdown")).toContainText("Got it.");
  await expect(page.locator(".bubble.user .file-chip")).toContainText("Not kept after reload");
  await page.reload();
  await expect(page.locator(".bubble.user .file-chip")).toContainText("notes.txt");
  await expect(page.locator(".bubble.user .file-chip")).toContainText("No longer available");
  const stored = await page.evaluate(() => new Promise<string>(resolve => {
    const open = indexedDB.open("venice-chat");
    open.onsuccess = () => {
      const names = Array.from(open.result.objectStoreNames);
      const request = open.result.transaction(names[0]).objectStore(names[0]).getAll();
      request.onsuccess = () => resolve(JSON.stringify(request.result));
    };
  }));
  expect(stored).toContain("notes.txt");
  expect(stored).not.toContain("remember me");
});

test.describe("Enter key on desktop", () => {
  test("adds a new line by default and Ctrl+Enter sends", async ({ page }) => {
    const { calls } = await setup(page);
    const box = page.locator(".composer textarea");
    await box.fill("line one");
    await box.press("Enter");
    await box.pressSequentially("line two");
    await expect(box).toHaveValue("line one\nline two");
    expect(calls).toHaveLength(0);
    await box.press("Control+Enter");
    await expect(page.locator(".assistant .markdown")).toContainText("Got it.");
    expect(userText(calls[0])).toBe("line one\nline two");
  });

  test("Enter sends after turning on the Settings option, and Shift+Enter still adds a line", async ({ page }) => {
    const { calls } = await setup(page);
    await page.getByRole("button", { name: "Settings", exact: true }).first().click();
    const dialog = page.getByRole("dialog", { name: "Settings", exact: true });
    const option = dialog.getByRole("checkbox", { name: "Press Enter to send on desktop" });
    await expect(option).not.toBeChecked();
    await option.check();
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect.poll(() => page.evaluate(() => localStorage.getItem("venice-chat-enter-sends"))).toBe("true");

    const box = page.locator(".composer textarea");
    await box.fill("first");
    await box.press("Shift+Enter");
    await box.pressSequentially("second");
    await expect(box).toHaveValue("first\nsecond");
    await box.press("Enter");
    await expect(page.locator(".assistant .markdown")).toContainText("Got it.");
    expect(userText(calls[0])).toBe("first\nsecond");
  });

  test("the send tooltip explains the shortcut", async ({ page }) => {
    await setup(page);
    const shortcut = await page.evaluate(() => /Mac|iPhone|iPad/i.test(navigator.platform) ? "Cmd+Enter" : "Ctrl+Enter");
    await page.getByRole("button", { name: "About Send" }).hover();
    await expect(page.getByRole("tooltip")).toContainText(shortcut);
  });
});

test.describe("Enter key on a touch screen", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 } });

  test("always adds a new line, even with the Settings option on", async ({ page }) => {
    const { calls } = await setup(page);
    await page.evaluate(() => localStorage.setItem("venice-chat-enter-sends", "true"));
    await page.reload();
    await expect(page.locator(".model-pill > button").first()).toBeEnabled();
    const box = page.locator(".composer textarea");
    await box.fill("hello");
    await box.press("Enter");
    await box.pressSequentially("again");
    await expect(box).toHaveValue("hello\nagain");
    expect(calls).toHaveLength(0);
  });
});

test("the paperclip beside Send opens the same file picker as Attach", async ({ page }) => {
  await setup(page);
  const paperclip = page.locator(".submit-pair").getByRole("button", { name: "Attach files", exact: true });
  await expect(paperclip).toBeVisible();
  await expect(paperclip).toHaveAttribute("title", "Attach files");
  await expect(page.getByRole("button", { name: "Attach", exact: true })).toBeVisible();
  const chooserPromise = page.waitForEvent("filechooser");
  await paperclip.click();
  const chooser = await chooserPromise;
  await chooser.setFiles({ name: "clip.txt", mimeType: "text/plain", buffer: Buffer.from("from paperclip") });
  await expect(page.locator(".composer .file-chip")).toContainText("clip.txt");
});
