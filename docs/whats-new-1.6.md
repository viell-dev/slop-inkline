# What's new in 1.6

You can draw rectangles, and fill any shape without its outline, so that it ends
exactly where you place it. Small circles and short sides come out as you draw
them.

::: info In development

This page follows the development version, including work from the 1.5.x
previews and changes still ahead of the next preview. See
[Versions of this site](./versions.md) for the guide to the public release.

:::

## Draw rectangles and squares

**Rectangle** (R) draws a rectangle with sharp corners from the corner you press
to the opposite one. Hold Shift for a square. See
[Rectangles and squares](./drawing.md#rectangles-and-squares).

## Fill a shape without its outline

**Toggle fill** includes the shape's line, so the ink reaches half a brush width
past the points you place. Turn on **Fill only** (Shift+O) beside it to leave
the line out. The ink then ends at the corners you place or the box you drag.
With **Snap** on, a rectangle fills the cells between the grid's dots. See
[Fill a shape](./drawing.md#fill-a-shape).

## Draw small shapes with a thick brush

A small circle or oval drawn with **Ellipse** keeps its hole, and its outside is
even. Ellipses in inks you already saved stay as they are, so draw one again to
open up its hole.

**Polygon** and **Path** can place short sides with any brush. Only a click
within a few pixels of the last corner ends the shape. See
[Polygons](./drawing.md#polygons).

## Move traced ink without blurring it

Ink made from a picture keeps its sharp edges when you move it with **Snap** and
save, however often you do it. Before, its edges grew soft. See
[Move the drawing](./drawing.md#move-the-drawing).

## Smaller files after erasing

Freehand eraser strokes take less room in an ink, and strokes that erase nothing
can be left out when you save. The image looks the same.

## Updating

Existing inks, drafts, settings, and command hotkeys carry over. See
[Update](./install.md#update) and the [full changelog][changelog].

[changelog]: https://github.com/viell-dev/slop-inkline/blob/main/CHANGELOG.md
