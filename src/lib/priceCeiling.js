// Pure helpers for Vesta's optional price ceiling (Phase 1, text only). No
// network calls. Plain JS so these can be unit tested directly with Node,
// matching the server/veniceModels.js pattern used elsewhere in this repo.

// A conservative stand-in for how long a reply might be when the user has
// not set their own Max tokens in Advanced. This only affects the price
// ceiling estimate; it is never sent to Venice and never changes what the
// model actually does (Phase 1 explicitly does not inject max_completion_tokens
// on the user's behalf).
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
export function estimateRequestPromptTokens(systemPrompt, messages, draftText, pendingImageCount) {
  const historyText = (Array.isArray(messages) ? messages : []).map((message) => message?.content || "").join("\n");
  const textTokens = roughTextTokens([systemPrompt || "", historyText, draftText || ""].join("\n"));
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
  const hasInputRate = Number.isFinite(pricing?.inputPerMillionUsd) && pricing.inputPerMillionUsd > 0;
  const hasOutputRate = Number.isFinite(pricing?.outputPerMillionUsd) && pricing.outputPerMillionUsd > 0;
  if (!pricing || (!hasInputRate && !hasOutputRate)) return "unknown";

  const promptTokens = estimateRequestPromptTokens(
    request?.systemPrompt,
    request?.messages,
    request?.draftText,
    request?.pendingImageCount
  );
  const requestedMax = Number(request?.maxTokens);
  const completionTokens =
    Number.isInteger(requestedMax) && requestedMax > 0 ? requestedMax : DEFAULT_COMPLETION_TOKENS_ESTIMATE;

  const extended = pricing.extended;
  const useExtended = Boolean(extended && promptTokens > extended.contextTokenThreshold);
  const inputRate = useExtended ? extended.inputPerMillionUsd : pricing.inputPerMillionUsd;
  const outputRate = useExtended ? extended.outputPerMillionUsd : pricing.outputPerMillionUsd;

  return (promptTokens / 1_000_000) * (inputRate || 0) + (completionTokens / 1_000_000) * (outputRate || 0);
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
