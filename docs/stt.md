# Speech-to-Text

The recommended speech-to-text order is **Hex primary, Deepgram fallback** in
the OpenCode voice plugin. This is a recommended order, not automatic failover:
when Hex is unavailable or fails, switch to Deepgram explicitly instead of
assuming the plugin will retry with another provider.

## Hex (primary)

Hex is a local voice and transcription tool. Its commands read local history and
transcripts and keep audio on the machine; it has no cloud API. Confirm it is
installed and running with `hex --version` and `hex status --json`, and use the
`hex` skill for dictation history, meeting transcripts, vocabulary, and model
settings.

Hex does not need a provider API key for local transcription. Do not send Hex
audio, transcripts, or history to another service unless the user asks for that
exact transfer.

## Deepgram (fallback)

The bundled Deepgram voice plugin uses Deepgram only when selected explicitly.
Configure its key through the environment or a local key file; never commit a
key value:

- `DEEPGRAM_API_KEY`: Deepgram API key supplied through the environment.
- `DEEPGRAM_KEY_PATH`: path to a local file containing the key, used when
  `DEEPGRAM_API_KEY` is unset.

Plugin options such as model, hotkey, sample rate, and end-of-turn timeout live
in `cli.json`. Local text-to-speech settings (`PIPER_MODEL_PATH`,
`PIPER_PYTHON`, `PIPER_PLAYER`) belong to the TTS part of the plugin, not to
speech-to-text.

## Choosing a path

Run Hex first. Use Deepgram only as the fallback you choose, normally by
switching the plugin configuration or supplying the Deepgram key. If neither is
configured, report the missing setting rather than inventing credentials or
silently changing the configured route.
