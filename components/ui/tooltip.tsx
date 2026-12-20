"use client";

import * as T from "@radix-ui/react-tooltip";
import type { ReactNode } from "react";

/** Mounted once in the root layout: every tooltip waits the same short moment, and moving between two shows the next at once. */
export function TooltipProvider({ children }: { children: ReactNode }) {
  return (
    <T.Provider delayDuration={350} skipDelayDuration={250}>
      {children}
    </T.Provider>
  );
}

/** A label that appears beside a control on hover or keyboard focus (never on a phone, which has no hover). */
export function Tip({ label, children, side = "top" }: { label: ReactNode; children: ReactNode; side?: "top" | "bottom" | "left" | "right" }) {
  return (
    <T.Root>
      <T.Trigger asChild>{children}</T.Trigger>
      <T.Portal>
        <T.Content
          side={side}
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
