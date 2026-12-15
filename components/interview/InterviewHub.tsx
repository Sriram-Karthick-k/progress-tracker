"use client";

// The front page of the Interview module: the voice engine (set up, start, status), five ways to start, and a card to carry
// on with an interview that is not finished. Opening the page starts the engine; the tiles wait until it is ready.
// Live rounds are PC only, so a phone sees a short note and no engine; the tiles still open the builder.

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Layers, Play, SlidersHorizontal, Code2, Network, Sparkles } from "lucide-react";
import { PageHeader } from "@/components/ui";
import { EnginePill } from "./EnginePill";
import { useMediaQuery } from "./hooks/useMediaQuery";
import { useVoiceEngine } from "./hooks/useVoiceEngine";
import { PRESET_LABEL, PRESET_ROUNDS, totalMinutes } from "@/lib/interviewBuild";
import { ROUND_LABEL, type LoopSummary, type Preset } from "@/lib/interviewTypes";

const OPEN = ["draft", "ready", "live", "paused"];

const TILES: { preset: Preset; note: string; Icon: typeof Layers }[] = [
  { preset: "auto", note: "Paste a job description, with the company if you like. The rounds are planned for that job.", Icon: Sparkles },
  { preset: "full", note: "DSA, LLD, HLD and a final interview, one after the other.", Icon: Layers },
  { preset: "dsa", note: "One coding round on a pattern you are weak at.", Icon: Code2 },
  { preset: "design", note: "A class design round, then a system design round.", Icon: Network },
  { preset: "custom", note: "Choose up to eight rounds and their order.", Icon: SlidersHorizontal },
];

/** "Round 2 of 4 · LLD · paused" for the card of an interview that is not finished. */
function progress(l: LoopSummary): string {
  const finished = l.rounds.filter((r) => r.status === "done" || r.status === "break" || r.status === "skipped").length;
  const at = l.rounds.find((r) => r.status === "live" || r.status === "pending");
  const state = l.status === "draft" || l.status === "ready" ? "not started" : l.status;
  if (!at) return `${l.rounds.length} rounds · ${state}`;
  return `Round ${Math.min(finished + 1, l.rounds.length)} of ${l.rounds.length} · ${ROUND_LABEL[at.type]} · ${state}`;
}

export function InterviewHub() {
  const wide = useMediaQuery("(min-width: 768px)");
  const voice = useVoiceEngine({ poll: wide === true });
  const engineReady = wide === false || voice.ready; // a phone does not run the engine, so it never waits for it
  const [open, setOpen] = useState<LoopSummary[]>([]);

  useEffect(() => {
    fetch("/api/interview", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { loops: LoopSummary[] } | null) => setOpen((j?.loops ?? []).filter((l) => OPEN.includes(l.status)).slice(0, 4)))
      .catch(() => undefined);
  }, []);

  const [resume, ...others] = [...open].sort((a, b) => Number(["live", "paused"].includes(b.status)) - Number(["live", "paused"].includes(a.status)));

  return (
    <div className="px-4 py-6 sm:px-6 lg:px-10 lg:py-8">
      <PageHeader title="Interview" subtitle="Talk through real interview rounds out loud and get a report on what you said and how you said it." />

      <div className="max-w-4xl space-y-6">
        {wide === false && <p className="rounded-lg border border-white/10 bg-white/[0.03] p-3 text-sm text-slate-400">Voice rounds run on the PC, where the microphone and the speech engine are. Open this page there to start one.</p>}

        {wide !== false && (
          <section aria-label="Voice engine">
            <EnginePill engine={voice.info} onSetup={() => void voice.setup()} onRestart={() => void voice.restart()} />
          </section>
        )}

        {wide !== false && resume && (
          <section aria-label="Carry on" className="rounded-2xl border border-indigo-400/30 bg-indigo-500/10 p-4">
            <p className="text-xs font-bold uppercase tracking-wider text-indigo-200">{["live", "paused"].includes(resume.status) ? "Carry on where you stopped" : "Not started yet"}</p>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-sm font-bold text-white">
                  Interview #{resume.n} · {PRESET_LABEL[resume.preset]}
                </p>
                <p className="text-xs text-slate-300">{progress(resume)}</p>
              </div>
              <Link href={`/interview/${resume.n}/live`} className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 px-5 text-sm font-semibold text-onaccent hover:brightness-110 sm:w-auto">
                <Play size={15} aria-hidden /> {["live", "paused"].includes(resume.status) ? "Resume" : "Open"}
              </Link>
            </div>
          </section>
        )}

        <section aria-label="Start an interview">
          <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">Start an interview</h2>
          <div className="mt-2 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {TILES.map(({ preset, note, Icon }) => {
              const rounds = PRESET_ROUNDS[preset];
              return (
                <Link
                  key={preset}
                  href={engineReady ? `/interview/new?preset=${preset}` : "#"}
                  aria-disabled={!engineReady}
                  tabIndex={engineReady ? undefined : -1}
                  onClick={(e) => !engineReady && e.preventDefault()}
                  title={engineReady ? undefined : "Waiting for the voice engine"}
                  className={`group flex items-start gap-3 rounded-2xl border p-4 transition ${preset === "auto" ? "border-indigo-400/30 bg-indigo-500/10 sm:col-span-2" : "border-white/10 bg-white/[0.03]"} ${engineReady ? "hover:border-white/25 hover:bg-white/[0.05]" : "cursor-not-allowed opacity-50"}`}
                >
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-indigo-500/15 text-indigo-200">
                    <Icon size={20} aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="text-base font-bold text-white">{PRESET_LABEL[preset]}</span>
                      <span className="shrink-0 text-xs text-slate-500">{rounds.length ? `${totalMinutes(rounds)} min` : preset === "auto" ? "Planned for you" : "1–8 rounds"}</span>
                    </span>
                    <span className="mt-0.5 block text-sm text-slate-400">{note}</span>
                    {rounds.length > 0 && (
                      <span className="mt-2 flex flex-wrap gap-1.5">
                        {rounds.map((r, i) => (
                          <span key={i} className="rounded-md bg-white/[0.06] px-1.5 py-0.5 text-[11px] font-semibold text-slate-300">
                            {r.type === "final" ? "Final" : ROUND_LABEL[r.type]}
                          </span>
                        ))}
                      </span>
                    )}
                  </span>
                  <ArrowRight size={16} className="mt-1 shrink-0 text-slate-600 transition group-hover:text-slate-300" aria-hidden />
                </Link>
              );
            })}
          </div>
        </section>

        {wide !== false && others.length > 0 && (
          <section aria-label="Not finished">
            <h2 className="text-xs font-bold uppercase tracking-wider text-slate-500">Not finished</h2>
            <ul className="mt-2 space-y-2">
              {others.map((l) => (
                <li key={l.n}>
                  <Link href={`/interview/${l.n}/live`} className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 text-sm text-slate-200 transition hover:border-white/20 hover:bg-white/[0.05]">
                    <span className="min-w-0">
                      Interview #{l.n} <span className="text-slate-500">· {PRESET_LABEL[l.preset]} · {progress(l)}</span>
                    </span>
                    <ArrowRight size={15} className="shrink-0 text-slate-500" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}

      </div>
    </div>
  );
}
