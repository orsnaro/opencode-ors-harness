import { spawn } from "node:child_process";
import { normalizeOptions, resolveApiKey } from "./config.js";
import { buildListenUrl, finalizeFrame } from "./deepgram.js";
import { chunkPcm } from "./audio.js";
import { buildRecorderArgs } from "./recorder.js";
import { buildClipboardCommand } from "./clipboard.js";
import { soundCommand } from "./sounds.js";
import { connectWebSocket } from "./ws-client.js";
import { TranscriptAggregator } from "./transcript.js";

function run(command, args, input = null, spawnCommand = spawn) {
  return new Promise((resolve, reject) => {
    const child = spawnCommand(command, args, {
      stdio: ["pipe", "ignore", "ignore"],
    });
    child.on("error", reject);
    child.on(
      "close",
      (code) =>
        code === 0 ? resolve() : reject(new Error(`${command} exited ${code}`)),
    );
    child.stdin?.on?.("error", reject);
    if (input === null) child.stdin?.end();
    else {
      child.stdin?.write(input);
      child.stdin?.end();
    }
  });
}

async function defaultPlayCue(state, options, spawnCommand = spawn) {
  const command = soundCommand(
    state,
    options.soundDir,
    options.soundPlayer ?? "paplay",
  );
  if (!command) return;
  try {
    await run(command[0], command.slice(1), null, spawnCommand);
  } catch {
    // A missing sound player must not abort dictation.
  }
}

async function defaultCopyText(text, options, spawnCommand = spawn) {
  const command = buildClipboardCommand(options.clipboardPlayer);
  await run(command[0], command.slice(1), text, spawnCommand);
}

function defaultSpawnRecorder(options, spawnCommand = spawn) {
  const child = spawnCommand("ffmpeg", buildRecorderArgs(options.sampleRate), {
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stderr.on("data", () => {});
  return child;
}

export class DictationController {
  constructor(options = {}, deps = {}) {
    this.options = normalizeOptions({
      soundDir: new URL("../sounds/", import.meta.url).pathname,
      ...options,
    });
    this.deps = {
      resolveApiKey,
      connect: connectWebSocket,
      spawnRecorder: defaultSpawnRecorder,
      playCue: defaultPlayCue,
      copyText: defaultCopyText,
      spawn,
      toast: async () => {},
      now: Date.now,
      setInterval,
      clearInterval,
      setTimeout,
      clearTimeout,
      ...deps,
    };
    this.state = "idle";
    this.session = null;
    this.onStatus = () => {};
  }

  setStatusListener(listener) {
    this.onStatus = listener;
  }

  #emit(phase, text = "", elapsedMs = 0) {
    this.onStatus?.({ phase, text, elapsedMs, state: this.state });
  }

  async #cue(state) {
    await this.deps.playCue(state, this.options, this.deps.spawn);
  }

  #capturePaste(session) {
    try {
      const paste = this.deps.preparePaste?.();
      if (typeof paste === "function") session.paste = paste;
    } catch {
      // A stale UI context must fall back to the manual Ctrl+V hint.
    }
  }

  #runPreparedPaste(session) {
    const paste = session.paste;
    session.paste = null;
    if (!paste) return false;
    try {
      return paste() === true;
    } catch {
      return false;
    }
  }

  #elapsed(session) {
    return session.startedAt ? this.deps.now() - session.startedAt : 0;
  }

  #refreshStatus(session) {
    const text = session.aggregator.partial() || session.aggregator.finalText();
    const phase = session.limitWarning && this.state === "recording"
      ? "warning"
      : this.state === "finalizing"
      ? "transcribing"
      : "recording";
    this.#emit(phase, text, this.#elapsed(session));
  }

  #clearLimitTimers(session) {
    for (const key of ["warningTimer", "maxTimer"]) {
      const timer = session[key];
      if (timer !== null && timer !== undefined) {
        this.deps.clearTimeout(timer);
        session[key] = null;
      }
    }
  }

  #scheduleLimitTimers(session) {
    const maxMs = this.options.maxRecordingMs;
    if (!(maxMs > 0)) return;

    const warningMs = maxMs - 60000;
    if (warningMs > 0) {
      session.warningTimer = this.deps.setTimeout(() => {
        if (this.session !== session || this.state !== "recording") return;
        session.limitWarning = true;
        this.#refreshStatus(session);
        void this.deps.toast("Dictation will auto-stop in 1 minute", "warning");
      }, warningMs);
    }

    session.maxTimer = this.deps.setTimeout(() => {
      if (this.session !== session || this.state !== "recording") return;
      void this.deps.toast(
        "Auto-stopping at the 10-minute recording limit",
        "warning",
      );
      void this.stop();
    }, maxMs);
  }

  async start(onStatus) {
    if (onStatus) this.onStatus = onStatus;
    if (this.state !== "idle") return;

    this.state = "connecting";
    this.#emit("connecting");
    const session = {
      socket: null,
      recorder: null,
      timer: null,
      warningTimer: null,
      maxTimer: null,
      limitWarning: false,
      aggregator: new TranscriptAggregator(),
      startedAt: 0,
      turnActive: false,
      dirtySinceFinal: false,
      finalWaiters: [],
      intentionalClose: false,
      aborted: false,
      paste: null,
    };
    this.session = session;
    this.#capturePaste(session);

    try {
      const key = this.deps.resolveApiKey(this.options, process.env);
      await this.deps.connect(
        buildListenUrl(this.options),
        { Authorization: `Token ${key}` },
        {
          onOpen: (socket) => this.#handleOpen(session, socket),
          onMessage: (raw) => this.#handleMessage(session, raw),
          onError: (error) => this.#fail(session, error),
          onClose: () => this.#handleClose(session),
        },
      );
    } catch (error) {
      await this.#fail(session, error);
      throw error;
    }
  }

  #handleOpen(session, socket) {
    if (this.state !== "connecting" || this.session !== session) return;
    session.socket = socket;
    this.state = "recording";
    session.startedAt = this.deps.now();
    void this.#cue("recording");
    session.recorder = this.deps.spawnRecorder(this.options, this.deps.spawn);
    session.recorder.stdout.on("data", (data) => {
      if (this.state !== "recording" || !session.socket) return;
      const chunkBytes = Math.round(
        (this.options.sampleRate * 2 * this.options.chunkMs) / 1000,
      );
      for (const chunk of chunkPcm(data, chunkBytes)) {
        session.socket.sendBinary(chunk);
      }
    });
    if (typeof session.recorder.on === "function") {
      session.recorder.on("error", (error) => {
        if (
          this.session !== session || this.state !== "recording" ||
          session.intentionalClose
        ) return;
        void this.#fail(
          session,
          new Error(`Recorder failed: ${error?.message ?? String(error)}`),
        );
      });
      session.recorder.on("exit", (code, signal) => {
        if (
          this.session !== session || this.state !== "recording" ||
          session.intentionalClose
        ) return;
        void this.#fail(
          session,
          new Error(
            `Recorder exited before stop (code ${code}, signal ${signal})`,
          ),
        );
      });
    }
    session.timer = this.deps.setInterval(
      () => this.#refreshStatus(session),
      250,
    );
    this.#scheduleLimitTimers(session);
    this.#refreshStatus(session);
  }

  #handleMessage(session, raw) {
    if (this.session !== session) return;
    const message = session.aggregator.update(raw);
    if (!message) return;
    if (message.event === "StartOfTurn") session.turnActive = true;
    if (message.isFinal) {
      session.turnActive = false;
      this.#resolveFinal(session);
      session.dirtySinceFinal = false;
    } else if (message.transcript) {
      session.dirtySinceFinal = true;
    }
    this.#refreshStatus(session);
  }

  #resolveFinal(session) {
    while (session.finalWaiters.length) {
      const waiter = session.finalWaiters.shift();
      this.deps.clearTimeout(waiter.timer);
      waiter.resolve(session.aggregator.finalText());
    }
  }

  #clearFinalWaiters(session) {
    while (session.finalWaiters.length) {
      const waiter = session.finalWaiters.shift();
      this.deps.clearTimeout(waiter.timer);
      waiter.resolve(null);
    }
  }

  #waitForFinal(session, timeoutMs = 10000) {
    return new Promise((resolve) => {
      const timer = this.deps.setTimeout(() => {
        session.finalWaiters = session.finalWaiters.filter((waiter) =>
          waiter.timer !== timer
        );
        resolve({ timedOut: true });
      }, timeoutMs);
      session.finalWaiters.push({ resolve, timer });
    });
  }

  #handleClose(session) {
    if (this.session !== session || session.intentionalClose) return;
    void this.#fail(
      session,
      new Error("Deepgram connection closed unexpectedly"),
    );
  }

  async #fail(session, error) {
    if (this.session !== session) return;
    session.aborted = true;
    this.#clearFinalWaiters(session);
    this.#clearLimitTimers(session);
    session.intentionalClose = true;
    this.deps.clearInterval(session.timer);
    session.recorder?.kill?.();
    session.socket?.destroy?.();
    this.session = null;
    this.state = "idle";
    this.#emit("error", error instanceof Error ? error.message : String(error));
    const message = error instanceof Error ? error.message : String(error);
    await this.deps.toast(`Deepgram Flux error: ${message}`, "error");
  }

  async stop() {
    const session = this.session;
    if (!session || this.state !== "recording") return;

    this.state = "finalizing";
    void this.#cue("stopped");
    void this.#cue("finalizing");
    this.#clearLimitTimers(session);
    this.deps.clearInterval(session.timer);
    session.recorder?.kill?.();
    this.#refreshStatus(session);

    let retainedText = null;
    try {
      session.socket?.sendText(finalizeFrame());
      let finalText = session.aggregator.finalText().trim();
      let partialText = session.aggregator.partial().trim();
      const lastFinal = session.aggregator.lastFinal().trim();
      const needsFinal = !finalText || session.dirtySinceFinal ||
        (partialText && partialText !== lastFinal);
      const result = needsFinal ? await this.#waitForFinal(session) : null;
      if (session.aborted) return;
      if (needsFinal) {
        finalText = session.aggregator.finalText().trim();
        partialText = session.aggregator.partial().trim();
      }
      await this.#cue("done");
      if (session.aborted || this.session !== session) return;
      if (result?.timedOut) {
        retainedText = partialText || finalText || null;
        if (retainedText) {
          await this.deps.toast(
            "No final transcript — partial text remains visible above",
            "error",
          );
        } else {
          await this.deps.toast("No transcript was produced", "warning");
        }
      } else if (finalText) {
        try {
          await this.deps.copyText(
            ` ${finalText} `,
            this.options,
            this.deps.spawn,
          );
        } catch {
          retainedText = finalText;
          await this.deps.toast(
            "Clipboard unavailable — transcript remains visible above for manual copy",
            "error",
          );
        }
        if (
          retainedText === null && !session.aborted &&
          this.session === session
        ) {
          if (!this.#runPreparedPaste(session)) {
            await this.deps.toast(
              "Transcript copied — Ctrl+V to paste",
              "success",
            );
          }
        }
      } else {
        await this.deps.toast("No transcript was produced", "warning");
      }
    } catch (error) {
      await this.deps.toast(
        error instanceof Error ? error.message : String(error),
        "error",
      );
    } finally {
      session.intentionalClose = true;
      session.socket?.close?.();
      const current = this.session === session;
      if (current) {
        this.session = null;
        this.state = "idle";
        if (!session.aborted) {
          if (retainedText === null) this.#emit("idle");
          else this.#emit("error", retainedText);
        }
      }
    }
  }

  cancel() {
    const session = this.session;
    if (!session) return;
    session.aborted = true;
    this.#clearFinalWaiters(session);
    this.#clearLimitTimers(session);
    session.intentionalClose = true;
    this.deps.clearInterval(session.timer);
    session.recorder?.kill?.();
    session.socket?.close?.();
    this.session = null;
    this.state = "idle";
    this.#emit("idle");
  }
}
