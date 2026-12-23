import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const agentsDir = path.join(root, "agents");

const FREE_MODEL = "opencode/deepseek-v4.1-flash-free#max";
const PAID_MODEL = "opencode-go/deepseek-v4.1-flash#max";
const GPT_HIGH = "openai/gpt-6.3-astra#high";
const GPT_XHIGH = "openai/gpt-6.3-astra#xhigh";
const GPT_MAX = "openai/gpt-6.3-astra#max";

const PRIMARY_AGENTS = [
  "build.md",
  "plan.md",
  "plan+.md",
  "plan++.md",
  "chatter.md",
];

const AGENT_FILES = [
  ...PRIMARY_AGENTS,
  "coder-free.md",
  "coder-paid.md",
  "coder-inherit.md",
  "tester-free.md",
  "tester-paid.md",
  "tester-inherit.md",
  "investigator-free.md",
  "investigator-paid.md",
  "investigator-inherit.md",
  "reviewer-free.md",
  "reviewer-paid.md",
  "reviewer-inherit.md",
  "plan-final-reviewer.md",
  "implementation-final-reviewer.md",
];

const COMMAND_FILES = [
  "bro.md",
  "how.md",
  "secret-scan.md",
  "sharpen.md",
  "teach.md",
  "unslop.md",
  "why.md",
];

const SKILL_DIRS = ["calendar", "hex", "muse-bridge"];

const EXPECTED_FILE_MODELS = {
  "plan+.md": GPT_XHIGH,
  "plan++.md": GPT_MAX,
  "chatter.md": PAID_MODEL,
  "coder-free.md": FREE_MODEL,
  "tester-free.md": FREE_MODEL,
  "investigator-free.md": FREE_MODEL,
  "reviewer-free.md": FREE_MODEL,
  "coder-paid.md": PAID_MODEL,
  "tester-paid.md": PAID_MODEL,
  "investigator-paid.md": PAID_MODEL,
  "reviewer-paid.md": PAID_MODEL,
  "plan-final-reviewer.md": GPT_XHIGH,
  "implementation-final-reviewer.md": GPT_XHIGH,
};

const NO_FILE_MODEL = [
  "build.md",
  "plan.md",
  "coder-inherit.md",
  "tester-inherit.md",
  "investigator-inherit.md",
  "reviewer-inherit.md",
];

const EXPECTED_CONFIG_AGENTS = {
  general: "opencode/deepseek-v4.1-flash-free",
  explore: "opencode/deepseek-v4.1-flash-free",
  plan: GPT_HIGH,
  build: GPT_HIGH,
};

const EXPECTED_PROVIDER_MODELS = {
  beatapi: [
    "deepseek-v4.1-flash-free",
    "glm-5.3-flash-free",
    "hy4-flash-free",
    "deepseek-v4.1-flash",
    "glm-5.3-flash",
    "glm-5.4",
    "gpt-6.2-sol",
    "gpt-6-luna",
    "gpt-6.1-terra",
    "claude-sonnet-5-5",
    "claude-opus-5-5",
    "gemini-3.7-flash",
    "kimi-k3",
    "mimo-v2.6-flash",
    "minimax-m4",
    "grok-4.7",
  ],
  orcarouter: ["deepseek/deepseek-v4.1-flash"],
  tokenrouter: [
    "deepseek/deepseek-v4.1-flash",
    "deepseek/deepseek-v4.1-flash-1017-free",
  ],
  sandbase: ["deepseek/deepseek-v4.1-flash:free"],
  fortytwo: ["deepseek/deepseek-v4.1-flash-1017:free"],
  freemodel: [
    "claude-opus-4-6",
    "claude-opus-4-7",
    "claude-opus-4-8",
    "claude-haiku-4-5-20251001",
    "claude-sonnet-4-6",
    "claude-haiku-5.5",
    "deepseek-v4.1-flash-1017",
    "glm-5.3-flash",
    "gpt-6-luna",
    "gpt-6.2-astra",
    "grok-4.7",
  ],
  tokenharbor: [
    "deepseek-v4.1-flash-1214",
    "glm-5.4",
    "gpt-6.3-astra",
    "gpt-6.3-astra-fast",
    "minimax-m4",
    "muse-ember-1.1",
    "muse-ember-1.1:free",
    "qwen4-35b-a3b",
    "step-5",
  ],
  packetai: [
    "deepseek-ai-deepseek-v4-1-flash-1017",
    "nvidia-deepseek-v4-1-flash-nvfp4",
    "minimaxai-minimax-m3-1-flash",
    "qwen-qwen2-5-1-5b-instruct",
  ],
  muse: ["muse-chat"],
  inferaft: ["deepseek-v4.1-flash"],
};

const PROVIDER_IDS = Object.keys(EXPECTED_PROVIDER_MODELS);

const EXPECTED_FORMATTER = {
  prettier: { disabled: true },
  oxfmt: { disabled: true },
  biome: { disabled: true },
  ruff: { disabled: true },
  uv: { disabled: true },
  deno: {
    command: ["deno", "fmt", "$FILE"],
    extensions: [
      ".ts",
      ".tsx",
      ".js",
      ".jsx",
      ".mjs",
      ".cjs",
      ".mts",
      ".cts",
      ".json",
      ".jsonc",
      ".md",
    ],
  },
};

const EXPECTED_GUARDRAIL_LINTERS = {
  ".ts": [["deno", "lint", "$FILE"]],
  ".tsx": [["deno", "lint", "$FILE"]],
  ".js": [["deno", "lint", "$FILE"]],
  ".jsx": [["deno", "lint", "$FILE"]],
  ".mjs": [["deno", "lint", "$FILE"]],
  ".cjs": [["deno", "lint", "$FILE"]],
  ".mts": [["deno", "lint", "$FILE"]],
  ".cts": [["deno", "lint", "$FILE"]],
  ".json": [["jq", "empty", "$FILE"]],
  ".py": [["python3", "-m", "py_compile", "$FILE"]],
};

const PLUGIN_FILES = [
  "plugins/global-guardrails/config.ts",
  "plugins/global-guardrails/index.ts",
  "plugins/global-guardrails/rules.ts",
  "plugins/global-guardrails/README.md",
  "plugins/global-guardrails/test/rules.test.ts",
  "plugins/plan-autosave/index.ts",
  "plugins/plan-autosave/rules.ts",
  "plugins/plan-autosave/test/autosave.test.ts",
  "global-guardrails.json",
  "presets/deno-formatter.json",
  "presets/deno-guardrail-linters.json",
];

const readJson = (name) =>
  JSON.parse(fs.readFileSync(path.join(root, name), "utf8"));

const readAgent = (name) => fs.readFileSync(path.join(agentsDir, name), "utf8");

const frontmatter = (text) => {
  const match = text.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  assert.ok(match, "frontmatter block present");
  return match[1];
};

const frontmatterField = (text, name) => {
  const match = frontmatter(text).match(new RegExp(`^${name}:\\s*(.*)$`, "m"));
  if (!match) return null;
  return match[1].trim().replace(/^["']|["']$/g, "");
};

test("agents directory contains exactly the 19 agents with expected modes", () => {
  assert.deepEqual(fs.readdirSync(agentsDir).sort(), [...AGENT_FILES].sort());
  for (const file of AGENT_FILES) {
    const expectedMode = PRIMARY_AGENTS.includes(file) ? "primary" : "subagent";
    assert.equal(frontmatterField(readAgent(file), "mode"), expectedMode, file);
  }
});

test("agent model selectors and variants are exact", () => {
  for (const [file, selector] of Object.entries(EXPECTED_FILE_MODELS)) {
    assert.equal(frontmatterField(readAgent(file), "model"), selector, file);
  }
  for (const file of NO_FILE_MODEL) {
    const text = readAgent(file);
    assert.equal(frontmatterField(text, "model"), null, file);
    assert.doesNotMatch(text, /^model:/m, `${file} model line`);
  }
});

test("opencode.json preserves core sections and omits formatter", () => {
  const config = readJson("opencode.json");
  for (
    const key of [
      "$schema",
      "plugins",
      "mcp",
      "compaction",
      "agents",
      "permissions",
      "policies",
      "providers",
    ]
  ) {
    assert.ok(Object.hasOwn(config, key), `missing ${key}`);
  }
  assert.equal(Object.hasOwn(config, "formatter"), false);
});

test("presets keep optional Deno formatter and guardrail linters", () => {
  assert.deepEqual(readJson("presets/deno-formatter.json"), EXPECTED_FORMATTER);
  assert.deepEqual(readJson("presets/deno-guardrail-linters.json"), {
    linters: EXPECTED_GUARDRAIL_LINTERS,
    maxLintCommands: 4,
  });
  const core = readJson("opencode.json");
  assert.equal(Object.hasOwn(core, "formatter"), false);
  const guardrails = readJson("global-guardrails.json");
  assert.deepEqual(guardrails.linters, {});
  assert.equal(guardrails.maxLintCommands, 4);
});

test("global-guardrails.json uses sanitized harness defaults", () => {
  const config = readJson("global-guardrails.json");
  assert.equal(config.policyMarker, "<harness-global-guardrails>");
  assert.match(config.policyText, /^<harness-global-guardrails>\n/);
  assert.match(config.policyText, /\n<\/harness-global-guardrails>$/);
  assert.equal(config.permissionReview.enabled, false);
  assert.match(
    config.destructiveCommands.message,
    /harness\.global-guardrails/,
  );
  assert.match(
    config.destructiveCommands.replacementCommand,
    /harness\.global-guardrails/,
  );
  assert.deepEqual(config.protectedPaths.exceptions, [
    "(^|/)\\.env\\.example$",
  ]);

  const matches = (pattern, value) => new RegExp(pattern).test(value);
  for (
    const value of [
      "/tmp/test-home/.ssh/id_rsa",
      "/tmp/test-home/secret.key",
      "/tmp/test-home/project/.env",
      "/tmp/test-home/.config/opencode/service.json",
      "/tmp/test-home/.config/opencode/local.key",
      "/tmp/test-home/.config/opencode/local.env",
    ]
  ) {
    assert.ok(
      config.protectedPaths.patterns.some((pattern) => matches(pattern, value)),
      `protected path should match ${value}`,
    );
  }
  assert.ok(
    config.protectedPaths.exceptions.some((pattern) =>
      matches(pattern, "/tmp/test-home/project/.env.example")
    ),
    ".env.example exception should match",
  );

  const opencodePattern = config.protectedPaths.patterns.find((pattern) =>
    pattern.includes("\\.config/opencode/")
  );
  assert.ok(opencodePattern, "opencode config path pattern");
  for (const fragment of ["key", "env", "service\\.json"]) {
    assert.ok(
      opencodePattern.includes(fragment),
      `generic opencode pattern includes ${fragment}`,
    );
  }
});

test("guardrail and autosave files use harness namespaces and portable paths", () => {
  for (const file of PLUGIN_FILES) {
    const text = fs.readFileSync(path.join(root, file), "utf8");
    assert.doesNotMatch(text, /\/home\//, `${file} absolute home path`);
    assert.doesNotMatch(text, /\.bak/, `${file} backup reference`);
    for (const match of text.matchAll(/([\w-]+)\.global-guardrails/g)) {
      assert.equal(match[0], "harness.global-guardrails", `${file} namespace`);
    }
    for (const match of text.matchAll(/<([\w-]+)-global-guardrails>/g)) {
      assert.equal(match[0], "<harness-global-guardrails>", `${file} marker`);
    }
    for (const match of text.matchAll(/([\w-]+)\.plan-autosave/g)) {
      assert.equal(match[0], "harness.plan-autosave", `${file} namespace`);
    }
  }
});

test("opencode.json agent overrides keep expected selectors", () => {
  const config = readJson("opencode.json");
  assert.deepEqual(
    Object.keys(config.agents).sort(),
    Object.keys(EXPECTED_CONFIG_AGENTS).sort(),
  );
  for (const [name, selector] of Object.entries(EXPECTED_CONFIG_AGENTS)) {
    assert.equal(config.agents[name].model, selector, name);
  }
});

test("opencode.json providers use env placeholders and preserve model entries", () => {
  const config = readJson("opencode.json");
  assert.deepEqual(
    Object.keys(config.providers).sort(),
    [...PROVIDER_IDS].sort(),
  );
  for (const id of PROVIDER_IDS) {
    const provider = config.providers[id];
    const upper = id.toUpperCase();
    assert.equal(
      provider.settings?.baseURL,
      `{env:OPENCODE_${upper}_BASE_URL}`,
      `${id} baseURL`,
    );
    assert.equal(
      provider.settings?.apiKey,
      `{env:OPENCODE_${upper}_API_KEY}`,
      `${id} apiKey`,
    );
    assert.doesNotMatch(
      JSON.stringify(provider),
      /https?:\/\//,
      `${id} literal URL`,
    );
    assert.deepEqual(
      Object.keys(provider.models ?? {}),
      EXPECTED_PROVIDER_MODELS[id],
      `${id} models`,
    );
  }
});

test("opencode.json Google Calendar MCP command is portable", () => {
  const config = readJson("opencode.json");
  const server = config.mcp?.servers?.["google-calendar"];
  assert.ok(server, "google-calendar MCP server");
  assert.equal(server.type, "local");
  assert.ok(Array.isArray(server.command));
  assert.match(server.command.join(" "), /GOOGLE_CALENDAR_MCP_COMMAND/);
});

test("cli.json keeps relative plugin path and exact options", () => {
  const cli = readJson("cli.json");
  assert.equal(cli.plugins.length, 1);
  assert.equal(cli.plugins[0].package, "./plugins/deepgram-flux-voice");
  assert.deepEqual(cli.plugins[0].options, {
    model: "flux-general-en",
    hotkey: "ctrl+shift+space",
    autoSubmit: false,
    sampleRate: 16000,
    chunkMs: 80,
    eotTimeoutMs: 60000,
    maxRecordingMs: 600000,
  });
});

test("AGENTS.md and created config files are sanitized", () => {
  const agentsMd = fs.readFileSync(path.join(root, "AGENTS.md"), "utf8");
  const lines = agentsMd.trimEnd().split("\n");
  assert.equal(
    lines.at(-1),
    "- Calendar writes: follow the `calendar` skill.",
  );

  const files = [
    "opencode.json",
    "cli.json",
    "AGENTS.md",
    ...AGENT_FILES.map((file) => `agents/${file}`),
  ];
  for (const file of files) {
    const text = fs.readFileSync(path.join(root, file), "utf8");
    assert.doesNotMatch(text, /\/home\//, `${file} absolute home path`);
    for (const match of text.matchAll(/([\w-]+)\.plan-autosave/g)) {
      assert.equal(match[0], "harness.plan-autosave", `${file} namespace`);
    }
  }
});

test("commands directory contains exactly the 7 command files", () => {
  assert.deepEqual(
    fs.readdirSync(path.join(root, "commands")).sort(),
    [...COMMAND_FILES].sort(),
  );
});

test("secret-scan command uses the portable manual scan hook", () => {
  const text = fs.readFileSync(
    path.join(root, "commands", "secret-scan.md"),
    "utf8",
  );
  assert.ok(
    text.includes(
      'bash "${XDG_CONFIG_HOME:-$HOME/.config}/opencode/hooks/manual-scan.sh" 2>&1',
    ),
    "portable manual scan command",
  );
  assert.match(text, /XDG_CONFIG_HOME/);
  assert.match(text, /opencode\/hooks\/manual-scan\.sh/);
  assert.doesNotMatch(text, /\/home\//);
});

test("skills directory contains exactly calendar, hex, and muse-bridge", () => {
  const skillsDir = path.join(root, "skills");
  const entries = fs.readdirSync(skillsDir, { withFileTypes: true });
  assert.deepEqual(
    entries.map((entry) => entry.name).sort(),
    [...SKILL_DIRS].sort(),
  );
  for (const entry of entries) {
    assert.ok(entry.isDirectory(), `${entry.name} directory`);
    assert.ok(
      fs.existsSync(path.join(skillsDir, entry.name, "SKILL.md")),
      `${entry.name}/SKILL.md`,
    );
  }
  for (const name of SKILL_DIRS) {
    const text = fs.readFileSync(
      path.join(skillsDir, name, "SKILL.md"),
      "utf8",
    );
    assert.equal(frontmatterField(text, "name"), name, `${name} name`);
  }
});

test("calendar and muse-bridge skills are sanitized", () => {
  for (const name of ["calendar", "muse-bridge"]) {
    const file = `skills/${name}/SKILL.md`;
    const text = fs.readFileSync(path.join(root, file), "utf8");
    assert.doesNotMatch(
      text,
      /\b(?:\d{1,3}\.){3}\d{1,3}\b/,
      `${file} IPv4 address`,
    );
    assert.doesNotMatch(text, /\.ts\.net\b/i, `${file} tailnet hostname`);
    assert.doesNotMatch(text, /\/home\//, `${file} absolute home path`);
    assert.doesNotMatch(text, /https?:\/\//i, `${file} literal endpoint`);
    assert.doesNotMatch(
      text,
      /\b(?:acc|acct|ses|sess|msg|usr|user)_[A-Za-z0-9]{4,}\b/,
      `${file} fixed identifier`,
    );
    assert.doesNotMatch(text, /\bS-\d+\b/, `${file} fixed account ID`);
    assert.doesNotMatch(
      text,
      /\b(?:localhost|(?:[A-Za-z0-9-]+\.)+[A-Za-z]{2,}):\d{2,5}\b/i,
      `${file} fixed port`,
    );
  }
});

test("calendar and muse-bridge skills document required settings", () => {
  const calendar = fs.readFileSync(
    path.join(root, "skills", "calendar", "SKILL.md"),
    "utf8",
  );
  assert.match(calendar, /~\/\.config\/opencode\/calendar\.local\.md/);
  assert.match(calendar, /timezone/i);
  assert.match(calendar, /credential/i);

  const muse = fs.readFileSync(
    path.join(root, "skills", "muse-bridge", "SKILL.md"),
    "utf8",
  );
  for (
    const env of [
      "MUSE_BRIDGE_URL",
      "MUSE_BRIDGE_API_KEY",
      "MUSE_BRIDGE_KEY_FILE",
      "OPENCODE_SERVE_URL",
      "OPENCODE_SERVE_PASSWORD",
    ]
  ) {
    assert.match(muse, new RegExp(`\\b${env}\\b`), env);
  }
  assert.match(muse, /missing/i);
  assert.match(muse, /never (?:print|log)/i);
});

test("docs/stt.md documents Hex primary and Deepgram fallback", () => {
  const text = fs.readFileSync(path.join(root, "docs", "stt.md"), "utf8");
  assert.match(text, /Hex primary/);
  assert.match(text, /Deepgram fallback/);
  assert.match(text, /not automatic failover/);
  assert.match(text, /OpenCode voice plugin/);
  for (const env of ["DEEPGRAM_API_KEY", "DEEPGRAM_KEY_PATH"]) {
    assert.match(text, new RegExp(`\\b${env}\\b`), env);
  }
});

test("templates parse and freeze policy declares version 1 and protected paths", () => {
  const templatesDir = path.join(root, "templates");
  const policy = JSON.parse(
    fs.readFileSync(path.join(templatesDir, "freeze-policy.json"), "utf8"),
  );
  assert.equal(policy.version, 1);
  assert.ok(Array.isArray(policy.protected_paths));
  assert.ok(policy.protected_paths.length > 0);
  assert.equal(
    new Set(policy.protected_paths).size,
    policy.protected_paths.length,
  );
  for (const entry of policy.protected_paths) {
    assert.equal(typeof entry, "string");
    assert.ok(!path.isAbsolute(entry) && !entry.includes("\\"));
    const segments = entry.split("/");
    assert.ok(!segments.includes(".") && !segments.includes(".."));
  }

  const starter = fs.readFileSync(
    path.join(templatesDir, "freeze-starter.md"),
    "utf8",
  );
  assert.ok(starter.trim().length > 0);
  assert.match(starter, /## Contract freeze/);
  assert.equal((starter.match(/^```/gm) ?? []).length % 2, 0);
});

test("new command, skill, template, and STT files avoid personal paths", () => {
  const files = [
    ...COMMAND_FILES.map((file) => `commands/${file}`),
    ...SKILL_DIRS.map((name) => `skills/${name}/SKILL.md`),
    "templates/freeze-policy.json",
    "templates/freeze-starter.md",
    "docs/stt.md",
  ];
  for (const file of files) {
    const text = fs.readFileSync(path.join(root, file), "utf8");
    assert.doesNotMatch(text, /\/home\//, `${file} absolute home path`);
  }
});

const REQUIRED_ENV = [
  "OPENCODE_API_KEY",
  "OPENCODE_BEATAPI_BASE_URL",
  "OPENCODE_BEATAPI_API_KEY",
  "OPENCODE_FREEMODEL_BASE_URL",
  "OPENCODE_FREEMODEL_API_KEY",
  "OPENCODE_PACKETAI_BASE_URL",
  "OPENCODE_PACKETAI_API_KEY",
  "OPENCODE_MUSE_BASE_URL",
  "OPENCODE_MUSE_API_KEY",
  "OPENCODE_INFERAFT_BASE_URL",
  "OPENCODE_INFERAFT_API_KEY",
  "OPENCODE_ORCAROUTER_BASE_URL",
  "OPENCODE_ORCAROUTER_API_KEY",
  "OPENCODE_TOKENROUTER_BASE_URL",
  "OPENCODE_TOKENROUTER_API_KEY",
  "OPENCODE_SANDBASE_BASE_URL",
  "OPENCODE_SANDBASE_API_KEY",
  "OPENCODE_FORTYTWO_BASE_URL",
  "OPENCODE_FORTYTWO_API_KEY",
  "OPENCODE_TOKENHARBOR_BASE_URL",
  "OPENCODE_TOKENHARBOR_API_KEY",
  "GOOGLE_CALENDAR_MCP_COMMAND",
  "DEEPGRAM_API_KEY",
  "DEEPGRAM_KEY_PATH",
  "PIPER_MODEL_PATH",
  "PIPER_PYTHON",
  "PIPER_PLAYER",
  "MUSE_BRIDGE_URL",
  "MUSE_BRIDGE_API_KEY",
  "MUSE_BRIDGE_KEY_FILE",
  "OPENCODE_SERVE_URL",
  "OPENCODE_SERVE_PASSWORD",
  "BRAINSTORM_PROJECT_ROOT",
  "BRAINSTORM_RUNTIME_BIN",
  "BRAINSTORM_SESSION_ROOT",
  "GITLEAKS_BIN",
  "GITLEAKS_CONFIG",
  "HARNESS_BANNED_TERMS",
];

test("anonymous project-local example exists and safely overrides guardrails", () => {
  const exampleDir = path.join(root, "examples", "project-local");
  for (
    const file of ["AGENTS.md", "README.md", ".opencode/global-guardrails.json"]
  ) {
    assert.ok(fs.existsSync(path.join(exampleDir, file)), file);
  }
  const override = readJson(
    "examples/project-local/.opencode/global-guardrails.json",
  );
  assert.equal(override.maxLintCommands, 1);
  assert.ok(override.linters && typeof override.linters === "object");
  assert.ok(Object.keys(override.linters).length > 0);
  assert.equal(Object.hasOwn(override, "destructivePatterns"), false);
  assert.equal(Object.hasOwn(override, "policyText"), false);
  const global = readJson("global-guardrails.json");
  assert.ok(override.maxLintCommands < global.maxLintCommands);

  for (
    const file of ["AGENTS.md", "README.md", ".opencode/global-guardrails.json"]
  ) {
    const text = fs.readFileSync(path.join(exampleDir, file), "utf8");
    assert.doesNotMatch(text, /\/home\//, `${file} absolute home path`);
    assert.doesNotMatch(text, /https?:\/\//, `${file} endpoint`);
    assert.doesNotMatch(text, /\.ts\.net\b/i, `${file} private hostname`);
    assert.doesNotMatch(
      text,
      /\b(?:10|100\.(?:6[4-9]|[7-9][0-9]|1[01][0-9]|12[0-7])|192\.168|172\.(?:1[6-9]|2[0-9]|3[01]))\.\d+\.\d+\b/,
      `${file} private IP`,
    );
    assert.doesNotMatch(
      text,
      /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/,
      `${file} email`,
    );
  }
});

test("README and SECURITY document setup, hooks, credentials, STT, and verification", () => {
  const readme = fs.readFileSync(path.join(root, "README.md"), "utf8");
  const flatReadme = readme.replace(/\s+/g, " ");
  for (
    const marker of [
      "./install.sh --dry-run",
      "./install.sh",
      "git pull && ./install.sh",
      "--uninstall",
      "--git-hooks",
      "OpenCode-Version: 2.6.4 (TUI)",
      "/connect",
      "manual-scan.sh",
      "Hex primary",
      "Deepgram fallback",
      "not automatic failover",
      "presets/deno-formatter.json",
      "presets/deno-guardrail-linters.json",
      "examples/project-local",
      "backup",
      "unmanaged",
      "docs/verification.md",
      "docs/stt.md",
      "docs/opencode-version.md",
      "credential manager",
    ]
  ) {
    assert.ok(flatReadme.includes(marker), `README missing ${marker}`);
  }

  const security = fs.readFileSync(path.join(root, "SECURITY.md"), "utf8");
  const flatSecurity = security.replace(/\s+/g, " ");
  for (
    const marker of [
      "gitleaks",
      "HARNESS_BANNED_TERMS",
      "manual-scan.sh",
      "core.hooksPath",
      ".gitleaksignore",
      "credential manager",
    ]
  ) {
    assert.ok(flatSecurity.includes(marker), `SECURITY missing ${marker}`);
  }
  assert.match(security, /fail[- ]closed/i);

  for (const file of ["README.md", "SECURITY.md"]) {
    const text = fs.readFileSync(path.join(root, file), "utf8");
    assert.doesNotMatch(text, /\/home\//, `${file} absolute home path`);
    assert.doesNotMatch(text, /\.ts\.net\b/i, `${file} private hostname`);
  }
});

test(".env.example documents every required name once with empty values", () => {
  const text = fs.readFileSync(path.join(root, ".env.example"), "utf8");
  const assignments = new Map();
  for (const line of text.split(/\r?\n/)) {
    if (line.trimStart().startsWith("#")) continue;
    const match = line.match(/^([A-Z][A-Z0-9_]*)=(.*)$/);
    if (!match) continue;
    const [, name, value] = match;
    assignments.set(name, (assignments.get(name) ?? 0) + 1);
    assert.equal(value, "", `${name} must have an empty value`);
  }
  for (const name of REQUIRED_ENV) {
    assert.equal(assignments.get(name), 1, `${name} must appear once`);
  }
  for (const [name, count] of assignments) {
    assert.equal(count, 1, `${name} must appear once`);
  }
});
