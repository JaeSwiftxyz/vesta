import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { addVideoSpend, allTimeUsd, emptyVideoSpend, readVideoSpend } from "../src/lib/videoSpend.js";
import { createRecords } from "../server/records.js";

const folder = async t => {
  const dir = await mkdtemp(path.join(tmpdir(), "vesta-spend-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  return dir;
};

test("A finished video updates the video total and the last video", () => {
  const one = addVideoSpend(emptyVideoSpend(), 0.45);
  assert.deepEqual(one, { totalUsd: 0.45, lastUsd: 0.45, count: 1 });
  const two = addVideoSpend(one, 1.25);
  assert.deepEqual([two.totalUsd, two.lastUsd, two.count], [1.7, 1.25, 2]);
});

test("Free videos count and unusable amounts are ignored", () => {
  assert.deepEqual(addVideoSpend(undefined, 0), { totalUsd: 0, lastUsd: 0, count: 1 });
  for (const bad of [-1, NaN, Infinity, "1", null, undefined]) {
    assert.deepEqual(addVideoSpend({ totalUsd: 2, lastUsd: 2, count: 1 }, bad), { totalUsd: 2, lastUsd: 2, count: 1 });
  }
});

test("Stored video spend is cleaned before use", () => {
  assert.deepEqual(readVideoSpend(undefined), emptyVideoSpend());
  assert.deepEqual(readVideoSpend({ totalUsd: -5, lastUsd: "x", count: 1.5 }), emptyVideoSpend());
  assert.deepEqual(readVideoSpend({ totalUsd: 3, lastUsd: 1, count: 2 }), { totalUsd: 3, lastUsd: 1, count: 2 });
});

test("ALL TIME is chat spend plus video spend", () => {
  assert.equal(allTimeUsd(1.5, emptyVideoSpend()), 1.5);
  assert.equal(allTimeUsd(1.5, addVideoSpend(undefined, 0.45)), 1.95);
  assert.equal(allTimeUsd(undefined, undefined), 0);
});

test("Video spend persists across reloads and leaves the chat total alone", async t => {
  const dir = await folder(t);
  const first = createRecords(dir);
  await first.addSpend(1.5);
  const saved = await first.addVideoSpend(0.45);
  assert.equal(saved.totalUsd, 1.5);
  assert.equal(allTimeUsd(saved.totalUsd, saved.video), 1.95);

  const reloaded = createRecords(dir);
  const read = await reloaded.readSpend();
  assert.equal(read.totalUsd, 1.5);
  assert.deepEqual(read.video, { totalUsd: 0.45, lastUsd: 0.45, count: 1 });
  assert.equal(allTimeUsd(read.totalUsd, read.video), 1.95);

  await reloaded.addSpend(0.5);
  const after = await createRecords(dir).readSpend();
  assert.equal(after.totalUsd, 2);
  assert.equal(after.video.totalUsd, 0.45);
});

test("An older spend file without video data still loads", async t => {
  const dir = await folder(t);
  await writeFile(path.join(dir, "spend.local.json"), JSON.stringify({ totalUsd: 2 }));
  const records = createRecords(dir);
  assert.deepEqual(await records.readSpend(), { totalUsd: 2, video: emptyVideoSpend() });
  const next = await records.addVideoSpend(1);
  assert.deepEqual(next, { totalUsd: 2, video: { totalUsd: 1, lastUsd: 1, count: 1 } });
});

test("Invalid video amounts never change saved spend", async t => {
  const dir = await folder(t);
  const records = createRecords(dir);
  await records.addVideoSpend(0.3);
  for (const bad of [-1, NaN, "x"]) await records.addVideoSpend(bad);
  assert.deepEqual((await records.readSpend()).video, { totalUsd: 0.3, lastUsd: 0.3, count: 1 });
});
