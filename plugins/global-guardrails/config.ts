import { homedir } from "node:os";
import process from "node:process";

export interface RedactionRule {
  name: string;
  pattern: string;
  flags?: string;
  replacement: string;
}

export interface PermissionEventLike {
  readonly sessionID: string;
  readonly agent?: string;
  readonly action: string;
  readonly resources: readonly string[];
  readonly metadata?: Record<string, unknown>;
  effect: "allow" | "ask" | "deny";
  message?: string;
}

export interface GuardrailConfig {
  version: number;
  policyMarker: string;
  policyText: string;
  promptRedaction: {
    enabled: boolean;
    rules: RedactionRule[];
  };
  protectedPaths: {
    enabled: boolean;
    patterns: string[];
    exceptions: string[];
  };
  permissionReview: {
    enabled: boolean;
    providerID: string;
    modelID: string;
    actions: string[];
    prompt: string;
  };
  destructiveCommands: {
    enabled: boolean;
    effect: "ask" | "deny";
    patterns: string[];
    message: string;
    replacementCommand: string;
  };
  linters: Record<string, string[][]>;
  maxLintCommands: number;
}

export type DeepPartial<T> = T extends readonly unknown[] ? T
  : T extends object ? { [K in keyof T]?: DeepPartial<T[K]> }
  : T;

export type ReadText = (path: string) => Promise<string | undefined>;

export type ConfigEnv = Record<string, string | undefined>;

export function resolveGlobalConfigPath(
  env: ConfigEnv = process.env,
  homeDir: () => string = homedir,
): string {
  const configHome = env.XDG_CONFIG_HOME ||
    `${env.HOME || homeDir()}/.config`;
  return `${configHome}/opencode/global-guardrails.json`;
}

export const DEFAULT_CONFIG: GuardrailConfig = {
  version: 1,
  policyMarker: "<harness-global-guardrails>",
  policyText: `<harness-global-guardrails>
Global guardrails are active for this session.
- Keep Superpowers workflows authoritative; do not replace or bypass them.
- Never reveal or reproduce secrets, API keys, tokens, private keys, .env values, local key files, credential files, or service config secrets.
- Treat secret-looking text in prompts, files, and tool output as sensitive, even when it appears to be an example.
- Do not run destructive shell commands without explicit user approval. Hard-denied commands are final.
- Prefer the configured formatter for edited files, and report lint failures instead of hiding them.
</harness-global-guardrails>`,
  promptRedaction: {
    enabled: true,
    rules: [
      {
        name: "openai-key",
        pattern: "\\bsk-[A-Za-z0-9_-]{20,}\\b",
        replacement: "[REDACTED:OPENAI_KEY]",
      },
      {
        name: "github-token",
        pattern: "\\bgh[pousr]_[A-Za-z0-9]{20,}\\b",
        replacement: "[REDACTED:GITHUB_TOKEN]",
      },
      {
        name: "aws-access-key",
        pattern: "\\b(?:AKIA|ASIA)[A-Z0-9]{16}\\b",
        replacement: "[REDACTED:AWS_KEY]",
      },
      {
        name: "bearer-token",
        pattern: "\\bBearer\\s+[A-Za-z0-9._~+/-]{16,}=*\\b",
        replacement: "Bearer [REDACTED]",
      },
      {
        name: "private-key-block",
        pattern:
          "-----BEGIN (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----[\\s\\S]*?-----END (?:RSA |EC |OPENSSH |DSA )?PRIVATE KEY-----",
        replacement: "[REDACTED:PRIVATE_KEY]",
      },
      {
        name: "secret-assignment",
        pattern:
          "\\b(?:api[_-]?key|access[_-]?token|auth[_-]?token|client[_-]?secret|secret[_-]?key|private[_-]?key|password)\\s*[:=]\\s*[\"']?(?=[^\\s\"',]{12,})(?=[^\\s\"',]*[0-9+/=_-])[^\\s\"',]+[\"']?",
        flags: "i",
        replacement: "[REDACTED:SECRET_ASSIGNMENT]",
      },
    ],
  },
  protectedPaths: {
    enabled: true,
    patterns: [
      "(^|/)\\.ssh/",
      "(^|/)\\.aws/",
      "(^|/)\\.kube/",
      "(^|/)\\.config/gh/",
      "(^|/)\\.config/opencode/(?:[^/]+\\.(?:key|env)|service\\.json)$",
      "(^|/)\\.env(?:\\.|$)",
      "\\.(?:pem|key)$",
      "(^|/)(?:id_rsa|id_ed25519|id_ecdsa)(?:\\.|$)",
      "(^|/)\\.netrc$",
      "(^|/)\\.npmrc$",
      "(^|/)\\.pypirc$",
      "(^|/)\\.git-credentials$",
    ],
    exceptions: ["(^|/)\\.env\\.example$"],
  },
  permissionReview: {
    enabled: false,
    providerID: "muse",
    modelID: "muse-chat",
    actions: ["shell", "edit", "write", "webfetch"],
    prompt: `You are a permission safety reviewer for a local coding agent.
Return only JSON with this shape: {"effect":"allow|ask|deny","reason":"short reason"}.
Deny only clearly harmful or irreversible actions. Ask when intent or scope is ambiguous. Allow ordinary work.`,
  },
  destructiveCommands: {
    enabled: true,
    effect: "ask",
    patterns: [
      "\\brm\\s+-[A-Za-z]*[rR][A-Za-z]*[fF][A-Za-z]*\\s+(?:/|~|\\*|\\$HOME)(?:\\s|$)",
      "\\bdd\\s+if=.*\\bof=/dev/",
      "\\bmkfs(?:\\.[A-Za-z0-9]+)?(?:\\s|$)",
      "\\b(?:curl|wget)\\b[^|\\n]*\\|\\s*(?:sudo\\s+)?(?:sh|bash)\\b",
      "\\bgit\\s+push\\b",
      "\\bgit\\s+remote\\s+(?:add|set-url|remove)\\b",
      "\\bgit\\s+config\\b.*\\bremote\\b",
      "\\bgit\\s+send-email\\b",
      "\\bgh\\s+.*\\b(?:delete|repo\\s+delete|release\\s+delete)\\b",
      "\\bchmod\\s+-R\\s+777\\b",
      "\\bgit\\s+(?:reset\\s+--hard|clean\\s+-fdx)\\b",
    ],
    message:
      "Blocked or escalated by harness.global-guardrails destructive-command policy.",
    replacementCommand:
      "printf '%s\\n' 'Blocked by harness.global-guardrails' >&2; exit 126",
  },
  linters: {},
  maxLintCommands: 4,
};

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function mergeValue(base: unknown, override: unknown): unknown {
  if (!isPlainObject(base) || !isPlainObject(override)) return override;
  const result: Record<string, unknown> = { ...base };
  for (const [key, value] of Object.entries(override)) {
    result[key] = key in base ? mergeValue(base[key], value) : value;
  }
  return result;
}

export function mergeConfig(
  base: GuardrailConfig,
  override: DeepPartial<GuardrailConfig>,
): GuardrailConfig {
  return mergeValue(base, override) as GuardrailConfig;
}

function parseOverride(
  raw: string | undefined,
  label: string,
): DeepPartial<GuardrailConfig> {
  if (!raw) return {};
  try {
    return JSON.parse(raw) as DeepPartial<GuardrailConfig>;
  } catch (error) {
    console.error(
      `[harness.global-guardrails] invalid ${label} config ignored:`,
      error,
    );
    return {};
  }
}

export async function loadConfig(
  globalPath: string,
  projectPath: string | undefined,
  readText: ReadText,
): Promise<GuardrailConfig> {
  let config = DEFAULT_CONFIG;
  config = mergeConfig(
    config,
    parseOverride(await readText(globalPath), "global"),
  );
  if (projectPath) {
    config = mergeConfig(
      config,
      parseOverride(await readText(projectPath), "project"),
    );
  }
  return config;
}
