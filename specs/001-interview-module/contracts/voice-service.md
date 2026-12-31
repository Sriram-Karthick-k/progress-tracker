# Contract: Voice service (Python sidecar)

A local FastAPI process, `voice-service/main.py`, started and stopped by the app (`lib/voice/voiceEngine.ts`). It does speech-to-text, voice-activity detection, text-to-speech and audio file storage. It knows nothing about interviews except file names.

- **Address**: `127.0.0.1:7375` only (never `0.0.0.0`).
- **Auth**: every request carries the per-run token, as header `X-Voice-Token` (HTTP) or query `?token=` (WebSocket). The token is random per engine start, written by the app into the sidecar's environment and returned to the page by `GET /api/interview/voice`.
- **Origin**: requests with an `Origin` header must be `http://localhost:<appPort>`, `http://127.0.0.1:<appPort>` or `http://[::1]:<appPort>` (default app port 7373). CORS allows exactly those.
- **Lifetime**: started with `--parent-pid <pid of the Next server>`; exits by itself when that process is gone.
- **Errors**: HTTP 401 (bad token), 403 (bad origin), 409 (not ready), 422 (bad body), 503 (model still loading). Body `{ "error": "text" }`.

## HTTP

### `GET /v1/health`

```json
{
  "status": "ready",
  "version": "1.0.0",
  "stt": { "model": "small.en", "computeType": "int8", "device": "cpu", "loaded": true, "threads": 4 },
  "tts": { "engine": "kokoro", "voice": "af_heart", "loaded": true },
  "benchmark": { "sttRtf": 0.21, "ttsRtf": 0.38 },
  "uptimeSec": 123
}
```
`status` is `loading`, `ready` or `error` (then `detail` explains). Both factors are processing seconds divided by audio seconds (lower is faster), measured at setup.

### `GET /v1/voices`
`{ "engine": "kokoro", "voices": [{ "id": "af_heart", "label": "Heart (US, female)", "lang": "en-US" }] }`

### `POST /v1/tts`
Request `{ "text": "Walk me through your approach.", "voice": "af_heart", "speed": 1.0 }` (text 1 to 600 characters, one sentence or two).
Response `200 audio/wav` (mono 16-bit PCM, 24 kHz for Kokoro, the voice's native rate for Piper), `Content-Length` set. The page plays sentences back to back from a queue.
`POST /v1/tts/cancel` stops any synthesis still running (used on barge-in); a request cancelled meanwhile answers `204` with no body.

### `POST /v1/stt/file` (diagnostics and the lobby test only)
The body is the raw WAV file (`Content-Type: audio/wav`, 16 kHz mono 16-bit), returns `{ "text": "...", "words": [...], "durationMs": 4210, "decodeMs": 1180 }`.

### `GET /v1/audio/{loop}/{file}`
Serves `data/interviews/<loop>/audio/<file>` with HTTP Range support for replay. `loop` is an integer, `file` must match `^r\d{1,2}-t\d{1,4}\.wav$` (no path separators).

### `DELETE /v1/audio/{loop}` and `POST /v1/audio/prune`
Delete a loop's audio folder; prune by age `{ "olderThanDays": 30 }`.

### `POST /v1/shutdown`
Graceful exit.

## WebSocket `/v1/stt`

One socket per round. The page opens it when the round starts and keeps it open.

### Client to server

Text frames (JSON):

| `type` | Fields | Meaning |
|---|---|---|
| `config` | `loop`, `round`, `sampleRate` (16000), `mode` (`auto` or `ptt`), `endSilenceMs`, `hints` (string[]), `saveAudio` (default true; false when retention is `never`) | first message; sets the turn rules and the Whisper hint words |
| `turn.begin` | `turn` (integer) | I am about to speak turn `k` (opens a turn in `ptt` mode; in `auto` mode the first detected speech opens it) |
| `turn.end` | | push-to-talk released, or "I'm done" pressed: finish the turn now |
| `turn.cancel` | | throw away the audio of the open turn |
| `echo.floor` | `rms` | measured echo level from the lobby test, used for barge-in |
| `interviewer.speaking` | `speaking` (bool) | the page says when the interviewer's audio starts and stops; while true, only speech clearly above the echo floor opens a turn (as a `bargein`) |
| `ping` | | keep-alive |

Binary frames: raw PCM, 16 kHz, mono, signed 16-bit little-endian, 20 ms per frame (640 bytes). The sidecar re-chunks internally.

### Server to client (JSON text frames)

| `type` | Fields | Meaning |
|---|---|---|
| `ready` | `model`, `sampleRate` | after `config` |
| `level` | `rms` (0 to 1), `speaking` (bool) | about 10 per second, drives the level ring |
| `speech.start` | `turn`, `t` | voice detected; `t` = ms since the socket opened |
| `phrase` | `turn`, `id`, `text`, `t0`, `t1`, `words` (Word[]), `final` (true) | one decoded phrase (cut at a pause of about 400 ms); the page appends it to the live captions |
| `silence` | `turn`, `ms` | silence since my last word; the page shows the "still listening" ring and can nudge after a long one |
| `turn.end` | `turn`, `text`, `words`, `t0`, `t1`, `durationMs`, `audio` (file name or null), `decodeMs`, `reason` | the whole turn: `reason` is `silence`, `ptt`, `button` or `timeout` (a turn is capped at 5 minutes) |
| `bargein` | `turn`, `t` | speech detected above the echo floor while the page said the interviewer is speaking; the page cuts the audio and sends `POST /v1/tts/cancel` |
| `busy` | `queued` | decoding is behind; the page shows "Catching up" |
| `error` | `code`, `message`, optional `turn` | `no_audio` (the turn had no words that passed the filter; no `turn.end` follows, so the page goes back to listening), `model_error` (model still loading), `decode_failed`, `bad_config` |
| `pong` | | answer to `ping` |

Word = `{ "w": "hash", "s": 1240, "e": 1520, "p": 0.97 }`. Times: `speech.start.t` and `turn.end.t0`/`t1` count ms from the moment the socket opened; `phrase.t0`/`t1` and every word time count ms from the start of the turn's audio (which begins about 0.25 s before the first detected word). The page adds the turn's start on the round clock to get `Turn.words` times (data-model.md).

### Rules

- Phrases and turns carry text only after the voice-activity detector says there was speech and the decoder's confidence passes the filter (average log-probability and no-speech probability thresholds); otherwise nothing is emitted for that stretch.
- One decode runs at a time; the next phrase waits in a queue (`busy` is sent when the queue is longer than 2).
- A turn is written to `audio/r<round>-t<turn>.wav` when it ends (unless retention is `never`).
- The socket survives the page being idle; if it drops, the page reconnects and sends `config` again. In v1 an open turn is dropped when the socket closes (no 10 s grace period); the page shows the reconnect banner and listening restarts.

## Non-functional requirements of the sidecar

| Item | Target |
|---|---|
| End of speech to `turn.end` | 1.5 s or less for the last phrase (median) |
| TTS first audio | Measured on the i5-9400F: Kokoro int8 0.7 s for a 5-word first sentence and 2.6 s for 20 words; Piper 0.05 to 0.3 s. Target: the first spoken sentence of a reply is 12 words or fewer, so Kokoro gives first audio in about 1.5 s |
| Memory | 2 GB or less total |
| CPU threads | STT uses 4, leaving 2 for Next and the Claude CLI |
| Start time | 20 s or less to `ready` (models load in the background; `/v1/health` reports `loading`) |
