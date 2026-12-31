"use client";

// One round in the loop builder: its type, what it is about, how hard, how long, and where it sits in the order. Every
// control is a plain button or a native select, so it works with a thumb at 390 px and with the keyboard (no drag-only).

import { ArrowDown, ArrowUp, Trash2 } from "lucide-react";
import { CEILING_VALUES, ROUND_LABEL, ROUND_TYPES, TIME_BOX_MAX, TIME_BOX_MIN, DEFAULT_TIME_BOX, type Ceiling, type RoundType } from "@/lib/interview/interviewTypes";
import type { RoundSpec, TopicSpec } from "@/lib/interview/interviewBuild";
import { Select, IconButton } from "@/components/ui";

export type TopicOption = { ref: string; title: string; group: string };
/** What can be picked for each round type. The final round has no list: it is built from the profile. */
export type TopicOptions = Record<"dsa" | "lld" | "hld", TopicOption[]>;

const AUTO = "auto";
const TYPE_NOTE: Record<RoundType, string> = {
  dsa: "Code editor",
  lld: "Class sketch",
  hld: "Whiteboard",
  final: "Talk only",
};
const CEILING_LABEL: Record<Ceiling, string> = { easy: "Up to easy", medium: "Up to medium", hard: "Up to hard" };

const field = "h-9 w-full rounded-lg border border-white/10 bg-white/[0.04] px-2.5 text-sm text-slate-100 outline-none transition focus:border-indigo-400/60";
const label = "mb-1 block text-2xs font-semibold uppercase tracking-wider text-slate-500";

const encode = (t: TopicSpec) => (t.kind === "problem" || t.kind === "resource" ? `${t.kind}:${t.ref}` : AUTO);
function decode(value: string): TopicSpec {
  if (value === AUTO) return { kind: "auto" };
  const at = value.indexOf(":");
  return { kind: value.slice(0, at) as "problem" | "resource", ref: value.slice(at + 1) };
}

export function RoundRow({
  index,
  count,
  round,
  options,
  disabled,
  onChange,
  onMove,
  onRemove,
  why,
}: {
  index: number;
  count: number;
  round: RoundSpec;
  options: TopicOptions;
  disabled?: boolean;
  onChange: (next: RoundSpec) => void;
  onMove: (by: -1 | 1) => void;
  onRemove: () => void;
  /** Why this round is in the loop, when Claude planned it from a job description. */
  why?: string;
}) {
  const picks = round.type === "final" ? [] : options[round.type];
  const groups = [...new Set(picks.map((o) => o.group))];
  const kind = round.type === "dsa" ? "problem" : "resource";

  function setType(type: RoundType) {
    if (type === round.type) return;
    // the time box follows the type while it still has the old type's default; a topic of another type is dropped
    const timeBoxMin = round.timeBoxMin === DEFAULT_TIME_BOX[round.type] ? DEFAULT_TIME_BOX[type] : round.timeBoxMin;
    onChange({ type, timeBoxMin, topic: { kind: "auto" } });
  }

  return (
    <li className="rounded-xl border border-white/10 bg-white/[0.03] p-3 sm:p-4">
      <div className="flex items-center gap-2">
        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-lg bg-indigo-500/15 text-xs font-bold text-indigo-200" aria-hidden>
          {index + 1}
        </span>
        <div role="radiogroup" aria-label={`Round ${index + 1} type`} className="flex min-w-0 flex-1 rounded-lg border border-white/10 bg-white/[0.03] p-0.5">
          {ROUND_TYPES.map((t) => (
            <button
              key={t}
              type="button"
              role="radio"
              aria-checked={round.type === t}
              disabled={disabled}
              onClick={() => setType(t)}
              className={`min-w-0 flex-1 truncate rounded-md px-1.5 py-1.5 text-xs font-semibold transition sm:px-3 ${round.type === t ? "bg-indigo-500/25 text-white" : "text-slate-400 hover:text-slate-200"}`}
            >
              {t === "final" ? "Final" : ROUND_LABEL[t]}
            </button>
          ))}
        </div>
        <div className="flex shrink-0 items-center rounded-lg border border-white/10 bg-white/[0.03] p-0.5" role="group" aria-label={`Round ${index + 1} order`}>
          <IconButton label="Move up" size="sm" onClick={() => onMove(-1)} disabled={disabled || index === 0} >
            <ArrowUp size={15} aria-hidden />
          </IconButton>
          <IconButton label="Move down" size="sm" onClick={() => onMove(1)} disabled={disabled || index === count - 1} >
            <ArrowDown size={15} aria-hidden />
          </IconButton>
          <IconButton label="Remove round" size="sm" onClick={onRemove} disabled={disabled || count === 1}>
            <Trash2 size={15} aria-hidden />
          </IconButton>
        </div>
      </div>
      <p className="mt-1.5 pl-9 text-2xs text-slate-500">{TYPE_NOTE[round.type]}</p>
      {why && <p className="mt-2 rounded-lg bg-indigo-500/10 px-2.5 py-1.5 text-xs leading-snug text-slate-300">{why}</p>}

      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-[minmax(0,1fr)_9rem_6rem]">
        <div className="col-span-2 min-w-0 sm:col-span-1">
          <label className={label} htmlFor={`topic-${index}`}>
            Topic
          </label>
          {round.type === "final" ? (
            <p id={`topic-${index}`} className="flex h-9 items-center rounded-lg border border-dashed border-white/10 px-2.5 text-sm text-slate-400">
              Built from your profile
            </p>
          ) : (
            <Select
              id={`topic-${index}`}
              label="Topic"
              value={encode(round.topic)}
              disabled={disabled}
              onValueChange={(v) => onChange({ ...round, topic: decode(v) })}
              options={[
                { value: AUTO, label: round.type === "dsa" ? "Auto (your weak patterns)" : "Auto (least covered)" },
                ...groups.flatMap((g) => picks.filter((o) => o.group === g).map((o) => ({ value: `${kind}:${o.ref}`, label: o.title, group: g }))),
              ]}
            />
          )}
        </div>

        {round.type === "dsa" ? (
          <div className="min-w-0">
            <label className={label} htmlFor={`ceiling-${index}`}>
              Difficulty
            </label>
            <Select
              id={`ceiling-${index}`}
              label="Difficulty"
              value={round.ceiling ?? ""}
              disabled={disabled || round.topic.kind === "problem"}
              onValueChange={(v) => onChange(withCeiling(round, v))}
              options={[{ value: "", label: "Default" }, ...CEILING_VALUES.map((c) => ({ value: c, label: CEILING_LABEL[c] }))]}
            />
          </div>
        ) : (
          <div className="hidden sm:block" />
        )}

        <div className="min-w-0">
          <label className={label} htmlFor={`time-${index}`}>
            Minutes
          </label>
          <input
            id={`time-${index}`}
            type="number"
            inputMode="numeric"
            min={TIME_BOX_MIN}
            max={TIME_BOX_MAX}
            step={5}
            className={field}
            value={round.timeBoxMin}
            disabled={disabled}
            onChange={(e) => onChange({ ...round, timeBoxMin: Number(e.target.value) || 0 })}
            onBlur={() => onChange({ ...round, timeBoxMin: Math.min(TIME_BOX_MAX, Math.max(TIME_BOX_MIN, Math.round(round.timeBoxMin) || DEFAULT_TIME_BOX[round.type])) })}
          />
        </div>
      </div>
    </li>
  );
}

function withCeiling(round: RoundSpec, value: string): RoundSpec {
  const { ceiling: _drop, ...rest } = round;
  void _drop;
  return (CEILING_VALUES as readonly string[]).includes(value) ? { ...rest, ceiling: value as Ceiling } : rest;
}
