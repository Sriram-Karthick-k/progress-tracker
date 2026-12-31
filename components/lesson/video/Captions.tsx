import { Fragment, useMemo } from "react";
import { spring, useVideoConfig } from "remotion";
import { pageWords } from "@/lib/lesson/captions";
import type { StepSpan } from "@/lib/lesson/timeline";
import { FONT, LAYOUT, WIDTH, clamp01 } from "./palette";

// The captions of a video: the line being spoken, a few words at a time, with the word that is being said lit up.
// The words' times come from the speech model's own hearing of the clip (lib/lesson/lessonMedia.ts), so the light keeps up with the voice.

const LEAD_IN = 4; // a page appears a few frames before its first word
const ACTIVE = { damping: 11, stiffness: 260, mass: 0.5 };

export function Captions({ span, frame }: { span: StepSpan; frame: number }) {
  const { fps } = useVideoConfig();
  const words = span.words;
  const pages = useMemo(() => pageWords(words.map((w) => w.text)), [words]);
  if (pages.length === 0) return null;

  const stepEnd = span.from + span.dur;
  const start = (k: number) => words[pages[k].first].from - LEAD_IN;
  const end = (k: number) => (k + 1 < pages.length ? start(k + 1) : stepEnd);
  const k = pages.findIndex((_, i) => frame >= start(i) && frame < end(i));
  if (k < 0) return null;

  const page = pages[k];
  const shown = words.slice(page.first, page.last + 1);
  let lit = -1;
  shown.forEach((w, i) => {
    if (frame >= w.from) lit = i;
  });

  const appear = clamp01((frame - start(k)) / 6);
  const leave = k === pages.length - 1 ? clamp01((stepEnd - frame) / 9) : 1; // the last page of a step fades out with it
  return (
    <div style={{ position: "absolute", left: 0, width: WIDTH, top: LAYOUT.captionTop, display: "flex", justifyContent: "center", opacity: appear * leave, transform: `translateY(${(1 - appear) * 8}px)` }}>
      <div
        data-testid="caption"
        style={{
          maxWidth: 1060,
          padding: "11px 28px 13px",
          borderRadius: 20,
          background: "rgba(8,11,22,0.82)",
          border: "1.5px solid rgba(255,255,255,0.12)",
          boxShadow: "0 14px 40px rgba(0,0,0,0.5)",
          fontFamily: FONT,
          fontSize: 33,
          fontWeight: 650,
          lineHeight: "42px",
          textAlign: "center",
        }}
      >
        {shown.map((w, i) => {
          const isLit = i === lit;
          const pop = isLit ? spring({ frame: frame - w.from, fps, config: ACTIVE }) : 1;
          return (
            <Fragment key={`${page.first + i}`}>
              {i > 0 && " "}
              <span
                data-word={isLit ? "lit" : i < lit ? "said" : "next"}
                style={{
                  display: "inline-block",
                  padding: "0 0.14em",
                  borderRadius: 10,
                  color: isLit ? "#ffffff" : i < lit ? "#e2e8f0" : "rgba(203,213,225,0.5)",
                  background: isLit ? "rgba(99,102,241,0.75)" : "transparent",
                  transform: isLit ? `scale(${1 + 0.07 * Math.min(1.3, pop)})` : "none",
                }}
              >
                {w.text}
              </span>
            </Fragment>
          );
        })}
      </div>
    </div>
  );
}
