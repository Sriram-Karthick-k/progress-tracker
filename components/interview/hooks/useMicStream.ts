"use client";

// The microphone as a stream of 16 kHz mono 16-bit frames (20 ms each) for the voice service, plus a level for the
// level ring, a device list and clear errors. The browser does the cleaning (echo cancellation, noise suppression,
// auto gain); the worklet (public/worklets/pcm-capture.js) does the resampling.
//
// getUserMedia only works on localhost or https, which is why live rounds are PC only.

import { useCallback, useEffect, useRef, useState } from "react";

export type MicStatus = "idle" | "requesting" | "live" | "denied" | "unavailable" | "insecure" | "error";

export type MicState = {
  status: MicStatus;
  /** A sentence for the person, set when status is denied, unavailable, insecure or error. */
  error: string | null;
  devices: { id: string; label: string }[];
  deviceId: string | null;
  /** 0 to 1, smoothed, about 15 updates a second while live. */
  level: number;
  muted: boolean;
};

const ERRORS = {
  denied: "The microphone is blocked. Click the lock icon in the address bar, allow the microphone for this site, then press Retry.",
  unavailable: "No microphone was found. Plug one in (or choose another device) and press Retry.",
  insecure: "The browser only allows the microphone on localhost or https. Open the app as http://localhost on the PC.",
  busy: "The microphone is being used by another program. Close it there and press Retry.",
} as const;

export function useMicStream(onFrame: (pcm: ArrayBuffer) => void) {
  const [state, setState] = useState<MicState>({ status: "idle", error: null, devices: [], deviceId: null, level: 0, muted: false });
  const onFrameRef = useRef(onFrame);
  onFrameRef.current = onFrame;

  const stream = useRef<MediaStream | null>(null);
  const ctx = useRef<AudioContext | null>(null);
  const raf = useRef<number | null>(null);
  const mutedRef = useRef(false);

  const refreshDevices = useCallback(async () => {
    if (!navigator.mediaDevices?.enumerateDevices) return;
    const all = await navigator.mediaDevices.enumerateDevices();
    const devices = all.filter((d) => d.kind === "audioinput" && d.deviceId).map((d, i) => ({ id: d.deviceId, label: d.label || `Microphone ${i + 1}` }));
    setState((s) => ({ ...s, devices }));
  }, []);

  const teardown = useCallback(() => {
    if (raf.current !== null) cancelAnimationFrame(raf.current);
    raf.current = null;
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    void ctx.current?.close().catch(() => undefined);
    ctx.current = null;
  }, []);

  const start = useCallback(
    async (deviceId?: string | null) => {
      teardown();
      if (typeof window === "undefined" || !window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
        setState((s) => ({ ...s, status: "insecure", error: ERRORS.insecure }));
        return false;
      }
      setState((s) => ({ ...s, status: "requesting", error: null }));
      try {
        const media = await navigator.mediaDevices.getUserMedia({
          audio: { deviceId: deviceId ? { exact: deviceId } : undefined, channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        });
        stream.current = media;
        const ac = new AudioContext();
        ctx.current = ac;
        await ac.audioWorklet.addModule("/worklets/pcm-capture.js");
        const source = ac.createMediaStreamSource(media);
        const node = new AudioWorkletNode(ac, "pcm-capture");
        node.port.onmessage = (e: MessageEvent<ArrayBuffer>) => onFrameRef.current(e.data);
        // a muted gain node keeps the worklet pulled by the graph without playing the microphone back
        const silent = ac.createGain();
        silent.gain.value = 0;
        source.connect(node).connect(silent).connect(ac.destination);

        const analyser = ac.createAnalyser();
        analyser.fftSize = 1024;
        source.connect(analyser);
        const buf = new Float32Array(analyser.fftSize);
        let last = 0;
        let smooth = 0;
        const tick = (now: number) => {
          raf.current = requestAnimationFrame(tick);
          if (now - last < 66) return; // about 15 updates a second
          last = now;
          analyser.getFloatTimeDomainData(buf);
          let sum = 0;
          for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
          const rms = Math.sqrt(sum / buf.length);
          smooth = Math.max(Math.min(1, rms * 4), smooth * 0.7); // quick attack, slow release
          setState((s) => (Math.abs(s.level - smooth) < 0.01 ? s : { ...s, level: smooth }));
        };
        raf.current = requestAnimationFrame(tick);

        media.getAudioTracks().forEach((t) => (t.enabled = !mutedRef.current));
        const label = media.getAudioTracks()[0]?.getSettings().deviceId ?? deviceId ?? null;
        setState((s) => ({ ...s, status: "live", error: null, deviceId: label }));
        await refreshDevices();
        return true;
      } catch (e) {
        teardown();
        const name = (e as DOMException)?.name;
        const status: MicStatus = name === "NotAllowedError" || name === "SecurityError" ? "denied" : name === "NotFoundError" || name === "OverconstrainedError" ? "unavailable" : "error";
        const error = status === "denied" ? ERRORS.denied : status === "unavailable" ? ERRORS.unavailable : name === "NotReadableError" ? ERRORS.busy : `The microphone could not start (${(e as Error)?.message ?? name}).`;
        setState((s) => ({ ...s, status, error }));
        return false;
      }
    },
    [refreshDevices, teardown],
  );

  const stop = useCallback(() => {
    teardown();
    setState((s) => ({ ...s, status: "idle", level: 0 }));
  }, [teardown]);

  const setMuted = useCallback((muted: boolean) => {
    mutedRef.current = muted;
    stream.current?.getAudioTracks().forEach((t) => (t.enabled = !muted));
    setState((s) => ({ ...s, muted }));
  }, []);

  useEffect(() => {
    void refreshDevices();
    navigator.mediaDevices?.addEventListener?.("devicechange", refreshDevices);
    return () => navigator.mediaDevices?.removeEventListener?.("devicechange", refreshDevices);
  }, [refreshDevices]);

  useEffect(() => teardown, [teardown]);

  return { ...state, start, stop, setMuted, refreshDevices };
}
