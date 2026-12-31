# Data Model: Voice Interview Module

Everything is plain files (JSON and WAV), written atomically (temp file, then rename). No database. Pure types live in `lib/interview/interviewTypes.ts` (no Node imports, so client components can use them); file IO lives in `lib/interview/interview.ts`.

## On disk

```text
data/                              (git-ignored)
└── interviews/
    ├── settings.json              Settings (one file)
    ├── profile.json               Profile (one file)
    └── <n>/                       one loop; n = 1, 2, 3 ... (same numbering idea as practice-N)
        ├── session.json           the Loop, including rounds, turns, metrics, affect, scores
        └── audio/
            └── r<round>-t<turn>.wav     my voice only, 16 kHz mono PCM

content/notes/interviews/          (synced and locked like practice/)
└── interview-<NNN>/               one folder per interview: report.md, and round-<i>-<type>.md with what was made in each round (no transcript, no audio)

voice-service/                     (code is committed; the next two are git-ignored)
├── .venv/
└── models/
```

## Entities

### Loop (`session.json`)

| Field | Type | Rules |
|---|---|---|
| `v` | number | schema version, starts at 1 |
| `n` | integer | loop number, unique, never reused |
| `status` | enum | `draft`, `ready`, `live`, `paused`, `analyzing`, `done`, `abandoned` |
| `preset` | enum | `auto` (rounds planned from a job description), `full`, `dsa`, `design`, `custom` |
| `createdAt`, `startedAt`, `finishedAt` | ISO string or null | `finishedAt` set when `status` becomes `done` |
| `settings` | LoopSettings | copy of the settings at creation, so old reports stay explainable |
| `engine` | `{ stt, tts, brain }` | model names actually used, for example `small.en`, `kokoro`, `sonnet` |
| `job` | JobContext or absent | only for `preset` `auto`: the job the rounds were planned for; shapes the design questions, the final brief, the interviewer, the scoring and the speech hints |
| `rounds` | Round[] | 1 to 8, in order |
| `currentRound` | integer | index into `rounds` |
| `report` | LoopReport or null | set after analysis |

### JobContext (inside a Loop, `lib/interview/interviewTypes.ts`)

| Field | Type | Rules |
|---|---|---|
| `company` | string or null | optional; at most 80 characters (`COMPANY_MAX`) |
| `description` | string | the pasted posting, cleaned; 80 to 10,000 characters (`JOB_MIN`, `JOB_MAX`) |
| `summary` | string | Claude's one-paragraph reading of the job, at most 400 characters |
| `level` | string | for example `Senior`, at most 80 characters |
| `skills` | string[] | the skills the job asks for, at most 12 (`SKILLS_MAX`), each at most 40 characters |

### LoopSettings (also the defaults file `settings.json`)

| Field | Type | Default | Rules |
|---|---|---|---|
| `persona` | `friendly`, `neutral`, `tough` | `neutral` | changes the interviewer's tone and how fast hints come |
| `voiceId` | string | engine default | must exist in `GET /v1/voices` |
| `speechRate` | number | 1.0 | 0.8 to 1.3 |
| `turnMode` | `auto`, `ptt` | `auto` | `ptt` = push to talk (Space) |
| `endSilenceMs` | integer | 1600 | 800 to 4000 |
| `revealEmotion` | `after`, `live` | `after` | |
| `ceiling` | `easy`, `medium`, `hard` | `hard` | same type as `Ceiling` in `lib/practice/practiceParse.ts` |
| `audioRetention` | `never`, `7d`, `30d`, `forever` | `30d` | `never` = delete audio when analysis finishes |
| `saveToNotebook` | boolean | true | writes the interview's folder `interview-<NNN>/` |
| `captionsShown`, `transcriptDrawer` | boolean | true, false | live room view options |

### Round

| Field | Type | Rules |
|---|---|---|
| `i` | integer | 0-based position |
| `type` | `dsa`, `lld`, `hld`, `final` | |
| `status` | `pending`, `live`, `break`, `done`, `skipped` | at most one `live` round per loop |
| `topic` | Topic | what the interviewer asks about |
| `timeBoxMin` | integer | 5 to 90 |
| `elapsedSec` | integer | the clock only runs while `live` (paused time is not counted) |
| `startedAt`, `endedAt` | ISO string or null | |
| `brief` | string | hidden interviewer notes (expected approach, pitfalls); never sent to the browser before the report |
| `workspace` | Workspace | |
| `turns` | Turn[] | append only |
| `hintsUsed` | integer | |
| `metrics` | DeliveryMetrics or null | computed when the round ends (and re-computable from `turns`) |
| `affect` | AffectSample[] | set by analysis |
| `score` | RoundScore or null | set by analysis |
| `analysis` | `none`, `running`, `done`, `failed` | with `analysisError` when failed |

### Topic

`{ kind: "problem" | "resource" | "free", ref: string | null, title: string, hints: string[] }`
`ref` is a `PROBLEMS` id (for example `p-lc42`) or a resource topic id (for example `r-hld-url-shortener`). `hints` are the words fed to Whisper for this round (the title, the pattern and a small glossary). `title` is hidden from the user during a blind DSA round and shown in the report.

### Workspace

`{ kind: "code" | "text" | "canvas" | "none", language: string | null, content: string, snapshots: { t: number, content: string }[] }`
`content` is the latest text (code, class sketch, notes) or the Excalidraw scene as JSON for `canvas` (with `notes` stored in `text`). `snapshots` keep at most 30 versions (one per interviewer turn that saw a change), each capped at 20 000 characters.

### Turn

| Field | Type | Rules |
|---|---|---|
| `k` | integer | 0-based, strictly increasing within the round |
| `who` | `interviewer`, `me` | |
| `t0`, `t1` | integer ms | from round start, `t1 >= t0`, monotonic across turns (turns may overlap only when `bargeIn`) |
| `text` | string | what was said (interviewer: as spoken; me: final transcript) |
| `source` | `voice`, `typed` | `typed` is the fallback when the engine is down |
| `words` | Word[] or absent | only for `me` + `voice` |
| `audio` | string or absent | file name inside `audio/` |
| `bargeIn` | boolean | I started talking while the interviewer was still speaking (the interviewer's `text` is cut to what was actually spoken) |
| `signals` | TurnSignals or absent | lexical counters for `me` turns |

Word: `{ w: string, s: number, e: number, p: number }` (text, start ms, end ms, probability 0 to 1).
TurnSignals: `{ fillers: number, hedges: number, selfCorrections: number, apologies: number, certaintyWords: number, wordCount: number, pauseBeforeMs: number, wpm: number, longestPauseMs: number }`.

### DeliveryMetrics (code, deterministic)

`{ wpmMedian, wpmP90, wpmByTurn: number[], fillerPer100, hedgePer100, longPauseCount, longPauseTotalSec, medianResponseLatencyMs, talkRatio, avgTurnSec, restarts, clarifyingQuestions, approximate: { fillers: true } }`
Definitions: a long pause is 6 seconds or more of silence inside my turn without a spoken "let me think"; response latency is the time from the end of the interviewer's turn to my first word; talk ratio is my speaking time over total speaking time; restarts are self-corrections plus abandoned sentences. `approximate.fillers` is always true because Whisper drops some fillers.

### AffectSample (per `me` turn, after analysis)

| Field | Type | Rules |
|---|---|---|
| `k` | integer | the turn it describes |
| `label` | enum | `confident`, `steady`, `enthusiastic`, `curious`, `uncertain`, `anxious`, `frustrated`, `defensive`, `flat` |
| `valence` | number | -1 to 1 |
| `arousal` | number | 0 to 1 |
| `certainty` | number | 0 to 1: how sure the estimate is, not how sure I sounded |
| `evidence` | string[] | 1 to 3 quotes; **each must be a verbatim substring of the turn's text** (whitespace and case normalised) or the sample is rejected |
| `context` | string | for example "right after a hint", "after being asked about complexity" |
| `override` | label or null | my correction; the summary uses `override ?? label` |

### RoundScore

`{ dimensions: { key, label, score: 1..5, evidence: { k, quote }[], comment }[], overall: 0..100, verdict, strengths: string[], improvements: string[], actions: string[] }` with the same verbatim-quote rule for every `evidence.quote`.

### LoopReport

`{ overall: 0..100, verdict, weights: Record<type, number>, summary: string, delivery: { wpmMedian, fillerPer100, hedgePer100, longPauseCount, medianResponseLatencyMs, talkRatio, notes: string[] }, emotion: { distribution: Record<label, number> (turn counts, my correction counted before the label), timeline: { round, k, label, valence, arousal }[], moments: { round, k, label, quote, context, tip }[], notes: string[] (0 to 4 sentences, estimates) }, actions: string[] (exactly 3), generatedAt, model }`

### Profile (`profile.json`)

`{ role: string, level: string, companyStyle: string, projects: { name, summary, stack: string[] }[] (max 5), about: string }`. All fields optional; the Final round falls back to generic questions when empty.

### VoiceEngine state (runtime, from the sidecar and `engine.json`)

`state: "not-set-up" | "setting-up" | "starting" | "ready" | "error"`, `stt: { model, computeType, device }`, `tts: { engine, voice }`, `detail: string`, `benchmark: { sttRtf, ttsRtf }`.

## Relationships

```text
Settings ──copied into──▶ Loop 1 ──▶ N Round (1..8, ordered)
Profile ──read by──▶ Round(type=final)
Round 1 ──▶ N Turn ──▶ 0..1 audio file
Round 1 ──▶ N AffectSample (one per `me` turn, after analysis)
Round 1 ──▶ 0..1 RoundScore, 0..1 DeliveryMetrics
Loop 1 ──▶ 0..1 LoopReport ──renders to──▶ content/notes/interviews/interview-<NNN>/ (report.md and one file per round with a workspace)
```

## State transitions

Loop: `draft` → `ready` (lobby passed) → `live` ⇄ `paused` → `analyzing` (last round ended) → `done`. `abandoned` can be reached from any state before `done`; the data stays until deleted.

Round: `pending` → `live` → `break` (analysis runs here) → `done`. A round may go `pending` → `skipped`. `live` → `pending` is not allowed (a started round is finished or the loop is abandoned).

Turn rules: append only; a turn is written to `session.json` as soon as it ends (interviewer: when its speech finishes or is cut; me: when the turn ends), so a crash loses at most the sentence in progress.

## Validation summary

- Round count 1 to 8, time box 5 to 90, settings ranges as in the tables above.
- Turn times monotonic; `words` ordered by start; no `audio` without `voice` source.
- Evidence quotes verbatim (normalised); invalid analysis is retried once, then the round is marked `analysis: failed` with the delivery numbers still shown.
- A finished (`done`) loop is read-only except for emotion `override`, deletion, and re-running analysis.
- `brief` and the hidden rubric are removed from every API response until the loop is `done`.
