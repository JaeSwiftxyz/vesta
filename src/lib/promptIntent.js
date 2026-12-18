// Classify the current task locally. Short follow-ups can inherit the previous topic.
export function promptIntent(text = "", history = []) {
  const previous = history.findLast((m) => m.role === "user")?.content ?? "";
  const topic = /^(and |why\b|how about|continue|yes\b|do it|fix (it|that)|what about|explain (it|that))/i.test(text)
    ? previous.slice(-2000) + "\n" + text : text;
  const code = /[`]{3}|\b(code|coding|debug\w*|refactor|compile\w*|exception|stack trace|traceback|syntax|typescript|javascript|python|rust|react|sql|api|algorithm|function|regex|powershell|git|docker|bug|error|implement|database|server|linux|html|css)\b/i.test(topic);
  const complex = topic.length > 350 || (topic.match(/\?/g)?.length ?? 0) > 1 ||
    /\b(analy[sz]\w*|reason\w*|prove|solve|calculate|derive|compare|evaluate|strategy|design|tradeoffs?|step.by.step|plan|audit|research|architecture|pros and cons|assess|investigate|detailed|in.depth|explain why)\b/i.test(topic);
  const current = /\b(latest|today|current\w*|recent\w*|news|weather|look up|search|right now|live price)\b/i.test(topic);
  const quick = !code && !complex && !current && topic.length < 100 &&
    /^(hi\b|hey\b|hello\b|thanks\b|thank you|good (morning|evening)|rewrite\b|rephrase\b|tell me a joke|how are you)/i.test(topic);
  return { quick, code, complex, current, uncensored: /\b(uncensored|unfiltered|less restrictive|without censorship)\b/i.test(text) };
}

// Default to asking Venice. Only suppress lookups for self-contained work.
export function effectiveWeb(mode, prompt) {
  if (mode !== "auto") return mode;
  const text = prompt.trim();
  const external = /https?:|www\.|\b\w+\.(?:com|org|net|io|ai|dev)\b|\b(?:18|19|20|21)\d\d\b|\b\d{1,2}[/-]\d{1,2}\b|\b(?:facts?|factual|real[- ]world|actual|true|history|historical|today|tomorrow|yesterday|now|this (?:week|month)|current\w*|latest|recent\w*|newest|modern|news|headlines?|updates?|up.to.date|events?|weather|live|prices?|pricing|costs?|rates?|market\w*|stock\w*|laws?|legal|regulations?|rules?|polic(?:y|ies)|dates?|years?|when|who|where|research|sources?|references?|citations?|cite|verify|check online|links?|urls?|web|search|look up|browse|docs?|documentation|versions?|releases?|statistics|population|election\w*|scientific|biograph\w*|financial|econom\w*|data|evidence|trends?|compare|explain|include|using real)\b/i;
  if (external.test(text)) return "auto";
  const task = text.replace(/^(?:(?:can|could|would) you |please )+/i, "");
  const translate = /^translate\s+\S/i;
  const edit = /^(?:rewrite|rephrase|proofread|edit|polish|correct)\b[^\n]*(?:[:\n"']| this | the following )\s*\S/i;
  const programming = /^(?:debug|refactor|fix|implement|optimize|write|create|code|build|format|test)\b/i.test(task) &&
    promptIntent(task).code && !/\b(?:fetch|download|scrape|find|report|about|based on|real|api)\b/i.test(task);
  const creative = /^(?:write|invent|imagine|draft|brainstorm|compose|create|give me)\b.{0,60}\b(?:poems?|fictional|fantasy|sci-fi|fairy tale|short stor(?:y|ies)|haiku|limericks?|jokes?|song lyrics|character names|story ideas|plot ideas)\b/i;
  return translate.test(task) || edit.test(task) || programming || creative.test(task) ? "off" : "auto";
}
