"""The voice service: a small FastAPI app on 127.0.0.1 that hears the microphone and speaks the interviewer's replies.

Contract: specs/001-interview-module/contracts/voice-service.md. Started and stopped by the Next.js server
(lib/voice/voiceEngine.ts). Run by hand for development:

    set VOICE_TOKEN=dev & voice-service\\.venv\\Scripts\\python.exe voice-service\\main.py --port 7375 --app-port 7373

Every route needs the per-run token (header X-Voice-Token, or ?token= on the WebSocket) and, when the request carries an
Origin header, that origin must be the app itself. The service binds to loopback only and has no option to change that.
"""
from __future__ import annotations

import argparse
import asyncio
import io
import json
import os
import sys
import threading
import time
import wave
from contextlib import asynccontextmanager
from pathlib import Path

import numpy as np
import uvicorn
from fastapi import APIRouter, Depends, FastAPI, HTTPException, Request, WebSocket, WebSocketDisconnect
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, Response
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool
from starlette.exceptions import HTTPException as StarletteHTTPException

import protocol as P
import stt_cpp
from audio_store import AudioStore
from stt import SerialDecoder, Transcriber, cuda_available
from tts import choose_engine, load_engine_config, to_wav_bytes
from vad import TurnSegmenter, VadConfig

ROOT = Path(__file__).resolve().parent
DEFAULT_DATA_DIR = ROOT.parent / "data" / "interviews"


# ----------------------------------------------------------------------------------------------------------
# State shared by every request


class Service:
    def __init__(self, token: str, app_port: int, data_dir: Path | None, models_dir: Path | None, stt_model: str | None) -> None:
        self.token = token
        self.app_port = app_port
        self.audio = AudioStore(data_dir) if data_dir else None
        cfg = load_engine_config()
        cpu = Transcriber(model_name=stt_model or cfg.get("stt", "small.en"), models_dir=models_dir)
        # The speech engine: faster-whisper (CUDA on an NVIDIA GPU, else the CPU), or whisper.cpp on a Vulkan GPU (AMD, Intel)
        # when engine.json sets it up and there is no NVIDIA GPU. A model named on the command line is a test of that model.
        gpu = None if stt_model or not cfg.get("sttCpp") else stt_cpp.from_config(cfg, cuda=cuda_available())
        self.stt = gpu or cpu
        self.stt_cpu = cpu if gpu else None  # what the service falls back to when the GPU engine cannot start
        self.tts = choose_engine(cfg)
        self.benchmark = cfg.get("benchmark")
        self.started = time.time()
        self.state = "loading"  # loading | ready | error
        self.detail = ""
        self.shutdown_cb = None

    def load_all(self) -> None:
        """Load the models in the background; /v1/health says `loading` until both are ready."""
        try:
            try:
                self.stt.load()
            except Exception as e:
                if self.stt_cpu is None:
                    raise
                self.stt_cpu.gpu_error = f"The GPU speech engine could not start: {e}"[:200]
                self.stt = self.stt_cpu  # not a crash: the CPU engine always works
                self.stt.load()
            self.tts.load()
            self.state = "ready"
        except Exception as e:  # a missing or broken model file: say so in health instead of crashing
            self.state = "error"
            self.detail = f"{type(e).__name__}: {e}"

    def request_shutdown(self) -> None:
        if self.shutdown_cb:
            self.shutdown_cb()


# ----------------------------------------------------------------------------------------------------------
# Bodies


class TtsRequest(BaseModel):
    text: str = Field(min_length=1, max_length=P.TTS_TEXT_MAX)
    voice: str | None = None
    speed: float = Field(1.0, ge=0.5, le=2.0)


class PruneRequest(BaseModel):
    olderThanDays: int = Field(ge=1)


# ----------------------------------------------------------------------------------------------------------
# One WebSocket = one round


class Session:
    def __init__(self, svc: Service, ws: WebSocket) -> None:
        self.svc = svc
        self.ws = ws
        self.send_lock = asyncio.Lock()
        self.seg: TurnSegmenter | None = None
        self.cfg: dict = {}
        self.hints: list[str] = []
        self.turn_tasks: dict[int, list[asyncio.Task]] = {}
        self.tasks: set[asyncio.Task] = set()
        self.decoder = SerialDecoder(svc.stt, on_busy=self._busy)
        self.warned_model = False

    async def send(self, obj: dict) -> None:
        async with self.send_lock:
            try:
                await self.ws.send_json(obj)
            except Exception:
                pass  # the page went away; nothing to tell it

    def _spawn(self, coro) -> asyncio.Task:
        task = asyncio.create_task(coro)
        self.tasks.add(task)
        task.add_done_callback(self.tasks.discard)
        return task

    def _busy(self, queued: int) -> None:
        self._spawn(self.send({"type": P.S_BUSY, "queued": queued}))

    async def run(self) -> None:
        try:
            first = json.loads(await self.ws.receive_text())
            if not await self._configure(first):
                await self.ws.close(code=1003)
                return
            while True:
                msg = await self.ws.receive()
                if msg["type"] == "websocket.disconnect":
                    break
                if msg.get("bytes") is not None:
                    await self._events(self.seg.feed(msg["bytes"]))
                elif msg.get("text") is not None:
                    await self._control(json.loads(msg["text"]))
        except (WebSocketDisconnect, json.JSONDecodeError, RuntimeError):
            pass
        finally:
            for t in list(self.tasks):
                t.cancel()
            self.decoder.close()

    async def _configure(self, m: dict) -> bool:
        if m.get("type") != P.C_CONFIG:
            await self.send({"type": P.S_ERROR, "code": "bad_config", "message": "The first message must be config."})
            return False
        if m.get("sampleRate") != P.SAMPLE_RATE:
            await self.send({"type": P.S_ERROR, "code": "bad_config", "message": f"Only {P.SAMPLE_RATE} Hz audio is supported."})
            return False
        mode = m.get("mode", "auto")
        if mode not in ("auto", "ptt"):
            await self.send({"type": P.S_ERROR, "code": "bad_config", "message": "mode must be auto or ptt."})
            return False
        try:
            end_ms = int(m.get("endSilenceMs", P.END_SILENCE_DEFAULT_MS))
        except (TypeError, ValueError):
            end_ms = P.END_SILENCE_DEFAULT_MS
        hints = [str(h)[:60] for h in (m.get("hints") or []) if isinstance(h, str)][:40]
        self.cfg = {"loop": m.get("loop"), "round": m.get("round"), "mode": mode, "saveAudio": bool(m.get("saveAudio", True))}
        self.hints = hints
        self.seg = TurnSegmenter(VadConfig(mode=mode, end_silence_ms=end_ms))
        await self.send({"type": P.S_READY, "model": self.svc.stt.model_name, "sampleRate": P.SAMPLE_RATE})
        return True

    async def _control(self, m: dict) -> None:
        t = m.get("type")
        seg = self.seg
        if t == P.C_CONFIG:
            await self._configure(m)
        elif t == P.C_TURN_BEGIN:
            seg.begin_turn(int(m["turn"]) if isinstance(m.get("turn"), int) else None)
        elif t == P.C_TURN_END:
            await self._events(seg.end_turn("ptt" if self.cfg.get("mode") == "ptt" else "button"))
        elif t == P.C_TURN_CANCEL:
            k = seg.open_turn
            seg.cancel_turn()
            for task in self.turn_tasks.pop(k, []) if k is not None else []:
                task.cancel()
        elif t == P.C_ECHO_FLOOR:
            seg.set_echo_floor(float(m.get("rms", 0.0)))
        elif t == P.C_SPEAKING:
            seg.set_interviewer_speaking(bool(m.get("speaking")))
        elif t == P.C_PING:
            await self.send({"type": P.S_PONG})

    async def _events(self, events: list[dict]) -> None:
        for ev in events:
            kind = ev["type"]
            if kind == "level":
                await self.send({"type": P.S_LEVEL, "rms": ev["rms"], "speaking": ev["speaking"]})
            elif kind == "speech.start":
                await self.send({"type": P.S_SPEECH_START, "turn": ev["turn"], "t": ev["t"]})
            elif kind == "bargein":
                await self.send({"type": P.S_BARGE_IN, "turn": ev["turn"], "t": ev["t"]})
            elif kind == "silence":
                await self.send({"type": P.S_SILENCE, "turn": ev["turn"], "ms": ev["ms"]})
            elif kind == "phrase":
                await self._phrase(ev)
            elif kind == "turn.end":
                self._spawn(self._finish_turn(ev, self.turn_tasks.pop(ev["turn"], [])))

    async def _phrase(self, ev: dict) -> None:
        if not self.svc.stt.loaded:
            if not self.warned_model:
                self.warned_model = True
                await self.send({"type": P.S_ERROR, "code": "model_error", "message": "The speech model is still loading."})
            return
        fut = self.decoder.submit(ev["audio"], self.hints, ev["t0"])
        task = self._spawn(self._phrase_done(ev, fut))
        self.turn_tasks.setdefault(ev["turn"], []).append(task)

    async def _phrase_done(self, ev: dict, fut):
        try:
            res = await asyncio.wrap_future(fut)
        except asyncio.CancelledError:
            raise
        except Exception as e:
            await self.send({"type": P.S_ERROR, "code": "decode_failed", "message": f"{type(e).__name__}: {e}", "turn": ev["turn"]})
            return None
        if res is None:
            return None
        await self.send(
            {"type": P.S_PHRASE, "turn": ev["turn"], "id": ev["id"], "text": res.text, "t0": ev["t0"], "t1": ev["t1"], "words": res.words, "final": True}
        )
        return res

    async def _finish_turn(self, ev: dict, phrase_tasks: list[asyncio.Task]) -> None:
        results = [r for r in await asyncio.gather(*phrase_tasks, return_exceptions=True) if r is not None and not isinstance(r, BaseException)]
        text = " ".join(r.text for r in results).strip()
        if not text:
            await self.send({"type": P.S_ERROR, "code": "no_audio", "message": "I could not make out any words.", "turn": ev["turn"]})
            return
        words = [w for r in results for w in r.words]
        audio_name = None
        if self.cfg.get("saveAudio") and self.svc.audio and isinstance(self.cfg.get("loop"), int) and isinstance(self.cfg.get("round"), int):
            try:
                audio_name = await run_in_threadpool(self.svc.audio.write_wav, self.cfg["loop"], self.cfg["round"], ev["turn"], ev["audio"])
            except Exception:
                audio_name = None  # the transcript matters more than the recording
        await self.send(
            {
                "type": P.S_TURN_END,
                "turn": ev["turn"],
                "text": text,
                "words": words,
                "t0": ev["t0"],
                "t1": ev["t1"],
                "durationMs": ev["duration_ms"],
                "audio": audio_name,
                "decodeMs": results[-1].decode_ms,
                "reason": ev["reason"],
            }
        )


# ----------------------------------------------------------------------------------------------------------
# The app


def _wav_to_float(data: bytes) -> np.ndarray:
    try:
        with wave.open(io.BytesIO(data), "rb") as w:
            if w.getframerate() != P.SAMPLE_RATE or w.getnchannels() != 1 or w.getsampwidth() != 2:
                raise ValueError("need 16 kHz mono 16-bit PCM")
            raw = w.readframes(w.getnframes())
    except (wave.Error, EOFError, ValueError) as e:
        raise HTTPException(422, f"That is not a 16 kHz mono 16-bit WAV file ({e}).") from e
    return np.frombuffer(raw, dtype="<i2").astype(np.float32) / 32768.0


def create_app(
    *,
    token: str,
    app_port: int = P.DEFAULT_APP_PORT,
    data_dir: Path | None = None,
    models_dir: Path | None = None,
    load_models: bool = True,
    stt_model: str | None = None,
) -> FastAPI:
    if not token:
        raise RuntimeError("The voice service needs a token (VOICE_TOKEN) and refuses to start without one.")
    svc = Service(token, app_port, Path(data_dir) if data_dir else None, models_dir, stt_model)

    @asynccontextmanager
    async def lifespan(_app: FastAPI):
        if load_models:
            threading.Thread(target=svc.load_all, name="load-models", daemon=True).start()
        yield

    app = FastAPI(title="Interview voice service", version=P.VERSION, lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
    app.state.svc = svc
    app.add_middleware(
        CORSMiddleware,
        allow_origins=P.allowed_origins(app_port),
        allow_methods=["GET", "POST", "DELETE", "OPTIONS"],
        allow_headers=[P.TOKEN_HEADER, "Content-Type", "Range"],
        expose_headers=["Content-Range", "Accept-Ranges", "Content-Length"],
    )

    @app.exception_handler(StarletteHTTPException)
    async def _http_error(_r: Request, exc: StarletteHTTPException):
        return JSONResponse({"error": str(exc.detail)}, status_code=exc.status_code)

    @app.exception_handler(RequestValidationError)
    async def _bad_body(_r: Request, exc: RequestValidationError):
        first = exc.errors()[0] if exc.errors() else {}
        where = ".".join(str(p) for p in first.get("loc", []) if p != "body")
        return JSONResponse({"error": f"Bad request{(': ' + where) if where else ''}: {first.get('msg', 'invalid')}"}, status_code=422)

    async def guard(request: Request) -> None:
        if not P.origin_ok(request.headers.get("origin"), svc.app_port):
            raise HTTPException(403, "This page is not allowed to use the voice service.")
        if not P.check_token(request.headers.get(P.TOKEN_HEADER), svc.token):
            raise HTTPException(401, "Missing or wrong token.")

    api = APIRouter(dependencies=[Depends(guard)])

    @api.get("/v1/health")
    async def health():
        tts = svc.tts
        return {
            "status": svc.state,
            "detail": svc.detail,
            "version": P.VERSION,
            "stt": {
                "model": svc.stt.model_name,
                "computeType": svc.stt.compute_type,
                "device": svc.stt.device,
                "loaded": svc.stt.loaded,
                "threads": svc.stt.threads,
                "gpu": getattr(svc.stt, "gpu_name", None),  # which card, when the GPU is used
                "gpuError": svc.stt.gpu_error,  # why it is not, when a GPU engine was tried
            },
            "tts": {"engine": tts.name, "voice": tts.default_voice, "loaded": tts.loaded},
            "benchmark": svc.benchmark,
            "uptimeSec": int(time.time() - svc.started),
        }

    @api.get("/v1/voices")
    async def voices():
        if not svc.tts.loaded:
            raise HTTPException(503, "The voice is still loading.")
        return {"engine": svc.tts.name, "voices": svc.tts.voices()}

    @api.post("/v1/tts")
    async def tts(body: TtsRequest):
        if not svc.tts.loaded:
            raise HTTPException(503, "The voice is still loading.")
        if body.voice and body.voice not in {v["id"] for v in svc.tts.voices()}:
            raise HTTPException(422, f"Unknown voice {body.voice}.")
        out = await run_in_threadpool(svc.tts.synth, body.text, body.voice, body.speed)
        if out is None:
            return Response(status_code=204)  # cancelled meanwhile (barge-in)
        samples, rate = out
        return Response(content=to_wav_bytes(samples, rate), media_type="audio/wav", headers={"Cache-Control": "no-store"})

    @api.post("/v1/tts/cancel")
    async def tts_cancel():
        svc.tts.cancel()
        return {"ok": True}

    @api.post("/v1/stt/file")
    async def stt_file(request: Request):
        data = await request.body()
        if not svc.stt.loaded:
            raise HTTPException(503, "The speech model is still loading.")
        audio = _wav_to_float(data)
        res = await run_in_threadpool(svc.stt.transcribe, audio)
        return {
            "text": res.text if res else "",
            "words": res.words if res else [],
            "durationMs": int(len(audio) * 1000 / P.SAMPLE_RATE),
            "decodeMs": res.decode_ms if res else 0,
        }

    @api.get("/v1/audio/{loop}/{file}")
    async def get_audio(loop: int, file: str):
        path = svc.audio.path_for(loop, file) if svc.audio else None
        if path is None or not path.is_file():
            raise HTTPException(404, "No such recording.")
        return FileResponse(path, media_type="audio/wav")  # Starlette answers Range requests itself

    @api.delete("/v1/audio/{loop}")
    async def delete_audio(loop: int):
        return {"deleted": bool(svc.audio and svc.audio.delete_loop(loop))}

    @api.post("/v1/audio/prune")
    async def prune_audio(body: PruneRequest):
        return {"deleted": svc.audio.prune(body.olderThanDays) if svc.audio else 0}

    @api.post("/v1/shutdown")
    async def shutdown():
        asyncio.get_running_loop().call_later(0.3, svc.request_shutdown)
        return {"ok": True}

    app.include_router(api)

    @app.websocket("/v1/stt")
    async def stt_socket(ws: WebSocket):
        if not P.origin_ok(ws.headers.get("origin"), svc.app_port) or not P.check_token(ws.query_params.get(P.TOKEN_QUERY), svc.token):
            await ws.close(code=1008)
            return
        await ws.accept()
        await Session(svc, ws).run()

    return app


# ----------------------------------------------------------------------------------------------------------
# Command line


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    # There is deliberately no --host: the service is reachable from this PC only.
    p = argparse.ArgumentParser(description="Voice service for the Interview module (127.0.0.1 only).")
    p.add_argument("--port", type=int, default=P.DEFAULT_PORT)
    p.add_argument("--app-port", type=int, default=P.DEFAULT_APP_PORT, help="port of the Next.js app, for the Origin check")
    p.add_argument("--parent-pid", type=int, default=None, help="exit by itself when this process is gone")
    p.add_argument("--data-dir", default=str(DEFAULT_DATA_DIR))
    p.add_argument("--models-dir", default=None)
    p.add_argument("--stt-model", default=None)
    return p.parse_args(argv)


def uvicorn_config(app: FastAPI, port: int) -> uvicorn.Config:
    return uvicorn.Config(app, host=P.HOST, port=port, log_level="warning")


def watch_parent(pid: int, server, interval: float = 2.0) -> None:
    """Ask the server to stop once the process that started us (the Next.js server) is gone."""
    import psutil

    while not server.should_exit:
        if not psutil.pid_exists(pid):
            server.should_exit = True
            return
        time.sleep(interval)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    token = os.environ.get("VOICE_TOKEN", "")  # in the environment, not on the command line, so it is not in the process list
    if not token:
        print("VOICE_TOKEN is not set; refusing to start.", file=sys.stderr)
        return 2
    app = create_app(
        token=token,
        app_port=args.app_port,
        data_dir=Path(args.data_dir),
        models_dir=Path(args.models_dir) if args.models_dir else None,
        stt_model=args.stt_model,
    )
    server = uvicorn.Server(uvicorn_config(app, args.port))
    app.state.svc.shutdown_cb = lambda: setattr(server, "should_exit", True)
    if args.parent_pid:
        threading.Thread(target=watch_parent, args=(args.parent_pid, server), name="parent-watch", daemon=True).start()
    server.run()
    getattr(app.state.svc.stt, "close", lambda: None)()  # the GPU engine's server process goes with the service
    return 0


if __name__ == "__main__":
    sys.exit(main())
