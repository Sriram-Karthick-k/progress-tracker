"use client";

import { useEffect, useRef } from "react";
import { Logo } from "./Logo";

/**
 * Keeps the browser tab's icon in the same colours as the logo in the menu. app/icon.svg is a fixed file, so it cannot know the theme;
 * this takes the real Logo, reads the colours the theme and accent give it right now, and puts that picture on the page's icon link.
 */
export function LiveFavicon() {
  const holder = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const paint = () => {
      const logo = holder.current?.querySelector("svg");
      if (!logo) return;
      const copy = logo.cloneNode(true) as SVGSVGElement;
      const stops = copy.querySelectorAll("stop");
      // a tab icon has no access to the page's CSS variables, so write the resolved colours in
      logo.querySelectorAll("stop").forEach((s, i) => stops[i].setAttribute("stop-color", getComputedStyle(s).stopColor));
      const href = `data:image/svg+xml,${encodeURIComponent(new XMLSerializer().serializeToString(copy))}`;
      document.head.querySelectorAll<HTMLLinkElement>('link[rel="icon"]').forEach((l) => {
        if (l.getAttribute("href") !== href) l.setAttribute("href", href);
      });
    };
    paint();
    // a new theme or accent changes these attributes; opening another page can put the original icon link back
    const colours = new MutationObserver(paint);
    colours.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme", "data-mode", "data-accent"] });
    const links = new MutationObserver(paint);
    links.observe(document.head, { childList: true });
    return () => {
      colours.disconnect();
      links.disconnect();
    };
  }, []);

  return (
    <span ref={holder} hidden aria-hidden>
      <Logo />
    </span>
  );
}
