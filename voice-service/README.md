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

## Speech engines

Speech to text has two engines behind one interface; the service picks one at start:

| Engine | Runs on | Chosen when |
| --- | --- | --- |
| faster-whisper (`stt.py`) | NVIDIA GPU (CUDA) or the CPU | an NVIDIA GPU is found, or the GPU engine below is not set up or cannot start |
| whisper.cpp (`stt_cpp.py`) | any Vulkan GPU: AMD, Intel | `engine.json` has `sttCpp`, both files are on disk, and there is no NVIDIA GPU |

`/v1/health` says which one is running (`stt.device` is `cuda`, `vulkan` or `cpu`, `stt.gpu` names the card) and, when the GPU
engine was tried and not used, why (`stt.gpuError`). Removing `sttCpp` from `engine.json` turns the GPU engine off.

### AMD and Intel GPUs (whisper.cpp with Vulkan)

whisper.cpp has no official Windows build with Vulkan, so `whisper-server.exe` is built once from the official source. It is
not part of the repository: it and the model live in `voice-service/models/whisper-cpp/` (git-ignored). Needs the Vulkan SDK
(for `glslc`), CMake, Ninja and a C++ compiler (MinGW-w64 was used):

```powershell
git clone --depth 1 https://github.com/ggml-org/whisper.cpp.git
cd whisper.cpp
cmake -S . -B build -G Ninja -DCMAKE_BUILD_TYPE=Release -DGGML_VULKAN=ON -DWHISPER_BUILD_SERVER=ON -DWHISPER_BUILD_TESTS=OFF
cmake --build build --target whisper-server -j 4
```

Copy `build\bin\whisper-server.exe` (and, for a MinGW build, `libgcc_s_seh-1.dll`, `libstdc++-6.dll`, `libwinpthread-1.dll`,
`libgomp-1.dll` from the compiler's `bin`) and `ggml-large-v3-turbo-q5_0.bin` (574 MB, from
`https://huggingface.co/ggerganov/whisper.cpp`) into `voice-service/models/whisper-cpp/`, then name them in `engine.json`:

```json
"sttCpp": { "server": "models/whisper-cpp/whisper-server.exe", "model": "models/whisper-cpp/ggml-large-v3-turbo-q5_0.bin" }
```

How it behaves (measured on an RX 570 with 8 GB, 29 s of speech): `large-v3-turbo` decodes a phrase in about 2 s, the same as
`small.en` on the CPU, with fewer mistakes; `large-v3` takes about 7.5 s. The server runs as a child process of the service on
a free loopback port and is killed with it (a Windows job object, so also when the service is killed). It must really be on the
GPU: when whisper.cpp finds no Vulkan device it would run on the CPU, so the service checks the server's log and falls back to
the faster-whisper engine instead. Do not shrink the audio context (`audio_ctx`) to make short phrases faster: it changed words
in testing ("without side effects" became "with outside effects") and once repeated a sentence.

`whisper-server` has no login: any program on this PC can send it audio. That is the same trust as the rest of this service
(loopback only), but unlike the service it cannot ask for the token.

## Layout

| Path | Purpose |
| --- | --- |
| `setup.ps1` | the one-click setup (environment, packages, models, speed test) |
| `fetch_models.py`, `benchmark.py` | the model download and the speed test that `setup.ps1` runs |
| `stt.py`, `stt_cpp.py` | the two speech engines (faster-whisper; whisper.cpp on a Vulkan GPU) |
| `requirements.txt` | pinned packages (Python 3.13, Windows) |
| `bench/` | spike scripts that measure speed on this machine |
| `tests/` | pytest tests and the fixture generator |
| `models/` | downloaded models (git-ignored) |
