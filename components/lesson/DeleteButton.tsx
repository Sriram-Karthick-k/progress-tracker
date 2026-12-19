"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { Loader2, Trash2, X } from "lucide-react";

type Target =
  | { kind: "lesson"; slug: string; title: string }
  | { kind: "folder"; path: string; name: string; lessons: number; folders: number };

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? "" : "s"}`;

/**
 * A delete button with its own "are you sure" window. A video goes with its saved voice-over; a folder goes with the videos
 * and folders in it. `icon` is a round trash button for the corner of a picture, `quiet` a plain one for a row or a card's footer,
 * `text` a labelled one for a page header.
 * After the delete the page refreshes, or goes to `leaveTo` when the page itself was what got deleted.
 */
export function DeleteButton({ target, variant = "icon", className = "", leaveTo }: { target: Target; variant?: "icon" | "quiet" | "text"; className?: string; leaveTo?: string }) {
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

  const name = target.kind === "lesson" ? target.title : target.name;
  const what =
    target.kind === "lesson"
      ? `“${target.title}” and its saved voice-over will be deleted from this PC.`
      : target.lessons === 0 && target.folders === 0
        ? `The empty folder ${target.name} will be removed.`
        : `The folder ${target.name}${target.folders > 0 ? `, ${plural(target.folders, "folder")} inside it` : ""} and ${plural(target.lessons, "video")} (with their saved voice-overs) will be deleted from this PC.`;

  async function remove() {
    setBusy(true);
    setError("");
    const res =
      target.kind === "lesson"
        ? await fetch(`/api/lessons/${encodeURIComponent(target.slug)}`, { method: "DELETE" }).catch(() => null)
        : await fetch("/api/lessons/folders", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ path: target.path }) }).catch(() => null);
    const d = await res?.json().catch(() => ({}));
    setBusy(false);
    if (!res?.ok) return setError(d?.error || "It could not be deleted.");
    setOpen(false);
    // the page that was deleted cannot refresh itself, so go to the folder with a full load (it shows what is on disk)
    if (leaveTo !== undefined) window.location.assign(leaveTo);
    else router.refresh();
  }

  const label = target.kind === "lesson" ? `Delete video ${name}` : `Delete folder ${name}`;
  const dialog = (
    <div className="fixed inset-0 z-50 grid place-items-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => !busy && setOpen(false)} />
      <div role="alertdialog" aria-modal="true" aria-label={label} className="relative w-full max-w-sm rounded-2xl border border-white/10 bg-slate-900 p-6 shadow-2xl">
        <button type="button" onClick={() => !busy && setOpen(false)} aria-label="Close" className="absolute right-4 top-4 rounded-md p-1 text-slate-500 transition hover:text-white">
          <X size={16} aria-hidden />
        </button>
        <span className="grid h-10 w-10 place-items-center rounded-xl bg-rose-500/15 text-rose-300">
          <Trash2 size={18} aria-hidden />
        </span>
        <h2 className="mt-3 text-lg font-bold tracking-tight text-white">{target.kind === "lesson" ? "Delete this video?" : `Delete the folder ${name}?`}</h2>
        <p className="mt-1.5 text-sm leading-relaxed text-slate-400">{what}</p>
        <p className="mt-1 text-sm font-medium text-slate-300">This cannot be undone.</p>
        {error && (
          <div role="alert" className="mt-3 text-sm text-rose-500">
            {error}
          </div>
        )}
        <div className="mt-5 flex gap-2">
          <button type="button" autoFocus onClick={() => setOpen(false)} disabled={busy} className="inline-flex flex-1 items-center justify-center rounded-xl border border-white/10 px-4 py-2.5 text-sm font-semibold text-slate-200 transition hover:border-white/25 hover:text-white disabled:opacity-50">
            Cancel
          </button>
          <button type="button" onClick={remove} disabled={busy} className="inline-flex flex-1 items-center justify-center gap-2 rounded-xl bg-rose-500 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-rose-400 disabled:opacity-60">
            {busy ? <Loader2 size={15} className="animate-spin" aria-hidden /> : <Trash2 size={15} aria-hidden />} Delete
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {variant === "quiet" ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={label}
          title="Delete"
          className={`relative z-10 grid h-9 w-9 shrink-0 place-items-center rounded-lg text-slate-500 transition hover:bg-rose-500/10 hover:text-rose-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-rose-400 ${className}`}
        >
          <Trash2 size={15} aria-hidden />
        </button>
      ) : variant === "icon" ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={label}
          title="Delete"
          className={`grid h-9 w-9 place-items-center rounded-full bg-black/55 text-slate-200 backdrop-blur-sm transition hover:bg-rose-500/85 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-rose-400 ${className}`}
        >
          <Trash2 size={15} aria-hidden />
        </button>
      ) : (
        <button type="button" onClick={() => setOpen(true)} className={`inline-flex items-center gap-2 rounded-xl border border-white/10 px-3.5 py-2 text-sm font-semibold text-slate-300 transition hover:border-rose-400/50 hover:text-rose-300 ${className}`}>
          <Trash2 size={14} aria-hidden /> Delete
        </button>
      )}
      {mounted && open && createPortal(dialog, document.body)}
    </>
  );
}
