import test from "node:test";
import assert from "node:assert/strict";
import { parseFluxMessage, TranscriptAggregator } from "../src/transcript.js";

test("parseFluxMessage reads TurnInfo transcript events", () => {
  const message = parseFluxMessage(
    JSON.stringify({ type: "TurnInfo", event: "EndOfTurn", transcript: "hello" }),
  );
  assert.deepEqual(message, { event: "EndOfTurn", transcript: "hello", isFinal: true });
});

test("parseFluxMessage treats EagerEndOfTurn as non-final", () => {
  const message = parseFluxMessage(
    JSON.stringify({ event: "EagerEndOfTurn", transcript: "hello" }),
  );
  assert.equal(message.isFinal, false);
});

test("parseFluxMessage returns null for malformed input", () => {
  assert.equal(parseFluxMessage("not json"), null);
});

test("TranscriptAggregator tracks partial and final transcripts", () => {
  const aggregator = new TranscriptAggregator();
  aggregator.update(JSON.stringify({ event: "Update", transcript: "hello" }));
  assert.equal(aggregator.partial(), "hello");

  aggregator.update(JSON.stringify({ event: "EndOfTurn", transcript: "hello world" }));
  assert.equal(aggregator.finalText(), "hello world");
});

test("TranscriptAggregator ignores duplicate and empty final turns", () => {
  const aggregator = new TranscriptAggregator();
  aggregator.update(JSON.stringify({ event: "EndOfTurn", transcript: "first" }));
  aggregator.update(JSON.stringify({ event: "EndOfTurn", transcript: "first" }));
  aggregator.update(JSON.stringify({ event: "EndOfTurn", transcript: "   " }));
  aggregator.update(JSON.stringify({ event: "EndOfTurn", transcript: "second" }));
  assert.equal(aggregator.finalText(), "first second");
});

test("TranscriptAggregator exposes the latest final turn", () => {
  const aggregator = new TranscriptAggregator();
  aggregator.update(JSON.stringify({ event: "EndOfTurn", transcript: "first" }));
  aggregator.update(JSON.stringify({ event: "EndOfTurn", transcript: "second" }));
  assert.equal(aggregator.lastFinal(), "second");
});
