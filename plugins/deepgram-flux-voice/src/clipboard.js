export function buildClipboardCommand(
  player = process.env.WAYLAND_DISPLAY ? "wl-copy" : "xclip",
) {
  return player === "wl-copy"
    ? ["wl-copy"]
    : ["xclip", "-selection", "clipboard"];
}

export function preparePromptPaste(context) {
  const route = context.ui.router.current();
  const type = route.type;
  const sessionID = route.sessionID ?? null;
  return () => {
    if (type !== "home" && type !== "session") return false;
    const current = context.ui.router.current();
    if (current.type !== type || (current.sessionID ?? null) !== sessionID) {
      return false;
    }
    if (context.keymap.mode.current() !== "base") return false;
    if (!context.keymap.commands().some((c) => c.id === "prompt.paste")) {
      return false;
    }
    context.keymap.dispatch("prompt.paste");
    return true;
  };
}
