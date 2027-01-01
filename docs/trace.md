# Trace a symbol from a picture

You can draw over a picture or turn its visible marks into editable ink. If you
haven't opened an editor, [start an ink](./start.md).

## Put the symbol in place

1. Choose **Trace**. Drop a picture on the drawing area, or select **Choose
   picture…** to open a file. To paste a picture after typing in a field, click
   **Trace** to leave the field, then paste.
2. Turn on **Move picture** and drag the symbol into place. Use the wheel or
   **Scale up** and **Scale down** to resize it. Use the arrow buttons for small
   moves. If it jumps farther than you want, turn off **Snap**.
3. Line up the symbol with the guides. **Make ink** can pick up several symbols
   across the visible width. It only picks up marks within the height of the
   saved image. Crop the picture first to show only the marks you want, or use
   **Erase** to remove the extra marks after you apply the conversion.

## Draw over the picture

Choose **Draw** or a shape tool and trace the symbol. The reference picture
stays out of the saved ink and drafts.

## Turn the picture into ink

1. Choose **Trace**, then **Make ink**. Adjust the **Threshold** slider until
   the marks you want are visible in the preview. Use **Light ink** for light
   marks on a dark background.
2. Select **Apply**. The converted ink becomes the _base layer_ and shows whole,
   as in the preview: strokes you drew before stay as they looked, and only
   strokes you draw afterwards erase it. If an earlier eraser stroke crosses the
   new ink, Inkline joins the strokes up to the last such eraser stroke into the
   base layer, within the saved image's height, and **Undo** brings them back as
   strokes. Use **Erase** to clean up stray marks if needed, then save. The
   saved ink keeps the picture's marks at the saved image's resolution. If the
   first save scales the picture down, fine edges can look softer with **Zoom**.
   Later moves and saves keep the converted pixels that still show. At a
   position between pixels, a one-pixel fringe of the converted picture may stay
   where a stroke or the image edge hides part of it. Crop sensitive material
   out of the picture before tracing it. See
   [limits on moving and joining picture ink](./limits.md#files-and-sizes).

![The Make ink preview of a gate symbol cropped from an AI-generated illustration, with the Threshold slider, Light ink turned on, and the Apply button above it.](./screenshots/make-ink.png)<br>
_The symbol is from an AI-generated illustration of an invented game._

**Next** saves this ink and carries the reference picture into the next drawing.
If you started from the insert trigger or **Inkline: Create and insert ink**, it
also inserts this ink. Move the picture to show the next symbol before tracing
again.

See [Trace controls](./controls.md#trace-controls) for the conversion and
cropping rules.
