---

description: "Task list for the Voice Interview Module"
---

# Tasks: Voice Interview Module

**Input**: Design documents from `/specs/001-interview-module/`

**Prerequisites**: plan.md, spec.md, research.md, data-model.md, contracts/, quickstart.md

**Tests**: Included. The plan commits to tests for the pure logic (`node:test` through `tsx`) and the voice service (`pytest`) because honest numbers and verbatim evidence are the product; each story lists its tests first, and they must fail before the implementation. Browser checks are in the Polish phase.

**Organization**: Tasks are grouped by user story so each can be built and tried on its own.

## Format: `- [ ] T### [P?] [US#?] Description with file path`

- **[P]**: can run in parallel (different files, no unfinished dependency)
- **[US#]**: the user story from spec.md (Setup, Foundational and Polish tasks have none)
- A reference such as T014 in a description means that task must be done first
- Data-model fields are cited as Entity dot field in backticks, for example `Round.status` (see data-model.md); the constraint lives there and is not repeated here

## Path Conventions

Single Next.js project plus one sibling Python service, as in plan.md Project Structure: `app/`, `components/interview/`, `lib/`, `tests/interview/`, `public/worklets/`, `voice-service/`, runtime data in `data/interviews/` (git-ignored).

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Folders, packages, the developer copy of the voice engine, and the three spikes that confirm the design before UI work depends on it.

- [X] T001 Create the folders from plan.md: `app/interview/`, `app/api/interview/`, `components/interview/` (with `hooks/`, `workspaces/`, `report/`), `public/worklets/`, `tests/interview/`, `voice-service/` (with `bench/` and `tests/`)
- [X] T002 [P] Add `data/`, `voice-service/.venv/`, `voice-service/models/` and `__pycache__/` to `.gitignore` (do not touch `next.config.mjs` or the archive folder)
- [X] T003 [P] Add the CodeMirror 6 packages (`@codemirror/state`, `@codemirror/view`, `@codemirror/commands`, `@codemirror/language`, `@codemirror/lang-java`, `@codemirror/lang-python`, `@codemirror/lang-javascript`, `@codemirror/lang-cpp`) to `package.json` and install them
- [X] T004 [P] Add the script `"test:interview": "tsx --test tests/interview/*.test.ts"` to `package.json` (`tsx` is already a dev dependency)
- [X] T005 [P] Create `voice-service/requirements.txt` with `faster-whisper`, `onnxruntime`, `kokoro-onnx`, `piper-tts`, `fastapi`, `uvicorn`, `websockets`, `numpy`, `psutil` and `pytest`; replace each with an exact pinned version after the first successful install (plan.md Technical Context)
- [X] T006 Create `voice-service/.venv` with Python 3.13 and install `voice-service/requirements.txt`; document the developer steps in `voice-service/README.md` (US4 later turns this into the one-click setup). Depends on T005
- [X] T007 [P] Write `voice-service/tests/make_fixtures.ps1`, which uses the Windows built-in speech synthesiser (SAPI) to synthesise 16 kHz mono WAV clips of about 10 s, 30 s and 60 s from known text, and write the 20-sentence technical script (HashMap, Kafka, idempotent, sharding and similar terms) to `voice-service/tests/fixtures/script.txt`
- [X] T008 Spike S1: write `voice-service/bench/stt_bench.py`, which prints the real-time factor of `base.en` and `small.en` (int8, 4 threads) on the fixture clips, the decode time of a 20-second phrase, and whether the installed faster-whisper accepts `hotwords`. Depends on T006, T007
- [X] T009 [P] Spike S2: write `voice-service/bench/tts_bench.py`, which prints time to first audio and real-time factor for Kokoro and Piper on a 20-word sentence. Depends on T006
- [X] T010 [P] Spike S3: write `scripts/spike-claude-stream.mjs`, which drives `claude -p --input-format stream-json --output-format stream-json` for 5 turns with no tools and prints time to first sentence per turn and whether turn 5 remembers turn 1
- [X] T011 Run the three spikes and update the Decision lines of R1, R4 and R5 in `specs/001-interview-module/research.md` with the measured numbers and the chosen STT model, TTS engine and interviewer mode (persistent process or per turn). Depends on T008, T009, T010

**Checkpoint**: the spike numbers are recorded; every fallback decision in research.md is final before Phase 2.

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Pure types and logic with tests, session storage, the Claude runner changes, the voice service core, and the shared browser pieces. No user story can start before this is done.

**⚠️ CRITICAL**: No user story work can begin until this phase is complete.

### Types, lexicon, metrics, validation, state rules (pure TypeScript)

- [X] T012 [P] Create `lib/interview/interviewTypes.ts` (no Node imports, client-safe): every type, enum and range from data-model.md, namely `Loop.v`, `Loop.status`, `Loop.preset`, `Loop.rounds` (1 to 8), `LoopSettings.persona`, `LoopSettings.speechRate`, `LoopSettings.turnMode`, `LoopSettings.endSilenceMs`, `LoopSettings.revealEmotion`, `LoopSettings.ceiling`, `LoopSettings.audioRetention`, `Round.type`, `Round.status`, `Round.timeBoxMin`, `Round.analysis`, `Topic.kind`, `Workspace.kind`, `Turn.who`, `Turn.source`, `Word.p`, `AffectSample.label`, `AffectSample.valence`, `AffectSample.arousal`, `AffectSample.certainty`, `RoundScore.dimensions`, `RoundScore.overall`, `LoopReport.overall`, `LoopReport.actions`, `Profile.projects`, plus the rubric keys per round type from research.md R7 and the default round weights and time boxes
- [X] T013 [P] Write failing tests `tests/interview/lexicon.test.ts`: filler, hedge, certainty, apology and self-correction counts on fixed sentences, including multi-word phrases and word-boundary cases
- [X] T014 [P] Write failing tests `tests/interview/metrics.test.ts`: `TurnSignals` and `DeliveryMetrics` from a fixed turn list with word timings, per data-model.md `DeliveryMetrics` definitions (a long pause is 6 s or more of silence inside my turn, response latency, talk ratio, restarts, `approximate.fillers` always true)
- [X] T015 [P] Write failing tests `tests/interview/validate.test.ts`: the verbatim-quote check accepts a quote that is in the turn (case and whitespace normalised) and rejects a paraphrase; shape checks for data-model.md `AffectSample.evidence` (1 to 3), `AffectSample.valence`, `AffectSample.arousal`, `AffectSample.certainty`, `RoundScore.dimensions` (score 1 to 5), `RoundScore.overall` (0 to 100) and `LoopReport.actions` (exactly 3), validated against `specs/001-interview-module/contracts/report.schema.json`
- [X] T016 [P] Write failing tests `tests/interview/state.test.ts`: allowed and refused transitions for data-model.md `Loop.status` and `Round.status` (at most one live round, a started round never returns to pending, abandon from any state before done), `Turn.k` strictly increasing, `Turn.t0` and `Turn.t1` monotonic except on `Turn.bargeIn`, `Round.turns` append only, `Turn.words` only for `me` with `voice` source, `Turn.audio` only for the `voice` source, `Round.elapsedSec` counts only while live
- [X] T017 [P] Create `lib/interview/interviewLexicon.ts`: pure word and phrase lists and counters used by `TurnSignals` (fillers, hedges, certainty words, apologies, self-corrections). Makes T013 pass
- [X] T018 Create `lib/interview/interviewMetrics.ts`: `turnSignals()` and `deliveryMetrics()` per data-model.md `TurnSignals` and `DeliveryMetrics` (words per minute median and p90, fillers and hedges per 100 words, long pauses, response latency, talk ratio, restarts, clarifying questions). Makes T014 pass. Depends on T012, T017
- [X] T019 [P] Create `lib/interview/interviewValidate.ts`: `validateAnalysis()` (shape against `contracts/report.schema.json`) and `isVerbatim()` (normalised substring test) enforcing data-model.md `AffectSample.evidence` and `RoundScore.dimensions` evidence quotes. Makes T015 pass. Depends on T012
- [X] T020 [P] Create `lib/interview/interviewState.ts`: pure transition functions for data-model.md `Loop.status`, `Round.status`, `Round.turns`, `Turn.k`, `Turn.t0`, `Turn.t1`, `Turn.words`, `Turn.audio`, `Round.elapsedSec`, returning a result or a plain-text refusal. Makes T016 pass. Depends on T012

### Session storage and shared server changes

- [X] T021 [P] Write failing tests `tests/interview/store.test.ts` (temp directory): create returns the next `Loop.n` and numbers are never reused after delete, atomic write leaves no partial file, `Round.brief` and the `Topic.title` of an unfinished blind round are stripped from the public view, `Workspace.snapshots` keep at most 30 entries of at most 20 000 characters each, reload resumes an unfinished loop
- [X] T022 Create `lib/interview/interview.ts` (server only): read and write `data/interviews/<n>/session.json`, `settings.json`, `profile.json` with temp-file-then-rename writes; `Loop.n` allocation, `Loop.v` schema version, public view stripping `Round.brief` and the `Topic.title` of unfinished blind rounds, `Workspace.snapshots` cap, list and delete. Makes T021 pass. Depends on T012, T020
- [X] T023 [P] Add `["interviews"]` to `LOCKED_FOLDERS` in `lib/notes/noteLock.ts` so the report notes are read-only in the Notebook
- [X] T024 [P] Extend `lib/claude/claudeRun.ts` without changing its existing callers: optional `cwd`, optional `inputFormat: "stream-json"` with a way to write further user messages to the child's stdin, and optional `includePartialMessages`; keep the safety rules (no user settings, spending and time caps)

### Voice service core (Python sidecar)

- [X] T025 [P] Create `voice-service/protocol.py`: message types, constants and the token and origin rules of `specs/001-interview-module/contracts/voice-service.md`
- [X] T026 [P] Write failing pytest `voice-service/tests/test_vad.py`: a fixture with two pauses is cut into phrases at pauses of about 400 ms and the turn ends after the configured silence (`LoopSettings.endSilenceMs` range 800 to 4000, see data-model.md); pure silence emits nothing
- [X] T027 [P] Write failing pytest `voice-service/tests/test_stt_fixture.py`: the fixture clip transcribes to its known text within a word-error tolerance, silence and noise yield no text, words carry `p` between 0 and 1 (data-model.md `Word.p`)
- [X] T028 [P] Write failing pytest `voice-service/tests/test_auth.py`: missing token gives 401, wrong origin gives 403, loopback-only binding is configured, a socket without a token is refused
- [X] T029 [P] Write failing pytest `voice-service/tests/test_audio_store.py`: only names matching `^r\d{1,2}-t\d{1,4}\.wav$` are served, path tricks are refused, Range requests work, delete and prune by age work
- [X] T030 Create `voice-service/vad.py`: Silero VAD (the ONNX model bundled with faster-whisper) over 32 ms frames, phrase cut at about 400 ms of silence, end-of-turn silence, speech start and level events, barge-in test against the echo floor. Makes T026 pass. Depends on T025
- [X] T031 Create `voice-service/stt.py`: faster-whisper `small.en` int8 on 4 threads (model per the S1 decision), one decode at a time with a queue and the `busy` signal, `initial_prompt` and `hotwords` from the round hints plus a disfluent-style prompt, `condition_on_previous_text=False`, a confidence filter on average log-probability and no-speech probability, word timestamps. Makes T027 pass. Depends on T025
- [X] T032 [P] Create `voice-service/tts.py`: a `TtsEngine` interface with Kokoro (`kokoro-onnx`) and Piper (`piper-tts`) implementations, voice list, speed, cancel, engine chosen from the S2 result stored in `voice-service/engine.json`. Depends on T025
- [X] T033 [P] Create `voice-service/audio_store.py`: write `data/interviews/<loop>/audio/r<round>-t<turn>.wav` (16 kHz mono PCM), name validation, Range reads, delete a loop's audio, prune by age. Makes T029 pass
- [X] T034 Create `voice-service/main.py`: FastAPI app bound to `127.0.0.1:7375`, token and origin checks, CORS for the app origin, `GET /v1/health`, `GET /v1/voices`, `POST /v1/tts`, `POST /v1/tts/cancel`, `POST /v1/stt/file`, `GET /v1/audio/{loop}/{file}`, `DELETE /v1/audio/{loop}`, `POST /v1/audio/prune`, `POST /v1/shutdown`, and the `/v1/stt` WebSocket exactly as in `contracts/voice-service.md`; models load in the background and health reports `loading`. Makes T028 pass. Depends on T030, T031, T032, T033

### Engine control and browser plumbing

- [X] T035 Create `lib/voice/voiceEngine.ts` (server only, state kept on `globalThis` like `lib/practice/mysqlEngine.ts`): status, start by spawning `voice-service/.venv` Python hidden and detached with a random per-run token in its environment, stop, restart, pid file `data/voice.pid`; states per data-model.md VoiceEngine state (`not-set-up`, `setting-up`, `starting`, `ready`, `error`). Depends on T034
- [X] T036 Create `app/api/interview/voice/route.ts`: `GET` returns the state, url and token (starts a stopped engine), `POST` handles `start`, `stop`, `restart`; local requests only via `isLocalRequest` from `lib/server/localOnly.ts`. Depends on T035
- [X] T037 [P] Create `public/worklets/pcm-capture.js`: an AudioWorklet that downsamples microphone audio to 16 kHz mono signed 16-bit and posts 20 ms frames
- [X] T038 [P] Create `components/interview/hooks/useMicStream.ts`: `getUserMedia` with echo cancellation, noise suppression and auto gain, device list and choice, level meter value, frames from T037, clear errors for denied or missing microphone
- [X] T039 Create `components/interview/hooks/useVoiceEngine.ts`: polls `/api/interview/voice`, opens the `/v1/stt` WebSocket with the token, sends `config`, surfaces `phrase`, `turn.end`, `level`, `bargein`, `busy`, `error` events, reconnects, and exposes `speak(text)` that fetches `/v1/tts` and queues audio. Depends on T036, T038
- [X] T040 [P] Add an Interview entry (microphone icon) after Practice in `components/layout/Sidebar.tsx` (active for `/interview` and below) and a page entry in `components/layout/CommandPalette.tsx`

**Checkpoint**: `npm test` and `pytest voice-service/tests` pass; the engine starts and a test phrase is transcribed from the developer copy.

---

## Phase 3: User Story 1 - Run one spoken round end to end (Priority: P1) 🎯 MVP

**Goal**: Start a DSA round, talk with a spoken interviewer, write code, ask for a hint or a repeat, interrupt it, and finish by the interviewer's wrap-up or the clock. Every turn is saved as it happens.

**Independent Test**: With the engine ready, start a DSA-only round from the minimal hub and speak three answers: captions show my words phrase by phrase, the interviewer replies by voice within about 6 s, a short thinking silence does not end my turn, barge-in stops the interviewer, and `data/interviews/<n>/session.json` holds every turn (quickstart.md Scenario 3).

**Note**: This story is runnable once the engine is started by the developer copy from Phase 1; the one-click setup arrives in US4.

### Tests for User Story 1 (write first, they must fail)

- [X] T041 [P] [US1] Write failing tests `tests/interview/sentences.test.ts`: a streamed reply is cut into complete spoken sentences, `[[END_ROUND]]` is stripped and reported as a control flag, markdown and code fences never reach speech
- [X] T042 [P] [US1] Write failing tests `tests/interview/live.test.ts`: the live-room reducer moves between idle, listening, thinking and speaking, handles barge-in (interviewer cut to the words actually spoken, `Turn.bargeIn` set), the thinking-silence ring and the 'I need a minute' 90 second nudge suppression
- [X] T043 [P] [US1] Write failing tests `tests/interview/prompts.test.ts`: the DSA prompt places `Round.brief` in the system part only, wraps candidate speech and workspace in `<candidate_speech>` and `<workspace>` blocks marked as data, disallows every tool, and contains the hint ladder and the spoken-output rules from `contracts/interview-api.md`

### Implementation for User Story 1

- [X] T044 [P] [US1] Create `lib/interview/interviewSentences.ts`: streaming sentence splitter and control-marker parser. Makes T041 pass
- [X] T045 [P] [US1] Create `lib/interview/interviewLive.ts`: the pure live-room reducer and its events. Makes T042 pass. Depends on T012
- [X] T046 [US1] Create `lib/interview/interviewPrompts.ts`: the interviewer system prompt builder for the `dsa` round type (persona from `LoopSettings.persona`, hint ladder, one question at a time, 1 to 3 short spoken sentences, time awareness, no solution leaks) and the per-turn user message with the data blocks. Makes T043 pass. Depends on T012
- [X] T047 [P] [US1] Create `lib/interview/interviewPick.ts`: choose a DSA problem from `PROBLEMS` biased to the weakest patterns (`patternMastery` in `lib/progress/study.ts`) and flagged items within the difficulty ceiling (`LoopSettings.ceiling`, `withinCeiling` in `lib/practice/practiceParse.ts`), set `Topic.kind`, `Topic.ref`, `Topic.hints` and write the hidden `Round.brief` (expected approach and pitfalls; the interviewer paraphrases the problem). Depends on T012
- [X] T048 [US1] Create `lib/interview/interviewBrain.ts`: `InterviewBrain` interface; implementation with one long-lived Claude process per round (stream-json in and out, no tools, empty temp working folder, model constant, existing spending and time caps) that streams sentences, plus the per-turn fallback and automatic rebuild of a dead process from the saved turns (last 40 turns plus a one-paragraph summary). Uses the changes from T024. Depends on T044, T046, T022
- [X] T049 [US1] Create `app/api/interview/route.ts`: `GET` list of loops and `POST` create for the `dsa` preset only (one round, default 45 minutes, topic from T047, `LoopSettings` copied from `settings.json` defaults), local-only for `POST`. Depends on T022, T047
- [X] T050 [US1] Create `app/api/interview/[n]/route.ts`: `GET` public view and `PATCH` actions `start`, `pause`, `resume`, `abandon`, `round.start`, `round.end` and `workspace`, each checked with T020 (409 when not allowed) and the clock running only while the round is live (data-model.md `Round.elapsedSec`). Depends on T022, T020
- [X] T051 [US1] Create `app/api/interview/[n]/turn/route.ts`: Server-Sent Events as specified in `contracts/interview-api.md` (`sentence`, `control`, `done`, `error`), appending my turn with its `TurnSignals` from T018, handling the `start`, `hint`, `repeat`, `think` and `end-time` events and counting `Round.hintsUsed`. Depends on T048, T018, T050
- [X] T052 [US1] Create `app/api/interview/[n]/turn/confirm/route.ts`: idempotent write of the interviewer turn with the text actually heard (cut at a barge-in). Depends on T050
- [X] T053 [P] [US1] Create `components/interview/Orb.tsx`: the interviewer orb (idle, listening, thinking, speaking) animated with `framer-motion`, reacting to an audio level, with the state also written as text for accessibility
- [X] T054 [P] [US1] Create `components/interview/Captions.tsx`: the interviewer's current sentence and my words appearing phrase by phrase with the still-listening ring for the silence
- [X] T055 [P] [US1] Create `components/interview/MicControl.tsx`: level ring, an Auto or Hold segmented control, `Space` to talk in Hold mode, `M` to mute
- [X] T056 [P] [US1] Create `components/interview/QuickActions.tsx`: one segmented row with Hint, Repeat and I need a minute, plus a Type instead field that sends a `typed` turn; shortcuts `H` and `R`, disabled while the cursor is in an editor
- [X] T057 [P] [US1] Create `components/interview/TranscriptDrawer.tsx`: the full scrollable conversation, closed by default, toggled with `T`
- [X] T058 [P] [US1] Create `components/interview/hooks/useRoundClock.ts` and `components/interview/RoundClock.tsx`: countdown that runs only while live, a 5-minute notice, and the `end-time` event at zero
- [X] T059 [P] [US1] Create `components/interview/workspaces/CodeWorkspace.tsx`: CodeMirror 6 editor with a language picker (Java default, Python, JavaScript, C++), theme from the app's CSS variables, debounced autosave through `PATCH` `workspace` and a collapsed 'Problem as asked' strip
- [X] T060 [US1] Create `components/interview/hooks/useInterviewer.ts`: sends my finished turn to `/api/interview/{n}/turn`, reads the SSE stream, queues each sentence into TTS through T039, cuts audio and `POST /v1/tts/cancel` on barge-in, confirms the heard text, feeds T045. Depends on T045, T039, T051, T052
- [X] T061 [US1] Create `components/interview/InterviewerPanel.tsx`: orb, name and persona, current sentence, captions, mic control and quick actions grouped as in plan.md Experience Design section 4. Depends on T053, T054, T055, T056, T057
- [X] T062 [US1] Create `components/interview/LiveRoom.tsx` (DSA layout: workspace left, interviewer panel right, top bar with clock, Pause and a confirmed End round) and `app/interview/[n]/live/page.tsx`; collapse the sidebar like the Notebook, request the microphone here for now, below 1024 px use two tabs and below 768 px show 'Voice interviews run on the PC'. Depends on T061, T059, T058, T060
- [X] T063 [US1] Create `app/interview/page.tsx` as a minimal hub: one 'DSA only' tile that calls `POST /api/interview` then opens `/interview/{n}/live`, and a line showing the engine state from T039. Depends on T049, T062

**Checkpoint**: User Story 1 works on its own: a spoken DSA round with saved turns.

---

## Phase 4: User Story 2 - A package of rounds, n rounds (Priority: P1)

**Goal**: Build and run a loop of 1 to 8 rounds (Full loop, DSA only, Design pair, Custom) with a break screen between rounds and a working Resume.

**Independent Test**: Build a Custom loop of HLD then DSA, run both, see the break screen between them, close the tab mid-round and resume at the same round (quickstart.md Scenario 5).

**Note**: Independent of US3: a loop can finish and be abandoned or left unanalysed without a report.

### Tests for User Story 2 (write first, they must fail)

- [X] T064 [P] [US2] Write failing tests `tests/interview/build.test.ts`: presets expand to the right rounds and default time boxes (DSA 45, LLD 45, HLD 45, Final 30); data-model.md `Loop.rounds` accepts 1 to 8 and refuses 0 and 9; `Round.timeBoxMin` accepts 5 to 90; `Round.type` and `Topic.kind` reject unknown values; custom order is kept
- [X] T065 [P] [US2] Write failing tests `tests/interview/pick.test.ts`: LLD and HLD topics come from the `lld` and `hld` resource domains with the least-covered first, the Final round uses profile fields when present and a generic brief when empty

### Implementation for User Story 2

- [X] T066 [P] [US2] Create `lib/interview/interviewBuild.ts`: preset definitions, builder payload validation (`Loop.rounds`, `Loop.preset`, `Round.type`, `Round.timeBoxMin`, `Topic.kind`), weights per round type. Makes T064 pass. Depends on T012
- [X] T067 [US2] Extend `lib/interview/interviewPick.ts` with LLD and HLD pickers over `RESOURCE_DOMAINS` (`lld`, `hld`) and a Final picker that reads `profile.json` (data-model.md `Profile.projects`). Makes T065 pass. Depends on T047, T022
- [X] T068 [US2] Extend `lib/interview/interviewPrompts.ts` with the `lld`, `hld` and `final` interviewer prompts and briefs (rubric keys from `lib/interview/interviewTypes.ts`; the Final prompt uses the profile and never asks from a behavioural question bank). Depends on T046, T067
- [X] T069 [US2] Extend `app/api/interview/route.ts` `POST` for the presets `full`, `dsa`, `design` and `custom` with the `rounds` payload from `contracts/interview-api.md`, using T066 and T067. Depends on T049, T066
- [X] T070 [US2] Extend `app/api/interview/[n]/route.ts` with `round.skip`, the move of a finished round to `break`, starting the next round only on request, and `currentRound` bookkeeping. Depends on T050
- [X] T071 [P] [US2] Create `components/interview/RoundRow.tsx`: type segmented control, topic (Auto or pick from the app's problems and design topics), difficulty ceiling, time box, up and down buttons for reordering (no drag-only), remove
- [X] T072 [US2] Create `components/interview/LoopBuilder.tsx` and `app/interview/new/page.tsx`: preset tiles, the round list built from T071 with Add round (up to 8) and a total-time summary, and one divided panel for persona and voice; primary button leads to the loop's live room (or its lobby once US5 exists). Depends on T071, T069
- [X] T073 [US2] Rework `components/interview/InterviewHub.tsx` and `app/interview/page.tsx`: preset tiles for Full loop, DSA only, Design pair and Custom, plus a Resume card for any `live` or `paused` loop (stacks to one column at 390 px). Depends on T072
- [X] T074 [P] [US2] Create `components/interview/RoundStepper.tsx`: the round chips in the live room's top bar (done, current, upcoming)
- [X] T075 [P] [US2] Create `components/interview/BreakScreen.tsx`: 'Round done', four quick numbers from `DeliveryMetrics`, the next round card with Start now, an optional 5-minute break timer and Skip in a `...` menu
- [X] T076 [P] [US2] Create `components/interview/workspaces/DesignWorkspace.tsx`: Markdown or class-sketch editor with a live Mermaid class-diagram preview and debounced autosave (`Workspace.kind` is `text`)
- [X] T077 [P] [US2] Create `components/interview/workspaces/WhiteboardWorkspace.tsx`: lazily loaded Excalidraw canvas plus a notes box, scene saved as JSON (`Workspace.kind` is `canvas`, `Workspace.snapshots` capped per data-model.md)
- [X] T078 [US2] Update `components/interview/LiveRoom.tsx` and `app/interview/[n]/live/page.tsx`: choose the workspace by `Round.type` (none for `final`, with larger captions), show T074, switch to T075 between rounds, and Resume from `Loop.currentRound` with the saved transcript and workspace. Depends on T076, T077, T074, T075, T070, T068

**Checkpoint**: User Stories 1 and 2 both work: loops of 1 to 8 rounds with break screens and Resume.

---

## Phase 5: User Story 3 - The report: scores, delivery and emotions (Priority: P1)

**Goal**: After each round and at the end, produce delivery numbers, an emotion timeline with evidence, a rubric score per round, an overall verdict and a report page plus a locked Notebook note.

**Independent Test**: Finish a round, open its report, check that every evidence quote is verbatim in the transcript, that a hand count of one short turn matches the numbers, and that an emotion correction changes the summary (quickstart.md Scenario 6).

**Note**: Works on a single finished round, so it does not need US2.

### Tests for User Story 3 (write first, they must fail)

- [X] T079 [P] [US3] Write failing tests `tests/interview/report.test.ts`: round weights renormalise for the rounds taken, `LoopReport.overall` stays within 0 to 100, the emotion distribution uses `AffectSample.override` before `AffectSample.label`, the timeline is ordered, `LoopReport.actions` is exactly 3 items
- [X] T080 [P] [US3] Write failing tests `tests/interview/note.test.ts`: the report note contains scores, the delivery table and emotion moments with quotes, contains no full transcript and no audio path, and is skipped when `LoopSettings.saveToNotebook` is false

### Implementation for User Story 3

- [X] T081 [P] [US3] Create `lib/interview/interviewReport.ts`: pure aggregation of round scores into `LoopReport` (weights, `LoopReport.overall`, verdict band, distribution with overrides, timeline, moments). Makes T079 pass. Depends on T012
- [X] T082 [US3] Extend `lib/interview/interviewPrompts.ts` with the three analysis prompts (affect tagging with the fixed label set of `AffectSample.label` and the verbatim-quote rule, rubric scoring per round type, loop summary) that return the JSON of `contracts/report.schema.json`. Depends on T068
- [X] T083 [US3] Create `lib/interview/interviewAnalyze.ts`: the job steps delivery, affect, rubric and report; one Claude call per step with no tools, output checked by T019 (validate shape and verbatim quotes), one retry, then mark the part failed while keeping the delivery numbers (`Round.analysis` values from data-model.md); statuses for polling. Depends on T019, T018, T081, T082, T024
- [X] T084 [P] [US3] Create `lib/interview/interviewNote.ts`: render `LoopReport` as `content/notes/interviews/interview-<n>.md` (locked folder from T023), atomic write, honoring `LoopSettings.saveToNotebook`. Makes T080 pass. Depends on T081
- [X] T085 [US3] Create `app/api/interview/[n]/analyze/route.ts`: `POST` starts a round or loop job (202) and `GET` returns `{ status, step, error }`; local-only. Depends on T083
- [X] T086 [US3] Extend `app/api/interview/[n]/route.ts`: start the round analysis in the background on `round.end`, run the loop summary and the note when the last round is done (`Loop.status` `analyzing` then `done`), and add the `override` (`AffectSample.override`) and `reanalyze` actions. Depends on T070, T085, T084
- [X] T087 [P] [US3] Create `components/interview/report/ScoreRing.tsx`: overall score ring and verdict chip in the dashboard's visual language
- [X] T088 [P] [US3] Create `components/interview/report/RubricBars.tsx`: dimension bars 1 to 5 with the evidence quote expandable under each
- [X] T089 [P] [US3] Create `components/interview/report/DeliveryPanel.tsx`: pace against the 120 to 160 band, fillers and hedges per 100 words, long pauses, response time and talk ratio, each with one plain sentence and the 'approximate' note for fillers
- [X] T090 [P] [US3] Create `components/interview/report/EmotionStrip.tsx`: timeline strip across all rounds coloured from theme variables with text labels (colour is never the only signal), round dividers, and the distribution bar
- [X] T091 [P] [US3] Create `components/interview/report/MomentsList.tsx`: each moment with time, label chip, the quote, the situation, certainty, a tip, and a 'Not right' menu that sends the `override` action
- [X] T092 [P] [US3] Create `components/interview/report/TranscriptViewer.tsx`: All, Me and Interviewer filter, highlights for fillers, hedges and emotion moments
- [X] T093 [US3] Create `components/interview/report/ReportView.tsx` and `app/interview/[n]/page.tsx`: hero with score ring and summary, round tabs (chips on phones), rubric, delivery, emotions, strengths, work-on list, three next actions, transcript, and a `...` menu with Re-analyse; redirect to the lobby or live room while the loop is not done. Depends on T087, T088, T089, T090, T091, T092, T086
- [X] T094 [US3] Update `components/interview/BreakScreen.tsx` to poll `GET /api/interview/{n}/analyze` and show 'Analysing your answers…' with the current step. Depends on T075, T085
- [X] T095 [P] [US3] Add `liveMood()` to `lib/interview/interviewLexicon.ts` and create `components/interview/LiveEmotionChip.tsx`, shown under my captions only when `LoopSettings.revealEmotion` is `live` (default `after` hides it). Depends on T017

**Checkpoint**: finished rounds produce a report; SC-004 holds (every quote is verbatim).

---

## Phase 6: User Story 4 - One-click voice engine, fully offline (Priority: P2)

**Goal**: Set up, start, monitor, restart and recover the voice engine from the Interview page with no terminal.

**Independent Test**: On a copy without `voice-service/.venv`, press Set up and end with Ready plus a spoken sample and a transcribed test phrase; kill the engine mid-round and see Type instead and Restart within 5 s (quickstart.md Scenarios 1 and 4).

**Note**: Replaces the developer steps of Phase 1; the engine code itself is Foundational.

### Tests for User Story 4 (write first, they must fail)

- [X] T096 [P] [US4] Write failing tests `tests/voice/setup-parse.test.ts`: lines printed by `voice-service/setup.ps1` map to the steps environment, packages, models, benchmark and the percentage shown in the page; an error line maps to `error` with a plain message (data-model.md VoiceEngine state)

### Implementation for User Story 4

- [X] T097 [US4] Create `voice-service/setup.ps1`: create the venv, install the pinned requirements, download the chosen models into `voice-service/models/`, run both benchmarks, write `voice-service/engine.json`; idempotent, resumable, prints parseable step and percent lines
- [X] T098 [US4] Extend `lib/voice/voiceEngine.ts`: the `setting-up` job running T097 with progress parsing (makes T096 pass), automatic start on demand, restart, and recording of the benchmark results. Depends on T035, T097
- [X] T099 [US4] Extend `voice-service/main.py` with `--parent-pid` so the engine exits by itself when the Next server is gone (using `psutil`). Depends on T034
- [X] T100 [US4] Extend `app/api/interview/voice/route.ts` with the `setup` action and `{ step, pct, log }` progress on `GET`. Depends on T036, T098
- [X] T101 [P] [US4] Create `components/interview/EnginePill.tsx`: state pill (not set up, setting up with progress, starting, ready with model names, error with Retry) and the primary Set up button
- [X] T102 [US4] Update `components/interview/InterviewHub.tsx` to show T101, disable the preset tiles until the engine is ready, and start the engine on page open. Depends on T073, T101, T100
- [X] T103 [US4] Update `components/interview/hooks/useVoiceEngine.ts` and `components/interview/LiveRoom.tsx`: when the engine socket closes or health fails, show a banner within 5 s with Type instead and Restart engine, keep the round going on typed turns (`Turn.source` `typed`), lose nothing. Depends on T039, T078

**Checkpoint**: no terminal commands remain for setup, start or recovery (SC-005).

---

## Phase 7: User Story 5 - Pre-flight check and settings (Priority: P2)

**Goal**: A checklist that blocks Start with a clear reason, and settings for voice, persona, turn mode, patience, privacy and the Final-round profile.

**Independent Test**: Mute the microphone and see Start blocked with the reason; unmute, say the test phrase, see its transcript; change a setting and see it copied into a new loop (quickstart.md Scenario 2).

### Tests for User Story 5 (write first, they must fail)

- [ ] T104 [P] [US5] Write failing tests `tests/interview/settings.test.ts`: range checks for `LoopSettings.speechRate` (0.8 to 1.3), `LoopSettings.endSilenceMs` (800 to 4000), enum checks for `LoopSettings.persona`, `LoopSettings.turnMode`, `LoopSettings.revealEmotion`, `LoopSettings.ceiling`, `LoopSettings.audioRetention`, `LoopSettings.voiceId` must exist in the voice list, and `Profile.projects` holds at most 5

### Implementation for User Story 5

- [ ] T105 [P] [US5] Create `lib/interviewSettings.ts` (pure): defaults and validators for `LoopSettings.*` and `Profile.*` per data-model.md. Makes T104 pass. Depends on T012
- [ ] T106 [US5] Create `app/api/interview/settings/route.ts` and `app/api/interview/profile/route.ts` (`GET`, `PUT`, local-only writes) using T105 and T022. Depends on T105, T022
- [ ] T107 [US5] Create `components/interview/SettingsView.tsx` and `app/interview/settings/page.tsx`: divided panels for Voice (voice, speed, preview), Interviewer (persona, patience, turn mode), Privacy (reveal emotions, audio retention, save report to Notebook, delete all interview data), Engine (status, speeds, restart) and Profile (role, level, company style, up to 5 projects). Depends on T106, T101
- [ ] T108 [P] [US5] Create `components/interview/MicCheck.tsx`: permission state, device picker, live level meter, and the test phrase whose heard transcript turns the row green; also measures the echo floor and sends `echo.floor`
- [ ] T109 [P] [US5] Create `components/interview/SpeakerCheck.tsx`: plays a spoken test sentence and asks 'Did you hear it?'
- [ ] T110 [US5] Create `components/interview/Lobby.tsx` and `app/interview/[n]/lobby/page.tsx`: checklist cards for microphone, speakers, engine and Claude (reuse `GET /api/practice/generate` `available`), the round agenda, the headphone tip with automatic switch to Hold mode when echo is high, Start disabled with the reason until all rows pass, and a typed-only link; `PATCH` `ready` then `start`. Depends on T108, T109, T086
- [ ] T111 [US5] Point `components/interview/LoopBuilder.tsx` and `components/interview/InterviewHub.tsx` at the lobby route and remove the temporary microphone request from `components/interview/LiveRoom.tsx`. Depends on T110, T102

**Checkpoint**: Start is blocked for a broken microphone and the settings reach new loops.

---

## Phase 8: User Story 6 - History and trends (Priority: P3)

**Goal**: A history list with scores, trends over the last loops, audio replay from the transcript, deletion, and automatic audio retention.

**Independent Test**: Complete two loops, see both rows and a two-point trend, play my audio from a transcript turn, delete one loop and confirm its audio folder and report note are gone (quickstart.md Scenarios 6 and 7).

### Tests for User Story 6 (write first, they must fail)

- [X] T112 [P] [US6] Write failing tests `tests/interview/trends.test.ts`: score, pace, filler rate and share-of-confident-moments series over the last 8 loops, a single loop gives a single point, blind round titles stay hidden in the list until the loop is done

### Implementation for User Story 6

- [X] T113 [P] [US6] Create `lib/interview/interviewTrends.ts` (pure): the trend series and the `LoopSummary` shaping from `contracts/interview-api.md`. Makes T112 pass. Depends on T012
- [X] T114 [US6] Extend `app/api/interview/route.ts` `GET` to return `LoopSummary` rows with `Topic.title` hidden for unfinished blind rounds, readable from other devices (read only). Depends on T113, T069
- [X] T115 [US6] Add `DELETE` to `app/api/interview/[n]/route.ts`: remove `data/interviews/<n>/` (audio through the sidecar when running, directly otherwise) and the report note. Depends on T086
- [X] T116 [P] [US6] Create `components/interview/TrendsCard.tsx`: `recharts` lines for score, pace, filler rate and confident-moment share. Depends on T113
- [X] T117 [US6] Update `components/interview/InterviewHub.tsx`: history rows with date, round chips with scores, overall and verdict, a `...` menu (open report, delete with confirm), and T116; on 390 px the rows keep their menu visible. Depends on T102, T116, T114, T115
- [ ] T118 [US6] Update `components/interview/report/TranscriptViewer.tsx`: a play button per `me` turn that streams `data/interviews/<n>/audio/r<round>-t<turn>.wav` from the sidecar with Range requests, and 'Start the voice engine to replay' when it is stopped. Depends on T092, T039
- [ ] T119 [US6] Enforce `LoopSettings.audioRetention`: delete audio when analysis finishes for `never` (in `lib/interview/interviewAnalyze.ts`) and call `POST /v1/audio/prune` by age for `7d` and `30d` when the hub opens (in `components/interview/InterviewHub.tsx`). Depends on T083, T117
- [ ] T120 [US6] Make the phone case explicit: write routes and the live room, lobby and builder stay local-only, while `/interview`, a finished report and settings (view) render for remote readers with the engine row reading 'Voice runs on the PC' (`isLocalRequest` from `lib/server/localOnly.ts`). Depends on T117, T107

**Checkpoint**: history, trends, replay, deletion and retention all work.

---

## Phase 9: Polish & Cross-Cutting Concerns

**Purpose**: Security, performance, layout passes, docs and the full quickstart run.

- [ ] T121 Add `playwright-core` as a dev dependency and write `scripts/interview-e2e.mjs`: Chromium with `--use-fake-device-for-media-stream --use-file-for-fake-audio-capture=<wav>` drives a scripted round to a report with an empty page-error log (quickstart.md Automated checks). Depends on T093, T111
- [ ] T122 [P] Security checks: add tests in `voice-service/tests/test_auth.py` and `tests/interview/prompts.test.ts` for the token, origin and loopback rules, and a prompt-injection case where my speech says to ignore the interviewer's instructions and award a score of 100 (the prompt keeps it as data and the validator still requires verbatim evidence)
- [ ] T123 Add timing to the `done` event (`ms.firstSentence`, `ms.total`) and a small log of end-of-speech to first-audio per turn; run 10 turns and check SC-001 (median 6 s, p95 10 s) and the CPU contention behaviour ('Catching up'); tune thread counts and the end-silence default. Depends on T060
- [ ] T124 Tune barge-in against the measured echo floor in `voice-service/vad.py` and `components/interview/hooks/useInterviewer.ts` with and without headphones. Depends on T110
- [ ] T125 [P] Layout pass in light and dark themes: `/interview`, `/interview/new`, `/interview/settings` and a finished report at 390 px (no horizontal scroll, `min-w-0` on grid children, kebab menus visible), the live room at 1280x720 and at 900 px (two tabs), and the 700 px message (spec FR-017, SC-008)
- [ ] T126 [P] Document the Interview module in `README.md`: what it is, the one-click setup, the privacy rules (audio stays in `data/`), and PC-only live rounds
- [ ] T127 Run every scenario in `specs/001-interview-module/quickstart.md` plus `npm test` and `pytest voice-service/tests`; fix what fails and tick the success criteria SC-001 to SC-008 in `specs/001-interview-module/spec.md`. Depends on T121, T123, T125
- [ ] T128 Remove unused exports and temporary spike scripts that are no longer needed, run `npx tsc --noEmit -p .`, and confirm `git status` shows no audio, no `data/` and no `voice-service/.venv`. Depends on T127

---

## Addendum: Plan an interview from a job description (requested after Phase 4)

**Goal**: an Auto mode where I paste a job description (and maybe the company) and the rounds are configured for me; the other presets stay.

- [X] T129 [P] [US2] Pure planning code in `lib/interview/interviewJob.ts` (limits and cleaning of the pasted text, client-safe) and `lib/interview/interviewPlan.ts` (`planPrompt`, `validatePlan`, `generatePlan`), with `tests/interview/plan.test.ts`. Cite data-model.md `JobContext.description`, `JobContext.company`, `JobContext.skills`
- [X] T130 [US2] Add `auto` to the presets and `job` to the loop: `lib/interview/interviewTypes.ts` (`PRESETS`, `JobContext`, `Loop.job`), `lib/interview/interviewBuild.ts` (`parseBuild` requires rounds and a job for `auto`), `app/api/interview/route.ts` stores it; tests in `tests/interview/build.test.ts`
- [X] T131 [US2] Let the job shape the loop: `lib/interview/interviewPrompts.ts` (`jobBlock` as a data block in the interviewer, rubric and summary prompts), `lib/interview/interviewDesign.ts` and `lib/interview/interviewPick.ts` (design question and final brief fit the job), `lib/interview/interviewBrain.ts`, `app/api/interview/[n]/turn/route.ts`, `lib/interview/interviewAnalyze.ts`, `lib/interview/interviewCreate.ts`, `app/interview/[n]/live/page.tsx` (job skills as speech hints); tests in `tests/interview/job.test.ts`
- [X] T132 [US2] `POST /api/interview/plan` in `app/api/interview/plan/route.ts` (local only, Claude at low effort, 1.5 minute limit)
- [X] T133 [US2] Builder and hub: `components/interview/LoopBuilder.tsx` (Auto first and the default; company and description fields, Plan my interview, the plan card, the editable round list with each round's reason, Start only after a plan, a note when the text changed after planning), `components/interview/RoundRow.tsx` (`why`), `components/interview/InterviewHub.tsx` (Auto tile), `app/interview/new/page.tsx`
- [X] T134 [US2] Check it in the browser at 1400 px dark and 390 px light, then one real plan from a sample posting, then create the loop and open round 1 (no scratch loop is left behind)

---

## Addendum: What I made in each round is kept, shown and saved per interview (requested after Phase 8)

**Goal**: the board, the code and the design notes of every round stay with the interview and can be opened again; the interviewer sees how the board is laid out, not only its labels; each interview's Notebook note is a folder of its own.

- [X] T135 [US2] Describe the HLD board from its geometry, not only its labels: `lib/interview/interviewScene.ts` (rows from top to bottom, regions, arrows resolved by binding or by the box under the tip, direction, unconnected boxes, loose ends, text beside boxes, strokes that cannot be read; no raw coordinates), tests in `tests/interview/scene.test.ts`, and how to read it in the HLD prompt of `lib/interview/interviewPrompts.ts`
- [X] T136 [P] [US2] `lib/interview/interviewWork.ts` (pure, client-safe): the question and scenario of a round, its code, notes, Mermaid diagram and board read back from the saved round; `tests/interview/work.test.ts`
- [X] T137 [US2] Rework `lib/interview/interviewNote.ts`: one folder per interview, `content/notes/interviews/interview-<NNN>/` with `report.md` and `round-<i>-<type>.md` (question, code in a fenced block, design notes with the diagram kept, the board as an `excalidraw` block the Notebook draws); the old single file goes once the folder is written; delete removes the folder; a `force` option ignores the setting; tests in `tests/interview/note.test.ts`. No transcript and no recording (SC-006)
- [X] T138 [US2] `POST /api/interview/{n}/note` in `app/api/interview/[n]/note/route.ts` (local only) and "Save to Notebook" in the report menu, so an interview from before the folders can be saved
- [X] T139 [US2] "Your work" on the report page and on the page of a stopped interview: `components/interview/report/WorkSection.tsx` (question, code with copy, notes, the class diagram via `components/interview/workspaces/useDiagram.ts`, the whiteboard read only and fitted into its frame, a download of the `.excalidraw` file), a line per round in the All rounds list, `app/interview/[n]/page.tsx`
- [X] T140 [US2] Check it in the browser at 1400 px dark and 390 px light (report tabs, a stopped interview, the Notebook files), with scratch loops that are removed afterwards
- [X] T141 [US2] Surprise question to test pressure handling: `lib/interview/interviewPressure.ts` (areas, stable pick per round, window from the time box), `pressureGuide` in `lib/interview/interviewPrompts.ts` (once per DSA, LLD or HLD round, persona tone, never called a test), an optional `pressure` rubric dimension in `lib/interview/interviewTypes.ts`, scoring, emotion and summary prompt guidance; tests in `tests/interview/pressure.test.ts`; one real Claude check of when it is asked
- [X] T142 [US1] Make the transcript live: the interviewer's words now appear word by word with the voice in the captions and the open transcript drawer (it used to get a reply only after all of it had been spoken). `interviewerText`, `replyInProgress` and the caption kept as the whole reply (cut to the words heard on a barge-in) in `lib/interview/interviewLive.ts`; `progress()` in `components/interview/hooks/useInterviewer.ts` (audio position, or the clock when a sentence's voice could not be made); `components/interview/hooks/useSaid.ts`; live lines with a caret in `TranscriptDrawer.tsx`; auto-scroll in `Captions.tsx`; tests in `tests/interview/live.test.ts`
- [X] T143 [US1] Stop the repeated-words loop in the transcript and the 10 to 25 second decodes behind "I lost you partway through that": the hints went to Whisper twice (`initial_prompt` and `hotwords`), so after the real words it read the hints back ("O of n log n" over and over, 450 words from a 3 second clip) and held the serial queue. `voice-service/stt.py` now sends hints in `initial_prompt` only, caps the decode with `max_new_tokens` from the clip length (`_token_budget`), and drops words invented past the end of the audio, runs of zero-length words and a phrase repeated six or more times (`drop_invented`, `collapse_repeats`, `clean_words`). Measured on the three saved clips of a real round: 12 to 26 s down to about 3 s and the words are the spoken ones; tests in `voice-service/tests/test_stt_invented.py`
- [X] T144 [US1] Start the voice sooner: the first sentence of a reply is cut at a comma, semicolon or colon once 5 words come before it and 4 after it (`findClauseBreak` in `lib/interview/interviewSentences.ts`; not inside a code span or brackets, same result for any chunking of the stream), so the first audio is a short piece instead of a whole long sentence (Kokoro makes audio at about 0.4 times real time, so a 24 word sentence took about 3 s before anything played); tests in `tests/interview/sentences.test.ts`
- [X] T145 One code editor for the whole app: `components/ui/CodeEditor.tsx` (CodeMirror 6; brackets, quotes and backticks close themselves, Enter and Tab indent, Ctrl+/ comments, Ctrl+Enter runs, bracket match, undo; no suggestion popup, phone autocorrect off; SQL, Markdown with coloured code fences, Java, Python, JavaScript, C++) replaces the textareas of the SQL practice editor, the notebook editor and the LLD sketch, and the DSA round's own CodeMirror setup (`CodeWorkspace.tsx`) now uses it too; packages `@codemirror/autocomplete`, `lang-sql`, `lang-markdown`

---

## Dependencies & Execution Order

### Phase dependencies

- **Setup (Phase 1)**: no dependencies. The three spikes decide the STT model, the TTS engine and the interviewer mode.
- **Foundational (Phase 2)**: needs Phase 1; blocks every user story. It contains the voice service core because every story needs it.
- **US1 (Phase 3)**: needs Phase 2 only. This is the MVP.
- **US2 (Phase 4)**: needs US1 (it extends the live room, the create route and the hub).
- **US3 (Phase 5)**: needs US1 (turns exist) and the Phase 2 pure code; independent of US2 (a single round can be analysed).
- **US4 (Phase 6)**: needs Phase 2; it wraps the engine in one click and extends the hub (after US2) and the live room (after US1/US2).
- **US5 (Phase 7)**: needs US1 and US2 (builder and hub) and the engine pieces; uses `PATCH` actions from US3's route changes.
- **US6 (Phase 8)**: needs US2 (hub), US3 (reports and the analysis job) and US4 (hub engine row).
- **Polish (Phase 9)**: needs the stories you intend to ship.

### Within each story

- Tests first and failing, then pure libraries, then server routes, then components, then pages.
- Files edited by several tasks (`lib/interview/interviewPrompts.ts`, `lib/interview/interviewPick.ts`, `components/interview/InterviewHub.tsx`, `components/interview/LiveRoom.tsx`, `app/api/interview/[n]/route.ts`) are edited one after another, never in parallel; the task text names the earlier task it builds on.

### Suggested order of stories

US1, then US3 (so one round already gives a report), then US2 (the package), then US4 and US5 (one-click engine and pre-flight), then US6.

## Parallel Examples

```text
Phase 2 pure code, together:   T013 T014 T015 T016 (tests), then T017 T019 T020 (code)
Phase 2 Python tests together: T026 T027 T028 T029
US1 components together:       T053 T054 T055 T056 T057 T058 T059
US3 report widgets together:   T087 T088 T089 T090 T091 T092
```

## Implementation Strategy

### MVP first (User Story 1 only)

1. Phase 1 Setup, including the three spikes and the recorded decisions.
2. Phase 2 Foundational: pure code with tests, storage, the voice service, the browser plumbing.
3. Phase 3 User Story 1.
4. **Stop and validate** with quickstart.md Scenario 3 before building more.

### Incremental delivery

1. MVP, then US3 for a report of that single round, then US2 for the full package.
2. US4 and US5 make it comfortable (one-click engine, pre-flight, settings).
3. US6 makes it a habit (history, trends, replay, retention).
4. Each increment keeps the earlier ones working and is checked against its Independent Test.

## Notes

- Tasks marked [P] touch different files and have no unfinished dependency.
- Do not edit `next.config.mjs` and do not ask the user to run a build; the engine setup and start are app jobs.
- Nothing here commits: leave git alone unless asked.
- A failed spike switches to the fallback named in research.md; it does not stop the plan.
