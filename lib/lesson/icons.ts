// Pictures a slide can drop in with one tag, `<icon name="server"></icon>`: the parts of a system, things in a scenario, and small marks
// for reactions (a tick, a cross, a question, an exclamation). Drawn as outlines in the current colour, so the slide sets the colour
// (class="c-good" or style="color:…") and the size (style="width:80px"). Pure.

const P = {
  server: `<rect x="10" y="9" width="44" height="14" rx="4"/><rect x="10" y="27" width="44" height="14" rx="4"/><rect x="10" y="45" width="44" height="10" rx="4"/><circle cx="18" cy="16" r="1.8" fill="currentColor" stroke="none"/><circle cx="18" cy="34" r="1.8" fill="currentColor" stroke="none"/><path d="M38 16h10M38 34h10"/>`,
  database: `<ellipse cx="32" cy="14" rx="20" ry="7"/><path d="M12 14v28c0 4 9 8 20 8s20-4 20-8V14"/><path d="M12 28c0 4 9 8 20 8s20-4 20-8"/>`,
  cloud: `<path d="M18 47a12 12 0 0 1-1-24 16 16 0 0 1 30 4 10 10 0 0 1-2 20z"/>`,
  laptop: `<rect x="12" y="14" width="40" height="27" rx="3"/><path d="M5 47h54l-4 7H9z"/>`,
  phone: `<rect x="19" y="5" width="26" height="54" rx="6"/><path d="M28 51h8"/>`,
  lock: `<rect x="14" y="28" width="36" height="27" rx="5"/><path d="M22 28v-7a10 10 0 0 1 20 0v7"/><circle cx="32" cy="41" r="3.2" fill="currentColor" stroke="none"/>`,
  key: `<circle cx="20" cy="32" r="11"/><path d="M31 32h26M47 32v9M54 32v6"/>`,
  bell: `<path d="M32 7c-9 0-14 7-14 16v10l-5 9h38l-5-9V23c0-9-5-16-14-16z"/><path d="M27 51a5 5 0 0 0 10 0"/>`,
  envelope: `<rect x="7" y="14" width="50" height="36" rx="5"/><path d="M8 18l24 19 24-19"/>`,
  clock: `<circle cx="32" cy="32" r="24"/><path d="M32 17v15l10 6"/>`,
  bug: `<ellipse cx="32" cy="38" rx="13" ry="17"/><circle cx="32" cy="16" r="7"/><path d="M19 30H8M19 40H8M45 30h11M45 40h11M21 52l-8 6M43 52l8 6M26 10l-4-5M38 10l4-5M32 24v28"/>`,
  shield: `<path d="M32 6l20 8v16c0 14-9 24-20 28C21 54 12 44 12 30V14z"/><path d="M22 31l7 7 13-14"/>`,
  gear: `<circle cx="32" cy="32" r="10"/><circle cx="32" cy="32" r="18"/><path d="M32 6v8M32 50v8M6 32h8M50 32h8M14 14l6 6M44 44l6 6M50 14l-6 6M20 44l-6 6"/>`,
  fire: `<path d="M32 5c4 11 15 15 15 30a15 15 0 0 1-30 0c0-9 6-11 8-19 4 4 4 8 6 8 2-6 1-12 1-19z"/>`,
  check: `<circle cx="32" cy="32" r="25"/><path d="M20 33l8 8 17-19"/>`,
  cross: `<circle cx="32" cy="32" r="25"/><path d="M22 22l20 20M42 22L22 42"/>`,
  question: `<circle cx="32" cy="32" r="25"/><path d="M24 26a8 8 0 1 1 11 8c-2 1-3 3-3 6"/><circle cx="32" cy="47" r="1.8" fill="currentColor" stroke="none"/>`,
  exclaim: `<circle cx="32" cy="32" r="25"/><path d="M32 17v19"/><circle cx="32" cy="46" r="2" fill="currentColor" stroke="none"/>`,
  bolt: `<path d="M37 5L14 37h17l-4 22 24-33H34z"/>`,
  queue: `<rect x="8" y="9" width="48" height="12" rx="4"/><rect x="8" y="26" width="48" height="12" rx="4"/><rect x="8" y="43" width="48" height="12" rx="4"/><path d="M16 15h14M16 32h14M16 49h14"/>`,
  globe: `<circle cx="32" cy="32" r="25"/><ellipse cx="32" cy="32" rx="11" ry="25"/><path d="M7 32h50M11 20h42M11 44h42"/>`,
  user: `<circle cx="32" cy="21" r="10"/><path d="M12 57c0-13 9-20 20-20s20 7 20 20"/>`,
  cart: `<path d="M5 9h9l7 32h31l6-24H16"/><circle cx="25" cy="52" r="4"/><circle cx="46" cy="52" r="4"/>`,
  coin: `<circle cx="32" cy="32" r="25"/><path d="M32 16v32M39 24c-2-4-14-4-14 3 0 9 14 4 14 13 0 7-12 7-14 2"/>`,
  file: `<path d="M15 5h23l13 13v41H15z"/><path d="M38 5v13h13M23 32h20M23 42h20"/>`,
  chart: `<path d="M9 55V9M9 55h47"/><rect x="17" y="34" width="8" height="21" rx="1"/><rect x="31" y="22" width="8" height="33" rx="1"/><rect x="45" y="12" width="8" height="43" rx="1"/>`,
} as const;

export const ICON_NAMES = Object.keys(P) as (keyof typeof P)[];
export type IconName = keyof typeof P;

/** The SVG of one icon. `id`, `cls` and `style` are copied onto it. */
export function iconSvg(name: IconName, opts: { id?: string; cls?: string; style?: string } = {}): string {
  return `<svg${opts.id ? ` id="${opts.id}"` : ""} class="ic${opts.cls ? ` ${opts.cls}` : ""}"${opts.style ? ` style="${opts.style}"` : ""} viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round" role="img" aria-label="${name}">${P[name]}</svg>`;
}
