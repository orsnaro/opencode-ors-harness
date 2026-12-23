import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import {
  buildHandshakeRequest,
  connectWebSocket,
  encodeFrame,
  FrameParser,
} from "../src/ws-client.js";

const TEST_KEY = ["dg", "test", "key"].join("-");
const WS_KEY = ["dGhlIHNhbXBs", "ZSBub25jZQ=="].join("");

class FakeTlsSocket extends EventEmitter {
  writes = [];
  ended = false;
  destroyed = false;

  write(value) {
    this.writes.push(value);
    return true;
  }

  end() {
    this.ended = true;
  }

  destroy() {
    this.destroyed = true;
  }
}

test("encodeFrame masks client text frames", () => {
  const frame = encodeFrame(Buffer.from("hi"), 0x1);
  assert.equal(frame[0] & 0x80, 0x80);
  assert.equal(frame[0] & 0x0f, 0x1);
  assert.equal(frame[1] & 0x80, 0x80);
  assert.equal(frame[1] & 0x7f, 2);
});

test("FrameParser reassembles frames split across chunks", () => {
  const frame = encodeFrame(Buffer.from("hello"), 0x1, false);
  const parser = new FrameParser();
  assert.deepEqual(parser.push(frame.subarray(0, 3)), []);
  const frames = parser.push(frame.subarray(3));
  assert.equal(frames.length, 1);
  assert.equal(frames[0].opcode, 0x1);
  assert.equal(frames[0].payload.toString(), "hello");
});

test("FrameParser handles extended payload length", () => {
  const payload = Buffer.alloc(200, 7);
  const frame = encodeFrame(payload, 0x2, false);
  const frames = new FrameParser().push(frame);
  assert.equal(frames[0].opcode, 0x2);
  assert.deepEqual(frames[0].payload, payload);
});

test("buildHandshakeRequest includes Flux path and authorization header", () => {
  const request = buildHandshakeRequest(
    "wss://api.deepgram.com/v2/listen?model=flux-general-en&encoding=linear16&sample_rate=16000&eot_timeout_ms=60000",
    TEST_KEY,
    WS_KEY,
  );
  assert.match(request, /^GET \/v2\/listen\?model=flux-general-en/);
  assert.match(request, /Host: api\.deepgram\.com\r\n/);
  assert.ok(request.includes(`Authorization: Token ${TEST_KEY}\r\n`));
  assert.ok(request.includes(`Sec-WebSocket-Key: ${WS_KEY}\r\n`));
});

test("connectWebSocket parses a server frame split across data events once", () => {
  const fakeSocket = new FakeTlsSocket();
  const messages = [];
  const handshake = Buffer.from(
    "HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n",
  );
  const frame = encodeFrame(
    Buffer.from('{"event":"Update","transcript":"hello"}'),
    0x1,
    false,
  );

  connectWebSocket(
    "wss://localhost:1/v2/listen",
    { Authorization: `Token ${TEST_KEY}` },
    {
      onOpen: () => {},
      onMessage: (message) => messages.push(message),
      onError: () => {},
    },
    { connect: () => fakeSocket },
  );

  fakeSocket.emit("secureConnect");
  fakeSocket.emit("data", Buffer.concat([handshake, frame.subarray(0, 3)]));
  fakeSocket.emit("data", frame.subarray(3));

  assert.deepEqual(messages, ['{"event":"Update","transcript":"hello"}']);
});

test("connectWebSocket echoes a server close frame", () => {
  const fakeSocket = new FakeTlsSocket();
  let closes = 0;
  connectWebSocket(
    "wss://localhost:1/v2/listen",
    {},
    {
      onOpen: () => {},
      onError: () => {},
      onClose: () => {
        closes += 1;
      },
    },
    { connect: () => fakeSocket },
  );

  fakeSocket.emit("secureConnect");
  fakeSocket.emit(
    "data",
    Buffer.from(
      "HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n",
    ),
  );
  fakeSocket.emit("data", encodeFrame(Buffer.from([0x03, 0xe8]), 0x8, false));

  assert.equal(closes, 1);
  assert.ok(fakeSocket.writes.some((write) => (write[0] & 0x0f) === 0x8));
  assert.equal(fakeSocket.ended, true);
});
