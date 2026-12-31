// The CSS for every appearance setting, generated from the lists in lib/appearance/appearance.ts so a new accent or size
// only needs an entry there. It is written into <head> by app/layout.tsx (a server component), so Tailwind's
// palette is read on the server and never shipped to the browser.
//
// Accent: the app's accent is two Tailwind ramps, indigo and violet, held in CSS variables (see globals.css and
// tailwind.config.ts). Choosing an accent swaps the values of those variables, so every button, ring, chip and
// highlight follows without touching a component. Same selectors as the themes but with one more attribute, so it wins.
import colors from "tailwindcss/colors";
import { ACCENTS, READINGS, ROUNDNESS, SIZES, ATTRIBUTE } from "./appearance";
import { NAV_CSS } from "./navCss";

const SHADES = [50, 100, 200, 300, 400, 500, 600, 700, 800, 900, 950] as const;
type Shade = (typeof SHADES)[number];

const palette = (name: string): Record<string, string> => {
  const p = (colors as unknown as Record<string, Record<string, string>>)[name];
  if (!p || typeof p !== "object") throw new Error(`Tailwind has no colour "${name}"`);
  return p;
};

/** "#7c3aed" -> "124 58 237", the channel form the theme variables use (rgb(var(--x) / alpha)). */
export function channels(hex: string): string {
  const m = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!m) throw new Error(`Not a 6-digit hex colour: ${hex}`);
  const n = parseInt(m[1], 16);
  return `${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255}`;
}

// Filled buttons are bg-*-500 with white text, and several Tailwind 500s are too pale for that (teal-500 is 2.5:1 with
// white). So from 500 up every slot takes the next shade down the palette, which keeps white text readable.
const BOLDER: Partial<Record<Shade, Shade>> = { 500: 600, 600: 700, 700: 800, 800: 900, 900: 950, 950: 950 };
// Light themes show coloured text on a pale card, so slots 100-400 take the dark end of the ramp (globals.css does
// the same for the stock indigo): the same one-step shift keeps them in line with the bolder 500.
const LIGHT_TEXT: Partial<Record<Shade, Shade>> = { 100: 950, 200: 900, 300: 800, 400: 700 };

/** The 11 slots of one ramp, as [slot, "r g b"], for dark or light surfaces. */
export function ramp(name: string, light: boolean): [Shade, string][] {
  const p = palette(name);
  return SHADES.map((slot) => {
    const from = (light ? LIGHT_TEXT[slot] : undefined) ?? BOLDER[slot] ?? slot;
    return [slot, channels(p[from])];
  });
}

function accentRules(): string {
  const out: string[] = [];
  for (const a of ACCENTS) {
    if (!a.primary || !a.companion) continue;
    const vars = (light: boolean) =>
      [
        ...ramp(a.primary!, light).map(([s, v]) => `--c-indigo-${s}:${v}`),
        ...ramp(a.companion!, light).map(([s, v]) => `--c-violet-${s}:${v}`),
      ].join(";");
    const sel = `html[data-${ATTRIBUTE.accent}="${a.id}"]`;
    out.push(`${sel}{${vars(false)}}`);
    out.push(`${sel}[data-mode="light"]{${vars(true)}}`);
  }
  return out.join("\n");
}

function simpleRules(): string {
  const out: string[] = [];
  for (const s of SIZES) out.push(`html[data-${ATTRIBUTE.size}="${s.id}"]{font-size:${s.pct}%}`);
  for (const r of READINGS) out.push(`html[data-${ATTRIBUTE.reading}="${r.id}"]{--read-px:${r.px}px}`);
  for (const r of ROUNDNESS) out.push(`html[data-${ATTRIBUTE.roundness}="${r.id}"]{--radius-k:${r.k}}`);
  out.push(
    `html[data-${ATTRIBUTE.typeface}="system"]{--font-sans:ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,Helvetica,Arial,sans-serif}`
  );
  return out.join("\n");
}

export const APPEARANCE_CSS = `${accentRules()}\n${simpleRules()}\n${NAV_CSS}`;
