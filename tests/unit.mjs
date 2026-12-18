// Plain Node unit tests for Vesta Auto Phase 1's pure logic. No framework,
// matching the style of tests/modes.mjs. Run with: node tests/unit.mjs
// These exercise source files directly (server/veniceModels.js,
// src/lib/autoRouter.js, src/lib/priceCeiling.js) with no network access
// and no real Venice key.

import assert from "node:assert/strict";
import { normalizeModelList } from "../server/veniceModels.js";
import { AUTO_MODEL_ID, chooseAutoModel, isAutoSentinelSafe } from "../src/lib/autoRouter.js";
import { ceilingVerdict, estimateRequestCostUsd, totalImageCount } from "../src/lib/priceCeiling.js";

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
  } catch (err) {
    console.error(`FAIL: ${name}`);
    throw err;
  }
}

// ---------------------------------------------------------------------
// normalizeModelList: metadata retention (server/veniceModels.js)
// ---------------------------------------------------------------------

test("normalizeModelList keeps privacy, capabilities and traits from model_spec", () => {
  const raw = [
    {
      id: "sample-private-vision",
      model_spec: {
        name: "Sample Private Vision",
        privacy: "private",
        traits: ["default"],
        capabilities: {
          supportsVision: true,
          supportsMultipleImages: true,
          optimizedForCode: false,
          supportsReasoning: true,
        },
        pricing: { input: { usd: 1 }, output: { usd: 2 } },
        availableContextTokens: 32000,
      },
    },
  ];
  const { models } = normalizeModelList(raw);
  const model = models.find((m) => m.id === "sample-private-vision");
  assert.ok(model, "model should be present");
  assert.equal(model.privacy, "private");
  assert.deepEqual(model.traits, ["default"]);
  assert.equal(model.capabilities.supportsVision, true);
  assert.equal(model.capabilities.supportsMultipleImages, true);
  assert.equal(model.capabilities.supportsReasoning, true);
  assert.equal(model.capabilities.optimizedForCode, false);
  assert.equal(model.supportsVision, true);
  assert.equal(model.contextTokens, 32000);
});

test("normalizeModelList marks anonymized models as anonymized, not private", () => {
  const raw = [{ id: "sample-anon", model_spec: { privacy: "anonymized", pricing: {} } }];
  const { models } = normalizeModelList(raw);
  assert.equal(models.find((m) => m.id === "sample-anon").privacy, "anonymized");
});

test("normalizeModelList never invents a privacy value when Venice omits it", () => {
  const raw = [{ id: "sample-no-privacy", model_spec: { pricing: {} } }];
  const { models } = normalizeModelList(raw);
  assert.equal(models.find((m) => m.id === "sample-no-privacy").privacy, "unknown");
});

test("normalizeModelList does not crash and returns empty capabilities/traits when model_spec is missing", () => {
  const raw = [{ id: "sample-bare" }];
  const { models } = normalizeModelList(raw);
  const model = models.find((m) => m.id === "sample-bare");
  assert.ok(model);
  assert.deepEqual(model.capabilities, {});
  assert.deepEqual(model.traits, []);
  assert.equal(model.privacy, "unknown");
});

test("normalizeModelList still filters out non-text model types", () => {
  const raw = [
    { id: "sample-image-gen", type: "image", model_spec: { privacy: "private" } },
    { id: "sample-text", model_spec: { privacy: "private" } },
  ];
  const { models } = normalizeModelList(raw);
  assert.equal(models.some((m) => m.id === "sample-image-gen"), false);
  assert.equal(models.some((m) => m.id === "sample-text"), true);
});

// ---------------------------------------------------------------------
// autoRouter.js: chooseAutoModel + isAutoSentinelSafe
// ---------------------------------------------------------------------

function model(overrides) {
  return {
    id: "model",
    name: "Model",
    supportsVision: false,
    uncensored: false,
    privacy: "private",
    capabilities: {},
    traits: [],
    pricing: { inputPerMillionUsd: 1, outputPerMillionUsd: 1 },
    ...overrides,
  };
}

test("chooseAutoModel picks the cheapest private model for plain text", () => {
  const models = [
    model({ id: "expensive", pricing: { inputPerMillionUsd: 10, outputPerMillionUsd: 10 } }),
    model({ id: "cheap", pricing: { inputPerMillionUsd: 1, outputPerMillionUsd: 1 } }),
  ];
  const route = chooseAutoModel(models, {});
  assert.equal(route.modelId, "cheap");
});

test("chooseAutoModel never selects an anonymized or unknown-privacy model by default", () => {
  const models = [
    model({ id: "anon", privacy: "anonymized", pricing: { inputPerMillionUsd: 0.1, outputPerMillionUsd: 0.1 } }),
    model({ id: "unknown-privacy", privacy: "unknown", pricing: { inputPerMillionUsd: 0.1, outputPerMillionUsd: 0.1 } }),
    model({ id: "private", privacy: "private", pricing: { inputPerMillionUsd: 5, outputPerMillionUsd: 5 } }),
  ];
  const route = chooseAutoModel(models, {});
  assert.equal(route.modelId, "private");
});

test("chooseAutoModel requires vision support when images are attached", () => {
  const models = [
    model({ id: "text-only", supportsVision: false, pricing: { inputPerMillionUsd: 0.1, outputPerMillionUsd: 0.1 } }),
    model({ id: "vision", supportsVision: true, pricing: { inputPerMillionUsd: 5, outputPerMillionUsd: 5 } }),
  ];
  const route = chooseAutoModel(models, { imageCount: 1 });
  assert.equal(route.modelId, "vision");
});

test("chooseAutoModel reports no match in plain English when no private vision model exists", () => {
  const models = [model({ id: "text-only", supportsVision: false })];
  const route = chooseAutoModel(models, { imageCount: 1 });
  assert.equal(route.modelId, null);
  assert.match(route.reason, /read images/);
  assert.doesNotMatch(route.reason, /[\u2013\u2014]/); // no en dash or em dash
});

test("chooseAutoModel prefers supportsMultipleImages when 2 or more images are present", () => {
  const models = [
    model({
      id: "single-image",
      supportsVision: true,
      capabilities: { supportsMultipleImages: false },
      pricing: { inputPerMillionUsd: 0.1, outputPerMillionUsd: 0.1 },
    }),
    model({
      id: "multi-image",
      supportsVision: true,
      capabilities: { supportsMultipleImages: true },
      pricing: { inputPerMillionUsd: 5, outputPerMillionUsd: 5 },
    }),
  ];
  const route = chooseAutoModel(models, { imageCount: 2 });
  assert.equal(route.modelId, "multi-image");
});

test("chooseAutoModel falls back to any vision model when no multi-image model exists for 2+ images", () => {
  const models = [
    model({
      id: "single-image",
      supportsVision: true,
      capabilities: { supportsMultipleImages: false },
    }),
  ];
  const route = chooseAutoModel(models, { imageCount: 3 });
  assert.equal(route.modelId, "single-image");
});

test("chooseAutoModel only uses a single image when imageCount is 1, regardless of multi-image support", () => {
  const models = [
    model({ id: "single-image", supportsVision: true, capabilities: { supportsMultipleImages: false } }),
  ];
  const route = chooseAutoModel(models, { imageCount: 1 });
  assert.equal(route.modelId, "single-image");
});

test("chooseAutoModel honors the explicit code-or-reasoning toggle using capability booleans only", () => {
  const models = [
    model({ id: "plain", pricing: { inputPerMillionUsd: 0.1, outputPerMillionUsd: 0.1 } }),
    model({ id: "coder", capabilities: { optimizedForCode: true }, pricing: { inputPerMillionUsd: 5, outputPerMillionUsd: 5 } }),
  ];
  const off = chooseAutoModel(models, { needsCodeOrReasoning: false });
  assert.equal(off.modelId, "plain");
  const on = chooseAutoModel(models, { needsCodeOrReasoning: true });
  assert.equal(on.modelId, "coder");
});

test("chooseAutoModel honors the explicit less-restrictive toggle using the uncensored flag only", () => {
  const models = [
    model({ id: "censored", pricing: { inputPerMillionUsd: 0.1, outputPerMillionUsd: 0.1 } }),
    model({ id: "uncensored", uncensored: true, pricing: { inputPerMillionUsd: 5, outputPerMillionUsd: 5 } }),
  ];
  const off = chooseAutoModel(models, { lessRestrictive: false });
  assert.equal(off.modelId, "censored");
  const on = chooseAutoModel(models, { lessRestrictive: true });
  assert.equal(on.modelId, "uncensored");
});

test("chooseAutoModel reports no match when no private model exists at all", () => {
  const route = chooseAutoModel([model({ privacy: "anonymized" })], {});
  assert.equal(route.modelId, null);
  assert.match(route.reason, /private model/);
});

test("chooseAutoModel treats traits as reference only, never as a routing filter", () => {
  // A model with an unrelated/unknown trait and no matching capability must
  // never be chosen for the code-or-reasoning toggle.
  const models = [
    model({ id: "fastest-but-not-coder", traits: ["fastest"], capabilities: {} }),
  ];
  const route = chooseAutoModel(models, { needsCodeOrReasoning: true });
  assert.equal(route.modelId, null);
});

test("isAutoSentinelSafe is false only when a real model is literally named auto", () => {
  assert.equal(isAutoSentinelSafe([model({ id: "normal-model" })]), true);
  assert.equal(isAutoSentinelSafe([model({ id: AUTO_MODEL_ID })]), false);
  assert.equal(AUTO_MODEL_ID, "auto");
});

// ---------------------------------------------------------------------
// priceCeiling.js: totalImageCount, estimateRequestCostUsd, ceilingVerdict
// ---------------------------------------------------------------------

test("totalImageCount counts images across history plus a pending attachment", () => {
  const messages = [
    { role: "user", content: "hi", images: ["a", "b"] },
    { role: "assistant", content: "ok" },
  ];
  assert.equal(totalImageCount(messages, 1), 3);
  assert.equal(totalImageCount([], 0), 0);
});

test("estimateRequestCostUsd returns a positive number for a model with known pricing", () => {
  const cost = estimateRequestCostUsd(
    {
      systemPrompt: "Be brief.",
      messages: [{ role: "user", content: "Hello there, how are you today?" }],
      draftText: "Tell me a short story.",
      pendingImageCount: 0,
      maxTokens: 200,
    },
    model({ pricing: { inputPerMillionUsd: 1, outputPerMillionUsd: 2 } })
  );
  assert.equal(typeof cost, "number");
  assert.ok(cost > 0);
});

test("estimateRequestCostUsd returns unknown when the model has no usable pricing", () => {
  const cost = estimateRequestCostUsd(
    { systemPrompt: "", messages: [], draftText: "Hi", pendingImageCount: 0, maxTokens: null },
    model({ pricing: { inputPerMillionUsd: 0, outputPerMillionUsd: 0 } })
  );
  assert.equal(cost, "unknown");
});

test("estimateRequestCostUsd returns unknown when there is no model at all", () => {
  const cost = estimateRequestCostUsd(
    { systemPrompt: "", messages: [], draftText: "Hi", pendingImageCount: 0, maxTokens: null },
    null
  );
  assert.equal(cost, "unknown");
});

test("estimateRequestCostUsd uses a conservative default completion length when maxTokens is unset", () => {
  const withoutMax = estimateRequestCostUsd(
    { systemPrompt: "", messages: [], draftText: "Hi", pendingImageCount: 0, maxTokens: null },
    model({ pricing: { inputPerMillionUsd: 1, outputPerMillionUsd: 1000 } })
  );
  const withSmallMax = estimateRequestCostUsd(
    { systemPrompt: "", messages: [], draftText: "Hi", pendingImageCount: 0, maxTokens: 1 },
    model({ pricing: { inputPerMillionUsd: 1, outputPerMillionUsd: 1000 } })
  );
  assert.ok(withoutMax > withSmallMax, "an unset max should assume more output than a 1-token cap");
});

test("estimateRequestCostUsd never injects its own max_completion_tokens (pure estimate only)", () => {
  // This is a documentation-style assertion: the function returns a number,
  // it has no side channel for returning a token cap to send to Venice.
  const result = estimateRequestCostUsd(
    { systemPrompt: "", messages: [], draftText: "Hi", pendingImageCount: 0, maxTokens: null },
    model({})
  );
  assert.equal(typeof result, "number");
});

test("ceilingVerdict passes when the estimate is at or under the ceiling", () => {
  assert.deepEqual(ceilingVerdict(0.01, 0.02), { ok: true });
  assert.deepEqual(ceilingVerdict(0.02, 0.02), { ok: true });
});

test("ceilingVerdict blocks with over-ceiling details when the estimate exceeds the ceiling", () => {
  const verdict = ceilingVerdict(0.05, 0.02);
  assert.equal(verdict.ok, false);
  assert.equal(verdict.kind, "over-ceiling");
  assert.equal(verdict.estimatedUsd, 0.05);
  assert.equal(verdict.ceilingUsd, 0.02);
});

test("ceilingVerdict blocks with unknown-pricing when the estimate is unknown", () => {
  const verdict = ceilingVerdict("unknown", 0.02);
  assert.equal(verdict.ok, false);
  assert.equal(verdict.kind, "unknown-pricing");
});

console.log(`unit.mjs: ${passed} tests passed`);
