// How the app looks and moves, chosen by the person using it. The theme (colours) has its own provider
// (components/ThemeProvider.tsx); everything else lives here: accent, sizes, corners, typeface and motion.
//
// One list per setting is the single source: the settings page renders them, the CSS generator
// (lib/appearanceCss.ts) writes a rule for each, the no-flash script validates against them, and the tests
// check that all of those agree. Nothing here touches the DOM unless asked to (applyAppearance).

export const APPEARANCE_KEY = "appearance.v1";

export type Option<T extends string> = { id: T; label: string; hint?: string };

/** `theme` keeps whatever accent the chosen theme brings. The others replace it everywhere (buttons, rings, highlights). */
export type AccentId = "theme" | "violet" | "blue" | "teal" | "rose" | "orange" | "pink";
// primary / companion are Tailwind palette names: the accent ramp uses `primary`, and the second ramp (the other end of
// a gradient, e.g. the logo) uses `companion`. swatch is for the picker only, which has to show every option at once.
export const ACCENTS: { id: AccentId; label: string; primary?: string; companion?: string; swatch?: string }[] = [
  { id: "theme", label: "Theme" },
  { id: "violet", label: "Violet", primary: "violet", companion: "fuchsia", swatch: "#7c3aed" },
  { id: "blue", label: "Blue", primary: "blue", companion: "indigo", swatch: "#2563eb" },
  { id: "teal", label: "Teal", primary: "teal", companion: "cyan", swatch: "#0d9488" },
  { id: "rose", label: "Rose", primary: "rose", companion: "pink", swatch: "#e11d48" },
  { id: "orange", label: "Orange", primary: "orange", companion: "amber", swatch: "#ea580c" },
  { id: "pink", label: "Pink", primary: "pink", companion: "fuchsia", swatch: "#db2777" },
];

export type SizeId = "compact" | "default" | "comfortable" | "large";
/** Interface size scales everything built in rem (all spacing and text); `pct` is the root font size. */
export const SIZES: (Option<SizeId> & { pct: number })[] = [
  { id: "compact", label: "Compact", pct: 93.75, hint: "More on screen" },
  { id: "default", label: "Default", pct: 100 },
  { id: "comfortable", label: "Comfortable", pct: 106.25 },
  { id: "large", label: "Large", pct: 112.5, hint: "Easier to read" },
];

export type ReadingId = "small" | "default" | "large" | "xlarge";
/** Text size inside notes only (the Notebook and the rendered answers), in px. */
export const READINGS: (Option<ReadingId> & { px: number })[] = [
  { id: "small", label: "Small", px: 15 },
  { id: "default", label: "Default", px: 16 },
  { id: "large", label: "Large", px: 18 },
  { id: "xlarge", label: "Extra large", px: 20 },
];

export type RoundnessId = "sharp" | "default" | "soft";
/** `k` multiplies every rounded-* radius (tailwind.config.ts reads --radius-k). */
export const ROUNDNESS: (Option<RoundnessId> & { k: number })[] = [
  { id: "sharp", label: "Sharp", k: 0.4 },
  { id: "default", label: "Default", k: 1 },
  { id: "soft", label: "Soft", k: 1.5 },
];

export type TypefaceId = "inter" | "system";
export const TYPEFACES: Option<TypefaceId>[] = [
  { id: "inter", label: "Inter", hint: "Crisp and even" },
  { id: "system", label: "System", hint: "Your device's own font" },
];

export type MotionId = "full" | "calm" | "off";
export const MOTIONS: Option<MotionId>[] = [
  { id: "full", label: "Full", hint: "Page transitions, entrances, hover lift, celebrations" },
  { id: "calm", label: "Calm", hint: "Soft fades only, nothing travels" },
  { id: "off", label: "Off", hint: "No animation at all" },
];

export type Appearance = {
  accent: AccentId;
  size: SizeId;
  reading: ReadingId;
  roundness: RoundnessId;
  typeface: TypefaceId;
  motion: MotionId;
};

export const DEFAULT_APPEARANCE: Appearance = {
  accent: "theme",
  size: "default",
  reading: "default",
  roundness: "default",
  typeface: "inter",
  motion: "full",
};

/** The attribute each setting is written to on <html> (the CSS selects on these). */
export const ATTRIBUTE: Record<keyof Appearance, string> = {
  accent: "accent",
  size: "size",
  reading: "reading",
  roundness: "round",
  typeface: "font",
  motion: "motion",
};

export const ALLOWED: Record<keyof Appearance, string[]> = {
  accent: ACCENTS.map((o) => o.id),
  size: SIZES.map((o) => o.id),
  reading: READINGS.map((o) => o.id),
  roundness: ROUNDNESS.map((o) => o.id),
  typeface: TYPEFACES.map((o) => o.id),
  motion: MOTIONS.map((o) => o.id),
};

/** What was saved, made safe: a missing, old or hand-edited value falls back to its default, field by field. */
export function parseAppearance(raw: string | null | undefined): Appearance {
  let saved: Record<string, unknown> = {};
  try {
    const v = raw ? JSON.parse(raw) : null;
    if (v && typeof v === "object" && !Array.isArray(v)) saved = v as Record<string, unknown>;
  } catch {
    /* unreadable: all defaults */
  }
  const out = { ...DEFAULT_APPEARANCE } as Record<string, string>;
  for (const key of Object.keys(DEFAULT_APPEARANCE) as (keyof Appearance)[]) {
    const v = saved[key];
    if (typeof v === "string" && ALLOWED[key].includes(v)) out[key] = v;
  }
  return out as unknown as Appearance;
}

/** The motion actually used: the device's "reduce motion" setting softens Full to Calm (a person who chose Off keeps Off). */
export function effectiveMotion(pref: MotionId, deviceReducesMotion: boolean): MotionId {
  return pref === "full" && deviceReducesMotion ? "calm" : pref;
}

export function deviceReducesMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/** The motion in force right now, read from the page itself so non-React code (rings, counters, confetti) agrees with the CSS. */
export function currentMotion(): MotionId {
  if (typeof document === "undefined") return "off";
  const v = document.documentElement.dataset.motion;
  return v === "calm" || v === "off" ? v : "full";
}

/** Writes the settings onto an element (the page's <html>) as data attributes. */
export function applyAppearance(a: Appearance, root: { dataset: Record<string, string | undefined> }, reducesMotion: boolean): void {
  for (const key of Object.keys(ATTRIBUTE) as (keyof Appearance)[]) {
    root.dataset[ATTRIBUTE[key]] = key === "motion" ? effectiveMotion(a.motion, reducesMotion) : a[key];
  }
}

// Runs in <head> before first paint so the page never flashes the defaults. Built from the same lists as everything
// above, so it cannot drift (tests run it against applyAppearance).
export const APPEARANCE_NO_FLASH_SCRIPT = `(function(){var d=document.documentElement;try{var A=${JSON.stringify(ALLOWED)};var D=${JSON.stringify(DEFAULT_APPEARANCE)};var T=${JSON.stringify(ATTRIBUTE)};var s={};try{s=JSON.parse(localStorage.getItem('${APPEARANCE_KEY}')||'{}')||{}}catch(e){}var r=window.matchMedia('(prefers-reduced-motion: reduce)').matches;for(var k in T){var v=s[k];if(A[k].indexOf(v)<0)v=D[k];if(k==='motion'&&v==='full'&&r)v='calm';d.dataset[T[k]]=v;}}catch(e){}})();`;
