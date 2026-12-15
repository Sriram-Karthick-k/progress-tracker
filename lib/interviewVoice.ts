// Messages of the voice service WebSocket (specs/001-interview-module/contracts/voice-service.md), as types.
// Client-safe: no imports other than types.

import type { Word } from "./interviewTypes";

export type SttConfig = {
  loop: number;
  round: number;
  sampleRate: 16000;
  mode: "auto" | "ptt";
  endSilenceMs: number;
  /** Words Whisper should expect in this round: the problem name, topic titles, a small glossary. */
  hints: string[];
  /** False when audio retention is "never": the service then keeps no recording. */
  saveAudio: boolean;
};

export type TurnEndReason = "silence" | "ptt" | "button" | "timeout";

export type ServerMessage =
  | { type: "ready"; model: string; sampleRate: number }
  | { type: "level"; rms: number; speaking: boolean }
  | { type: "speech.start"; turn: number; t: number }
  | { type: "phrase"; turn: number; id: number; text: string; t0: number; t1: number; words: Word[]; final: true }
  | { type: "silence"; turn: number; ms: number }
  | { type: "turn.end"; turn: number; text: string; words: Word[]; t0: number; t1: number; durationMs: number; audio: string | null; decodeMs: number; reason: TurnEndReason }
  | { type: "bargein"; turn: number; t: number }
  | { type: "busy"; queued: number }
  | { type: "error"; code: string; message: string; turn?: number }
  | { type: "pong" };

export type ClientMessage =
  | ({ type: "config" } & SttConfig)
  | { type: "turn.begin"; turn: number }
  | { type: "turn.end" }
  | { type: "turn.cancel" }
  | { type: "echo.floor"; rms: number }
  | { type: "interviewer.speaking"; speaking: boolean }
  | { type: "ping" };

export type SocketState = "closed" | "connecting" | "open";
