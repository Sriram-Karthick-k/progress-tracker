// The Excalidraw settings every board in the app shares (the Notebook's drawings and the interview whiteboard), so a board
// looks and behaves the same everywhere: no file menu items, no theme switch (the app's theme decides light or dark).

export const excalidrawCanvasActions = {
  changeViewBackgroundColor: false,
  clearCanvas: false,
  export: false as const,
  loadScene: false,
  saveToActiveFile: false,
  saveAsImage: false,
  toggleTheme: false,
};
