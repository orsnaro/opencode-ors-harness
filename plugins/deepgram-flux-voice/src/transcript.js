const FINAL_EVENT = "EndOfTurn";
const PARTIAL_EVENTS = new Set([
  "Update",
  "StartOfTurn",
  "EagerEndOfTurn",
  "TurnResumed",
  FINAL_EVENT,
]);

export function parseFluxMessage(raw) {
  let parsed;
  try {
    parsed = JSON.parse(String(raw));
  } catch {
    return null;
  }

  const event = parsed.event ?? (parsed.type === "TurnInfo" ? parsed.event : undefined);
  if (!PARTIAL_EVENTS.has(event)) return null;

  const transcript = typeof parsed.transcript === "string" ? parsed.transcript.trim() : "";
  return { event, transcript, isFinal: event === FINAL_EVENT };
}

export class TranscriptAggregator {
  #partial = "";
  #finals = [];

  update(raw) {
    const message = parseFluxMessage(raw);
    if (!message) return null;
    if (message.transcript) this.#partial = message.transcript;
    if (message.isFinal && message.transcript && message.transcript !== this.#finals.at(-1)) {
      this.#finals.push(message.transcript);
    }
    return message;
  }

  partial() {
    return this.#partial;
  }

  finalText() {
    return this.#finals.join(" ");
  }

  lastFinal() {
    return this.#finals.at(-1) ?? "";
  }

  reset() {
    this.#partial = "";
    this.#finals = [];
  }
}
