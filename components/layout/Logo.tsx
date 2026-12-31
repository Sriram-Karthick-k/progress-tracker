import { useId } from "react";

/**
 * The app's mark: a rounded tile with a rising line that ends in a dot (progress, one step at a time). Drawn in SVG so it is
 * sharp at every size and takes the accent colours (the tile uses the accent ramp, so Appearance > Accent recolours it).
 * The favicon is this same drawing in the same colours (LiveFavicon); app/icon.svg is the copy shown until the page has loaded.
 */
export function Logo({ size = 40, className = "" }: { size?: number; className?: string }) {
  const id = useId().replace(/:/g, "");
  return (
    <svg width={size} height={size} viewBox="0 0 40 40" fill="none" role="img" aria-label="Interview Prep" className={className}>
      <defs>
        <linearGradient id={`g${id}`} x1="4" y1="2" x2="36" y2="38" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="rgb(var(--c-indigo-400))" />
          <stop offset="1" stopColor="rgb(var(--c-violet-600))" />
        </linearGradient>
        <linearGradient id={`s${id}`} x1="0" y1="0" x2="0" y2="40" gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#fff" stopOpacity="0.28" />
          <stop offset="0.5" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
      </defs>
      <rect width="40" height="40" rx="11" fill={`url(#g${id})`} />
      <rect width="40" height="40" rx="11" fill={`url(#s${id})`} />
      <path d="M10 26.5 16.5 20l4.5 4.5L29.5 14" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="29.5" cy="14" r="2.6" fill="#fff" />
    </svg>
  );
}
