import { test } from "node:test";
import assert from "node:assert/strict";
import colors from "tailwindcss/colors";
import {
  ACCENTS,
  ALLOWED,
  APPEARANCE_KEY,
  APPEARANCE_NO_FLASH_SCRIPT,
  ATTRIBUTE,
  DEFAULT_APPEARANCE,
  NAV_PRESETS,
  READINGS,
  ROUNDNESS,
  SIZES,
  applyAppearance,
  effectiveMotion,
  navPresetOf,
  parseAppearance,
  type Appearance,
} from "../../lib/appearance/appearance";
import { APPEARANCE_CSS, channels, ramp } from "../../lib/appearance/appearanceCss";
import { NAV_CSS } from "../../lib/appearance/navCss";

const palette = colors as unknown as Record<string, Record<string, string>>;

test("saved settings are made safe field by field", () => {
  assert.deepEqual(parseAppearance(null), DEFAULT_APPEARANCE);
  assert.deepEqual(parseAppearance("not json"), DEFAULT_APPEARANCE);
  assert.deepEqual(parseAppearance("[1,2]"), DEFAULT_APPEARANCE);
  assert.deepEqual(parseAppearance('{"size":"large","accent":"purple-people-eater","motion":3,"reading":"xlarge"}'), {
    ...DEFAULT_APPEARANCE,
    size: "large",
    reading: "xlarge",
  });
});

test("every default is one of the allowed choices, and every setting has its own attribute", () => {
  for (const key of Object.keys(DEFAULT_APPEARANCE) as (keyof Appearance)[]) {
    assert.ok(ALLOWED[key].includes(DEFAULT_APPEARANCE[key]), `${key} default`);
    assert.equal(new Set(ALLOWED[key]).size, ALLOWED[key].length, `${key} has no duplicate choice`);
  }
  const attrs = Object.values(ATTRIBUTE);
  assert.equal(new Set(attrs).size, attrs.length);
});

test("a device that reduces motion softens Full to Calm, and leaves Off alone", () => {
  assert.equal(effectiveMotion("full", true), "calm");
  assert.equal(effectiveMotion("full", false), "full");
  assert.equal(effectiveMotion("calm", true), "calm");
  assert.equal(effectiveMotion("off", true), "off");
  assert.equal(effectiveMotion("off", false), "off");
});

test("the no-flash script puts the same attributes on the page as applyAppearance", () => {
  const cases: [Partial<Appearance> | string | null, boolean][] = [
    [null, false],
    [{ accent: "teal", size: "compact", roundness: "soft", typeface: "system", motion: "off" }, false],
    [{ motion: "full" }, true],
    [{ reading: "large", accent: "pink" }, false],
    [{ nav: "top", navSize: "wide", navStyle: "floating", navGroups: "hidden" }, false],
    [{ nav: "right", navSize: "icons", navOpen: "names", navMotion: "instant", navNotes: "icons" }, true],
    ["{broken", true],
  ];
  for (const [saved, reduce] of cases) {
    const raw = saved === null ? null : typeof saved === "string" ? saved : JSON.stringify(saved);
    const fromScript: Record<string, string | undefined> = {};
    const run = new Function("localStorage", "document", "window", APPEARANCE_NO_FLASH_SCRIPT);
    run(
      { getItem: (k: string) => (k === APPEARANCE_KEY ? raw : null) },
      { documentElement: { dataset: fromScript } },
      { matchMedia: () => ({ matches: reduce }) }
    );
    const fromApply: Record<string, string | undefined> = {};
    applyAppearance(parseAppearance(raw), { dataset: fromApply }, reduce);
    assert.deepEqual(fromScript, fromApply, `saved ${raw}, device reduces motion ${reduce}`);
  }
});

test("colours are written in the channel form the theme variables use", () => {
  assert.equal(channels("#7c3aed"), "124 58 237");
  assert.equal(channels("#000000"), "0 0 0");
  assert.throws(() => channels("rebeccapurple"));
  assert.throws(() => ramp("no-such-colour", false));
});

test("each accent gets a dark and a light rule that set all 22 shades of both ramps", () => {
  const withColour = ACCENTS.filter((a) => a.primary);
  assert.ok(withColour.length >= 3);
  assert.equal(ACCENTS[0].id, "theme", "the first choice leaves the theme's own accent alone");
  assert.equal(ACCENTS[0].primary, undefined);
  for (const a of withColour) {
    const dark = `html[data-accent="${a.id}"]{`;
    const light = `html[data-accent="${a.id}"][data-mode="light"]{`;
    for (const head of [dark, light]) {
      const start = APPEARANCE_CSS.indexOf(head);
      assert.ok(start >= 0, `${a.id}: ${head}`);
      const body = APPEARANCE_CSS.slice(start + head.length, APPEARANCE_CSS.indexOf("}", start));
      const decls = body.split(";");
      assert.equal(decls.length, 22, `${a.id}: 11 indigo + 11 violet slots`);
      for (const d of decls) assert.match(d, /^--c-(indigo|violet)-\d+:\d{1,3} \d{1,3} \d{1,3}$/, d);
    }
  }
});

test("a filled button keeps white text readable: slot 500 is the palette's 600, and light text slots take the dark end", () => {
  for (const a of ACCENTS.filter((x) => x.primary)) {
    const p = palette[a.primary!];
    const dark = Object.fromEntries(ramp(a.primary!, false));
    const light = Object.fromEntries(ramp(a.primary!, true));
    assert.equal(dark[500], channels(p["600"]), `${a.id} dark 500`);
    assert.equal(dark[300], channels(p["300"]), `${a.id} dark text shade stays light`);
    assert.equal(light[400], channels(p["700"]), `${a.id} light 400`);
    assert.equal(light[100], channels(p["950"]), `${a.id} light 100`);
    assert.equal(light[500], dark[500], `${a.id} fills look the same in both modes`);
  }
});

test("sizes, reading sizes, corners and the system typeface each have a rule", () => {
  for (const s of SIZES) assert.ok(APPEARANCE_CSS.includes(`html[data-size="${s.id}"]{font-size:${s.pct}%}`), s.id);
  for (const r of READINGS) assert.ok(APPEARANCE_CSS.includes(`html[data-reading="${r.id}"]{--read-px:${r.px}px}`), r.id);
  for (const r of ROUNDNESS) assert.ok(APPEARANCE_CSS.includes(`html[data-round="${r.id}"]{--radius-k:${r.k}}`), r.id);
  assert.ok(APPEARANCE_CSS.includes('html[data-font="system"]{--font-sans:'));
  assert.equal(SIZES.find((s) => s.id === "default")?.pct, 100, "default is Tailwind's own size");
  assert.equal(ROUNDNESS.find((r) => r.id === "default")?.k, 1, "default is Tailwind's own corners");
  assert.equal(READINGS.find((r) => r.id === "default")?.px, 16, "default is the notes' original size");
});

test("someone who never touched the menu keeps the sidebar they had, and an old save without menu settings still loads", () => {
  assert.equal(navPresetOf(DEFAULT_APPEARANCE)?.id, "sidebar");
  assert.equal(DEFAULT_APPEARANCE.navNotes, "same", "the menu does not change when the Notebook opens");
  assert.deepEqual(parseAppearance('{"size":"large","nav":"bottom","navSize":7}'), { ...DEFAULT_APPEARANCE, size: "large" });
});

test("every ready-made menu is made of allowed choices and is recognised after it is picked, whatever was set before", () => {
  const before: Appearance[] = [DEFAULT_APPEARANCE, ...NAV_PRESETS.map((p) => ({ ...DEFAULT_APPEARANCE, ...p.set }))];
  for (const p of NAV_PRESETS) {
    for (const [k, v] of Object.entries(p.set)) assert.ok(ALLOWED[k as keyof Appearance].includes(v), `${p.id} ${k}`);
    for (const b of before) assert.equal(navPresetOf({ ...b, ...p.set })?.id, p.id, p.id);
  }
  assert.equal(navPresetOf({ ...DEFAULT_APPEARANCE, nav: "right" }), undefined, "changed by hand");
});

test("every menu setting has a rule, only for wide screens, with balanced braces", () => {
  assert.ok(APPEARANCE_CSS.includes(NAV_CSS));
  const keys = (Object.keys(ATTRIBUTE) as (keyof Appearance)[]).filter((k) => k.startsWith("nav"));
  assert.equal(keys.length, 7);
  for (const k of keys) {
    const ruled = ALLOWED[k].some((v) => NAV_CSS.includes(`[data-${ATTRIBUTE[k]}="${v}"]`));
    assert.ok(ruled, k);
  }
  let depth = 0;
  let start = 0;
  for (let i = 0; i < NAV_CSS.length; i++) {
    if (NAV_CSS[i] === "{") depth++;
    if (NAV_CSS[i] === "}" && --depth === 0) {
      assert.match(NAV_CSS.slice(start, i).trim(), /^@media \(min-width:1024px\)/, "a phone always has the drawer");
      start = i + 1;
    }
  }
  assert.equal(depth, 0);
});
