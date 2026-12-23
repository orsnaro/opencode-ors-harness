import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

function homeDir(env) {
  return env.HOME || homedir();
}

export function configDir(env = process.env) {
  const base = env.XDG_CONFIG_HOME || join(homeDir(env), ".config");
  return join(base, "opencode");
}

export function defaultKeyPath(env = process.env) {
  return env.DEEPGRAM_KEY_PATH || join(configDir(env), "deepgram.key");
}

export function ttsDefaults(env = process.env) {
  const home = homeDir(env);
  return {
    modelPath: env.PIPER_MODEL_PATH ||
      join(
        home,
        ".local",
        "share",
        "piper",
        "models",
        "en_US-lessac-high.onnx",
      ),
    python: env.PIPER_PYTHON ||
      join(home, ".local", "share", "piper", "venv", "bin", "python"),
    player: env.PIPER_PLAYER || "paplay",
  };
}

export function normalizeOptions(options = {}) {
  return {
    ...options,
    model: options.model ?? "flux-general-en",
    hotkey: options.hotkey ?? "ctrl+space",
    autoSubmit: options.autoSubmit ?? false,
    sampleRate: options.sampleRate ?? 16000,
    chunkMs: options.chunkMs ?? 80,
    eotTimeoutMs: options.eotTimeoutMs ?? 60000,
    maxRecordingMs: options.maxRecordingMs ?? 600000,
    keyPath: options.keyPath ?? defaultKeyPath(),
  };
}

export function resolveApiKey(
  options = {},
  env = process.env,
  readFile = readFileSync,
) {
  const fromEnv = env.DEEPGRAM_API_KEY?.trim();
  if (fromEnv) return fromEnv;

  const keyPath = options.keyPath ?? defaultKeyPath(env);
  let contents;
  try {
    contents = readFile(keyPath, "utf8");
  } catch {
    throw new Error(`Deepgram key file is not readable: ${keyPath}`);
  }

  const key = String(contents).trim();
  if (!key) throw new Error(`Deepgram key file is empty: ${keyPath}`);
  return key;
}
