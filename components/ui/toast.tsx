"use client";

import { Toaster as Sonner, toast } from "sonner";
import { useTheme } from "@/components/appearance/ThemeProvider";

export { toast };

/** Mounted once in the root layout. Messages that appear after something was saved, synced, copied, started or failed. */
export function Toaster() {
  const { mode } = useTheme();
  return (
    <Sonner
      theme={mode === "light" ? "light" : "dark"}
      position="bottom-right"
      closeButton
      gap={10}
      offset={20}
      toastOptions={{
        duration: 4200,
        classNames: {
          toast: "!rounded-xl !border !border-white/10 !bg-slate-900 !text-slate-100 !shadow-card !text-sm !font-medium",
          description: "!text-slate-400 !text-xs",
          closeButton: "!border-white/10 !bg-slate-800 !text-slate-300",
          success: "[&_[data-icon]]:!text-emerald-400",
          error: "[&_[data-icon]]:!text-rose-400",
        },
      }}
    />
  );
}
