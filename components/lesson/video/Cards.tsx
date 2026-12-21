import { spring, useVideoConfig } from "remotion";
import type { AnyLesson as Lesson } from "@/lib/lesson/types";
import { FONT, HEIGHT, MONO, WIDTH, clamp01 } from "./palette";

// The title card the video opens with and the closing card it ends on.

const ENTER = { damping: 17, stiffness: 100, mass: 0.9 };

export function IntroCard({ lesson, frame, introFrames }: { lesson: Lesson; frame: number; introFrames: number }) {
  const { fps } = useVideoConfig();
  const at = (delay: number) => spring({ frame: frame - delay, fps, config: ENTER });
  const fade = 1 - clamp01((frame - (introFrames - 14)) / 14);
  if (fade <= 0) return null;
  return (
    <div data-testid="intro" style={{ position: "absolute", inset: 0, width: WIDTH, height: HEIGHT, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", opacity: fade, fontFamily: FONT, textAlign: "center", padding: "0 80px" }}>
      <div style={{ fontFamily: MONO, fontSize: 19, letterSpacing: 5, color: "#a5b4fc", textTransform: "uppercase", opacity: clamp01(at(0)), transform: `translateY(${(1 - at(0)) * 16}px)` }}>Lesson</div>
      <div style={{ marginTop: 16, fontSize: 68, fontWeight: 800, lineHeight: 1.08, color: "#fff", letterSpacing: -1.5, opacity: clamp01(at(5) * 1.4), transform: `translateY(${(1 - at(5)) * 34}px)` }}>{lesson.title}</div>
      <div style={{ marginTop: 22, height: 5, borderRadius: 3, width: 150 * clamp01(at(14)), background: "linear-gradient(90deg, #6366f1, #a855f7)" }} />
      <div style={{ marginTop: 24, maxWidth: 820, fontSize: 28, lineHeight: 1.4, color: "rgba(203,213,225,0.9)", opacity: clamp01(at(20) * 1.4), transform: `translateY(${(1 - at(20)) * 18}px)` }}>{lesson.summary}</div>
      <div style={{ marginTop: 30, display: "flex", gap: 12 }}>
        {(lesson.chips ?? []).map((c, i) => (
          <div key={c} style={{ padding: "7px 18px", borderRadius: 999, border: "1.5px solid rgba(255,255,255,0.18)", background: "rgba(255,255,255,0.06)", fontSize: 20, fontWeight: 600, color: "#e2e8f0", opacity: clamp01(at(28 + i * 4) * 1.5), transform: `scale(${0.8 + 0.2 * at(28 + i * 4)})` }}>
            {c}
          </div>
        ))}
      </div>
    </div>
  );
}

export function OutroCard({ lesson, local, outroFrames }: { lesson: Lesson; local: number; outroFrames: number }) {
  const { fps } = useVideoConfig();
  const at = (delay: number) => spring({ frame: local - delay, fps, config: ENTER });
  const veil = clamp01(local / 14);
  return (
    <div data-testid="outro" style={{ position: "absolute", inset: 0, width: WIDTH, height: HEIGHT, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", background: `rgba(7,10,20,${0.7 * veil})`, fontFamily: FONT, textAlign: "center" }}>
      <div style={{ width: 84, height: 84, borderRadius: 99, display: "grid", placeItems: "center", background: "rgba(16,185,129,0.22)", border: "3px solid #34d399", transform: `scale(${at(6)})`, opacity: clamp01(at(6) * 2) }}>
        <svg width="44" height="44" viewBox="0 0 24 24" fill="none" stroke="#6ee7b7" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
          <path d="M5 12.5 10 17.5 19 7" strokeDasharray="24" strokeDashoffset={24 * (1 - clamp01((local - 10) / 14))} />
        </svg>
      </div>
      <div style={{ marginTop: 26, fontSize: 46, fontWeight: 800, color: "#fff", opacity: clamp01(at(12) * 1.5), transform: `translateY(${(1 - at(12)) * 22}px)` }}>{lesson.title}</div>
      <div style={{ marginTop: 14, fontSize: 24, color: "rgba(203,213,225,0.85)", opacity: clamp01(at(18) * 1.5) }}>{(lesson.chips ?? []).join("  ·  ")}</div>
      <div style={{ marginTop: 6, height: 0, opacity: 0 }}>{outroFrames}</div>
    </div>
  );
}
