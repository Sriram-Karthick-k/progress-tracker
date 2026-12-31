import { AFFECT_LABELS, ROUND_LABEL, type AffectLabel, type RoundType, type TimelinePoint } from "@/lib/interview/interviewTypes";
import { EMOTION_STYLE } from "./style";

type RoundInfo = { i: number; type: RoundType };

/**
 * How I came across, turn by turn: one block per estimate, grouped by round, then the share of each label. Every block
 * has its label in text (hover, focus and the legend), so colour is never the only signal.
 */
export function EmotionStrip({ timeline, rounds }: { timeline: TimelinePoint[]; rounds: RoundInfo[] }) {
  const shown = rounds.filter((r) => timeline.some((p) => p.round === r.i));
  const counts = new Map<AffectLabel, number>();
  for (const p of timeline) counts.set(p.label, (counts.get(p.label) ?? 0) + 1);
  if (!timeline.length) return <p className="text-sm text-slate-400">No emotion estimates were made for this interview.</p>;
  const order = AFFECT_LABELS.filter((l) => counts.has(l));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-x-4 gap-y-3" role="img" aria-label={`Estimated emotion in order: ${timeline.map((p) => EMOTION_STYLE[p.label].name).join(", ")}`}>
        {shown.map((r) => (
          <div key={r.i} className="min-w-0">
            {shown.length > 1 && <div className="mb-1 text-2xs font-semibold uppercase tracking-wide text-slate-500">{`Round ${r.i + 1} · ${ROUND_LABEL[r.type]}`}</div>}
            <div className="flex gap-1">
              {timeline
                .filter((p) => p.round === r.i)
                .map((p) => (
                  <span key={p.k} title={`Turn ${p.k + 1}: ${EMOTION_STYLE[p.label].name}`} className={`h-9 w-3.5 rounded-md ${EMOTION_STYLE[p.label].fill} sm:w-5`} />
                ))}
            </div>
          </div>
        ))}
      </div>

      <div>
        <div className="flex h-2.5 overflow-hidden rounded-full bg-white/10" aria-hidden>
          {order.map((l) => (
            <span key={l} className={EMOTION_STYLE[l].fill} style={{ width: `${(100 * (counts.get(l) ?? 0)) / timeline.length}%` }} />
          ))}
        </div>
        <ul className="mt-2.5 flex flex-wrap gap-1.5">
          {order.map((l) => (
            <li key={l} className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${EMOTION_STYLE[l].chip}`}>
              {EMOTION_STYLE[l].name}
              <span className="font-bold tabular-nums">{counts.get(l)}</span>
            </li>
          ))}
        </ul>
      </div>
      <p className="text-xs text-slate-500">These are estimates from your words and timing, not from your tone of voice.</p>
    </div>
  );
}
