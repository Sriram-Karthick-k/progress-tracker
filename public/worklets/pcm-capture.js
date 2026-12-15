// AudioWorklet that turns the microphone into what the voice service wants: 16 kHz, mono, signed 16-bit PCM in
// frames of 20 ms (320 samples = 640 bytes). The browser's audio graph runs at the device rate (often 48000 or
// 44100 Hz), so each output sample is the average of the input samples it covers (a box filter, which also keeps
// the high frequencies from folding back into the speech band).
//
// Loaded by components/interview/hooks/useMicStream.ts with audioWorklet.addModule("/worklets/pcm-capture.js").
// Each frame is posted to the page as a transferred ArrayBuffer.

const TARGET_RATE = 16000;
const FRAME_SAMPLES = 320; // 20 ms

class PcmCapture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.ratio = sampleRate / TARGET_RATE; // input samples per output sample
    this.acc = 0; // running sum for the output sample being built
    this.filled = 0; // how many input samples (fractional) have gone into it
    this.frame = new Int16Array(FRAME_SAMPLES);
    this.n = 0;
  }

  emit(value) {
    const v = value > 1 ? 1 : value < -1 ? -1 : value;
    this.frame[this.n++] = Math.round(v * 32767);
    if (this.n === FRAME_SAMPLES) {
      this.port.postMessage(this.frame.buffer, [this.frame.buffer]);
      this.frame = new Int16Array(FRAME_SAMPLES);
      this.n = 0;
    }
  }

  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (!ch) return true;
    for (let i = 0; i < ch.length; i++) {
      const s = ch[i];
      const room = this.ratio - this.filled; // how much of the current output sample is still to fill
      if (room > 1) {
        this.acc += s;
        this.filled += 1;
      } else {
        // this input sample completes the output sample; the part of it beyond `room` starts the next one
        this.acc += s * room;
        this.emit(this.acc / this.ratio);
        this.acc = s * (1 - room);
        this.filled = 1 - room;
      }
    }
    return true;
  }
}

registerProcessor("pcm-capture", PcmCapture);
