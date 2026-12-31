"use client";

// The Excalidraw canvas itself: the same library and settings as the Notebook's drawings (components/ui/excalidrawOptions.ts),
// in its own file so it is only fetched, in the browser only, when an HLD round opens (WhiteboardWorkspace loads it with
// next/dynamic and ssr off).

import { useEffect, useMemo, useRef, type ComponentProps } from "react";
import { Excalidraw } from "@excalidraw/excalidraw";
import "@excalidraw/excalidraw/index.css";
import { excalidrawCanvasActions } from "@/components/ui/excalidrawOptions";
import { useTheme } from "@/components/appearance/ThemeProvider";

type Initial = ComponentProps<typeof Excalidraw>["initialData"];
type Api = Parameters<NonNullable<ComponentProps<typeof Excalidraw>["excalidrawAPI"]>>[0];
type Drawn = { isDeleted?: boolean };

/** Saved scene JSON back to what Excalidraw starts with. A scene that cannot be read starts an empty board. */
function startingScene(json: string): Initial {
  try {
    const parsed = JSON.parse(json) as { elements?: unknown };
    const elements = Array.isArray(parsed) ? parsed : parsed.elements;
    return { elements: Array.isArray(elements) ? (elements as never) : [], appState: { viewBackgroundColor: "transparent" }, scrollToContent: true };
  } catch {
    return { elements: [], appState: { viewBackgroundColor: "transparent" } };
  }
}

export default function WhiteboardCanvas({ scene, readOnly, onScene }: { scene: string; readOnly: boolean; onScene: (json: string) => void }) {
  const { mode } = useTheme();
  const api = useRef<Api | null>(null);
  // a board shown to read (the report) is fitted whole into the frame; the room's own board keeps the zoom the person left it at
  useEffect(() => {
    if (!readOnly) return;
    const t = setTimeout(() => api.current?.scrollToContent(api.current.getSceneElements(), { fitToViewport: true, viewportZoomFactor: 0.85, animate: false }), 250);
    return () => clearTimeout(t);
  }, [readOnly]);
  const initial = useMemo(() => startingScene(scene), []); // eslint-disable-line react-hooks/exhaustive-deps -- the board is loaded once; later changes come from the canvas itself
  return (
    <Excalidraw
      initialData={initial}
      theme={mode === "dark" ? "dark" : "light"}
      viewModeEnabled={readOnly}
      excalidrawAPI={(a) => {
        api.current = a; // the last one handed over is the one that stays mounted (development mode builds the canvas twice)
      }}
      UIOptions={{ canvasActions: excalidrawCanvasActions }}
      onChange={(elements: readonly Drawn[]) => onScene(JSON.stringify({ elements: elements.filter((e) => !e.isDeleted) }))}
    />
  );
}
