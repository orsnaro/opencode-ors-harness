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
