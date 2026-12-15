"use client";

// Draws a Mermaid diagram with the page's colours. The LLD round's sketchpad and the report page both use it.

import { useEffect, useState } from "react";
import { themeColor, useThemeKey } from "./themeColors";

type Drawn = { svg: string } | { error: string } | null;

let counter = 0;

/** Draws a Mermaid diagram with the page's colours, a moment after the last keystroke. Keeps the last good drawing while the text is broken. */
export function useDiagram(code: string | null): { drawn: Drawn; error: string | null } {
  const theme = useThemeKey();
  const [drawn, setDrawn] = useState<Drawn>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!code) {
      setDrawn(null);
      setError(null);
      return;
    }
    let stale = false;
    const timer = setTimeout(async () => {
      try {
        const { default: mermaid } = await import("mermaid");
        // Mermaid is one shared instance (the Notebook draws with it too), so the colours go in a directive on this
        // diagram alone instead of a global initialize() that would change how the Notebook's diagrams look.
        const text = themeColor("slate-200", "#e2e8f0");
        const look = JSON.stringify({
          theme: "base",
          themeVariables: {
            background: "transparent",
            primaryColor: themeColor("slate-900", "#0f172a"),
            primaryTextColor: text,
            primaryBorderColor: themeColor("indigo-300", "#a5b4fc"),
            secondaryColor: themeColor("slate-900", "#0f172a"),
            tertiaryColor: themeColor("slate-950", "#020617"),
            lineColor: themeColor("slate-400", "#94a3b8"),
            textColor: text,
            fontFamily: "ui-sans-serif, system-ui, sans-serif",
          },
        });
        await mermaid.parse(code);
        const { svg } = await mermaid.render(`sketch-${++counter}`, `%%{init: ${look}}%%\n${code}`);
        if (stale) return;
        setDrawn({ svg });
        setError(null);
      } catch (e) {
        if (stale) return;
        setError(String((e as Error).message ?? e).split("\n").slice(0, 2).join(" ").slice(0, 160));
      }
    }, 450);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [code, theme]);

  return { drawn, error };
}
