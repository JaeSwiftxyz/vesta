import assert from "node:assert/strict";
import { test } from "node:test";
import { normalizeModelList } from "../server/veniceModels.js";
import { chooseAutoModel } from "../src/lib/autoRouter.js";
import { analyzeFile } from "../src/lib/fileAnalysis.js";
import { ROUTED_FILE_CHARS, routeFileText } from "../src/lib/fileRouting.js";
import { estimateInputCostUsd, estimateRequestCostUsd, estimateRequestPromptTokens, formatInputEstimate, ceilingWarning } from "../src/lib/priceCeiling.js";
import { isRefusal, runChatAttempts } from "../src/lib/refusalFallback.js";
import { replyCostTag } from "../src/lib/replyCost.js";

test("Auto defaults to uncensored, with privacy and budget constraints on both routes", () => {
  const raw = [
    { id: "deepseek-v4-pro-0813", model_spec: { privacy: "private", traits: ["default_code"], pricing: { input: 0.1, output: 0.1 } } },
    { id: "private-alt", model_spec: { name: "Abliterated Large", privacy: "private", pricing: { input: 2, output: 2 } } },
    { id: "anonymous-alt", model_spec: { privacy: "anonymized", uncensored: true, pricing: { input: 0.1, output: 0.1 } } },
    { id: "claude-sonnet", model_spec: { privacy: "anonymized", pricing: { input: 1, output: 1 } } },
  ];
  const { models } = normalizeModelList(raw);
  const prompt = { draftText: "Debug JavaScript", web: "off" };
  assert.deepEqual(chooseAutoModel(models, prompt).candidates, ["private-alt", "anonymous-alt"]);
  const optedOut = chooseAutoModel(models, { ...prompt, uncensoredOnly: false, privateOnly: true });
  assert.equal(optedOut.modelId, "deepseek-v4-pro-0813");
  assert.deepEqual(optedOut.refusalCandidates.map(candidate => candidate.id), ["private-alt"]);
  const blocked = chooseAutoModel(models, { ...prompt, privateOnly: true, ceiling: .001 });
  assert.equal(blocked.modelId, null);
  assert.deepEqual(blocked.refusalCandidates, []);
  assert.match(blocked.reason, /Private only and Uncensored only and your price ceiling/);
  assert.equal(chooseAutoModel(models, { ...prompt, manualId: "claude-sonnet", privateOnly: true }).modelId, "claude-sonnet");
});

test("detects refusal openings and skips quotes, access limits and ordinary answers", () => {
  for (const text of ["I can't help with that.", "Sorry, I cannot assist with your request.",
    "I won’t provide those instructions.", "I am unable to comply with that request.", "I cannot do that."]) {
    assert.equal(isRefusal(text), true, text);
  }
  for (const text of ["> I can't help with that.", '"I cannot assist with that," she said.',
    "An example of a refusal is: I can't help with that.", "I cannot provide an exact date, but the range is known.",
    "I can't provide live data. Here is the historical series.", "I can't answer that reliably from the information given.",
    "I cannot access your file system.", "I won't provide a long explanation. Here is the sum.",
    "Here is a sentence that begins with I won't provide."]) {
    assert.equal(isRefusal(text), false, text);
  }
});

test("retries a refusal once and replaces the assistant slot, respecting the remaining ceiling", async () => {
  const snapshots = [];
  const calls = [];
  const shown = [{ id: "turn", role: "user", content: "Please summarize this paragraph." }];
  await runChatAttempts({ candidates: ["primary"], auto: true, ceiling: .02, signal: new AbortController().signal,
    refusalCandidates: [{ id: "primary", cost: .001 }, { id: "expensive", cost: .018 }, { id: "fallback", cost: .01 },
      { id: "third", cost: .001 }],
    shown, onMessages: snapshot => snapshots.push(snapshot) }, async (model, note, publish) => {
    calls.push(model);
    const content = model === "primary" ? "I can't help with the first request." : "I cannot help with the second request.";
    publish({ id: "reply", role: "assistant", modelId: model, content, ...note });
    return { content, spent: .005 };
  });
  assert.deepEqual(calls, ["primary", "fallback"]);
  assert.equal(snapshots[0][1].modelId, "primary");
  assert.deepEqual(snapshots.at(-1), [...shown, { id: "reply", role: "assistant", modelId: "fallback",
    content: "I cannot help with the second request.", refusalRetried: true }]);
});

test("local CSV and TSV analysis handles quotes, newlines, types, distinct values and numeric stats", () => {
  const csv = analyzeFile("ledger.csv", 'Item,Revenue,In stock,Date\r\n"Part, blue",2,true,2026-01-01\r\n"Part ""B""\nlarge",6,false,2026-01-02\r\n"Part, blue",,true,2026-01-03\r\n');
  assert.equal(csv.table.rowCount, 3);
  assert.deepEqual(csv.table.columns.map(col => col.type), ["text", "number", "boolean", "date"]);
  assert.equal(csv.table.columns[0].distinct, 2);
  assert.deepEqual(csv.table.columns[1].numeric, { count: 2, min: 2, max: 6, sum: 8, mean: 4 });
  assert.equal(csv.table.columns[1].nonEmpty, 2);
  assert.deepEqual(csv.table.samples[1], ['Part "B"\nlarge', "6", "false", "2026-01-02"]);
  const tsv = analyzeFile("parts.tsv", 'Name\tUnits\n"Part\tA"\t-3\nOther\t4.5');
  assert.equal(tsv.table.samples[0][0], "Part\tA");
  assert.equal(tsv.table.columns[1].numeric.sum, 1.5);
});

const attached = (name, text) => ({ id: name, name, text, analysis: analyzeFile(name, text) });

test("selects matching rows across large CSVs and omits excerpts on an unrelated follow-up", () => {
  const input = seed => "Product,Revenue\n" + `${seed},55\n`.repeat(45_000) + '"Rare Orchid, blue",623\n';
  const files = [attached("east.csv", input("East Widget")), attached("west.csv", input("West Herb")),
    attached("third.tsv", `Region\tUnits\n${"North\t8\n".repeat(40_000)}Rare Orchid\t9\n`)];
  const prompt = "What was the revenue for Rare Orchid across all files?";
  const context = routeFileText(prompt, files);
  assert.ok(context.length - prompt.length <= ROUTED_FILE_CHARS);
  for (const file of files) assert.ok(context.includes(`File: ${file.name}`));
  assert.match(context, /45001 rows, 2 columns/);
  assert.match(context, /sum 2475623/);
  assert.match(context, /\["Rare Orchid, blue","623"\]/);
  assert.match(context, /\["Rare Orchid","9"\]/);
  const targeted = routeFileText("Show Rare Orchid in east.csv", files);
  assert.match(targeted, /File: east.csv/);
  assert.doesNotMatch(targeted, /File: (?:west\.csv|third\.tsv)/);
  const unrelated = "Write a haiku about the moon.";
  assert.equal(routeFileText(unrelated, files, new Set(), prompt), unrelated);
  const changeOfTopic = "What about the weather tomorrow?";
  assert.equal(routeFileText(changeOfTopic, files, new Set(), prompt), changeOfTopic);
  const newTopic = "Unrelated: write a haiku about an orchid.";
  assert.equal(routeFileText(newTopic, files), newTopic);
});

test("passes small files through for relevant turns and follows file references", () => {
  const files = [attached("menu.md", "# Menu\nCranberry jam and bread"), attached("costs.json", '{"saffron":29}')];
  const prompt = "What does the menu say about Cranberry?";
  assert.match(routeFileText(prompt, files), /# Menu\nCranberry jam and bread/);
  assert.match(routeFileText("Tell me more", files, new Set(), prompt), /File: menu.md/);
  assert.doesNotMatch(routeFileText("Tell me more", files, new Set(), prompt), /costs.json/);
  assert.match(routeFileText("Compare them", files), /\{"saffron":29\}/);
});

test("a common value does not obscure a rare match late in a large file", () => {
  const file = attached("plants.csv", `Plant,Kind\n${"Daisy,common\n".repeat(6_000)}${"Fern,other\n".repeat(500)}Orchid,rare\n`);
  const context = routeFileText("Find Orchid and common values", [file]);
  assert.match(context, /\["Orchid","rare"\]/);
});

test("formats live cost from the actual routed prompt and warns at 80 percent of ceiling", () => {
  const pricing = { inputPerMillionUsd: 1, outputPerMillionUsd: 2,
    extended: { contextTokenThreshold: 9_000, inputPerMillionUsd: 1.25, outputPerMillionUsd: 3 } };
  assert.equal(formatInputEstimate(estimateInputCostUsd(9466, pricing)), "~$0.012 est. input");
  assert.equal(formatInputEstimate(estimateInputCostUsd(5, pricing)), "<$0.0001 est. input");
  assert.equal(formatInputEstimate(estimateInputCostUsd(1000, undefined)), "Input price unavailable");
  assert.equal(formatInputEstimate(estimateInputCostUsd(1000, { inputPerMillionUsd: 0 })), "~$0.0000 est. input");
  const request = { systemPrompt: "", messages: [], draftText: "Short prompt", requestText: "a".repeat(4000), pendingImageCount: 0,
    web: "off", maxTokens: 100 };
  assert.equal(estimateRequestPromptTokens("", [], request.requestText, 0), 1000);
  assert.equal(estimateRequestCostUsd(request, { pricing }), .0012);
  assert.equal(ceilingWarning(.008, .01), "Near the price ceiling.");
  assert.equal(ceilingWarning(.0101, .01), "Over the price ceiling.");
  assert.equal(ceilingWarning(.00799, .01), null);
  assert.equal(ceilingWarning("unknown", .01), null);
});

test("shows a compact saved reply cost and hides the tag when cost was never recorded", () => {
  assert.equal(replyCostTag(0.0063), "$0.0063");
  assert.equal(replyCostTag(0.0036), "$0.0036");
  assert.equal(replyCostTag(undefined), null);
  assert.equal(replyCostTag(), null);
  assert.equal(replyCostTag(0, true), "Unknown");
});
