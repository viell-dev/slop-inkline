# Saving and recovery

Inkline is built so that nothing it does loses a stroke, damages a file, or
changes text it was not asked to change. This page describes what it does when
something goes wrong, and what it asks you.

## Saving

The editor saves one thing at a time, and its status line says "Saving…", then
"Saved". A save that fails keeps the editor open with the drawing, says "Not
saved" and why in the status line, and shows the reason in a notice, so that you
can try again or copy the drawing elsewhere. Strokes drawn while a save runs are
not part of it, and stay unsaved.

## Closing with unsaved changes

Closing the editor with changes that are not saved, by Esc, the close button, or
a click outside it, asks **Save this symbol?**:

- **Save** saves and closes, or, if the save fails, keeps the editor open and
  says why;
- **Discard** closes without saving and drops the draft;
- **Keep drawing** goes back to the editor.

A changed name is a change, and so is ink that Make ink is previewing.

**Unreleased:** so is a polygon or a path still being placed, or a path waiting
for **Finish path**. The close button and a click outside leave it as it is and
ask, saying that saving makes it ink as it is; **Keep drawing** goes back to it,
and the status line says how to finish it or drop it. Esc drops it instead, and
Undo brings it back. In Inkline 1.0.2, Esc, the close button, and a click
outside all drop a polygon being placed, which Undo does not bring back.

For a symbol your notes use more than once, whose drawing changed, closing asks
**Save the changes to** the symbol instead, with **Replace**, **Discard**, and
**Keep drawing**, as [the next section](#changing-a-symbol-used-elsewhere)
describes.

## Changing a symbol used elsewhere

Saving writes over a symbol's file, so every note that shows it shows the new
drawing. When you edit a symbol that your notes use more than once and change
its drawing, the first save asks **Change** the symbol **everywhere?**, saying
how many times and in how many notes it is used:

- **Replace** saves over the symbol, which changes it in every note. The editor
  doesn't ask again until it closes.
- **Keep editing**, or Esc, saves nothing and goes back to the drawing, which
  stays unsaved and kept as a draft.

To make a variant that leaves the symbol as it is, start a new symbol and use
[Copy from](./drawing.md#start-from-a-copy) instead: it starts from a copy of
the symbol's drawing and inserts the new symbol where you are.

A symbol used once, or not at all, saves without asking, and so does a save that
only renames a symbol, since links follow a rename. The count is Obsidian's link
index: a note or canvas that Obsidian has not indexed yet is missing from it.

## Drafts after a crash

After each finished stroke, undo, redo, or clearing, and each change of name,
the editor keeps a draft of the drawing in the vault's local storage, which
Obsidian keeps on your computer for that vault. **Unreleased:** a polygon or a
path still being placed, or a path waiting for **Finish path**, is in the draft
too, as the ink that saving would make of it, kept again each time it changes:
as a corner or a point is placed, a point or a handle's end is let go, or Undo
takes a step back. Closing Obsidian or a crash then loses at most a stroke still
being drawn, or the drag of a point or a handle's end still held, and restoring
the draft brings such a shape back as ink, as it was. In Inkline 1.0.2, they
also lose a polygon still being placed, with every corner placed since it began.
Turning Inkline off loses nothing: it ends what is being drawn and keeps the
draft. If Obsidian is still renaming the symbol you saved as you turn Inkline
off, as while it asks about links, the draft follows the rename once Obsidian
finishes it, with its own copy of any picture you drew over, and the time it was
kept. A picture you were tracing over is not kept.

Opening the same symbol again, or a new symbol in the same note, asks **Restore
the unsaved drawing?**, with the time the draft was kept:

- **Restore** puts the drawing back as it was, name included;
- **Discard** drops the draft;
- **Not now** keeps it, to be offered next time.

**Unreleased:** **Inkline: Recover drafts** lists every draft kept, as
[the next section](#recover-drafts) describes.

A symbol's draft that would bring back nothing its file lacks, the same strokes,
picture and name, with nothing typed in its readings and translations, is
dropped as the symbol opens, without the question. **Unreleased:** so is one
whose drawing is the file's moved sideways, as a save moves it to start the file
at the ink's left edge, after you draw left of the ink or erase its leftmost
stroke. A draft kept as such a save began, when Obsidian stopped once the save
had written the file, is one; Inkline 1.0.2 asks about it, and says that its
strokes may not line up.

If the symbol was saved again since the draft was kept, the question says that
its strokes may not line up. **Unreleased:** it says so only when the draft
takes its picture to draw over from the file, which that save may have moved;
for a draft that keeps its own picture, or has none, it says that restoring puts
the draft's drawing in place of the saved one. A change to its readings or
translations alone leaves the strokes where they were, so the question says
nothing of them; if the draft holds text you typed, it says to look that over
before saving. A draft not restored within 30 days is dropped. If the local
storage refuses a draft, as when it is full, a notice says so, and the last
draft kept stays; save the symbol to keep the changes.

A new symbol's first save that was cut short, or whose embed could not be
inserted, is finished when you restore its draft: with the file it had made, if
nothing changed that file since, and with the embed, unless the note has it
already.

## Recover drafts

**Unreleased:** **Inkline: Recover drafts**, in the command palette, lists every
unsaved drawing that Inkline keeps as a draft, newest first, other than one an
open editor has. Each row shows a picture of the drawing, the symbol's name and
folder, or for a new symbol the note it was started in, when the draft was kept,
and what choosing it does. Type part of a name or a path to filter the list.
With nothing to list, the list says "There are no unsaved drawings to recover."
and stays open until you close it.

- **A symbol whose file opens:** choosing it opens the symbol, which asks
  **Restore the unsaved drawing?** about that draft, as opening it yourself
  does. For a symbol with more than one draft, it asks about the one you chose.
- **A new symbol whose note is still there:** choosing it asks **Open the
  unsaved drawing as a new symbol?**. The drawing opens as a new symbol, saved
  where new symbols go and inserted in no note, as the draft does not record
  where in the note the symbol was to go. Once it is saved, put the cursor where
  you want it and run **Inkline: Insert existing symbol**, or type the insert
  trigger and its name. To have it inserted as you save instead, put the cursor
  there and start a new symbol in that note, which offers its newest draft.
- **A symbol whose file is gone or does not open, or a new symbol whose note is
  gone:** choosing it asks the same question, as
  [the section below](#drafts-whose-symbol-is-gone-or-does-not-open) describes.
- **A symbol saved by a newer version of Inkline:** the row says to update
  Inkline, and choosing it says the same. The draft stays, for when you have
  updated.

A symbol's draft that would bring back nothing its file lacks, as after a save
that finished once Inkline was off, is not listed: opening the symbol drops it.
Nor are drafts that a newer version of Inkline kept in a way this one cannot
read, which stay as they are, as
[Drafts from a newer version](#drafts-from-a-newer-version) says.

## When the file changes while the editor is open

The editor follows its symbol's file while it is open, so that a change made
elsewhere, by sync, another app, or another editor, is not lost to a save:

- With nothing unsaved, the editor takes in the change and says "Reloaded".
- With something unsaved, it asks whether **The symbol changed on disk**:
  **Reload** takes in the change, and Undo brings your drawing back while the
  editor is open; **Keep mine** keeps your drawing, and saving it replaces the
  change.
- Each save checks the file first, and asks the same question if it changed.
  That includes a save from the library, which waits for one from the editor,
  and the other way round. The last moment before a write is
  [a known limit](./limits.md#a-file-written-at-the-moment-inkline-saves).
- A change to a symbol's readings or translations alone, as from the library or
  by sync, changes nothing about the drawing, so the editor asks nothing and
  takes it in: your strokes, unsaved or not, and Undo stay as they are, and the
  fields follow the file. This holds for a save too, which goes on with the new
  text.
- A field you have typed in keeps what you typed, as nothing could bring that
  back. If the file changed that field too, the fields open and say what saving
  replaces, and the file keeps its value until you save. A save that finds such
  a change only as it starts writes nothing, so that you see what it would
  replace; save again to replace it.
- When the drawing changed too, the question comes up as above, and it mentions
  a field you typed in that the file changed: **Keep mine** keeps what you
  typed, and **Reload** takes the file's. A field you typed in that the file
  left alone stays as you typed it either way.
- A symbol whose file was deleted while it was open is saved again where it was,
  folder and all. **Unreleased:** a file that comes to that place as it is saved
  is asked about, as any change is, and one whose name differs only in letter
  case, which Windows and macOS read as the same name, is named in the status
  line, for you to rename or move it. A folder there again in another letter
  case, as `signs` for `Signs`, is the same folder to them, and the symbol is
  saved in it; a file of its name already in that folder is the file at its
  place, and is asked about as any change is, unless it holds what you last
  saved, as after the folder's letter case was changed outside Obsidian.
- A rename made elsewhere is followed, and its name kept.

## Files Inkline cannot read

- **A symbol saved in a newer version of the file format** than this Inkline
  reads opens with a notice to update Inkline instead of in the editor, so that
  this version never saves over what it does not understand. A symbol that a
  later Inkline saved in a format this one reads opens as usual.
- **A symbol whose strokes cannot be read**, because the file was damaged or a
  program wrote them wrongly, does not open either, and a notice says so, so
  that saving never replaces strokes that might still be recovered. It still
  shows in notes. To go on from what it shows, use
  [Copy from](./drawing.md#start-from-a-copy) in a new symbol, which leaves the
  file as it is.
- **A file that changed on disk to something this version cannot read** is never
  saved over: the editor says so, and keeps your drawing open.
- **Unreleased:** when a save's own write stops part-way, as on a full disk, a
  save that makes the symbol's file, the first of a new symbol or one made again
  after its file was deleted, leaves nothing at its path, as it writes the
  symbol first to a hidden file in Inkline's own folder,
  `.obsidian/plugins/inkline`, which it then removes; saving again once there is
  room makes it whole. A save of a symbol whose file is there leaves only the
  start of the symbol, which no version of Inkline can read, and so can the copy
  that puts a symbol's file in place, where the computer's copy leaves what it
  wrote. The editor says so, with the reason, and takes that part as its own:
  once there is room, saving again writes the whole symbol over it, which loses
  nothing, as it held only the start of what that save writes. So it does
  however many times in a row the write stops. Inkline does not remove that part
  itself, as a file that another program, such as a sync tool, puts at the
  symbol's path meanwhile would go instead: if the file there no longer holds
  only that part, the editor asks about it, as about any change, and a new
  symbol is saved under the next number, or its name is refused as taken. In
  1.0.2, every later save refused that file until you deleted it.
- **A file that is not a valid PNG**, as one cut short by a failed copy, does
  not open, and a notice says why.
- A symbol whose image is damaged, but whose strokes are whole, opens as usual,
  and saving it draws the image again.

## Drafts whose symbol is gone or does not open

The editor offers a draft only when it opens a symbol at the path the draft was
kept for. Drafts follow a rename that Obsidian makes while Inkline is on. A
draft stays unseen when its symbol's file then stops opening, as one cut short
by a crash while it was saved, and when the file is renamed or deleted in a way
Inkline does not see, as while it is off. When a symbol does not open because
its file is not a valid PNG or its strokes cannot be read, the notice says so if
a draft of it is kept.

**Unreleased:** Inkline offers such a draft itself, as a new symbol:

- Opening a symbol that does not open, when a draft of it is kept, asks **Open
  the unsaved drawing as a new symbol?** in place of the notice, saying why the
  file did not open and when the draft was kept. **Open as new symbol** opens
  the editor on the draft, **Discard** drops it, and **Not now** keeps it. If
  another window opened while the symbol was read, the notice comes instead, and
  says to run **Inkline: Recover drafts**.
- **Inkline: Recover drafts** lists such drafts with every other, as
  [Recover drafts](#recover-drafts) says, among them a new symbol's draft whose
  note is gone, as deleted, or moved while Inkline was off. Choose one to be
  asked the same question.

The new symbol starts with the draft's strokes, and any name, readings, and
translations you had typed. Its name field holds the old file's name, unless a
file of that name is still in its folder, as one that does not open is: then it
starts empty, for the next number. A base layer, the picture to draw over, comes
back only if the draft kept its own, and the question says when it does not.
Readings and translations saved in the old file, and not typed again, stay in
it.

Until a save has made the new symbol's file, its draft stays the old symbol's,
as the one found was, while that save runs too: if the editor ends before then,
as when Obsidian closes or crashes or Inkline is turned off, the draft can be
opened again the same way, or restored on the old symbol's file, with its base
layer, should that file open again. No other symbol offers it, even one that
came to the name you typed as it was saved. A save that makes no file, as one
refused because another symbol came to that name, or one cut short, leaves it
the old symbol's too, and saving again goes on from there. Once a save has made
the file, the draft is that file's, and a save that writes over a file an
earlier one left makes the draft that file's before it writes. If Obsidian stops
in the moment the file is made, before Inkline hears that it is, the drawing is
in that file and in the old symbol's draft: saving that draft again as a new
symbol makes a second one, or says that the name you typed is taken.

The new symbol's first save makes a new file in the folder the old file was in,
and inserts it into no note: a note that embeds the old file still does, and
shows the new symbol if you save it with the old file's name where that file is
gone. A file that does not open stays as it is, for you to move out of the vault
or delete. For a symbol renamed while Inkline was off, rename it back and choose
**Restore** instead, which puts the draft on that symbol rather than in a new
one.

A new symbol's draft chosen from the list opens the same way, whether its note
is gone or still there, with the name you had typed, and its first save inserts
it into no note either:

- If its first save had made a file, but could not insert it, saving writes over
  that file while it still holds what that save wrote, as restoring the draft in
  its note would finish the save, and keeps its name unless you type another.
  The draft is that file's from then on, before the save writes: if Obsidian
  stops during the write and the file opens afterwards, opening the file offers
  the draft, and restoring it makes no second symbol. If the write stopped
  part-way, so that the file does not open, the draft opens as a new symbol, as
  for any file that does not open, and saving it makes another beside that file,
  or says that the name you typed is taken. If anything changed that file since,
  saving leaves it as it is and makes another beside it.
- Otherwise it is saved where new symbols go: in the symbol folder that
  Inkline's [settings](./settings.md) name, or else where Obsidian puts a new
  attachment for a note at the note's path. Obsidian takes the place of an
  attachment from the note itself, and for a note that is gone it answers as if
  no note were open. With **Same folder as current file** in **Settings → Files
  and links**, that is the vault's top folder instead of the note's folder, and
  with **In subfolder under current folder**, it is that subfolder at the
  vault's top, which Obsidian makes if it is not there.

A draft not restored within 30 days is dropped. In Inkline 1.0.2, which offers
none of this, get one back before then by hand:

- **A symbol renamed or moved while Inkline was off:** rename it back to the
  name and folder it had, then open it, and choose **Restore**.
- **A symbol that does not open, or was deleted:**
  1. Move its file out of the vault, if you might want what it holds, or delete
     it.
  2. Start a new symbol, draw anything, such as a dot, type the file's name, and
     save it. If it is saved in another folder, move it to the folder the file
     was in, as in Obsidian's file explorer. Its save puts its embed where you
     started it: delete that if the note did not need it.
  3. Open the new symbol. It asks **Restore the unsaved drawing?**, and says
     that the symbol was saved again since the draft was kept. Choose
     **Restore**, which puts the draft's drawing in place of what you drew, and
     save.

The draft brings back its strokes, and any name, readings, and translations you
had typed. A base layer, the picture to draw over, comes back only if the draft
kept its own, as when it had changed since the symbol was last saved: otherwise
the draft used the file's, which the new symbol does not have.

## Drafts from a newer version

A later version of Inkline may keep its drafts in a way that earlier ones cannot
read. If you go back to an earlier version, as by choosing one in BRAT or
installing an older ZIP, the earlier one keeps those drafts as they are, with
any picture they keep, so that the newer version can offer them again once you
update. Inkline 1.0.0 and earlier drop them instead, as soon as a symbol opens
or a file is renamed.

- Opening their symbol, or a new symbol in the same note, says **This symbol has
  unsaved changes from a newer version of Inkline**, if the earlier version can
  tell which symbol they are for. A newer version may keep its drafts where the
  earlier one cannot see them at all, and then the earlier one says nothing of
  them, though it still leaves them as they are. The earlier version cannot
  restore them. The editor opens the symbol as it is saved, and what you draw
  there is kept in a draft of its own, beside them.
- To get them back, update Inkline to the newer version within 30 days of when
  they were kept. After that, the earlier version drops those it can see and
  tell the age of, as it does its own.
- They stay with the name and folder their symbol had. A rename in the earlier
  version does not move them, so rename the symbol back before you open it in
  the newer version, as for
  [a symbol renamed while Inkline was off](#drafts-whose-symbol-is-gone-or-does-not-open).

## Pictures without strokes

A `.ink.png` file that holds no strokes opens as a picture to draw over, and the
editor's status line says so. Its pixels become the symbol's base layer, at
their own resolution, scaled in proportion to the line's height, and the pen and
eraser act on it. Its transparency, or for an opaque picture its darkness,
becomes the ink, in the text's colour like any other. Saving one stores strokes
again from then on. Until then the file stays as it was.

That happens with:

- every symbol saved by a version before 0.9.2, as the file format became final
  in that release, and Inkline does not read the strokes of earlier files. They
  look as they did and stay in your notes, but their strokes can't be edited one
  by one. Draw over the picture, or draw the symbol again;
- files from other programs;
- files whose strokes an image optimiser or a sync tool stripped out.
