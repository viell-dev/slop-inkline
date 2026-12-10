# Library and search

## Library controls

| Control         | What it does                                                                                                                            |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| **Filter inks** | Finds inks by name, reading, or translation. A matching value appears first on the card.                                                |
| **All folders** | Narrows the library to the selected folder.                                                                                             |
| **Ink picture** | Inserts at the cursor. If you last used another tab, click in the note in editing view first. Right-click the picture for the ink menu. |
| **Uses**        | Shows or hides each note that links to the ink.                                                                                         |
| **Details**     | Opens the card's **Name**, **Readings**, and **Translations** fields.                                                                   |
| **Save**        | Saves the details and closes the fields when successful.                                                                                |
| **Cancel**      | Closes the fields. Changes already written during a save can stay saved.                                                                |
| **Show more**   | Adds the next 100 cards. Focus moves to the first new card.                                                                             |

The library orders cards by folder, starting with the vault's top folder, then
by name, with numbers in order. The top folder shows in italics. A long path
drops its middle folders first. Point at the picture for the full name and
folder. The filters stay at the top as the cards scroll.

## What matches

Search ignores letter case. The library's filter looks for the text you typed as
a continuous part of the name or a value. Use the name or a value from a reading
or translation. The insert lists can match parts of a name in order. Without
spaces, the insert and copy lists can also split the query into two or three
pieces and find them in any order in the name, a reading, or a translation. For
example, `;;gatedo` can find `door gate`. Each piece must have at least two
characters. When the search splits a query, it keeps consecutive digits
together, such as `42` in `;;gate42`. Queries longer than 32 characters aren't
split. When a trigger query has spaces, it needs a continuous match in a name or
value.

The insert list puts stronger matches first, then favors name matches, inks used
more in the note, and recently changed inks. It shows up to 50. **Copy from**
can also match a file path. Each row normally shows the ink at the same size as
in a note.

The trigger's last row offers to draw a new ink for a valid single-word name no
ink already has. If there are other matches, use the arrow keys or click that
last row. The offer is unavailable in a note card on a canvas.

## Where an insertion goes

An insertion leaves selected text intact. If the cursor is inside a link or
embed, the new embed goes just after it. Inkline inserts in the note where you
started. If the note changes while the quick editor is open, Inkline finds the
original place from nearby text or inserts at the end with a notice. After a
note is deleted, the ink is still saved and can be inserted elsewhere. See
[Problems and reports](./troubleshooting.md) for contexts where the trigger
stays closed.

## Names and details

Names can use any script. Inkline removes characters that would break filenames
or links. A reserved, too long, or already used name in the folder is refused.
When an ink is new, leaving the name empty takes the next free number. A number
that a note still links to is unavailable. Leaving **Name** empty in **Details**
keeps the current name.

**Readings** and **Translations** are separate. Each takes one value per line,
with a limit of 4,096 bytes per field. Spaces at the ends and empty lines are
removed. A reading can help find an ink even when its filename uses different
words. The values travel with the PNG when copied.

![The gate ink's Details form with Name, Readings, and Translations.](./screenshots/library-details-light.png)

While **Details** is open, filters, **Uses**, other **Details** buttons, and
**Show more** wait for you to save or cancel. Ink pictures still insert and
listed notes still open. In a field you haven't changed, a new value from disk
appears automatically. Edited fields keep what you typed and show a warning if
saving would replace a change from disk.

**Details** validates the fields before writing. It saves readings and
translations first, then asks Obsidian to rename the file. If only the rename
fails, the details stay saved and you can retry the name. In the drawing editor,
the drawing can likewise be saved before a rename fails. A rename first saves
open notes that have unsaved text, so Obsidian updates links against their
current content. If that fails, the rename waits for a successful retry. See
[Known limits](./limits.md#renames-and-obsidian-s-question) for link updates
that Obsidian handles.
