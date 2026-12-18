import { PlanError, isPlanError } from "./planErrors.js";

// Hold incomplete delimiters across chunks. Preserve literal examples in Markdown code.
export function splitThinking(answer, thought) {
  let pending = "", thinking = false, fence = "";
  return function feed(text, end = false) {
    pending += text;
    while (pending) {
      const run = pending.match(/^(?:\x60+|~{3,})/);
      if (!end && /^~{1,2}$/.test(pending)) return;
      if (!thinking && run) {
        if (!end && run[0].length === pending.length) return;
        if (!fence) fence = run[0];
        else if (run[0][0] === fence[0] && run[0].length >= fence.length) fence = "";
        answer(run[0]);
        pending = pending.slice(run[0].length);
        continue;
      }
      if (!fence && pending.startsWith("<")) {
        const tag = pending.match(/^<(\/?)think\s*>/i);
        if (tag) {
          thinking = !tag[1];
          pending = pending.slice(tag[0].length);
          continue;
        }
        if (!end && ["<think>", "</think>"].some(t => t.startsWith(pending.toLowerCase()))) return;
        if (!end && /^<\/?think\s*$/i.test(pending)) return;
      }
      const part = pending.match(/^[^<\x60~]+/)?.[0] ?? pending[0];
      (thinking ? thought : answer)(part);
      pending = pending.slice(part.length);
    }
  };
}

export async function readStream(body, update) {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "", done = false, finished = false;
  const state = { content: "", reasoning: "", sources: [] };
  const sources = new Set();
  let numbered = [];
  const feed = splitThinking(part => state.content += part, part => state.reasoning += part);
  function sourceUrl(item) {
    const raw = typeof item === "string" ? item : item?.url ?? item?.url_citation?.url;
    if (typeof raw !== "string" || !/^https?:\/\//i.test(raw)) return "";
    try {
      const url = new URL(raw);
      if (!url.username && !url.password) return url.href;
    } catch { /* Skip malformed sources. */ }
    return "";
  }
  function collect(list, indexed = false) {
    if (!Array.isArray(list) || !list.length) return;
    const urls = list.map(sourceUrl);
    if (indexed && !numbered.length) {
      // Keep Venice's positions even if a preceding link is unsafe or repeated.
      numbered = urls.map((url, i) => urls.indexOf(url) === i ? url : "");
      while (numbered.length && !numbered.at(-1)) numbered.pop();
    }
    for (const url of urls) if (url) sources.add(url);
    state.sources = numbered.concat([...sources].filter(url => !numbered.includes(url)));
  }
  function line(raw) {
    if (!raw.startsWith("data:")) return;
    const data = raw.slice(5).trim();
    if (!data) return;
    if (data === "[DONE]") { done = true; return; }
    let chunk;
    try { chunk = JSON.parse(data); }
    catch { throw new Error("The reply was interrupted. You can try again."); }
    if (isPlanError(chunk)) throw new PlanError();
    if (!chunk || typeof chunk !== "object" || chunk.error) throw new Error("The reply was interrupted. You can try again.");
    const choice = chunk.choices?.[0];
    const delta = choice?.delta ?? choice?.message ?? {};
    if (choice?.finish_reason) finished = true;
    if (typeof chunk.model === "string" && chunk.model) state.model ??= chunk.model;
    for (const node of [chunk, chunk.venice_parameters, delta, delta.venice_parameters, choice, choice?.venice_parameters]) {
      if (!node) continue;
      collect(node.web_search_citations, true);
      collect(node.citations);
      collect(node.annotations);
      collect(node.search_results);
      collect(node.web_search_results);
      if (node.web_search_citations?.length || node.search_results?.length || node.web_search_results?.length || node.web_search_used === true)
        state.searches ??= 1;
      if (node.web_search_used === false) state.searches ??= 0;
    }
    const usage = chunk.usage;
    const searches = usage?.web_search_requests ?? usage?.server_tool_use?.web_search_requests;
    if (Number.isSafeInteger(searches) && searches >= 0) state.searches = searches;
    const prompt = usage?.prompt_tokens ?? usage?.promptTokens;
    const completion = usage?.completion_tokens ?? usage?.completionTokens;
    if ([prompt, completion].every(n => Number.isSafeInteger(n) && n >= 0))
      state.usage = { promptTokens: prompt, completionTokens: completion };
    const thought = delta.reasoning_content || delta.reasoning;
    if (typeof thought === "string") state.reasoning += thought;
    if (typeof delta.content === "string") feed(delta.content);
  }
  try {
    while (!done) {
      const part = await reader.read();
      buffer += decoder.decode(part.value, { stream: !part.done });
      const lines = buffer.split(/\r?\n/);
      buffer = part.done ? "" : lines.pop();
      for (const raw of lines) {
        line(raw);
        update(state);
        if (done) break;
      }
      if (part.done) break;
    }
    feed("", true);
    update(state);
    if (!done && !finished) throw new Error("The reply was interrupted. You can try again.");
    return state;
  } finally {
    reader.releaseLock();
  }
}
