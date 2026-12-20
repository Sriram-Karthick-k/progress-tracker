"use client";

import { useRouter } from "next/navigation";
import { Trash2 } from "lucide-react";
import { toast, useConfirm } from "@/components/ui";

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
  const ask = useConfirm();

  const name = target.kind === "lesson" ? target.title : target.name;
  const what =
    target.kind === "lesson"
      ? `“${target.title}” and its saved voice-over will be deleted from this PC.`
      : target.lessons === 0 && target.folders === 0
        ? `The empty folder ${target.name} will be removed.`
        : `The folder ${target.name}${target.folders > 0 ? `, ${plural(target.folders, "folder")} inside it` : ""} and ${plural(target.lessons, "video")} (with their saved voice-overs) will be deleted from this PC.`;

  // asks first (a video goes with its voice-over, a folder with everything in it), then deletes and says so
  async function run() {
    const yes = await ask({
      title: target.kind === "lesson" ? "Delete this video?" : `Delete the folder ${name}?`,
      description: (
        <>
          {what} <span className="font-medium text-slate-300">This cannot be undone.</span>
        </>
      ),
      confirmLabel: "Delete",
      tone: "danger",
    });
    if (!yes) return;
    const res =
      target.kind === "lesson"
        ? await fetch(`/api/lessons/${encodeURIComponent(target.slug)}`, { method: "DELETE" }).catch(() => null)
        : await fetch("/api/lessons/folders", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ path: target.path }) }).catch(() => null);
    const d = await res?.json().catch(() => ({}));
    if (!res?.ok) return void toast.error(d?.error || "It could not be deleted.");
    toast.success(target.kind === "lesson" ? "Video deleted" : "Folder deleted");
    // the page that was deleted cannot refresh itself, so go to the folder with a full load (it shows what is on disk)
    if (leaveTo !== undefined) window.location.assign(leaveTo);
    else router.refresh();
  }

  const label = target.kind === "lesson" ? `Delete video ${name}` : `Delete folder ${name}`;
  return (
    <>
      {variant === "quiet" ? (
        <button
          type="button"
          onClick={() => void run()}
          aria-label={label}
          title="Delete"
          className={`relative z-10 grid h-9 w-9 shrink-0 place-items-center rounded-lg text-slate-500 transition hover:bg-rose-500/10 hover:text-rose-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-rose-400 ${className}`}
        >
          <Trash2 size={15} aria-hidden />
        </button>
      ) : variant === "icon" ? (
        <button
          type="button"
          onClick={() => void run()}
          aria-label={label}
          title="Delete"
          className={`grid h-9 w-9 place-items-center rounded-full bg-black/55 text-slate-200 backdrop-blur-sm transition hover:bg-rose-500/85 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-rose-400 ${className}`}
        >
          <Trash2 size={15} aria-hidden />
        </button>
      ) : (
        <button type="button" onClick={() => void run()} className={`inline-flex items-center gap-2 rounded-xl border border-white/10 px-3.5 py-2 text-sm font-semibold text-slate-300 transition hover:border-rose-400/50 hover:text-rose-300 ${className}`}>
          <Trash2 size={14} aria-hidden /> Delete
        </button>
      )}
    </>
  );
}
