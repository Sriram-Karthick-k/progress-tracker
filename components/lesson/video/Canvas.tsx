import { spring, useVideoConfig } from "remotion";
import { CANVAS, cellCentre, edgeEnds, gridOf, nodeRadius, pointAt, sizeOf, type Pt } from "@/lib/lesson/canvas";
import { cellsOf, edgesOf, nodesOf, shapesOf } from "@/lib/lesson/scene";
import type { Scene, SceneNode, Tone } from "@/lib/lesson/types";
import { FONT, HEIGHT, MONO, WIDTH, clamp01, lerp, tone } from "./palette";

// The canvas of a step as a picture: graphs and trees (nodes and edges), tables (cells) and free shapes. A pure function of
// the frame, like Stage and Diagram: what is new grows in, what moved glides, a changed colour flares, a new edge draws itself.

const MOVE = { damping: 22, stiffness: 120, mass: 0.9 };
const POP = { damping: 13, stiffness: 140, mass: 0.8 };
const DRAW = { damping: 20, stiffness: 90, mass: 1 };

type Of<K extends SceneNode["kind"]> = Extract<SceneNode, { kind: K }>;
const byId = <T extends { id: string }>(list: T[]) => new Map(list.map((x) => [x.id, x]));
const toneOf = (n?: { tone?: Tone }): Tone => n?.tone ?? "neutral";
const alpha = (rgba: string, a: number) => rgba.replace(/[\d.]+\)$/, `${a.toFixed(2)})`);
const dimmed = (t: Tone) => (t === "dim" ? 0.5 : 1);
const mid = (a: Pt, b: Pt): Pt => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const mix = (a: Pt, b: Pt, t: number): Pt => ({ x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t) });

/** The three corners of an arrow head with its tip at `tip`, for a line that runs from `from`. */
function head(tip: Pt, from: Pt, size = 13): string {
  const angle = Math.atan2(tip.y - from.y, tip.x - from.x);
  const a1 = angle + 2.65;
  const a2 = angle - 2.65;
  return `${tip.x},${tip.y} ${tip.x + Math.cos(a1) * size},${tip.y + Math.sin(a1) * size} ${tip.x + Math.cos(a2) * size},${tip.y + Math.sin(a2) * size}`;
}

export function Canvas({ prev, cur, lf, frame }: { prev: Scene; cur: Scene; lf: number; frame: number }) {
  const { fps } = useVideoConfig();
  const sp = (delay: number, config: typeof MOVE) => clamp01(spring({ frame: lf - delay, fps, config }));
  const p = sp(0, MOVE);
  const pop = (delay: number) => spring({ frame: lf - delay, fps, config: POP });
  const gone = clamp01(lf / 10);

  const nodes0 = nodesOf(prev);
  const nodes1 = nodesOf(cur);
  const cells0 = cellsOf(prev);
  const cells1 = cellsOf(cur);
  const edges0 = edgesOf(prev);
  const edges1 = edgesOf(cur);
  const shapes0 = shapesOf(prev);
  const shapes1 = shapesOf(cur);
  const pointers = (scene: Scene) => scene.nodes.filter((n): n is Of<"pointer"> => n.kind === "pointer" && scene.nodes.some((t) => t.id === n.at && (t.kind === "node" || t.kind === "cell")));
  const ptr0 = pointers(prev);
  const ptr1 = pointers(cur);
  if (nodes0.length + nodes1.length + cells0.length + cells1.length + edges0.length + edges1.length + shapes0.length + shapes1.length + ptr0.length + ptr1.length === 0) return null;

  const n0 = byId(nodes0);
  const n1 = byId(nodes1);
  const nodeIds = [...nodes1.map((n) => n.id), ...nodes0.filter((n) => !n1.has(n.id)).map((n) => n.id)];
  const g0 = gridOf(cells0);
  const g1 = gridOf(cells1);
  const c0 = byId(cells0);
  const c1 = byId(cells1);
  const cellIds = [...cells1.map((c) => c.id), ...cells0.filter((c) => !c1.has(c.id)).map((c) => c.id)];
  const cellSize = g0 && g1 ? lerp(g0.size, g1.size, p) : (g1 ?? g0)?.size ?? 0;

  /** Where a node is drawn right now (gliding from where it was to where it is). */
  const nodePos = (id: string): Pt => {
    const a = n0.get(id);
    const b = n1.get(id);
    const A = a ? pointAt(a.x, a.y) : null;
    const B = b ? pointAt(b.x, b.y) : null;
    return A && B ? mix(A, B, p) : (B ?? A)!;
  };
  const cellPos = (id: string): Pt => {
    const a = c0.get(id);
    const b = c1.get(id);
    const A = a && g0 ? cellCentre(g0, a.row, a.col) : null;
    const B = b && g1 ? cellCentre(g1, b.row, b.col) : null;
    return A && B ? mix(A, B, p) : (B ?? A)!;
  };
  /** Where a pointer's target is, and how far its body reaches from the middle. */
  const anchor = (id: string): { at: Pt; r: number } | null => {
    if (n0.has(id) || n1.has(id)) return { at: nodePos(id), r: nodeRadius((n1.get(id) ?? n0.get(id))!.shape) };
    if (c0.has(id) || c1.has(id)) return { at: cellPos(id), r: cellSize / 2 };
    return null;
  };

  // ---- shapes (behind everything else) --------------------------------------------------------------------------------------
  const s0 = byId(shapes0);
  const s1 = byId(shapes1);
  const shapeIds = [...shapes1.map((s) => s.id), ...shapes0.filter((s) => !s1.has(s.id)).map((s) => s.id)];
  const freshShapes = shapes1.filter((s) => !s0.has(s.id)).map((s) => s.id);
  const shapeViews = shapeIds.map((id) => {
    const a = s0.get(id);
    const b = s1.get(id);
    const ref = b ?? a!;
    const num = (k: "x" | "y" | "w" | "h" | "x2" | "y2") => {
      const va = a?.[k] ?? b?.[k] ?? 0;
      const vb = b?.[k] ?? a?.[k] ?? 0;
      return lerp(va, vb, a && b ? p : 1);
    };
    const A = pointAt(num("x"), num("y"));
    const B = pointAt(num("x2"), num("y2"));
    const size = sizeOf(num("w"), num("h"));
    const enter = a ? 1 : pop(freshShapes.indexOf(id) * 3);
    const grow = a ? 1 : sp(6 + freshShapes.indexOf(id) * 3, DRAW);
    const t0 = toneOf(a ?? b);
    const t1 = toneOf(b ?? a);
    const opacity = (b ? (a ? 1 : clamp01(enter * 1.6)) : 1 - gone) * lerp(dimmed(t0), dimmed(t1), p);
    return { id, a, b, ref, A, B, size, grow, enter, t0, t1, opacity };
  });

  // ---- edges ------------------------------------------------------------------------------------------------------------------
  const e0 = byId(edges0);
  const e1 = byId(edges1);
  const edgeIds = [...edges1.map((e) => e.id), ...edges0.filter((e) => !e1.has(e.id)).map((e) => e.id)];
  const freshEdges = edges1.filter((e) => !e0.has(e.id)).map((e) => e.id);
  const edgeViews = edgeIds.flatMap((id) => {
    const a = e0.get(id);
    const b = e1.get(id);
    const ref = b ?? a!;
    const from = anchor(ref.from);
    const to = anchor(ref.to);
    if (!from || !to) return [];
    const ends = edgeEnds(from.at, from.r, to.at, to.r);
    const grow = a ? 1 : sp(8 + freshEdges.indexOf(id) * 3, DRAW);
    return [{ id, a, b, ref, P: ends.from, Q: ends.to, grow, t0: toneOf(a ?? b), t1: toneOf(b ?? a) }];
  });

  return (
    <div style={{ position: "absolute", inset: 0 }}>
      <svg width={WIDTH} height={HEIGHT} style={{ position: "absolute", left: 0, top: 0 }} aria-hidden>
        {shapeViews.map((v) => {
          const stroke = tone(v.t0, v.t1, "edge", p);
          const fillColor = tone(v.t0, v.t1, "fill", p);
          const dash = v.ref.dashed ? "10 9" : undefined;
          if (v.ref.shape === "rect" || v.ref.shape === "ellipse") {
            const w = v.size.w * (0.9 + 0.1 * clamp01(v.enter));
            const h = v.size.h * (0.9 + 0.1 * clamp01(v.enter));
            return (
              <g key={v.id} data-node={v.id} data-kind="shape" opacity={v.opacity}>
                {v.ref.shape === "rect" ? (
                  <>
                    <rect x={v.A.x - w / 2} y={v.A.y - h / 2} width={w} height={h} rx={16} fill="#0c1120" />
                    <rect x={v.A.x - w / 2} y={v.A.y - h / 2} width={w} height={h} rx={16} fill={fillColor} stroke={stroke} strokeWidth={2.5} strokeDasharray={dash} />
                  </>
                ) : (
                  <>
                    <ellipse cx={v.A.x} cy={v.A.y} rx={w / 2} ry={h / 2} fill="#0c1120" />
                    <ellipse cx={v.A.x} cy={v.A.y} rx={w / 2} ry={h / 2} fill={fillColor} stroke={stroke} strokeWidth={2.5} strokeDasharray={dash} />
                  </>
                )}
              </g>
            );
          }
          if (v.ref.shape === "line" || v.ref.shape === "arrow") {
            const E = mix(v.A, v.B, v.grow);
            return (
              <g key={v.id} data-node={v.id} data-kind="shape" opacity={v.opacity}>
                <line x1={v.A.x} y1={v.A.y} x2={E.x} y2={E.y} stroke={stroke} strokeWidth={3.5} strokeLinecap="round" strokeDasharray={dash} strokeDashoffset={dash ? -frame * 1.1 : undefined} />
                {v.ref.shape === "arrow" && <polygon points={head(v.B, v.A, 15)} fill={stroke} opacity={clamp01((v.grow - 0.85) * 6.7)} />}
              </g>
            );
          }
          return null;
        })}

        {edgeViews.map((v) => {
          const color = tone(v.t0, v.t1, "edge", p);
          const E = mix(v.P, v.Q, v.grow);
          const arrows = v.ref.arrows ?? "none";
          const opacity = (v.b ? 1 : 1 - gone) * lerp(dimmed(v.t0), dimmed(v.t1), p);
          const strong = v.t1 === "good" || v.t1 === "accent";
          const headOpacity = clamp01((v.grow - 0.85) * 6.7);
          return (
            <g key={v.id} data-node={v.id} data-kind="edge" data-tone={v.t1} opacity={opacity}>
              <line x1={v.P.x} y1={v.P.y} x2={E.x} y2={E.y} stroke={color} strokeWidth={strong ? 5 : 3.5} strokeLinecap="round" strokeDasharray={v.ref.dashed ? "10 9" : undefined} strokeDashoffset={v.ref.dashed ? -frame * 1.1 : undefined} />
              {(arrows === "to" || arrows === "both") && <polygon points={head(v.Q, v.P)} fill={color} opacity={headOpacity} />}
              {arrows === "both" && <polygon points={head(v.P, v.Q)} fill={color} opacity={headOpacity} />}
            </g>
          );
        })}
      </svg>

      {/* text on shapes: the label of a rect or an ellipse, the words beside a line, a free label */}
      {shapeViews.map((v) => {
        const text = v.ref.text;
        if (!text) return null;
        const at = v.ref.shape === "line" || v.ref.shape === "arrow" ? mid(v.A, v.B) : v.A;
        const free = v.ref.shape === "label";
        const color = free ? tone(v.t0, v.t1, "ink", p) : "#f1f5f9";
        const border = v.ref.shape === "line" || v.ref.shape === "arrow";
        return (
          <div key={v.id} style={{ position: "absolute", left: at.x, top: at.y, transform: `translate(-50%, -50%) scale(${free ? 0.85 + 0.15 * clamp01(v.enter) : 1})`, opacity: v.opacity * (border ? clamp01((v.grow - 0.5) * 2) : 1) }}>
            <div style={{ padding: border ? "2px 11px" : "0 4px", borderRadius: 999, border: border ? `1.5px solid ${tone(v.t0, v.t1, "edge", p)}` : undefined, background: border ? "rgba(7,10,20,0.94)" : undefined, color, fontFamily: FONT, fontWeight: free ? 750 : 650, fontSize: free ? 23 : border ? 16 : 21, whiteSpace: "nowrap" }}>{text}</div>
          </div>
        );
      })}

      {/* what an edge carries is written on it */}
      {edgeViews.map((v) => {
        if (!v.ref.label) return null;
        const at = mid(v.P, v.Q);
        const color = tone(v.t0, v.t1, "edge", p);
        return (
          <div key={v.id} style={{ position: "absolute", left: at.x, top: at.y, transform: "translate(-50%, -50%)", opacity: (v.b ? clamp01((v.grow - 0.5) * 2.2) : 1 - gone) * lerp(dimmed(v.t0), dimmed(v.t1), p) }}>
            <div style={{ padding: "2px 12px", borderRadius: 999, border: `2px solid ${color}`, background: "rgba(7,10,20,0.95)", color: "#f1f5f9", fontFamily: MONO, fontWeight: 800, fontSize: 20, whiteSpace: "nowrap" }}>{v.ref.label}</div>
          </div>
        );
      })}

      {/* nodes */}
      {nodeIds.map((id, k) => {
        const a = n0.get(id);
        const b = n1.get(id);
        const ref = b ?? a!;
        const at = nodePos(id);
        const t0 = toneOf(a ?? b);
        const t1 = toneOf(b ?? a);
        const enter = a ? 1 : pop(k * 2);
        const opacity = (b ? (a ? 1 : clamp01(enter * 1.6)) : 1 - gone) * lerp(dimmed(t0), dimmed(t1), a && b ? p : 1);
        const scale = a && b ? 1 : b ? 0.6 + 0.4 * enter : 1 - 0.1 * gone;
        const flare = a && b && t0 !== t1 ? Math.sin(Math.PI * clamp01(lf / (fps * 0.95))) : 0;
        const r = nodeRadius(ref.shape);
        const d = r * 2;
        const label = (a && b && a.label !== b.label ? (p < 0.5 ? a.label : b.label) : ref.label) ?? "";
        const size = Math.min(26, 50 / (Math.max(2, label.length) * 0.62));
        const sub = ref.sub;
        const body = ref.shape === "diamond" ? `${r},1 ${d - 1},${r} ${r},${d - 1} 1,${r}` : null;
        const fillTone = tone(t0, t1, "fill", p);
        const edge = tone(t0, t1, "edge", p);
        const glow = alpha(tone(t0, t1, "glow", p), flare * 0.85);
        return (
          <div key={id} data-node={id} data-kind="node" data-tone={t1} style={{ position: "absolute", left: at.x - r, top: at.y - r, width: d, height: d, opacity, transform: `scale(${scale})`, filter: flare > 0.02 ? `drop-shadow(0 0 ${(flare * 16).toFixed(1)}px ${glow})` : undefined }}>
            <svg width={d} height={d} viewBox={`0 0 ${d} ${d}`} style={{ position: "absolute", inset: 0, overflow: "visible" }} aria-hidden>
              {body ? (
                <>
                  <polygon points={body} fill="#0c1120" />
                  <polygon points={body} fill={fillTone} stroke={edge} strokeWidth={2.5} strokeLinejoin="round" />
                </>
              ) : ref.shape === "square" ? (
                <>
                  <rect x={1.5} y={1.5} width={d - 3} height={d - 3} rx={12} fill="#0c1120" />
                  <rect x={1.5} y={1.5} width={d - 3} height={d - 3} rx={12} fill={fillTone} stroke={edge} strokeWidth={2.5} />
                </>
              ) : (
                <>
                  <circle cx={r} cy={r} r={r - 1.5} fill="#0c1120" />
                  <circle cx={r} cy={r} r={r - 1.5} fill={fillTone} stroke={edge} strokeWidth={2.5} />
                </>
              )}
            </svg>
            <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", fontFamily: MONO, fontWeight: 800, fontSize: size, color: tone(t0, t1, "ink", p), whiteSpace: "nowrap" }}>{label}</div>
            {sub && <div style={{ position: "absolute", left: "50%", top: d + 4, transform: "translateX(-50%)", fontFamily: MONO, fontWeight: 700, fontSize: 16, color: "rgba(203,213,225,0.9)", whiteSpace: "nowrap" }}>{sub}</div>}
          </div>
        );
      })}

      {/* the cells of a table */}
      {cellIds.map((id) => {
        const a = c0.get(id);
        const b = c1.get(id);
        const ref = b ?? a!;
        const at = cellPos(id);
        const t0 = toneOf(a ?? b);
        const t1 = toneOf(b ?? a);
        const row = ref.row;
        const col = ref.col;
        const enter = a ? 1 : pop((row + col) * 1.4);
        const opacity = (b ? (a ? 1 : clamp01(enter * 1.6)) : 1 - gone) * lerp(dimmed(t0), dimmed(t1), a && b ? p : 1);
        const flare = a && b && t0 !== t1 ? Math.sin(Math.PI * clamp01(lf / (fps * 0.95))) : 0;
        const side = Math.max(8, cellSize - CANVAS.cellGap);
        const changed = !!a && !!b && a.text !== b.text;
        const text = changed ? (p < 0.5 ? a.text : b.text) : ref.text;
        const font = Math.max(11, Math.min(side * 0.42, (side - 10) / (Math.max(1, text.length) * 0.62)));
        const swap = changed ? Math.abs(p - 0.5) * 2 : 1; // the text dips as it changes
        const edge = tone(t0, t1, "edge", p);
        return (
          <div
            key={id}
            data-node={id}
            data-kind="cell"
            data-tone={t1}
            style={{
              position: "absolute",
              left: at.x - side / 2,
              top: at.y - side / 2,
              width: side,
              height: side,
              opacity,
              transform: `scale(${a && b ? 1 : b ? 0.7 + 0.3 * enter : 1 - 0.1 * gone})`,
              borderRadius: Math.min(14, side * 0.18),
              border: `2px solid ${edge}`,
              backgroundImage: `linear-gradient(${tone(t0, t1, "fill", p)}, ${tone(t0, t1, "fill", p)}), linear-gradient(#0c1120, #0c1120)`,
              boxShadow: `0 0 ${(flare * 28).toFixed(1)}px ${(flare * 5).toFixed(1)}px ${alpha(tone(t0, t1, "glow", p), flare * 0.75)}`,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontFamily: MONO,
              fontWeight: 800,
              fontSize: font,
              color: tone(t0, t1, "ink", p),
              whiteSpace: "nowrap",
            }}
          >
            <span style={{ opacity: swap, transform: `scale(${0.85 + 0.15 * swap})` }}>{text}</span>
          </div>
        );
      })}

      {/* pointers at a node or a cell */}
      {(() => {
        const q0 = byId(ptr0);
        const q1 = byId(ptr1);
        const ids = [...ptr1.map((q) => q.id), ...ptr0.filter((q) => !q1.has(q.id)).map((q) => q.id)];
        // two pointers on one target stand side by side
        const shift = (list: Of<"pointer">[], id: string) => {
          const me = list.find((q) => q.id === id);
          if (!me) return 0;
          const same = list.filter((q) => q.at === me.at);
          return (same.findIndex((q) => q.id === id) - (same.length - 1) / 2) * 40;
        };
        return ids.map((id, k) => {
          const a = q0.get(id);
          const b = q1.get(id);
          const ref = b ?? a!;
          const t0 = toneOf(a ?? b);
          const t1 = toneOf(b ?? a);
          const where = (q: Of<"pointer"> | undefined, list: Of<"pointer">[]) => {
            const an = q ? anchor(q.at) : null;
            return an && q ? { x: an.at.x + shift(list, q.id), y: an.at.y, r: an.r } : null;
          };
          const A = where(a, ptr0);
          const B = where(b, ptr1);
          const here = A && B ? { x: lerp(A.x, B.x, p), y: lerp(A.y, B.y, p), r: lerp(A.r, B.r, p) } : (B ?? A);
          if (!here) return null;
          const target = B ?? A!;
          const below = target.y + target.r + 62 <= 486; // otherwise it stands above the target and points down
          const enter = pop(8 + k * 3);
          const opacity = b && !a ? clamp01(enter * 1.5) : !b ? 1 - gone : 1;
          const bob = Math.sin(frame * 0.14 + k * 1.7) * 2.5;
          const color = tone(t0, t1, "edge", p);
          const arrow = (
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
              <path d={below ? "M12 20V5M5.5 11.5 12 5l6.5 6.5" : "M12 4v15M5.5 12.5 12 19l6.5-6.5"} />
            </svg>
          );
          const pill = <div style={{ padding: "1px 11px", borderRadius: 9, border: `2px solid ${color}`, background: "rgba(7,10,20,0.9)", fontWeight: 800, fontSize: 19, lineHeight: "26px", whiteSpace: "nowrap" }}>{ref.label}</div>;
          return (
            <div key={id} data-node={id} data-kind="pointer" style={{ position: "absolute", left: here.x - 36, width: 72, top: below ? here.y + here.r + 6 + bob : here.y - here.r - 62 + bob, opacity, display: "flex", flexDirection: "column", alignItems: "center", color, gap: 2 }}>
              {below ? arrow : pill}
              {below ? pill : arrow}
            </div>
          );
        });
      })()}
    </div>
  );
}
