import { Plugin } from "@opencode/plugin/tui";
import { createEffect, createSignal, Show } from "solid-js";
import { preparePromptPaste } from "./src/clipboard.js";
import { DictationController } from "./src/dictation.js";
import { TtsController } from "./src/tts.js";
import { ttsDefaults } from "./src/config.js";
import { latestAssistantText, prepareSpeechText } from "./src/tts-text.js";
import { logError } from "./src/error-log.js";

type Status = {
  phase: string;
  text: string;
  elapsedMs: number;
};

const PHASE_LABELS: Record<string, string> = {
  connecting: "Connecting",
  recording: "Recording",
  warning: "Near limit",
  finalizing: "Transcribing",
  transcribing: "Transcribing",
  error: "Error",
};

function formatStatus(status: Status): string {
  const label = PHASE_LABELS[status.phase] ?? status.phase;
  const seconds = Math.max(0, Math.round(status.elapsedMs / 1000));
  const text = status.text.trim();
  return text ? `${label} ${seconds}s — ${text}` : `${label} ${seconds}s`;
}

function composerStatus(
  status: Status | null,
  speaking: boolean,
  elapsed: number,
): string {
  const parts: string[] = [];
  if (status) parts.push(formatStatus(status));
  if (speaking) parts.push(`Speaking ${elapsed}s`);
  return parts.join(" — ");
}

export default Plugin.define({
  id: "deepgram-flux-voice",
  setup(context) {
    const [status, setStatus] = createSignal<Status | null>(null);
    const [currentSessionID, setCurrentSessionID] = createSignal<string | null>(
      null,
    );
    const [speaking, setSpeaking] = createSignal(false);
    const [speechStartedAt, setSpeechStartedAt] = createSignal<number | null>(
      null,
    );
    const [speechElapsed, setSpeechElapsed] = createSignal(0);
    let speechTimer: number | undefined;
    const tts = new TtsController(ttsDefaults());
    const controller = new DictationController(context.options ?? {}, {
      toast: (message, variant) => {
        if (variant === "error") void logError(message);
        return context.ui.toast.show({
          title: "Deepgram Flux",
          message,
          variant,
        });
      },
      preparePaste: () => preparePromptPaste(context),
    });

    controller.setStatusListener((next) => {
      if (next.phase === "idle") {
        setStatus(null);
        return;
      }
      setStatus({
        phase: next.phase,
        text: next.text,
        elapsedMs: next.elapsedMs,
      });
    });

    const stopSpeech = async (): Promise<boolean> => {
      if (!speaking()) return false;
      await tts.stop();
      context.ui.toast.show({
        title: "Deepgram Flux",
        message: "Speech stopped",
        variant: "warning",
      });
      return true;
    };

    const toggle = async () => {
      if (controller.state === "recording") {
        await controller.stop();
        return;
      }
      if (controller.state === "idle") {
        try {
          await controller.start();
        } catch {
          // The controller already reported the error as a toast.
        }
      }
    };

    context.keymap.layer(() => ({
      mode: "global",
      priority: 100,
      commands: [
        {
          id: "deepgram-flux.toggle",
          title: "Deepgram Flux: toggle dictation",
          description: "Stream microphone audio to Deepgram Flux English",
          group: "Dictation",
          bind: controller.options.hotkey,
          palette: true as const,
          slash: { name: "flux-dictate" },
          run: toggle,
        },
        {
          id: "deepgram-flux.speak",
          title: "Deepgram Flux: speak text or latest reply",
          description: "Speak text locally with Piper",
          group: "Dictation",
          bind: "ctrl+alt+shift+space",
          palette: true as const,
          slash: { name: "speak", aliases: ["say"], arguments: true },
          run: async (input) => {
            if (speaking()) {
              await stopSpeech();
              return;
            }
            const supplied = typeof input === "string" ? input.trim() : "";
            let raw = supplied;
            if (!supplied) {
              const sessionID = currentSessionID();
              if (!sessionID) {
                context.ui.toast.show({
                  title: "Deepgram Flux",
                  message: "No active session to speak from",
                  variant: "error",
                });
                return;
              }
              await context.data.session.message.sync(sessionID);
              raw = latestAssistantText(
                context.data.session.message.list(sessionID),
              );
            }
            const prepared = prepareSpeechText(raw);
            if (!prepared.text) {
              context.ui.toast.show({
                title: "Deepgram Flux",
                message: "No assistant text to speak",
                variant: "error",
              });
              return;
            }
            if (prepared.truncated) {
              context.ui.toast.show({
                title: "Deepgram Flux",
                message: "Text truncated for speech",
                variant: "warning",
              });
            }
            setSpeaking(true);
            setSpeechStartedAt(Date.now());
            setSpeechElapsed(0);
            speechTimer = setInterval(() => {
              const started = speechStartedAt();
              if (started !== null) {
                setSpeechElapsed(Math.floor((Date.now() - started) / 1000));
              }
            }, 1000);
            try {
              await tts.speak(prepared.text);
            } catch (error) {
              const message = error instanceof Error
                ? error.message
                : String(error);
              context.ui.toast.show({
                title: "Deepgram Flux",
                message: `Speech failed: ${message}`,
                variant: "error",
              });
            } finally {
              if (speechTimer !== undefined) clearInterval(speechTimer);
              speechTimer = undefined;
              setSpeaking(false);
              setSpeechStartedAt(null);
              setSpeechElapsed(0);
            }
          },
        },
        {
          id: "deepgram-flux.stop-speak",
          title: "Deepgram Flux: stop speech",
          description: "Stop active Piper speech",
          group: "Dictation",
          bind: false,
          palette: true as const,
          slash: { name: "stop-speak" },
          run: async () => {
            if (!(await stopSpeech())) {
              context.ui.toast.show({
                title: "Deepgram Flux",
                message: "No speech to stop",
                variant: "warning",
              });
            }
          },
        },
      ],
      bindings: [
        "deepgram-flux.toggle",
        "deepgram-flux.speak",
        "deepgram-flux.stop-speak",
      ],
    }));

    const statusView = () => (
      <Show when={status() || speaking()}>
        <text fg={context.theme.text.base}>
          {composerStatus(status(), speaking(), speechElapsed())}
        </text>
      </Show>
    );

    const stopSessionSlot = context.ui.slot({
      append: "session.composer.top",
      render: (props) => {
        createEffect(() => setCurrentSessionID(props?.sessionID ?? null));
        return statusView();
      },
    });

    // Home has no session.composer.top; surface the same status in its footer.
    const stopHomeSlot = context.ui.slot({
      append: "home.footer.status",
      render: () => statusView(),
    });

    return () => {
      stopSessionSlot();
      stopHomeSlot();
      controller.cancel();
      if (speechTimer !== undefined) clearInterval(speechTimer);
      void tts.stop();
    };
  },
});
