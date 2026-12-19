"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import { FolderPlus, X } from "lucide-react";
import { folderLabel, folderNameProblem } from "@/lib/lessonPath";

/** "New folder": one name, made inside the folder that is open. */
export function NewFolder({ parent, openOnLoad = false }: { parent: string; openOnLoad?: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState(openOnLoad);
  const [mounted, setMounted] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => setMounted(true), []);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  async function make() {
    const problem = folderNameProblem(name);
    if (problem) return setError(problem);
    setBusy(true);
    setError("");
    const r = await fetch("/api/lessons/folders", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ parent, name: name.trim() }) }).catch(() => null);
    const d = await r?.json().catch(() => ({}));
    setBusy(false);
    if (!r?.ok) return setError(d?.error || "The folder could not be made.");
    setOpen(false);
    setName("");
    router.refresh();
  }

  const dialog = (
    <div className="fixed inset-0 z-50 grid place-items-center p-4">
      <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setOpen(false)} />
      <form
        role="dialog"
        aria-modal="true"
        aria-label="New folder"
        onSubmit={(e) => {
          e.preventDefault();
          void make();
        }}
        className="relative w-full max-w-sm rounded-2xl border border-white/10 bg-slate-900 p-6 shadow-2xl"
      >
        <button type="button" onClick={() => setOpen(false)} aria-label="Close" className="absolute right-4 top-4 rounded-md p-1 text-slate-500 transition hover:text-white">
          <X size={16} aria-hidden />
        </button>
        <h2 className="text-lg font-bold tracking-tight text-white">New folder</h2>
        <p className="mt-1 text-sm text-slate-400">Made inside {folderLabel(parent)}.</p>
        <label htmlFor="folder-name" className="mt-4 block text-sm font-semibold text-white">
          Name
        </label>
        <input
          id="folder-name"
          autoFocus
          value={name}
          maxLength={30}
          onChange={(e) => {
            setName(e.target.value);
            setError("");
          }}
          placeholder="e.g. Concurrency"
          className="mt-2 w-full rounded-lg border border-white/10 bg-slate-950/70 px-3 py-2 text-sm text-white outline-none placeholder:text-slate-600 focus:border-indigo-400/60"
        />
        {error && <div className="mt-2 text-sm text-rose-500">{error}</div>}
        <button type="submit" disabled={busy || !name.trim()} className="mt-5 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-indigo-500 px-4 py-2.5 text-sm font-semibold text-onaccent transition hover:bg-indigo-400 disabled:cursor-not-allowed disabled:opacity-50">
          <FolderPlus size={15} aria-hidden /> Make the folder
        </button>
      </form>
    </div>
  );

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-2 rounded-xl border border-white/10 px-4 py-2.5 text-sm font-semibold text-slate-200 transition hover:border-white/25 hover:text-white"
      >
        <FolderPlus size={15} aria-hidden /> New folder
      </button>
      {mounted && open && createPortal(dialog, document.body)}
    </>
  );
}
