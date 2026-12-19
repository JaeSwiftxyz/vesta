import { promptIntent } from "./promptIntent.js";
import { isUncensored } from "./modelPolicy.js";
import { validLimit, limitPrompt, estimateRequestCostUsd, estimateRequestPromptTokens, totalImageCount } from "./priceCeiling.js";

export const AUTO_MODEL_ID = "auto";
export const isAutoSentinelSafe = (models) => !models.some(m => m.id === AUTO_MODEL_ID);

// Capabilities and catalog roles are signals, not measured benchmark scores.
// Context beyond a comfortable margin earns no extra weight.
function score(model, task, deep, tokens, web) {
  const caps = model.capabilities ?? {};
  const has = trait => model.traits?.includes(trait);
  let fit = 0;
  if (task.quick && !deep && !task.uncensored) return has("fastest") ? 2 : 0;
  if (caps.supportsReasoning === true) fit += deep ? 14 : task.complex ? 9 : 3;
  if (caps.supportsReasoningEffort === true && Array.isArray(caps.reasoningEffortOptions)) {
    const high = caps.reasoningEffortOptions.some(level => ["high", "xhigh", "max"].includes(level));
    if (deep) fit += high ? 6 : 2;
    else if (task.complex || task.code) fit += high ? 3 : 1;
  }
  if (caps.optimizedForCode === true) fit += task.code ? 10 : deep ? 1 : 0;
  if (task.code && has("default_code")) fit += 6;
  if (task.uncensored && isUncensored(model)) fit += 12;
  if (web !== "off" && task.current && caps.supportsWebSearch === true) fit += 6;
  if (has("default")) fit += 3;
  if (has("highest_quality")) fit += 4;
  if ((deep || task.complex || task.code) && model.contextTokens >= Math.max(64000, tokens * 2)) fit += 2;
  return fit;
}

export function chooseAutoModel(models, request = {}) {
  const { messages = [], draftText = "", pendingImageCount = 0, web = "off", privateOnly,
    uncensoredOnly = true, needsCodeOrReasoning: deep, manualId, ceiling } = request;
  const count = request.imageCount ?? totalImageCount(messages, pendingImageCount);
  const task = promptIntent(draftText, messages);
  const tokens = estimateRequestPromptTokens(request.systemPrompt, messages, request.requestText ?? draftText,
    pendingImageCount, request.pendingFileChars);
  const blocked = (reason, estimateModelId = null) => ({
    modelId: null, candidates: [], refusalCandidates: [], estimateModelId, reason,
  });
  const generic = "Auto could not find a model that fits this request. Try changing your settings or choose a model yourself.";
  const privacy = "Auto could not find a Private model for this request. Keep Private only on and change your request, or turn it off to allow Anonymized models.";
  let pool = models.filter(m => manualId ? m.id === manualId :
    m.privacy === "private" || (!privateOnly && m.privacy === "anonymized"));
  const restrict = !manualId && uncensoredOnly;
  const policy = `${privateOnly ? "Private only and " : ""}Uncensored only`;
  if (ceiling !== undefined && !validLimit(ceiling)) return blocked(limitPrompt);
  if (!pool.length) return blocked(privateOnly && !manualId ? privacy : generic);
  if (restrict) {
    pool = pool.filter(isUncensored);
    if (!pool.length) return blocked(`Auto could not find an uncensored model that matches ${policy}. Change your settings or choose a model yourself.`);
  }
  if (count) {
    pool = pool.filter(m => m.supportsVision && (count === 1 || m.capabilities?.supportsMultipleImages === true));
    if (!pool.length) return blocked("No available model can read images with these settings. Remove an image or choose another model.");
  }
  if (web === "on" || (web === "auto" && task.current)) {
    pool = pool.filter(m => m.capabilities?.supportsWebSearch !== false);
    if (!pool.length) return blocked("Web search is unavailable with these settings. Turn Web off or choose another model.");
  }
  const reserve = request.maxTokens ?? (deep ? 4096 : 700);
  pool = pool.filter(m => !m.contextTokens || m.contextTokens >= tokens + reserve);
  if (!pool.length) return blocked("This conversation is too long for the available models. Start a new chat or choose a model with more room.");
  const ranked = pool.map(model => ({
    model, fit: score(model, task, deep, tokens, web),
    cost: estimateRequestCostUsd({ ...request, deep }, model)
  })).sort((a, b) => Number(a.cost === "unknown") - Number(b.cost === "unknown") ||
    b.fit - a.fit || Number(isUncensored(a.model)) - Number(isUncensored(b.model)) ||
    Number(b.model.privacy === "private") - Number(a.model.privacy === "private") ||
    a.cost - b.cost || a.model.id.localeCompare(b.model.id));
  const eligible = ranked.filter(item => ceiling == null || (item.cost !== "unknown" && item.cost <= ceiling));
  if (!eligible.length) {
    const cheapest = Math.min(...ranked.map(item => item.cost === "unknown" ? Infinity : item.cost));
    const estimateModelId = ranked.find(item => item.cost === cheapest)?.model.id ?? ranked[0].model.id;
    if (!Number.isFinite(cheapest)) return blocked("Vesta could not find a price to check your price ceiling." +
      (restrict ? ` No model matches ${policy} and your price ceiling.` : ""), estimateModelId);
    return blocked((restrict ? `No model matches ${policy} and your price ceiling. The lowest estimated cost is $` :
      "This message was not sent. Its estimated cost is $") + cheapest.toFixed(4) +
      ", above your price ceiling of $" + (ceiling < .0001 ? String(ceiling) : ceiling.toFixed(4)) + "." +
      (web !== "off" ? " This estimate includes about $0.01 for a possible web search." : ""), estimateModelId);
  }
  const candidates = eligible.map(item => item.model.id);
  const refusalCandidates = manualId ? [] : eligible.filter(item => isUncensored(item.model))
    .map(({ model, cost }) => ({ id: model.id, cost }));
  return { modelId: candidates[0], estimateModelId: candidates[0], candidates, refusalCandidates,
    reason: manualId ? "Selected model" : "Best match for this message" };
}
