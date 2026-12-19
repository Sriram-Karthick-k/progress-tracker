import Link from "next/link";
import { Monitor } from "lucide-react";

/** Live voice rounds need the microphone and the speech engine, which only exist on the PC the app runs on. */
export function PcOnlyNotice({
  title = "Voice interviews run on the PC",
  text = "The microphone and the speech engine live on the computer the app runs on. Open this page there as localhost. Finished reports can be read from here.",
  href = "/interview",
  label = "Back to Interview",
}: {
  title?: string;
  text?: string;
  href?: string;
  label?: string;
} = {}) {
  return (
    <div className="grid min-h-[60vh] place-items-center px-6 py-10">
      <div className="max-w-sm text-center">
        <div className="mx-auto grid h-12 w-12 place-items-center rounded-2xl border border-white/10 bg-white/[0.04] text-slate-300">
          <Monitor size={22} aria-hidden />
        </div>
        <h1 className="mt-4 text-lg font-bold text-white">{title}</h1>
        <p className="mt-2 text-sm text-slate-400">{text}</p>
        <Link href={href} className="mt-5 inline-flex h-9 items-center rounded-lg border border-white/10 bg-white/[0.04] px-4 text-sm font-semibold text-slate-200 transition hover:bg-white/[0.08]">
          {label}
        </Link>
      </div>
    </div>
  );
}
