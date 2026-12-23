import assert from "node:assert/strict";
import test from "node:test";
import {
  buildPiperArgs,
  latestAssistantText,
  prepareSpeechText,
} from "../src/tts-text.js";

test("latestAssistantText concatenates only text parts from the latest assistant message", () => {
  const messages = [
    { type: "user", content: [{ type: "text", text: "hello" }] },
    {
      type: "assistant",
      content: [{ type: "tool", text: "secret tool output" }, {
        type: "text",
        text: "First",
      }],
    },
    {
      type: "assistant",
      content: [{ type: "text", text: "Second" }, {
        type: "text",
        text: " half",
      }],
    },
  ];
  assert.equal(latestAssistantText(messages), "Second half");
});

test("latestAssistantText returns empty string when there is no assistant text", () => {
  assert.equal(
    latestAssistantText([{ type: "assistant", content: [{ type: "tool" }] }]),
    "",
  );
});

test("latestAssistantText skips tool-only assistant messages and uses the newest text message", () => {
  const messages = [
    { type: "assistant", content: [{ type: "text", text: "Older answer" }] },
    {
      type: "assistant",
      content: [
        { type: "reasoning", text: "internal thought" },
        { type: "tool", text: "secret tool output" },
      ],
    },
  ];
  assert.equal(latestAssistantText(messages), "Older answer");
});

test("prepareSpeechText strips fenced code, inline code, links, and markdown markers", () => {
  const result = prepareSpeechText(
    "# Title\n\n```js\nconst x = 1\n```\nHere is `code` and [link](https://example.com).  \n\n- next\n> quoted",
    2000,
  );
  assert.deepEqual(result, {
    text: "Title Here is code and link. next quoted",
    truncated: false,
  });
});

test("prepareSpeechText truncates at a sentence boundary and reports truncation", () => {
  const result = prepareSpeechText("One. ".repeat(100), 5);
  assert.deepEqual(result, { text: "One.", truncated: true });
});

test("buildPiperArgs selects the piper module and uses an input file", () => {
  assert.deepEqual(
    buildPiperArgs(
      "/models/en_US-ryan-high.onnx",
      "/tmp/out.wav",
      "/tmp/out.wav.txt",
    ),
    [
      "-m",
      "piper",
      "--model",
      "/models/en_US-ryan-high.onnx",
      "--output_file",
      "/tmp/out.wav",
      "--input_file",
      "/tmp/out.wav.txt",
      "--length-scale",
      "1.25",
      "--sentence-silence",
      "0.4",
    ],
  );
});
