"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { CheckCircle2, Loader2, RotateCcw, Trash2, X } from "lucide-react";
import { ActionMenu, type MenuItem } from "@/components/ActionMenu";
import { celebrate } from "@/lib/celebrate";

/** The confirmation before a session is deleted (the note, and a MySQL session's databases, are gone for good). */
function DeleteDialog({ n, title, onClose }: { n: number; title: string; onClose: () => void }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !busy && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [busy, onClose]);

  async function remove() {
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/practice", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ session: n }) });
      if (!r.ok) {
        setError((await r.json().catch(() => ({}))).error || "Could not delete it.");
        return;
      }
      try {
        // the timer and the query text this browser kept for it
        for (const k of Object.keys(localStorage)) if (k === `practice.timer.${n}` || k.startsWith(`practice.sql.${n}.`)) localStorage.removeItem(k);
      } catch {
        /* no storage */
      }
      onClose();
      if (window.location.pathname === `/practice/${n}`) router.push("/practice");
      else router.refresh();
    } catch {
      setError("Could not reach the app.");
    } finally {
      setBusy(false);
    }
  }

  return createPortal(
    <div className="fixed inset-0 z-50 grid place-items-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => !busy && onClose()} />
      <div role="dialog" aria-modal="true" aria-label={`Delete practice ${n}`} className="relative w-full max-w-sm rounded-2xl border border-white/10 bg-slate-900 p-6 shadow-2xl">
        <button onClick={onClose} disabled={busy} aria-label="Close" className="absolute right-4 top-4 rounded-md p-1 text-slate-500 transition hover:text-white">
          <X size={16} />
        </button>
        <div className="grid h-10 w-10 place-items-center rounded-xl bg-rose-500/15 text-rose-400">
          <Trash2 size={18} />
        </div>
        <h2 className="mt-4 text-lg font-bold text-white">Delete Practice {n}?</h2>
        <p className="mt-1.5 text-sm leading-relaxed text-slate-400">
          <span className="text-slate-200">{title}</span> and everything you recorded in it will be removed. This cannot be undone.
        </p>
        {error && <div className="mt-3 text-sm text-rose-400">{error}</div>}
        <div className="mt-5 flex justify-end gap-2">
          <button onClick={onClose} disabled={busy} className="rounded-lg border border-white/10 px-4 py-2 text-sm font-semibold text-slate-300 transition hover:border-white/25 hover:text-white">
            Cancel
          </button>
          <button onClick={remove} disabled={busy} className="inline-flex items-center gap-2 rounded-lg bg-rose-500 px-4 py-2 text-sm font-semibold text-white transition hover:bg-rose-400 disabled:opacity-60">
            {busy ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />} Delete
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}

/**
 * Everything you can do to a whole session, in one place: mark it completed (or reopen it) and delete it.
 * `row` is the "..." menu on the Practice list. `page` is the header of a session: the Complete button where you can see
 * it, and the rarely wanted Delete behind the "..." next to it. Marking completed leaves every item as it is.
 */
export function SessionActions({ n, title, completed, variant }: { n: number; title: string; completed: boolean; variant: "row" | "page" }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  // `origin`: the button that was pressed, where the confetti comes from (the "..." menu has none, so it rises from the middle)
  async function toggle(origin?: Element | null) {
    setBusy(true);
    try {
      const r = await fetch("/api/practice", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ session: n, completed: !completed }) });
      if (!r.ok) window.alert((await r.json().catch(() => ({}))).error || "Could not save.");
      else {
        if (!completed) celebrate(origin);
        router.refresh();
      }
    } catch {
      window.alert("Could not reach the app.");
    } finally {
      setBusy(false);
    }
  }

  const complete: MenuItem = completed
    ? { label: "Reopen session", icon: <RotateCcw size={15} />, onClick: () => toggle() }
    : { label: "Mark as completed", icon: <CheckCircle2 size={15} />, onClick: () => toggle() };
  const remove: MenuItem = { label: "Delete session", icon: <Trash2 size={15} />, onClick: () => setConfirm(true), tone: "danger" };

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
      {mounted && confirm && <DeleteDialog n={n} title={title} onClose={() => setConfirm(false)} />}
    </>
  );
}
