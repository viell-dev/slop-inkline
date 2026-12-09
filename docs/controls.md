# Editor controls

Both editors share these controls. The tool column chooses what the pointer
does. The row above the drawing area changes with the selected tool.
[Keyboard and accessibility](./keyboard.md#the-editor-s-keys) lists shortcuts.

## Name, save, and history

| Control                       | What it does                                                                                                                                             |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Ink name**                  | Names the file without the `.ink.png` extension. An empty name for a new ink uses the next free number, such as `001`.                                   |
| **Readings and translations** | Opens the **Readings** and **Translations** fields. The next ink started with **Next** keeps the fields open and starts with them empty.                 |
| **Help**                      | Opens the editor's quick reference and links to this guide. Esc returns focus to the drawing area.                                                       |
| **Close**                     | Closes the quick editor. With unsaved changes, it [asks what to do](./recovery.md#closing-with-unsaved-changes).                                         |
| **Save**                      | Saves and keeps a full editor open. Saves and closes a quick editor. The first save of an ink started for insertion also inserts it.                     |
| **Next**                      | Saves, inserts, and starts the next ink. Available when creating an ink to insert. It keeps the tools, brush sizes, view options, and reference picture. |
| **Undo**                      | Takes back a drawing change. While placing a shape, takes back its last edit.                                                                            |
| **Redo**                      | Reapplies the change just undone.                                                                                                                        |
| **Clear**                     | Clears the drawing, including any unfinished shape. One **Undo** brings both back.                                                                       |
| **Copy from**                 | Copies another ink's drawing into a new ink. The other ink's name, readings, and translations aren't copied. **Undo** restores the previous drawing.     |

Ctrl+S (Cmd+S on macOS) saves without closing either editor. An empty new
drawing stays open until it has strokes or ink from a picture. An existing ink
can be saved after erasing all its ink.

The status line reports the latest action. While it is empty, the adjacent hint
explains **Move** or **Trace** when selected. Rows that could move the drawing
under your pointer keep their height during a drag.

## Tools and brush size

| Control                               | What it does                                                                                                                                                        |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Move**                              | Drags the whole drawing in whole drawing pixels, or in whole grid cells while snapping. Esc during a drag puts it back. One **Undo** reverses the drag.             |
| **Up**, **Down**, **Left**, **Right** | Nudge the drawing by one drawing pixel or one grid cell. Repeated nudges can be undone together. **Up** and **Down** have shortcuts in other tools too.             |
| **Draw**                              | Adds ink along the pointer's path. Hold Shift to draw a straight segment.                                                                                           |
| **Erase**                             | Removes ink under the brush. Hold Shift to erase a straight segment.                                                                                                |
| **Size**                              | Changes the brush width in drawing pixels. Use the field, its list, or the slider.                                                                                  |
| **Ellipse**                           | Draws an ellipse in the box you drag. Shift uses the longer side for a circle's diameter.                                                                           |
| **Polygon**                           | Places straight sides with sharp corners. Click the last corner again or press Enter to end an open polygon. Click its first corner to close it.                    |
| **Path**                              | Places a curve. Drag to add a smooth point, or click to add a corner. Drag a handle to change its direction and length. Drag it back to its point to make a corner. |
| **Finish path**                       | Turns the current path into ink. An ended or closed path stays adjustable until you finish it.                                                                      |
| **Toggle erase**                      | Makes the current shape tool remove ink. Each shape tool remembers its own choice.                                                                                  |
| **Toggle fill**                       | Fills an ellipse or a closed polygon or path. The fill includes the outline, so it reaches half a brush width past the shape's sides.                               |
| **Trace**                             | Shows the controls for positioning and converting a reference picture.                                                                                              |

The brush widths are 6, 8, 9, 10, 11, 12, 13, 14, 15, 16, 18, 21, and 24 drawing
pixels. Typing a number and pressing Enter or leaving **Size** picks the nearest
width, rounding ties up. Esc or invalid text restores the last width. See
[Shared brush size](./settings.md#editor) to keep sizes separate.

A shape being placed uses its current size, fill, and erase choices. Saving or
choosing another tool applies the shape as it stands. Esc drops it, and **Undo**
can bring it back. Once a path is ink, you can erase it or undo it like any
stroke. Its points and handles are available only before that step.

At 100% **Ink size** and 16-pixel text, 8 drawing pixels show as one screen
pixel in a note. A brush of 11 looks close to regular text. Check the preview
for light lines or strokes that blend together. The brush circle and center dot
change color to stay visible and are left out of the stored ink.

## Grid and guides

| Control       | What it does                                                                                                                                   |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| **Guides**    | Shows or hides the selected font lines and the dashed side guides for the saved image.                                                         |
| **Grid**      | Shows or hides dots aligned to the baseline and the selected font lines.                                                                       |
| **Snap**      | Places points on the nearest dot. Hiding the grid pauses it. New editors start with it off.                                                    |
| **Flat ends** | Cuts qualifying snapped ends flush with a horizontal grid row. Available with **Draw**, **Erase**, or **Path**, with **Grid** and **Snap** on. |

**Snap** places the start and end of a freehand stroke, the ends of straight
segments, the corners of ellipses and polygons, and the points and handles of
paths. It moves ink or a reference picture by whole cells. Shift changes
freehand strokes and ellipses, and has no effect on a polygon, a path, or a
move.

**Flat ends** cuts a snapped endpoint if its stroke meets the row at about 45°
or steeper. Dots, loops, strokes nearly parallel to a row, and polygon ends keep
their shape. For **Erase**, both switches have to be on when the stroke starts.
See [Known limits](./limits.md#in-general) for erasing curves.

**Grid size** sets how many rows span the x-height. Rows divide the space
between selected font lines evenly. For square cells, turn off **Ascender
line**, **Cap height line**, and **Descender line** in
[Settings](./settings.md#grid-and-guides). **Zoom** doubles the grid density in
both directions. A polygon or path in progress keeps its starting grid. A saved
ink records strokes. When it reopens, Inkline aligns the grid to the drawing's
endpoints. **Move** leaves the grid in place while you drag the ink.

## View and preview

| Control  | What it does                                                                                             |
| -------- | -------------------------------------------------------------------------------------------------------- |
| **Zoom** | Magnifies the editor view by up to twice. It leaves the saved strokes and the size in notes as they are. |
| **Fit**  | Centers the drawing. In the usual view it fits a wide drawing as well. In Zoom it stays zoomed.          |

The drawing area uses the editor's full width. It is up to 192 CSS pixels tall
in the usual view and 384 with **Zoom**. With room, a drawing pixel shows as one
CSS pixel, or two with **Zoom**. Extra width shows more of the drawing. A short
or narrow pane reduces the scale. In a short window, **Zoom** may show the
drawing at the same size or slightly smaller to leave room for the scroll bar.

A new drawing starts in the middle. A wide saved drawing opens whole. If you
narrow the editor and the drawing would go out of view, it moves to the center.

In **Zoom**, use the wheel, the scroll bar, or the left and right arrow keys to
move along the drawing. With **Move** selected, those keys move the ink. With
**Move picture** on, the wheel scales the picture and the arrow keys move it.
**Zoom** and **Fit** wait until you release the pointer during a drag.

The solid baseline shows where letters sit. The other lines mark the upper
extent, the top of a capital H, the top of a lowercase x, and the lower extent.
The dashed sides mark the crop, including its padding. Saving leaves 8 drawing
pixels on each side, with a minimum image width of 48 pixels. Moving ink above
or below the drawing area keeps it in the stored drawing. It won't show in the
saved image unless you move it back into view.

## Trace controls

**Make ink** converts the part of the picture in view. The result sits under
your strokes as the _base layer_.

| Control                               | What it does                                                                                              |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| **Choose picture…**                   | Opens the system file picker. You can also paste or drop an image on the drawing area.                    |
| **Move picture**                      | Lets you drag the picture or scale it with the wheel. Choosing another tool turns it off.                 |
| **Up**, **Down**, **Left**, **Right** | Nudge the picture in **Move picture** mode. They use the same grid rule as **Move**.                      |
| **Scale up**, **Scale down**          | Scale around the picture's center with **Trace** selected. Each step is about 5%.                         |
| **Remove picture**                    | Removes the reference. Pasting another picture replaces it.                                               |
| **Make ink**                          | Previews the visible part of the picture as ink. Saving with the preview open applies it.                 |
| **Threshold**                         | Sets which pixels become ink. Adjust while watching the preview.                                          |
| **Light ink**                         | Picks light marks from a darker or transparent background.                                                |
| **Apply**                             | Replaces the base layer with the previewed ink while keeping strokes. **Undo** brings back the old layer. |
| **Cancel**                            | Closes the preview and leaves the drawing as it was.                                                      |

The picture starts at its own pixel size or shrinks to fit. Inkline can align an
ink's own PNG with its stored strokes when it can read the original file data.
Inkline saves the base layer and your strokes and leaves the reference picture
out of the ink and draft. See [Files and sizes](./limits.md#files-and-sizes) for
large or translucent images.
