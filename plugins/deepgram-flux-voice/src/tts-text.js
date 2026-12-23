export function latestAssistantText(messages) {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const message = messages[i];
    if (message?.type !== "assistant") continue;
    const content = Array.isArray(message.content) ? message.content : [];
    const text = content
      .filter((part) => part?.type === "text")
      .map((part) => part.text ?? "")
      .join("");
    if (text === "") continue;
    return text;
  }
  return "";
}

export function prepareSpeechText(text, maxChars = 2000) {
  const cleaned = String(text ?? "")
    .replace(/```[\s\S]*?```/g, "")
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/`/g, "")
    .replace(/^[ \t]{0,3}(?:#{1,6}\s+|[-*+]\s+|>\s?)/gm, "")
    .replace(/\s+/g, " ")
    .trim();

  if (cleaned.length <= maxChars) return { text: cleaned, truncated: false };

  const window = cleaned.slice(0, maxChars);
  const boundary = Math.max(
    window.lastIndexOf("."),
    window.lastIndexOf("!"),
    window.lastIndexOf("?"),
  );
  const cut = boundary >= 0 ? window.slice(0, boundary + 1) : window;
  return { text: cut.trimEnd(), truncated: true };
}

export function buildPiperArgs(modelPath, wavPath, inputPath) {
  return [
    "-m",
    "piper",
    "--model",
    modelPath,
    "--output_file",
    wavPath,
    "--input_file",
    inputPath,
    "--length-scale",
    "1.25",
    "--sentence-silence",
    "0.4",
  ];
}
