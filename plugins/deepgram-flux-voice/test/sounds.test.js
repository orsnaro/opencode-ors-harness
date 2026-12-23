import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { cueForState, soundCommand } from "../src/sounds.js";

test("cueForState maps the four voice phases to WAV files", () => {
  assert.equal(cueForState("recording"), "start.wav");
  assert.equal(cueForState("stopped"), "stop.wav");
  assert.equal(cueForState("finalizing"), "transcribe-start.wav");
  assert.equal(cueForState("done"), "transcribe-done.wav");
});

test("soundCommand builds a paplay command for a cue", () => {
  assert.deepEqual(soundCommand("recording", "/sounds", "paplay"), [
    "paplay",
    "/sounds/start.wav",
  ]);
});

test("all four cue WAV assets exist and are valid WAV files", () => {
  const dir = new URL("../sounds/", import.meta.url);
  for (const cue of ["start.wav", "stop.wav", "transcribe-start.wav", "transcribe-done.wav"]) {
    const bytes = readFileSync(new URL(cue, dir));
    assert.equal(bytes.subarray(0, 4).toString(), "RIFF");
    assert.equal(bytes.subarray(8, 12).toString(), "WAVE");
  }
});
