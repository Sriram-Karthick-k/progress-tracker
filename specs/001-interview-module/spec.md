# Feature Specification: Voice Interview Module

**Feature Branch**: `001-interview-module` (no git branch is created; the work stays on `main`, uncommitted)

**Created**: 2026-12-14

**Status**: Draft (written inline by `/speckit-plan` because no spec existed; refine with `/speckit-clarify` if wanted)

**Input**: User description: "I want to create an interview module. n number of rounds, like the practice module. I speak, my voice is recorded and understood in real time, someone speaks back, and my behaviour is evaluated. They conduct DSA, LLD, HLD and a final interview as one package. It should extract my emotions properly from my words, take my voice as input, and Whisper can be installed instead of relying on the browser. Good user experience, all sub-features, proper layout."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Run one spoken round end to end (Priority: P1)

I open a round (start with DSA), hear the interviewer greet me and describe a problem, think aloud, write code in a workspace, answer follow-up questions by voice, ask for a hint or a repeat, and finish when the interviewer wraps up or the time box ends.

**Why this priority**: it is the whole product in one slice. Everything else (packages, reports, history) hangs off a working spoken round.

**Independent Test**: with the voice engine ready, start a single DSA round, speak three answers, finish. The transcript contains my words, the interviewer's replies were spoken aloud, and the round is saved.

**Acceptance Scenarios**:

1. **Given** the engine is ready and the microphone is allowed, **When** I start a round, **Then** the interviewer speaks the opening and a problem within 10 seconds and the room shows "Listening".
2. **Given** the interviewer finished a question, **When** I answer aloud and stop talking, **Then** my words appear as live captions phrase by phrase, and the interviewer replies by voice within 6 seconds (typical) of my last word.
3. **Given** I go silent for a few seconds while thinking, **When** the silence is shorter than my "patience" setting, **Then** the turn does not end and the interviewer does not interrupt.
4. **Given** the interviewer is speaking, **When** I start talking (headphones on), **Then** it stops mid-sentence and listens (barge-in).
5. **Given** the time box ends, **When** the timer reaches zero, **Then** the interviewer wraps up within one reply and the round closes.

---

### User Story 2 - A package of rounds, n rounds (Priority: P1)

I start a "loop": the presets are Full loop (DSA, LLD, HLD, Final), DSA only, Design pair (LLD + HLD) and Custom (1 to 8 rounds in any order, each with its own type, topic, difficulty ceiling and time box). Between rounds there is a short break screen. I can pause the whole loop and resume later.

**Why this priority**: the user asked for a package, and "n rounds" is the structure everything else uses.

**Independent Test**: build a Custom loop of two rounds (HLD then DSA), run both, confirm the order, the break screen between them, and that closing the browser mid-round and reopening resumes at the right round.

**Acceptance Scenarios**:

1. **Given** the builder, **When** I pick the Full loop, **Then** four rounds appear in order with default time boxes (DSA 45, LLD 45, HLD 45, Final 30 minutes) that I can change.
2. **Given** a loop in progress, **When** I refresh or close the tab, **Then** reopening it offers "Resume" at the same round with the transcript so far intact.
3. **Given** a finished round, **When** the next round exists, **Then** a break screen shows the round's quick numbers while the analysis runs, and the next round starts only when I press Start.

---

### User Story 3 - The report: scores, delivery and emotions (Priority: P1)

After the loop I get a report: an overall score and verdict, a score per round with rubric dimensions backed by quotes, delivery numbers (pace, filler words, hedging, long pauses, response time, talk ratio), and an emotion timeline derived from what I said and how I paced it, with the moments that mattered and a tip for each.

**Why this priority**: evaluating how I speak and behave is the point of doing this by voice.

**Independent Test**: finish a round, open its report, and verify every quoted evidence line appears verbatim in the transcript and the delivery numbers match a hand count on one short turn.

**Acceptance Scenarios**:

1. **Given** a finished loop, **When** analysis completes, **Then** the report shows overall score, verdict, per-round rubric, strengths, things to work on and three concrete next actions.
2. **Given** the delivery panel, **When** I look at pace, **Then** it shows my words per minute against a healthy band with a plain-language reading ("a little fast when you got stuck").
3. **Given** the emotion section, **When** I open a moment, **Then** it shows the label (e.g. uncertain), the exact words that justify it, what was happening (e.g. after a hint) and how sure the estimate is.
4. **Given** I disagree with a label, **When** I mark it as wrong and pick another, **Then** the override is saved and the summary recalculates.
5. **Given** the "reveal emotions" setting is "after the interview", **When** I am in the live room, **Then** no emotion label is shown until the report.

---

### User Story 4 - One-click voice engine, fully offline (Priority: P2)

The Interview page shows the voice engine's state (not set up, setting up, ready, error). One button sets it up (installs Whisper and a local voice, downloads models once) and later the app starts and stops the engine by itself. Nothing is typed in a terminal and no browser speech service is used.

**Why this priority**: without it, nothing in US1 to US3 works; it is P2 only because it is infrastructure and is tested through US1.

**Independent Test**: on a machine without the engine, press Set up, watch progress, and end with "Ready" plus a spoken sample sentence and a transcribed test phrase.

**Acceptance Scenarios**:

1. **Given** no engine installed, **When** I press Set up, **Then** progress is shown (environment, models) and it ends Ready or with a plain error and a Retry.
2. **Given** the app was closed, **When** I open the Interview page, **Then** the engine starts by itself within 20 seconds.
3. **Given** the engine dies mid-round, **When** it happens, **Then** the room offers "Type instead" and a Restart engine button, and no transcript is lost.

---

### User Story 5 - Pre-flight check and settings (Priority: P2)

Before a loop starts I pass a short checklist: microphone permission with a live level meter, a spoken test phrase that shows its transcript, speaker test, engine ready, Claude reachable. Settings cover interviewer voice and speed, persona (Friendly, Neutral, Tough), turn mode (auto or push-to-talk), silence patience, reveal emotions (after or live), audio retention and a short profile (target role and level, projects) that the Final round uses.

**Why this priority**: it prevents a ruined 45-minute round from a muted mic, and it makes the Final round about my own experience.

**Independent Test**: mute the mic and see the checklist block Start with a clear reason; unmute and see it pass.

**Acceptance Scenarios**:

1. **Given** the lobby, **When** I say the test phrase, **Then** the transcript appears and the mic row turns green.
2. **Given** speakers and mic are both on, **When** I have no headphones, **Then** a tip explains echo and barge-in is switched to push-to-talk.

---

### User Story 6 - History and trends (Priority: P3)

The hub lists past loops with date, overall score and round chips, and shows trends (score, pace, filler rate, share of confident moments) over the last sessions. I can open any report, replay my audio for any turn from the transcript, or delete a loop with its audio.

**Why this priority**: it turns single sessions into visible improvement, but only after sessions exist.

**Independent Test**: complete two loops, open the hub, and see both rows plus a two-point trend; delete one and confirm its audio folder is gone.

**Acceptance Scenarios**:

1. **Given** past loops, **When** I click a turn in the transcript, **Then** my audio for that turn plays from that moment.
2. **Given** retention is "30 days", **When** a loop is older, **Then** its audio is deleted and the transcript and report remain.

### Edge Cases

- Microphone denied, absent or unplugged mid-round: banner, switch to typed answers, nothing lost.
- Whisper hears silence or noise and invents text ("Thank you."): voice-activity gating and a confidence filter drop it.
- Whisper omits "um/uh": filler counts are marked as approximate in the report; hesitation is also measured from pauses.
- Speaker echo re-entering the mic: echo cancellation on, a headphone tip, auto fallback to push-to-talk.
- The Claude CLI is missing, slow or exits: the round pauses with a message, the same turn can be retried, and the transcript is the source of truth for rebuilding the interviewer's context.
- Very long answers (over 2 minutes): chunked decoding keeps captions flowing.
- Heavy CPU load (Next dev server, Claude CLI, Whisper together): only one STT job runs at a time and the room shows "Catching up" instead of dropping speech.
- Opened from a phone or another PC on the network: voice features refuse (local PC only, like MySQL practice); hub and reports still view fine.
- A technical word is misheard ("Kafka" heard as "Kafta"): the round's topic words are fed to Whisper as hints, and the report shows the transcript so I can see it.
- Closing the laptop lid or sleeping mid-round: the round is paused on wake; the time box clock does not run while paused.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: The system MUST let me build a loop of 1 to 8 rounds, each of type DSA, LLD, HLD or Final, with a topic (auto or chosen), a difficulty ceiling (Easy only, Up to Medium, Up to Hard) and a time box of 5 to 90 minutes, plus presets Full loop, DSA only, Design pair and Custom.
- **FR-002**: The system MUST capture microphone audio in the browser and transcribe it locally with Whisper (no browser speech service, no cloud STT).
- **FR-003**: The system MUST speak the interviewer's replies with a local voice and MUST start speaking before the whole reply is generated (sentence by sentence).
- **FR-004**: The system MUST show live captions of what I say, phrase by phrase, MUST show the interviewer's words in the captions and the open transcript as they are spoken (word by word with the voice, never only after the reply has ended), and MUST support barge-in, auto turn-taking with adjustable patience, and push-to-talk.
- **FR-005**: The system MUST provide a workspace per round type: a code editor (DSA), a text/class-sketch editor with diagram preview (LLD), a whiteboard plus notes (HLD), and none for Final. The interviewer MUST see the workspace content when it changes.
- **FR-006**: The interviewer MUST behave as a real interviewer: one question at a time, short spoken sentences, clarifying questions answered, a hint ladder when asked or after long stalls, no solution leaks, round timing awareness, once per technical round a short surprise question on another subject (usually MySQL or SQL) to see how I handle a change of subject under pressure, and graceful wrap-up. Its hidden rubric and expected approach MUST NOT be shown during the round.
- **FR-007**: The system MUST compute delivery metrics deterministically in code: words per minute, filler rate, hedge rate, long pauses, response latency, talk-time ratio, turn length, restarts, clarifying questions asked.
- **FR-008**: The system MUST estimate my emotional state from my words and timing, per turn, using a fixed label set, with valence, arousal and certainty, verbatim evidence quotes and the situation, and MUST present these as estimates. Quotes that are not verbatim in the transcript MUST be rejected.
- **FR-009**: The system MUST produce a per-round rubric score with evidence, an overall score and verdict, strengths, improvements and three next actions.
- **FR-010**: The system MUST persist every turn as it happens so a refresh, crash or sleep never loses a round and a loop can be resumed.
- **FR-011**: The system MUST keep recorded audio and raw transcripts out of the synced `content/` folder; the report note MAY be written to the Notebook as a locked note.
- **FR-012**: The system MUST offer one-click voice engine setup, automatic start and stop, a health display, and a text-input fallback when the engine is down.
- **FR-013**: All routes that run programs or touch audio MUST answer only to the PC itself (localhost), like the existing MySQL practice routes.
- **FR-014**: The system MUST offer a pre-flight checklist (microphone, level meter, test phrase, speakers, engine, Claude) that blocks Start with a clear reason.
- **FR-015**: The system MUST list past loops with scores, show trends, replay audio per turn, delete a loop with its audio, and delete audio automatically by a retention setting.
- **FR-016**: The system MUST let me correct an emotion label and use the correction in the report summary.
- **FR-017**: The layout MUST be usable on a 1280x720 laptop for the live room and on a 390 px phone for the hub, report and history, in light and dark themes.

### Key Entities

- **Loop**: one interview package; ordered rounds, settings, status, report.
- **Round**: one interview stage of a type, with topic, time box, workspace, turns, metrics, affect samples, score.
- **Turn**: one utterance by the interviewer or me, with timing, text, words with timestamps and an audio reference.
- **AffectSample**: the estimated emotion for one of my turns, with evidence and an optional override.
- **Report**: scores, delivery summary, emotion summary and actions for a round or a whole loop.
- **VoiceEngine state**: not set up, setting up, starting, ready, error, with the model names.
- **Profile**: target role and level, company style, a few projects, used by the Final round.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: From the end of my speech to the first spoken word of the interviewer: 6 seconds or less at the median, 10 seconds or less at the 95th percentile, on the target PC (6-core CPU, no GPU).
- **SC-002**: On a 20-sentence technical script read at normal pace, at least 90 percent of technical terms (for example HashMap, Kafka, idempotent, sharding) are transcribed correctly.
- **SC-003**: The report for a finished loop is ready within 90 seconds after the last round ends (per-round analysis runs during breaks).
- **SC-004**: 100 percent of evidence quotes in a report are verbatim substrings of the transcript (enforced by validation, not by hope).
- **SC-005**: After the one-time setup, starting an interview needs no terminal command and no manual build step.
- **SC-006**: No audio file or raw transcript appears under `content/` or in `git status` after a loop.
- **SC-007**: A person who has never seen the screen can start a Full loop from the hub in under 60 seconds (3 clicks: preset, Start, Begin).
- **SC-008**: Hub, report and history at 390 px wide have no horizontal scroll.

## Assumptions

- The interview happens on the PC that runs the app, in a Chromium-based browser opened as `localhost`.
- No GPU acceleration is available (AMD Radeon RX 570, no CUDA), so all speech models run on the CPU.
- The existing Claude CLI (already used for Practice generation and the Weekly Plan) is the interviewer's brain; no new paid service or API key is introduced.
- English only, with an Indian-English accent in mind.
- The Final round is a hiring-manager conversation built from my profile and projects. No behavioural question bank is added back to the app (that was removed at my request).
- Out of scope for v1: video or camera analysis, voice-tone emotion models, running or compiling code in the workspace, multi-user, phone as the interview device, tying interviews into the Weekly Plan or the activity heatmap.
