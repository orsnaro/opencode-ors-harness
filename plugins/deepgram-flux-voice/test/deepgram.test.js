import test from "node:test";
import assert from "node:assert/strict";
import { buildListenUrl, finalizeFrame } from "../src/deepgram.js";

test("buildListenUrl targets Flux English v2 with local audio parameters", () => {
  const url = new URL(buildListenUrl({ model: "flux-general-en", sampleRate: 16000, eotTimeoutMs: 60000 }));
  assert.equal(url.origin + url.pathname, "wss://api.deepgram.com/v2/listen");
  assert.equal(url.searchParams.get("model"), "flux-general-en");
  assert.equal(url.searchParams.get("encoding"), "linear16");
  assert.equal(url.searchParams.get("sample_rate"), "16000");
  assert.equal(url.searchParams.get("eot_timeout_ms"), "60000");
  assert.equal(url.searchParams.has("language_hint"), false);
});

test("finalizeFrame requests a manual Flux end-of-turn", () => {
  assert.deepEqual(JSON.parse(finalizeFrame()), { type: "ForceEndTurn" });
});
