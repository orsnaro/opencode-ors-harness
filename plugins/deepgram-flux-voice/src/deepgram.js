const DEFAULT_ENDPOINT = "wss://api.deepgram.com/v2/listen";

export function buildListenUrl(options = {}) {
  const url = new URL(options.endpoint ?? DEFAULT_ENDPOINT);
  url.searchParams.set("model", options.model ?? "flux-general-en");
  url.searchParams.set("encoding", "linear16");
  url.searchParams.set("sample_rate", String(options.sampleRate ?? 16000));
  url.searchParams.set("eot_timeout_ms", String(options.eotTimeoutMs ?? 60000));
  return url.toString();
}

export function finalizeFrame() {
  return JSON.stringify({ type: "ForceEndTurn" });
}
