import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const cli = JSON.parse(
  readFileSync(new URL("../../../cli.json", import.meta.url), "utf8"),
);

test("cli.json configures the Flux plugin with a relative path", () => {
  assert.equal(cli.plugins.length, 1);
  assert.equal(cli.plugins[0].package, "./plugins/deepgram-flux-voice");
});

test("cli.json sets exact Flux plugin options", () => {
  const entry = cli.plugins.find((plugin) =>
    typeof plugin === "object" &&
    plugin.package?.includes("deepgram-flux-voice")
  );
  assert.ok(entry, "Flux plugin entry is present");
  assert.deepEqual(entry.options, {
    model: "flux-general-en",
    hotkey: "ctrl+shift+space",
    autoSubmit: false,
    sampleRate: 16000,
    chunkMs: 80,
    eotTimeoutMs: 60000,
    maxRecordingMs: 600000,
  });
});

test("cli.json plugin entries contain no absolute paths", () => {
  for (const plugin of cli.plugins) {
    const pkg = typeof plugin === "string" ? plugin : plugin.package;
    assert.equal(typeof pkg, "string");
    assert.doesNotMatch(pkg, /^\//, `${pkg} is a relative path`);
    assert.doesNotMatch(pkg, /\/home\//, `${pkg} contains no home path`);
  }
  assert.doesNotMatch(JSON.stringify(cli.plugins), /\/home\//);
});
