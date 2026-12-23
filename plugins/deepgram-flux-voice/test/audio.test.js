import test from "node:test";
import assert from "node:assert/strict";
import { chunkPcm } from "../src/audio.js";

test("chunkPcm splits PCM into fixed-size chunks with a short tail", () => {
  const pcm = Buffer.alloc(2560 * 2 + 10, 7);
  const chunks = chunkPcm(pcm, 2560);
  assert.deepEqual(chunks.map((chunk) => chunk.length), [2560, 2560, 10]);
});

test("chunkPcm returns no chunks for empty PCM", () => {
  assert.deepEqual(chunkPcm(Buffer.alloc(0), 2560), []);
});
