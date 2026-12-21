"use client";

import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { slideDocument, type SlideParts } from "@/lib/lesson/slide";
import { connectSlide } from "./video/connectSlide";

// The picture on the card of a slide lesson: one of its slides, still, drawn at the video's size and scaled to the card. Animations are
// switched off so every element shows in its final place. The frame cannot run scripts; the page reaches into it only to place the connectors.

export function SlideThumb({ slide, style, defs, assets }: SlideParts) {
  const box = useRef<HTMLDivElement>(null);
  const [k, setK] = useState(0.3);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const fit = () => setK(el.clientWidth / 1280);
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const doc = useMemo(() => slideDocument({ slide, style, defs, assets }).replace("</head>", "<style>*{animation:none!important;transition:none!important}</style></head>"), [slide, style, defs, assets]);
  return (
    <div ref={box} className="absolute inset-0 overflow-hidden" aria-hidden>
      <iframe title="" sandbox="allow-same-origin" srcDoc={doc} loading="lazy" tabIndex={-1} onLoad={(e) => e.currentTarget.contentDocument && connectSlide(e.currentTarget.contentDocument)} style={{ width: 1280, height: 720, border: 0, background: "transparent", colorScheme: "dark", pointerEvents: "none", transform: `scale(${k})`, transformOrigin: "0 0" }} />
    </div>
  );
}
