"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Loader2, RotateCcw, Trash2 } from "lucide-react";
import { ActionMenu, type MenuItem } from "@/components/ui/ActionMenu";
import { celebrate } from "@/lib/appearance/celebrate";
import { toast, useConfirm } from "@/components/ui";

/**
 * Everything you can do to a whole session, in one place: mark it completed (or reopen it) and delete it.
 * `row` is the "..." menu on the Practice list. `page` is the header of a session: the Complete button where you can see
 * it, and the rarely wanted Delete behind the "..." next to it. Marking completed leaves every item as it is.
 */
export function SessionActions({ n, title, completed, variant }: { n: number; title: string; completed: boolean; variant: "row" | "page" }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const ask = useConfirm();

  // `origin`: the button that was pressed, where the confetti comes from (the "..." menu has none, so it rises from the middle)
  async function toggle(origin?: Element | null) {
    setBusy(true);
    try {
      const r = await fetch("/api/practice", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ session: n, completed: !completed }) });
      if (!r.ok) toast.error((await r.json().catch(() => ({}))).error || "Could not save.");
      else {
        if (!completed) celebrate(origin);
        router.refresh();
      }
    } catch {
      toast.error("Could not reach the app.");
    } finally {
      setBusy(false);
    }
  }

  const complete: MenuItem = completed
    ? { label: "Reopen session", icon: <RotateCcw size={15} />, onClick: () => toggle() }
    : { label: "Mark as completed", icon: <CheckCircle2 size={15} />, onClick: () => toggle() };
  // the note, and a MySQL session's databases, are gone for good, so it asks first
  async function deleteSession() {
    const yes = await ask({
      title: `Delete Practice ${n}?`,
      description: (
        <>
          <span className="text-slate-200">{title}</span> and everything you recorded in it will be removed. This cannot be undone.
        </>
      ),
      confirmLabel: "Delete",
      tone: "danger",
    });
    if (!yes) return;
    setBusy(true);
    try {
      const r = await fetch("/api/practice", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ session: n }) });
      if (!r.ok) return void toast.error((await r.json().catch(() => ({}))).error || "Could not delete it.");
      try {
        // the timer and the query text this browser kept for it
        for (const k of Object.keys(localStorage)) if (k === `practice.timer.${n}` || k.startsWith(`practice.sql.${n}.`)) localStorage.removeItem(k);
      } catch {
        /* no storage */
      }
      toast.success(`Practice ${n} deleted`);
      if (window.location.pathname === `/practice/${n}`) router.push("/practice");
      else router.refresh();
    } catch {
      toast.error("Could not reach the app.");
    } finally {
      setBusy(false);
    }
  }
  const remove: MenuItem = { label: "Delete session", icon: <Trash2 size={15} />, onClick: () => void deleteSession(), tone: "danger" };

  return (
    <>
      {variant === "page" ? (
        <div className="flex items-center gap-1.5">
          <button
            onClick={(e) => toggle(e.currentTarget)}
            disabled={busy}
            className={`inline-flex h-9 flex-1 items-center justify-center gap-2 rounded-lg border px-3.5 text-sm font-semibold transition disabled:opacity-60 sm:flex-none ${
              completed ? "border-white/10 text-slate-300 hover:border-white/25 hover:text-white" : "border-emerald-500/40 bg-emerald-500/10 text-emerald-400 hover:bg-emerald-500/15"
            }`}
          >
            {busy ? <Loader2 size={15} className="animate-spin" /> : completed ? <RotateCcw size={15} /> : <CheckCircle2 size={15} />}
            {completed ? "Reopen" : "Mark as completed"}
          </button>
          <ActionMenu items={[remove]} label="More actions" />
        </div>
      ) : (
        <ActionMenu items={[complete, remove]} label={`Actions for practice ${n}`} />
      )}
    </>
  );
}
