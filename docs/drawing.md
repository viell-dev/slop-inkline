# More drawing tools {#draw-and-erase}

## Straight lines and the grid

- Hold Shift while drawing or erasing to make a straight stroke. Hold Shift
  while dragging with **Ellipse** to make a circle, or with **Rectangle** to
  make a square.
- Turn on **Grid** to see a guide made of dots. Turn on **Snap** to attach the
  points you place to the grid. For a straight line between two dots, use both
  **Snap** and Shift.
- Turn on **Flat ends** with **Snap** to cut the ends of upright and steeply
  slanted strokes level with the grid's rows. A stroke along a row still has
  round ends.

See [Grid and guides](./controls.md#grid-and-guides) for the rules for each tool
and how to get a square grid.

## Erase freehand

What you see while erasing is what is saved. Just behind the eraser, the edge
can move by less than a pixel as you drag freehand.

## Draw a shape

### Ellipses and circles

Choose **Ellipse**. Drag from one corner of the box the ellipse should fill to
the opposite corner.

### Rectangles and squares

Choose **Rectangle**. Drag from one corner to the opposite corner. Its corners
are sharp, and the middle of its line runs along the sides you drag. With
**Snap** on, a rectangle lines up with strokes drawn through the same dots. To
end its ink on the dots instead, see [Fill a shape](#fill-a-shape).

A square has equal sides, so its far corner can fall between dots, as the grid's
rows and columns can be spaced differently. To draw squares that stay on the
dots, [make the grid's cells square](./controls.md#grid-and-guides).

### Polygons

Choose **Polygon** and click each corner. Click the first corner again to close
the shape. To leave it open, click the last corner again or press Enter.

A click closes the shape anywhere within the brush's circle of its first corner.
It ends the shape only within a few pixels of its last corner, so you can place
short sides with any brush. With **Fill only** on, which has no brush, it also
closes the shape only within a few pixels of its first corner.

### Paths

1. Choose **Path**. Click for a corner. Press and drag in the direction the
   curve should go for a smooth point.
2. Click the first point to close the path. To leave it open, click the last
   point again or press Enter. Drag points or their handles to adjust the curve.
   A click closes or ends a path as near to those points as it does a polygon.
3. Select **Finish path** or press Enter again to turn the path into ink.

### Fill a shape

Choose how an ellipse, a rectangle, or a closed polygon or path is filled before
you finish it:

- **Its line:** leave **Toggle fill** off. The middle of the line runs along the
  sides, so it reaches half a brush width past them.
- **Its line, filled:** turn on **Toggle fill**. The shape is solid, and its
  outer edge is the line's. On the grid, it lines up with strokes drawn through
  the same dots.
- **The inside alone:** turn on **Toggle fill**, then **Fill only**. The ink
  ends exactly at the corners you place or the box you drag, with no line along
  them, so **Size** makes no difference. On the grid, it lines up with the cells
  between the dots, as the squares of a checkerboard do.

With **Fill only** on, a cross replaces the brush circle. A polygon or path you
end without closing it is filled across the gap. A shape that encloses no area,
such as one with two corners, shows as a thin line and leaves no ink.

Two shapes drawn or erased with **Fill only** that share a side can leave a
faint line where they meet. It shows in the editor and at a large **Ink size**,
and hardly at all in regular text. To avoid it, draw touching cells as one
shape, or let the shapes overlap.

### Erase with a shape

Turn on **Toggle erase** to cut a shape out of existing ink. It removes exactly
what the same shape would draw: its line, its line filled, or its inside alone.

## Move the drawing

Choose **Move**, then drag to reposition the whole drawing. Use the arrows to
nudge it. With **Grid** and **Snap** on, the drawing moves in whole grid cells.
Check the preview before saving.

## Guides, view, and width

**Guides** shows lines from the current font. **Zoom** enlarges the view. Scroll
to move along a wide drawing, and choose **Fit** to bring the drawing back to
the middle. Saving crops the image to the ink across its width and leaves a
little space at each side. See
[View and preview](./controls.md#view-and-preview) for the sizing rules.

## Start from a copy

To make a variant, start a new ink and choose **Copy from**. Search for the
original by name, reading, or translation, then choose it. Inkline copies the
drawing. Give the variant its own name and save it.
