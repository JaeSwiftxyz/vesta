import { test } from "node:test";
import assert from "node:assert/strict";
import { retainedVideos, maxHistoryBytes } from "../src/lib/videoHistoryDb.ts";

const clip = (createdAt, size = 1) => ({ createdAt, blob: { size } });

test("recent videos keep the newest 12 regardless of record order", () => {
  const rows = Array.from({ length: 15 }, (_, i) => clip(i));
  assert.deepEqual(retainedVideos(rows), rows.slice(3).reverse());
});

test("recent videos evict oldest first until the total fits, including the exact limit", () => {
  assert.equal(maxHistoryBytes, 150 * 1024 * 1024);
  const newest = clip(4, maxHistoryBytes - 10);
  const second = clip(3, 10);
  assert.deepEqual(retainedVideos([clip(1), second, clip(2), newest]), [newest, second]);
  assert.deepEqual(retainedVideos([clip(1), clip(2, 12), newest]), [newest]);
});
