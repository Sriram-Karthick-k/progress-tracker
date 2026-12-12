"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { Loader2, Trash2, X } from "lucide-react";

/**
 * A delete button with its own confirmation. `icon` is the quiet version for a list row (it shows on hover),
 * `button` the labelled one for a session page. It sits next to a link, never inside it, so a click in the
 * dialog (which React bubbles through the portal) cannot trigger that link.
 */
export function DeleteSession({ n, title, variant = "button" }: { n: number; title: string; variant?: "icon" | "button" }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => setMounted(true), []);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && !busy && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, busy]);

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
      setOpen(false);
      if (window.location.pathname === `/practice/${n}`) router.push("/practice");
      else router.refresh();
    } catch {
      setError("Could not reach the app.");
    } finally {
      setBusy(false);
    }
  }

  const dialog = (
    <div className="fixed inset-0 z-50 grid place-items-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => !busy && setOpen(false)} />
      <div role="dialog" aria-modal="true" aria-label={`Delete practice ${n}`} className="relative w-full max-w-sm rounded-2xl border border-white/10 bg-slate-900 p-6 shadow-2xl">
        <button onClick={() => setOpen(false)} disabled={busy} aria-label="Close" className="absolute right-4 top-4 rounded-md p-1 text-slate-500 transition hover:text-white">
          <X size={16} />
        </button>
        <div className="grid h-10 w-10 place-items-center rounded-xl bg-rose-500/15 text-rose-300">
          <Trash2 size={18} />
        </div>
        <h2 className="mt-4 text-lg font-bold text-white">Delete Practice {n}?</h2>
        <p className="mt-1.5 text-sm leading-relaxed text-slate-400">
          <span className="text-slate-200">{title}</span> and everything you recorded in it will be removed. This cannot be undone.
        </p>
        {error && <div className="mt-3 text-sm text-rose-300">{error}</div>}
        <div className="mt-5 flex justify-end gap-2">
          <button onClick={() => setOpen(false)} disabled={busy} className="rounded-lg border border-white/10 px-4 py-2 text-sm font-semibold text-slate-300 transition hover:border-white/25 hover:text-white">
            Cancel
          </button>
          <button onClick={remove} disabled={busy} className="inline-flex items-center gap-2 rounded-lg bg-rose-500 px-4 py-2 text-sm font-semibold text-white transition hover:bg-rose-400 disabled:opacity-60">
            {busy ? <Loader2 size={14} className="animate-spin" /> : <Trash2 size={14} />} Delete
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {variant === "icon" ? (
        <button
          onClick={() => setOpen(true)}
          title={`Delete practice ${n}`}
          aria-label={`Delete practice ${n}`}
          className="grid h-8 w-8 place-items-center rounded-lg text-slate-600 opacity-0 transition hover:bg-rose-500/10 hover:text-rose-300 focus:opacity-100 group-hover:opacity-100"
        >
          <Trash2 size={15} />
        </button>
      ) : (
        <button onClick={() => setOpen(true)} className="inline-flex items-center gap-1.5 text-sm text-slate-500 transition hover:text-rose-300">
          <Trash2 size={14} /> Delete
        </button>
      )}
      {mounted && open && createPortal(dialog, document.body)}
    </>
  );
}
