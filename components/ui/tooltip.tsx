"use client";

import * as T from "@radix-ui/react-tooltip";
import { useRef, useState, type ReactNode } from "react";

/** Mounted once in the root layout: every tooltip waits the same short moment, and moving between two shows the next at once. */
export function TooltipProvider({ children }: { children: ReactNode }) {
  return (
    <T.Provider delayDuration={350} skipDelayDuration={250}>
      {children}
    </T.Provider>
  );
}

export type TipSide = "top" | "bottom" | "left" | "right";

/**
 * A label that appears beside a control on hover or keyboard focus (never on a phone, which has no hover). `side` can be a function of the
 * control, asked each time the label is about to show: it says which side, or null when the label is not needed right now.
 */
export function Tip({ label, children, side = "top" }: { label: ReactNode; children: ReactNode; side?: TipSide | ((control: HTMLElement) => TipSide | null) }) {
  const control = useRef<HTMLButtonElement>(null);
  const [at, setAt] = useState<TipSide | null>(null);
  const asks = typeof side === "function";
  return (
    <T.Root {...(asks ? { open: at !== null, onOpenChange: (o: boolean) => setAt(o && control.current ? side(control.current) : null) } : {})}>
      <T.Trigger ref={control} asChild>
        {children}
      </T.Trigger>
      <T.Portal>
        <T.Content
          side={asks ? (at ?? "top") : side}
          sideOffset={8}
          collisionPadding={12}
          className="z-[90] max-w-[18rem] rounded-lg border border-white/10 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-100 shadow-card data-[state=delayed-open]:animate-[fade-in_0.14s_ease-out]"
        >
          {label}
        </T.Content>
      </T.Portal>
    </T.Root>
  );
}
