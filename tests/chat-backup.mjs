import { test } from "node:test";
import assert from "node:assert/strict";
import { makeBackup, readBackup } from "../src/lib/chatBackup.js";

const chat = { id: "a", title: "Hello", model: "auto", systemPrompt: "", createdAt: 1, updatedAt: 2,
  usage: { promptTokens: 1, completionTokens: 2 }, spentUsd: 0.5,
  messages: [{ id: "m", role: "user", content: "hi", createdAt: 1, images: ["data:image/png;base64,AA=="] }] };
const file = chats => JSON.stringify({ app: "vesta", version: 1, chats });

test("a backup reads back exactly", () => {
  assert.deepEqual(readBackup(makeBackup([chat])), [chat]);
});

test("empty new chats are left out of a backup", () => {
  assert.deepEqual(readBackup(makeBackup([chat, { ...chat, id: "b", messages: [] }])), [chat]);
});

test("files that are not a Vesta backup are refused", () => {
  for (const text of ["nope", "null", "{}", JSON.stringify({ app: "other", version: 1, chats: [] }),
    file([{ ...chat, title: 5 }]), file([{ ...chat, messages: [{ id: "m", role: "robot", content: "x", createdAt: 1 }] }])])
    assert.throws(() => readBackup(text), /not a Vesta chat backup/);
});

test("unsafe or wrongly typed extras are dropped", () => {
  const [read] = readBackup(file([{ ...chat, apiKey: "secret", spentUsd: "1", messages: [{ ...chat.messages[0],
    images: ["https://tracker.example/x.png", "data:image/png;base64,AA=="], sources: ["not a url", "https://venice.ai/"],
    costUsd: "free", searchFee: {} }] }]));
  assert.equal("apiKey" in read, false);
  assert.equal("spentUsd" in read, false);
  assert.deepEqual(read.messages[0], { ...chat.messages[0], sources: ["https://venice.ai/"] });
});
