"use client";

// What the interviewer has said so far, kept moving with the voice. While a sentence plays, the words it has reached are
// asked for about twelve times a second, and the panel only draws again when a new word is there (lib/interview/interviewLive.ts,
// interviewerText). Nothing is scheduled while nobody is talking.

import { useEffect, useReducer, useRef } from "react";
import { interviewerText, type LiveState } from "@/lib/interview/interviewLive";

const LOOK_EVERY_MS = 80;

export function useSaid(live: LiveState, progress: () => number): string {
  const [, draw] = useReducer((n: number) => n + 1, 0);
  const latest = useRef(live);
  const drawn = useRef("");
  const text = interviewerText(live, progress());
  latest.current = live;
  drawn.current = text;

  const talking = !!live.reply?.playing;
  useEffect(() => {
    if (!talking) return;
    const id = window.setInterval(() => {
      if (interviewerText(latest.current, progress()) !== drawn.current) draw();
    }, LOOK_EVERY_MS);
    return () => window.clearInterval(id);
  }, [talking, progress]);

  return text;
}
