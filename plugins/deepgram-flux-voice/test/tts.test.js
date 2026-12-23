import assert from "node:assert/strict";
import test from "node:test";
import { TtsController } from "../src/tts.js";

function baseDeps(overrides = {}) {
  const calls = [];
  return {
    calls,
    options: {
      modelPath: "/models/en_US-ryan-high.onnx",
      python: "/venv/bin/python",
      player: "paplay",
      runner: (command, args) => calls.push(["runner", command, args]),
      play: (path) => calls.push(["play", path]),
      tempFile: () => "/tmp/speech.wav",
      removeFile: (path) => calls.push(["remove", path]),
      writeTextFile: (path, text) => calls.push(["writeText", path, text]),
      onStatus: (phase) => calls.push(["status", phase]),
      ...overrides,
    },
  };
}

test("speak synthesizes, plays, cleans up, and returns to idle", async () => {
  const { calls, options } = baseDeps();
  const controller = new TtsController(options);
  await controller.speak("Hello there");

  assert.equal(controller.state, "idle");
  assert.deepEqual(calls.filter((c) => c[0] === "status").map((c) => c[1]), [
    "synthesizing",
    "playing",
    "idle",
  ]);
  assert.deepEqual(calls.find((c) => c[0] === "runner").slice(1), [
    "/venv/bin/python",
    [
      "-m",
      "piper",
      "--model",
      "/models/en_US-ryan-high.onnx",
      "--output_file",
      "/tmp/speech.wav",
      "--input_file",
      "/tmp/speech.wav.txt",
      "--length-scale",
      "1.25",
      "--sentence-silence",
      "0.4",
    ],
  ]);
  assert.deepEqual(calls.find((c) => c[0] === "writeText").slice(1), [
    "/tmp/speech.wav.txt",
    "Hello there",
  ]);
  assert.equal(calls.find((c) => c[0] === "play")[1], "/tmp/speech.wav");
  assert.deepEqual(calls.filter((c) => c[0] === "remove").map((c) => c[1]), [
    "/tmp/speech.wav",
    "/tmp/speech.wav.txt",
  ]);
});

test("stop aborts synthesis before playback and cleans up", async () => {
  let abortRunner;
  let runnerStarted;
  const started = new Promise((resolve) => {
    runnerStarted = resolve;
  });
  const events = [];
  const { options } = baseDeps({
    runner: (_command, _args, signal) => {
      runnerStarted();
      return new Promise((_resolve, reject) => {
        abortRunner = () => reject(new Error("aborted"));
        signal.addEventListener("abort", abortRunner, { once: true });
      });
    },
    play: (path) => events.push(["play", path]),
    onStatus: (phase) => events.push(["status", phase]),
  });
  const controller = new TtsController(options);
  const pending = controller.speak("Long reply");
  await started;
  await controller.stop();
  await pending;

  assert.equal(controller.state, "idle");
  assert.equal(events.some((e) => e[0] === "play"), false);
});

test("runner errors report error state and remove the temp WAV", async () => {
  const events = [];
  const removed = [];
  const { options } = baseDeps({
    runner: () => {
      throw new Error("piper failed");
    },
    removeFile: (path) => removed.push(path),
    onStatus: (phase) => events.push(phase),
  });
  const controller = new TtsController(options);
  await assert.rejects(() => controller.speak("Hello"), /piper failed/);

  assert.equal(controller.state, "error");
  assert.deepEqual(events, ["synthesizing", "error"]);
  assert.deepEqual(removed, ["/tmp/speech.wav", "/tmp/speech.wav.txt"]);
});

test("overlapping speaks are rejected and stop aborts the in-flight run", async () => {
  const events = [];
  const removals = [];
  const signals = [];
  let runnerCalls = 0;
  let runnerStarted;
  const started = new Promise((resolve) => {
    runnerStarted = resolve;
  });
  const { options } = baseDeps({
    runner: (_command, _args, signal) => {
      runnerCalls += 1;
      signals.push(signal);
      if (runnerCalls > 1) return Promise.resolve();
      runnerStarted();
      return new Promise((_resolve, reject) => {
        signal.addEventListener("abort", () => reject(new Error("aborted")), {
          once: true,
        });
      });
    },
    play: (path) => events.push(["play", path]),
    tempFile: () => "/tmp/overlap.wav",
    removeFile: (path) => removals.push(path),
    onStatus: (phase) => events.push(["status", phase]),
  });
  const controller = new TtsController(options);

  const first = controller.speak("First reply");
  await started;
  await assert.rejects(
    () => controller.speak("Second reply"),
    /already in progress/,
  );

  assert.equal(runnerCalls, 1);
  assert.equal(signals[0].aborted, false);

  await controller.stop();
  await first;

  assert.equal(signals[0].aborted, true);
  assert.equal(events.filter((e) => e[0] === "play").length, 0);
  assert.deepEqual(events.filter((e) => e[0] === "status").map((e) => e[1]), [
    "synthesizing",
    "idle",
  ]);
  assert.deepEqual(removals, ["/tmp/overlap.wav", "/tmp/overlap.wav.txt"]);
  assert.equal(controller.state, "idle");

  await controller.speak("Third reply");
  assert.equal(runnerCalls, 2);
  assert.equal(events.filter((e) => e[0] === "play").length, 1);
  assert.equal(controller.state, "idle");
});

test("option-like literal text is written to the input file, never to argv", async () => {
  const { calls, options } = baseDeps();
  const controller = new TtsController(options);
  const literal = "--help --debug";
  await controller.speak(literal);

  assert.deepEqual(calls.find((c) => c[0] === "writeText").slice(1), [
    "/tmp/speech.wav.txt",
    literal,
  ]);
  const args = calls.find((c) => c[0] === "runner")[2];
  assert.equal(args[args.indexOf("--input_file") + 1], "/tmp/speech.wav.txt");
  assert.equal(args.includes(literal), false);
  assert.deepEqual(calls.filter((c) => c[0] === "remove").map((c) => c[1]), [
    "/tmp/speech.wav",
    "/tmp/speech.wav.txt",
  ]);
});

test("stop aborts playback and returns to idle", async () => {
  let playStarted;
  let abortPlay;
  const started = new Promise((resolve) => {
    playStarted = resolve;
  });
  const removals = [];
  const statuses = [];
  const { options } = baseDeps({
    play: (_path, signal) => {
      playStarted();
      return new Promise((_resolve, reject) => {
        abortPlay = () => reject(new Error("aborted"));
        signal.addEventListener("abort", abortPlay, { once: true });
      });
    },
    removeFile: (path) => removals.push(path),
    onStatus: (phase) => statuses.push(phase),
  });
  const controller = new TtsController(options);

  const pending = controller.speak("Long reply");
  await started;
  await controller.stop();
  await pending;

  assert.equal(controller.state, "idle");
  assert.deepEqual(statuses, ["synthesizing", "playing", "idle"]);
  assert.deepEqual(removals, ["/tmp/speech.wav", "/tmp/speech.wav.txt"]);
});
