// The plugin's own modules, bundled by test/e2e/support/browser.ts and loaded
// into Obsidian's renderer as `window.inklineTest`, so that end-to-end tests
// can run them in the Chromium that users have.

export * as png from "../../../src/format/png.ts";
export * as record from "../../../src/format/record.ts";
export * as inkFile from "../../../src/format/ink-file.ts";
export * as text from "../../../src/format/text.ts";
export * as canvas from "../../../src/ink/canvas.ts";
export * as document from "../../../src/ink/document.ts";
export * as geometry from "../../../src/ink/geometry.ts";
export * as pixels from "../../../src/ink/pixels.ts";
export * as outline from "../../../src/ink/outline.ts";
export * as render from "../../../src/ink/render.ts";
export * as drafts from "../../../src/editor/drafts.ts";
export * as grid from "../../../src/editor/grid.ts";
export * as guides from "../../../src/editor/guides.ts";
export * as inkView from "../../../src/editor/ink-view.ts";
export * as drawingArea from "../../../src/editor/drawing-area.ts";
export * as session from "../../../src/editor/session.ts";
export * as status from "../../../src/editor/status.ts";
export * as sweep from "../../../src/editor/sweep.ts";
export * as settings from "../../../src/settings.ts";
export * as cursor from "../../../src/editor/cursor.ts";
export * as picturePlacement from "../../../src/editor/picture-placement.ts";
export * as pictures from "./pictures.ts";
export * as inkBlock from "../../support/ink-block.ts";
export * as longDrawing from "./long-drawing.ts";
export * as shapeEdges from "./shape-edges.ts";
export * as solidInk from "./solid-ink.ts";
export * as mainThread from "./main-thread.ts";
export * as renderSymbols from "../../../src/render/symbols.ts";
export * as renderLayout from "../../../src/render/layout.ts";
export * as code from "../../../src/notes/code.ts";
