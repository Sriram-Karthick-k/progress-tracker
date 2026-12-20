// One audio track for the whole video. Pure (samples in, samples out).
//
// The video plays one `<audio>` element for the whole lesson instead of one per step: when somebody drags the seek bar across many
// steps, a player that points a few shared audio elements at a different clip for every step asks the server for a clip again
// and again; one track is fetched once and every seek is only a change of the playhead. The track is the step clips laid at the
// frame where the timeline says each voice starts (lib/lesson/timeline.ts), with silence in between and for the title and closing cards.

import { FPS, type Timeline } from "./timeline";
import { resample, type Pcm } from "./wav";

export function masterTrack(timeline: Timeline, clips: (Pcm | null)[], rate: number): Pcm {
  const total = Math.ceil((timeline.total / FPS) * rate);
  const samples = new Float32Array(total);
  timeline.steps.forEach((span, i) => {
    const clip = clips[i];
    if (!clip) return;
    const pcm = resample(clip, rate);
    const at = Math.round((span.audioFrom / FPS) * rate);
    const room = Math.max(0, Math.min(pcm.samples.length, total - at));
    samples.set(pcm.samples.subarray(0, room), at);
  });
  return { samples, rate };
}
