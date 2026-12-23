import test from "node:test";
import assert from "node:assert/strict";
import * as clipboard from "../src/clipboard.js";

test("buildClipboardCommand uses xclip for clipboard delivery", () => {
  assert.deepEqual(clipboard.buildClipboardCommand("xclip"), [
    "xclip",
    "-selection",
    "clipboard",
  ]);
});

test("buildClipboardCommand uses wl-copy on Wayland", () => {
  assert.deepEqual(clipboard.buildClipboardCommand("wl-copy"), ["wl-copy"]);
});

function makePasteContext({
  type = "home",
  sessionID = null,
  mode = "base",
  commands = [{ id: "prompt.paste" }],
} = {}) {
  const route = { type, sessionID };
  const dispatched = [];
  return {
    context: {
      ui: { router: { current: () => route } },
      keymap: {
        mode: { current: () => mode },
        commands: () => commands,
        dispatch: (id) => {
          dispatched.push(id);
        },
      },
    },
    route,
    dispatched,
    setMode: (next) => {
      mode = next;
    },
  };
}

test("preparePromptPaste pastes into the original home draft", () => {
  const { context, dispatched } = makePasteContext();
  const paste = clipboard.preparePromptPaste(context);

  assert.equal(paste(), true);
  assert.deepEqual(dispatched, ["prompt.paste"]);
});

test("preparePromptPaste pastes into the original session draft", () => {
  const { context, dispatched } = makePasteContext({
    type: "session",
    sessionID: "ses_1",
  });
  const paste = clipboard.preparePromptPaste(context);

  assert.equal(paste(), true);
  assert.deepEqual(dispatched, ["prompt.paste"]);
});

test("preparePromptPaste refuses after the session changes", () => {
  const { context, route, dispatched } = makePasteContext({
    type: "session",
    sessionID: "ses_1",
  });
  const paste = clipboard.preparePromptPaste(context);
  route.sessionID = "ses_2";

  assert.equal(paste(), false);
  assert.deepEqual(dispatched, []);
});

test("preparePromptPaste refuses when home becomes a session draft", () => {
  const { context, route, dispatched } = makePasteContext();
  const paste = clipboard.preparePromptPaste(context);
  route.type = "session";
  route.sessionID = "ses_1";

  assert.equal(paste(), false);
  assert.deepEqual(dispatched, []);
});

test("preparePromptPaste refuses when the keymap leaves base mode", () => {
  const { context, dispatched, setMode } = makePasteContext();
  const paste = clipboard.preparePromptPaste(context);
  setMode("insert");

  assert.equal(paste(), false);
  assert.deepEqual(dispatched, []);
});

test("preparePromptPaste refuses without the prompt.paste command", () => {
  const { context, dispatched } = makePasteContext({ commands: [] });
  const paste = clipboard.preparePromptPaste(context);

  assert.equal(paste(), false);
  assert.deepEqual(dispatched, []);
});
