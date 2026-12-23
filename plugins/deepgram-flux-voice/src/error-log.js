import { appendFile, mkdir, rename, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { dirname, join } from "node:path";

const DEFAULT_MAX_BYTES = 64 * 1024;

export function errorLogPath(env = process.env) {
  const dataHome = env.XDG_DATA_HOME || join(homedir(), ".local", "share");
  return join(dataHome, "opencode", "log", "deepgram-flux-voice.log");
}

function formatLine(message) {
  const text = String(message).replace(/\s+/g, " ").trim();
  return `${new Date().toISOString()} ${text}\n`;
}

export async function logError(message, options = {}) {
  const path = options.path ?? errorLogPath();
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_BYTES;
  const line = formatLine(message);
  try {
    await mkdir(dirname(path), { recursive: true });
    try {
      const { size } = await stat(path);
      if (size + new TextEncoder().encode(line).length > maxBytes) {
        await rename(path, `${path}.1`);
      }
    } catch {
      // First error: there is no existing file to rotate.
    }
    await appendFile(path, line, { mode: 0o600 });
  } catch {
    // Logging must never break dictation or the TUI.
  }
}
