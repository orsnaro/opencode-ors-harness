import { Plugin } from "@opencode/plugin";
import {
  type GuardrailConfig,
  loadConfig,
  resolveGlobalConfigPath,
} from "./config.ts";
import {
  buildPermissionReviewPrompt,
  decidePermission,
  destructiveCommandMatch,
  editedPaths,
  expandCommand,
  injectPolicy,
  lintCommandsFor,
  parsePermissionDecision,
  type PermissionEventLike,
  type PromptEventLike,
  redactPrompt,
  type SystemEventLike,
  type ToolEventLike,
} from "./rules.ts";

const GLOBAL_CONFIG = resolveGlobalConfigPath();

async function readText(path: string): Promise<string | undefined> {
  try {
    return await Bun.file(path).text();
  } catch {
    return undefined;
  }
}

function warn(message: string, error?: unknown): void {
  console.error(`[harness.global-guardrails] ${message}`, error ?? "");
}

function appendResultWarning(event: ToolEventLike, warning: string): void {
  const result = event.result as { content?: unknown } | undefined;
  if (!result) return;
  const note = `\n\n[harness.global-guardrails] ${warning}`;
  if (typeof result.content === "string") {
    result.content += note;
  } else if (Array.isArray(result.content)) {
    result.content.push({ type: "text", text: note });
  } else {
    result.content = note;
  }
}

async function runLint(
  paths: readonly string[],
  config: GuardrailConfig,
  cwd: string,
): Promise<string[]> {
  const warnings: string[] = [];
  let executed = 0;

  for (const path of paths) {
    for (const command of lintCommandsFor(path, config)) {
      if (executed >= config.maxLintCommands) {
        warnings.push(
          `Lint limit reached (${config.maxLintCommands}); remaining checks were skipped.`,
        );
        return warnings;
      }
      executed += 1;
      const argv = expandCommand(command, path);
      try {
        const proc = Bun.spawn({
          cmd: argv,
          cwd,
          stdout: "pipe",
          stderr: "pipe",
        });
        const [code, stdout, stderr] = await Promise.all([
          proc.exited,
          new Response(proc.stdout).text(),
          new Response(proc.stderr).text(),
        ]);
        if (code !== 0) {
          const detail = (stderr || stdout).trim().split("\n").slice(0, 8).join(
            "\n",
          );
          warnings.push(
            `Lint failed for ${path}: ${argv.join(" ")}${
              detail ? `\n${detail}` : ""
            }`,
          );
        }
      } catch (error) {
        warnings.push(`Lint could not run for ${path}: ${String(error)}`);
      }
    }
  }
  return warnings;
}

export default Plugin.define({
  id: "harness.global-guardrails",
  async setup(ctx) {
    const projectDir = ctx.location.directory.replace(/\/+$/, "");
    const config = await loadConfig(
      GLOBAL_CONFIG,
      `${projectDir}/.opencode/global-guardrails.json`,
      readText,
    );

    try {
      await ctx.session.hook("prompt", (event) => {
        try {
          if (redactPrompt(event as PromptEventLike, config)) {
            event.metadata = {
              ...(event.metadata ?? {}),
              "harness.global-guardrails": { redacted: true },
            };
          }
        } catch (error) {
          warn("prompt hook failed", error);
        }
      });
    } catch (error) {
      warn("prompt hook registration failed", error);
    }

    for (const name of ["context", "compaction", "generate"] as const) {
      try {
        await ctx.session.hook(name, (event) => {
          try {
            injectPolicy(event as SystemEventLike, config);
          } catch (error) {
            warn(`${name} hook failed`, error);
          }
        });
      } catch (error) {
        warn(`${name} hook registration failed`, error);
      }
    }

    try {
      await ctx.permission.hook("evaluate", async (event) => {
        try {
          if (decidePermission(event as PermissionEventLike, config)) return;
          if (!config.permissionReview.enabled) return;
          if (!config.permissionReview.actions.includes(event.action)) return;

          const messages = await ctx.session.context({
            sessionID: event.sessionID,
          });
          const prompt = buildPermissionReviewPrompt(
            event as PermissionEventLike,
            messages,
            config,
          );
          const review = await ctx.generate.text({
            model: {
              providerID: config.permissionReview.providerID,
              id: config.permissionReview.modelID,
            },
            prompt,
          });
          const decision = parsePermissionDecision(review.text);
          if (decision) {
            event.effect = decision.effect;
            event.message = decision.reason;
          }
        } catch (error) {
          warn("permission hook failed", error);
        }
      });
    } catch (error) {
      warn("permission hook registration failed", error);
    }

    try {
      await ctx.shell.hook("create.before", (event) => {
        try {
          if (!config.destructiveCommands.enabled) return;
          if (config.destructiveCommands.effect !== "deny") return;
          const matched = destructiveCommandMatch(
            event.command,
            config.destructiveCommands.patterns,
          );
          if (matched) {
            event.command = config.destructiveCommands.replacementCommand;
            warn(`blocked shell command matching ${matched}`);
          }
        } catch (error) {
          warn("shell hook failed", error);
        }
      });
    } catch (error) {
      warn("shell hook registration failed", error);
    }

    try {
      await ctx.tool.hook("execute.after", async (event) => {
        try {
          if (event.status !== "completed") return;
          const paths = editedPaths(event as ToolEventLike);
          if (paths.length === 0) return;
          const warnings = await runLint(paths, config, ctx.location.directory);
          if (warnings.length > 0) {
            appendResultWarning(event as ToolEventLike, warnings.join("\n\n"));
          }
        } catch (error) {
          warn("tool hook failed", error);
        }
      });
    } catch (error) {
      warn("tool hook registration failed", error);
    }
  },
});
