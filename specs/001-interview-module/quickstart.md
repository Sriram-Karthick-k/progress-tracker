# Quickstart: proving the Voice Interview Module works

A validation guide, not an implementation guide. Each scenario names what to do and what must be true. Details live in [data-model.md](data-model.md) and the [contracts](contracts/).

## Prerequisites

- Windows PC with a microphone and speakers (headphones preferred), a Chromium-based browser, the app running as usual (`npm run dev` or `InterviewPrep.exe`), the Claude CLI signed in (already true if Practice generation works).
- About 3 GB of free disk for the engine and models, and the PC online once for the model download.
- Nothing else to install by hand: Python 3.13 is already present; the app creates `voice-service/.venv` itself.

## Scenario 0: the three spikes (before any UI is built)

| Spike | Run | Pass |
|---|---|---|
| S1 STT speed | `voice-service/bench/stt_bench.py` on three clips (10 s, 30 s, 60 s) | `small.en`: a 20-second phrase decodes in 6 s or less; otherwise use `base.en`. The installed version accepts `hotwords` |
| S2 TTS speed | `voice-service/bench/tts_bench.py` | Kokoro at 2x real time or better and first audio under 1 s, else Piper |
| S3 Claude streaming | a script driving `claude -p --input-format stream-json --output-format stream-json` for 5 turns | first sentence in 3 s or less after the first turn, and turn 5 still remembers turn 1 |

Outcome is recorded in `research.md` (update the Decision lines); a failed spike switches to the listed fallback, it does not stop the project.

## Scenario 1: engine setup, one click (US4)

1. Open `/interview` on a PC with no `voice-service/.venv`.
2. Press **Set up voice engine**.
3. Expected: progress steps (environment, models, benchmark) end in **Ready · small.en · Kokoro or Piper**; `GET /api/interview/voice` returns `state: "ready"` with a url and token; `curl http://127.0.0.1:7375/v1/health` without the token returns 401; from another PC or a phone on the Wi-Fi the engine is unreachable and `POST /api/interview/voice` returns 403.
4. Close the app, open it again, open `/interview`: the engine reaches Ready by itself in 20 s or less, with no terminal.

## Scenario 2: pre-flight (US5)

1. Create a loop (any preset) and open its lobby.
2. Mute the microphone in Windows: the mic row stays red and Start is disabled with the reason "No sound from the microphone".
3. Unmute and say "testing, one two three": the heard text appears and the row turns green. Press the speaker test: a spoken sentence plays and "Did you hear it?" turns the row green.
4. With speakers and no headphones the headphone tip appears; Start enables when every row is green.

## Scenario 3: one DSA round (US1, SC-001, SC-002)

1. Start a DSA-only loop at "Up to Medium", 10 minutes.
2. The interviewer speaks an opening and a problem within 10 s. The room reads Listening.
3. Answer aloud (clarifying question, approach, then write code). Expected:
   - my words show up phrase by phrase within about 2 s of each pause;
   - a 3 s thinking silence does not end my turn; a 3 s silence after "…and that's my answer" does, and the interviewer replies;
   - reply latency from my last word to the first heard word is at most 6 s (note 10 turns, median at most 6 s, p95 at most 10 s);
   - saying "Kafka" or "HashMap" in a sentence is transcribed correctly (SC-002: read the 20-sentence script in `voice-service/tests/fixtures/script.txt`, at least 90 percent of terms right).
4. Press **Hint**: a nudge, not the solution. Press **Repeat**: the last sentence again. Interrupt the interviewer mid-sentence with headphones on: it stops within half a second.
5. Close the tab mid-round, reopen the loop: **Resume** returns to the same round with the transcript and code intact (FR-010).
6. Let the clock reach zero: the interviewer wraps up within one reply and the round closes.

## Scenario 4: degraded modes

1. Stop the engine mid-round (task manager or the "..." menu): the room shows **Type instead** and **Restart engine** within 5 s; typed answers keep the round going; nothing is lost.
2. Disconnect from the network or rename `claude.exe` temporarily: the round pauses with a message, **Try again** resends the same turn, and the transcript is unchanged.
3. Deny microphone permission in the browser: the card explains how to allow it for localhost, typed answers still work.

## Scenario 5: package of rounds (US2)

1. Build a **Custom** loop: HLD then DSA, 5 minutes each. Reorder with the arrows, add a third round, remove it again (1 to 8 enforced: adding a ninth is refused).
2. Run both. Expected: a break screen between them with four quick numbers and "Analysing your answers…"; the second round starts only when I press Start.
3. Run the **Full loop** preset with one round skipped from the "..." menu: the report covers three rounds and the weights renormalise.

## Scenario 6: the report (US3, SC-003, SC-004)

1. After the last round the report is ready within 90 s.
2. Pick one short turn of about 30 words and count by hand: words per minute, fillers, hedges. They match the report's turn numbers (fillers are labelled approximate).
3. Open five emotion moments and five rubric evidence quotes: each quote is found verbatim in the transcript view (the validator guarantees it; a spot check proves the validator is wired).
4. Mark one emotion as wrong and pick another: the distribution and summary change, and a reload keeps the override.
5. With "reveal emotions" set to after the interview, confirm no emotion chip appears during a live round.
6. Click a turn in the transcript: my audio plays from that turn.

## Scenario 7: privacy (SC-006)

1. After the loop run `git status --short` in the repo: only the new report note under `content/notes/interviews/` may appear (and the code changes); no `.wav`, no `data/`, no `session.json`.
2. `content/notes/interviews/interview-<NNN>/` (the report and one file per round with its question, code, notes and board) has no full transcript and is read-only in the Notebook (locked).
3. Set retention to "never keep audio": after analysis `data/interviews/<n>/audio/` is empty; the transcript and report remain. Delete the loop: its `data/interviews/<n>/` folder and report note are gone.

## Scenario 8: layout (FR-017, SC-007, SC-008)

1. At 390 px wide, in light and dark themes: `/interview`, `/interview/new`, `/interview/settings` and a finished report have no horizontal scroll; the report's tabs become chips; the history rows keep their "..." menu visible.
2. At 1280x720 the live room shows workspace and interviewer panel side by side without page scroll; at 900 px they become two tabs; at 700 px it says voice interviews run on the PC.
3. A first-time user starts a Full loop from the hub in under 60 seconds (preset, Start, Begin).

## Automated checks (written with the feature)

- `npx tsx --test tests/interview/*.test.ts`: lexicon counts, delivery metrics from a fixed turn list, turn and round state machine rules, verbatim-quote validation (accepts a quote, rejects a paraphrase), schema validation against `contracts/report.schema.json`, session store atomic write and resume.
- `pytest voice-service/tests`: VAD cuts a fixture at pauses, a fixture's transcript matches its known text, silence yields no text, token and origin checks (401, 403), the WAV file name pattern refuses path tricks.
- Playwright with a fake microphone (`--use-fake-device-for-media-stream --use-file-for-fake-audio-capture=<wav>`): a scripted round reaches a report, with the page error log empty.
