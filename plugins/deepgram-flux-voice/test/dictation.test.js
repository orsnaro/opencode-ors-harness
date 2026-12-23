import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { DictationController } from "../src/dictation.js";

const TEST_KEY = ["dg", "test", "key"].join("-");

class FakeSocket {
  constructor() {
    this.handlers = {};
    this.sent = [];
    this.closed = false;
  }

  connect(url, headers, handlers) {
    this.url = url;
    this.headers = headers;
    this.handlers = handlers;
    queueMicrotask(() => this.handlers.onOpen?.(this));
    return Promise.resolve(this);
  }

  sendText(value) {
    this.sent.push(value);
  }

  sendBinary(value) {
    this.sent.push(value);
  }

  emit(raw) {
    this.handlers.onMessage?.(raw);
  }

  fail(error) {
    this.handlers.onError?.(error);
  }

  close() {
    this.closed = true;
  }
}

class FakeRecorder {
  constructor() {
    this.handlers = {};
    this.childHandlers = {};
    this.killed = false;
  }

  get stdout() {
    return {
      on: (event, handler) => {
        this.handlers[event] = handler;
      },
    };
  }

  on(event, handler) {
    this.childHandlers[event] = handler;
  }

  emit(data) {
    this.handlers.data?.(data);
  }

  emitError(error) {
    this.childHandlers.error?.(error);
  }

  emitExit(code, signal) {
    this.childHandlers.exit?.(code, signal);
  }

  kill() {
    this.killed = true;
  }
}

function makeDeps(socket, recorder) {
  const played = [];
  const copies = [];
  const toasts = [];
  return {
    socket,
    recorder,
    played,
    copies,
    toasts,
    resolveApiKey: () => TEST_KEY,
    connect: (url, headers, handlers) => socket.connect(url, headers, handlers),
    spawnRecorder: () => recorder,
    playCue: (state) => {
      played.push(state);
      return Promise.resolve();
    },
    copyText: (text, command) => {
      copies.push({ text, command });
      return Promise.resolve();
    },
    toast: (message, variant) => {
      toasts.push({ message, variant });
      return Promise.resolve();
    },
    setInterval: () => 1,
    clearInterval: () => {},
    setTimeout: () => 1,
    clearTimeout: () => {},
  };
}

function makeTimerDeps(socket, recorder) {
  const deps = makeDeps(socket, recorder);
  let now = 1000;
  let nextTimerId = 1;
  let nextIntervalId = 1;
  const timers = new Map();
  const intervals = new Map();

  deps.now = () => now;
  deps.timers = timers;
  deps.intervals = intervals;
  deps.setInterval = (callback) => {
    const id = nextIntervalId++;
    intervals.set(id, callback);
    return id;
  };
  deps.clearInterval = (id) => intervals.delete(id);
  deps.tickIntervals = () => {
    for (const callback of intervals.values()) callback();
  };
  deps.setTimeout = (callback, delay) => {
    const id = nextTimerId++;
    timers.set(id, { callback, at: now + delay });
    return id;
  };
  deps.clearTimeout = (id) => timers.delete(id);
  deps.advance = (ms) => {
    now += ms;
    for (const [id, timer] of [...timers.entries()]) {
      if (timer.at <= now && timers.has(id)) {
        timers.delete(id);
        timer.callback();
      }
    }
  };
  return deps;
}

async function waitForIdle(controller) {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    if (controller.state === "idle") return;
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
  throw new Error("controller did not reach idle");
}

test("start connects to Flux with the key, captures audio, and streams 80ms chunks", async () => {
  const socket = new FakeSocket();
  const recorder = new FakeRecorder();
  const deps = makeDeps(socket, recorder);
  const controller = new DictationController({}, deps);
  const statuses = [];

  await controller.start((status) => statuses.push(status));

  assert.equal(controller.state, "recording");
  assert.match(socket.url, /model=flux-general-en/);
  assert.equal(socket.headers.Authorization, `Token ${TEST_KEY}`);
  assert.deepEqual(deps.played, ["recording"]);
  assert.equal(statuses.at(-1).phase, "recording");

  recorder.emit(Buffer.alloc(3000, 1));
  assert.deepEqual(socket.sent.map((chunk) => chunk.length), [2560, 440]);
});

test("stop forces the final turn, copies the transcript, and plays all four cues", async () => {
  const socket = new FakeSocket();
  const recorder = new FakeRecorder();
  const deps = makeDeps(socket, recorder);
  const controller = new DictationController({}, deps);

  await controller.start(() => {});
  socket.emit(
    JSON.stringify({ type: "TurnInfo", event: "StartOfTurn", transcript: "" }),
  );
  socket.emit(
    JSON.stringify({ type: "TurnInfo", event: "Update", transcript: "hello" }),
  );

  const stopped = controller.stop();
  socket.emit(JSON.stringify({
    type: "TurnInfo",
    event: "EndOfTurn",
    transcript: "hello world",
    trigger: "manual",
  }));
  await stopped;

  assert.ok(
    socket.sent.some((value) => JSON.parse(value).type === "ForceEndTurn"),
  );
  assert.equal(recorder.killed, true);
  assert.equal(deps.copies[0].text, " hello world ");
  assert.deepEqual(deps.played, [
    "recording",
    "stopped",
    "finalizing",
    "done",
  ]);
  assert.equal(controller.state, "idle");
  assert.match(deps.toasts.at(-1).message, /Ctrl\+V/);
});

test("prepared paste runs once after the copy succeeds", async () => {
  const socket = new FakeSocket();
  const recorder = new FakeRecorder();
  const deps = makeDeps(socket, recorder);
  const events = [];
  let prepareCalls = 0;
  let pasteCalls = 0;
  deps.preparePaste = () => {
    prepareCalls += 1;
    return () => {
      pasteCalls += 1;
      events.push("paste");
      return true;
    };
  };
  deps.copyText = (text, command) => {
    deps.copies.push({ text, command });
    events.push("copy");
    return Promise.resolve();
  };
  const controller = new DictationController({}, deps);

  await controller.start();
  assert.equal(prepareCalls, 1, "preparePaste is captured once at start");
  const stopped = controller.stop();
  socket.emit(JSON.stringify({
    type: "TurnInfo",
    event: "EndOfTurn",
    transcript: "hello world",
    trigger: "manual",
  }));
  await stopped;

  assert.equal(deps.copies[0].text, " hello world ");
  assert.deepEqual(events, ["copy", "paste"]);
  assert.equal(pasteCalls, 1);
  assert.equal(controller.state, "idle");
  assert.ok(!deps.toasts.some((toast) => toast.message.includes("Ctrl+V")));
});

test("prepared paste fallback keeps the Ctrl+V hint when the callback returns false", async () => {
  const socket = new FakeSocket();
  const recorder = new FakeRecorder();
  const deps = makeDeps(socket, recorder);
  let pasteCalls = 0;
  deps.preparePaste = () => () => {
    pasteCalls += 1;
    return false;
  };
  const controller = new DictationController({}, deps);

  await controller.start();
  const stopped = controller.stop();
  socket.emit(JSON.stringify({
    type: "TurnInfo",
    event: "EndOfTurn",
    transcript: "hello world",
  }));
  await stopped;

  assert.equal(pasteCalls, 1);
  assert.equal(deps.copies[0].text, " hello world ");
  assert.match(deps.toasts.at(-1).message, /Ctrl\+V/);
  assert.ok(!deps.toasts.some((toast) => toast.variant === "error"));
});

test("prepared paste fallback keeps the Ctrl+V hint when the callback throws", async () => {
  const socket = new FakeSocket();
  const recorder = new FakeRecorder();
  const deps = makeDeps(socket, recorder);
  let pasteCalls = 0;
  deps.preparePaste = () => () => {
    pasteCalls += 1;
    throw new Error("stale draft");
  };
  const controller = new DictationController({}, deps);

  await controller.start();
  const stopped = controller.stop();
  socket.emit(JSON.stringify({
    type: "TurnInfo",
    event: "EndOfTurn",
    transcript: "hello world",
  }));
  await stopped;

  assert.equal(pasteCalls, 1);
  assert.equal(deps.copies[0].text, " hello world ");
  assert.match(deps.toasts.at(-1).message, /Ctrl\+V/);
  assert.ok(!deps.toasts.some((toast) => toast.variant === "error"));
});

test("prepared paste is skipped when the clipboard copy fails", async () => {
  const socket = new FakeSocket();
  const recorder = new FakeRecorder();
  const deps = makeDeps(socket, recorder);
  let prepareCalls = 0;
  let pasteCalls = 0;
  deps.preparePaste = () => {
    prepareCalls += 1;
    return () => {
      pasteCalls += 1;
      return true;
    };
  };
  deps.copyText = () => Promise.reject(new Error("clipboard unavailable"));
  const controller = new DictationController({}, deps);

  await controller.start();
  const stopped = controller.stop();
  socket.emit(JSON.stringify({
    type: "TurnInfo",
    event: "EndOfTurn",
    transcript: "hello world",
  }));
  await stopped;

  assert.equal(prepareCalls, 1);
  assert.equal(pasteCalls, 0);
  assert.match(deps.toasts.at(-1).message, /Clipboard unavailable/);
});

test("prepared paste is skipped when the final transcript times out", async () => {
  const socket = new FakeSocket();
  const recorder = new FakeRecorder();
  const deps = makeDeps(socket, recorder);
  let expire = () => {};
  deps.setTimeout = (callback) => {
    expire = callback;
    return 77;
  };
  deps.clearTimeout = () => {};
  let pasteCalls = 0;
  deps.preparePaste = () => () => {
    pasteCalls += 1;
    return true;
  };
  const controller = new DictationController({}, deps);

  await controller.start();
  socket.emit(JSON.stringify({
    type: "TurnInfo",
    event: "Update",
    transcript: "partial words",
  }));
  const stopped = controller.stop();
  expire();
  await stopped;

  assert.equal(pasteCalls, 0);
  assert.match(deps.toasts.at(-1).message, /No final transcript/);
});

test("cancellation during copy skips the prepared paste", async () => {
  const socket = new FakeSocket();
  const recorder = new FakeRecorder();
  const deps = makeDeps(socket, recorder);
  let pasteCalls = 0;
  deps.preparePaste = () => () => {
    pasteCalls += 1;
    return true;
  };
  let resolveCopy;
  deps.copyText = () =>
    new Promise((resolve) => {
      resolveCopy = resolve;
    });
  const controller = new DictationController({}, deps);

  await controller.start();
  const stopped = controller.stop();
  socket.emit(JSON.stringify({
    type: "TurnInfo",
    event: "EndOfTurn",
    transcript: "hello world",
  }));
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(typeof resolveCopy, "function", "copy must be pending");
  controller.cancel();
  resolveCopy();
  await stopped;

  assert.equal(pasteCalls, 0);
});

test("a replacement recording survives a cancelled stop still awaiting copy", async () => {
  const socket = new FakeSocket();
  const deps = makeDeps(socket, new FakeRecorder());
  let resolveCopy;
  deps.copyText = () =>
    new Promise((resolve) => {
      resolveCopy = resolve;
    });
  const controller = new DictationController({ maxRecordingMs: 0 }, deps);

  await controller.start();
  const stopped = controller.stop();
  socket.emit(JSON.stringify({
    type: "TurnInfo",
    event: "EndOfTurn",
    transcript: "hello world",
  }));
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.equal(typeof resolveCopy, "function", "copy must be pending");
  controller.cancel();
  await controller.start();
  resolveCopy();
  await stopped;

  assert.equal(
    controller.state,
    "recording",
    "stale stop must leave the new session alone",
  );
  assert.equal(deps.toasts.length, 0, "stale stop must not announce a copy");
  controller.cancel();
});

test("connection errors leave the controller idle and show an error toast", async () => {
  const socket = new FakeSocket();
  const recorder = new FakeRecorder();
  const deps = makeDeps(socket, recorder);
  deps.connect = () => Promise.reject(new Error("boom"));
  const controller = new DictationController({}, deps);

  await assert.rejects(() => controller.start(() => {}), /boom/);
  assert.equal(controller.state, "idle");
  assert.deepEqual(deps.played, []);
  assert.match(deps.toasts.at(-1).message, /boom/);
});

test("stop finalizes the turn even when no StartOfTurn was observed", async () => {
  const socket = new FakeSocket();
  const recorder = new FakeRecorder();
  const deps = makeDeps(socket, recorder);
  const controller = new DictationController({}, deps);

  await controller.start(() => {});
  socket.emit(
    JSON.stringify({
      type: "TurnInfo",
      event: "Update",
      transcript: "partial words",
    }),
  );

  const stopped = controller.stop();
  socket.emit(JSON.stringify({
    type: "TurnInfo",
    event: "EndOfTurn",
    transcript: "final words",
    trigger: "manual",
  }));
  await stopped;

  assert.ok(
    socket.sent.some((value) => JSON.parse(value).type === "ForceEndTurn"),
  );
  assert.equal(deps.copies[0].text, " final words ");
});

test("clipboard failure keeps the final transcript visible without echoing it in a toast", async () => {
  const socket = new FakeSocket();
  const recorder = new FakeRecorder();
  const deps = makeDeps(socket, recorder);
  deps.copyText = () => Promise.reject(new Error("clipboard unavailable"));
  const controller = new DictationController({}, deps);
  const statuses = [];
  controller.setStatusListener((status) => statuses.push(status));

  await controller.start();
  const stopped = controller.stop();
  socket.emit(
    JSON.stringify({
      type: "TurnInfo",
      event: "EndOfTurn",
      transcript: "final words",
    }),
  );
  await stopped;

  assert.equal(controller.state, "idle");
  assert.equal(statuses.at(-1).phase, "error");
  assert.match(statuses.at(-1).text, /final words/);
  assert.ok(deps.toasts.some((toast) => toast.variant === "error"));
  assert.ok(
    !deps.toasts.some((toast) => toast.message.includes("final words")),
  );
});

test("recorder exit during recording reports an error and returns to idle", async () => {
  const socket = new FakeSocket();
  const recorder = new FakeRecorder();
  const deps = makeDeps(socket, recorder);
  const controller = new DictationController({}, deps);

  await controller.start();
  recorder.emitExit(1, null);
  await new Promise((resolve) => setTimeout(resolve, 0));

  assert.equal(controller.state, "idle");
  assert.match(deps.toasts.at(-1).message, /Recorder exited/);
});

test("fail and cancel clear pending final-wait timers", async () => {
  const cleared = [];
  const makeTimerDeps = (socket, recorder) => {
    const deps = makeDeps(socket, recorder);
    deps.setTimeout = () => 77;
    deps.clearTimeout = (id) => {
      cleared.push(id);
    };
    return deps;
  };

  const cancelSocket = new FakeSocket();
  const cancelController = new DictationController(
    {},
    makeTimerDeps(cancelSocket, new FakeRecorder()),
  );
  await cancelController.start();
  void cancelController.stop();
  cancelController.cancel();
  assert.ok(cleared.includes(77), "cancel must clear the final-wait timer");

  cleared.length = 0;
  const failSocket = new FakeSocket();
  const failController = new DictationController(
    {},
    makeTimerDeps(failSocket, new FakeRecorder()),
  );
  await failController.start();
  void failController.stop();
  failSocket.fail(new Error("connection lost"));
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.ok(cleared.includes(77), "fail must clear the final-wait timer");
});

test("clipboard stdin errors keep the transcript visible without copying it", async () => {
  const socket = new FakeSocket();
  const recorder = new FakeRecorder();
  const deps = makeDeps(socket, recorder);
  delete deps.copyText;
  deps.playCue = async () => {};

  const child = new EventEmitter();
  child.stdin = new EventEmitter();
  child.stdin.writable = true;
  child.stdin.write = () => {
    queueMicrotask(() => child.stdin.emit("error", new Error("EPIPE")));
    return true;
  };
  child.stdin.end = () => {};
  let spawnCalls = 0;
  deps.spawn = () => {
    spawnCalls += 1;
    return child;
  };

  const controller = new DictationController(
    { clipboardPlayer: "wl-copy" },
    deps,
  );
  const statuses = [];
  controller.setStatusListener((status) => statuses.push(status));

  await controller.start();
  const stopped = controller.stop();
  socket.emit(
    JSON.stringify({
      type: "TurnInfo",
      event: "EndOfTurn",
      transcript: "final words",
    }),
  );
  await stopped;

  assert.equal(controller.state, "idle");
  assert.equal(
    spawnCalls,
    1,
    "clipboard command must use the injected spawn dependency",
  );
  assert.equal(statuses.at(-1).phase, "error");
  assert.match(statuses.at(-1).text, /final words/);
  assert.ok(deps.toasts.some((toast) => toast.variant === "error"));
  assert.ok(
    !deps.toasts.some((toast) => toast.message.includes("final words")),
  );
});

test("timeout without EndOfTurn does not copy an unfinalized partial", async () => {
  const socket = new FakeSocket();
  const recorder = new FakeRecorder();
  const deps = makeDeps(socket, recorder);
  let expire = () => {};
  deps.setTimeout = (callback) => {
    expire = callback;
    return 77;
  };
  deps.clearTimeout = () => {};

  const controller = new DictationController({}, deps);
  const statuses = [];
  controller.setStatusListener((status) => statuses.push(status));

  await controller.start();
  socket.emit(
    JSON.stringify({
      type: "TurnInfo",
      event: "Update",
      transcript: "partial words",
    }),
  );
  const stopped = controller.stop();
  expire();
  await stopped;

  assert.equal(deps.copies.length, 0);
  assert.match(deps.toasts.at(-1).message, /No final transcript/);
  assert.equal(statuses.at(-1).phase, "error");
  assert.match(statuses.at(-1).text, /partial words/);
  assert.ok(
    !deps.toasts.some((toast) => toast.message.includes("partial words")),
  );
});

test("stop copies an already-final turn without waiting for another EndOfTurn", async () => {
  const socket = new FakeSocket();
  const recorder = new FakeRecorder();
  const deps = makeTimerDeps(socket, recorder);
  const controller = new DictationController({}, deps);

  await controller.start();
  deps.setTimeout = () => {
    throw new Error("unexpected final wait");
  };
  socket.emit(
    JSON.stringify({
      type: "TurnInfo",
      event: "EndOfTurn",
      transcript: "first final",
    }),
  );
  await controller.stop();

  assert.equal(deps.copies[0].text, " first final ");
  assert.ok(
    !deps.toasts.some((toast) => /No final transcript/.test(toast.message)),
  );
});

test("timeout retains the newest partial instead of a stale final turn", async () => {
  const socket = new FakeSocket();
  const recorder = new FakeRecorder();
  const deps = makeDeps(socket, recorder);
  let expire = () => {};
  deps.setTimeout = (callback) => {
    expire = callback;
    return 77;
  };
  deps.clearTimeout = () => {};
  const controller = new DictationController({}, deps);
  const statuses = [];
  controller.setStatusListener((status) => statuses.push(status));

  await controller.start();
  socket.emit(
    JSON.stringify({
      type: "TurnInfo",
      event: "EndOfTurn",
      transcript: "old final",
    }),
  );
  socket.emit(
    JSON.stringify({
      type: "TurnInfo",
      event: "Update",
      transcript: "new partial",
    }),
  );
  const stopped = controller.stop();
  expire();
  await stopped;

  assert.equal(deps.copies.length, 0);
  assert.equal(statuses.at(-1).phase, "error");
  assert.match(statuses.at(-1).text, /new partial/);
  assert.ok(!statuses.at(-1).text.includes("old final"));
});

test("stop reuses the latest final turn after multiple finalized turns", async () => {
  const socket = new FakeSocket();
  const recorder = new FakeRecorder();
  const deps = makeTimerDeps(socket, recorder);
  const controller = new DictationController({}, deps);

  await controller.start();
  deps.setTimeout = () => {
    throw new Error("unexpected final wait");
  };
  socket.emit(
    JSON.stringify({
      type: "TurnInfo",
      event: "EndOfTurn",
      transcript: "first final",
    }),
  );
  socket.emit(
    JSON.stringify({
      type: "TurnInfo",
      event: "EndOfTurn",
      transcript: "second final",
    }),
  );
  await controller.stop();

  assert.equal(deps.copies[0].text, " first final second final ");
});

test("recording limit warns at 9 minutes and auto-stops at 10 minutes", async () => {
  const socket = new FakeSocket();
  const recorder = new FakeRecorder();
  const deps = makeTimerDeps(socket, recorder);
  const controller = new DictationController({}, deps);
  const statuses = [];
  controller.setStatusListener((status) => statuses.push(status));

  await controller.start();

  deps.advance(9 * 60 * 1000);
  assert.ok(
    deps.toasts.some((toast) => /auto-stop in 1 minute/i.test(toast.message)),
  );
  assert.equal(statuses.at(-1).phase, "warning");
  deps.tickIntervals();
  assert.equal(statuses.at(-1).phase, "warning");
  deps.tickIntervals();
  assert.equal(statuses.at(-1).phase, "warning");
  assert.equal(controller.state, "recording");

  deps.advance(60 * 1000);
  await new Promise((resolve) => setTimeout(resolve, 0));
  socket.emit(JSON.stringify({
    type: "TurnInfo",
    event: "EndOfTurn",
    transcript: "ten minutes",
  }));
  await waitForIdle(controller);

  assert.ok(deps.toasts.some((toast) => /Auto-stopping/i.test(toast.message)));
  assert.equal(deps.copies[0].text, " ten minutes ");
  assert.equal(controller.state, "idle");
});

test("manual stop clears recording-limit timers", async () => {
  const socket = new FakeSocket();
  const recorder = new FakeRecorder();
  const deps = makeTimerDeps(socket, recorder);
  const controller = new DictationController({}, deps);

  await controller.start();
  const timerIds = [...deps.timers.keys()];
  assert.equal(timerIds.length, 2);

  const stopped = controller.stop();
  assert.ok(timerIds.every((id) => !deps.timers.has(id)));
  socket.emit(
    JSON.stringify({
      type: "TurnInfo",
      event: "EndOfTurn",
      transcript: "done",
    }),
  );
  await stopped;
});

test("cancel and errors clear recording-limit timers", async () => {
  const cancelSocket = new FakeSocket();
  const cancelDeps = makeTimerDeps(cancelSocket, new FakeRecorder());
  const cancelController = new DictationController({}, cancelDeps);
  await cancelController.start();
  const cancelTimerIds = [...cancelDeps.timers.keys()];
  cancelController.cancel();
  assert.ok(cancelTimerIds.every((id) => !cancelDeps.timers.has(id)));

  const errorSocket = new FakeSocket();
  const errorDeps = makeTimerDeps(errorSocket, new FakeRecorder());
  const errorController = new DictationController({}, errorDeps);
  await errorController.start();
  const errorTimerIds = [...errorDeps.timers.keys()];
  errorSocket.fail(new Error("connection lost"));
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.ok(errorTimerIds.every((id) => !errorDeps.timers.has(id)));
});

test("maxRecordingMs set to zero disables the safety timers", async () => {
  const socket = new FakeSocket();
  const deps = makeTimerDeps(socket, new FakeRecorder());
  const controller = new DictationController({ maxRecordingMs: 0 }, deps);

  await controller.start();
  assert.equal(deps.timers.size, 0);
  controller.cancel();
});
