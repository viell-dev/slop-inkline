# What's new in 1.4

Draw in a tab beside your notes, or draw and insert a symbol as you write. The
drawing tools have a new layout and keyboard shortcuts. To reuse an ink, find it
by pieces of its name, readings, or translations, or browse the library's cards
to see its details and where you use it.

::: info In development

This page follows the development version, including work from the 1.3.x
previews and changes still ahead of the next preview. See
[Versions of this site](./versions.md) for the guide to the public release.

:::

A **symbol** is the character you draw or trace. An **ink** is the saved item
you reuse, including its drawing, readings, and translations.

## Draw as you write

In a note, run **Inkline: Create and insert ink** to draw in the **quick
editor**, a dialog over your note. Its first save puts the ink at the cursor.
You can also type the insert trigger and an ink name. Pick a match to reuse it,
or choose **Draw moon as a new ink**, for example, to open the quick editor with
`moon` filled in. The first save inserts the ink at the trigger. If you close
without saving, the trigger and name stay in your note. See
[inserting from a note](./notes.md#insert-a-new-symbol).

## Draw inks ahead of time

Run **Inkline: Create new ink** or click the pencil in Obsidian's ribbon to
start an ink with or without a note open. Save it as a file, then insert it
later with the insert trigger, **Insert existing ink**, or the library. To
choose its folder up front, right-click that folder in the file explorer and
choose **New ink**. That folder takes precedence over **Ink folder** in the
settings. The first save tells you which folder the ink went in. See [creating
an ink without inserting it][create-ink].

By default, these actions open the **full editor** in a tab. Put it in a split
or a popout window to draw beside your notes. You can keep several inks open at
once, each with its own Undo history. **Save** keeps the tab open. Closing the
tab keeps unsaved changes as a draft, and Obsidian reopens editors that were
still open when you quit. If the drawing changed on disk in the meantime,
Inkline asks before restoring the draft. See [the full editor and the quick
editor][editor-modes].

In both editors, the drawing area is as wide as the editor, with room to draw to
either side. In a short window or a split stacked top and bottom, it gets
shorter but stays as wide. Very short panes or windows still scroll to make room
for the controls. See [the editor's size limits](./limits.md#the-full-editor).

## Open an ink you already have

**Edit ink** comes first in an ink's menu. It opens the editor you choose in
**Settings → Inkline → Editor → Default editor mode**. While the quick editor is
your default, the menu also offers **Edit ink in full editor**. An ink already
open comes forward with its drawing and Undo history.

- Double-click an ink in a note to open the quick editor. Hold Ctrl (Cmd on
  macOS) while double-clicking to open it in a full editor tab. In Live Preview
  you can do this without first selecting the ink.
- Click an ink in the file explorer to open the full editor. The explorer marks
  it as it marks an open note, so Shift+click selects from it. Ctrl/Cmd+click
  opens the file as a picture.
- Give **Create new ink** and **Edit ink** hotkeys in **Settings → Hotkeys**.
  Each command also has **in full editor** and **in quick editor** variants for
  separate hotkeys. Existing command hotkeys carry over.

See [editing an ink](./notes.md#edit-a-symbol) and
[all the commands](./keyboard.md#commands).

## Use the redesigned drawing tools

Choose a tool beside the drawing area. Its settings sit just above the drawing,
with shared controls such as **Undo**, **Grid**, **Zoom**, and **Save** in the
row above. Choose **Draw** or **Erase** for freehand strokes, or pick a shape
and use its own **Toggle erase** and **Toggle fill**. Choose **Trace** to work
with a reference picture. See [Drawing in the editor](./drawing.md).

![The editor with a reference picture and Trace selected.][editor-image]

The tool column is to the left of the drawing. Trace's controls are in the row
above it.

New settings start with **Icons only** for **Editor buttons**. A vault with
settings saved before the update keeps its choice. In the quick editor,
**Help**, Close, **Save**, and **Next** form an evenly spaced square grid under
**Icons only** when all four are present. **Help** groups controls by task, with
keys beside each action and a link to the guide. Strokes track the pointer more
closely at fractional zoom, and the drawing returns sooner after resizing the
editor.

Open **Readings and translations** beside the ink's name to view or edit those
fields. The button keeps the same label when the ink has readings or
translations.

- **Use Shift for straight or regular shapes.** Hold it to draw or erase a
  straight line, or make a circle with **Ellipse**.
- **Draw corners with Path or Shift.** Corners in a new path or between straight
  parts you draw with Shift are round outside and sharp inside. One Undo takes
  back the whole path or stroke. To fix a bend in ink you already saved, redraw
  that path or stroke. See [Paths](./drawing.md#paths) and
  [Straight lines and the grid](./drawing.md#straight-lines-and-the-grid).
- **Use Snap to line up with the grid.** Show **Grid** and turn on **Snap** (S)
  to put points on grid dots. **Flat ends** uses snapped ends. See
  [Straight lines and the grid](./drawing.md#straight-lines-and-the-grid).
- **Drag with Move to reposition the whole drawing.** A drag moves in both
  directions, even with Shift held. With **Grid** visible and **Snap** on,
  dragging, **Up**, **Down**, **Left**, and **Right**, and the arrow keys move
  by grid cells. The grid stays still as the drawing moves, including in Zoom.
  With Snap off, the drawing moves by whole drawing pixels, freely over the
  grid. A draft preserves the grid's position after a free move. If the move
  changed only the grid's alignment relative to the ink, reopen that ink to
  restore the draft. Undo takes back the drag. Up and down change where the
  symbol sits relative to the text baseline. See
  [Move the drawing](./drawing.md#move-the-drawing).
- **Move a picture while tracing.** Turn on **Move picture** to show four arrow
  buttons below Trace's settings. Drag, click a button, or press its arrow key
  to move the picture. As with **Move**, the steps are whole grid cells when the
  grid is visible and **Snap** is on, and whole drawing pixels otherwise. Shift
  leaves the step size alone. See
  [Trace over a picture](./drawing.md#trace-over-a-picture).
- **Choose a numbered brush width.** The four sizes are now 13 widths in drawing
  pixels: 6, 8, 9, 10, 11, 12, 13, 14, 15, 16, 18, 21, and 24. Type one in
  **Size**, choose it from the list beside it, or move the slider; − and + step
  it a width thinner or thicker, in place of the keys 1 to 4. The default is
  **11**, one drawing pixel thinner than **12**, the old **M**. If you ever
  saved a setting, your brush size keeps its width, even if you never changed
  it: S, M, L, and XL become 6, 12, 18, and 24, so M stays 12. Only settings
  that were never saved start at 11. See
  [Draw and erase](./drawing.md#draw-and-erase).
- **Keep one brush size for every tool.** Draw, Erase, and the shapes now share
  one size, so changing it in one tool changes it in all. Turn off **Shared
  brush size** in the [settings](./settings.md) for each tool to keep its own.
  The change applies the next time you open the editor, including with **Next**.

## New keys in the editor

The same keys work in both editors. In the full editor, they work while its tab
is active. Tooltips and **Help** show Ctrl on Windows and Linux and Cmd on
macOS. When this page says Ctrl, press Cmd on macOS.

| Was                | Now                          | For                      |
| ------------------ | ---------------------------- | ------------------------ |
| P                  | D                            | **Draw**                 |
| A                  | P                            | **Path**                 |
| Y                  | L                            | **Polygon**              |
| V                  | C                            | **Copy from**            |
| T                  | F                            | **Flat ends**            |
| F                  | Shift+F                      | **Fit**                  |
| G                  | Shift+G                      | **Guides**               |
| Shift+G            | G                            | **Grid**                 |
| B                  | Shift+B                      | **Toggle fill**          |
| Delete / Backspace | Ctrl+Delete / Ctrl+Backspace | **Clear**                |
| 1 to 4             | − and +, or [ and ]          | Thinner or thicker brush |

**Move** is V, **Trace** is T, **Toggle erase** is Shift+E, and **Help** is ?.
Delete and Backspace take back the last corner or point of a polygon or path you
are placing. With nothing being placed, they tell you which keys clear the
drawing. In **Trace**, − and + scale the picture. The left and right arrow keys
move the drawing with **Move** selected, move the picture while **Move picture**
is on, and otherwise pan a zoomed view. Letter shortcuts follow the key's
position on an English keyboard. The shortcuts for [ and ] follow the typed
sign, such as Alt Gr+8 and Alt Gr+9 on a Swedish Windows or Linux layout. See
[the editor's keys](./keyboard.md#the-editor-s-keys).

## Find and reuse inks

In **Inks**, the name and folder sit beside the symbol on each card. Click the
symbol to insert the ink, **Uses** to find notes that link to it, and
**Details** to change its name, readings, or translations. The filters stay at
the top as you scroll. See
[using the library](./notes.md#find-where-a-symbol-is-used).

![Filters and five invented inks in the sidebar.][cards-image]

The gate card shows its readings, translations, and the two notes that use it.

In a narrow sidebar, **Uses** and **Details** move to a row below the name and
symbol, and the filter and the folder menu to a row each. The name and folder
stay beside the symbol when there is room. Cards fit the pane as it opens,
folder paths refit after moving the library to another window, and tooltips stay
in place when an ink has no extra details to show.

Find an ink by pieces of its name, readings, and translations, typed in any
order. For example, `;;nounsing` finds an ink translated _Singular Abstract Noun
Marker_. These matches come after the usual ones. The insert trigger's list,
**Insert existing ink**, and **Copy from** show the letters that matched in
bold. Press Tab or Enter to choose the highlighted ink in any of those three
lists. The insert trigger's list shows those keys as ⇥ and ↵. See
[inserting an ink you have](./notes.md#insert-a-symbol-you-have).

The insert, copy, and draft lists align names beside a shared symbol column, so
you can scan the names even when symbols have different widths. When you insert
from the library into a Markdown table in Live Preview, the ink stays in the
intended cell even if you immediately click another cell.

## Find your settings

A note at the top of **Settings → Inkline** links to the guide, and the settings
are grouped under **General**, **Appearance**, **Editor**, and **Grid and
guides**. **Insert trigger** and **Ink folder** are under **General**.
**Appearance** holds **Text color** and **Ink size**, which now ranges from
50–400%. **Default editor mode** is first under **Editor**.

The descriptions give the defaults for **Ink size** (100%), **Brush size** (11
pixels in the editor), and **Grid size** (5 cells). The **Brush size** menu
shows plain numbers. See [Settings](./settings.md).

## Updating

Existing inks and drafts carry over. Ink size preferences and command hotkeys
carry over too. If you update by ZIP, keep `data.json` to retain your settings.
A release before 1.3.1 reads an Ink size above 200% as 100% and can overwrite it
when saving settings. For installation and rollback, see
[how to update](./install.md#update).

The **Create new ink** pencil starts at the bottom of the ribbon in vaults that
have never had it. If 1.3.3 left the pencil at the top, drag it to the bottom to
move it. Saved placements and visibility carry over.

The guide has one **What's new** page per public minor version. This page
includes the 1.3.x previews that lead to 1.4. You can also find the archived
[guide to 1.0](./versions.md) in the version menu.

See the [full changelog][changelog] for every change.

[changelog]: https://github.com/viell-dev/slop-inkline/blob/main/CHANGELOG.md
[create-ink]: ./drawing.md#create-an-ink-without-inserting-it
[editor-modes]: ./drawing.md#the-full-editor-and-the-quick-editor
[editor-image]: ./screenshots/tracing.png
[cards-image]: ./screenshots/library-cards-light.png
