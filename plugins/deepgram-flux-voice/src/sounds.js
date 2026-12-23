const CUES = {
  recording: "start.wav",
  stopped: "stop.wav",
  finalizing: "transcribe-start.wav",
  done: "transcribe-done.wav",
};

export function cueForState(state) {
  return CUES[state];
}

export function soundCommand(state, soundDir, player = "paplay") {
  const cue = cueForState(state);
  if (!cue) return null;
  return [player, `${soundDir.replace(/\/$/, "")}/${cue}`];
}
