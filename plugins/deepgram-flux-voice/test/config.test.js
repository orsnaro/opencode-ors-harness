import test from "node:test";
import assert from "node:assert/strict";
import { homedir } from "node:os";
import { join } from "node:path";
import {
  configDir,
  defaultKeyPath,
  normalizeOptions,
  resolveApiKey,
  ttsDefaults,
} from "../src/config.js";

const TEST_KEY = ["dg", "test", "key"].join("-");
const HOME = "/tmp/test-home";
const XDG = "/tmp/test-xdg";

test("normalizeOptions pins Flux English defaults", () => {
  const options = normalizeOptions({});
  assert.equal(options.model, "flux-general-en");
  assert.equal(options.hotkey, "ctrl+space");
  assert.equal(options.autoSubmit, false);
  assert.equal(options.sampleRate, 16000);
  assert.equal(options.chunkMs, 80);
  assert.equal(options.eotTimeoutMs, 60000);
  assert.equal(options.maxRecordingMs, 600000);
  assert.equal(options.keyPath, defaultKeyPath());
});

test("normalizeOptions preserves explicit overrides", () => {
  const options = normalizeOptions({
    hotkey: "alt+v",
    autoSubmit: true,
    eotTimeoutMs: 30000,
    maxRecordingMs: 300000,
    keyPath: "/tmp/custom.key",
  });
  assert.equal(options.hotkey, "alt+v");
  assert.equal(options.autoSubmit, true);
  assert.equal(options.eotTimeoutMs, 30000);
  assert.equal(options.maxRecordingMs, 300000);
  assert.equal(options.keyPath, "/tmp/custom.key");
});

test("configDir prefers XDG_CONFIG_HOME and falls back to HOME then homedir", () => {
  assert.equal(
    configDir({ XDG_CONFIG_HOME: XDG, HOME }),
    join(XDG, "opencode"),
  );
  assert.equal(configDir({ HOME }), join(HOME, ".config", "opencode"));
  assert.equal(configDir({}), join(homedir(), ".config", "opencode"));
});

test("defaultKeyPath prefers DEEPGRAM_KEY_PATH then XDG then HOME", () => {
  assert.equal(
    defaultKeyPath({
      DEEPGRAM_KEY_PATH: "/tmp/env.key",
      XDG_CONFIG_HOME: XDG,
      HOME,
    }),
    "/tmp/env.key",
  );
  assert.equal(
    defaultKeyPath({ XDG_CONFIG_HOME: XDG, HOME }),
    join(XDG, "opencode", "deepgram.key"),
  );
  assert.equal(
    defaultKeyPath({ HOME }),
    join(HOME, ".config", "opencode", "deepgram.key"),
  );
});

test("ttsDefaults builds HOME-relative Piper defaults and honors overrides", () => {
  assert.deepEqual(ttsDefaults({ HOME }), {
    modelPath: join(
      HOME,
      ".local",
      "share",
      "piper",
      "models",
      "en_US-lessac-high.onnx",
    ),
    python: join(HOME, ".local", "share", "piper", "venv", "bin", "python"),
    player: "paplay",
  });
  assert.deepEqual(ttsDefaults({}), {
    modelPath: join(
      homedir(),
      ".local",
      "share",
      "piper",
      "models",
      "en_US-lessac-high.onnx",
    ),
    python: join(
      homedir(),
      ".local",
      "share",
      "piper",
      "venv",
      "bin",
      "python",
    ),
    player: "paplay",
  });
  assert.deepEqual(
    ttsDefaults({
      HOME,
      PIPER_MODEL_PATH: "/models/custom.onnx",
      PIPER_PYTHON: "/venv/custom/python",
      PIPER_PLAYER: "aplay",
    }),
    {
      modelPath: "/models/custom.onnx",
      python: "/venv/custom/python",
      player: "aplay",
    },
  );
});

test("resolveApiKey uses injected key file reader and trims whitespace", () => {
  const key = resolveApiKey(
    { keyPath: "/tmp/key" },
    {},
    () => `  ${TEST_KEY}\n`,
  );
  assert.equal(key, TEST_KEY);
});

test("resolveApiKey prefers DEEPGRAM_API_KEY over key files", () => {
  let reads = 0;
  const envKey = `${TEST_KEY}-env`;
  const key = resolveApiKey(
    { keyPath: "/tmp/explicit.key" },
    { DEEPGRAM_API_KEY: `  ${envKey}\n` },
    () => {
      reads += 1;
      return "file-key";
    },
  );
  assert.equal(key, envKey);
  assert.equal(reads, 0);
});

test("resolveApiKey uses an explicit keyPath over default key paths", () => {
  const seen = [];
  const key = resolveApiKey(
    { keyPath: "/tmp/explicit.key" },
    { DEEPGRAM_KEY_PATH: "/tmp/env.key", XDG_CONFIG_HOME: XDG, HOME },
    (path) => {
      seen.push(path);
      return ` ${TEST_KEY} \n`;
    },
  );
  assert.equal(key, TEST_KEY);
  assert.deepEqual(seen, ["/tmp/explicit.key"]);
});

test("resolveApiKey resolves default key paths from the environment", () => {
  const seen = [];
  const read = (path) => {
    seen.push(path);
    return TEST_KEY;
  };
  resolveApiKey({}, { DEEPGRAM_KEY_PATH: "/tmp/env.key", HOME }, read);
  resolveApiKey({}, { XDG_CONFIG_HOME: XDG, HOME }, read);
  resolveApiKey({}, { HOME }, read);
  assert.deepEqual(seen, [
    "/tmp/env.key",
    join(XDG, "opencode", "deepgram.key"),
    join(HOME, ".config", "opencode", "deepgram.key"),
  ]);
});

test("resolveApiKey throws clear errors for missing and empty key files", () => {
  assert.throws(
    () =>
      resolveApiKey({ keyPath: "/tmp/missing.key" }, {}, () => {
        throw new Error("ENOENT");
      }),
    /Deepgram key file is not readable: \/tmp\/missing\.key/,
  );
  assert.throws(
    () => resolveApiKey({}, {}, () => "   \n"),
    /Deepgram key file is empty: /,
  );
});
