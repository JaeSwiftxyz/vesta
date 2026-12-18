const VENICE_MODELS_URL = "https://api.venice.ai/api/v1/models";
const CACHE_MS = 60 * 60 * 1000;

const PREFERRED_MODELS = [
  "deepseek-v4-1-flash-1017-uncensored",
  "venice-uncensored-1-2",
  "glm-5-3-flash-uncensored",
];

let cache = null;
let pending = null;

function authorizationHeader(key) {
  return ["Bearer", key].join(" ");
}

function usdAmount(node) {
  if (node == null) return 0;
  if (typeof node === "number") return Number.isFinite(node) ? node : 0;
  if (typeof node === "object") {
    const n = Number(node.usd);
    return Number.isFinite(n) ? n : 0;
  }
  const n = Number(node);
  return Number.isFinite(n) ? n : 0;
}

function isTextModel(model) {
  const type = String(model?.type || model?.model_spec?.type || "").toLowerCase();
  if (
    type.includes("image") ||
    type.includes("audio") ||
    type.includes("embedding") ||
    type.includes("tts") ||
    type.includes("asr") ||
    type.includes("video")
  ) {
    return false;
  }
  const id = String(model?.id || "").toLowerCase();
  if (
    id.includes("embed") ||
    id.includes("tts") ||
    id.includes("whisper") ||
    id.includes("image") ||
    id.includes("flux") ||
    id.includes("sdxl")
  ) {
    return false;
  }
  return Boolean(model?.id);
}

function supportsVision(model) {
  const caps = model?.model_spec?.capabilities || model?.capabilities || {};
  return Boolean(
    caps.supportsVision ||
      caps.vision ||
      caps.supports_vision ||
      model?.supports_vision ||
      model?.supportsVision
  );
}

function isUncensored(model) {
  const traits = model?.model_spec?.traits;
  const traitText = Array.isArray(traits) ? traits.join(" ") : String(traits || "");
  const blob = `${model?.id || ""} ${model?.model_spec?.name || ""} ${model?.name || ""} ${traitText}`.toLowerCase();
  return blob.includes("uncensored") || blob.includes("abliterated");
}

// Venice documents model_spec.privacy as "private" or "anonymized". Keep the
// raw value rather than guessing; unknown or missing values are treated as
// "unknown" so callers never silently assume a model is private.
function extractPrivacy(model) {
  const raw = model?.model_spec?.privacy;
  return raw === "private" || raw === "anonymized" ? raw : "unknown";
}

// Keep Venice's own capability booleans as-is (supportsVision,
// supportsReasoning, optimizedForCode, supportsMultipleImages,
// supportsFunctionCalling, supportsWebSearch, supportsE2EE,
// supportsTeeAttestation, and any others Venice adds). Nothing here invents
// a capability Venice did not report.
function extractCapabilities(model) {
  const caps = model?.model_spec?.capabilities;
  if (!caps || typeof caps !== "object") return {};
  const out = {};
  for (const [key, value] of Object.entries(caps)) {
    if (typeof value === "boolean" || typeof value === "string") out[key] = value;
  }
  return out;
}

// Traits are kept for reference/display only (Venice's documented examples
// are role labels like "default" or "fastest"), never used to decide Auto
// routing eligibility since there is no documented, stable trait taxonomy.
function extractTraits(model) {
  const traits = model?.model_spec?.traits;
  return Array.isArray(traits) ? traits.filter((t) => typeof t === "string") : [];
}

function extractPricing(model) {
  const pricing = model?.model_spec?.pricing || {};
  const extended = pricing?.extended;
  const threshold = Number(extended?.context_token_threshold);
  const extendedRates =
    Number.isFinite(threshold) && threshold > 0
      ? {
          contextTokenThreshold: threshold,
          inputPerMillionUsd: usdAmount(extended?.input),
          outputPerMillionUsd: usdAmount(extended?.output),
        }
      : null;

  return {
    inputPerMillionUsd: usdAmount(pricing.input),
    outputPerMillionUsd: usdAmount(pricing.output),
    extended: extendedRates,
  };
}

export function normalizeModelList(list) {
  const textModels = (Array.isArray(list) ? list : []).filter(isTextModel).map((model) => {
    const context = Number(model?.model_spec?.availableContextTokens ?? model?.context_length);
    return {
      id: model.id,
      name: model?.model_spec?.name || model?.name || model.id,
      supportsVision: supportsVision(model),
      uncensored: isUncensored(model),
      contextTokens: Number.isFinite(context) && context > 0 ? context : 0,
      pricing: extractPricing(model),
      privacy: extractPrivacy(model),
      capabilities: extractCapabilities(model),
      traits: extractTraits(model),
    };
  });

  const pinned = textModels.filter((model) => model.uncensored).sort((a, b) => a.id.localeCompare(b.id));
  const rest = textModels.filter((model) => !model.uncensored).sort((a, b) => a.id.localeCompare(b.id));
  const models = [...pinned, ...rest];
  const defaultModel =
    PREFERRED_MODELS.find((id) => models.some((model) => model.id === id)) ||
    pinned[0]?.id ||
    models[0]?.id ||
    "";

  return { defaultModel, models };
}

async function fetchTextModels(key) {
  const response = await fetch(VENICE_MODELS_URL, {
    headers: { Authorization: authorizationHeader(key) },
  });
  const text = await response.text();
  if (!response.ok) {
    const error = new Error("Venice model list failed");
    error.status = response.status;
    error.bodyText = text;
    throw error;
  }
  const data = JSON.parse(text);
  const list = Array.isArray(data?.data) ? data.data : Array.isArray(data) ? data : [];
  return normalizeModelList(list);
}

export function getTextModels(key) {
  if (cache && Date.now() - cache.at < CACHE_MS) return Promise.resolve(cache.body);
  if (!pending) {
    pending = fetchTextModels(key)
      .then((body) => {
        cache = { at: Date.now(), body };
        return body;
      })
      .finally(() => {
        pending = null;
      });
  }
  return pending;
}
