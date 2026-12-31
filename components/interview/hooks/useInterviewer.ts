"use client";

// The live room's glue. It runs the pure state machine (lib/interview/interviewLive.ts) and carries out what it asks for:
//   - the speech engine's messages (speech.start, phrase, silence, turn.end) become events of the machine,
//   - "ask" and "submit" open the turn stream (POST /api/interview/{n}/turn) and speak each sentence as it arrives,
//   - "cut" stops the voice and the stream (barge-in, Hint, Pause), "confirm" tells the server what was really heard.
// Every async piece checks the reply id it was started with, so a cut reply can never speak or write again.

import { useCallback, useEffect, useRef, useState } from "react";
import { cleanMark, type WordMark } from "@/lib/english/englishWords";
import { initialLive, reduce, type AskEvent, type LiveEffect, type LiveEvent, type LiveState } from "@/lib/interview/interviewLive";
import type { LoopSettings, TurnMode, Word } from "@/lib/interview/interviewTypes";
import type { ServerMessage, SttConfig } from "@/lib/interview/interviewVoice";
import type { TranscriptLine } from "../TranscriptDrawer";
import type { useVoiceEngine } from "./useVoiceEngine";

type Voice = ReturnType<typeof useVoiceEngine>;

/** My turn as the server takes it (contracts/interview-api.md). Times are ms on the round clock. */
type MeBody = { text: string; source: "voice" | "typed"; t0: number; t1: number; words?: Word[]; audio?: string; bargeIn: boolean };
type Request = { me: MeBody | null; event: AskEvent | null };

const MS_PER_WORD = 280; // how long a sentence is shown when its voice could not be made

export type InterviewerOptions = {
  n: number;
  /** Index of the round being played. */
  round: number;
  settings: LoopSettings;
  voice: Voice;
  /** Milliseconds on the round clock (stopped while paused). */
  nowMs: () => number;
  /** Words Whisper should expect: the problem name, topic titles, a small glossary. */
  hints: string[];
  initialLines: TranscriptLine[];
  initialHints: number;
  /** Saves the editor and tells whether it changed since the last time the interviewer was told. */
  beforeTurn: () => Promise<boolean>;
  /** The interviewer wrapped up (or time ran out and it said so): the room ends the round. */
  onEndRound: (reason: "done" | "timeout") => void;
  /** Where the turn and confirm routes are. The interview's own by default; English practice has its own. */
  base?: string;
  /** A word the partner taught: called when the sentence that says it begins to play (English practice). */
  onWord?: (word: WordMark) => void;
};

function parseEvent(raw: string): { event: string; data: unknown } | null {
  let event = "message";
  const data: string[] = [];
  for (const line of raw.split("\n")) {
    if (line.startsWith("event:")) event = line.slice(6).trim();
    else if (line.startsWith("data:")) data.push(line.slice(5).trimStart());
  }
  if (!data.length) return null;
  try {
    return { event, data: JSON.parse(data.join("\n")) };
  } catch {
    return null;
  }
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
const wordCount = (s: string) => s.trim().split(/\s+/).filter(Boolean).length;

export function useInterviewer(o: InterviewerOptions) {
  const opts = useRef(o);
  opts.current = o;

  const stateRef = useRef<LiveState>(initialLive({ patienceMs: o.settings.endSilenceMs }));
  const [live, setLive] = useState<LiveState>(stateRef.current);
  const [lines, setLines] = useState<TranscriptLine[]>(o.initialLines);
  const [turnMode, setTurnModeState] = useState<TurnMode>(o.settings.turnMode);
  const [holding, setHolding] = useState(false);
  const [hintsUsed, setHintsUsed] = useState(o.initialHints);
  const [sttError, setSttError] = useState<string | null>(null);

  const begun = useRef(false);
  const paused = useRef(false);
  const modeRef = useRef<TurnMode>(o.settings.turnMode);
  const holdingRef = useRef(false);
  const pttTurn = useRef(0);
  /** Round-clock time of the speech engine's stream time 0 (set when it says ready). */
  const streamOffset = useRef(0);
  const pending = useRef<MeBody | null>(null);
  const lastRequest = useRef<Request | null>(null);
  const lastAsk = useRef<AskEvent | null>(null);
  const replyId = useRef(0);
  const endFor = useRef(-1);
  const abort = useRef<AbortController | null>(null);
  const pendingConfirm = useRef<Promise<void>>(Promise.resolve());
  /** The words shown while a reply was heard, by the turn that said them: they go to the server with its confirmation. */
  const heardWords = useRef(new Map<number, WordMark[]>());
  const lastActivity = useRef(-Infinity);
  /** A sentence whose voice could not be made is "said" by the clock: when it began and how long it is shown. */
  const silent = useRef<{ id: number; start: number; ms: number } | null>(null);
  const fx = useRef<{ dispatch: (ev: LiveEvent) => void; onMessage: (m: ServerMessage) => void }>(null!);

  const now = () => opts.current.nowMs();

  // ---- the machine ---------------------------------------------------------------------------------------

  function dispatch(ev: LiveEvent) {
    const step = reduce(stateRef.current, ev);
    stateRef.current = step.state;
    setLive(step.state);
    for (const effect of step.effects) run(effect);
  }

  function run(effect: LiveEffect) {
    switch (effect.type) {
      case "ask": {
        lastAsk.current = effect.event;
        if (effect.event === "hint") setHintsUsed((h) => h + 1);
        void send({ me: null, event: effect.event });
        return;
      }
      case "submit": {
        const mine = pending.current;
        pending.current = null;
        if (!mine) {
          dispatch({ type: "listen", at: now() });
          return;
        }
        setLines((l) => [...l, { who: "me", text: mine.text }]);
        lastAsk.current = null;
        void send({ me: { ...mine, bargeIn: mine.bargeIn || effect.bargeIn }, event: null });
        return;
      }
      case "cut":
        replyId.current++;
        abort.current?.abort();
        opts.current.voice.stopSpeaking();
        return;
      case "confirm":
        confirm(effect);
        return;
    }
  }

  function confirm(e: Extract<LiveEffect, { type: "confirm" }>) {
    if (e.turn === null) return;
    const id = replyId.current;
    const { n, round, onEndRound, base = `/api/interview/${n}` } = opts.current;
    setLines((l) => [...l, { who: "interviewer", text: e.spoken }]);
    const words = heardWords.current.get(e.turn) ?? [];
    heardWords.current.delete(e.turn);
    const body = JSON.stringify({ round, turn: e.turn, spoken: e.spoken, t0: Math.round(e.t0), t1: Math.round(e.t1), bargeIn: e.bargeIn, ...(words.length ? { words } : {}) });
    const post = async () => {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const res = await fetch(`${base}/turn/confirm`, { method: "POST", headers: { "Content-Type": "application/json" }, body });
          if (res.ok || res.status < 500) return;
        } catch {
          /* try once more */
        }
        await sleep(800);
      }
    };
    // my next turn waits for this, so the interviewer's words are numbered before mine
    pendingConfirm.current = post().then(() => {
      if (endFor.current === id) {
        endFor.current = -1;
        onEndRound(lastAsk.current === "end-time" ? "timeout" : "done");
      }
    });
  }

  // ---- one request to the interviewer ----------------------------------------------------------------------

  async function send(req: Request) {
    lastRequest.current = req;
    const id = ++replyId.current;
    abort.current?.abort();
    const ac = new AbortController();
    abort.current = ac;
    const stale = () => id !== replyId.current;

    await pendingConfirm.current;
    if (stale()) return;
    const changed = await opts.current.beforeTurn().catch(() => false);
    if (stale()) return;

    const { n, round, settings, voice, base = `/api/interview/${n}` } = opts.current;
    const failed = (message: string) => {
      if (stale()) return;
      dispatch({ type: "reply.error", message, at: now() });
      if (lastAsk.current === "end-time" && !req.me) opts.current.onEndRound("timeout"); // time is up whatever happens
    };

    let res: Response;
    try {
      res = await fetch(`${base}/turn`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ round, me: req.me, event: req.event, workspaceChanged: changed, elapsedSec: Math.round(now() / 1000) }),
        signal: ac.signal,
      });
    } catch {
      failed("The interviewer could not be reached. Check that the app is still running, then try again.");
      return;
    }
    if (stale()) return;
    if (!res.ok || !res.body) {
      const body = (await res.json().catch(() => null)) as { error?: string } | null;
      failed(body?.error ?? "The interviewer could not answer.");
      return;
    }

    // sentences are spoken as they arrive, in order; `played` and `play.start` are told to the machine one after the other
    const seq = { count: 0, played: 0, started: new Set<number>(), chain: Promise.resolve() };
    // a word the partner taught is shown when the sentence that says it begins, and kept (with the reply) once it is heard
    let turnK: number | null = null;
    const begun = new Set<number>();
    const waiting = new Map<number, WordMark[]>();
    const reveal = (w: WordMark) => {
      if (turnK !== null) heardWords.current.set(turnK, [...(heardWords.current.get(turnK) ?? []), w]);
      opts.current.onWord?.(w);
    };
    const startSentence = (i: number) => {
      if (stale() || seq.played !== i) return;
      dispatch({ type: "play.start", at: now() });
      begun.add(i);
      for (const w of waiting.get(i) ?? []) reveal(w);
      waiting.delete(i);
    };
    const speakSentence = (text: string) => {
      const i = seq.count++;
      const spoken = voice.speak(text, {
        voice: settings.voiceId,
        speed: settings.speechRate,
        onStart: () => {
          seq.started.add(i);
          startSentence(i);
        },
      });
      seq.chain = seq.chain.then(async () => {
        const ok = await spoken;
        if (stale()) return;
        if (!ok) {
          // the voice could not be made: the words stay on screen for about as long as they take to say
          if (!seq.started.has(i)) {
            seq.started.add(i);
            startSentence(i);
          }
          const slot = { id, start: performance.now(), ms: wordCount(text) * MS_PER_WORD };
          silent.current = slot;
          await sleep(slot.ms);
          if (silent.current === slot) silent.current = null;
          if (stale()) return;
        }
        seq.played = i + 1;
        dispatch({ type: "played", at: now() });
        if (seq.started.has(i + 1)) startSentence(i + 1);
      });
    };

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    let finished = false;
    try {
      while (!finished) {
        const { value, done } = await reader.read();
        if (done) break;
        if (stale()) {
          void reader.cancel();
          return;
        }
        buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, "\n");
        let cut: number;
        while ((cut = buffer.indexOf("\n\n")) >= 0) {
          const ev = parseEvent(buffer.slice(0, cut));
          buffer = buffer.slice(cut + 2);
          if (!ev || stale()) continue;
          const data = ev.data as Record<string, unknown>;
          if (ev.event === "turn" && typeof data.turn === "number") {
            turnK = data.turn;
            dispatch({ type: "reply.open", turn: data.turn });
          } else if (ev.event === "word") {
            const mark = cleanMark(data);
            const after = typeof data.after === "number" && data.after >= 0 ? data.after : 0;
            if (mark) {
              if (begun.has(after)) reveal(mark);
              else waiting.set(after, [...(waiting.get(after) ?? []), mark]);
            }
          } else if (ev.event === "sentence" && typeof data.text === "string") {
            dispatch({ type: "sentence", text: data.text });
            speakSentence(data.text);
          } else if (ev.event === "control" && data.endRound === true) endFor.current = id;
          else if (ev.event === "done") {
            finished = true;
            dispatch({ type: "reply.done", at: now() });
            if (endFor.current === id && seq.count === 0) {
              endFor.current = -1;
              opts.current.onEndRound(lastAsk.current === "end-time" ? "timeout" : "done"); // nothing to say, nothing to confirm
            }
          } else if (ev.event === "error") {
            finished = true;
            failed(typeof data.message === "string" ? data.message : "The interviewer could not answer.");
          }
        }
      }
    } catch {
      if (!finished) failed("The connection to the interviewer was lost.");
      return;
    }
    if (!finished) failed("The connection to the interviewer was lost.");
  }

  // ---- messages of the speech engine ---------------------------------------------------------------------------

  function onMessage(m: ServerMessage) {
    const { voice } = opts.current;
    switch (m.type) {
      case "ready":
        streamOffset.current = now();
        setSttError(null);
        return;
      case "speech.start":
        dispatch({ type: "speech.start", at: now(), fraction: voice.heardFraction() });
        return;
      case "phrase":
        dispatch({ type: "phrase", text: m.text, at: now() });
        return;
      case "silence":
        dispatch({ type: "silence", ms: m.ms });
        return;
      case "turn.end": {
        if (!m.text.trim()) {
          dispatch({ type: "turn.drop" });
          return;
        }
        const t0 = streamOffset.current + m.t0;
        pending.current = {
          text: m.text.trim(),
          source: "voice",
          t0,
          t1: streamOffset.current + m.t1,
          words: m.words.map((w) => ({ ...w, s: Math.round(t0 + w.s), e: Math.round(t0 + w.e) })),
          ...(m.audio ? { audio: m.audio } : {}),
          bargeIn: false,
        };
        dispatch({ type: "turn.end", at: now() });
        if (stateRef.current.mode !== "thinking") pending.current = null; // the machine did not take it (paused, say)
        return;
      }
      case "error":
        setSttError(m.message);
        return;
      default:
        return;
    }
  }

  fx.current = { dispatch, onMessage };

  // ---- the page's controls -------------------------------------------------------------------------------------

  const sttConfig = (mode: TurnMode): SttConfig => ({
    loop: opts.current.n,
    round: opts.current.round,
    sampleRate: 16000,
    mode,
    endSilenceMs: opts.current.settings.endSilenceMs,
    hints: opts.current.hints,
    saveAudio: opts.current.settings.audioRetention !== "never",
  });

  /** Open the speech engine and start the round (`resume`: it was already under way, so wait for me instead of opening). */
  const begin = useCallback((resume: boolean) => {
    if (begun.current) return;
    begun.current = true;
    paused.current = false;
    setSttError(null);
    opts.current.voice.open(
      sttConfig(modeRef.current),
      (m) => fx.current.onMessage(m),
      () => setSttError("The speech engine is not answering. Press Retry, or type your answers."),
    );
    fx.current.dispatch(resume ? { type: "listen", at: now() } : { type: "round.start", at: now() });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Try the speech engine again after it gave up. */
  const reconnect = useCallback(() => {
    setSttError(null);
    opts.current.voice.open(
      sttConfig(modeRef.current),
      (m) => fx.current.onMessage(m),
      () => setSttError("The speech engine is not answering. Press Retry, or type your answers."),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pause = useCallback(() => {
    if (paused.current) return;
    paused.current = true;
    holdingRef.current = false;
    setHolding(false);
    opts.current.voice.send({ type: "turn.cancel" });
    fx.current.dispatch({ type: "pause", at: now(), fraction: opts.current.voice.heardFraction() });
  }, []);

  const resume = useCallback(() => {
    if (!paused.current) return;
    paused.current = false;
    fx.current.dispatch({ type: "resume", at: now() });
  }, []);

  /** Stop everything (End round, leaving the page): the voice, the stream, the speech engine. */
  const halt = useCallback(() => {
    replyId.current++;
    endFor.current = -1;
    abort.current?.abort();
    opts.current.voice.stopSpeaking();
    opts.current.voice.close();
    begun.current = false;
  }, []);

  const request = useCallback((kind: "hint" | "repeat" | "think" | "end-time") => {
    fx.current.dispatch({ type: "request", kind, at: now(), fraction: opts.current.voice.heardFraction() });
  }, []);

  /** A turn I typed instead of saying: it goes through the machine like a spoken one (and cuts the interviewer off the same way). */
  const typeTurn = useCallback((text: string) => {
    const t = text.trim();
    if (!t) return;
    const at = Math.round(now());
    pending.current = { text: t, source: "typed", t0: at, t1: at, bargeIn: false };
    fx.current.dispatch({ type: "speech.start", at, fraction: opts.current.voice.heardFraction() });
    fx.current.dispatch({ type: "phrase", text: t, at });
    fx.current.dispatch({ type: "turn.end", at });
    if (stateRef.current.mode !== "thinking") pending.current = null;
  }, []);

  /** Typing in the editor counts as being busy, so the interviewer does not nudge. */
  const noteActivity = useCallback(() => {
    if (stateRef.current.mode === "idle") return;
    const at = now();
    if (at - lastActivity.current < 1500) return; // a keystroke is not worth a re-render of the room
    lastActivity.current = at;
    fx.current.dispatch({ type: "activity", at });
  }, []);

  /** How much of the sentence being said has been heard (0 to 1): from the audio, or from the clock when its voice could not be made. */
  const progress = useCallback(() => {
    const s = silent.current;
    return s && s.id === replyId.current ? Math.min(1, (performance.now() - s.start) / s.ms) : opts.current.voice.heardFraction(); // a slot of a cut reply is ignored
  }, []);

  /** Resolves when everything the interviewer said that was heard has been written down (before End round). */
  const settled = useCallback(() => pendingConfirm.current, []);

  /** Send the last request again after an error (the server took my turn back, so nothing is doubled). */
  const retry = useCallback(() => {
    const last = lastRequest.current;
    if (!last) {
      fx.current.dispatch({ type: "listen", at: now() });
      return;
    }
    if (last.me) {
      const at = now();
      pending.current = last.me;
      fx.current.dispatch({ type: "speech.start", at });
      fx.current.dispatch({ type: "phrase", text: last.me.text, at });
      fx.current.dispatch({ type: "turn.end", at });
      if (stateRef.current.mode !== "thinking") pending.current = null;
    } else if (last.event === "hint" || last.event === "repeat" || last.event === "think" || last.event === "end-time") {
      fx.current.dispatch({ type: "request", kind: last.event, at: now() });
    } else {
      fx.current.dispatch({ type: "listen", at: now() });
    }
  }, []);

  const setTurnMode = useCallback((mode: TurnMode) => {
    modeRef.current = mode;
    setTurnModeState(mode);
    holdingRef.current = false;
    setHolding(false);
    if (begun.current) opts.current.voice.reconfigure(sttConfig(mode));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Hold-to-talk: press opens my turn, release closes it. Only in Hold mode. */
  const hold = useCallback((down: boolean) => {
    if (modeRef.current !== "ptt" || paused.current || !begun.current) return;
    if (down && !holdingRef.current) {
      holdingRef.current = true;
      setHolding(true);
      opts.current.voice.send({ type: "turn.begin", turn: pttTurn.current++ });
    } else if (!down && holdingRef.current) {
      holdingRef.current = false;
      setHolding(false);
      opts.current.voice.send({ type: "turn.end" });
    }
  }, []);

  /** Microphone frames go to the speech engine, except while paused. */
  const onFrame = useCallback((pcm: ArrayBuffer) => {
    if (!begun.current || paused.current) return;
    opts.current.voice.sendAudio(pcm);
  }, []);

  // ---- clock and clean-up --------------------------------------------------------------------------------------

  useEffect(() => {
    const id = window.setInterval(() => {
      if (begun.current && !paused.current) fx.current.dispatch({ type: "tick", at: now() });
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    fx.current.dispatch({ type: "patience", ms: o.settings.endSilenceMs });
  }, [o.settings.endSilenceMs]);

  useEffect(
    () => () => {
      replyId.current++;
      abort.current?.abort();
    },
    [],
  );

  return {
    live,
    lines,
    turnMode,
    holding,
    hintsUsed,
    sttError,
    begin,
    reconnect,
    pause,
    resume,
    halt,
    request,
    typeTurn,
    noteActivity,
    progress,
    settled,
    retry,
    setTurnMode,
    hold,
    onFrame,
  };
}
