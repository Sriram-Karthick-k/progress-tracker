// Just enough WAV handling for lesson voice clips: read the 16-bit PCM the voice engine makes, find where the speech
// is, bring it to the 16 kHz the speech model wants, and write it back out. Pure (Buffers in, Buffers out).

export type Pcm = { samples: Float32Array; rate: number };

export function decodeWav(buf: Buffer): Pcm {
  if (buf.length < 44 || buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WAVE") throw new Error("not a WAV file");
  let at = 12;
  let rate = 0;
  let channels = 1;
  let bits = 16;
  while (at + 8 <= buf.length) {
    const id = buf.toString("ascii", at, at + 4);
    const size = buf.readUInt32LE(at + 4);
    const body = at + 8;
    if (id === "fmt ") {
      if (buf.readUInt16LE(body) !== 1) throw new Error("only PCM WAV is supported");
      channels = buf.readUInt16LE(body + 2);
      rate = buf.readUInt32LE(body + 4);
      bits = buf.readUInt16LE(body + 14);
    } else if (id === "data") {
      if (bits !== 16 || !rate) throw new Error("only 16-bit PCM WAV is supported");
      const end = Math.min(buf.length, body + size);
      const frames = Math.floor((end - body) / (2 * channels));
      const samples = new Float32Array(frames);
      for (let i = 0; i < frames; i++) samples[i] = buf.readInt16LE(body + i * 2 * channels) / 32768; // first channel
      return { samples, rate };
    }
    at = body + size + (size % 2);
  }
  throw new Error("no audio data in the WAV file");
}

export const durationSec = (p: Pcm): number => p.samples.length / p.rate;

export function encodeWav(p: Pcm): Buffer {
  const data = Buffer.alloc(p.samples.length * 2);
  for (let i = 0; i < p.samples.length; i++) data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, p.samples[i])) * 32767), i * 2);
  const head = Buffer.alloc(44);
  head.write("RIFF", 0, "ascii");
  head.writeUInt32LE(36 + data.length, 4);
  head.write("WAVEfmt ", 8, "ascii");
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(1, 22);
  head.writeUInt32LE(p.rate, 24);
  head.writeUInt32LE(p.rate * 2, 28);
  head.writeUInt16LE(2, 32);
  head.writeUInt16LE(16, 34);
  head.write("data", 36, "ascii");
  head.writeUInt32LE(data.length, 40);
  return Buffer.concat([head, data]);
}

/** Where the speech starts and ends, in seconds: the first and last 10 ms windows louder than the floor. */
export function voicedRange(p: Pcm, floorDb = -42): { start: number; end: number } {
  const win = Math.max(1, Math.round(p.rate / 100));
  const limit = Math.pow(10, floorDb / 20);
  let first = -1;
  let last = -1;
  for (let at = 0, k = 0; at < p.samples.length; at += win, k++) {
    let sum = 0;
    const end = Math.min(p.samples.length, at + win);
    for (let i = at; i < end; i++) sum += p.samples[i] * p.samples[i];
    if (Math.sqrt(sum / (end - at)) > limit) {
      if (first < 0) first = k;
      last = k;
    }
  }
  if (first < 0) return { start: 0, end: durationSec(p) };
  return { start: (first * win) / p.rate, end: Math.min(durationSec(p), ((last + 1) * win) / p.rate) };
}

/** Windowed-sinc resampling (8 zero crossings each side, low-passed below the new Nyquist when shrinking). */
export function resample(p: Pcm, rate: number): Pcm {
  if (p.rate === rate) return p;
  const ratio = p.rate / rate;
  const cut = Math.min(1, rate / p.rate); // fraction of the old Nyquist that is kept
  const half = 8 / cut;
  const out = new Float32Array(Math.floor(p.samples.length / ratio));
  for (let o = 0; o < out.length; o++) {
    const centre = o * ratio;
    let sum = 0;
    let norm = 0;
    for (let i = Math.max(0, Math.ceil(centre - half)); i <= Math.min(p.samples.length - 1, Math.floor(centre + half)); i++) {
      const x = (i - centre) * cut;
      const sinc = x === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x);
      const w = 0.5 + 0.5 * Math.cos((Math.PI * (i - centre)) / half); // Hann window
      const k = sinc * w;
      sum += p.samples[i] * k;
      norm += k;
    }
    out[o] = norm > 0 ? sum / norm : 0;
  }
  return { samples: out, rate };
}
