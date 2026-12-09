# Problems and reports

## Common problems

| What you see                                    | What to check or do                                                                                                                                                            |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| The symbol is a large gray picture.             | Check that Inkline is enabled and that the image is an embedded vault file ending in `.ink.png`. An ink opened as an image on its own still shows as a picture.                |
| **Create and insert ink** is absent.            | Open a note in Live Preview or source mode and put the cursor where the ink belongs.                                                                                           |
| **Edit ink** is absent.                         | Put the cursor on the ink embed outside code or front matter, or right-click the symbol and use its menu.                                                                      |
| Typing the insert trigger does nothing.         | Check **Insert trigger**. Type the name immediately after it, with no leading space. The list stays closed in code, front matter, math, comments, HTML, and Canvas text cards. |
| The wrong parts of a picture turned into ink.   | Adjust **Threshold** or **Light ink**. Move or crop the picture so only the desired marks are visible.                                                                         |
| A draft is missing or won't open.               | Check [Saving and recovery](./recovery.md). If a draft opens without the ink from a picture, you can still save its strokes as a new ink.                                      |
| The ink was saved but the note was deleted.     | [Insert the saved ink](./notes.md) in another note. **Next** also stops if its note is gone.                                                                                   |
| An embed still has the old name after a rename. | Check the note named in the notice and correct the link if needed.                                                                                                             |
| A table breaks at the next key after insertion. | Undo immediately, leave the note, then reopen it before typing in the table. [Known limits](./limits.md#in-general) explains when this happens.                                |
| The symbol's size or color looks wrong.         | Check **Ink size**, **Text color**, and any size in the embed. Try the default theme without CSS snippets.                                                                     |

If you pressed Esc on the insert list or closed the new ink's editor without
saving, delete the trigger and type it again to reopen the list.

## Messages about saving and recovery

- **"Could not save the ink: …"** Fix the problem named in the notice and retry
  from the open editor.
- **"Inkline could not keep a draft of the latest changes …"** Save from the
  open editor. If the drawing exceeds a file limit, undo the last change first.
- **"There are no unsaved drawings to recover."** Open the ink again or start a
  new ink from its original note. See
  [Drafts after a crash](./recovery.md#drafts-after-a-crash) for which drafts
  are listed and how long they are kept.
- **"Waiting for Obsidian to finish writing a file."** If it stays stuck, copy
  unsaved library text before restarting Obsidian. See
  [saving and renaming limits](./limits.md#a-file-written-at-the-moment-inkline-saves).
- **"Waiting for Obsidian to finish renaming a file."** Check for an open
  link-update question. If you have to restart, check the file and links before
  trying the rename again.
- **"The note changed where the ink was going, so it was added at the end of
  …"** Move the embed to its intended place in that note.

## Report a problem

Search the
[open and closed issues](https://github.com/viell-dev/slop-inkline/issues?q=is%3Aissue)
first. Use the
[bug report form](https://github.com/viell-dev/slop-inkline/issues/new?template=bug.yml).
Say what you tried, what happened, and what you expected. If available, include
the Inkline version, the Obsidian and installer versions from **Settings →
General**, your operating system, and what you draw with. For a development
build, include the commit. Use a synthetic note, image, or screenshot if an
example would help.

Use the
[question form](https://github.com/viell-dev/slop-inkline/issues/new?template=question.yml)
for help or the
[feature form](https://github.com/viell-dev/slop-inkline/issues/new?template=feature.yml)
for suggestions. Report vulnerabilities through the
[security policy](https://github.com/viell-dev/slop-inkline/blob/main/SECURITY.md).
