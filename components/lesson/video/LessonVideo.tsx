import { useMemo } from "react";
import { AbsoluteFill, Html5Audio, Sequence, useCurrentFrame } from "remotion";
import { allScenes, emptyScene } from "@/lib/lesson/scene";
import { isSlides } from "@/lib/lesson/types";
import { locate, type Timeline } from "@/lib/lesson/timeline";
import type { AnyLesson as Lesson } from "@/lib/lesson/types";
import { Backdrop, Hud } from "./Backdrop";
import { Captions } from "./Captions";
import { IntroCard, OutroCard } from "./Cards";
import { SlideStage } from "./SlideStage";
import { Stage } from "./Stage";
import { FONT } from "./palette";

// The lesson as a video (a Remotion composition): the same data the step player uses, drawn as a function of the frame.
// `timeline` says which frames belong to which step and where every word is said (lib/lesson/timeline.ts).

export type LessonVideoProps = { lesson: Lesson; timeline: Timeline };

export function LessonVideo({ lesson, timeline }: LessonVideoProps) {
  const frame = useCurrentFrame();
  const scenes = useMemo(() => (isSlides(lesson) ? [] : allScenes(lesson)), [lesson]);
  const where = locate(timeline, frame);

  const empty = emptyScene();
  const lastScene = scenes[scenes.length - 1];
  const index = where.kind === "step" ? where.index : where.kind === "outro" ? lesson.steps.length - 1 : 0;
  const span = where.kind === "step" ? timeline.steps[where.index] : null;
  const prev = where.kind === "step" ? (where.index > 0 ? scenes[where.index - 1] : empty) : where.kind === "outro" ? lastScene : empty;
  const cur = where.kind === "step" ? scenes[where.index] : where.kind === "outro" ? lastScene : empty;
  const local = where.kind === "step" ? where.local : 9999;

  // a slow breathing of the whole picture, continuous across steps, so a held picture is never a still image
  const breathe = 1.012 + 0.011 * Math.sin(frame / 95);
  const drift = Math.sin(frame / 140) * 4;

  return (
    <AbsoluteFill style={{ overflow: "hidden", fontFamily: FONT, color: "#e2e8f0" }}>
      <Backdrop frame={frame} />
      {isSlides(lesson) ? (
        // the slide before, the one playing and the one after: the next is loaded early so it is there the moment it is needed
        [index - 1, index, index + 1]
          .filter((i) => i >= 0 && i < lesson.steps.length)
          .map((i) => <SlideStage key={i} lesson={lesson} index={i} span={timeline.steps[i]} frame={frame} role={i < index ? "prev" : i > index ? "next" : where.kind === "intro" ? "next" : "cur"} />)
      ) : (
        where.kind !== "intro" && (
          <div style={{ position: "absolute", inset: 0, transform: `translateY(${drift}px) scale(${breathe})`, transformOrigin: "50% 42%" }}>
            <Stage prev={prev} cur={cur} lf={local} frame={frame} />
          </div>
        )
      )}
      <Hud title={lesson.title} step={index} steps={lesson.steps.length} frame={frame} total={timeline.total} show={where.kind !== "intro"} />
      {span && <Captions span={span} frame={frame} />}
      {where.kind === "intro" && <IntroCard lesson={lesson} frame={frame} introFrames={timeline.introFrames} />}
      {where.kind === "outro" && <OutroCard lesson={lesson} local={where.local} outroFrames={timeline.outroFrames} />}

      {timeline.master ? (
        <Html5Audio src={timeline.master} />
      ) : (
        timeline.steps.map((s) =>
          s.url ? (
            <Sequence key={s.index} from={s.audioFrom} durationInFrames={s.audioFrames + 2} premountFor={45} style={{ pointerEvents: "none" }}>
              <Html5Audio src={s.url} />
            </Sequence>
          ) : null,
        )
      )}
    </AbsoluteFill>
  );
}
