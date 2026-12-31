import { BookOpen, Code2, Dumbbell, NotebookPen, RotateCcw, type LucideIcon } from "lucide-react";
import type { TaskKind } from "@/lib/plan/planParse";

/** How each kind of task looks: its label, icon, and colours for the chip and the day's bar. */
export const KIND: Record<TaskKind, { label: string; icon: LucideIcon; chip: string; bar: string }> = {
  learn: { label: "Learn", icon: BookOpen, chip: "border-emerald-500/40 bg-emerald-500/15 text-slate-200", bar: "bg-emerald-400" },
  revise: { label: "Revise", icon: RotateCcw, chip: "border-amber-500/40 bg-amber-500/15 text-slate-200", bar: "bg-amber-400" },
  dsa: { label: "DSA", icon: Code2, chip: "border-indigo-500/40 bg-indigo-500/15 text-slate-200", bar: "bg-indigo-400" },
  practice: { label: "Practice", icon: Dumbbell, chip: "border-violet-500/40 bg-violet-500/15 text-slate-200", bar: "bg-violet-400" },
  other: { label: "Other", icon: NotebookPen, chip: "border-white/15 bg-white/[0.04] text-slate-300", bar: "bg-slate-400" },
};
