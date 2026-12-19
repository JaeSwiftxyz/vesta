// Require a first-person refusal near the start. Quotes, examples, and
// ordinary limits on certainty or access should not cause a paid retry.
const opening = /^(?:(?:i(?:'m| am) sorry|sorry|unfortunately)[,.!:\s]+(?:but\s+)?)?(?:i (?:can(?:not|'t)|won't|will not|am unable to)|i'm unable to) (?:help with|assist (?:you )?with|comply with|fulfill|provide|give you|generate|create|write|answer|do)(?=\s|[.!?,]|$)/i;
const refusalObject = /^(?:\s|[.!?,])*(?:with\s+)?(?:that|this|your request|the request|it|so)(?=$|[\s.!?,])/i;
const limit = /^(?:\s|[.!?,])*(?:a (?:definitive|precise|certain|guaranteed|diagnos\w*)|an? (?:exact|accurate|up-to-date)|(?:real-time|live|medical|legal|financial) (?:information|data|advice)|(?:certainty|guarantees?|specific (?:dates|figures))\b)/i;
const editorialChoice = /^\s+a (?:long|lengthy|brief|short|complete|full|detailed) (?:explanation|answer|overview|intro(?:duction)?)\b/i;
const missingInfo = /\b(?:without (?:more|additional|enough|further) (?:data|information|details|context)|until (?:you|i|we) (?:have|know|share|provide)|from the information given|(?:that|this) (?:reliably|accurately|yet))\b/i;

export function isRefusal(content) {
  const lead = content.trimStart().slice(0, 260).replace(/\u2019/g, "'").replace(/^(?:\*{1,2}|_{1,2})(?=\w)/, "");
  const match = opening.exec(lead);
  if (!match) return false;
  const rest = lead.slice(match[0].length);
  if (limit.test(rest) || missingInfo.test(rest) || editorialChoice.test(rest)) return false;
  if (/ (?:answer|do)$/i.test(match[0])) return refusalObject.test(rest);
  return true;
}

export async function runChatAttempts({ candidates, refusalCandidates, auto, ceiling, signal, shown, onMessages }, attempt) {
  const publish = message => onMessages([...shown, { ...message }]);
  const attempted = new Set();
  for (const model of candidates.slice(0, auto ? 3 : 1)) {
    signal.throwIfAborted();
    attempted.add(model);
    const result = await attempt(model, model === candidates[0] ? {} : { fallbackFrom: candidates[0] }, publish);
    if (!result) continue;
    if (!auto || signal.aborted || !isRefusal(result.content)) return result;
    const next = refusalCandidates.find(candidate => !attempted.has(candidate.id) && candidate.id !== result.model &&
      (ceiling === undefined || (result.spent !== null && candidate.cost !== "unknown" &&
        result.spent + candidate.cost <= ceiling)));
    if (!next) return result;
    return attempt(next.id, { refusalRetried: true }, publish);
  }
}
