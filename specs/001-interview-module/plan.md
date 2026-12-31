# Implementation Plan: Voice Interview Module

**Branch**: `001-interview-module` (spec folder name only; no git branch, nothing committed) | **Date**: 2026-12-14 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/001-interview-module/spec.md`

## Summary

A new **Interview** area where I run a package of spoken interview rounds (DSA, LLD, HLD, Final; 1 to 8 rounds, any order) against an AI interviewer that I talk to and that talks back. My voice is transcribed on this PC by **Whisper** (faster-whisper, `small.en`, CPU), the interviewer thinks with the **Claude CLI the app already uses** (no tools, persistent process per round, streamed sentence by sentence) and answers with a **local voice** (Kokoro or Piper). After each round and at the end, the app produces a report: rubric scores with verbatim evidence, deterministic delivery numbers (pace, fillers, hedges, pauses, response time, talk ratio) and an **emotion timeline estimated from my words and timing**, with the moments that mattered.

Technical approach, in one paragraph: the Next.js app owns the UI, the session files and the interviewer's brain; a small **Python sidecar** on `127.0.0.1:7375` owns audio (VAD, Whisper, TTS, audio files); the browser streams 16 kHz PCM to the sidecar over a WebSocket and plays synthesized sentences from it; the app starts, stops and installs the sidecar by itself so no terminal commands are needed. Everything except the Claude call stays on the PC.

## Technical Context

**Language/Version**: TypeScript 5 on Next.js 14.2.5 / React 18 (existing); Python 3.13 for the sidecar (3.13.15 is installed; the pinned packages resolve on it in a dry run)

**Primary Dependencies**:
- Existing: `recharts` (trend and timeline charts), `@excalidraw/excalidraw` (HLD whiteboard), `mermaid` (LLD diagram preview), `framer-motion` (interviewer orb), `lucide-react`, the Claude CLI via `lib/claude/claudeRun.ts`.
- New JS: CodeMirror 6 (`@codemirror/state`, `view`, `commands`, `language`, `lang-java`, `lang-python`, `lang-javascript`, `lang-cpp`, theme) for the DSA editor.
- New Python (pinned in `voice-service/requirements.txt`): `faster-whisper`, `onnxruntime`, `kokoro-onnx`, `piper-tts`, `fastapi`, `uvicorn`, `websockets`, `numpy`, `psutil`. No PyTorch.

**Storage**: files only. `data/interviews/**` (session JSON, WAV audio, settings, profile; git-ignored) and a locked Notebook folder per interview `content/notes/interviews/interview-<NNN>/` (the report and a file per round). Atomic writes (temp file then rename) as in `lib/practice/practice.ts`.

**Testing**: `node:test` through `tsx` for pure TypeScript (metrics, lexicons, turn state machine, schema and quote validation, session store); `pytest` for the sidecar with recorded WAV fixtures; Playwright (already used for this app) with Chromium's fake microphone fed from a WAV for the live room. Three timed spikes (S1 STT speed, S2 TTS speed, S3 Claude streaming) gate the design before UI work depends on them.

**Target Platform**: Windows 11 PC, Chromium-based browser opened as `localhost`. Hub, history and reports also work in a phone browser (read only). Machine: 6-core i5-9400F, 15.9 GB RAM, AMD RX 570 (no CUDA), no ffmpeg.

**Project Type**: web application plus one local helper service (a managed sidecar).

**Performance Goals**: end of my speech to the interviewer's first spoken word 6 s median and 10 s p95; speech to final text 1.5 s median for the last phrase; report 90 s after the last round; live room at a steady frame rate on the orb and level ring while Whisper decodes.

**Constraints**: offline STT and TTS; no new paid service or API key; no manual build or terminal step after one-time setup; sidecar memory 2 GB or less and 4 CPU threads; every program-running route local-only; audio never under `content/`; never edit `next.config.mjs` (the sidecar needs no Next config because the browser talks to it directly).

**Scale/Scope**: one user; 1 to 8 rounds per loop; up to 90 minutes per round; about 10 000 spoken words per round; up to 100 stored loops. About 7 new pages/screens, 9 API routes, 1 sidecar with 5 modules.

**Resolved unknowns** (details and sources in [research.md](research.md)): STT `small.en` int8 with `base.en` fallback (S1); TTS Kokoro or Piper by benchmark (S2); brain = persistent Claude stream-json process with per-turn fallback (S3); emotion = lexical signals plus Claude affect tagging with verifiable quotes plus light prosody; live voice PC-only; CodeMirror 6, Mermaid and Excalidraw for workspaces.

## Constitution Check

*GATE: Must pass before Phase 0 research. Re-check after Phase 1 design.*

`.specify/memory/constitution.md` is still the **unfilled template**, so there are no ratified principles to test. Rather than skip the gate, the plan is checked against the working rules this project already follows (visible in its code and in how it is run):

| Gate (project rule) | Result | How |
|---|---|---|
| Local-first; no new paid service or key | PASS | Whisper and TTS are local; the interviewer uses the existing Claude CLI |
| Routes that run programs or touch the mic answer only to the PC (`isLocalRequest`) | PASS | Every write and engine route is local-only; the sidecar is loopback plus token plus origin check |
| The user never runs manual build or terminal steps | PASS with one caveat | Setup and start are one-click jobs in the app; the first setup downloads about 1 GB of models |
| Heavy or private data stays out of the synced `content/` folder | PASS | Audio and raw transcripts live in git-ignored `data/` (SC-006); only the report note is synced, and can be switched off |
| Locked notes and atomic writes for generated notes | PASS | `["interviews"]` joins `LOCKED_FOLDERS`; writes via temp file and rename |
| UI: grouped actions, no piles of buttons, usable at 390 px, light and dark themes | PARTIAL | Hub, report and history are phone-first; the live room is desktop-first because the mic, the engine and the CPU are on the PC (justified below) |
| Smallest new surface; justify each new moving part | WATCH | A second runtime (Python) is added; see Complexity Tracking |
| Nothing is committed or published by the work itself | PASS | No step commits; `.gitignore` additions only |

**Post-design re-check**: unchanged. The design added one rule to the table (evidence quotes are validated in code) and no new violation.

## Experience Design (layout and user experience)

Principles, taken from how this app is already built: one clear primary action per screen; related controls grouped (segmented controls, one `ActionMenu` "..." for rare or destructive actions, divided settings panels); nothing that only appears on hover; chips for facts; colours from the existing theme variables so every theme works.

### Screen map

```text
/interview ──▶ /interview/new ──▶ /interview/{n}/lobby ──▶ /interview/{n}/live ──▶ /interview/{n} (report)
   │  hub                builder           pre-flight               the room                 scores, delivery, emotions
   └──▶ /interview/settings  (voice, persona, privacy, profile)
```
Sidebar: one new entry "Interview" (microphone icon) after Practice. The command palette gets the page entry.

### 1. Hub `/interview` (phone-first)

```text
Interview                                            [ + New interview ]  [ ⚙ ]
Voice engine: ● Ready · Whisper small.en · Kokoro       (or: Set up voice engine ▸)

┌ Resume ──────────────────────────────────────────────────────────────┐
│ Loop #7 · Round 2 of 4 · LLD · 18:40 left                [ Resume ▸ ] │
└──────────────────────────────────────────────────────────────────────┘
Start a loop
┌ Full loop ───────┐ ┌ DSA only ──┐ ┌ Design pair ┐ ┌ Custom ─────┐
│ DSA·LLD·HLD·Final│ │ 1 round    │ │ LLD + HLD   │ │ 1–8 rounds  │
│ about 2h 45m     │ │ 45 min     │ │ 90 min      │ │ you choose  │
└──────────────────┘ └────────────┘ └─────────────┘ └─────────────┘
Trends (last 8 loops)   score ▁▃▅▆   pace   fillers /100 w   confident moments %
History
 #6  14 Dec  ●DSA 72 ●LLD 64 ●HLD 58 ●Final 80    Overall 68  Lean hire    ⋯
```
Empty state: a single card, "Your first interview takes about 3 clicks", with the Full loop tile highlighted. Engine not set up: the tiles are disabled and the engine row becomes the primary button. On phones the tiles stack in one column and the engine row is a pill.

### 2. Loop builder `/interview/new`

One panel with divided rows (same style as the Practice "new session" dialog): preset tiles at the top; below, the **round list** where each round is a row: type (segmented DSA/LLD/HLD/Final), topic (Auto, or pick from the app's problems and design topics), difficulty ceiling, time box; up and down buttons to reorder (no drag only, so it works on touch), remove, and "+ Add round" (up to 8). A side summary shows total time. Interviewer persona (Friendly, Neutral, Tough) and voice are chosen once for the loop in a second divided panel. Primary button "Continue to check-in".

### 3. Pre-flight `/interview/{n}/lobby`

A checklist of cards, each turning green: **Microphone** (permission, input picker, live level meter, "say: testing, one two three" shows the transcript Whisper heard), **Speakers** (plays a sentence; asks "Did you hear it?"), **Voice engine** (ready, model names, measured speed), **Claude** (reachable). A tip appears when speakers and mic are both open: "Use headphones for the best experience; otherwise hold Space to talk." The agenda timeline of the rounds sits on the right. The Start button stays disabled until every row passes and says why. A "Practice typing only" link lets me run without the voice engine.

### 4. The live room `/interview/{n}/live` (desktop-first, 1024 px and up)

The sidebar collapses so the room is full width (the same behaviour as the Notebook).

```text
┌──────────────────────────────────────────────────────────────────────────────────┐
│ ● DSA ── ○ LLD ── ○ HLD ── ○ Final          ⏱ 32:10 left        ⏸ Pause   ⋯ End round│
├────────────────────────────────────────────────┬─────────────────────────────────┤
│ WORKSPACE                                       │        ◉  (orb: idle ·          │
│  Java ▾                            Problem ▾    │         listening · thinking ·  │
│ ┌────────────────────────────────────────────┐  │         speaking)               │
│ │ class Solution {                           │  │   Alex · Neutral                │
│ │   …code editor…                            │  │  "Take your time, walk me       │
│ │ }                                          │  │   through your approach."       │
│ └────────────────────────────────────────────┘  │ ───────────────────────────────│
│  (LLD: sketch + live Mermaid preview)           │  You                            │
│  (HLD: whiteboard canvas + notes box)           │  "so I'd use a hash map to…"    │
│  (Final: no workspace, bigger captions)         │  "…store the index, and then…"  │
│                                                 │ ───────────────────────────────│
│                                                 │  🎙 ◯ level ring   [ Auto | Hold ]│
│                                                 │  Hint · Repeat · I need a minute│
│                                                 │  Type instead ▾    Transcript ▸ │
└────────────────────────────────────────────────┴─────────────────────────────────┘
```

Behaviour and details:
- **Orb states**: idle (slow breathing), listening (reacts to my level), thinking (soft pulse while Claude works), speaking (reacts to the audio level). State name is also written as text for accessibility.
- **Captions**: the interviewer's reply so far, growing word by word as the voice says it (the words follow the audio position, not the end of the reply), and my words appearing phrase by phrase (they lag by about one phrase, which the lobby explains once). The transcript drawer (closed by default, `T`) holds the full scrollable conversation and also grows live with what is being said right now (a caret marks it), so a reply is never seen only after it has been spoken; hiding it by default avoids watching myself while I think.
- **Turn taking**: in Auto mode a "still listening" ring fills during silence up to my patience setting; speaking again resets it. In Hold mode (`Space`) the mic is only open while the key or button is held. A long silence (over 8 s) lets the interviewer say one gentle nudge; "I need a minute" suppresses nudges for 90 s.
- **Barge-in**: talking over the interviewer cuts it at once and it continues from what I said (headphones recommended).
- **Controls grouped, not piled**: the mic cluster (level ring, Auto/Hold segmented control) is one group; Hint, Repeat and "I need a minute" are one segmented row of three; "Type instead" and "Transcript" are quiet links. Pause and End round live in the top bar, End round behind a confirm. Rare things (switch voice, mute interviewer audio, view help) live in one "..." menu.
- **Keyboard**: `Space` hold to talk (Hold mode), `M` mute mic, `H` hint, `R` repeat, `T` transcript, `Esc` pause menu. Shortcuts are off while the cursor is in an editor.
- **Time**: the clock counts only while the round is live. At 5 minutes left the interviewer says so once; at zero it wraps up within one reply.
- **Emotion**: hidden by default ("reveal after the interview"); with `live` selected, a small neutral chip row shows the current estimate under my captions.
- **Workspace**: DSA uses CodeMirror with a language picker (Java default); LLD a Markdown/class-sketch editor with a Mermaid preview; HLD a lazily loaded Excalidraw canvas plus a notes box; Final has none. Content autosaves (debounced) and is shown to the interviewer when it changes.
- **Narrow screens**: below 1024 px the workspace and the interviewer panel become two tabs; below 768 px the room shows "Voice interviews run on the PC" (the engine and the mic are there) with a link back to the hub.

### 5. Between rounds (break screen)

Full-width card: round name, "Round done", four quick numbers (pace, filler rate, longest pause, response time) from the deterministic metrics, and a progress line "Analysing your answers…" while the affect and rubric jobs run in the background. Below, the next round's card with Start now, and an optional 5-minute break timer. Skipping a round is in the "..." menu.

### 6. Report `/interview/{n}` (phone-first)

```text
Interview #7 · 14 Dec 2026                                            ⋯ (Re-analyse · Delete)
┌ Overall 68 ───────────────┐  Verdict: Lean hire
│  (score ring)             │  "Strong problem solving in DSA; HLD lacked numbers…"
└───────────────────────────┘
Rounds   [ DSA 72 ] [ LLD 64 ] [ HLD 58 ] [ Final 80 ]            (tabs; chips on phones)
  Rubric   Approach ▇▇▇▇▇ 5 · Complexity ▇▇▇▇ 4 · Edge cases ▇▇ 2 …   (each with a quote ▸)
Delivery   Pace 142 wpm (healthy 120–160) · Fillers 4.1 /100 w · Hedges 6.3 /100 w
           Long pauses 3 · Response time 2.4 s · You spoke 62 %     (each with one plain sentence)
Emotions   ▇▇▇▇ steady ▇▇ uncertain ▇ anxious ▇▇▇ confident   ── timeline strip across all rounds
  Moments  12:40 · uncertain · “I think maybe it’s O of n squared” · after a hint · Tip …  [ Not right ▾ ]
Strengths / Work on / Do these 3 things next
Transcript  [All | Me | Interviewer]   highlights: filler · hedge · emotion      ▶ plays my audio from there
```
Every number has a one-line plain reading; every judgement has a quote; the emotion strip is colour-coded from theme variables, with labels also in text so colour is never the only signal. The score ring and bars reuse the dashboard visual language.

### 7. Settings `/interview/settings`

Divided panels: **Voice** (interviewer voice, speed, preview), **Interviewer** (persona, patience slider, turn mode), **Privacy** (reveal emotions, audio retention, save report to Notebook, "Delete all interview data"), **Engine** (status, speeds, restart, models), **Profile** (role, level, company style, up to 5 projects, used by the Final round).

### Empty, loading and error states (every screen)

Engine not set up: one primary "Set up voice engine" button with progress. Engine starting: skeleton plus "Starting… about 15 s". Mic denied: a card explaining how to allow it for `localhost` and a typed-answers option. Claude missing or failing: the round pauses, "Try again" resends the same turn. Offline analysis failure: delivery numbers still show; the failed part has a Retry.

## Architecture

```text
Browser (localhost:7373)
  Mic ─▶ AudioWorklet (16 kHz PCM) ──WebSocket──▶  Voice sidecar 127.0.0.1:7375
  Speakers ◀─ audio queue ◀──── POST /v1/tts ───────  VAD ▸ Whisper ▸ phrases/turn ▸ WAV store
        │                                              TTS (Kokoro | Piper)
        │  me turn (text + words + audio ref)
        ▼
  Next.js app (same origin)                      POST /api/interview/{n}/turn  (SSE)
  session store (data/interviews) ◀──────────────  InterviewBrain ──▶ Claude CLI (stream-json, no tools)
  analysis jobs ──▶ report note (content/notes/interviews)
```

**One interviewer turn** (target timings, median): I stop speaking, then 0.4 s VAD silence, then the last phrase decodes (about 1.1 s), then the page posts my turn (0.05 s), then the first sentence arrives from Claude (about 2.5 s), then TTS of that sentence (about 0.8 s) and playback starts, while Claude keeps streaming the rest and each sentence queues behind the last. About 5 s total. The turn is saved to `session.json` the moment it ends, so refresh or crash recovery restarts from disk.

**Failure containment**: sidecar down gives typed answers; Claude process dead is rebuilt from the saved transcript (the prompt carries the last 40 turns plus a one-paragraph summary of earlier ones); a model returning invalid JSON is retried once; every failure leaves the transcript intact.

**Security**: loopback bind, per-run token, origin allowlist, WAV file name pattern (no paths), local-only Next routes, interview prompts run with every tool disallowed in an empty folder, speech and workspace text marked as data in the prompt.

## Project Structure

### Documentation (this feature)

```text
specs/001-interview-module/
├── spec.md              # Written inline because none existed
├── plan.md              # This file
├── research.md          # Phase 0: decisions, sources, spikes
├── data-model.md        # Phase 1: entities, files, states
├── quickstart.md        # Phase 1: how to prove it works
├── contracts/
│   ├── voice-service.md        # sidecar HTTP and WebSocket protocol
│   ├── interview-api.md        # Next.js routes, SSE, interviewer rules, page routes
│   └── report.schema.json      # analysis output schema (quotes must be verbatim)
└── tasks.md             # Phase 2 (/speckit-tasks; not created here)
```

### Source Code (repository root)

```text
app/
├── interview/
│   ├── page.tsx                      # hub
│   ├── new/page.tsx                  # builder
│   ├── settings/page.tsx
│   └── [n]/
│       ├── page.tsx                  # report, or redirect by status
│       ├── lobby/page.tsx
│       └── live/page.tsx
└── api/interview/
    ├── route.ts                      # list, create
    ├── voice/route.ts                # engine status, setup, start, stop, token
    ├── settings/route.ts
    ├── profile/route.ts
    └── [n]/
        ├── route.ts                  # get, patch, delete
        ├── turn/route.ts             # SSE interviewer turn
        ├── turn/confirm/route.ts
        └── analyze/route.ts

components/interview/
├── InterviewHub.tsx  EnginePill.tsx  LoopBuilder.tsx  RoundRow.tsx
├── Lobby.tsx  MicCheck.tsx  SpeakerCheck.tsx
├── LiveRoom.tsx  RoundStepper.tsx  RoundClock.tsx  InterviewerPanel.tsx  Orb.tsx
├── Captions.tsx  MicControl.tsx  QuickActions.tsx  TranscriptDrawer.tsx
├── workspaces/  CodeWorkspace.tsx  DesignWorkspace.tsx  WhiteboardWorkspace.tsx
├── BreakScreen.tsx
├── report/  ReportView.tsx  ScoreRing.tsx  RubricBars.tsx  DeliveryPanel.tsx
│            EmotionStrip.tsx  MomentsList.tsx  TranscriptViewer.tsx
├── SettingsView.tsx  TrendsCard.tsx
└── hooks/   useVoiceEngine.ts  useMicStream.ts  useInterviewer.ts  useRoundClock.ts
public/worklets/pcm-capture.js        # AudioWorklet: resample to 16 kHz Int16

lib/
├── interviewTypes.ts      # pure types, constants, rubric keys (client-safe)
├── interviewLexicon.ts    # pure: filler, hedge, certainty, apology word lists
├── interviewMetrics.ts    # pure: turn signals and delivery metrics
├── interviewValidate.ts   # pure: schema check and verbatim-quote check
├── interviewPrompts.ts    # interviewer system prompts, rubrics, analysis prompts
├── interviewBrain.ts      # persistent Claude process per round + per-turn fallback
├── interviewPick.ts       # chooses DSA, LLD, HLD topics from existing app data
├── interview.ts           # server IO: settings, profile, sessions (atomic)
├── interviewAnalyze.ts    # the analysis job (delivery, affect, rubric, report)
├── interviewNote.ts       # renders the locked report note
└── voiceEngine.ts         # sidecar lifecycle: setup, start, stop, status, token
lib/claude/claudeRun.ts           # small additions: optional cwd, stream-json input, partial messages
lib/notes/noteLock.ts            # add ["interviews"] to LOCKED_FOLDERS

voice-service/
├── requirements.txt  setup.ps1  README.md
├── main.py            # FastAPI app, auth, routes
├── stt.py  vad.py  tts.py  audio_store.py  protocol.py
├── bench/  stt_bench.py  tts_bench.py
├── tests/  (pytest + small WAV fixtures)
├── .venv/        (git-ignored)
└── models/       (git-ignored)

data/interviews/        (git-ignored; created at run time)
tests/interview/        # node:test files for the pure lib code
.gitignore              # add: data/, voice-service/.venv/, voice-service/models/, __pycache__/
```

**Structure Decision**: extend the existing single Next.js project (new pages, routes, components and lib files following the Practice module's layout) and add one sibling folder, `voice-service/`, for the only part that cannot be done in Node practically: CPU speech recognition and synthesis. Pure logic (metrics, lexicons, validation, types) is separated into import-free lib files so it is testable without a browser or an engine, the same way `lib/practice/practiceParse.ts` is.

## Delivery Phases (each ends with something I can try)

| Phase | Outcome | Gate |
|---|---|---|
| M0 Spikes | S1 STT speed, S2 TTS speed, S3 Claude streaming measured; decisions in research.md confirmed or changed | Numbers meet the targets or the fallback is chosen |
| M1 Engine | Sidecar, one-click setup, status pill, lobby mic and speaker test with a heard transcript | I can say a sentence and see it transcribed, and hear the test voice |
| M2 One DSA round | Live room, interviewer loop, workspace, saving, resume | US1 acceptance scenarios pass |
| M3 Loops and all round types | Builder, presets, 1 to 8 rounds, break screen, LLD, HLD and Final rooms, profile | US2 passes |
| M4 Analysis and report | Metrics, affect tagging, rubric, report page, report note, emotion correction | US3 passes; SC-004 holds |
| M5 History and settings | Hub list, trends, audio replay, retention, delete, settings page | US5 and US6 pass |
| M6 Hardening | Echo and barge-in tuning, degraded modes, light and dark pass, phone pass for read-only screens | Edge cases in the spec pass; SC-005 to SC-008 hold |

## Risks

| Risk | Effect | Mitigation |
|---|---|---|
| CPU contention (Next dev, Claude CLI, Whisper at once) | slow replies, missed speech | Whisper uses 4 threads; one decode at a time; "Catching up" state; `base.en` fallback |
| Claude stream-json multi-turn is thinly documented | per-turn cold start adds about 3 s | Spike S3 first; the saved transcript lets a dead process be rebuilt; per-turn fallback built in |
| Emotion estimates are wrong | misleading feedback | estimates with certainty, verbatim quotes, hidden live by default, correction flag |
| Whisper drops fillers or invents text on silence | wrong counts, phantom turns | disfluency prompt, "approximate" label, VAD gate, confidence filter |
| Speaker echo | interviewer hears itself | echo cancellation, headphone tip, push-to-talk fallback |
| First setup is long (about 1 GB of models) | looks stuck | progress steps, resumable, runs once |
| The two runtimes drift (Python packages) | engine breaks after an update | pinned versions, `engine.json` records what worked, Restart and Re-setup buttons |

## Complexity Tracking

| Addition | Why needed | Simpler alternative rejected because |
|---|---|---|
| A Python sidecar (second runtime) | CPU Whisper with integrated VAD and word timestamps, plus a local neural voice, with no GPU | Node-only options (transformers.js Whisper, `whisper.cpp` via HTTP) are slower on this CPU or lack streaming VAD and word timing; `whisper.cpp` is kept as the fallback engine behind the same protocol |
| A persistent Claude process per round | meets the 6 s turn target | a fresh process per turn adds about 3 s of start-up to every reply |
| Browser talks to the sidecar directly | Next 14 route handlers cannot hold a WebSocket | proxying audio through Next, or a custom Next server (would change how the app is launched) |
| CodeMirror 6 | a usable code editor for DSA | a textarea is painful for code; Monaco needs workers and extra Next config |
| Tests added (`node:test` via `tsx`, `pytest`) | the project has none today; metrics and validation must be provably right | manual checking only: the report's honesty (verbatim quotes, correct counts) is the product |
