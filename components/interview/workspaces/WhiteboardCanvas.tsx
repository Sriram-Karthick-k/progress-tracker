"use client";

// The Excalidraw canvas itself: the same library and settings as the Notebook's drawings (components/excalidrawOptions.ts),
// in its own file so it is only fetched, in the browser only, when an HLD round opens (WhiteboardWorkspace loads it with
// next/dynamic and ssr off).

import { useMemo, type ComponentProps } from "react";
import { Excalidraw } from "@excalidraw/excalidraw";
import "@excalidraw/excalidraw/index.css";
import { excalidrawCanvasActions } from "@/components/excalidrawOptions";
import { useTheme } from "@/components/ThemeProvider";

type Initial = ComponentProps<typeof Excalidraw>["initialData"];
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
  const initial = useMemo(() => startingScene(scene), []); // eslint-disable-line react-hooks/exhaustive-deps -- the board is loaded once; later changes come from the canvas itself
  return (
    <Excalidraw
      initialData={initial}
      theme={mode === "dark" ? "dark" : "light"}
      viewModeEnabled={readOnly}
      UIOptions={{ canvasActions: excalidrawCanvasActions }}
      onChange={(elements: readonly Drawn[]) => onScene(JSON.stringify({ elements: elements.filter((e) => !e.isDeleted) }))}
    />
  );
}
