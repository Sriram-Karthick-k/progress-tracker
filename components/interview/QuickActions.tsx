"use client";

import { useEffect, useState } from "react";
import { Hourglass, Lightbulb, Repeat2, Send } from "lucide-react";

const BUTTONS = [
  { id: "hint", label: "Hint", key: "H", Icon: Lightbulb },
  { id: "repeat", label: "Repeat", key: "R", Icon: Repeat2 },
  { id: "think", label: "I need a minute", key: "", Icon: Hourglass },
] as const;

/**
 * Hint, Repeat and "I need a minute" as one segmented row of three, and a quiet "Type instead" for a turn I would rather
 * type (a long identifier, a noisy room). The shortcuts H and R belong to the room, which turns them off while I type.
 */
export function QuickActions({
  disabled,
  hintsUsed,
  onHint,
  onRepeat,
  onThink,
  onType,
  openTyping = 0,
  labels,
}: {
  /** Other names for the three buttons (English practice calls Hint "Word help"). */
  labels?: Partial<Record<"hint" | "repeat" | "think", string>>;
  /** Raise this number to open the typing box (the room does when the voice engine stops). */
  openTyping?: number;
  disabled: boolean;
  hintsUsed: number;
  onHint: () => void;
  onRepeat: () => void;
  onThink: () => void;
  onType: (text: string) => void;
}) {
  const [typing, setTyping] = useState(false);
  const [text, setText] = useState("");
  useEffect(() => {
    if (openTyping > 0) setTyping(true);
  }, [openTyping]);
  const run = { hint: onHint, repeat: onRepeat, think: onThink };

  function send() {
    const t = text.trim();
    if (!t) return;
    onType(t);
    setText("");
  }

  return (
    <div className="flex flex-col gap-2.5">
      <div role="group" aria-label="Quick actions" className="grid grid-cols-3 overflow-hidden rounded-xl border border-white/10 bg-white/[0.03]">
        {BUTTONS.map(({ id, label, key, Icon }, i) => (
          <button
            key={id}
            type="button"
            disabled={disabled}
            onClick={run[id]}
            title={key ? `${labels?.[id] ?? label} (${key})` : (labels?.[id] ?? label)}
            className={`flex min-w-0 flex-col items-center gap-1 px-2 py-2.5 text-[11px] font-semibold text-slate-300 transition hover:bg-white/[0.07] hover:text-white disabled:opacity-40 ${i > 0 ? "border-l border-white/10" : ""}`}
          >
            <Icon size={16} aria-hidden />
            <span className="truncate">
              {labels?.[id] ?? label}
              {id === "hint" && hintsUsed > 0 ? ` · ${hintsUsed}` : ""}
            </span>
          </button>
        ))}
      </div>

      <button type="button" onClick={() => setTyping((v) => !v)} aria-expanded={typing} className="self-start text-xs font-medium text-slate-400 transition hover:text-white">
        Type instead {typing ? "▴" : "▾"}
      </button>
      {typing && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
          className="flex gap-2"
        >
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            disabled={disabled}
            placeholder="Type your answer and press Enter"
            aria-label="Type your answer"
            className="min-w-0 flex-1 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-2 text-sm text-white placeholder:text-slate-500 focus:border-indigo-400/60 focus:outline-none disabled:opacity-40"
          />
          <button type="submit" disabled={disabled || !text.trim()} aria-label="Send" className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-indigo-500 text-onaccent transition hover:bg-indigo-400 disabled:opacity-40">
            <Send size={15} />
          </button>
        </form>
      )}
    </div>
  );
}
