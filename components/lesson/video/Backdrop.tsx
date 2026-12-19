import { FONT, HEIGHT, MONO, WIDTH } from "./palette";

// The background of the video and the small marks at its edges: a slowly drifting glow, a dot grid that moves under the
// picture, a vignette, the title and step count at the top and a progress line at the bottom.

export function Backdrop({ frame }: { frame: number }) {
  const t = frame / 30;
  return (
    <div style={{ position: "absolute", inset: 0, background: "#070a14" }}>
      <div style={{ position: "absolute", inset: 0, background: `radial-gradient(760px 520px at ${18 + Math.sin(t / 5) * 5}% ${14 + Math.cos(t / 6) * 5}%, rgba(99,102,241,0.30), transparent 62%)` }} />
      <div style={{ position: "absolute", inset: 0, background: `radial-gradient(720px 520px at ${84 + Math.cos(t / 7) * 5}% ${92 + Math.sin(t / 5) * 4}%, rgba(168,85,247,0.2), transparent 62%)` }} />
      <div style={{ position: "absolute", inset: 0, backgroundImage: "radial-gradient(rgba(255,255,255,0.075) 1.2px, transparent 1.3px)", backgroundSize: "34px 34px", backgroundPosition: `${frame * 0.25}px ${frame * 0.12}px` }} />
      <div style={{ position: "absolute", inset: 0, background: "radial-gradient(ellipse at 50% 45%, transparent 52%, rgba(0,0,0,0.6) 100%)" }} />
    </div>
  );
}

export function Hud({ title, step, steps, frame, total, show }: { title: string; step: number; steps: number; frame: number; total: number; show: boolean }) {
  return (
    <>
      <div style={{ position: "absolute", left: 44, top: 26, right: 44, display: "flex", alignItems: "center", justifyContent: "space-between", opacity: show ? 1 : 0, fontFamily: FONT }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, fontSize: 21, fontWeight: 700, color: "rgba(226,232,240,0.88)" }}>
          <span style={{ width: 11, height: 11, borderRadius: 99, background: "#818cf8", boxShadow: "0 0 14px 2px rgba(129,140,248,0.8)" }} />
          {title}
        </div>
        <div style={{ fontFamily: MONO, fontSize: 19, color: "rgba(148,163,184,0.9)" }}>
          {step + 1} / {steps}
        </div>
      </div>
      <div style={{ position: "absolute", left: 0, bottom: 0, height: 5, width: WIDTH, background: "rgba(255,255,255,0.07)" }}>
        <div style={{ height: 5, width: (WIDTH * frame) / Math.max(1, total - 1), background: "linear-gradient(90deg, #6366f1, #a855f7)", borderRadius: "0 3px 3px 0" }} />
      </div>
      <div style={{ position: "absolute", width: 0, height: HEIGHT }} />
    </>
  );
}
