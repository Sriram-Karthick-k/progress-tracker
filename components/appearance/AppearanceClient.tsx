"use client";

import { useState } from "react";
import { Check, Monitor, Play, RotateCcw, Sparkles } from "lucide-react";
import { Card, PageHeader, SectionTitle, PAGE, Button } from "@/components/ui";
import { Ring } from "@/components/progress/Ring";
import { ProgressBar } from "@/components/progress/ProgressBar";
import { CountUp } from "@/components/ui/CountUp";
import { SegmentPill, Segments } from "@/components/ui/Segments";
import { THEMES } from "@/components/appearance/ThemeToggle";
import { THEME_MODE, useTheme, type ThemeName, type ThemePref } from "@/components/appearance/ThemeProvider";
import { useAppearance } from "@/components/appearance/AppearanceProvider";
import { celebrate } from "@/lib/appearance/celebrate";
import {
  ACCENTS,
  DEFAULT_APPEARANCE,
  MOTIONS,
  NAV_GROUPS,
  NAV_MOTIONS,
  NAV_NOTES,
  NAV_OPENS,
  NAV_PLACES,
  NAV_PRESETS,
  NAV_SIZES,
  NAV_STYLES,
  READINGS,
  ROUNDNESS,
  SIZES,
  TYPEFACES,
  navPresetOf,
  type NavPreset,
  type Option,
} from "@/lib/appearance/appearance";

/** One row of choices: a labelled group of buttons, one selected. The selected one takes the chosen accent. */
function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: Option<T>[];
  onChange: (v: T) => void;
}) {
  const hint = options.find((o) => o.id === value)?.hint;
  // 3 choices sit in one row; 2 or 4 make two columns on a phone (a lone fifth button on its own row looks broken)
  const cols = options.length === 3 ? "grid-cols-3" : "grid-cols-2";
  return (
    <div>
      <div className="text-sm font-semibold text-white">{label}</div>
      <div role="radiogroup" aria-label={label} className={`mt-2 grid ${cols} gap-1 rounded-xl border border-white/10 bg-white/[0.03] p-1 sm:inline-grid sm:grid-flow-col sm:auto-cols-fr`}>
        <Segments>
          {options.map((o) => {
            const on = o.id === value;
            return (
              <button
                key={o.id}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => onChange(o.id)}
                className={`relative whitespace-nowrap rounded-lg px-3.5 py-2 text-sm font-medium transition-colors ${
                  on ? "text-onaccent" : "text-slate-300 hover:bg-white/[0.06] hover:text-white"
                }`}
              >
                {on && <SegmentPill className="rounded-lg bg-indigo-500 shadow-sm" />}
                <span className="relative">{o.label}</span>
              </button>
            );
          })}
        </Segments>
      </div>
      {hint && <p className="mt-1.5 text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

/** A theme as a small picture of itself: its background, with a line of accent and two of muted text. */
function ThemeTile({ name, on, onPick }: { name: ThemeName; on: boolean; onPick: () => void }) {
  const t = THEMES[name];
  const ink = THEME_MODE[name] === "dark" ? "rgb(255 255 255 / 0.16)" : "rgb(15 23 42 / 0.14)";
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      onClick={onPick}
      className={`lift group min-w-0 rounded-xl border p-1.5 text-left ${on ? "border-indigo-400 ring-1 ring-indigo-400" : "border-white/10 hover:border-white/25"}`}
    >
      <span className="relative block h-14 overflow-hidden rounded-lg border border-white/10 p-2" style={{ background: t.bg }}>
        <span className="block h-1.5 w-8 rounded-full" style={{ background: t.accent }} />
        <span className="mt-1.5 block h-1 w-full rounded-full" style={{ background: ink }} />
        <span className="mt-1 block h-1 w-2/3 rounded-full" style={{ background: ink }} />
        {on && (
          <span className="absolute right-1.5 top-1.5 grid h-4 w-4 place-items-center rounded-full bg-indigo-500 text-onaccent">
            <Check size={10} strokeWidth={3} />
          </span>
        )}
      </span>
      <span className="mt-1.5 block truncate px-0.5 text-xs font-medium text-slate-300 group-hover:text-white">{t.label}</span>
    </button>
  );
}

/** A ready-made menu as a small picture of itself: the window, with the menu where it would be. */
function MenuTile({ preset, on, onPick }: { preset: NavPreset; on: boolean; onPick: () => void }) {
  const { nav, navSize, navStyle } = preset.set;
  const bar = nav === "top";
  const words = navSize !== "icons";
  const thick = bar ? "h-3.5 w-full" : navSize === "icons" ? "w-3.5" : navSize === "wide" ? "w-12" : "w-9";
  return (
    <button
      type="button"
      role="radio"
      aria-checked={on}
      onClick={onPick}
      className={`lift group min-w-0 rounded-xl border p-1.5 text-left ${on ? "border-indigo-400 ring-1 ring-indigo-400" : "border-white/10 hover:border-white/25"}`}
    >
      <span
        aria-hidden
        className={`flex h-20 gap-2 overflow-hidden rounded-lg border border-white/10 bg-[rgb(var(--c-bg))] ${bar ? "flex-col" : nav === "right" ? "flex-row-reverse" : ""} ${navStyle === "floating" ? "p-1" : ""}`}
      >
        <span className={`flex shrink-0 gap-1 bg-white/[0.12] p-1 ${thick} ${bar ? "items-center" : "flex-col"} ${navStyle === "floating" ? "rounded-md" : ""}`}>
          {[0, 1, 2, 3, 4].map((i) => (
            <span key={i} className={`block shrink-0 rounded-full ${bar ? "h-1 w-3.5" : words ? "h-1 w-full" : "h-1.5 w-1.5"} ${i === 0 ? "bg-indigo-400" : "bg-white/30"}`} />
          ))}
        </span>
        <span className={`block min-w-0 flex-1 ${bar ? "px-2" : "p-2"}`}>
          <span className="block h-1.5 w-1/2 rounded-full bg-white/30" />
          <span className="mt-1.5 block h-1 w-full rounded-full bg-white/[0.12]" />
          <span className="mt-1 block h-1 w-2/3 rounded-full bg-white/[0.12]" />
        </span>
      </span>
      <span className="mt-1.5 flex items-center gap-1.5 px-0.5 text-xs font-medium text-slate-300 group-hover:text-white">
        <span className="truncate">{preset.label}</span>
        {on && <Check size={12} strokeWidth={3} className="ml-auto shrink-0 text-indigo-300" />}
      </span>
    </button>
  );
}

const names = Object.keys(THEMES) as ThemeName[];

// a top bar has no width to choose, so the same three settings say what it shows; and nothing in it opens, only the highlight moves
const TOP_SIZES: Option<(typeof NAV_SIZES)[number]["id"]>[] = [
  { id: "icons", label: "Icons" },
  { id: "default", label: "Names", hint: "Icons instead when the window is too narrow for the names" },
  { id: "wide", label: "Both", hint: "Icons with names when there is room; otherwise one or the other" },
];
const TOP_MOTIONS: Option<(typeof NAV_MOTIONS)[number]["id"]>[] = [
  { id: "smooth", label: "On", hint: "The highlight slides to the page you open" },
  { id: "instant", label: "Off" },
];

export function AppearanceClient() {
  const { pref, theme, setPref } = useTheme();
  const { appearance: a, update, reset } = useAppearance();
  const [replay, setReplay] = useState(0); // remounts the preview so its entrance, ring and counter play again
  const changed = (Object.keys(DEFAULT_APPEARANCE) as (keyof typeof DEFAULT_APPEARANCE)[]).some((k) => a[k] !== DEFAULT_APPEARANCE[k]);

  const pick = (p: ThemePref) => setPref(p);
  const preset = navPresetOf(a);
  const topBar = a.nav === "top";

  return (
    <div className={PAGE}>
      <PageHeader
        title="Appearance"
        subtitle="Make the app yours. Changes apply the moment you pick them and stay on this device."
        actions={
          <Button size="sm" onClick={reset} disabled={!changed}>
            <RotateCcw size={14} /> Reset
          </Button>
        }
      />

      {/* ---- preview: real components, so what you see here is what the app does ---- */}
      <Card className="mb-5 p-5 sm:p-6">
        <div className="mb-4 flex items-center justify-between gap-3">
          <h3 className="text-base font-semibold tracking-tight text-white">Preview</h3>
          <div className="flex items-center gap-1.5">
            <Button size="sm" onClick={() => setReplay((n) => n + 1)}>
              <Play size={12} /> Replay
            </Button>
            <Button size="sm" onClick={(e) => celebrate(e.currentTarget)}>
              <Sparkles size={12} /> Celebrate
            </Button>
          </div>
        </div>
        <div key={replay} className="stagger grid gap-5 md:grid-cols-[auto_1fr] md:items-center [&>*]:min-w-0">
          <div className="flex items-center gap-4">
            <Ring pct={72} size={88}>
              <div className="text-lg font-bold tabular-nums text-white">
                <CountUp value="72" />
                <span className="text-2xs font-medium text-slate-500">%</span>
              </div>
            </Ring>
            <div className="md:hidden">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-500">Solved</div>
              <div className="text-2xl font-extrabold tabular-nums text-white">
                <CountUp value="18/25" />
              </div>
            </div>
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-base font-semibold text-white">Idempotent consumers</span>
              <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-2xs font-semibold text-emerald-300">Easy</span>
              <span className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-2xs font-semibold text-slate-300">3 pts</span>
            </div>
            <ProgressBar className="mt-3" total={4} counts={{ TODO: 1, ATTEMPTED: 1, LEARNING: 1, DONE: 1 }} />
            <div className="mt-4 flex flex-wrap items-center gap-2">
              <span className="inline-flex h-9 items-center rounded-lg bg-indigo-500 px-4 text-sm font-semibold text-onaccent">Start timer</span>
              <span className="inline-flex h-9 items-center rounded-lg border border-white/10 px-4 text-sm font-semibold text-slate-300">Skip</span>
              <span className="ml-1 text-sm font-medium text-indigo-300">A link looks like this</span>
            </div>
          </div>
          <div className="md-body rounded-xl border border-white/10 bg-white/[0.02] p-4 md:col-span-2">
            <h3 style={{ marginTop: 0 }}>Reading size</h3>
            <p style={{ margin: 0 }}>
              This is how a note reads. A consumer that sees the same message twice must not apply it twice, so key the work on a stable id and keep the
              check <code>already_processed(id)</code> in the same transaction as the write.
            </p>
          </div>
        </div>
      </Card>

      {/* ---- theme ---- */}
      <Card className="mb-5 p-5 sm:p-6">
        <SectionTitle>Theme</SectionTitle>
        <div role="radiogroup" aria-label="Theme" className="grid gap-5">
          <button
            type="button"
            role="radio"
            aria-checked={pref === "system"}
            onClick={() => pick("system")}
            className={`flex items-center gap-3 rounded-xl border p-3 text-left transition ${pref === "system" ? "border-indigo-400 ring-1 ring-indigo-400" : "border-white/10 hover:border-white/25"}`}
          >
            <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-white/10 bg-white/[0.04] text-slate-300">
              <Monitor size={17} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold text-white">Auto</span>
              <span className="block text-xs text-slate-500">Follows your device: dark at night, light by day{pref === "system" ? ` (now ${THEMES[theme].label})` : ""}</span>
            </span>
            {pref === "system" && <Check size={16} className="shrink-0 text-indigo-300" />}
          </button>
          {(["dark", "light"] as const).map((mode) => (
            <div key={mode}>
              <div className="mb-2 text-2xs font-bold uppercase tracking-wider text-slate-500">{mode === "dark" ? "Dark" : "Light"}</div>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {names
                  .filter((n) => THEME_MODE[n] === mode)
                  .map((n) => (
                    <ThemeTile key={n} name={n} on={pref === n} onPick={() => pick(n)} />
                  ))}
              </div>
            </div>
          ))}
        </div>
      </Card>

      {/* ---- the app's menu ---- */}
      <Card className="mb-5 p-5 sm:p-6">
        <SectionTitle>Menu</SectionTitle>
        <p className="-mt-2 mb-4 text-xs text-slate-500">Start from a ready-made one, then change any part of it below. On a phone the menu is always a drawer.</p>
        <div role="radiogroup" aria-label="Ready-made menus" className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 xl:grid-cols-6">
          {NAV_PRESETS.map((p) => (
            <MenuTile key={p.id} preset={p} on={preset?.id === p.id} onPick={() => update(p.set)} />
          ))}
        </div>
        <div className="mt-6 grid gap-x-10 gap-y-6 md:grid-cols-2 [&>*]:min-w-0">
          <Segmented label="Position" value={a.nav} options={NAV_PLACES} onChange={(nav) => update({ nav })} />
          <Segmented label="Width" value={a.navSize} options={topBar ? TOP_SIZES : NAV_SIZES} onChange={(navSize) => update({ navSize })} />
          <Segmented label="Style" value={a.navStyle} options={NAV_STYLES} onChange={(navStyle) => update({ navStyle })} />
          <Segmented label={topBar ? "Lines between groups" : "Group names"} value={a.navGroups} options={NAV_GROUPS} onChange={(navGroups) => update({ navGroups })} />
          {!topBar && <Segmented label="Pointing at the icons" value={a.navOpen} options={NAV_OPENS} onChange={(navOpen) => update({ navOpen })} />}
          <Segmented label="Menu animation" value={a.navMotion} options={topBar ? TOP_MOTIONS : NAV_MOTIONS} onChange={(navMotion) => update({ navMotion })} />
          {!topBar && <Segmented label="In the Notebook" value={a.navNotes} options={NAV_NOTES} onChange={(navNotes) => update({ navNotes })} />}
        </div>
      </Card>

      <div className="grid gap-5 lg:grid-cols-2 [&>*]:min-w-0">
        {/* ---- colour and text ---- */}
        <Card className="p-5 sm:p-6">
          <SectionTitle>Colour and text</SectionTitle>
          <div className="grid gap-6">
            <div>
              <div className="text-sm font-semibold text-white">Accent</div>
              <div role="radiogroup" aria-label="Accent" className="mt-2.5 grid grid-cols-4 gap-y-3 sm:grid-cols-7">
                {ACCENTS.map((o) => {
                  const on = a.accent === o.id;
                  const colour = o.swatch ?? THEMES[theme].accent;
                  return (
                    <button
                      key={o.id}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      aria-label={o.label}
                      onClick={() => update({ accent: o.id })}
                      className="group flex flex-col items-center gap-1.5"
                    >
                      <span
                        className={`grid h-10 w-10 place-items-center rounded-full transition ${on ? "ring-2 ring-white/80 ring-offset-2 ring-offset-slate-950" : "group-hover:scale-105"} ${o.swatch ? "" : "border-2 border-dashed border-white/40"}`}
                        style={{ background: o.swatch ? colour : `${colour}33` }}
                      >
                        {on && <Check size={16} strokeWidth={3} className={o.swatch ? "text-white" : "text-slate-200"} />}
                      </span>
                      <span className={`text-2xs font-medium ${on ? "text-white" : "text-slate-500 group-hover:text-slate-300"}`}>{o.label}</span>
                    </button>
                  );
                })}
              </div>
              <p className="mt-2 text-xs text-slate-500">{a.accent === "theme" ? "Each theme keeps its own accent." : "Used for buttons, rings, links and highlights, in every theme."}</p>
            </div>
            <Segmented label="Interface size" value={a.size} options={SIZES} onChange={(size) => update({ size })} />
            <Segmented label="Reading size (notes)" value={a.reading} options={READINGS} onChange={(reading) => update({ reading })} />
            <Segmented label="Typeface" value={a.typeface} options={TYPEFACES} onChange={(typeface) => update({ typeface })} />
          </div>
        </Card>

        {/* ---- shape and motion ---- */}
        <Card className="self-start p-5 sm:p-6">
          <SectionTitle>Shape and motion</SectionTitle>
          <div className="grid gap-6">
            <Segmented label="Corners" value={a.roundness} options={ROUNDNESS} onChange={(roundness) => update({ roundness })} />
            <Segmented label="Motion" value={a.motion} options={MOTIONS} onChange={(motion) => update({ motion })} />
            <p className="text-xs leading-relaxed text-slate-500">
              If your device is set to reduce motion, Full becomes Calm on its own. Press Replay in the preview to see the difference.
            </p>
          </div>
        </Card>
      </div>
    </div>
  );
}
