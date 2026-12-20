"use client";

import * as AD from "@radix-ui/react-alert-dialog";
import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from "react";
import { Button } from "./button";

// "Are you sure?" in the app's own dialog, for anything that cannot be taken back. One question at a time:
//   const confirm = useConfirm();
//   if (await confirm({ title: "Delete this video?", description: "...", confirmLabel: "Delete", tone: "danger" })) ...
export type ConfirmOptions = { title: string; description?: ReactNode; confirmLabel?: string; cancelLabel?: string; tone?: "default" | "danger" };
type Ask = (options: ConfirmOptions) => Promise<boolean>;

const Ctx = createContext<Ask>(async () => false);
export const useConfirm = (): Ask => useContext(Ctx);

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [opts, setOpts] = useState<ConfirmOptions | null>(null);
  const answer = useRef<((yes: boolean) => void) | null>(null);

  const ask = useCallback<Ask>((options) => {
    answer.current?.(false); // a question still open is answered "no"
    setOpts(options);
    setOpen(true);
    return new Promise<boolean>((resolve) => {
      answer.current = resolve;
    });
  }, []);

  const finish = (yes: boolean) => {
    setOpen(false);
    answer.current?.(yes);
    answer.current = null;
  };

  return (
    <Ctx.Provider value={ask}>
      {children}
      <AD.Root open={open} onOpenChange={(o) => !o && finish(false)}>
        <AD.Portal>
          <AD.Overlay className="fixed inset-0 z-[70] bg-black/60 backdrop-blur-sm data-[state=open]:animate-[fade-in_0.16s_ease-out]" />
          <AD.Content className="fixed left-1/2 top-1/2 z-[71] w-[calc(100vw-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-white/10 bg-slate-900 p-6 shadow-card outline-none data-[state=open]:animate-[pop-in_0.2s_ease-out]">
            <AD.Title className="text-lg font-semibold text-white">{opts?.title}</AD.Title>
            {opts?.description && <AD.Description className="mt-2 text-sm leading-relaxed text-slate-400">{opts.description}</AD.Description>}
            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <AD.Cancel asChild>
                <Button variant="secondary">{opts?.cancelLabel ?? "Cancel"}</Button>
              </AD.Cancel>
              <AD.Action asChild>
                <Button variant={opts?.tone === "danger" ? "danger" : "primary"} onClick={() => finish(true)}>
                  {opts?.confirmLabel ?? "Confirm"}
                </Button>
              </AD.Action>
            </div>
          </AD.Content>
        </AD.Portal>
      </AD.Root>
    </Ctx.Provider>
  );
}
