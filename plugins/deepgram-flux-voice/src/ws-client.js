import { randomBytes } from "node:crypto";
import { connect as tlsConnect } from "node:tls";

export function encodeFrame(payload, opcode = 0x1, mask = true) {
  const data = Buffer.isBuffer(payload) ? payload : Buffer.from(String(payload));
  const length = data.length;
  let header;
  if (length < 126) {
    header = Buffer.alloc(2);
    header[1] = length;
  } else if (length < 65536) {
    header = Buffer.alloc(4);
    header[1] = 126;
    header.writeUInt16BE(length, 2);
  } else {
    header = Buffer.alloc(10);
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(length), 2);
  }
  header[0] = 0x80 | opcode;

  if (!mask) return Buffer.concat([header, data]);

  header[1] |= 0x80;
  const key = randomBytes(4);
  const body = Buffer.allocUnsafe(length);
  for (let i = 0; i < length; i++) body[i] = data[i] ^ key[i % 4];
  return Buffer.concat([header, key, body]);
}

export class FrameParser {
  #buffer = Buffer.alloc(0);
  #fragmentOpcode = null;
  #fragments = [];

  push(chunk) {
    const incoming = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    this.#buffer = this.#buffer.length ? Buffer.concat([this.#buffer, incoming]) : incoming;
    const frames = [];

    while (this.#buffer.length >= 2) {
      const first = this.#buffer[0];
      const second = this.#buffer[1];
      const fin = (first & 0x80) !== 0;
      const opcode = first & 0x0f;
      const masked = (second & 0x80) !== 0;
      let length = second & 0x7f;
      let offset = 2;

      if (length === 126) {
        if (this.#buffer.length < 4) break;
        length = this.#buffer.readUInt16BE(2);
        offset = 4;
      } else if (length === 127) {
        if (this.#buffer.length < 10) break;
        const wide = this.#buffer.readBigUInt64BE(2);
        if (wide > BigInt(Number.MAX_SAFE_INTEGER)) throw new Error("WebSocket frame too large");
        length = Number(wide);
        offset = 10;
      }

      const maskLength = masked ? 4 : 0;
      const total = offset + maskLength + length;
      if (this.#buffer.length < total) break;

      const mask = masked ? this.#buffer.subarray(offset, offset + 4) : null;
      const payload = Buffer.from(this.#buffer.subarray(offset + maskLength, total));
      if (mask) {
        for (let i = 0; i < payload.length; i++) payload[i] ^= mask[i % 4];
      }
      this.#buffer = this.#buffer.subarray(total);

      if (opcode === 0x0) {
        this.#fragments.push(payload);
        if (fin) {
          frames.push({ opcode: this.#fragmentOpcode ?? 0x1, payload: Buffer.concat(this.#fragments) });
          this.#fragmentOpcode = null;
          this.#fragments = [];
        }
        continue;
      }
      if (opcode === 0x1 || opcode === 0x2) {
        if (!fin) {
          this.#fragmentOpcode = opcode;
          this.#fragments = [payload];
          continue;
        }
        frames.push({ opcode, payload });
        continue;
      }
      frames.push({ opcode, payload });
    }
    return frames;
  }
}

export function buildHandshakeRequest(url, apiKey, wsKey) {
  const parsed = new URL(url);
  const authHeaders = typeof apiKey === "string" ? { Authorization: `Token ${apiKey}` } : apiKey;
  return [
    `GET ${parsed.pathname}${parsed.search} HTTP/1.1`,
    `Host: ${parsed.host}`,
    "Upgrade: websocket",
    "Connection: Upgrade",
    `Sec-WebSocket-Key: ${wsKey}`,
    "Sec-WebSocket-Version: 13",
    ...Object.entries(authHeaders).map(([name, value]) => `${name}: ${value}`),
    "",
    "",
  ].join("\r\n");
}

export function connectWebSocket(url, headers = {}, handlers = {}, deps = {}) {
  const parsed = new URL(url);
  const wsKey = randomBytes(16).toString("base64");
  const socket = (deps.connect ?? tlsConnect)({
    host: parsed.hostname,
    port: Number(parsed.port || 443),
    servername: parsed.hostname,
  });
  const parser = new FrameParser();
  let handshakeBuffer = Buffer.alloc(0);
  let handshaken = false;
  let closed = false;

  const sendText = (text) => socket.write(encodeFrame(text, 0x1));
  const sendBinary = (data) => socket.write(encodeFrame(data, 0x2));

  const api = {
    sendText,
    sendBinary,
    close() {
      if (!socket.destroyed) socket.end();
    },
    destroy() {
      closed = true;
      socket.destroy();
    },
  };

  const processFrames = (chunk) => {
    for (const frame of parser.push(chunk)) {
      if (frame.opcode === 0x9) {
        socket.write(encodeFrame(frame.payload, 0xa));
      } else if (frame.opcode === 0x8) {
        socket.write(encodeFrame(frame.payload, 0x8));
        closed = true;
        handlers.onClose?.();
        socket.end();
      } else if (frame.opcode === 0x1 || frame.opcode === 0x2) {
        handlers.onMessage?.(frame.payload.toString("utf8"));
      }
    }
  };

  socket.on("secureConnect", () => {
    if (closed) return;
    socket.write(buildHandshakeRequest(url, headers, wsKey));
  });

  socket.on("data", (chunk) => {
    if (closed) return;
    const incoming = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    if (!handshaken) {
      handshakeBuffer = Buffer.concat([handshakeBuffer, incoming]);
      const end = handshakeBuffer.indexOf("\r\n\r\n");
      if (end === -1) return;
      const status = handshakeBuffer.subarray(0, end).toString("utf8").split("\r\n")[0];
      if (!/^HTTP\/1\.1 101\b/.test(status)) {
        closed = true;
        handlers.onError?.(new Error(`Deepgram handshake failed: ${status}`));
        socket.destroy();
        return;
      }
      handshaken = true;
      const remainder = handshakeBuffer.subarray(end + 4);
      handshakeBuffer = Buffer.alloc(0);
      handlers.onOpen?.(api);
      if (remainder.length) processFrames(remainder);
      return;
    }
    processFrames(incoming);
  });

  socket.on("error", (error) => {
    if (closed) return;
    closed = true;
    handlers.onError?.(error);
  });

  socket.on("close", () => {
    if (closed) return;
    closed = true;
    handlers.onClose?.();
  });

  return api;
}
