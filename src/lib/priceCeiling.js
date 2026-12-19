import { SEARCH_USD, usableRates } from "./searchCost.js";

const DEFAULT_COMPLETION_TOKENS_ESTIMATE = 700;

// Same rough token estimate used elsewhere in Vesta (about 4 characters per
// token, plus a flat per-image allowance), kept local to this file so it
// has no dependency on TypeScript sources and can run under plain Node.
function roughTextTokens(text) {
  return Math.ceil(String(text || "").length / 4);
}

const TOKENS_PER_IMAGE = 1600;

/**
 * Total image count across the saved conversation plus any pending
 * attachment that has not been sent yet. Venice only keeps images from
 * earlier turns for models with capabilities.supportsMultipleImages, so
 * Auto routing (see autoRouter.js) and the price ceiling both want this
 * "whole conversation" count, not just the newest message's images.
 */
export function totalImageCount(messages, pendingImageCount) {
  const inHistory = (Array.isArray(messages) ? messages : []).reduce(
    (count, message) => count + (Array.isArray(message?.images) ? message.images.length : 0),
    0
  );
  return inHistory + Math.max(0, Number(pendingImageCount) || 0);
}

/**
 * Estimated prompt tokens for the request about to be sent: the system
 * prompt, the saved conversation, the not-yet-sent draft text, and any
 * pending attachment images.
 */
export function estimateRequestPromptTokens(systemPrompt, messages, draftText, pendingImageCount, pendingFileChars = 0) {
  const historyText = (Array.isArray(messages) ? messages : []).map((message) => message?.content || "");
  const textTokens = roughTextTokens([systemPrompt, ...historyText, draftText].filter(Boolean).join("\n")) +
    Math.ceil(Math.max(0, Number(pendingFileChars) || 0) / 4);
  return textTokens + totalImageCount(messages, pendingImageCount) * TOKENS_PER_IMAGE;
}

/**
 * Estimated cost in USD for the request about to be sent, using the given
 * model's current rates. Returns "unknown" (the literal string) when the
 * model has no usable pricing, so callers never silently treat an unknown
 * price as zero or free.
 *
 * @param {{ systemPrompt: string, messages: Array, draftText: string, pendingImageCount: number, maxTokens: number | null }} request
 * @param {import("../types").VeniceModel | null} model
 * @returns {number | "unknown"}
 */
export function estimateRequestCostUsd(request, model) {
  const pricing = model?.pricing;
  if (!pricing) return "unknown";

  const promptTokens = estimateRequestPromptTokens(
    request?.systemPrompt,
    request?.messages,
    request?.requestText ?? request?.draftText,
    request?.pendingImageCount,
    request?.pendingFileChars
  );
  const requestedMax = Number(request?.maxTokens);
  const completionTokens =
    Number.isInteger(requestedMax) && requestedMax > 0 ? requestedMax : request.deep ? 4096 : DEFAULT_COMPLETION_TOKENS_ESTIMATE;

  const rates = ratesForInput(pricing, promptTokens);
  if (!usableRates(rates)) return "unknown";
  const search = request.web && request.web !== "off" ? SEARCH_USD : 0;
  return search + (promptTokens * rates.inputPerMillionUsd + completionTokens * rates.outputPerMillionUsd) / 1_000_000;
}

function ratesForInput(pricing, tokens) {
  const extended = pricing?.extended;
  return extended && tokens > extended.contextTokenThreshold ? extended : pricing;
}

export function estimateInputCostUsd(tokens, pricing) {
  const rate = ratesForInput(pricing, tokens)?.inputPerMillionUsd;
  return Number.isFinite(rate) && rate >= 0 ? tokens * rate / 1_000_000 : null;
}

export function formatInputEstimate(cost) {
  if (cost == null) return "Input price unavailable";
  if (cost > 0 && cost < 0.0001) return "<$0.0001 est. input";
  const digits = cost >= 0.001 ? 3 : 4;
  return `~$${cost.toFixed(digits)} est. input`;
}

export function ceilingWarning(cost, ceiling) {
  if (typeof cost !== "number" || !validLimit(ceiling)) return null;
  if (cost > ceiling) return "Over the price ceiling.";
  if (cost >= ceiling * 0.8) return "Near the price ceiling.";
  return null;
}

/**
 * Compares an estimate (or "unknown") against the ceiling and returns a
 * plain verdict. Phase 1 only estimates and blocks; it never changes what
 * is sent to Venice.
 *
 * @param {number | "unknown"} estimateOrUnknown
 * @param {number} ceilingUsd
 * @returns {import("../types").CeilingVerdict}
 */
export function ceilingVerdict(estimateOrUnknown, ceilingUsd) {
  if (estimateOrUnknown === "unknown") return { ok: false, kind: "unknown-pricing" };
  if (estimateOrUnknown > ceilingUsd) {
    return { ok: false, kind: "over-ceiling", estimatedUsd: estimateOrUnknown, ceilingUsd };
  }
  return { ok: true };
}

export const limitPrompt = "Enter a dollar limit greater than $0, or turn Price ceiling off.";
export const validLimit = value => Number.isFinite(value) && value > 0;
export const enabledLimit = value => validLimit(value) ? value : 0.05;
