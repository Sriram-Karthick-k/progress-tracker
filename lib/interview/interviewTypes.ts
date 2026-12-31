// Types, enums, ranges and constants of the voice Interview module (specs/001-interview-module/data-model.md).
// No Node imports on purpose: client components import this file too. File IO lives in lib/interview/interview.ts.
import type { SetupStep } from "../voice/voiceSetupParse";

import type { Ceiling } from "../practice/practiceParse";

export type { Ceiling };

// ---------------------------------------------------------------------------------------------------------
// Enums (each list doubles as the runtime check, so the type and the validation cannot drift apart)

export const LOOP_STATUSES = ["draft", "ready", "live", "paused", "analyzing", "done", "abandoned"] as const;
export type LoopStatus = (typeof LOOP_STATUSES)[number];

export const PRESETS = ["auto", "full", "dsa", "design", "custom"] as const;
export type Preset = (typeof PRESETS)[number];

export const ROUND_TYPES = ["dsa", "lld", "hld", "final"] as const;
export type RoundType = (typeof ROUND_TYPES)[number];

export const ROUND_STATUSES = ["pending", "live", "break", "done", "skipped"] as const;
export type RoundStatus = (typeof ROUND_STATUSES)[number];

export const ANALYSIS_STATES = ["none", "running", "done", "failed"] as const;
export type AnalysisState = (typeof ANALYSIS_STATES)[number];

export const PERSONAS = ["friendly", "neutral", "tough"] as const;
export type Persona = (typeof PERSONAS)[number];
/** The interviewer's first name for each persona (shown in the room, used in the prompt). */
export const INTERVIEWER_NAMES: Record<Persona, string> = { friendly: "Sam", neutral: "Alex", tough: "Jordan" };

export const TURN_MODES = ["auto", "ptt"] as const;
export type TurnMode = (typeof TURN_MODES)[number];

export const REVEAL_MODES = ["after", "live"] as const;
export type RevealMode = (typeof REVEAL_MODES)[number];

export const CEILING_VALUES = ["easy", "medium", "hard"] as const satisfies readonly Ceiling[];

export const AUDIO_RETENTIONS = ["never", "7d", "30d", "forever"] as const;
export type AudioRetention = (typeof AUDIO_RETENTIONS)[number];

export const TOPIC_KINDS = ["problem", "resource", "free"] as const;
export type TopicKind = (typeof TOPIC_KINDS)[number];

export const WORKSPACE_KINDS = ["code", "text", "canvas", "none"] as const;
export type WorkspaceKind = (typeof WORKSPACE_KINDS)[number];

export const TURN_WHO = ["interviewer", "me"] as const;
export type TurnWho = (typeof TURN_WHO)[number];

export const TURN_SOURCES = ["voice", "typed"] as const;
export type TurnSource = (typeof TURN_SOURCES)[number];

export const AFFECT_LABELS = [
  "confident",
  "steady",
  "enthusiastic",
  "curious",
  "uncertain",
  "anxious",
  "frustrated",
  "defensive",
  "flat",
] as const;
export type AffectLabel = (typeof AFFECT_LABELS)[number];

export const VERDICTS = ["strong-hire", "hire", "lean-hire", "lean-no-hire", "no-hire"] as const;
export type Verdict = (typeof VERDICTS)[number];

export const VERDICT_LABEL: Record<Verdict, string> = {
  "strong-hire": "Strong hire",
  hire: "Hire",
  "lean-hire": "Lean hire",
  "lean-no-hire": "Lean no hire",
  "no-hire": "No hire",
};

export const ENGINE_STATES = ["not-set-up", "setting-up", "starting", "ready", "error"] as const;
export type EngineState = (typeof ENGINE_STATES)[number];

// ---------------------------------------------------------------------------------------------------------
// Ranges

export const LOOP_SCHEMA_VERSION = 1;
export const ROUNDS_MIN = 1;
export const ROUNDS_MAX = 8;
export const TIME_BOX_MIN = 5;
export const TIME_BOX_MAX = 90;
export const SPEECH_RATE_MIN = 0.8;
export const SPEECH_RATE_MAX = 1.3;
export const END_SILENCE_MIN_MS = 800;
export const END_SILENCE_MAX_MS = 4000;
export const PROJECTS_MAX = 5;
export const SNAPSHOTS_MAX = 30;
export const SNAPSHOT_CHARS_MAX = 20_000;
export const EVIDENCE_MIN = 1;
export const EVIDENCE_MAX = 3;
export const ACTIONS_COUNT = 3;
export const SCORE_MIN = 1;
export const SCORE_MAX = 5;
export const OVERALL_MAX = 100;
/** A pause inside my own turn counts as a long pause from this length (data-model.md DeliveryMetrics). */
export const LONG_PAUSE_MS = 6000;
/** Speaking pace band shown as healthy in the report (words per minute). */
export const WPM_BAND = { min: 120, max: 160 } as const;

// ---------------------------------------------------------------------------------------------------------
// Defaults per round type

export const ROUND_LABEL: Record<RoundType, string> = {
  dsa: "DSA",
  lld: "LLD",
  hld: "HLD",
  final: "Final interview",
};

/** Default time box in minutes (spec: DSA 45, LLD 45, HLD 45, Final 30). */
export const DEFAULT_TIME_BOX: Record<RoundType, number> = { dsa: 45, lld: 45, hld: 45, final: 30 };

/** Default weights of the overall score; renormalised for the rounds actually taken (research.md R7). */
export const DEFAULT_WEIGHTS: Record<RoundType, number> = { dsa: 30, lld: 20, hld: 30, final: 20 };

export const WORKSPACE_FOR_ROUND: Record<RoundType, WorkspaceKind> = { dsa: "code", lld: "text", hld: "canvas", final: "none" };

// ---------------------------------------------------------------------------------------------------------
// Rubrics (research.md R7). The keys are fixed: the analysis output is rejected when it uses another key.

export type RubricDimension = { key: string; label: string; hint: string };

export const RUBRICS: Record<RoundType, RubricDimension[]> = {
  dsa: [
    { key: "clarifying", label: "Clarifying questions", hint: "asked about inputs, limits and edge cases before starting" },
    { key: "approach", label: "Approach before code", hint: "explained a plan and compared options before writing code" },
    { key: "complexity", label: "Complexity analysis", hint: "stated time and space cost and could justify it" },
    { key: "correctness", label: "Correctness", hint: "dry-ran the code and covered edge cases" },
    { key: "code-quality", label: "Code quality", hint: "readable names, structure and idiomatic use of the language" },
    { key: "thinking-aloud", label: "Thinking aloud", hint: "kept the interviewer informed of the reasoning" },
    { key: "hint-dependence", label: "Hint dependence", hint: "progressed with few hints (higher score means fewer hints needed)" },
    { key: "pressure", label: "Composure under a surprise question", hint: "stayed calm and methodical when the interviewer switched to an unrelated technical question, and came back to the task cleanly (only when one was asked)" },
  ],
  lld: [
    { key: "requirements", label: "Requirements and scope", hint: "pinned down the use cases and what is out of scope" },
    { key: "entities", label: "Entities and relationships", hint: "identified clear classes, responsibilities and relationships" },
    { key: "patterns", label: "SOLID and patterns", hint: "used principles and patterns for a stated reason" },
    { key: "extensibility", label: "Extensibility", hint: "showed how a new requirement would be added without rewrites" },
    { key: "concurrency", label: "Concurrency and edge cases", hint: "handled shared state, failures and boundary cases" },
    { key: "tradeoffs", label: "Trade-offs", hint: "named alternatives and why one was chosen" },
    { key: "pressure", label: "Composure under a surprise question", hint: "stayed calm and methodical when the interviewer switched to an unrelated technical question, and came back to the task cleanly (only when one was asked)" },
  ],
  hld: [
    { key: "requirements", label: "Requirements and estimation", hint: "functional and non-functional requirements plus a rough capacity estimate" },
    { key: "api-data", label: "API and data model", hint: "defined the main APIs and the storage choice" },
    { key: "components", label: "Component design", hint: "a coherent set of services, queues, caches and their roles" },
    { key: "scaling", label: "Scaling and bottlenecks", hint: "found the hot spots and how to scale them" },
    { key: "reliability", label: "Reliability and consistency", hint: "failure modes, replication and consistency choices" },
    { key: "tradeoffs", label: "Trade-offs and deep dive", hint: "went deep on one part and weighed alternatives" },
    { key: "pressure", label: "Composure under a surprise question", hint: "stayed calm and methodical when the interviewer switched to an unrelated technical question, and came back to the task cleanly (only when one was asked)" },
  ],
  final: [
    { key: "ownership", label: "Ownership and impact", hint: "clear personal contribution with outcomes" },
    { key: "depth", label: "Project depth", hint: "could go several levels down in their own projects" },
    { key: "decisions", label: "Decision making", hint: "explained choices, alternatives and what was learned" },
    { key: "collaboration", label: "Collaboration and conflict", hint: "worked with others and handled disagreement" },
    { key: "motivation", label: "Motivation and fit", hint: "specific reasons for the role and the work" },
    { key: "questions", label: "Questions asked back", hint: "asked thoughtful questions of the interviewer" },
  ],
};

export function rubricKeys(type: RoundType): string[] {
  return RUBRICS[type].map((d) => d.key);
}

export function rubricLabel(type: RoundType, key: string): string {
  return RUBRICS[type].find((d) => d.key === key)?.label ?? key;
}

// ---------------------------------------------------------------------------------------------------------
// Entities

export type Word = { w: string; s: number; e: number; p: number };

export type TurnSignals = {
  fillers: number;
  hedges: number;
  selfCorrections: number;
  apologies: number;
  certaintyWords: number;
  wordCount: number;
  pauseBeforeMs: number;
  wpm: number;
  longestPauseMs: number;
};

export type Turn = {
  k: number;
  who: TurnWho;
  t0: number;
  t1: number;
  text: string;
  source: TurnSource;
  words?: Word[];
  audio?: string;
  bargeIn?: boolean;
  signals?: TurnSignals;
};

export type Topic = { kind: TopicKind; ref: string | null; title: string; hints: string[] };

export type Snapshot = { t: number; content: string };
export type Workspace = { kind: WorkspaceKind; language: string | null; content: string; text?: string; snapshots: Snapshot[] };

export type DeliveryMetrics = {
  wpmMedian: number;
  wpmP90: number;
  wpmByTurn: number[];
  fillerPer100: number;
  hedgePer100: number;
  longPauseCount: number;
  longPauseTotalSec: number;
  medianResponseLatencyMs: number;
  talkRatio: number;
  avgTurnSec: number;
  restarts: number;
  clarifyingQuestions: number;
  approximate: { fillers: true };
};

export type AffectSample = {
  k: number;
  label: AffectLabel;
  valence: number;
  arousal: number;
  certainty: number;
  evidence: string[];
  context: string;
  override: AffectLabel | null;
};

export type EvidenceRef = { k: number; quote: string };
export type ScoredDimension = { key: string; label: string; score: number; evidence: EvidenceRef[]; comment: string };

export type RoundScore = {
  dimensions: ScoredDimension[];
  overall: number;
  verdict: Verdict;
  strengths: string[];
  improvements: string[];
  actions: string[];
};

export type Round = {
  i: number;
  type: RoundType;
  status: RoundStatus;
  topic: Topic;
  timeBoxMin: number;
  elapsedSec: number;
  startedAt: string | null;
  endedAt: string | null;
  /** Hidden interviewer notes. Never sent to the browser before the loop is done. */
  brief: string;
  workspace: Workspace;
  turns: Turn[];
  hintsUsed: number;
  metrics: DeliveryMetrics | null;
  affect: AffectSample[];
  score: RoundScore | null;
  analysis: AnalysisState;
  analysisError?: string;
};

export type LoopSettings = {
  persona: Persona;
  voiceId: string | null;
  speechRate: number;
  turnMode: TurnMode;
  endSilenceMs: number;
  revealEmotion: RevealMode;
  ceiling: Ceiling;
  audioRetention: AudioRetention;
  saveToNotebook: boolean;
  captionsShown: boolean;
  transcriptDrawer: boolean;
};

export const DEFAULT_SETTINGS: LoopSettings = {
  persona: "neutral",
  voiceId: null,
  speechRate: 1.0,
  turnMode: "auto",
  endSilenceMs: 1600,
  revealEmotion: "after",
  ceiling: "hard",
  audioRetention: "30d",
  saveToNotebook: true,
  captionsShown: true,
  transcriptDrawer: false,
};

export type ProfileProject = { name: string; summary: string; stack: string[] };
export type Profile = { role: string; level: string; companyStyle: string; projects: ProfileProject[]; about: string };
export const EMPTY_PROFILE: Profile = { role: "", level: "", companyStyle: "", projects: [], about: "" };

export type LoopDelivery = {
  wpmMedian: number;
  fillerPer100: number;
  hedgePer100: number;
  longPauseCount: number;
  medianResponseLatencyMs: number;
  talkRatio: number;
  notes: string[];
};

export type TimelinePoint = { round: number; k: number; label: AffectLabel; valence: number; arousal: number };
export type EmotionMoment = { round: number; k: number; label: AffectLabel; quote: string; context: string; tip: string };

/** The job an interview is for (the "auto" preset): what I pasted, and what Claude read out of it when it planned the rounds. */
export type JobContext = {
  company: string | null;
  /** The job description as pasted (cleaned, at most JOB_MAX characters). */
  description: string;
  summary: string;
  level: string;
  /** The skills that matter most for the job; also what the speech recogniser listens for. */
  skills: string[];
};

export type LoopReport = {
  overall: number;
  verdict: Verdict;
  weights: Partial<Record<RoundType, number>>;
  summary: string;
  delivery: LoopDelivery;
  emotion: {
    distribution: Partial<Record<AffectLabel, number>>;
    timeline: TimelinePoint[];
    moments: EmotionMoment[];
    /** Up to four sentences on how I came across, written as estimates. */
    notes: string[];
  };
  actions: string[];
  generatedAt: string;
  model: string;
};

export type EngineNames = { stt: string; tts: string; brain: string };

export type Loop = {
  v: number;
  n: number;
  status: LoopStatus;
  preset: Preset;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
  settings: LoopSettings;
  engine: EngineNames;
  rounds: Round[];
  currentRound: number;
  report: LoopReport | null;
  /** Only for an interview made from a job description (preset "auto"). */
  job?: JobContext | null;
};

/**
 * What the browser gets. Until the loop is done: no hidden `brief`, and for a blind DSA round that has not finished no
 * problem title, ref or hints either (`topic.title` is null). Once the loop is done the brief is included.
 */
export type PublicRound = Omit<Round, "brief" | "topic"> & { brief?: string; topic: Omit<Topic, "title"> & { title: string | null } };
export type PublicLoop = Omit<Loop, "rounds"> & { rounds: PublicRound[] };

export type LoopSummary = {
  n: number;
  status: LoopStatus;
  preset: Preset;
  createdAt: string;
  finishedAt: string | null;
  overall: number | null;
  verdict: Verdict | null;
  rounds: { type: RoundType; status: RoundStatus; score: number | null; title: string | null }[];
  /** The company of an interview planned from a job description. */
  company: string | null;
  /** `confidentShare` is the part of the labelled moments that read as confident, 0 to 1. */
  metrics: { wpmMedian: number | null; fillerPer100: number | null; confidentShare: number | null };
};

/** Where the one-time setup is, while it runs (and after it failed, with the reason). */
export type SetupInfo = { step: SetupStep | null; pct: number; message: string; log: string[]; error: string | null };

export type VoiceEngineInfo = {
  state: EngineState;
  stt: { model: string; computeType: string; device: string } | null;
  tts: { engine: string; voice: string } | null;
  detail: string;
  benchmark: { sttRtf: number | null; ttsRtf: number | null } | null;
  /** Only while the setup runs or when it failed. */
  setup: SetupInfo | null;
};

// ---------------------------------------------------------------------------------------------------------
// Small shared helpers

export function isOneOf<T extends string>(list: readonly T[], v: unknown): v is T {
  return typeof v === "string" && (list as readonly string[]).includes(v);
}

export function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n));
}

export function verdictFor(overall: number): Verdict {
  if (overall >= 85) return "strong-hire";
  if (overall >= 70) return "hire";
  if (overall >= 55) return "lean-hire";
  if (overall >= 40) return "lean-no-hire";
  return "no-hire";
}
