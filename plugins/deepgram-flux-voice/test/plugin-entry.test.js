import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const root = new URL("../", import.meta.url);

test("package exposes a TUI entrypoint", () => {
  const pkg = JSON.parse(readFileSync(new URL("package.json", root), "utf8"));
  assert.equal(pkg.exports["./tui"], "./tui.tsx");
});

test("TUI entry registers the composer-top and home-footer slots and the dictation hotkey", () => {
  const source = readFileSync(new URL("tui.tsx", root), "utf8");
  assert.match(source, /Plugin\.define/);
  assert.match(source, /"session\.composer\.top"/);
  assert.match(source, /"home\.footer\.status"/);
  assert.match(source, /keymap\.layer/);
  assert.match(source, /controller\.state/);
  assert.match(source, /warning:\s*"Near limit"/);
  assert.match(source, /bind:\s*"ctrl\+alt\+shift\+space"/);
  assert.doesNotMatch(source, /bind:\s*"ctrl\+alt\+shift\+s"/);
  assert.match(source, /slash:\s*\{\s*name:\s*"speak",\s*aliases:\s*\["say"\]/);
  assert.doesNotMatch(source, /Ryan High/);
  assert.doesNotMatch(source, /en_US-(?:lessac|ryan)-high\.onnx/);
});

test("TUI entry uses ttsDefaults without absolute home paths", () => {
  const source = readFileSync(new URL("tui.tsx", root), "utf8");
  assert.match(source, /import \{ ttsDefaults \} from "\.\/src\/config\.js";/);
  assert.match(source, /new TtsController\(ttsDefaults\(\)\)/);
  assert.doesNotMatch(source, /\/home\//);
});

test("TUI entry persists dictation errors through the lightweight error log", () => {
  const source = readFileSync(new URL("tui.tsx", root), "utf8");
  assert.match(source, /import \{ logError \} from "\.\/src\/error-log\.js";/);
  assert.match(source, /variant === "error"[\s\S]{0,80}logError\(message\)/);
});

test("TUI entry registers stop-speak and uses speech hotkey as a toggle", () => {
  const source = readFileSync(new URL("tui.tsx", root), "utf8");
  assert.match(source, /stopSpeech = async/);
  assert.match(source, /await stopSpeech\(\)/);
  assert.match(source, /await tts\.stop\(\)/);
  assert.doesNotMatch(source, /Speech already in progress/);
  assert.match(source, /id:\s*"deepgram-flux\.stop-speak"/);
  assert.match(source, /slash:\s*\{\s*name:\s*"stop-speak"\s*\}/);
  assert.match(source, /bind:\s*false/);
  assert.doesNotMatch(source, /bind:\s*"none"/);
  const toggleIndex = source.indexOf("if (speaking()) {");
  const suppliedIndex = source.indexOf("const supplied =");
  assert.ok(
    toggleIndex !== -1 && suppliedIndex !== -1 && toggleIndex < suppliedIndex,
  );
});
