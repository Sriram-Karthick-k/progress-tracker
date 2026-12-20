"use client";

import { useEffect } from "react";
import { LayoutDashboard, RotateCw } from "lucide-react";
import { Button, ButtonLink, PAGE } from "@/components/ui";
import { Illustration } from "@/components/ui/illustrations";

// What shows when a page breaks while it is being drawn: the app around it stays, and there is a way to try again.
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return (
    <div className={`${PAGE} grid min-h-[70vh] place-items-center`}>
      <div className="flex max-w-md flex-col items-center text-center">
        <Illustration name="error" className="h-32" />
        <h1 className="mt-5 text-2xl font-semibold tracking-tight text-white sm:text-3xl">Something went wrong</h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-400">This page could not be shown. Your notes and progress are safe. Trying again often fixes it.</p>
        {error.digest && <p className="mt-2 text-xs text-slate-500">Reference {error.digest}</p>}
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <Button variant="primary" onClick={reset} icon={<RotateCw size={16} aria-hidden />}>
            Try again
          </Button>
          <ButtonLink href="/" icon={<LayoutDashboard size={16} aria-hidden />}>
            Dashboard
          </ButtonLink>
        </div>
      </div>
    </div>
  );
}
