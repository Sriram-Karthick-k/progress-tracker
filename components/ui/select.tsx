"use client";

import * as S from "@radix-ui/react-select";
import { Check, ChevronDown } from "lucide-react";
import type { ReactNode } from "react";
import { cx } from "./cx";

// A dropdown that looks and works the same everywhere (the browser's own list does neither). Values may be "" ("All"): Radix
// reserves the empty string, so it is swapped for a private word on the way in and out.
const EMPTY = "__none__";
const enc = (v: string) => (v === "" ? EMPTY : v);
const dec = (v: string) => (v === EMPTY ? "" : v);

export type SelectOption = { value: string; label: string; hint?: string; icon?: ReactNode; /** Options with the same group sit under one heading (they must be next to each other). */ group?: string };

/** The options in order, cut into runs that share a group ("" = no heading). */
function groupsOf(options: SelectOption[]): [string, SelectOption[]][] {
  const out: [string, SelectOption[]][] = [];
  for (const o of options) {
    const g = o.group ?? "";
    const last = out[out.length - 1];
    if (last && last[0] === g) last[1].push(o);
    else out.push([g, [o]]);
  }
  return out;
}

export function Select({
  value,
  onValueChange,
  options,
  label,
  placeholder = "Choose",
  size = "md",
  className,
  triggerClassName,
  disabled,
  id,
  icon,
  contentAttrs,
}: {
  value: string;
  onValueChange: (value: string) => void;
  options: SelectOption[];
  /** The accessible name when there is no visible label. */
  label: string;
  placeholder?: string;
  size?: "sm" | "md";
  className?: string;
  triggerClassName?: string;
  disabled?: boolean;
  id?: string;
  icon?: ReactNode;
  /** Attributes for the open list, for a panel that decides by an attribute whether a click was inside it. */
  contentAttrs?: Record<string, string>;
}) {
const item = (o: SelectOption) => (
    <S.Item
      key={o.value || EMPTY}
      value={enc(o.value)}
      className="relative flex min-h-[2.25rem] cursor-pointer select-none items-center gap-2 rounded-lg py-1.5 pl-8 pr-3 text-sm text-slate-200 outline-none data-[disabled]:opacity-40 data-[highlighted]:bg-white/[0.08] data-[highlighted]:text-white"
    >
      <S.ItemIndicator className="absolute left-2.5 grid place-items-center text-indigo-300">
        <Check size={14} aria-hidden />
      </S.ItemIndicator>
      {o.icon}
      <S.ItemText>{o.label}</S.ItemText>
      {o.hint && <span className="ml-auto pl-3 text-xs text-slate-500">{o.hint}</span>}
    </S.Item>
  );
  return (
    <S.Root value={enc(value)} onValueChange={(v) => onValueChange(dec(v))} disabled={disabled}>
      <S.Trigger
        id={id}
        aria-label={label}
        className={cx(
          "group inline-flex w-full items-center justify-between gap-2 rounded-lg border border-white/10 bg-white/[0.03] text-left text-slate-100 outline-none transition",
          "hover:border-white/20 focus-visible:border-indigo-400/70 focus-visible:ring-2 focus-visible:ring-indigo-400/25 data-[state=open]:border-indigo-400/70 data-[placeholder]:text-slate-500 disabled:cursor-not-allowed disabled:opacity-50",
          size === "sm" ? "h-9 px-3 text-xs" : "h-10 px-3 text-sm",
          className,
          triggerClassName,
        )}
      >
        <span className="flex min-w-0 items-center gap-2">
          {icon}
          <span className="truncate">
            <S.Value placeholder={placeholder} />
          </span>
        </span>
        <S.Icon asChild>
          <ChevronDown size={15} className="shrink-0 text-slate-500 transition group-data-[state=open]:rotate-180" aria-hidden />
        </S.Icon>
      </S.Trigger>
      <S.Portal>
        <S.Content
          position="popper"
          sideOffset={6}
          collisionPadding={12}
          {...contentAttrs}
          className="z-[80] max-h-[min(22rem,var(--radix-select-content-available-height))] min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-xl border border-white/10 bg-slate-900 shadow-card data-[state=open]:animate-[fade-in_0.14s_ease-out]"
        >
          <S.Viewport className="p-1.5">
            {groupsOf(options).map(([group, list]) =>
              group ? (
                <S.Group key={group}>
                  <S.Label className="px-3 pb-1 pt-2.5 text-2xs font-semibold uppercase tracking-[0.08em] text-slate-500">{group}</S.Label>
                  {list.map(item)}
                </S.Group>
              ) : (
                list.map(item)
              ),
            )}
          </S.Viewport>
        </S.Content>
      </S.Portal>
    </S.Root>
  );
}
