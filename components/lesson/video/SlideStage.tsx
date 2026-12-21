"use client";

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { cueTimes, slideDocument, slideVars } from "@/lib/lesson/slide";
import { FPS, HEIGHT, SECONDS, WIDTH, type StepSpan } from "@/lib/lesson/timeline";
import type { SlideLesson } from "@/lib/lesson/types";
import { connectSlide } from "./connectSlide";
import { clamp01 } from "./palette";

// A slide of a version 2 lesson: a picture the model designed in HTML, CSS and SVG, shown in a frame that cannot run scripts or load
// anything, and moved to the right moment of the voice-over on every frame.
//
// The slide's own CSS animations are paused and set to the time since its step began (`animation.currentTime`), so playing, seeking
// and replaying all show exactly the same picture for the same moment, like any other frame of the video. The parent can reach into the
// frame because it is the same origin; that is safe because `sandbox` leaves out `allow-scripts`, so nothing inside can run.

/** The @font-face rules of this page, so the text of a slide uses the same typeface as the captions. Fonts are fetched from this site only. */
function pageFonts(): string {
  try {
    return Array.from(document.styleSheets)
      .flatMap((sheet) => {
        try {
          return Array.from(sheet.cssRules);
        } catch {
          return [];
        }
      })
      .filter((rule) => rule.constructor.name === "CSSFontFaceRule")
      .map((rule) => rule.cssText)
      .join("\n");
  } catch {
    return "";
  }
}

export type Role = "prev" | "cur" | "next";

type Props = {
  lesson: SlideLesson;
  index: number;
  span: StepSpan;
  frame: number;
  /** `cur` is the step being played; `prev` is the one before it, kept for the cross-fade; `next` is loaded in advance and hidden. */
  role: Role;
};

const FADE = 7; // frames: the cross-fade between two slides

export function SlideStage({ lesson, index, span, frame, role }: Props) {
  const [fonts, setFonts] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const [rev, setRev] = useState(0); // counts the times the slide was laid out again (its fonts arrived)
  const frameRef = useRef<HTMLIFrameElement>(null);
  const step = lesson.steps[index];

  useEffect(() => setFonts(pageFonts()), []);

  const srcDoc = useMemo(() => (fonts === null ? null : slideDocument({ slide: step.slide, style: lesson.style, defs: lesson.defs, assets: lesson.assets, fontCss: fonts })), [fonts, step.slide, lesson.style, lesson.defs, lesson.assets]);
  const vars = useMemo(() => {
    const last = span.words[span.words.length - 1];
    const speech = last ? (last.to - span.audioFrom) / FPS : 0;
    const cues = step.cues ? cueTimes(span.words.map((w) => ({ text: w.text, t: (w.from - span.from) / FPS })), step.cues) : [];
    return slideVars(cues, { lead: SECONDS.lead, speech, dur: span.dur / FPS });
  }, [span, step.cues]);

  // where in the step this layer is: the current one is at the frame, the one before it has finished, the one after has not begun
  const t = role === "cur" ? Math.max(0, (frame - span.from) / FPS) : role === "prev" ? span.dur / FPS : 0;

  useLayoutEffect(() => {
    if (!ready) return;
    const doc = frameRef.current?.contentDocument;
    if (!doc?.documentElement) return;
    for (const [k, v] of Object.entries(vars)) doc.documentElement.style.setProperty(k, v);
    for (const a of doc.getAnimations()) {
      if (a.playState !== "paused") a.pause();
      a.currentTime = t * 1000;
    }
  }, [ready, vars, t, rev]);

  // the slide that arrives fades in while the one before it fades out, so a held picture never jumps
  const cross = role === "cur" ? clamp01((frame - span.from) / FADE) : role === "prev" ? 1 - clamp01((frame - (span.from + span.dur)) / FADE) : 0;
  if (srcDoc === null) return null;
  return (
    <iframe
      ref={frameRef}
      title={`Slide ${index + 1}`}
      aria-hidden
      tabIndex={-1}
      sandbox="allow-same-origin"
      srcDoc={srcDoc}
      onLoad={() => {
        const doc = frameRef.current?.contentDocument;
        if (doc) {
          connectSlide(doc);
          // a box that sizes itself to its text changes size when the font arrives: the connectors follow it
          void doc.fonts?.ready.then(() => {
            connectSlide(doc);
            setRev((r) => r + 1);
          });
        }
        setReady(true);
      }}
      data-slide={index}
      data-role={role}
      style={{ position: "absolute", left: 0, top: 0, width: WIDTH, height: HEIGHT, border: 0, background: "transparent", colorScheme: "dark", pointerEvents: "none", opacity: ready ? cross : 0 }}
    />
  );
}
