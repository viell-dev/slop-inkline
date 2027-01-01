# Saving and recovery

## Recover drafts

1. Reopen the ink. For a drawing you never saved, start another ink from the
   same note or from the same place with no note open. **Next** in a full editor
   starts a blank ink and doesn't offer drafts.
2. At **Restore the unsaved drawing?**, select **Restore** to continue. **Not
   now** keeps the draft for later. **Discard** deletes it.
3. If the editor doesn't offer your draft, run **Inkline: Recover drafts**.
   Filter by name or path and choose the draft.

A never-saved ink opened from the list opens as a new ink in the quick editor.
Save it, then [insert it from your note](./notes.md). To insert on save, start
an ink from the original note at the desired insertion point and restore its
draft there.

## Saving

Use Ctrl+S (Cmd+S on macOS) to save and keep drawing in either editor. If a save
fails, the editor stays open with the drawing. Check the message, fix the
problem it names, and save again.

Saving can leave out eraser strokes that passed over empty space. The saved
image is the same, and ink above or below the drawing area can still be moved
back into view. When you reopen the ink, the eraser strokes left out no longer
help place its Snap grid.

## Closing with unsaved changes

- Closing the quick editor with unsaved changes asks **Save this ink?**. Choose
  **Save** to save and close, **Discard** to drop the draft, or **Keep drawing**
  to go back. If you haven't already approved replacing an ink used more than
  once, a drawing change instead asks **Save the changes to …?** and offers
  **Replace**. For a restored draft whose first save was interrupted, that is a
  second question, **Change … everywhere?**, after you choose **Save**.
- Closing a full editor tab keeps unsaved changes as a draft without asking.
  Obsidian restores full editor tabs left open at shutdown. They also restore
  their own drafts, asking first if the drawing on disk changed.
- Deleting an ink closes its full editor after a moment. Unsaved changes are
  kept as a draft, and a notice says so. Moving the file outside Obsidian counts
  as deleting it.

## Drafts after a crash

Inkline keeps drafts on this computer for this vault. It updates the draft after
each finished stroke and other drawing or text changes. A stroke or handle drag
still in progress at the time of a crash can be lost. An unfinished shape in a
restored draft comes back as ink. Inkline keeps the base layer with the draft or
reads it again from the saved ink. It leaves out the
[reference picture](./trace.md#draw-over-the-picture).

The recovery list shows drafts newest first and omits those already open or that
match the saved ink. Reopening an ink can also offer a draft if you only moved
the drawing sideways and it no longer lines up the same way with the grid.
Drafts expire after 30 days. If storage is full, Inkline reports that the latest
changes couldn't be kept as a draft. Save the ink while its editor is open.

## When the file changes while the editor is open

When there are no unsaved changes, the editor reloads the file. Otherwise **The
ink changed on disk** offers **Reload** or **Keep mine**. **Reload** takes the
file's drawing. **Undo** can bring your drawing back while the editor stays
open. Reloading discards any readings or translations you typed in fields that
also changed on disk. **Keep mine** keeps your drawing and the text you typed so
you can save over the change.

If only readings or translations change on disk, untouched fields take the new
values. Fields you edited keep what you typed and show a warning if saving would
replace an outside change. A rename made elsewhere follows the file. The quick
editor stays open if you delete its ink, and can save it again at its original
path. If another file is there now, Inkline asks before replacing a readable
file with a different drawing. An unreadable file blocks the save.

## Files Inkline cannot read

If a notice says the file format is newer,
[update Inkline](./install.md#update). If the strokes are damaged but the image
still opens, use **Copy from** in a new ink to work from its picture. If a save
stopped midway because the disk filled up, free space and retry from the open
editor. If you already closed it, check **Inkline: Recover drafts**.

## Missing or unreadable inks {#drafts-whose-symbol-is-gone-or-does-not-open}

If you try to open an unreadable ink that has a draft, Inkline can offer the
draft. If the file is gone or no prompt appears, run **Inkline: Recover drafts**
and select it. Choose **Open as new ink**.

The new ink keeps the draft's strokes and the name, readings, and translations
you typed. If the draft relied on the original file for ink from a picture, only
the strokes come back. If the original file still exists, it stays in place.

**Open as new ink** opens the drawing without an insertion point. Save and
insert it from your note afterward. If the first save of a new ink created a
file before it was interrupted, saving the draft can finish that file as long as
it hasn't changed. If your notes use the file more than once and your drawing
differs from it, Inkline asks **Change … everywhere?** first. **Keep editing**
leaves the file and your notes as they are, and keeps your unsaved work. If
Inkline was off when you renamed a file, give it its old name to restore the
draft on that ink.

## Drafts from a newer version

If Inkline says your draft is from a newer version, update to that version to
open it. See [Update](./install.md#update) for moving between versions.

## Pictures without strokes

If Inkline opens an ink as a picture to draw over, its image becomes a base
layer. You can draw or erase on it and save the result. Files from before 0.9.2,
images created in another app, and PNGs stripped of stroke data can open this
way. Saving keeps the picture only as the saved image shows it, so a picture
larger than the image keeps no finer detail than the image has.
