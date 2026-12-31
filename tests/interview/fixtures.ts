// Small builders shared by the interview tests. Not a test file (the runner only picks *.test.ts).
import {
  DEFAULT_SETTINGS,
  DEFAULT_TIME_BOX,
  LOOP_SCHEMA_VERSION,
  type Loop,
  type Round,
  type RoundType,
  type Turn,
  type Workspace,
} from "../../lib/interview/interviewTypes";

export const NOW = "2026-12-14T10:00:00.000Z";

export function makeWorkspace(type: RoundType): Workspace {
  const kind = type === "dsa" ? "code" : type === "lld" ? "text" : type === "hld" ? "canvas" : "none";
  return { kind, language: type === "dsa" ? "java" : null, content: "", snapshots: [] };
}

export function makeRound(i: number, type: RoundType = "dsa", over: Partial<Round> = {}): Round {
  return {
    i,
    type,
    status: "pending",
    topic: { kind: "free", ref: null, title: `Topic ${i}`, hints: [] },
    timeBoxMin: DEFAULT_TIME_BOX[type],
    elapsedSec: 0,
    startedAt: null,
    endedAt: null,
    brief: `hidden notes ${i}`,
    workspace: makeWorkspace(type),
    turns: [],
    hintsUsed: 0,
    metrics: null,
    affect: [],
    score: null,
    analysis: "none",
    ...over,
  };
}

export function makeLoop(rounds: Round[], over: Partial<Loop> = {}): Loop {
  return {
    v: LOOP_SCHEMA_VERSION,
    n: 1,
    status: "draft",
    preset: "custom",
    createdAt: NOW,
    startedAt: null,
    finishedAt: null,
    settings: { ...DEFAULT_SETTINGS },
    engine: { stt: "small.en", tts: "kokoro", brain: "sonnet" },
    rounds,
    currentRound: 0,
    report: null,
    ...over,
  };
}

export function turn(k: number, who: Turn["who"], t0: number, t1: number, text = "text", over: Partial<Turn> = {}): Turn {
  return { k, who, t0, t1, text, source: "voice", ...over };
}
