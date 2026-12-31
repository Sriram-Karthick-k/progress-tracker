# Research: Voice Interview Module

Phase 0 output. Every "NEEDS CLARIFICATION" from the plan's Technical Context is resolved here, with how sure we are. Items marked **Spike** are decided now but must be measured in the first implementation task before anything depends on them.

## Machine facts (probed on this PC, 2026-12-14)

| Fact | Value | Consequence |
|---|---|---|
| CPU | Intel i5-9400F, 6 cores / 6 threads, 2.9 GHz | CPU-only inference; leave 2 cores for Next and the Claude CLI |
| RAM | 15.9 GB | Models up to about 2 GB are fine; avoid `medium` and larger |
| GPU | AMD Radeon RX 570 (4 GB) | No CUDA, so no GPU Whisper through CTranslate2 |
| Python | 3.13.15 with pip 26.2 | A Python sidecar is possible without installing a runtime |
| ffmpeg | missing | Do not depend on it; send raw 16 kHz PCM from the browser |
| Docker | Rancher Desktop present | Not used: audio latency through a VM is worse and the engine is easier native |
| Free disk | about 10 GB on E: | Models (about 1 GB) fit |
| `pip install --dry-run` on Python 3.13 | faster-whisper, kokoro-onnx, piper-tts, fastapi, uvicorn, websockets, numpy all resolve | The chosen stack installs on this interpreter (dry run only, nothing was installed) |

## R1. Speech-to-text engine

- **Decision**: `faster-whisper` (CTranslate2) in a local Python sidecar, model `small.en` at int8 on CPU, with `base.en` as the automatic fallback if the PC cannot keep up.
- **Rationale**: the user allowed installing Whisper. faster-whisper is the best-supported CPU path, gives word timestamps and a built-in Silero voice-activity detector (no PyTorch needed). The project README reports the `small` model at int8 transcribing 13 minutes in 1m42s on an i7-12700K with 8 threads, about 0.13 real-time factor ([README](https://github.com/SYSTRAN/faster-whisper)). This PC's CPU is older and has fewer threads, so expect roughly 0.25 to 0.4 (an estimate, not a measurement).
- **Alternatives considered**: browser Web Speech API (rejected by the user, absent in Brave, cloud-based); `whisper.cpp` (good CPU speed, Windows binaries, but HTTP only and weaker word timestamps and VAD integration; kept as the fallback if CTranslate2 misbehaves); transformers.js Whisper in Node (no Python, but slower on CPU and no integrated VAD); `medium` or `large` (too slow without a GPU); cloud APIs (paid, leaves the PC).
- **Spike S1**: `voice-service/bench/stt_bench.py` runs 3 sample clips (10 s, 30 s, 60 s) and prints the real-time factor for `base.en` and `small.en`. Rule: choose `small.en` if a 20-second phrase decodes in 6 seconds or less, otherwise `base.en`.
- **Measured (2026-12-14, i5-9400F, int8, 4 threads, faster-whisper 1.2.1)**: `small.en` real-time factor 0.14 to 0.26 (0.21 on the 30 s clip), a 20 s phrase decodes in **3.3 s**, model load 47 s; `base.en` factor 0.05, 20 s phrase in 1.1 s, load 17 s. Word error rate on the synthetic clips was 0 to 8 percent for `small.en` and 6 to 8 percent for `base.en` (Windows built-in voice, not a human, so only a rough guide). The installed version accepts `hotwords`; on the 30 s clip it cut `base.en` errors from 6.7 to 2.7 percent. **Chosen: `small.en` (rule met: 3.3 s is under 6 s), `base.en` stays the automatic fallback.** The estimate above (0.25 to 0.4) was pessimistic.

## R2. Turning speech into text without losing the flow (endpointing and chunking)

- **Decision**: the browser sends 16 kHz mono 16-bit PCM over a WebSocket. The sidecar runs voice-activity detection on every 32 ms frame and **cuts a phrase at each pause of about 400 ms**. Each finished phrase (typically 3 to 12 seconds) is decoded right away in the background, so captions appear phrase by phrase and only the last phrase is left to decode when I stop. The turn ends after **1.6 s of silence** by default (adjustable 0.8 to 4 s), or on a push-to-talk release.
- **Rationale**: re-decoding a growing 30-second buffer every second (the naive "streaming" approach) multiplies the CPU cost, which this PC cannot afford. Pause-chunking decodes each second of audio once. A long think-aloud silence is normal in interviews, so the default end-of-turn silence is patient and the room shows a "still listening" ring instead of cutting me off.
- **Alternatives considered**: local-agreement streaming (word-by-word partials, but several times the CPU); MediaRecorder with webm/opus (needs ffmpeg or PyAV decoding, adds latency); fixed 5-second chunks (cuts words in half).
- **Trade-off accepted**: captions lag by about one phrase. There are no word-by-word partials in v1.

## R3. Whisper's known weaknesses and the mitigations

| Weakness | Mitigation |
|---|---|
| Invents text on silence or noise ("Thank you.") | VAD gating, `condition_on_previous_text=False`, drop phrases with low average log-probability or high no-speech probability |
| Drops fillers ("um", "uh") | An `initial_prompt` written in a disfluent style nudges it to keep them; the report labels filler counts as approximate and also measures hesitation from pauses |
| Mishears technical terms | Per-round hints: the problem name, topic titles and a glossary go into `initial_prompt` only (**Spike S1** confirms `hotwords` exists, but passing the same hints a second time as `hotwords` made a clip's leftover tail decode as the hints read back and then loop, T143) |
| Reads the hints back and loops on the tail of a clip ("O of n log n" 100 times) | Hints only in `initial_prompt`; `max_new_tokens` from the clip length; words past the end of the audio, runs of zero-length words and a group repeated 6 or more times are dropped (`voice-service/stt.py`, T143) |
| Accent | `small.en` handles Indian English well enough in general; SC-002 measures it on a technical script |

## R4. The interviewer's voice (text-to-speech)

- **Decision**: a `TtsEngine` interface in the sidecar with two implementations: **Kokoro-82M** through `kokoro-onnx` (more natural) and **Piper** through `piper-tts` (much faster, more robotic). The first run benchmarks both and picks Kokoro only if it synthesises at 2x real time or better on this CPU; otherwise Piper. The browser's own `speechSynthesis` stays as a zero-install last resort.
- **Rationale**: public benchmarks (none on Windows CPU) put Piper at roughly 30x real time and Kokoro at 1.6x to 10x depending on the hardware, with Kokoro rated more natural ([TTS benchmark](https://5uck1ess.github.io/tts-bench/mac-default/speed.html), [Kokoro vs Piper vs Kitten](https://offlinetts.com/blog/browser-tts-showdown-kokoro-piper-kitten/)). Which one wins here is unknown until measured. Since I speak sentence by sentence, a 1.6x engine still keeps ahead of playback.
- **Alternatives considered**: XTTS and other large voice-cloning models (too heavy on CPU); cloud voices (paid, leaves the PC).
- **Spike S2**: `voice-service/bench/tts_bench.py` prints time-to-first-audio and real-time factor for both engines on a 20-word sentence.
- **Measured (2026-12-14, same PC)**: Kokoro int8 (`kokoro-v1.0.int8.onnx`, 92 MB) real-time factor 0.38 to 0.42, which is **2.4x to 2.6x faster than playback**; a 20-word sentence takes 2.6 s to the first audio, the short first sentence of a typical reply 0.7 s. Kokoro full precision (325 MB) is slower (factor 0.44 to 0.48) with no practical gain. Piper `en_US-lessac-medium` has factor 0.04 to 0.05 (about 20x playback) and 0.05 to 0.3 s to first audio. **Chosen: Kokoro int8 by the 2x rule, Piper kept as the selectable fast voice and the automatic fallback.** Consequence for the latency budget: keep the interviewer's first sentence short (the prompt already asks for 1 to 3 short sentences) and let the sidecar synthesise sentence 2 while sentence 1 plays. Samples to listen to are in `voice-service/models/tts/sample-*.wav`.

## R5. The interviewer's brain and the latency budget

- **Decision**: reuse the Claude CLI that Practice and the Weekly Plan already use (`lib/claude/claudeRun.ts`), with **no tools at all** for interview turns, run in an empty temporary folder so no project files are in reach. Preferred mode: one **long-lived process per round** using `--input-format stream-json --output-format stream-json --include-partial-messages`, so there is no cold start per turn and the context stays warm. The reply is cut into sentences as it streams, and each sentence goes to TTS immediately. Fallback mode: one process per turn with the transcript so far in the prompt.
- **Rationale**: no new key, no new bill, same authentication the app already has. Streaming input exists and is documented only in passing; a community driver keeps the process alive between turns ([headless docs](https://code.claude.com/docs/en/headless), [docs gap issue](https://github.com/anthropics/claude-code/issues/24594)). Because the on-disk transcript is the source of truth, a dead process is rebuilt from it, so the undocumented part is never a single point of failure.
- **Latency budget (target, median)**: end-of-speech to final text 1.5 s (VAD 0.4 s plus decoding the last phrase) + first sentence from Claude 2.5 s + first TTS audio 0.8 s = about 5 s. Cold-start fallback adds about 3 s, which breaks SC-001, so the persistent mode is a requirement, not an option, unless Spike S3 shows otherwise.
- **Gap fillers**: a short pre-rendered acknowledgement ("Mm-hm.", "Okay.", "Right.") can play while the model thinks if the gap exceeds 2.5 s. Used sparingly, otherwise it sounds fake.
- **Alternatives considered**: direct Anthropic API with streaming (lowest latency, but needs an API key the project does not have today; the brain is behind an `InterviewBrain` interface so it can be swapped later); a local LLM (quality too low for follow-ups); the Agent SDK (a new dependency for the same result).
- **Spike S3**: a 20-line script drives `claude -p` with stream-json in both directions for 5 turns and records time-to-first-sentence per turn and whether context survives.
- **Measured (2026-12-14, `scripts/spike-claude-stream.mjs`, claude 2.1.337, model `sonnet`, `--effort low`, `--tools ""`, own `--system-prompt`, empty working folder)**: one long-lived process answered 5 turns; first text token 0.6 to 2.1 s, **first complete sentence 0.8 to 2.2 s (median 1.5 s)**, whole reply 1.0 to 2.7 s; turn 5 correctly recalled two facts from turn 1; cost about 0.015 USD for the 5 turns; nothing from the user's own Claude settings or memory leaked into the replies. **Chosen: persistent process per round (preferred mode), per-turn process as the fallback.** The latency budget improves: first sentence about 1.5 s instead of the 2.5 s assumed, so the median end-to-end estimate is about 4 s (1.5 s speech-to-text, 1.5 s Claude, 1 s first audio).
- **Model**: `sonnet` for turns and analysis, configurable in one constant. The runner's existing 3 USD per-run cap is kept per process.

## R6. Emotion extraction "from my words"

- **Decision**: three layers, words first.
  1. **Lexical signals, local and instant (code)**: hedges ("I think", "maybe", "not sure", "sort of"), fillers, apologies, self-corrections ("I mean", "sorry, let me redo"), negations, certainty words ("definitely", "obviously"), question-back counts, sentence length and restarts. Pause and rate data from the VAD timeline are added.
  2. **Affect tagging per turn after each round (Claude, batch)**: a fixed label set (confident, steady, enthusiastic, curious, uncertain, anxious, frustrated, defensive, flat) with valence -1 to 1, arousal 0 to 1, certainty 0 to 1, one to three **verbatim evidence quotes**, and the situation (for example "right after a hint"). The server rejects any quote that is not a verbatim substring of that turn and asks once more.
  3. **Acoustic prosody, local, optional**: loudness variation and speech-rate variation from the audio, used only as supporting evidence ("rate jumped 40 percent while hedging"). A neural speech-emotion model and pitch tracking are deferred (v2); the report format already has room for them.
- **Rationale**: the user asked for emotions from the words. Text plus timing is the strongest honest signal available without a GPU; asking for quotes makes the output checkable, and the correction flag (FR-016) measures real accuracy over time. Emotions are always shown as estimates with a certainty value, never as facts.
- **Display policy**: hidden in the live room by default ("reveal after the interview"), because watching an emotion meter while interviewing makes people self-conscious. A setting turns it on.
- **Alternatives considered**: speech-emotion neural models on the audio (extra 300 MB to 1 GB, weaker on Indian English, still needs words for context); a sentiment lexicon alone (too blunt: "I'm not sure this is O(n)" is negative in a lexicon but is calibrated, not distressed).

## R7. Scoring and rubrics

- **Decision**: deterministic numbers (delivery metrics) are computed in code. Claude only judges qualities that need judgement, against a **fixed rubric per round type**, each dimension 1 to 5 with evidence quotes and a turn reference. Overall 0 to 100 is a weighted sum (default DSA 30, LLD 20, HLD 30, Final 20, renormalised for the rounds actually taken). Verdict bands: Strong hire, Hire, Lean hire, Lean no hire, No hire.
- **Rubrics**:
  - DSA: clarifying questions, approach before code, complexity analysis, correctness (dry run and edge cases), code quality, thinking aloud, hint dependence.
  - LLD: requirements and scope, entities and relationships, SOLID and patterns used with reason, extensibility, concurrency and edge cases, trade-offs.
  - HLD: requirements and estimation, API and data model, component design, scaling and bottlenecks, reliability and consistency, trade-offs and deep dive.
  - Final: ownership and impact, project depth, decision making, collaboration and conflict, motivation and fit, questions asked back.
- **Rationale**: LLM scores drift between runs, so every score carries evidence the user can check, and the hard numbers never depend on the model.

## R8. Topic selection (reusing what the app already knows)

- **Decision**: DSA problem from the existing `PROBLEMS` list, biased to weakest patterns (`patternMastery`), flagged-for-revisit items and the chosen difficulty ceiling (`lib/practice/practiceParse.ts` ceilings); the interviewer **paraphrases** the problem in its own words instead of reading a copied statement. LLD and HLD topics come from the existing `lld` and `hld` resource domains, least-covered first. Final uses the profile. "Let Claude choose" is always available.
- **Rationale**: the interview becomes a test of what the app says is weak, and no problem text is copied.

## R9. Where things live (storage and privacy)

- **Decision**: `data/interviews/<n>/session.json` (turns, metrics, affect) and `data/interviews/<n>/audio/turn-<k>.wav` (my voice only, 16 kHz mono), plus `data/interviews/profile.json` and `settings.json`. `data/` is added to `.gitignore`. The finished report is also written as a **locked Notebook folder** `content/notes/interviews/interview-<NNN>/` (`report.md`: summary, scores, delivery table, emotion moments with quotes, actions; and a `round-<i>-<type>.md` per round with what was made in it: question, code, design notes and diagram, the board; no full transcript, no audio), controlled by a "save report to Notebook" setting. Writes are atomic (temp file, then rename), as in `lib/practice/practice.ts`.
- **Rationale**: the notes sync commits `content/`, so audio and raw speech must live outside it (SC-006). Keeping the report as a note matches Practice and makes it searchable. The existing lock list in `lib/notes/noteLock.ts` gets `["interviews"]`.
- **Retention**: audio deleted by age (7, 30 days, forever, never keep); transcripts and reports stay.

## R10. Transport and the engine lifecycle

- **Decision**: a FastAPI sidecar bound to `127.0.0.1:7375`. The **browser talks to it directly** (WebSocket for audio in, HTTP for speech out), because Next 14 route handlers cannot hold a WebSocket. Next only manages it: `lib/voice/voiceEngine.ts` starts it (hidden window, detached, parent-pid watchdog so it exits when the app exits), reports status, runs setup, and hands out a **per-run random token** that the sidecar checks together with the request `Origin` (localhost and 127.0.0.1 on the app's port).
- **Rationale**: this is the same shape as the MySQL engine (a managed helper with a status route) and keeps the "no manual commands" rule: the Interview page starts it on demand. Binding to loopback plus token plus origin check keeps it unreachable from the network.
- **One-time setup** is a background job in the app (create `voice-service/.venv`, install pinned packages, download models into `voice-service/models/`, run both benchmarks, write `engine.json`), with progress in the page, like the Claude jobs.
- **Alternatives considered**: proxying audio through Next (no WS support); a Next custom server (replaces how `InterviewPrep.exe` and `npm run dev` start the app); Docker (audio and CPU overhead).

## R11. Phone and the network

- **Decision**: live voice rounds are **PC only**. `isLocalRequest` already refuses non-local callers for anything that runs programs, and browsers only allow the microphone on `localhost` or HTTPS. Hub, history, reports and settings are responsive and work from a phone for reading.
- **Rationale**: the engine is on the PC and uses its CPU; a phone on the LAN cannot reach a loopback sidecar or open the mic over plain HTTP. Supporting it would need HTTPS and a LAN-exposed engine, which is a separate decision.

## R12. Workspaces

- **Decision**: DSA uses **CodeMirror 6** (small, themeable, works in Next without workers) with Java as the default language plus Python, JavaScript, C++ and Go. LLD uses a text/Markdown editor with a live **Mermaid** class diagram preview (Mermaid is already a dependency). HLD uses **Excalidraw** (already a dependency) lazily loaded, plus a notes box. Final has no workspace. Workspace content is sent to the interviewer when it changes (debounced, capped at 8 000 characters, diff against the last version).
- **Rejected**: Monaco (several MB, web workers and extra Next configuration); a bare textarea (no indentation or highlighting makes writing code painful).

## R13. Echo, barge-in and headphones

- **Decision**: ask the browser for echo cancellation, noise suppression and auto gain. Barge-in works only while the microphone level during interviewer speech clearly exceeds the measured echo floor (calibrated in the lobby test); the lobby recommends headphones and falls back to push-to-talk when echo is high.

## R14. Testing approach

- **Decision**: pure code (metrics, lexicons, phrase and turn state machine, report validation, session store) tested with `node:test` run through `tsx` (already used by `npm run data:check`); sidecar tested with `pytest` using pre-recorded WAV fixtures and a fake audio stream; UI checked with the Playwright scripts already used for this app (a fake microphone fed from a WAV with Chromium's `--use-file-for-fake-audio-capture`).
- **Rationale**: there is no test framework in the project today; adding the smallest one that works keeps the change small.

## Resolved clarifications

| Question | Resolution |
|---|---|
| STT model and size | `small.en` int8 CPU, `base.en` fallback, confirmed by Spike S1 |
| TTS engine | Kokoro or Piper by benchmark (Spike S2), browser voice as last resort |
| Claude path and latency | Persistent stream-json process per round, per-turn fallback (Spike S3) |
| Emotion method | Lexical + Claude affect tagging with verifiable quotes + light prosody; no neural SER in v1 |
| Phone | Reading only; live rounds PC only |
| Code and diagram editors | CodeMirror 6, Mermaid, Excalidraw |
| Storage | `data/interviews/` (git-ignored) plus a locked report note |
| Engine start without manual commands | App-managed sidecar with one-click setup |
