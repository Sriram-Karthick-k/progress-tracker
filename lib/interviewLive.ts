// The live room as a small state machine: who is talking, what the captions show, when the interviewer
// may nudge, and what has to happen next (ask Claude, send my turn, cut the audio, confirm what I heard).
//
// Pure on purpose. The hooks feed it events (microphone, speech engine, the reply stream, the speaker, the
// clock) and carry out the effects it returns, so every rule here is testable without a browser.
// Every time is `at`: milliseconds from the start of the round, with the clock stopped while paused.

export const NUDGE_AFTER_MS = 8000; // a silence this long lets the interviewer say one gentle nudge
export const THINK_QUIET_MS = 90_000; // "I need a minute" keeps the nudges away this long

export type LiveMode = "idle" | "listening" | "thinking" | "speaking";
/** What the server is told when there is no finished turn of mine to send (contracts/interview-api.md). */
export type AskEvent = "start" | "hint" | "repeat" | "think" | "end-time" | "nudge";

export interface Reply {
  /** Index the interviewer's turn will have in the round (from the stream), null until known. */
  turn: number | null;
  sentences: string[];
  /** How many sentences have been heard to the end. */
  played: number;
  /** A sentence is audible right now (it is `sentences[played]`). */
  playing: boolean;
  /** The stream has ended; no more sentences are coming. */
  done: boolean;
  /** When the first sentence became audible. */
  t0: number | null;
}

export interface LiveState {
  mode: LiveMode;
  paused: boolean;
  reply: Reply | null;
  /**
   * `interviewer`: everything said in the latest reply so far (every sentence that has begun, whole), kept after it ends
   * and cut back to the words really heard when it is interrupted. `interviewerText` gives the live version of it.
   */
  captions: { interviewer: string; me: string };
  /** `speaking`: my turn is open (from the first sound until it ends). `bargeIn`: it began over the interviewer. */
  me: { speaking: boolean; bargeIn: boolean };
  /** Silence inside my open turn, for the still-listening ring. */
  silenceMs: number;
  patienceMs: number;
  /** The last moment either of us said or did something (typing in the editor counts). */
  activityAt: number;
  /** A nudge has already been sent for the current silence. */
  nudged: boolean;
  /** No nudges before this time ("I need a minute"). */
  quietUntil: number;
  /** A request that came while the interviewer was busy and waits for it to finish (the clock hitting zero). */
  queued: AskEvent | null;
  error: string | null;
}

export type LiveEvent =
  | { type: "round.start"; at: number }
  /** The round was already under way (the page was reloaded): start listening without asking the interviewer for anything. */
  | { type: "listen"; at: number }
  | { type: "request"; kind: Exclude<AskEvent, "start" | "nudge">; at: number; fraction?: number }
  | { type: "reply.open"; turn: number }
  | { type: "sentence"; text: string }
  | { type: "play.start"; at: number }
  | { type: "played"; at: number }
  | { type: "reply.done"; at: number }
  | { type: "reply.error"; message: string; at: number }
  /** I began to speak. `fraction` is how much of the sentence being played had been heard (0 to 1). */
  | { type: "speech.start"; at: number; fraction?: number }
  | { type: "phrase"; text: string; at: number }
  | { type: "silence"; ms: number }
  | { type: "turn.end"; at: number }
  /** The turn had nothing in it (noise): forget it. */
  | { type: "turn.drop" }
  /** I did something other than talk, such as typing in the editor. */
  | { type: "activity"; at: number }
  | { type: "tick"; at: number }
  | { type: "pause"; at: number; fraction?: number }
  | { type: "resume"; at: number }
  | { type: "patience"; ms: number };

export type LiveEffect =
  | { type: "ask"; event: AskEvent }
  | { type: "submit"; bargeIn: boolean }
  | { type: "cut" }
  | { type: "confirm"; turn: number | null; spoken: string; t0: number; t1: number; bargeIn: boolean };

export interface Step {
  state: LiveState;
  effects: LiveEffect[];
}

export function initialLive(opts: { patienceMs: number }): LiveState {
  return {
    mode: "idle",
    paused: false,
    reply: null,
    captions: { interviewer: "", me: "" },
    me: { speaking: false, bargeIn: false },
    silenceMs: 0,
    patienceMs: opts.patienceMs,
    activityAt: 0,
    nudged: false,
    quietUntil: 0,
    queued: null,
    error: null,
  };
}

/** The first words of `sentence` that fit the share of it that was heard; whole words only. */
export function spokenPart(sentence: string, fraction: number): string {
  const f = Math.min(1, Math.max(0, fraction));
  if (f >= 1) return sentence;
  const words = sentence.trim().split(/\s+/).filter(Boolean);
  return words.slice(0, Math.floor(words.length * f)).join(" ");
}

/** How full the still-listening ring is: 0 when I am not mid-turn, 1 when the patience has run out. */
export function ringFraction(s: LiveState): number {
  if (s.mode !== "listening" || !s.me.speaking || s.patienceMs <= 0) return 0;
  return Math.min(1, Math.max(0, s.silenceMs / s.patienceMs));
}

const busy = (s: LiveState) => s.mode === "thinking" || s.mode === "speaking";
const noEffects = (state: LiveState): Step => ({ state, effects: [] });

/** What the interviewer got to say before being stopped: the sentences heard to the end, plus part of the current one. */
function heard(r: Reply, fraction: number | undefined): string {
  const parts = r.sentences.slice(0, r.played);
  if (r.playing && fraction !== undefined) {
    const part = spokenPart(r.sentences[r.played] ?? "", fraction);
    if (part) parts.push(part);
  }
  return parts.join(" ");
}

/**
 * What the interviewer has said so far, as it is being said: the sentences heard to the end plus the words of the one
 * playing that the voice has reached (`fraction`: 0 to 1 of that sentence). Between sentences, and once the reply is over
 * or was cut, it is `captions.interviewer`. The room asks again as the voice moves, so the words follow it.
 */
export function interviewerText(s: LiveState, fraction: number): string {
  const r = s.reply;
  return r && r.playing ? heard(r, fraction) : s.captions.interviewer;
}

/** The interviewer's reply is being heard right now, so its words are not in the transcript yet. */
export const replyInProgress = (s: LiveState): boolean => !!s.reply && s.reply.t0 !== null;

/** The caption once the interviewer is cut: the words that were really heard, the same words `confirm` records. */
function captionAfterCut(s: LiveState, fraction: number | undefined): string {
  const r = s.reply;
  return busy(s) && r && r.t0 !== null ? heard(r, fraction) : s.captions.interviewer;
}

/** Stop the interviewer: cut the audio and the stream, and keep whatever words were really heard. */
function cutEffects(s: LiveState, at: number, fraction: number | undefined, bargeIn: boolean): LiveEffect[] {
  if (!busy(s)) return [];
  const effects: LiveEffect[] = [{ type: "cut" }];
  const r = s.reply;
  if (r && r.t0 !== null) {
    const spoken = heard(r, fraction);
    if (spoken) effects.push({ type: "confirm", turn: r.turn, spoken, t0: r.t0, t1: at, bargeIn });
  }
  return effects;
}

/** The interviewer has said everything: confirm it, and hand the room back to me (or send what was waiting). */
function finish(s: LiveState, r: Reply, at: number): Step {
  const effects: LiveEffect[] = [];
  if (r.t0 !== null && r.played > 0) effects.push({ type: "confirm", turn: r.turn, spoken: r.sentences.join(" "), t0: r.t0, t1: at, bargeIn: false });
  const base: LiveState = { ...s, reply: null, activityAt: at, nudged: false, silenceMs: 0 };
  if (s.queued) return { state: { ...base, mode: "thinking", queued: null }, effects: [...effects, { type: "ask", event: s.queued }] };
  return { state: { ...base, mode: "listening" }, effects };
}

export function reduce(s: LiveState, ev: LiveEvent): Step {
  switch (ev.type) {
    case "round.start":
      return { state: { ...s, mode: "thinking", paused: false, activityAt: ev.at, error: null }, effects: [{ type: "ask", event: "start" }] };

    case "listen":
      return noEffects({ ...s, mode: "listening", paused: false, activityAt: ev.at, nudged: false, error: null });

    case "request": {
      if (s.paused || s.mode === "idle") return noEffects(s);
      if (ev.kind === "end-time" && busy(s)) return noEffects({ ...s, queued: "end-time" }); // let the interviewer finish the sentence first
      const effects = [...cutEffects(s, ev.at, ev.fraction, false), { type: "ask", event: ev.kind } as LiveEffect];
      const quietUntil = ev.kind === "think" ? ev.at + THINK_QUIET_MS : s.quietUntil;
      return {
        state: { ...s, mode: "thinking", reply: null, captions: { ...s.captions, interviewer: captionAfterCut(s, ev.fraction) }, quietUntil, activityAt: ev.at, nudged: false, me: { speaking: false, bargeIn: false }, silenceMs: 0, error: null },
        effects,
      };
    }

    case "reply.open":
      if (s.mode !== "thinking" && s.mode !== "speaking") return noEffects(s);
      return noEffects({ ...s, reply: { turn: ev.turn, sentences: [], played: 0, playing: false, done: false, t0: null } });

    case "sentence":
      if (!s.reply) return noEffects(s);
      return noEffects({ ...s, reply: { ...s.reply, sentences: [...s.reply.sentences, ev.text] } });

    case "play.start": {
      const r = s.reply;
      if (!r || r.played >= r.sentences.length) return noEffects(s);
      return noEffects({
        ...s,
        mode: "speaking",
        reply: { ...r, playing: true, t0: r.t0 ?? ev.at },
        captions: { interviewer: r.sentences.slice(0, r.played + 1).join(" "), me: r.t0 === null ? "" : s.captions.me },
        me: { speaking: false, bargeIn: false },
      });
    }

    case "played": {
      const r = s.reply;
      if (!r) return noEffects(s);
      const next: Reply = { ...r, played: r.played + 1, playing: false };
      if (next.done && next.played >= next.sentences.length) return finish(s, next, ev.at);
      return noEffects({ ...s, reply: next });
    }

    case "reply.done": {
      const r = s.reply;
      if (!r) return noEffects(s);
      const next: Reply = { ...r, done: true };
      if (next.sentences.length === 0 || (!next.playing && next.played >= next.sentences.length)) return finish(s, next, ev.at);
      return noEffects({ ...s, reply: next });
    }

    case "reply.error": {
      const effects = busy(s) ? cutEffects(s, ev.at, undefined, false) : [];
      const failed: LiveState = { ...s, mode: "listening", reply: null, captions: { ...s.captions, interviewer: captionAfterCut(s, undefined) }, queued: null, error: ev.message, activityAt: ev.at, nudged: false };
      return { state: failed, effects };
    }

    case "speech.start": {
      if (s.paused || s.mode === "idle") return noEffects(s);
      const bargeIn = s.mode === "speaking";
      const effects = bargeIn ? cutEffects(s, ev.at, ev.fraction, true) : s.mode === "thinking" ? [{ type: "cut" } as LiveEffect] : [];
      const fresh = !s.me.speaking;
      return {
        state: {
          ...s,
          mode: "listening",
          reply: null,
          me: { speaking: true, bargeIn: s.me.bargeIn || bargeIn },
          captions: { interviewer: captionAfterCut(s, ev.fraction), me: fresh ? "" : s.captions.me },
          silenceMs: 0,
          activityAt: ev.at,
          nudged: false,
          error: null,
        },
        effects,
      };
    }

    case "phrase": {
      if (s.mode !== "listening") return noEffects(s);
      const text = s.me.speaking && s.captions.me ? `${s.captions.me} ${ev.text}` : ev.text;
      return noEffects({ ...s, me: { ...s.me, speaking: true }, captions: { ...s.captions, me: text }, silenceMs: 0, activityAt: ev.at, nudged: false });
    }

    case "silence":
      if (s.mode !== "listening" || !s.me.speaking) return noEffects(s);
      return noEffects({ ...s, silenceMs: ev.ms });

    case "turn.end": {
      if (s.mode !== "listening" || !s.me.speaking) return noEffects(s);
      return {
        state: { ...s, mode: "thinking", me: { speaking: false, bargeIn: false }, silenceMs: 0, activityAt: ev.at, nudged: false },
        effects: [{ type: "submit", bargeIn: s.me.bargeIn }],
      };
    }

    case "turn.drop":
      return noEffects({ ...s, me: { speaking: false, bargeIn: false }, silenceMs: 0 });

    case "activity":
      return noEffects({ ...s, activityAt: ev.at, nudged: false });

    case "tick": {
      const due = s.mode === "listening" && !s.paused && !s.me.speaking && !s.nudged && ev.at >= s.quietUntil && ev.at - s.activityAt >= NUDGE_AFTER_MS;
      if (!due) return noEffects(s);
      return { state: { ...s, mode: "thinking", nudged: true }, effects: [{ type: "ask", event: "nudge" }] };
    }

    case "pause": {
      if (s.paused) return noEffects(s);
      return {
        state: { ...s, mode: "idle", paused: true, reply: null, captions: { ...s.captions, interviewer: captionAfterCut(s, ev.fraction) }, queued: null, me: { speaking: false, bargeIn: false }, silenceMs: 0 },
        effects: cutEffects(s, ev.at, ev.fraction, false),
      };
    }

    case "resume":
      if (!s.paused) return noEffects(s);
      return noEffects({ ...s, mode: "listening", paused: false, activityAt: ev.at, nudged: false, error: null });

    case "patience":
      return noEffects({ ...s, patienceMs: ev.ms });
  }
}
