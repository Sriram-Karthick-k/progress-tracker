import { spring, useVideoConfig } from "remotion";
import { along, centreOf, dockOf, GRID, leave, lengthOf, type Pt } from "@/lib/lesson/diagram";
import { route } from "@/lib/lesson/graph";
import { componentsOf, linksOf, packetsOf } from "@/lib/lesson/scene";
import type { Scene, Tone } from "@/lib/lesson/types";
import { ICONS } from "../lessonIcons";
import { FONT, HEIGHT, MONO, WIDTH, clamp01, lerp, tone } from "./palette";

// A system diagram (components, links, packets) as a picture of one step: a pure function of the frame, like Stage.
// Components glide to their new places, new ones grow in, links draw themselves, and a packet whose `at` changed travels
// along the links to its new component, which lights up while it holds it.

const MOVE = { damping: 22, stiffness: 120, mass: 0.9 };
const POP = { damping: 13, stiffness: 140, mass: 0.8 };
const DRAW = { damping: 20, stiffness: 90, mass: 1 };
const TRAVEL = { damping: 26, stiffness: 62, mass: 1 };

const byId = <T extends { id: string }>(list: T[]) => new Map(list.map((x) => [x.id, x]));
const toneOf = (n?: { tone?: Tone }): Tone => n?.tone ?? "neutral";
const packetTone = (n?: { tone?: Tone }): Tone => n?.tone ?? "accent";
/** An rgba() colour with its alpha replaced. */
const alpha = (rgba: string, a: number) => rgba.replace(/[\d.]+\)$/, `${a.toFixed(2)})`);

export function Diagram({ prev, cur, lf, frame }: { prev: Scene; cur: Scene; lf: number; frame: number }) {
  const { fps } = useVideoConfig();
  const sp = (delay: number, config: typeof MOVE) => clamp01(spring({ frame: lf - delay, fps, config }));
  const p = sp(0, MOVE);
  const pop = (delay: number) => spring({ frame: lf - delay, fps, config: POP });
  const gone = clamp01(lf / 10);

  const parts0 = componentsOf(prev);
  const parts1 = componentsOf(cur);
  if (parts0.length === 0 && parts1.length === 0) return null;
  const c0 = byId(parts0);
  const c1 = byId(parts1);
  const partIds = [...parts1.map((c) => c.id), ...parts0.filter((c) => !c1.has(c.id)).map((c) => c.id)];
  const fresh = parts1.filter((c) => !c0.has(c.id)).map((c) => c.id);

  /** Where a component is drawn right now (gliding from where it was to where it is). */
  const pos = (id: string): Pt => {
    const a = c0.get(id);
    const b = c1.get(id);
    const A = a ? centreOf(a.col, a.row) : null;
    const B = b ? centreOf(b.col, b.row) : null;
    if (A && B) return { x: lerp(A.x, B.x, p), y: lerp(A.y, B.y, p) };
    return (B ?? A)!;
  };

  // ---- packets: where each waits, and how it gets from one place to the next -----------------------------------------------
  const k0 = packetsOf(prev);
  const k1 = packetsOf(cur);
  const pk0 = byId(k0);
  const pk1 = byId(k1);
  const packetIds = [...k1.map((k) => k.id), ...k0.filter((k) => !pk1.has(k.id)).map((k) => k.id)];
  const dockPos = (list: typeof k1, id: string): Pt | null => {
    const me = list.find((k) => k.id === id);
    if (!me) return null;
    const same = list.filter((k) => k.at === me.at);
    if (!(c0.has(me.at) || c1.has(me.at))) return null;
    return dockOf(pos(me.at), same.findIndex((k) => k.id === id), same.length);
  };
  const links1 = linksOf(cur);
  const travelling = packetIds.map((id) => {
    const a = pk0.get(id);
    const b = pk1.get(id);
    const from = dockPos(k0, id);
    const to = dockPos(k1, id);
    if (!a || !b || !from || !to) return { id, a, b, point: to ?? from, t: 1, moved: false };
    const moved = a.at !== b.at;
    const chain = moved ? (route(links1, a.at, b.at) ?? [a.at, b.at]) : [a.at];
    const path: Pt[] = [from];
    for (let i = 0; i + 1 < chain.length; i++) {
      const X = pos(chain[i]);
      const Y = pos(chain[i + 1]);
      path.push(leave(X, Y, 6), leave(Y, X, 6));
    }
    path.push(to);
    const t = moved ? sp(7, TRAVEL) : p;
    return { id, a, b, point: along(path, t * lengthOf(path)), t, moved };
  });
  // how busy a component is: lit while it holds a packet, fading in as the packet arrives and out as it leaves
  const busy = (id: string): number => {
    let level = 0;
    for (const k of travelling) {
      if (k.b && k.b.at === id) level = Math.max(level, k.moved ? clamp01((k.t - 0.8) * 5) : 1);
      if (k.a && k.a.at === id && k.moved) level = Math.max(level, 1 - clamp01(k.t * 5));
    }
    return level;
  };

  // ---- links ---------------------------------------------------------------------------------------------------------------
  const l0 = byId(linksOf(prev));
  const l1 = byId(links1);
  const linkIds = [...links1.map((l) => l.id), ...[...l0.keys()].filter((id) => !l1.has(id))];
  const freshLinks = links1.filter((l) => !l0.has(l.id)).map((l) => l.id);
  const linkViews = linkIds.flatMap((id) => {
    const a = l0.get(id);
    const b = l1.get(id);
    const ref = b ?? a!;
    if (!(c0.has(ref.from) || c1.has(ref.from)) || !(c0.has(ref.to) || c1.has(ref.to))) return [];
    const A = pos(ref.from);
    const B = pos(ref.to);
    const P = leave(A, B, 6);
    const Q = leave(B, A, 8);
    const grow = a ? 1 : sp(9 + freshLinks.indexOf(id) * 4, DRAW);
    return [{ id, a, b, ref, P, Q, grow, t0: toneOf(a ?? b), t1: toneOf(b ?? a) }];
  });

  return (
    <div style={{ position: "absolute", inset: 0 }}>
      <svg width={WIDTH} height={HEIGHT} style={{ position: "absolute", left: 0, top: 0 }} aria-hidden>
        {linkViews.map((v) => {
          const color = tone(v.t0, v.t1, "edge", p);
          const E = { x: lerp(v.P.x, v.Q.x, v.grow), y: lerp(v.P.y, v.Q.y, v.grow) };
          const angle = Math.atan2(v.Q.y - v.P.y, v.Q.x - v.P.x);
          const head = (at: Pt, dir: number) => {
            const s = 12;
            const a1 = angle + dir + 2.6;
            const a2 = angle + dir - 2.6;
            return `${at.x},${at.y} ${at.x + Math.cos(a1) * s},${at.y + Math.sin(a1) * s} ${at.x + Math.cos(a2) * s},${at.y + Math.sin(a2) * s}`;
          };
          const arrows = v.ref.arrows ?? "to";
          const opacity = (v.b ? 1 : 1 - gone) * (v.t1 === "dim" ? 0.45 : 1);
          const headOpacity = clamp01((v.grow - 0.85) * 6.7);
          return (
            <g key={v.id} data-node={v.id} data-kind="link" opacity={opacity}>
              <line
                x1={v.P.x}
                y1={v.P.y}
                x2={E.x}
                y2={E.y}
                stroke={color}
                strokeWidth={3}
                strokeLinecap="round"
                strokeDasharray={v.ref.dashed ? "10 9" : undefined}
                strokeDashoffset={v.ref.dashed ? -frame * 1.1 : undefined}
              />
              {arrows !== "none" && <polygon points={head(v.Q, 0)} fill={color} opacity={headOpacity} />}
              {arrows === "both" && <polygon points={head(v.P, Math.PI)} fill={color} opacity={headOpacity} />}
            </g>
          );
        })}
      </svg>

      {/* what a link carries is written on it */}
      {linkViews.map((v) => {
        if (!v.ref.label) return null;
        const mid = { x: (v.P.x + v.Q.x) / 2, y: (v.P.y + v.Q.y) / 2 };
        const color = tone(v.t0, v.t1, "edge", p);
        // on a short vertical link the label would hide the arrow, so it stands beside the line instead
        const upright = Math.abs(v.Q.y - v.P.y) > Math.abs(v.Q.x - v.P.x) * 1.2;
        return (
          <div key={v.id} style={{ position: "absolute", left: upright ? mid.x + 14 : mid.x, top: mid.y, transform: upright ? "translate(0, -50%)" : "translate(-50%, -50%)", opacity: (v.b ? clamp01((v.grow - 0.55) * 2.5) : 1 - gone) * (v.t1 === "dim" ? 0.5 : 1) }}>
            <div style={{ padding: "2px 11px", borderRadius: 999, border: `1.5px solid ${color}`, background: "rgba(7,10,20,0.94)", color: "#e2e8f0", fontFamily: FONT, fontWeight: 650, fontSize: 15, whiteSpace: "nowrap" }}>{v.ref.label}</div>
          </div>
        );
      })}

      {/* components */}
      {partIds.map((id) => {
        const a = c0.get(id);
        const b = c1.get(id);
        const ref = b ?? a!;
        const at = pos(id);
        const t0 = toneOf(a ?? b);
        const t1 = toneOf(b ?? a);
        const enter = a ? 1 : pop(fresh.indexOf(id) * 4);
        const dim0 = t0 === "dim" ? 0.5 : 1;
        const dim1 = t1 === "dim" ? 0.5 : 1;
        const opacity = (a && b ? lerp(dim0, dim1, p) : b ? clamp01(enter * 1.6) * dim1 : (1 - gone) * dim0);
        const scale = a && b ? 1 : b ? 0.72 + 0.28 * enter : 1 - 0.1 * gone;
        const glow = busy(id) * (0.65 + 0.35 * Math.sin(frame * 0.2));
        const flare = a && b && t0 !== t1 ? Math.sin(Math.PI * clamp01(lf / (fps * 0.95))) : 0;
        const lit = Math.max(glow, flare);
        const Ico = ICONS[ref.icon];
        const count0 = a?.count ?? 1;
        const count1 = b?.count ?? count0;
        const ghosts = Math.max(count0, count1) - 1;
        const label = ref.label;
        const size = Math.max(14, Math.min(19, 126 / (label.length * 0.56)));
        const fillTone = tone(t0, t1, "fill", p);
        const edge = tone(t0, t1, "edge", p);
        const ink = tone(t0, t1, "ink", p);
        const badge = count1 > 1 ? clamp01(a ? (count0 > 1 ? 1 : p) : enter) : count0 > 1 ? 1 - p : 0;
        return (
          <div key={id} data-node={id} data-kind="component" data-tone={t1} style={{ position: "absolute", left: at.x - GRID.cardW / 2, top: at.y - GRID.cardH / 2, width: GRID.cardW, height: GRID.cardH, opacity, transform: `scale(${scale})` }}>
            {Array.from({ length: ghosts }, (_, g) => {
              const i = g + 1;
              const o = lerp(i < count0 ? 1 : 0, i < count1 ? 1 : 0, a ? p : 1);
              return (
                <div
                  key={i}
                  style={{
                    position: "absolute",
                    inset: 0,
                    transform: `translate(${i * 9}px, ${-i * 9}px)`,
                    zIndex: -i,
                    opacity: o * 0.85,
                    borderRadius: 16,
                    borderStyle: "solid",
                    borderWidth: 2,
                    borderColor: edge,
                    backgroundImage: "linear-gradient(#0c1120, #0c1120)",
                  }}
                />
              );
            })}
            <div
              style={{
                position: "absolute",
                inset: 0,
                borderRadius: 16,
                borderStyle: "solid",
                borderWidth: 2,
                borderColor: edge,
                backgroundImage: `linear-gradient(${fillTone}, ${fillTone}), linear-gradient(#0c1120, #0c1120)`,
                boxShadow: `0 10px 28px rgba(0,0,0,0.45), inset 0 1px 0 rgba(255,255,255,0.13), 0 0 ${(lit * 34).toFixed(1)}px ${(lit * 6).toFixed(1)}px ${alpha(tone(t0, t1, "glow", p), lit * 0.8)}`,
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                justifyContent: "center",
                gap: 2,
                color: ink,
                fontFamily: FONT,
              }}
            >
              <Ico size={27} strokeWidth={2.1} aria-hidden />
              <div style={{ fontSize: size, fontWeight: 750, lineHeight: "22px", whiteSpace: "nowrap", color: "#f8fafc" }}>{label}</div>
              {ref.sub && <div style={{ fontFamily: MONO, fontSize: 13.5, lineHeight: "16px", color: "rgba(203,213,225,0.82)", whiteSpace: "nowrap" }}>{ref.sub}</div>}
            </div>
            {badge > 0.01 && (
              <div style={{ position: "absolute", right: -12 + Math.max(0, ghosts) * 9, top: -14 - Math.max(0, ghosts) * 9, padding: "1px 9px", borderRadius: 999, background: "#0c1120", border: `2px solid ${edge}`, color: "#f1f5f9", fontFamily: MONO, fontWeight: 800, fontSize: 16, opacity: badge, transform: `scale(${0.6 + 0.4 * badge})` }}>
                ×{count1 > 1 ? count1 : count0}
              </div>
            )}
          </div>
        );
      })}

      {/* packets travel on top of everything */}
      {travelling.map((k) => {
        if (!k.point) return null;
        const ref = k.b ?? k.a!;
        const t0 = packetTone(k.a ?? k.b);
        const t1 = packetTone(k.b ?? k.a);
        const enter = k.a ? 1 : pop(12);
        const opacity = k.b ? (k.a ? 1 : clamp01(enter * 1.6)) : 1 - gone;
        const swap = k.a && k.b && k.a.label !== k.b.label ? (p < 0.5 ? k.a.label : k.b.label) : ref.label;
        const bump = k.a && k.b && k.a.label !== k.b.label ? 1 + 0.18 * Math.sin(Math.PI * clamp01(lf / (fps * 0.7))) : 1;
        const bg = tone(t0, t1, "edge", p);
        return (
          <div key={k.id} data-node={k.id} data-kind="packet" style={{ position: "absolute", left: k.point.x, top: k.point.y + (k.b ? 0 : -10 * gone), transform: `translate(-50%, -50%) scale(${(k.a ? 1 : 0.6 + 0.4 * enter) * bump})`, opacity }}>
            <div style={{ padding: "3px 15px", borderRadius: 999, background: bg, color: "#0b1020", fontFamily: MONO, fontWeight: 800, fontSize: 16, lineHeight: "22px", whiteSpace: "nowrap", boxShadow: `0 0 18px 3px ${alpha(tone(t0, t1, "glow", p), 0.55)}, 0 4px 14px rgba(0,0,0,0.5)` }}>{swap}</div>
          </div>
        );
      })}
    </div>
  );
}

