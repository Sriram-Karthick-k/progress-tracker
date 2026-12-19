import { Fragment, type CSSProperties, type ReactNode } from "react";
import { spring, useVideoConfig } from "remotion";
import { boxesOf } from "@/lib/lesson/scene";
import { Canvas } from "./Canvas";
import { Diagram } from "./Diagram";
import type { Scene, SceneNode, Tone } from "@/lib/lesson/types";
import { FONT, LAYOUT, MONO, PAL, WIDTH, HEIGHT, barWidth, clamp01, columnX, lerp, tone } from "./palette";

// One step of the lesson as a picture, a pure function of the frame: the scene before it (`prev`), the scene it ends with
// (`cur`) and how many frames into the step we are (`lf`). Whatever differs between the two glides, grows or fades over the
// first second of the step, driven by springs, then everything holds still while the line is spoken. Things that live
// (the water's surface, the pointers) keep moving with the absolute frame, so a held picture is never frozen.

type Of<K extends SceneNode["kind"]> = Extract<SceneNode, { kind: K }>;
const MOVE = { damping: 22, stiffness: 120, mass: 0.9 };
const POP = { damping: 13, stiffness: 140, mass: 0.8 };
const toneOf = (n?: { tone?: Tone }): Tone => n?.tone ?? "neutral";
const byId = <T extends { id: string }>(list: T[]) => new Map(list.map((x) => [x.id, x]));
const kindList = <K extends SceneNode["kind"]>(scene: Scene, kind: K) => scene.nodes.filter((n): n is Of<K> => n.kind === kind);

/** `code` between backticks as a formula. */
function Rich({ text }: { text: string }): ReactNode {
  return text.split("`").map((part, i) =>
    i % 2 ? (
      <code key={i} style={{ fontFamily: MONO, fontWeight: 700, fontSize: "0.9em", background: "rgba(255,255,255,0.1)", color: "#c7d2fe", padding: "2px 9px", borderRadius: 8 }}>
        {part}
      </code>
    ) : (
      <Fragment key={i}>{part}</Fragment>
    ),
  );
}

const fill = (style: CSSProperties): CSSProperties => ({ position: "absolute", ...style });

/**
 * Where the label of a band goes: on its surface, as near the middle as it can be without covering the number of a box.
 * If no spot along the surface is clear it moves a little above or below it.
 */
function placeLabel(left: number, right: number, top: number, label: string, numbers: { cx: number; w: number; top: number; bottom: number }[]): { x: number; dy: number } {
  const w = 38 + 12.8 * label.length;
  const h = 40;
  const mid = (left + right) / 2;
  const span = Math.max(0, (right - left) / 2 - w / 2);
  let best = { x: mid, dy: 0, cost: Infinity };
  for (const dy of [0, -36, 36]) {
    for (let dx = -span; dx <= span + 0.01; dx += 12) {
      const x = mid + dx;
      let hits = 0;
      for (const n of numbers) {
        const clearX = Math.abs(n.cx - x) >= (n.w + w) / 2;
        const clearY = n.top >= top + dy + h / 2 || n.bottom <= top + dy - h / 2;
        if (!clearX && !clearY) hits++;
      }
      const cost = hits * 1000 + Math.abs(dx) + Math.abs(dy) * 3;
      if (cost < best.cost) best = { x, dy, cost };
    }
  }
  return { x: best.x, dy: best.dy };
}

export function Stage({ prev, cur, lf, frame }: { prev: Scene; cur: Scene; lf: number; frame: number }) {
  const { fps } = useVideoConfig();
  const p = clamp01(spring({ frame: lf, fps, config: MOVE })); // 0 at the start of the step, 1 once everything has arrived
  const pop = (delay: number) => spring({ frame: lf - delay, fps, config: POP }); // overshoots a little, for things that appear
  const gone = clamp01(lf / 10); // how far things that leave have faded

  // ---- columns ------------------------------------------------------------------------------------------------------------
  const boxes0 = boxesOf(prev);
  const boxes1 = boxesOf(cur);
  const n0 = boxes0.length;
  const n1 = boxes1.length;
  const col0 = new Map(boxes0.map((b, i) => [b.id, i]));
  const col1 = new Map(boxes1.map((b, i) => [b.id, i]));
  const max0 = Math.max(1, ...boxes0.map((b) => b.value));
  const max1 = Math.max(1, ...boxes1.map((b) => b.value));
  const px = (v: number, max: number) => (v / max) * LAYOUT.barsHeight;
  const x0 = (id: string) => columnX(col0.get(id) ?? 0, n0);
  const x1 = (id: string) => columnX(col1.get(id) ?? 0, n1);
  const b0 = byId(boxes0);
  const b1 = byId(boxes1);
  const boxIds = [...boxes1.map((b) => b.id), ...boxes0.filter((b) => !b1.has(b.id)).map((b) => b.id)];

  // ---- bands (water, ranges): drawn first so the boxes stand in front of them -------------------------------------------------
  const bands0 = byId(kindList(prev, "band"));
  const bands1 = byId(kindList(cur, "band"));
  const bandIds = [...bands1.keys(), ...[...bands0.keys()].filter((id) => !bands1.has(id))];
  // where each box's number sits at progress q (0 = the previous picture, 1 = this one): a band's label keeps clear of them
  const numbersAt = (q: number) =>
    boxIds.map((id) => {
      const a = b0.get(id);
      const b = b1.get(id);
      const both = a && b;
      const cx = both ? lerp(x0(id), x1(id), q) : b ? x1(id) : x0(id);
      const h = both ? lerp(px(a.value, max0), px(b.value, max1), q) : b ? px(b.value, max1) : px(a!.value, max0);
      const text = (b ?? a)!.label ?? String((b ?? a)!.value);
      const top = LAYOUT.base - h + (h < 40 ? -30 : 8);
      return { cx, w: text.length * 14 + 10, top, bottom: top + 28 };
    });
  const bandViews = bandIds.map((id) => {
    const a = bands0.get(id);
    const b = bands1.get(id);
    const both = a && b;
    const t0 = toneOf(a ?? b);
    const t1 = toneOf(b ?? a);
    const left0 = a ? Math.min(x0(a.from), x0(a.to)) : 0;
    const right0 = a ? Math.max(x0(a.from), x0(a.to)) : 0;
    const left1 = b ? Math.min(x1(b.from), x1(b.to)) : 0;
    const right1 = b ? Math.max(x1(b.from), x1(b.to)) : 0;
    const level0 = a ? px(a.level, max0) : 0;
    const level1 = b ? px(b.level, max1) : 0;
    const left = both ? lerp(left0, left1, p) : b ? left1 : left0;
    const right = both ? lerp(right0, right1, p) : b ? right1 : right0;
    const grow = both ? p : b ? clamp01(pop(6)) : 1 - gone; // water rises when it appears, drains when it goes
    const level = both ? lerp(level0, level1, p) : b ? level1 * pop(6) : level0 * (1 - gone);
    const s0 = a ? placeLabel(left0, right0, LAYOUT.base - level0, a.label ?? "", numbersAt(0)) : null;
    const s1 = b ? placeLabel(left1, right1, LAYOUT.base - level1, b.label ?? a?.label ?? "", numbersAt(1)) : null;
    const spot = s0 && s1 ? { x: lerp(s0.x, s1.x, p), dy: lerp(s0.dy, s1.dy, p) } : (s1 ?? s0)!;
    return { id, left, right, level: Math.max(0, level), grow, a, b, both: !!both, t0, t1, spot };
  });

  return (
    <div style={fill({ inset: 0 })}>
      {/* the floor (only under boxes) */}
      {(n0 > 0 || n1 > 0) && <div style={fill({ left: LAYOUT.x0 - 20, width: LAYOUT.width + 40, top: LAYOUT.base, height: 2, background: "linear-gradient(90deg, transparent, rgba(203,213,225,0.35), transparent)" })} />}

      <Diagram prev={prev} cur={cur} lf={lf} frame={frame} />
      <Canvas prev={prev} cur={cur} lf={lf} frame={frame} />

      <svg width={WIDTH} height={HEIGHT} style={fill({ left: 0, top: 0 })} aria-hidden>
        <defs>
          {bandViews.map((v) => (
            <linearGradient key={v.id} id={`water-${v.id}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor={tone(v.t0, v.t1, "water", p)} stopOpacity={0.34} />
              <stop offset="1" stopColor={tone(v.t0, v.t1, "water", p)} stopOpacity={0.07} />
            </linearGradient>
          ))}
        </defs>
        {bandViews.map((v) => {
          const top = LAYOUT.base - v.level;
          const amp = Math.min(2.6, v.level * 0.12);
          const wave = (x: number) => top + Math.sin(x * 0.045 + frame * 0.13) * amp;
          const pts: string[] = [];
          for (let x = v.left; x <= v.right; x += 10) pts.push(`${x.toFixed(1)},${wave(x).toFixed(1)}`);
          pts.push(`${v.right.toFixed(1)},${wave(v.right).toFixed(1)}`);
          const color = tone(v.t0, v.t1, "water", p);
          return (
            <g key={v.id} data-node={v.id} data-kind="band" opacity={clamp01(v.grow * 1.6)}>
              <polygon points={`${v.left},${LAYOUT.base} ${pts.join(" ")} ${v.right},${LAYOUT.base}`} fill={`url(#water-${v.id})`} />
              <polyline points={pts.join(" ")} fill="none" stroke={color} strokeWidth={2.5} strokeLinejoin="round" opacity={0.95} />
              <line x1={v.left} x2={v.left} y1={LAYOUT.base} y2={top} stroke={color} strokeWidth={1.5} strokeDasharray="6 7" opacity={0.6} />
              <line x1={v.right} x2={v.right} y1={LAYOUT.base} y2={top} stroke={color} strokeWidth={1.5} strokeDasharray="6 7" opacity={0.6} />
            </g>
          );
        })}
      </svg>

      {/* boxes */}
      {boxIds.map((id) => {
        const a = b0.get(id);
        const b = b1.get(id);
        const both = a && b;
        const i1 = col1.get(id) ?? 0;
        const t0 = toneOf(a ?? b);
        const t1 = toneOf(b ?? a);
        const own = pop(i1 * 2.2); // a new box grows in after the one before it
        const cx = both ? lerp(x0(id), x1(id), p) : b ? x1(id) : x0(id);
        const w = both ? lerp(barWidth(n0), barWidth(n1), p) : b ? barWidth(n1) : barWidth(n0);
        const h = both ? lerp(px(a.value, max0), px(b.value, max1), p) : b ? px(b.value, max1) * own : px(a!.value, max0) * (1 - gone);
        const dim0 = t0 === "dim" ? 0.55 : 1;
        const dim1 = t1 === "dim" ? 0.55 : 1;
        const opacity = both ? lerp(dim0, dim1, p) : b ? clamp01(own * 2) * dim1 : (1 - gone) * dim0;
        const lit = both && t0 !== t1 ? Math.sin(Math.PI * clamp01(lf / (fps * 0.95))) : 0; // a box that changes colour flares as it does
        const shown = b?.label ?? a?.label;
        const value = both ? Math.round(lerp(a.value, b.value, p)) : b ? Math.round(b.value * clamp01(own)) : a!.value;
        const label = shown ?? String(value);
        const outside = h < 40; // too low for its number inside: it sits above
        return (
          <div key={id} data-node={id} data-kind="box" data-tone={t1} style={fill({ left: cx - w / 2, top: LAYOUT.base - h, width: w, height: Math.max(0, h), opacity })}>
            <div
              style={{
                position: "absolute",
                inset: 0,
                borderRadius: "11px 11px 3px 3px",
                background: tone(t0, t1, "fill", p),
                borderStyle: "solid",
                borderWidth: "2.5px 2.5px 0 2.5px",
                borderColor: tone(t0, t1, "edge", p),
                boxShadow: `inset 0 2px 0 rgba(255,255,255,0.14), 0 0 ${(lit * 30).toFixed(1)}px ${(lit * 5).toFixed(1)}px ${tone(t0, t1, "glow", p).replace(/[\d.]+\)$/, `${(lit * 0.75).toFixed(2)})`)}`,
              }}
            />
            {label !== "" && (
              <div style={{ position: "absolute", left: 0, right: 0, top: outside ? -30 : 8, textAlign: "center", fontFamily: MONO, fontWeight: 800, fontSize: 23, color: tone(t0, t1, "ink", p) }}>{label}</div>
            )}
          </div>
        );
      })}

      {/* position under every box */}
      {boxIds.map((id) => {
        const a = b0.get(id);
        const b = b1.get(id);
        const text = (b ?? a)?.caption;
        if (!text) return null;
        const cx = a && b ? lerp(x0(id), x1(id), p) : b ? x1(id) : x0(id);
        return (
          <div key={id} style={fill({ left: cx - 30, width: 60, top: LAYOUT.indexY, textAlign: "center", fontFamily: MONO, fontSize: 16, color: "rgba(148,163,184,0.75)", opacity: a && b ? 1 : b ? clamp01(pop(4)) : 1 - gone })}>
            {text}
          </div>
        );
      })}

      {/* the labels of the bands sit on their surface, in front of the boxes */}
      {bandViews.map((v) => {
        const label0 = v.a?.label ?? "";
        const label1 = v.b?.label ?? label0;
        if (!label0 && !label1) return null;
        const top = LAYOUT.base - v.level;
        const cross = v.both && label0 !== label1;
        const swap = clamp01((p - 0.35) / 0.3);
        return (
          <div key={v.id} style={fill({ left: v.spot.x, top: top + v.spot.dy, transform: "translate(-50%, -50%)", opacity: clamp01(v.grow * 1.6) })}>
            <div style={{ padding: "5px 15px", borderRadius: 999, border: `2px solid ${tone(v.t0, v.t1, "water", p)}`, background: "rgba(7,10,20,0.92)", color: tone(v.t0, v.t1, "water", p), fontFamily: MONO, fontWeight: 800, fontSize: 21, whiteSpace: "nowrap", boxShadow: "0 6px 22px rgba(0,0,0,0.45)" }}>
              {cross ? (swap < 0.5 ? label0 : label1) : label1}
            </div>
          </div>
        );
      })}

      {/* pointers */}
      {(() => {
        // only the pointers at a box: the ones at a node or a cell are drawn by the canvas
        const pt0 = byId(kindList(prev, "pointer").filter((q) => col0.has(q.at)));
        const pt1 = byId(kindList(cur, "pointer").filter((q) => col1.has(q.at)));
        const ids = [...pt1.keys(), ...[...pt0.keys()].filter((id) => !pt1.has(id))];
        // two pointers on one box stand side by side
        const shift = (scene: Scene, list: Map<string, Of<"pointer">>, id: string) => {
          const me = list.get(id);
          if (!me) return 0;
          const same = [...list.values()].filter((q) => q.at === me.at);
          return (same.findIndex((q) => q.id === id) - (same.length - 1) / 2) * 38;
        };
        return ids.map((id, k) => {
          const a = pt0.get(id);
          const b = pt1.get(id);
          const both = a && b;
          const t0 = toneOf(a ?? b);
          const t1 = toneOf(b ?? a);
          const cx = both ? lerp(x0(a.at) + shift(prev, pt0, id), x1(b.at) + shift(cur, pt1, id), p) : b ? x1(b.at) + shift(cur, pt1, id) : x0(a!.at) + shift(prev, pt0, id);
          const enter = pop(8 + k * 3);
          const y = LAYOUT.pointerY + (b && !a ? (1 - clamp01(enter)) * -26 : 0) + (!b ? gone * 12 : 0) + Math.sin(frame * 0.14 + k * 1.7) * 2.5;
          const opacity = b && !a ? clamp01(enter * 1.5) : !b ? 1 - gone : 1;
          const color = tone(t0, t1, "edge", p);
          return (
            <div key={id} data-node={id} data-kind="pointer" style={fill({ left: cx - 30, width: 60, top: y, opacity, display: "flex", flexDirection: "column", alignItems: "center", color })}>
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <path d="M12 20V5M5.5 11.5 12 5l6.5 6.5" />
              </svg>
              <div style={{ marginTop: 2, padding: "1px 11px", borderRadius: 9, border: `2px solid ${color}`, background: "rgba(7,10,20,0.9)", fontWeight: 800, fontSize: 19, lineHeight: "26px" }}>{(b ?? a)!.label}</div>
            </div>
          );
        });
      })()}

      {/* lines of text */}
      {(() => {
        const t0 = kindList(prev, "text");
        const t1 = kindList(cur, "text");
        const m0 = byId(t0);
        const m1 = byId(t1);
        const ids = [...t1.map((t) => t.id), ...t0.filter((t) => !m1.has(t.id)).map((t) => t.id)];
        return ids.map((id) => {
          const a = m0.get(id);
          const b = m1.get(id);
          const slot = (list: Of<"text">[]) => list.findIndex((t) => t.id === id);
          const y0 = LAYOUT.textY + slot(t0) * LAYOUT.textGap;
          const y1 = LAYOUT.textY + slot(t1) * LAYOUT.textGap;
          const y = a && b ? lerp(y0, y1, p) : b ? y1 + (1 - clamp01(pop(10))) * 14 : y0;
          const changed = a && b && a.text !== b.text;
          const color = tone(toneOf(a ?? b), toneOf(b ?? a), "ink", p);
          const base: CSSProperties = { left: LAYOUT.x0, width: LAYOUT.width, top: y, textAlign: "center", fontSize: 25, fontWeight: 600, color, lineHeight: "30px", whiteSpace: "nowrap" };
          const opacity = a && b ? 1 : b ? clamp01(pop(10) * 1.5) : 1 - gone;
          return (
            <Fragment key={id}>
              {changed ? (
                <>
                  <div data-node={id} data-kind="text" style={fill({ ...base, opacity: 1 - clamp01(p * 2.2) })}>
                    <Rich text={a.text} />
                  </div>
                  <div style={fill({ ...base, opacity: clamp01(p * 2.2 - 0.9), transform: `translateY(${(1 - clamp01(p * 1.4)) * 8}px)` })}>
                    <Rich text={b.text} />
                  </div>
                </>
              ) : (
                <div data-node={id} data-kind="text" style={fill({ ...base, opacity })}>
                  <Rich text={(b ?? a)!.text} />
                </div>
              )}
            </Fragment>
          );
        });
      })()}

      {/* variables */}
      {(() => {
        const c0 = byId(kindList(prev, "chip"));
        const list = kindList(cur, "chip");
        return (
          <div style={fill({ left: 40, width: WIDTH - 80, top: LAYOUT.chipY, display: "flex", justifyContent: "center", gap: 12 })}>
            {list.map((c, k) => {
              const a = c0.get(c.id);
              const enter = pop(12 + k * 3);
              const numeric = a && /^-?\d+$/.test(a.value) && /^-?\d+$/.test(c.value);
              const changed = a && a.value !== c.value;
              const shown = numeric ? String(Math.round(lerp(Number(a.value), Number(c.value), p))) : changed && p < 0.5 ? a!.value : c.value;
              const bump = changed ? 1 + 0.16 * Math.sin(Math.PI * clamp01(lf / (fps * 0.7))) : 1;
              const t0 = toneOf(a ?? c);
              const t1 = toneOf(c);
              return (
                <div
                  key={c.id}
                  data-node={c.id}
                  data-kind="chip"
                  style={{
                    display: "inline-flex",
                    alignItems: "baseline",
                    gap: 8,
                    padding: "5px 15px",
                    whiteSpace: "nowrap",
                    borderRadius: 999,
                    background: "rgba(255,255,255,0.06)",
                    border: `1.5px solid ${changed ? tone(t0, t1 === "neutral" ? "good" : t1, "edge", p) : "rgba(255,255,255,0.14)"}`,
                    fontFamily: MONO,
                    fontSize: 20,
                    opacity: a ? 1 : clamp01(enter * 1.5),
                    transform: `scale(${a ? bump : 0.7 + 0.3 * enter})`,
                  }}
                >
                  <span style={{ color: "rgba(148,163,184,0.9)" }}>{c.label}</span>
                  <span style={{ fontWeight: 800, color: t1 === "neutral" ? "#f1f5f9" : PAL[t1].edge }}>{shown}</span>
                </div>
              );
            })}
          </div>
        );
      })()}
    </div>
  );
}
