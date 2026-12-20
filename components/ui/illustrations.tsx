import type { ReactNode } from "react";
import { cx } from "./cx";

// Small drawn scenes for empty, error and not-found screens: soft shapes in the accent colours (so Appearance > Accent and every
// theme recolour them), 1.5px lines, nothing photographic. All are 160 x 120.
export type ArtName = "plan" | "video" | "practice" | "interview" | "problems" | "notes" | "search" | "error" | "lost";

const LINE = "rgb(var(--c-indigo-300))";
const FILL = "rgb(var(--c-indigo-500) / 0.14)";
const FILL2 = "rgb(var(--c-violet-500) / 0.16)";
const SOFT = "rgb(var(--c-white) / 0.07)";
const GOOD = "rgb(var(--c-emerald-400))";
const WARN = "rgb(var(--c-amber-400))";

const Dots = () => (
  <g fill={SOFT}>
    {[18, 52, 108, 142].map((x, i) => (
      <circle key={x} cx={x} cy={[96, 24, 100, 34][i]} r={i % 2 ? 3 : 4.5} />
    ))}
  </g>
);

const SCENES: Record<ArtName, ReactNode> = {
  plan: (
    <>
      <rect x="38" y="22" width="84" height="76" rx="12" fill={FILL} stroke={LINE} strokeWidth="1.5" />
      <path d="M38 44h84" stroke={LINE} strokeWidth="1.5" />
      <path d="M58 16v14M102 16v14" stroke={LINE} strokeWidth="2" strokeLinecap="round" />
      <rect x="50" y="54" width="14" height="12" rx="3" fill={FILL2} />
      <rect x="73" y="54" width="14" height="12" rx="3" fill={FILL2} />
      <rect x="96" y="54" width="14" height="12" rx="3" fill={FILL2} />
      <rect x="50" y="74" width="14" height="12" rx="3" fill={FILL2} />
      <path d="m76 80 4 4 8-9" stroke={GOOD} strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  video: (
    <>
      <rect x="26" y="26" width="108" height="68" rx="12" fill={FILL} stroke={LINE} strokeWidth="1.5" />
      <circle cx="80" cy="60" r="18" fill={FILL2} stroke={LINE} strokeWidth="1.5" />
      <path d="M74 52v16l15-8z" fill={LINE} />
      <path d="M40 104h80" stroke={LINE} strokeWidth="2" strokeLinecap="round" opacity=".5" />
      <path d="M40 104h34" stroke={LINE} strokeWidth="2" strokeLinecap="round" />
    </>
  ),
  practice: (
    <>
      <rect x="24" y="24" width="112" height="72" rx="12" fill={FILL} stroke={LINE} strokeWidth="1.5" />
      <path d="M24 42h112" stroke={LINE} strokeWidth="1.5" />
      <circle cx="37" cy="33" r="2.6" fill={LINE} />
      <circle cx="47" cy="33" r="2.6" fill={LINE} opacity=".6" />
      <path d="m58 58-9 8 9 8M102 58l9 8-9 8" stroke={LINE} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
      <path d="m84 54-8 24" stroke={GOOD} strokeWidth="2.4" strokeLinecap="round" />
    </>
  ),
  interview: (
    <>
      <rect x="64" y="20" width="32" height="50" rx="16" fill={FILL2} stroke={LINE} strokeWidth="1.5" />
      <path d="M50 58c0 17 13 28 30 28s30-11 30-28M80 86v14M66 102h28" stroke={LINE} strokeWidth="1.8" strokeLinecap="round" />
      <path d="M26 46c-4 8-4 18 0 26M36 52c-2 5-2 11 0 16M134 46c4 8 4 18 0 26M124 52c2 5 2 11 0 16" stroke={LINE} strokeWidth="1.6" strokeLinecap="round" opacity=".6" />
    </>
  ),
  problems: (
    <>
      <rect x="34" y="20" width="92" height="82" rx="12" fill={FILL} stroke={LINE} strokeWidth="1.5" />
      {[38, 58, 78].map((y, i) => (
        <g key={y}>
          <rect x="46" y={y} width="14" height="14" rx="4" fill={i < 2 ? "none" : FILL2} stroke={i < 2 ? GOOD : LINE} strokeWidth="1.6" />
          {i < 2 && <path d={`m49.5 ${y + 7} 3 3 5-6`} stroke={GOOD} strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />}
          <path d={`M68 ${y + 7}h42`} stroke={LINE} strokeWidth="2" strokeLinecap="round" opacity={i < 2 ? ".4" : ".9"} />
        </g>
      ))}
    </>
  ),
  notes: (
    <>
      <path d="M46 20h50l20 20v62a4 4 0 0 1-4 4H46a4 4 0 0 1-4-4V24a4 4 0 0 1 4-4Z" fill={FILL} stroke={LINE} strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M96 20v20h20" stroke={LINE} strokeWidth="1.5" strokeLinejoin="round" fill={FILL2} />
      <path d="M54 56h46M54 70h46M54 84h28" stroke={LINE} strokeWidth="2" strokeLinecap="round" opacity=".7" />
    </>
  ),
  search: (
    <>
      <circle cx="72" cy="54" r="26" fill={FILL} stroke={LINE} strokeWidth="1.8" />
      <path d="m91 73 22 22" stroke={LINE} strokeWidth="5" strokeLinecap="round" />
      <path d="M62 48c3-5 9-7 14-4" stroke={LINE} strokeWidth="2" strokeLinecap="round" opacity=".6" />
    </>
  ),
  error: (
    <>
      <path d="M80 22 128 100H32Z" fill={FILL} stroke={WARN} strokeWidth="1.8" strokeLinejoin="round" />
      <path d="M80 50v26" stroke={WARN} strokeWidth="3.4" strokeLinecap="round" />
      <circle cx="80" cy="88" r="2.8" fill={WARN} />
    </>
  ),
  lost: (
    <>
      <circle cx="80" cy="58" r="34" fill={FILL} stroke={LINE} strokeWidth="1.5" />
      <path d="M62 48h8M90 48h8" stroke={LINE} strokeWidth="3" strokeLinecap="round" />
      <path d="M64 76c6-8 26-8 32 0" stroke={LINE} strokeWidth="2.4" strokeLinecap="round" />
      <path d="M104 98l10 8M52 102l-10 6" stroke={LINE} strokeWidth="1.6" strokeLinecap="round" opacity=".5" />
    </>
  ),
};

export function Illustration({ name, className }: { name: ArtName; className?: string }) {
  return (
    <svg viewBox="0 0 160 120" fill="none" aria-hidden className={cx("h-28 w-auto", className)}>
      <Dots />
      {SCENES[name]}
    </svg>
  );
}
