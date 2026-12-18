const efforts = ["max", "xhigh", "high", "medium", "low"];

export function deepEffort(model) {
  const caps = model?.capabilities;
  if (caps?.supportsReasoningEffort !== true || !Array.isArray(caps.reasoningEffortOptions)) return;
  return efforts.find(level => caps.reasoningEffortOptions.includes(level));
}

// Only forward supported settings. The local helper uses this same builder.
export function chatRequest({ model, messages, web, effort, temperature, maxTokens, stream = true }) {
  const search = ["auto", "on", "off"].includes(web) ? web : "off";
  return {
    model, messages, stream: Boolean(stream),
    ...(stream && { stream_options: { include_usage: true } }),
    ...(Number.isFinite(temperature) && { temperature: Math.min(2, Math.max(0, temperature)) }),
    ...(Number.isInteger(maxTokens) && maxTokens > 0 && { max_completion_tokens: maxTokens }),
    ...(efforts.includes(effort) && { reasoning_effort: effort }),
    venice_parameters: {
      include_venice_system_prompt: false,
      enable_web_search: search,
      enable_web_scraping: search !== "off",
      enable_web_citations: true,
      include_search_results_in_stream: search !== "off",
      strip_thinking_response: false
    }
  };
}
