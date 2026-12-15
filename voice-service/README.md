# Voice service (Interview module)

A small Python service that listens to the microphone stream and speaks the interviewer's replies.
It runs only on this PC, bound to `127.0.0.1:7375`. Nothing is sent to any cloud service.
The interviewer's brain is the `claude` CLI, driven from the Next.js server; this service only hears and speaks.

Contract: `specs/001-interview-module/contracts/voice-service.md`.

## Setup

Nothing to do by hand. Open the Interview page: when the engine is not set up, it shows **Set up voice engine**. That runs
`voice-service/setup.ps1` as a background job and shows its progress (environment, packages, models, a speed test); on
success the engine starts. It can be run again at any time (it skips what is done), which is also the repair for a broken
engine. The speed test picks the voice (Kokoro, or the lighter Piper) and the speech model (`small.en`, or `base.en`) that
this PC can run in real time, and writes `voice-service/engine.json`.

To run the same script from a terminal, from the repository root:

```powershell
powershell -ExecutionPolicy Bypass -File voice-service\setup.ps1
```

Each step prints `STEP <name> <percent> <message>` lines (and `ERROR <message>` on failure); the app reads those.

For the developer tools (the speech clips made with the Windows voice, the speed spikes, the tests):

```powershell
powershell -File voice-service\tests\make_fixtures.ps1
voice-service\.venv\Scripts\python.exe -I voice-service\bench\stt_bench.py
voice-service\.venv\Scripts\python.exe -I voice-service\bench\tts_bench.py
voice-service\.venv\Scripts\python.exe -m pytest voice-service\tests
```

Models are downloaded on first use into `voice-service/models/` (git-ignored, about 1 GB).
The virtual environment is `voice-service/.venv/` (git-ignored).

## Layout

| Path | Purpose |
| --- | --- |
| `setup.ps1` | the one-click setup (environment, packages, models, speed test) |
| `fetch_models.py`, `benchmark.py` | the model download and the speed test that `setup.ps1` runs |
| `requirements.txt` | pinned packages (Python 3.13, Windows) |
| `bench/` | spike scripts that measure speed on this machine |
| `tests/` | pytest tests and the fixture generator |
| `models/` | downloaded models (git-ignored) |
