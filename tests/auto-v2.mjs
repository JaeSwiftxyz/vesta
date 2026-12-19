import { enabledLimit } from "../src/lib/priceCeiling.js";
import { test } from "node:test";
import assert from "node:assert/strict";
import { chooseAutoModel } from "../src/lib/autoRouter.js";
import { normalizeModelList } from "../server/veniceModels.js";
import { deepEffort, chatRequest } from "../src/lib/chatRequest.js";
import { searchCost } from "../src/lib/searchCost.js";
import { isPlanError } from "../src/lib/planErrors.js";

const { models } = normalizeModelList([
  { id: "fast", model_spec: { privacy: "private", uncensored: true, traits: ["fastest"], pricing: { input: 1, output: 1 } } },
  { id: "expert", model_spec: { privacy: "anonymized", uncensored: true, pricing: { input: 5, output: 10 },
    capabilities: { supportsReasoning: true, supportsReasoningEffort: true, reasoningEffortOptions: ["low", "high"] } } },
  { id: "dev", model_spec: { privacy: "private", uncensored: true, pricing: { input: 2, output: 4 },
    capabilities: { optimizedForCode: true }, traits: ["default_code"] } },
]);
const pick = (draftText, options) => chooseAutoModel(models, { draftText, ...options });
for (const [text, expected] of [
  ["Hello there", "fast"], ["Compare two strategies", "expert"], ["Solve x + 3 = 9", "expert"],
  ["Debug SQL", "dev"], ["Fix this Python error", "dev"], ["Explain why a rainbow forms", "expert"],
]) test("Task fit for " + text, () => assert.equal(pick(text).modelId, expected));

test("Deep overrides casual preference and only sends supported effort", () => {
  assert.equal(pick("Hi", { needsCodeOrReasoning: true }).modelId, "expert");
  assert.equal(deepEffort(models.find(m => m.id === "expert")), "high");
  assert.equal(deepEffort(models.find(m => m.id === "dev")), undefined);
});
test("Private only applies to every fallback", () => {
  assert.deepEqual(pick("Solve this", { privateOnly: true }).candidates.sort(), ["dev", "fast"]);
});
test("Unknown privacy stays out", () => {
  assert.equal(chooseAutoModel([{ ...models[0], privacy: "unknown" }]).modelId, null);
});
test("Account for search in every candidate estimate", () => {
  assert.deepEqual(pick("Solve this", { ceiling: .012, web: "auto" }).candidates, ["fast"]);
  assert.equal(pick("Solve this", { ceiling: .012, web: "off" }).modelId, "expert");
});
test("Long conversation excludes models without room", () => {
  assert.equal(chooseAutoModel([{ ...models[0], contextTokens: 1000 }], { draftText: "a".repeat(5000) }).modelId, null);
});
test("Missing output rate is never assumed free", () => {
  const { models } = normalizeModelList([{ id: "partial", model_spec: { privacy: "private", uncensored: true, pricing: { input: 1 } } }]);
  assert.equal(chooseAutoModel(models, { ceiling: 1 }).modelId, null);
});
test("Explicit restriction only", () => {
  assert.equal(isPlanError({ error: { code: "PRO_ONLY_MODEL" } }), true);
  assert.equal(isPlanError({ status: 401 }), false);
});
for (const web of ["auto", "on", "off"]) test("Venice web settings " + web, () => {
  const payload = chatRequest({ web, model: "dev", messages: [] });
  assert.equal(payload.venice_parameters.enable_web_search, web);
  assert.equal(payload.venice_parameters.enable_web_scraping, web !== "off");
  assert.equal(payload.venice_parameters.enable_web_citations, true);
  assert.equal(payload.venice_parameters.include_search_results_in_stream, web !== "off");
  assert.equal(payload.temperature, undefined);
  assert.equal(payload.max_completion_tokens, undefined);
});
test("Unconfirmed fee stays uncertain", () => {
  assert.equal(searchCost("auto").searchUncertain, true);
  assert.equal(searchCost("off").searchUncertain, false);
  assert.equal(searchCost("on", 2).searchFee, .02);
});

test("Fresh information prefers web support and skips incompatible models", () => {
  const [first, second] = models;
  const options = [{ ...first, capabilities: { supportsWebSearch: false } },
    { ...second, capabilities: { supportsWebSearch: true } }];
  assert.deepEqual(chooseAutoModel(options, { draftText: "Today's news", web: "auto" }).candidates, [second.id]);
});
test("Follow-ups inherit the current task", () => {
  assert.equal(pick("Fix it", { messages: [{ role: "user", content: "Debug Python" }] }).modelId, "dev");
});
test("Image history still requires a multi-image model", () => {
  assert.equal(pick("And this?", { messages: [{ role: "user", images: ["image"] }], pendingImageCount: 1 }).modelId, null);
});
test("Extended pricing applies to the whole prompt", () => {
  const pricing = { ...models[0].pricing, extended: { contextTokenThreshold: 200, inputPerMillionUsd: 10, outputPerMillionUsd: 20 } };
  assert.equal(chooseAutoModel([{ ...models[0], pricing }], { draftText: "a".repeat(1000), ceiling: .005 }).modelId, null);
});

test("Normal prompts use quality first and favor standard models on ties", () => {
  const standard = { ...models[0], id: "standard", uncensored: false };
  const alternative = { ...standard, id: "alternative", uncensored: true };
  const options = { draftText: "Compare two strategies", uncensoredOnly: false };
  assert.equal(chooseAutoModel([alternative, standard], options).modelId, "standard");
  alternative.capabilities = { supportsReasoning: true };
  assert.equal(chooseAutoModel([alternative, standard], options).modelId, "alternative");
});
test("Default a missing limit on enable and preserve valid preferences", () => {
  for (const value of ["", 0, -1, NaN, Infinity]) assert.equal(enabledLimit(value), .05);
  assert.equal(enabledLimit(.002), .002);
});
test("Clearing a limit blocks Auto and manual sends with actionable validation", () => {
  for (const manualId of [undefined, "fast"]) {
    const route = pick("Hi", { ceiling: 0, manualId });
    assert.equal(route.modelId, null);
    assert.equal(route.reason, "Enter a dollar limit greater than $0, or turn Price ceiling off.");
  }
});
test("Private only never relaxes when no private model can perform the task", () => {
  const vision = { ...models[0], privacy: "anonymized", supportsVision: true };
  assert.equal(chooseAutoModel([...models, vision], { imageCount: 1, privateOnly: true }).modelId, null);
});
test("Missing prices are distinct from a zero input rate", () => {
  const { models } = normalizeModelList([
    { id: "missing", model_spec: { pricing: { output: 1 } } },
    { id: "free-input", model_spec: { pricing: { input: 0, output: 1 } } },
  ]);
  assert.equal(models.find(m => m.id === "missing").pricing.inputPerMillionUsd, null);
  assert.equal(models.find(m => m.id === "free-input").pricing.inputPerMillionUsd, 0);
});

import { effectiveWeb } from "../src/lib/promptIntent.js";
import { followUps } from "../src/lib/followUps.js";

test("Web Auto skips self-contained work only", () => {
  for (const prompt of ["Write a Python function to sort a list", "Debug this JavaScript error",
    "Rewrite this: Good morning", "Translate to French: How are you?", "Translate hello to Spanish", "Brainstorm fantasy character names",
    "Write a short story about a cat"]) {
    assert.equal(effectiveWeb("auto", prompt), "off", prompt);
    assert.equal(effectiveWeb("on", prompt), "on");
  }
});
test("Web Auto keeps facts, links, research, dates and ambiguous questions eligible", () => {
  for (const prompt of ["Who built the bridge?", "Research battery storage", "Write a poem about today's news",
    "Translate this: 2025 tax law", "Write Python code for current prices", "Rewrite https://docs.venice.ai/",
    "What year was it?", "Explain React", "Compare two approaches", "What happened on 12/18?"]) {
    assert.equal(effectiveWeb("auto", prompt), "auto", prompt);
    assert.equal(effectiveWeb("off", prompt), "off");
  }
});
test("Local suggestions require substantive content and leave Markdown untouched", () => {
  const answer = "## Overview\n" + "Consider the following steps carefully. ".repeat(5);
  assert.equal(followUps(answer).length, 2);
  assert.deepEqual(followUps("Hi!"), []);
  assert.deepEqual(followUps("Yes.\n\nNo."), []);
  assert.deepEqual(followUps("One line ".repeat(80)), []);
  assert.equal(followUps(answer, true).length, 2);
  assert.equal(followUps(answer + "\nPros and cons").length, 3);
  assert.equal(answer, "## Overview\n" + "Consider the following steps carefully. ".repeat(5));
});
