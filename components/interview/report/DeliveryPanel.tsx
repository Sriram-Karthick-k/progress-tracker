import { WPM_BAND, type LoopDelivery } from "@/lib/interview/interviewTypes";
import { percent } from "./style";

export type DeliveryView = Pick<LoopDelivery, "wpmMedian" | "fillerPer100" | "hedgePer100" | "longPauseCount" | "medianResponseLatencyMs" | "talkRatio">;

const PACE_MIN = 60;
const PACE_MAX = 220;
const at = (wpm: number) => `${Math.max(0, Math.min(100, ((wpm - PACE_MIN) / (PACE_MAX - PACE_MIN)) * 100))}%`;

function paceSentence(wpm: number): string {
  if (wpm <= 0) return "There was not enough speech to measure your pace.";
  if (wpm > WPM_BAND.max) return "Faster than the healthy band. Slow down at the key points.";
  if (wpm < WPM_BAND.min) return "Slower than the healthy band. Keep thinking out loud.";
  return "Inside the healthy band. Easy to follow.";
}

const fillerSentence = (n: number) => (n >= 4 ? "A lot of fillers. A short pause reads better." : n >= 2 ? "A few fillers. Fine, but watch them when nervous." : "Very few fillers.");
const hedgeSentence = (n: number) => (n >= 5 ? "Many hedges. Say what you would do, then name the doubt." : n >= 2.5 ? "Some hedging, which is normal while you reason." : "Few hedges. You sounded direct.");
const pauseSentence = (n: number) => (n > 0 ? 'Silences of six seconds or more. Say "let me think" so they are not a surprise.' : "No long silences.");
const latencySentence = (ms: number) => (ms >= 4000 ? "Slow to start answering. Restating the question buys time." : ms > 0 ? "You started answering without a long wait." : "Not enough turns to measure.");
const talkSentence = (r: number) => (r >= 0.7 ? "You did most of the talking. Check that you let the interviewer in." : r > 0 && r < 0.3 ? "The interviewer talked far more than you. Say more of your reasoning." : r > 0 ? "A balanced conversation." : "Not enough turns to measure.");

function Stat({ title, value, note, approx }: { title: string; value: string; note: string; approx?: boolean }) {
  return (
    <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5">
      <div className="text-2xs font-bold uppercase tracking-wider text-slate-400">
        {title}
        {approx && <span className="ml-1.5 normal-case tracking-normal text-slate-500">(approximate)</span>}
      </div>
      <div className="mt-1 text-xl font-bold tabular-nums text-white">{value}</div>
      <p className="mt-1 text-xs leading-relaxed text-slate-400">{note}</p>
    </div>
  );
}

/** Pace against the healthy band, then the other numbers, each with one plain sentence. */
export function DeliveryPanel({ delivery: d }: { delivery: DeliveryView }) {
  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3.5">
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-2xs font-bold uppercase tracking-wider text-slate-400">Pace</span>
          <span className="text-xl font-bold tabular-nums text-white">
            {d.wpmMedian > 0 ? d.wpmMedian : "—"}
            <span className="text-xs font-medium text-slate-400"> words a minute</span>
          </span>
        </div>
        <div className="relative mt-3 h-2.5 rounded-full bg-white/10" role="img" aria-label={`${d.wpmMedian} words a minute; the healthy band is ${WPM_BAND.min} to ${WPM_BAND.max}`}>
          <span className="absolute inset-y-0 rounded-full bg-emerald-500/40" style={{ left: at(WPM_BAND.min), width: `calc(${at(WPM_BAND.max)} - ${at(WPM_BAND.min)})` }} />
          {d.wpmMedian > 0 && <span className="absolute -top-1 w-1.5 -translate-x-1/2 rounded-full bg-white shadow" style={{ left: at(d.wpmMedian), height: 18 }} />}
        </div>
        <div className="mt-1.5 flex justify-between text-2xs text-slate-500">
          <span>{PACE_MIN}</span>
          <span>
            healthy {WPM_BAND.min} to {WPM_BAND.max}
          </span>
          <span>{PACE_MAX}</span>
        </div>
        <p className="mt-2 text-xs leading-relaxed text-slate-400">{paceSentence(d.wpmMedian)}</p>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Stat title="Fillers per 100 words" value={String(d.fillerPer100)} note={fillerSentence(d.fillerPer100)} approx />
        <Stat title="Hedges per 100 words" value={String(d.hedgePer100)} note={hedgeSentence(d.hedgePer100)} />
        <Stat title="Long pauses" value={String(d.longPauseCount)} note={pauseSentence(d.longPauseCount)} />
        <Stat title="Time to start answering" value={d.medianResponseLatencyMs > 0 ? `${(d.medianResponseLatencyMs / 1000).toFixed(1)} s` : "—"} note={latencySentence(d.medianResponseLatencyMs)} />
        <Stat title="Talk ratio" value={d.talkRatio > 0 ? percent(d.talkRatio) : "—"} note={talkSentence(d.talkRatio)} />
      </div>
      <p className="text-xs text-slate-500">The numbers are counted from the transcript, not judged. The speech engine drops some fillers, so the true filler count is a little higher.</p>
    </div>
  );
}
