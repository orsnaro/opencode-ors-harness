import type { GuardrailConfig, PermissionEventLike } from "./config.ts";

type StringMap = Record<string, unknown>;

export interface PromptEventLike {
  prompt: {
    text: string;
    files?: StringMap[];
    agents?: unknown[];
    skills?: unknown[];
  };
  metadata?: StringMap;
  delivery?: "steer" | "queue";
}

export interface SystemEventLike {
  system: StringMap[];
  messages?: readonly unknown[];
  options?: StringMap;
}

export interface ToolEventLike {
  tool: string;
  status?: string;
  input?: unknown;
  result?: unknown;
}

export interface PermissionDecision {
  effect: "allow" | "ask" | "deny";
  reason: string;
}

const EDIT_TOOLS = new Set([
  "edit",
  "write",
  "multiedit",
  "patch",
  "apply_patch",
  "applypatch",
]);
const PATH_ACTIONS = new Set(["read", "edit", "write"]);
const PATH_KEYS = new Set([
  "filePath",
  "filepath",
  "path",
  "file",
  "filename",
  "uri",
]);

function asRecord(value: unknown): StringMap | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as StringMap)
    : undefined;
}

function compile(pattern: string, flags = "", global = false): RegExp {
  const withGlobal = global && !flags.includes("g") ? `${flags}g` : flags;
  return new RegExp(pattern, withGlobal);
}

function matchesAny(value: string, patterns: readonly string[]): boolean {
  return patterns.some((pattern) => compile(pattern).test(value));
}

export function redactText(text: string, config: GuardrailConfig): string {
  if (!config.promptRedaction.enabled) return text;

  let redacted = text;
  for (const rule of config.promptRedaction.rules) {
    const regex = compile(rule.pattern, rule.flags ?? "", true);
    redacted = redacted.replace(regex, () => rule.replacement);
  }
  return redacted;
}

export function redactPrompt(
  event: PromptEventLike,
  config: GuardrailConfig,
): boolean {
  const redacted = redactText(event.prompt.text, config);
  if (redacted === event.prompt.text) return false;

  event.prompt.text = redacted;
  for (const file of event.prompt.files ?? []) {
    if ("mention" in file) delete file.mention;
  }
  return true;
}

export function injectPolicy(
  event: SystemEventLike,
  config: GuardrailConfig,
): void {
  if (!config.policyMarker || !config.policyText) return;
  if (!Array.isArray(event.system)) return;
  const alreadyPresent = event.system.some((part) => {
    const text = asRecord(part)?.text;
    return typeof text === "string" && text.includes(config.policyMarker);
  });
  if (alreadyPresent) return;
  event.system.push({ type: "text", text: config.policyText });
}

export function destructiveCommandMatch(
  command: string,
  patterns: readonly string[],
): string | undefined {
  return patterns.find((pattern) => compile(pattern).test(command));
}

export function decidePermission(
  event: PermissionEventLike,
  config: GuardrailConfig,
): PermissionEventLike | undefined {
  if (event.effect === "deny") return undefined;

  let effect: PermissionEventLike["effect"] = event.effect;
  let message: string | undefined;

  if (config.protectedPaths.enabled && PATH_ACTIONS.has(event.action)) {
    const exposed = event.resources.some(
      (resource) =>
        !matchesAny(resource, config.protectedPaths.exceptions) &&
        matchesAny(resource, config.protectedPaths.patterns),
    );
    if (exposed) {
      effect = "deny";
      message = "Blocked by harness.global-guardrails protected-path policy.";
    }
  }

  if (
    effect !== "deny" &&
    config.destructiveCommands.enabled &&
    event.action === "shell"
  ) {
    const matched = destructiveCommandMatch(
      event.resources.join(" "),
      config.destructiveCommands.patterns,
    );
    if (matched) {
      effect = config.destructiveCommands.effect;
      message = config.destructiveCommands.message;
    }
  }

  if (effect === event.effect && message === undefined) return undefined;
  event.effect = effect;
  event.message = message;
  return event;
}

export function buildPermissionReviewPrompt(
  event: PermissionEventLike,
  messages: readonly unknown[],
  config: GuardrailConfig,
): string {
  const lines = [
    config.permissionReview.prompt,
    `Action: ${event.action}`,
    `Resources: ${event.resources.join(", ")}`,
    `Session: ${event.sessionID}`,
    "Recent context:",
    ...messages.slice(-8).map((message) => JSON.stringify(message)),
  ];
  return lines.join("\n");
}

export function parsePermissionDecision(
  text: string,
): PermissionDecision | undefined {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return undefined;

  try {
    const value = asRecord(JSON.parse(text.slice(start, end + 1)));
    if (!value) return undefined;
    const effect = value.effect;
    if (effect !== "allow" && effect !== "ask" && effect !== "deny") {
      return undefined;
    }
    return {
      effect,
      reason: typeof value.reason === "string"
        ? value.reason
        : "Reviewed by harness.global-guardrails.",
    };
  } catch {
    return undefined;
  }
}

export function lintCommandsFor(
  filePath: string,
  config: GuardrailConfig,
): string[][] {
  const dot = filePath.lastIndexOf(".");
  if (dot < 0) return [];
  return config.linters[filePath.slice(dot)] ?? [];
}

export function expandCommand(
  command: readonly string[],
  filePath: string,
): string[] {
  return command.map((part) => part.replaceAll("$FILE", filePath));
}

function collectPaths(value: unknown, output: string[], depth = 0): void {
  if (depth > 4 || output.length >= 20) return;
  if (Array.isArray(value)) {
    for (const item of value) collectPaths(item, output, depth + 1);
    return;
  }
  const record = asRecord(value);
  if (!record) return;
  for (const [key, item] of Object.entries(record)) {
    if (PATH_KEYS.has(key) && typeof item === "string") {
      if (item.length > 0) output.push(item);
      continue;
    }
    collectPaths(item, output, depth + 1);
  }
}

export function editedPaths(event: ToolEventLike): string[] {
  if (event.status !== "completed" || !EDIT_TOOLS.has(event.tool)) return [];
  const paths: string[] = [];
  collectPaths(event.input, paths);
  const result = asRecord(event.result);
  if (result) collectPaths(result.metadata, paths);
  return [...new Set(paths)];
}
