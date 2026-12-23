import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { errorLogPath, logError } from "../src/error-log.js";

async function withTempDir(run) {
  const dir = await mkdtemp(join(tmpdir(), "deepgram-flux-log-"));
  try {
    return await run(dir);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test("errorLogPath places the plugin log beside OpenCode's log directory", () => {
  assert.equal(
    errorLogPath({ XDG_DATA_HOME: "/tmp/xdg-data" }),
    "/tmp/xdg-data/opencode/log/deepgram-flux-voice.log",
  );
});

test("logError creates the log directory and appends a timestamped single-line entry", async () => {
  await withTempDir(async (dir) => {
    const path = join(dir, "nested", "deepgram-flux-voice.log");
    await logError("connect ECONNREFUSED\nsecond line", { path });

    const contents = await readFile(path, "utf8");
    assert.match(
      contents,
      /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z connect ECONNREFUSED second line\n$/,
    );
    assert.equal(Number.isNaN(Date.parse(contents.slice(0, 24))), false);
  });
});

test("logError keeps the log bounded by rotating to one backup file", async () => {
  await withTempDir(async (dir) => {
    const path = join(dir, "deepgram-flux-voice.log");
    const first = "a".repeat(60);
    const second = "b".repeat(60);

    await logError(first, { path, maxBytes: 100 });
    assert.equal((await readFile(path, "utf8")).includes(first), true);

    await logError(second, { path, maxBytes: 100 });
    assert.equal((await readFile(`${path}.1`, "utf8")).includes(first), true);
    assert.equal((await readFile(path, "utf8")).includes(second), true);
    assert.equal((await readFile(path, "utf8")).includes(first), false);
  });
});

test("logError never throws when the log path cannot be written", async () => {
  await withTempDir(async (dir) => {
    const blocker = join(dir, "not-a-directory");
    await writeFile(blocker, "x");

    await logError("write failure", { path: join(blocker, "error.log") });
  });
});
