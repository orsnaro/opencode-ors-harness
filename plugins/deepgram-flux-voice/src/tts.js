import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildPiperArgs } from "./tts-text.js";
import { ttsDefaults } from "./config.js";

function defaultRunner(command, args, signal) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { signal });
    let stderr = "";
    child.stderr?.on("data", (chunk) => {
      stderr += chunk.toString();
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve();
      else {reject(
          new Error(`piper exited with code ${code}: ${stderr}`.trim()),
        );}
    });
  });
}

function defaultPlay(player, wavPath, signal) {
  return new Promise((resolve, reject) => {
    const child = spawn(player, [wavPath], { signal });
    let stderr = "";
    child.stderr?.on("data", (chunk) => {
      stderr += chunk.toString();
    });
    child.on("error", reject);
    child.on("close", (code) => {
      if (code === 0) resolve();
      else {reject(
          new Error(`player exited with code ${code}: ${stderr}`.trim()),
        );}
    });
  });
}

function defaultTempFile() {
  return join(tmpdir(), `piper-tts-${randomUUID()}.wav`);
}

async function defaultRemoveFile(path) {
  await rm(path, { force: true });
}

async function defaultWriteTextFile(path, text) {
  await writeFile(path, text, "utf8");
}

export class TtsController {
  constructor(options = {}) {
    const defaults = ttsDefaults();
    this.modelPath = options.modelPath ?? defaults.modelPath;
    this.python = options.python ?? defaults.python;
    this.player = options.player ?? defaults.player;
    this.runner = options.runner ?? defaultRunner;
    this.play = options.play ??
      ((wavPath, signal) => defaultPlay(this.player, wavPath, signal));
    this.tempFile = options.tempFile ?? defaultTempFile;
    this.removeFile = options.removeFile ?? defaultRemoveFile;
    this.writeTextFile = options.writeTextFile ?? defaultWriteTextFile;
    this.onStatus = options.onStatus ?? (() => {});
    this._state = "idle";
    this._active = new Set();
  }

  get state() {
    return this._state;
  }

  _setState(phase) {
    this._state = phase;
    this.onStatus(phase);
  }

  async speak(text) {
    if (this._active.size > 0) {
      throw new Error("speech already in progress");
    }
    const abort = new AbortController();
    let resolveDone;
    const done = new Promise((resolve) => {
      resolveDone = resolve;
    });
    const run = { controller: abort, done };
    this._active.add(run);

    let wavPath;
    let inputPath;
    try {
      this._setState("synthesizing");
      wavPath = await this.tempFile();
      inputPath = `${wavPath}.txt`;
      await this.writeTextFile(inputPath, text);
      await this.runner(
        this.python,
        buildPiperArgs(this.modelPath, wavPath, inputPath),
        abort.signal,
      );
      if (!abort.signal.aborted) {
        this._setState("playing");
        await this.play(wavPath, abort.signal);
      }
      this._setState("idle");
    } catch (error) {
      if (abort.signal.aborted) {
        this._setState("idle");
        return;
      }
      this._setState("error");
      throw error;
    } finally {
      this._active.delete(run);
      for (const path of [wavPath, inputPath]) {
        if (!path) continue;
        try {
          await this.removeFile(path);
        } catch {
          // cleanup is best-effort and must not mask the speak result
        }
      }
      resolveDone();
    }
  }

  async stop() {
    const runs = [...this._active];
    for (const run of runs) run.controller.abort();
    await Promise.all(runs.map((run) => run.done));
  }
}
