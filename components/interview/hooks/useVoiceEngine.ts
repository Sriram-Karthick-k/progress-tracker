"use client";

// The page's side of the voice engine: its state (polled from /api/interview/voice), the speech-to-text WebSocket,
// and the interviewer's voice (text to speech, played sentence by sentence without gaps).
//
// The page talks to the Python service directly on 127.0.0.1 with the per-run token the status route hands out.
// When the service restarts the token changes, so a reconnect always fetches fresh status first.

import { useCallback, useEffect, useRef, useState } from "react";
import type { VoiceStatus } from "@/lib/voice/voiceEngine";
import type { ClientMessage, ServerMessage, SocketState, SttConfig } from "@/lib/interview/interviewVoice";

const STATUS_URL = "/api/interview/voice";
const RECONNECT_DELAYS = [1000, 2000, 4000, 8000, 8000];

export type SpeakOptions = {
  voice?: string | null;
  speed?: number;
  /** Called when this sentence becomes audible (not when it was asked for: it may wait behind the one before). */
  onStart?: () => void;
};

type EngineAction = "setup" | "start" | "stop" | "restart";

async function fetchStatus(method: "GET" | "POST" = "GET", action?: EngineAction): Promise<VoiceStatus | null> {
  try {
    const res = await fetch(STATUS_URL, {
      method,
      cache: "no-store",
      ...(method === "POST" ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action }) } : {}),
    });
    return res.ok ? ((await res.json()) as VoiceStatus) : null;
  } catch {
    return null;
  }
}

/**
 * `poll`: keep asking for the status. `watchMs`: how often to ask while the engine is healthy (10 s; the live room uses 3 s
 * so that an engine that died is noticed within a few seconds).
 */
export function useVoiceEngine(opts: { poll?: boolean; watchMs?: number } = {}) {
  const poll = opts.poll ?? true;
  const watchMs = opts.watchMs ?? 10_000;
  const [info, setInfo] = useState<VoiceStatus | null>(null);
  const [socketState, setSocketState] = useState<SocketState>("closed");
  const [speaking, setSpeaking] = useState(false);
  const [busy, setBusy] = useState(0);
  const infoRef = useRef<VoiceStatus | null>(null);
  infoRef.current = info;

  // ---- status ------------------------------------------------------------------------------------------

  const refresh = useCallback(async () => {
    const s = await fetchStatus();
    if (s) setInfo(s);
    return s;
  }, []);

  useEffect(() => {
    if (!poll) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    const loop = async () => {
      const s = await refresh();
      if (!alive) return;
      timer = setTimeout(loop, s?.state === "ready" ? watchMs : 2_000); // quick while starting, relaxed while healthy
    };
    void loop();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [poll, refresh, watchMs]);

  const act = useCallback(async (action: EngineAction) => {
    const s = await fetchStatus("POST", action);
    if (s) setInfo(s);
    return s;
  }, []);

  // ---- speech to text socket ---------------------------------------------------------------------------

  const ws = useRef<WebSocket | null>(null);
  const want = useRef<{ config: SttConfig; onMessage: (m: ServerMessage) => void; onGiveUp?: () => void } | null>(null);
  const attempts = useRef(0);
  /** Which socket is the current one: the handlers of an older socket (one that was replaced) do nothing. */
  const socketGen = useRef(0);
  const reconnectTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const connect = useCallback(async () => {
    const wanted = want.current;
    if (!wanted) return;
    setSocketState("connecting");
    const s = (await refresh()) ?? infoRef.current;
    if (!want.current) return;
    if (!s || s.state !== "ready" || !s.url || !s.token) {
      scheduleRetry();
      return;
    }
    const sock = new WebSocket(`${s.url.replace(/^http/, "ws")}/v1/stt?token=${encodeURIComponent(s.token)}`);
    const mine = ++socketGen.current;
    sock.binaryType = "arraybuffer";
    ws.current = sock;
    sock.onopen = () => {
      attempts.current = 0;
      sock.send(JSON.stringify({ type: "config", ...wanted.config }));
    };
    sock.onmessage = (e) => {
      if (mine !== socketGen.current || typeof e.data !== "string") return;
      const msg = JSON.parse(e.data) as ServerMessage;
      if (msg.type === "ready") setSocketState("open");
      if (msg.type === "busy") setBusy(msg.queued);
      if (msg.type === "turn.end" || msg.type === "phrase") setBusy(0);
      wanted.onMessage(msg);
    };
    sock.onclose = () => {
      if (ws.current === sock) ws.current = null;
      if (mine !== socketGen.current) return; // replaced by a newer socket: nothing to retry
      if (want.current) void refresh(); // a closed socket usually means the engine is gone: find out now, not at the next poll
      if (want.current) scheduleRetry();
      else setSocketState("closed");
    };
    sock.onerror = () => sock.close();

    function scheduleRetry() {
      setSocketState("closed");
      const delay = RECONNECT_DELAYS[attempts.current];
      if (delay === undefined || !want.current) {
        want.current?.onGiveUp?.();
        return;
      }
      attempts.current++;
      reconnectTimer.current = setTimeout(() => void connect(), delay);
    }
  }, [refresh]);

  /** Open the socket for a round and keep it open: it reconnects by itself and sends `config` again each time. */
  const open = useCallback(
    (config: SttConfig, onMessage: (m: ServerMessage) => void, onGiveUp?: () => void) => {
      want.current = { config, onMessage, onGiveUp };
      attempts.current = 0;
      // a new open replaces whatever was there: no retry still waiting, no older socket still listening
      if (reconnectTimer.current) clearTimeout(reconnectTimer.current);
      socketGen.current++;
      const old = ws.current;
      ws.current = null;
      old?.close();
      void connect();
    },
    [connect],
  );

  /** Change the turn rules (Auto or Hold) on the open socket; it is also what a reconnect will send. */
  const reconfigure = useCallback((config: SttConfig) => {
    if (want.current) want.current = { ...want.current, config };
    if (ws.current?.readyState === WebSocket.OPEN) ws.current.send(JSON.stringify({ type: "config", ...config }));
  }, []);

  const close = useCallback(() => {
    want.current = null;
    if (reconnectTimer.current) clearTimeout(reconnectTimer.current);
    ws.current?.close();
    ws.current = null;
    setSocketState("closed");
  }, []);

  const send = useCallback((m: ClientMessage) => {
    if (ws.current?.readyState === WebSocket.OPEN) ws.current.send(JSON.stringify(m));
  }, []);

  /** Microphone frames (640 bytes each). Dropped while the socket is not open: a gap is better than a delayed burst. */
  const sendAudio = useCallback((pcm: ArrayBuffer) => {
    if (ws.current?.readyState === WebSocket.OPEN) ws.current.send(pcm);
  }, []);

  // ---- the interviewer's voice -------------------------------------------------------------------------

  const audio = useRef<{ ctx: AudioContext; analyser: AnalyserNode } | null>(null);
  const playhead = useRef(0);
  const sources = useRef(new Set<AudioBufferSourceNode>());
  const generation = useRef(0);
  const chain = useRef<Promise<void>>(Promise.resolve());
  const pending = useRef(0);
  /** When each queued sentence plays, on the audio clock, so the share of the current one that was heard can be told. */
  const timeline = useRef<{ start: number; dur: number }[]>([]);

  const playback = useCallback(() => {
    if (!audio.current) {
      const ctx = new AudioContext();
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 512;
      analyser.connect(ctx.destination);
      audio.current = { ctx, analyser };
    }
    return audio.current;
  }, []);

  /** Call from a click so the browser allows sound; harmless to call again. */
  const unlockAudio = useCallback(async () => {
    const { ctx } = playback();
    if (ctx.state === "suspended") await ctx.resume();
  }, [playback]);

  const syncSpeaking = useCallback(() => {
    const now = sources.current.size > 0 || pending.current > 0;
    setSpeaking((was) => {
      if (was !== now) send({ type: "interviewer.speaking", speaking: now });
      return now;
    });
  }, [send]);

  /**
   * Speak one or two sentences. Several calls in a row play back to back, in order, while later ones are still being
   * made. Resolves true when it finished playing, false when it was cut off (barge-in) or could not be made.
   */
  const speak = useCallback(
    (text: string, o: SpeakOptions = {}): Promise<boolean> => {
      const gen = generation.current;
      const s = infoRef.current;
      pending.current++;
      syncSpeaking();
      const made: Promise<AudioBuffer | null> =
        s?.url && s.token
          ? fetch(`${s.url}/v1/tts`, {
              method: "POST",
              headers: { "X-Voice-Token": s.token, "Content-Type": "application/json" },
              body: JSON.stringify({ text, ...(o.voice ? { voice: o.voice } : {}), speed: o.speed ?? 1 }),
            })
              .then(async (r) => (r.status === 200 ? playback().ctx.decodeAudioData(await r.arrayBuffer()) : null))
              .catch(() => null)
          : Promise.resolve(null);

      return new Promise<boolean>((resolve) => {
        chain.current = chain.current.then(async () => {
          const buf = await made;
          if (gen !== generation.current || !buf) {
            pending.current--;
            syncSpeaking();
            resolve(false);
            return;
          }
          const { ctx, analyser } = playback();
          const src = ctx.createBufferSource();
          src.buffer = buf;
          src.connect(analyser);
          const at = Math.max(ctx.currentTime + 0.02, playhead.current);
          playhead.current = at + buf.duration;
          sources.current.add(src);
          const slot = { start: at, dur: buf.duration };
          timeline.current.push(slot);
          if (o.onStart) setTimeout(() => gen === generation.current && o.onStart?.(), Math.max(0, (at - ctx.currentTime) * 1000));
          src.onended = () => {
            sources.current.delete(src);
            timeline.current = timeline.current.filter((x) => x !== slot);
            pending.current--;
            syncSpeaking();
            resolve(gen === generation.current);
          };
          src.start(at);
          syncSpeaking();
        });
      });
    },
    [playback, syncSpeaking],
  );

  /** Cut the interviewer off now (barge-in, End round): stop what plays, drop what is queued, cancel synthesis. */
  const stopSpeaking = useCallback(() => {
    generation.current++;
    sources.current.forEach((s) => {
      try {
        s.stop();
      } catch {
        /* already stopped */
      }
    });
    playhead.current = 0;
    timeline.current = [];
    const s = infoRef.current;
    if (s?.url && s.token) void fetch(`${s.url}/v1/tts/cancel`, { method: "POST", headers: { "X-Voice-Token": s.token } }).catch(() => undefined);
  }, []);

  /** How much of the sentence that is playing right now has been heard (0 to 1); 0 when nothing is playing. */
  const heardFraction = useCallback(() => {
    const ctx = audio.current?.ctx;
    if (!ctx) return 0;
    const now = ctx.currentTime;
    const cur = timeline.current.find((x) => now >= x.start && now < x.start + x.dur);
    return cur ? (now - cur.start) / cur.dur : 0;
  }, []);

  /** Loudness of what is playing (0 to 1), read on demand by the orb's animation. */
  const outputLevel = useCallback(() => {
    const a = audio.current?.analyser;
    if (!a) return 0;
    const buf = new Uint8Array(a.fftSize);
    a.getByteTimeDomainData(buf);
    let sum = 0;
    for (let i = 0; i < buf.length; i++) {
      const v = (buf[i] - 128) / 128;
      sum += v * v;
    }
    return Math.min(1, Math.sqrt(sum / buf.length) * 3);
  }, []);

  useEffect(
    () => () => {
      want.current = null;
      if (reconnectTimer.current) clearTimeout(reconnectTimer.current);
      ws.current?.close();
      generation.current++;
      sources.current.forEach((s) => {
        try {
          s.stop();
        } catch {
          /* already stopped */
        }
      });
      void audio.current?.ctx.close().catch(() => undefined);
    },
    [],
  );

  return {
    info,
    ready: info?.state === "ready",
    refresh,
    setup: () => act("setup"),
    start: () => act("start"),
    stop: () => act("stop"),
    restart: () => act("restart"),
    socketState,
    busy,
    open,
    reconfigure,
    close,
    send,
    sendAudio,
    speaking,
    speak,
    stopSpeaking,
    heardFraction,
    unlockAudio,
    outputLevel,
  };
}
