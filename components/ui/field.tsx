import { forwardRef, type InputHTMLAttributes, type ReactNode, type TextareaHTMLAttributes } from "react";
import { cx } from "./cx";

// Text fields: one height, one border, one focus style, one error style.
const FIELD =
  "w-full rounded-lg border bg-white/[0.03] px-3 text-sm text-slate-100 outline-none transition placeholder:text-slate-500 disabled:cursor-not-allowed disabled:opacity-50 focus:bg-white/[0.05] focus:ring-2";
const OK = "border-white/10 hover:border-white/20 focus:border-indigo-400/70 focus:ring-indigo-400/25";
const BAD = "border-rose-400/50 focus:border-rose-400/80 focus:ring-rose-400/20";

export const fieldClass = (invalid = false, extra = "") => cx(FIELD, invalid ? BAD : OK, extra);

export const Input = forwardRef<HTMLInputElement, { invalid?: boolean } & InputHTMLAttributes<HTMLInputElement>>(function Input({ invalid, className, ...rest }, ref) {
  return <input ref={ref} aria-invalid={invalid || undefined} className={fieldClass(invalid, cx("h-10", className))} {...rest} />;
});

export const Textarea = forwardRef<HTMLTextAreaElement, { invalid?: boolean } & TextareaHTMLAttributes<HTMLTextAreaElement>>(function Textarea({ invalid, className, ...rest }, ref) {
  return <textarea ref={ref} aria-invalid={invalid || undefined} className={fieldClass(invalid, cx("min-h-[5.5rem] py-2.5 leading-relaxed", className))} {...rest} />;
});

/** A label above a control, with an optional hint or error underneath. */
export function Field({ label, hint, error, htmlFor, children, className }: { label: ReactNode; hint?: ReactNode; error?: ReactNode; htmlFor?: string; children: ReactNode; className?: string }) {
  return (
    <div className={cx("min-w-0", className)}>
      <label htmlFor={htmlFor} className="mb-1.5 block text-xs font-semibold text-slate-300">
        {label}
      </label>
      {children}
      {error ? <p className="mt-1.5 text-xs text-rose-300">{error}</p> : hint ? <p className="mt-1.5 text-xs text-slate-500">{hint}</p> : null}
    </div>
  );
}
