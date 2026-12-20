import Link from "next/link";
import { forwardRef, type AnchorHTMLAttributes, type ButtonHTMLAttributes, type ReactNode } from "react";
import { Loader2 } from "lucide-react";
import { cx } from "./cx";
import { Tip } from "./tooltip";

// The one set of buttons. A page never writes its own bordered, filled or ghost button: it picks a variant and a size.
//   primary    the one action that moves the page forward (at most one per area)
//   secondary  every other action
//   ghost      quiet actions, and actions inside a row
//   link       a text-only action inside a line or a row (no box, no fixed height)
//   danger     deletes and other things that cannot be taken back
//   success    "mark as done" style confirmations
// Heights are 36, 40 and 48 px, so a finger finds them; the radius follows Appearance > Corners.

export type ButtonVariant = "primary" | "secondary" | "ghost" | "link" | "danger" | "success";
export type ButtonSize = "sm" | "md" | "lg";

const SIZE: Record<ButtonSize, string> = {
  sm: "h-9 gap-1.5 rounded-lg px-3 text-xs",
  md: "h-10 gap-2 rounded-lg px-4 text-sm",
  lg: "h-12 gap-2 rounded-xl px-5 text-sm",
};
const ICON_SIZE: Record<ButtonSize, string> = { sm: "h-9 w-9 rounded-lg", md: "h-10 w-10 rounded-lg", lg: "h-12 w-12 rounded-xl" };

const VARIANT: Record<ButtonVariant, string> = {
  primary: "bg-indigo-500 text-onaccent shadow-[inset_0_1px_0_rgb(255_255_255/0.22),0_8px_22px_-12px_rgb(var(--c-indigo-500)/0.9)] hover:bg-indigo-400",
  secondary: "border border-white/10 bg-white/[0.04] text-slate-200 hover:border-white/20 hover:bg-white/[0.08] hover:text-white",
  ghost: "text-slate-300 hover:bg-white/[0.07] hover:text-white",
  link: "text-slate-400 hover:text-white",
  danger: "border border-rose-400/25 bg-rose-500/10 text-rose-200 hover:border-rose-400/40 hover:bg-rose-500/20",
  success: "border border-emerald-400/30 bg-emerald-500/10 text-emerald-200 hover:border-emerald-400/50 hover:bg-emerald-500/20",
};

const BASE = "inline-flex shrink-0 select-none items-center justify-center whitespace-nowrap transition-colors duration-150 disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50";

export function buttonClass({ variant = "secondary", size = "md", block = false, className = "" }: { variant?: ButtonVariant; size?: ButtonSize; block?: boolean; className?: string } = {}): string {
  // a link-style button has no box: just the text (and its icon) at a size that matches the line it sits in
  if (variant === "link") return cx(BASE, "gap-1.5 font-medium", size === "sm" ? "text-xs" : "text-sm", VARIANT.link, block && "w-full", className);
  return cx(BASE, "font-semibold", SIZE[size], VARIANT[variant], block && "w-full", className);
}

type Common = { variant?: ButtonVariant; size?: ButtonSize; icon?: ReactNode; iconRight?: ReactNode; block?: boolean; loading?: boolean };

export const Button = forwardRef<HTMLButtonElement, Common & ButtonHTMLAttributes<HTMLButtonElement>>(function Button(
  { variant, size, icon, iconRight, block, loading = false, className, children, disabled, type = "button", ...rest },
  ref,
) {
  return (
    <button ref={ref} type={type} disabled={disabled || loading} aria-busy={loading || undefined} className={buttonClass({ variant, size, block, className })} {...rest}>
      {loading ? <Loader2 size={size === "sm" ? 14 : 16} className="animate-spin" aria-hidden /> : icon}
      {children}
      {iconRight}
    </button>
  );
});

/** The same look on a link, for a button that goes to another page. */
export function ButtonLink({ href, variant, size, icon, iconRight, block, className, children, ...rest }: Common & { href: string } & Omit<AnchorHTMLAttributes<HTMLAnchorElement>, "href">) {
  return (
    <Link href={href} className={buttonClass({ variant, size, block, className })} {...rest}>
      {icon}
      {children}
      {iconRight}
    </Link>
  );
}

/** A square button with only an icon. It must say what it does: the label is its accessible name and its tooltip. */
export const IconButton = forwardRef<HTMLButtonElement, { label: string; variant?: ButtonVariant; size?: ButtonSize; tooltip?: boolean } & ButtonHTMLAttributes<HTMLButtonElement>>(function IconButton(
  { label, variant = "ghost", size = "md", tooltip = true, className, children, type = "button", ...rest },
  ref,
) {
  const button = (
    <button ref={ref} type={type} aria-label={label} className={cx(BASE, "font-semibold", ICON_SIZE[size], VARIANT[variant], className)} {...rest}>
      {children}
    </button>
  );
  return tooltip ? <Tip label={label}>{button}</Tip> : button;
});
