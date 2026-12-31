"use client";

import { useState } from "react";
import { STATUS_META, nextStatus } from "@/lib/progress/status";
import { useProgress } from "./ProgressProvider";

export function StatusToggle({ id }: { id: string }) {
  const { get, update } = useProgress();
  const status = get(id).status;
  const meta = STATUS_META[status];

  // the label pops when you click it. Not on a status change as such: a long list of these loads its saved statuses a
  // moment after it first paints, and that must not make every one of them pop.
  const [pop, setPop] = useState(0);

  return (
    <button
      onClick={() => {
        setPop((n) => n + 1);
        update(id, { status: nextStatus(status) });
      }}
      title="Click to cycle: To do → Attempted → Learning → Done"
      className={`inline-flex min-w-[92px] items-center justify-center rounded-full border px-3 py-1 text-xs font-bold tracking-wide transition active:scale-95 ${meta.pill}`}
    >
      <span key={pop} className={pop > 0 ? "pop-in inline-block" : undefined}>
        {meta.label}
      </span>
    </button>
  );
}
