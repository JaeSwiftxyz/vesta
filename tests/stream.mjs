import { test } from "node:test";
import assert from "node:assert/strict";
import { readStream } from "../src/lib/streamParser.js";
import { PlanError } from "../src/lib/planErrors.js";

function parse(items, end = "data: [DONE]", update = () => {}) {
  const data = items.map(item => "data: " + JSON.stringify(item) + "\r\n\r\n").join("") + end;
  const body = new ReadableStream({ start(controller) {
    for (const byte of new TextEncoder().encode(data)) controller.enqueue(Uint8Array.of(byte));
    controller.close();
  } });
  return readStream(body, update);
}
const delta = fields => ({ choices: [{ delta: fields }] });
const content = text => delta({ content: text });
test("Split tags never publish a reasoning fragment", async () => {
  const result = await parse(["<th", "ink>hidden", "</th", "ink>Ready"].map(content), undefined,
    state => assert.ok(["", "Ready"].includes(state.content)));
  assert.equal(result.reasoning, "hidden");
  assert.equal(result.content, "Ready");
});
test("Unterminated thought stays separate", async () => {
  assert.equal((await parse([content("<think>draft")])).content, "");
});
test("Reasoning fields and UTF-8", async () => {
  const result = await parse([delta({ reasoning_content: "a" }), delta({ reasoning: "b" }), content("Café")]);
  assert.equal(result.reasoning, "ab");
  assert.equal(result.content, "Café");
});
test("Code remains literal", async () => {
  const snippet = "```html\n<think>demo</think>\n```";
  assert.equal((await parse([...snippet].map(content))).content, snippet);
});
test("First chunk citations, duplicates, unsafe addresses and repeated usage", async () => {
  const url = "https://docs.venice.ai/guides/tools/web-retrieval";
  const usage = { prompt_tokens: 4, completion_tokens: 6 };
  const result = await parse([{ venice_parameters: { web_search_citations: [{ url }, { url: "file:///bad" }] } },
    content("answer"), { citations: [url], usage }, { usage, model: "served" }]);
  assert.deepEqual(result.sources, [url]);
  assert.equal(result.searches, 1);
  assert.equal(result.usage.completionTokens, 6);
  assert.equal(result.model, "served");
});
test("Structured plan error in a stream", () => assert.rejects(parse([{ error: { code: "PRO_ONLY_MODEL" } }]), PlanError));
test("Malformed reply", () => assert.rejects(parse([], "data: {"), /interrupted/));
test("Truncated stream", () => assert.rejects(parse([content("start")], ""), /interrupted/));

import { inlineCitations } from "../src/lib/inlineCitations.js";

test("Inline citations preserve code, links, math and missing sources", () => {
  const urls = Array.from({ length: 7 }, (_, i) => "https://docs.venice.ai/#" + i);
  const text = value => ({ type: "text", value });
  const protectedNodes = ["code", "pre", "a"].map(tagName => ({
    type: "element", tagName, children: [text("^4^")],
  }));
  const tree = { children: [text("Answer^4^ ^7^, 2^8 x^2 x^4^3 ^9^"), ...protectedNodes] };
  inlineCitations(urls)(tree);
  const badges = tree.children.filter(node => node.tagName === "sup");
  assert.deepEqual(badges.map(n => n.children[0].properties.href), [urls[3], urls[6]]);
  assert.deepEqual(badges.map(n => n.children[0].children[0].value), ["[4]", "[7]"]);
  assert.equal(tree.children[4].value, ", 2^8 x^2 x^4^3 ^9^");
  for (const node of protectedNodes) assert.deepEqual(node.children, [text("^4^")]);
});

test("Rejected and duplicate sources never renumber a later citation", async () => {
  const url = "https://docs.venice.ai/";
  const last = url + "llms.txt";
  const result = await parse([{ venice_parameters: { web_search_citations: [url, url, "file:///bad", last] } }]);
  assert.deepEqual(result.sources, [url, "", "", last]);
});

test("Grouped references expand into individual safe badges, never inside code or math", () => {
  const urls = Array.from({ length: 7 }, (_, i) => "https://docs.venice.ai/#" + (i + 1));
  const raw = "^4^ ^4,6^ ^1, 2, 3^ ^1-3^ 2^8 x^2 ^3-1^ ^1-999999999999^";
  const text = { type: "text", value: raw };
  const code = { type: "element", tagName: "code", children: [text] };
  const tree = { children: [text, code, { type: "element", tagName: "pre", children: [code] }] };
  inlineCitations(urls)(tree);
  const links = tree.children.filter(n => n.tagName === "sup").map(n => n.children[0].properties.href);
  assert.deepEqual(links, [4, 4, 6, 1, 2, 3, 1, 2, 3].map(i => urls[i - 1]));
  assert.equal(tree.children.at(-3).value, " 2^8 x^2 ^3-1^ ^1-999999999999^");
  assert.deepEqual(code.children, [{ type: "text", value: raw }]);
});
