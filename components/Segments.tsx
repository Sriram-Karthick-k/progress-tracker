"use client";

import { useId, type ReactNode } from "react";
import { LayoutGroup, motion } from "framer-motion";

// The highlight behind the chosen button of a row of choices, as one element that slides from choice to choice
// (like the sidebar's). Wrap the buttons in <Segments>, make each button `relative` with its label in a
// `relative` span, and render <SegmentPill> inside the chosen one.
//
//   <Segments>
//     {options.map((o) => (
//       <button className="relative ...">{on && <SegmentPill className="rounded-lg bg-indigo-500" />}<span className="relative">{o.label}</span></button>
//     ))}
//   </Segments>
//
// Each <Segments> is its own group, so two rows on one page never share a highlight. Follows Appearance > Motion.

export function Segments({ children }: { children: ReactNode }) {
  const id = useId();
  return <LayoutGroup id={id}>{children}</LayoutGroup>;
}

export function SegmentPill({ className = "" }: { className?: string }) {
  return <motion.span layoutId="segment-pill" aria-hidden transition={{ type: "spring", stiffness: 520, damping: 42 }} className={`absolute inset-0 ${className}`} />;
}
