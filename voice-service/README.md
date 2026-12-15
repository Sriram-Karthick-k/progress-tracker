# Voice service (Interview module)

A small Python service that listens to the microphone stream and speaks the interviewer's replies.
It runs only on this PC, bound to `127.0.0.1:7375`. Nothing is sent to any cloud service.
The interviewer's brain is the `claude` CLI, driven from the Next.js server; this service only hears and speaks.

Contract: `specs/001-interview-module/contracts/voice-service.md`.

## Developer setup (until the one-click setup exists)

From the repository root, in PowerShell:

```powershell
py -3.13 -m venv voice-service\.venv
voice-service\.venv\Scripts\python.exe -m pip install -r voice-service\requirements.txt
powershell -File voice-service\tests\make_fixtures.ps1      # speech clips made with the Windows voice
voice-service\.venv\Scripts\python.exe -I voice-service\bench\stt_bench.py
voice-service\.venv\Scripts\python.exe -I voice-service\bench\tts_bench.py
voice-service\.venv\Scripts\python.exe -m pytest voice-service\tests
```

Models are downloaded on first use into `voice-service/models/` (git-ignored, about 1 GB).
The virtual environment is `voice-service/.venv/` (git-ignored).

## Layout

| Path | Purpose |
| --- | --- |
| `requirements.txt` | pinned packages (Python 3.13, Windows) |
| `bench/` | spike scripts that measure speed on this machine |
| `tests/` | pytest tests and the fixture generator |
| `models/` | downloaded models (git-ignored) |
