import test from "node:test";
import assert from "node:assert/strict";
import { buildRecorderArgs } from "../src/recorder.js";

test("buildRecorderArgs captures mono linear16 PCM at the configured rate", () => {
  assert.deepEqual(buildRecorderArgs(16000), [
    "-hide_banner",
    "-loglevel",
    "error",
    "-f",
    "pulse",
    "-i",
    "default",
    "-f",
    "s16le",
    "-ar",
    "16000",
    "-ac",
    "1",
    "-",
  ]);
});
