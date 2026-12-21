import { Clock, Play } from "lucide-react";
import { ICONS } from "@/components/lesson/lessonIcons";
import { GRID } from "@/lib/lesson/diagram";
import { previewOf, type Preview } from "@/lib/lesson/preview";
import { SlideThumb } from "./SlideThumb";
import type { AnyLesson as Lesson, Tone } from "@/lib/lesson/types";

// The picture on a lesson's card: the lesson's own busiest scene on the video's dark background, with the length in a corner.
// Fixed colours (like the video), so it looks the same in the light and the dark theme.

const LOOK: Record<Tone, { fill: string; opacity: number; edge: string }> = {
  neutral: { fill: "#94a3b8", opacity: 0.3, edge: "#cbd5e1" },
  accent: { fill: "#6366f1", opacity: 0.5, edge: "#818cf8" },
  good: { fill: "#10b981", opacity: 0.45, edge: "#34d399" },
  warn: { fill: "#f59e0b", opacity: 0.45, edge: "#fbbf24" },
  bad: { fill: "#f43f5e", opacity: 0.45, edge: "#fb7185" },
  dim: { fill: "#64748b", opacity: 0.16, edge: "#64748b" },
};

function Picture({ p }: { p: Preview }) {
  if (p.kind === "none" || p.kind === "slide") return null;
  if (p.kind === "bars") {
    const n = p.bars.length;
    const x0 = 200;
    const width = 880;
    const slot = width / n;
    const bw = Math.min(slot * 0.7, 90);
    const base = 500;
    const top = 150;
    return (
      <svg viewBox="0 0 1280 720" preserveAspectRatio="xMidYMid slice" className="absolute inset-0 h-full w-full" aria-hidden>
        <line x1={x0 - 30} x2={x0 + width + 30} y1={base + 10} y2={base + 10} stroke="#94a3b8" strokeOpacity={0.35} strokeWidth={4} strokeLinecap="round" />
        {p.bars.map((b, i) => {
          const h = (base - top) * b.h;
          const l = LOOK[b.tone];
          return <rect key={i} x={x0 + slot * i + (slot - bw) / 2} y={base - h} width={bw} height={h} rx={10} fill={l.fill} fillOpacity={l.opacity} stroke={l.edge} strokeOpacity={b.tone === "dim" ? 0.3 : 0.9} strokeWidth={4} />;
        })}
      </svg>
    );
  }
  if (p.kind === "canvas") {
    const { view } = p;
    const text = { fontFamily: "ui-monospace, Consolas, monospace", fontWeight: 800, textAnchor: "middle" as const, dominantBaseline: "central" as const };
    return (
      <svg viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`} preserveAspectRatio="xMidYMid meet" className="absolute inset-0 h-full w-full p-2" aria-hidden>
        {p.shapes.map((s, i) => {
          const l = LOOK[s.tone];
          if (s.shape === "rect") return <rect key={i} x={s.x - s.w / 2} y={s.y - s.h / 2} width={s.w} height={s.h} rx={16} fill={l.fill} fillOpacity={l.opacity * 0.6} stroke={l.edge} strokeOpacity={0.7} strokeWidth={4} strokeDasharray={undefined} />;
          if (s.shape === "ellipse") return <ellipse key={i} cx={s.x} cy={s.y} rx={s.w / 2} ry={s.h / 2} fill={l.fill} fillOpacity={l.opacity * 0.6} stroke={l.edge} strokeOpacity={0.7} strokeWidth={4} />;
          if (s.shape === "line" || s.shape === "arrow") return <line key={i} x1={s.x} y1={s.y} x2={s.x2} y2={s.y2} stroke={l.edge} strokeOpacity={0.8} strokeWidth={5} strokeLinecap="round" />;
          return s.text ? (
            <text key={i} x={s.x} y={s.y} fill={l.edge} fontSize={26} style={text}>
              {s.text}
            </text>
          ) : null;
        })}
        {p.edges.map((e, i) => (
          <line key={i} x1={e.x1} y1={e.y1} x2={e.x2} y2={e.y2} stroke={LOOK[e.tone].edge} strokeOpacity={e.tone === "neutral" ? 0.55 : 0.9} strokeWidth={e.tone === "good" || e.tone === "accent" ? 8 : 5} strokeLinecap="round" strokeDasharray={e.dashed ? "14 12" : undefined} />
        ))}
        {p.nodes.map((n, i) => {
          const l = LOOK[n.tone];
          const d = n.r * 2;
          return (
            <g key={i}>
              {n.shape === "square" ? (
                <>
                  <rect x={n.x - n.r} y={n.y - n.r} width={d} height={d} rx={12} fill="#0b1020" />
                  <rect x={n.x - n.r} y={n.y - n.r} width={d} height={d} rx={12} fill={l.fill} fillOpacity={l.opacity} stroke={l.edge} strokeOpacity={0.9} strokeWidth={5} />
                </>
              ) : n.shape === "diamond" ? (
                <>
                  <polygon points={`${n.x},${n.y - n.r} ${n.x + n.r},${n.y} ${n.x},${n.y + n.r} ${n.x - n.r},${n.y}`} fill="#0b1020" />
                  <polygon points={`${n.x},${n.y - n.r} ${n.x + n.r},${n.y} ${n.x},${n.y + n.r} ${n.x - n.r},${n.y}`} fill={l.fill} fillOpacity={l.opacity} stroke={l.edge} strokeOpacity={0.9} strokeWidth={5} />
                </>
              ) : (
                <>
                  <circle cx={n.x} cy={n.y} r={n.r} fill="#0b1020" />
                  <circle cx={n.x} cy={n.y} r={n.r} fill={l.fill} fillOpacity={l.opacity} stroke={l.edge} strokeOpacity={0.9} strokeWidth={5} />
                </>
              )}
              <text x={n.x} y={n.y} fill="#e2e8f0" fontSize={Math.min(30, 56 / Math.max(2, n.label.length) * 1.3)} style={text}>
                {n.label}
              </text>
            </g>
          );
        })}
        {p.cells.map((c, i) => {
          const l = LOOK[c.tone];
          return (
            <g key={i}>
              <rect x={c.x - c.size / 2} y={c.y - c.size / 2} width={c.size} height={c.size} rx={10} fill="#0b1020" />
              <rect x={c.x - c.size / 2} y={c.y - c.size / 2} width={c.size} height={c.size} rx={10} fill={l.fill} fillOpacity={l.opacity} stroke={l.edge} strokeOpacity={0.9} strokeWidth={4} />
              <text x={c.x} y={c.y} fill="#e2e8f0" fontSize={Math.min(c.size * 0.42, ((c.size - 10) / Math.max(1, c.text.length)) * 1.5)} style={text}>
                {c.text}
              </text>
            </g>
          );
        })}
      </svg>
    );
  }
  const { view } = p;
  return (
    <svg viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`} preserveAspectRatio="xMidYMid meet" className="absolute inset-0 h-full w-full p-2" aria-hidden>
      {p.links.map((l, i) => (
        <line key={i} x1={l.x1} y1={l.y1} x2={l.x2} y2={l.y2} stroke={LOOK[l.tone].edge} strokeOpacity={l.tone === "neutral" ? 0.5 : 0.85} strokeWidth={5} strokeLinecap="round" strokeDasharray={l.dashed ? "14 12" : undefined} />
      ))}
      {p.parts.map((c, i) => {
        const l = LOOK[c.tone];
        const w = GRID.cardW;
        const h = GRID.cardH;
        const Ico = ICONS[c.icon];
        return (
          <g key={i}>
            {c.count > 1 && <rect x={c.x - w / 2 + 14} y={c.y - h / 2 - 12} width={w} height={h} rx={16} fill="#0b1020" stroke={l.edge} strokeOpacity={0.4} strokeWidth={4} />}
            <rect x={c.x - w / 2} y={c.y - h / 2} width={w} height={h} rx={16} fill="#0b1020" />
            <rect x={c.x - w / 2} y={c.y - h / 2} width={w} height={h} rx={16} fill={l.fill} fillOpacity={l.opacity} stroke={l.edge} strokeOpacity={0.9} strokeWidth={5} />
            <Ico x={c.x - 24} y={c.y - 24} width={48} height={48} stroke={l.edge} strokeWidth={2} color={l.edge} />
          </g>
        );
      })}
    </svg>
  );
}

export function LessonThumb({ lesson, minutes }: { lesson: Lesson; minutes: number }) {
  return (
    <div className="relative aspect-video overflow-hidden bg-[#070a14]" data-testid="lesson-thumb">
      <div className="absolute inset-0 bg-[radial-gradient(60%_80%_at_15%_0%,rgba(99,102,241,0.32),transparent_65%),radial-gradient(55%_70%_at_95%_100%,rgba(168,85,247,0.22),transparent_65%)]" />
      <div className="absolute inset-0 opacity-[0.07] [background-image:radial-gradient(#fff_1px,transparent_1px)] [background-size:18px_18px]" />
      {(() => {
        const p = previewOf(lesson);
        if (p.kind === "slide" && lesson.version === 2) return <SlideThumb slide={lesson.steps[p.index].slide} style={lesson.style} defs={lesson.defs} assets={lesson.assets} />;
        return <Picture p={p} />;
      })()}
      <span className="absolute bottom-2.5 left-2.5 grid h-8 w-8 place-items-center rounded-full bg-indigo-500/90 text-white shadow-lg shadow-indigo-500/30 transition duration-200 group-hover:scale-110 group-hover:bg-indigo-400">
        <Play size={14} fill="currentColor" className="ml-0.5" aria-hidden />
      </span>
      <span className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1 rounded-md bg-black/65 px-1.5 py-0.5 text-2xs font-semibold tabular-nums text-slate-100 backdrop-blur-sm">
        <Clock size={11} aria-hidden /> {minutes} min
      </span>
    </div>
  );
}
