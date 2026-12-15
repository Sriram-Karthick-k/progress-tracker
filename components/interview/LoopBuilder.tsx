"use client";

// The page where an interview is put together: pick a preset, change the rounds if you want, choose the interviewer, and
// start. The questions themselves are written by the server when Start is pressed (that takes a few seconds), so the page
// says what it is doing while it waits.
//
// "From a job description" is the first preset: I paste the posting (and the company, if I want), Claude proposes the
// rounds, and they land in the same editable list as every other preset. Start is only possible once that has happened.

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowRight, Loader2, Plus, Sparkles } from "lucide-react";
import { PageHeader } from "@/components/ui";
import { EngineLine } from "./EngineLine";
import { RoundRow, type TopicOptions } from "./RoundRow";
import { useMediaQuery } from "./hooks/useMediaQuery";
import { useVoiceEngine } from "./hooks/useVoiceEngine";
import { PRESET_LABEL, PRESET_ROUNDS, totalMinutes, type RoundSpec } from "@/lib/interviewBuild";
import { COMPANY_MAX, JOB_MAX, JOB_MIN } from "@/lib/interviewJob";
import type { Plan } from "@/lib/interviewPlan";
import { CEILING_VALUES, DEFAULT_TIME_BOX, INTERVIEWER_NAMES, PERSONAS, PRESETS, ROUNDS_MAX, type Ceiling, type Persona, type Preset } from "@/lib/interviewTypes";

const PRESET_NOTE: Record<Preset, string> = {
  auto: "Paste the job description, with the company if you like. The rounds are planned for that job.",
  full: "DSA, LLD, HLD and a final interview, in that order.",
  dsa: "One coding round on a pattern you are weak at.",
  design: "A class design round, then a system design round.",
  custom: "Pick up to eight rounds and put them in your order.",
};
const PERSONA_NOTE: Record<Persona, string> = { friendly: "Warm, patient", neutral: "Even, to the point", tough: "Blunt, pushes back" };
const CEILING_LABEL: Record<Ceiling, string> = { easy: "Easy", medium: "Medium", hard: "Hard" };

const field = "w-full rounded-lg border border-white/10 bg-white/[0.04] px-3 text-sm text-slate-100 outline-none transition placeholder:text-slate-500 focus:border-indigo-400/60 disabled:opacity-60";
const smallLabel = "mb-1 block text-[11px] font-semibold uppercase tracking-wider text-slate-500";

type Row = { id: number; spec: RoundSpec };
/** What Claude made of the job, and the exact text it read (so Start sends what the rounds were planned from). */
type Planned = { summary: string; level: string; skills: string[]; company: string | null; description: string };

export function LoopBuilder({ options, initialPreset, persona: savedPersona, ceiling: savedCeiling }: { options: TopicOptions; initialPreset: Preset; persona: Persona; ceiling: Ceiling }) {
  const router = useRouter();
  const wide = useMediaQuery("(min-width: 768px)");
  const voice = useVoiceEngine({ poll: wide === true });
  const nextId = useRef(0);
  const rowsFor = (p: Preset): Row[] => PRESET_ROUNDS[p].map((spec) => ({ id: nextId.current++, spec: { ...spec, topic: { ...spec.topic } } }));

  const [preset, setPreset] = useState<Preset>(initialPreset);
  const [rows, setRows] = useState<Row[]>(() => rowsFor(initialPreset));
  const [persona, setPersona] = useState<Persona>(savedPersona);
  const [ceiling, setCeiling] = useState<Ceiling>(savedCeiling);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // the job description part (only used by the "From a job description" preset)
  const [description, setDescription] = useState("");
  const [company, setCompany] = useState("");
  const [planned, setPlanned] = useState<Planned | null>(null);
  const [planning, setPlanning] = useState(false);
  const [planError, setPlanError] = useState<string | null>(null);
  const [whys, setWhys] = useState<Record<number, string>>({});
  const autoRows = useRef<Row[]>([]); // the planned rounds, kept while another preset is looked at

  const auto = preset === "auto";
  const working = busy || planning;
  const total = totalMinutes(rows.map((r) => r.spec));
  const edit = (next: Row[]) => {
    setRows(next);
    if (!auto) setPreset("custom"); // once the rounds are changed by hand, the loop is a custom one (a planned loop stays a planned one)
  };

  function choose(p: Preset) {
    if (p === preset) return;
    if (auto) autoRows.current = rows;
    setPreset(p);
    setRows(p === "auto" ? autoRows.current : rowsFor(p));
    setError(null);
  }

  function move(i: number, by: -1 | 1) {
    const next = [...rows];
    [next[i], next[i + by]] = [next[i + by], next[i]];
    edit(next);
  }

  const cleanDescription = description.trim();
  const canPlan = cleanDescription.length >= JOB_MIN && !working;
  const stale = planned !== null && (planned.description !== cleanDescription || (planned.company ?? "") !== company.trim());

  async function planIt() {
    setPlanning(true);
    setPlanError(null);
    try {
      const res = await fetch("/api/interview/plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ description: cleanDescription, company: company.trim() || undefined }),
      });
      const j = (await res.json().catch(() => null)) as { plan?: Plan; error?: string } | null;
      if (!res.ok || !j?.plan) throw new Error(j?.error ?? "The interview could not be planned.");
      const next = j.plan.rounds.map((r) => ({
        id: nextId.current++,
        spec: { type: r.type, timeBoxMin: r.timeBoxMin, ...(r.ceiling ? { ceiling: r.ceiling } : {}), topic: { kind: "auto" } } as RoundSpec,
      }));
      setRows(next);
      setWhys(Object.fromEntries(next.map((r, i) => [r.id, j.plan!.rounds[i].why])));
      setPlanned({ summary: j.plan.summary, level: j.plan.level, skills: j.plan.skills, company: company.trim() || null, description: cleanDescription });
    } catch (e) {
      setPlanError((e as Error).message);
    } finally {
      setPlanning(false);
    }
  }

  async function start() {
    setBusy(true);
    setError(null);
    try {
      const job = auto && planned ? { company: planned.company, description: planned.description, summary: planned.summary, level: planned.level, skills: planned.skills } : undefined;
      const res = await fetch("/api/interview", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ preset, rounds: rows.map((r) => r.spec), ...(job ? { job } : {}), settings: { persona, ceiling } }),
      });
      const j = (await res.json().catch(() => null)) as { n?: number; error?: string } | null;
      if (!res.ok || !j?.n) throw new Error(j?.error ?? "The interview could not be created.");
      router.push(`/interview/${j.n}/live`);
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }

  const designRounds = rows.filter((r) => r.spec.type === "lld" || r.spec.type === "hld").length;
  const showRounds = !auto || planned !== null;
  const canStart = rows.length > 0 && !working && wide !== false && (!auto || planned !== null);

  return (
    <div className="px-4 py-6 sm:px-6 lg:px-10 lg:py-8">
      <Link href="/interview" className="mb-4 inline-flex items-center gap-1.5 text-xs font-semibold text-slate-400 hover:text-white">
        <ArrowLeft size={14} aria-hidden /> Interview
      </Link>
      <PageHeader title="New interview" subtitle="Choose the rounds, or let them be planned from a job description. Each one is a spoken round with its own workspace and its own part of the report." />

      <div className="max-w-3xl space-y-6">
        <section aria-label="Preset">
          <div role="radiogroup" aria-label="Preset" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {PRESETS.map((p) => (
              <button
                key={p}
                type="button"
                role="radio"
                aria-checked={preset === p}
                disabled={working}
                onClick={() => choose(p)}
                className={`rounded-xl border p-3 text-left transition ${p === "auto" ? "col-span-2 sm:col-span-4" : ""} ${preset === p ? "border-indigo-400/50 bg-indigo-500/15" : "border-white/10 bg-white/[0.03] hover:border-white/20 hover:bg-white/[0.05]"}`}
              >
                <span className="flex items-center gap-1.5 text-sm font-bold text-white">
                  {p === "auto" && <Sparkles size={14} className="text-indigo-300" aria-hidden />}
                  {PRESET_LABEL[p]}
                </span>
                <span className="mt-0.5 block text-[11px] leading-snug text-slate-400">{PRESET_NOTE[p]}</span>
              </button>
            ))}
          </div>
        </section>

        {auto && (
          <section aria-label="The job" className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">The job</h2>
            <div className="mt-3 space-y-3">
              <div>
                <label className={smallLabel} htmlFor="job-company">
                  Company <span className="font-normal normal-case tracking-normal text-slate-500">(optional)</span>
                </label>
                <input id="job-company" className={`${field} h-10`} value={company} maxLength={COMPANY_MAX} disabled={working} onChange={(e) => setCompany(e.target.value)} placeholder="Where the job is" autoComplete="off" />
              </div>
              <div>
                <label className={smallLabel} htmlFor="job-description">
                  Job description
                </label>
                <textarea
                  id="job-description"
                  className={`${field} min-h-[10rem] resize-y py-2.5 leading-relaxed`}
                  value={description}
                  maxLength={JOB_MAX}
                  disabled={working}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Paste the whole posting: what the team builds, the stack, what the role asks for."
                />
                <p className="mt-1 text-[11px] text-slate-500">
                  {cleanDescription.length < JOB_MIN ? `At least ${JOB_MIN} characters, so there is enough to plan from. ` : ""}
                  {cleanDescription.length.toLocaleString()} / {JOB_MAX.toLocaleString()}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => void planIt()}
              disabled={!canPlan}
              className="mt-4 inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-indigo-400/40 bg-indigo-500/15 px-5 text-sm font-semibold text-white transition hover:bg-indigo-500/25 disabled:opacity-50 sm:w-auto"
            >
              {planning ? <Loader2 size={15} className="animate-spin" aria-hidden /> : <Sparkles size={15} aria-hidden />}
              {planning ? "Reading the job description…" : planned ? "Plan again" : "Plan my interview"}
            </button>
            {planning && (
              <p role="status" className="mt-2 text-xs text-slate-400">
                Claude is choosing the rounds for this job. This takes up to a minute.
              </p>
            )}
            {planError && (
              <p role="alert" className="mt-3 rounded-lg border border-rose-400/30 bg-rose-500/10 p-3 text-xs text-rose-200">
                {planError}
              </p>
            )}
            {stale && !planning && <p className="mt-2 text-xs text-amber-300">The job description changed after the rounds were planned. Plan again to use the new text.</p>}
          </section>
        )}

        {auto && planned && (
          <section aria-label="Plan" className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">{planned.company ? `The plan for ${planned.company}` : "The plan"}</h2>
            {planned.summary && <p className="mt-2 text-sm leading-relaxed text-slate-200">{planned.summary}</p>}
            <div className="mt-3 flex flex-wrap items-center gap-1.5">
              {planned.level && <span className="rounded-md bg-indigo-500/20 px-2 py-0.5 text-[11px] font-semibold text-indigo-100">{planned.level}</span>}
              {planned.skills.map((s) => (
                <span key={s} className="rounded-md border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[11px] text-slate-300">
                  {s}
                </span>
              ))}
            </div>
            <p className="mt-3 text-[11px] text-slate-500">These are only a proposal. Change the type, the time or the order below, or remove a round.</p>
          </section>
        )}

        {showRounds && (
          <section aria-label="Rounds">
            {rows.length === 0 ? (
              <p className="rounded-xl border border-dashed border-white/15 p-5 text-center text-sm text-slate-400">No rounds yet. Add the first one.</p>
            ) : (
              <ol className="space-y-3">
                {rows.map((r, i) => (
                  <RoundRow
                    key={r.id}
                    index={i}
                    count={rows.length}
                    round={r.spec}
                    options={options}
                    disabled={working}
                    // a reason written for one kind of round no longer fits once it is another kind
                    why={whys[r.id]}
                    onChange={(spec) => {
                      if (spec.type !== r.spec.type) setWhys(({ [r.id]: _dropped, ...rest }) => rest);
                      edit(rows.map((x) => (x.id === r.id ? { ...x, spec } : x)));
                    }}
                    onMove={(by) => move(i, by)}
                    onRemove={() => edit(rows.filter((x) => x.id !== r.id))}
                  />
                ))}
              </ol>
            )}
            <button
              type="button"
              disabled={working || rows.length >= ROUNDS_MAX}
              onClick={() => edit([...rows, { id: nextId.current++, spec: { type: "dsa", timeBoxMin: DEFAULT_TIME_BOX.dsa, topic: { kind: "auto" } } }])}
              className="mt-3 inline-flex h-10 items-center gap-2 rounded-xl border border-white/10 bg-white/[0.04] px-4 text-sm font-semibold text-slate-200 transition hover:bg-white/[0.08] disabled:opacity-40"
            >
              <Plus size={15} aria-hidden /> Add round
              <span className="text-xs font-normal text-slate-500">
                {rows.length}/{ROUNDS_MAX}
              </span>
            </button>
          </section>
        )}

        <section aria-label="Interviewer" className="divide-y divide-white/10 rounded-2xl border border-white/10 bg-white/[0.03]">
          <div className="p-4">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">Interviewer</h2>
            <div role="radiogroup" aria-label="Interviewer" className="mt-3 grid grid-cols-3 gap-2">
              {PERSONAS.map((p) => (
                <button
                  key={p}
                  type="button"
                  role="radio"
                  aria-checked={persona === p}
                  disabled={working}
                  onClick={() => setPersona(p)}
                  className={`rounded-lg border px-2.5 py-2 text-left transition ${persona === p ? "border-indigo-400/50 bg-indigo-500/15" : "border-white/10 hover:bg-white/[0.05]"}`}
                >
                  <span className="block text-sm font-semibold text-white">{INTERVIEWER_NAMES[p]}</span>
                  <span className="block text-[11px] leading-snug text-slate-400">{PERSONA_NOTE[p]}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="p-4">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">Hardest coding problem</h2>
            <p className="mt-1 text-xs text-slate-500">Only for coding rounds left on Auto. A problem you pick yourself is used as it is.</p>
            <div role="radiogroup" aria-label="Hardest coding problem" className="mt-3 inline-flex rounded-lg border border-white/10 bg-white/[0.03] p-0.5">
              {CEILING_VALUES.map((c) => (
                <button
                  key={c}
                  type="button"
                  role="radio"
                  aria-checked={ceiling === c}
                  disabled={working}
                  onClick={() => setCeiling(c)}
                  className={`rounded-md px-4 py-1.5 text-xs font-semibold transition ${ceiling === c ? "bg-indigo-500/25 text-white" : "text-slate-400 hover:text-slate-200"}`}
                >
                  {CEILING_LABEL[c]}
                </button>
              ))}
            </div>
          </div>
        </section>

        <section aria-label="Start" className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            {showRounds ? (
              <p className="text-sm text-slate-300">
                <span className="font-bold text-white">
                  {rows.length} {rows.length === 1 ? "round" : "rounds"}
                </span>{" "}
                · {total} minutes{rows.length > 1 && total >= 60 ? ` (${(total / 60).toFixed(1).replace(".0", "")} h)` : ""}
              </p>
            ) : (
              <p className="text-sm text-slate-400">Plan the rounds from the job description first.</p>
            )}
            {wide !== false && (
              <div className="flex items-center text-xs">
                <EngineLine engine={voice.info} onRestart={() => void voice.restart()} />
              </div>
            )}
          </div>

          {wide === false && <p className="mt-3 rounded-lg border border-white/10 bg-white/[0.03] p-3 text-sm text-slate-400">Voice rounds run on the PC, where the microphone and the speech engine are. Open this page there to start.</p>}
          {error && (
            <p role="alert" className="mt-3 rounded-lg border border-rose-400/30 bg-rose-500/10 p-3 text-xs text-rose-200">
              {error}
            </p>
          )}
          {busy && (
            <p role="status" className="mt-3 text-xs text-slate-400">
              Preparing your questions{designRounds > 0 ? ". The design questions are written fresh for you, so this takes a few seconds" : ""}…
            </p>
          )}
          <button
            type="button"
            onClick={() => void start()}
            disabled={!canStart}
            className="mt-4 inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 text-sm font-semibold text-onaccent transition hover:brightness-110 disabled:opacity-50 sm:w-auto sm:px-8"
          >
            {busy ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <ArrowRight size={16} aria-hidden />}
            {busy ? "Preparing…" : "Start the interview"}
          </button>
        </section>
      </div>
    </div>
  );
}
