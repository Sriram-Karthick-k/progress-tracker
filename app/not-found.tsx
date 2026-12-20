import { ArrowLeft, LayoutDashboard } from "lucide-react";
import { ButtonLink, PAGE } from "@/components/ui";
import { Illustration } from "@/components/ui/illustrations";

export const metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <div className={`${PAGE} grid min-h-[70vh] place-items-center`}>
      <div className="flex max-w-md flex-col items-center text-center">
        <Illustration name="lost" className="h-36" />
        <h1 className="mt-5 text-2xl font-semibold tracking-tight text-white sm:text-3xl">That page is not here</h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-400">The link may be old, or the note, session or video it pointed to was moved or deleted.</p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <ButtonLink variant="primary" href="/" icon={<LayoutDashboard size={16} aria-hidden />}>
            Go to the dashboard
          </ButtonLink>
          <ButtonLink href="/notebook" icon={<ArrowLeft size={16} aria-hidden />}>
            Open the notebook
          </ButtonLink>
        </div>
      </div>
    </div>
  );
}
