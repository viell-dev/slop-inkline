# What's new in 1.4

The drawing tools have a new layout. You can draw a missing symbol without
leaving your note, or find one you already drew by typing pieces of its name,
readings, or translations. The library uses cards so you can see an ink's
details and where you use it.

::: info In development

This page follows the development version, including work from the 1.3.x
previews and changes still ahead of the next preview. See
[Versions of this site](./versions.md) for the guide to the public release.

:::

## Draw as you write

Type the insert trigger and an ink name in your note. Pick a match to reuse it,
or choose **Draw moon as a new ink**, for example, to open the editor over the
note with `moon` filled in. The first save inserts the ink at the trigger. If
you close without saving, the trigger and name stay in your note. You can also
open the editor over the note with **Inkline: Create and insert ink**. See
[inserting from a note](./notes.md#insert-a-new-symbol).

A **symbol** is the character you draw or trace. An **ink** is the saved item
you reuse, including its drawing, readings, and translations. Look for **Insert
existing ink**, **Edit ink**, and **Show ink library** in the command palette.
Existing hotkeys still work.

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
settings saved before the update keeps its choice. **Help** and the close button
show only their icons, as squares, under every choice. Strokes track the pointer
more closely at fractional zoom, and the drawing returns sooner after resizing
the editor.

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
  dragging, **Up** and **Down**, and the up and down arrow keys move by grid
  cells. Otherwise they move by drawing pixels. Undo takes back the drag. Up and
  down change where the symbol sits relative to the text baseline. See
  [Move the drawing](./drawing.md#move-the-drawing).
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

Every tool now has a key, and the letters follow the tools' names where they
can. Some keys you may know have moved:

| Was                  | Now                          | For                              |
| -------------------- | ---------------------------- | -------------------------------- |
| P                    | D                            | **Draw**                         |
| A                    | P                            | **Path**                         |
| Y                    | L                            | **Polygon**                      |
| V                    | C                            | **Copy from**                    |
| T                    | Shift+F                      | **Flat ends**                    |
| Delete, or Backspace | Mod+Delete, or Mod+Backspace | **Clear**                        |
| 1 to 4               | − and +, or [ and ]          | A brush width thinner or thicker |

**Move** is V, **Trace** is T, **Toggle erase** is Shift+E, and **Help** is ?.
Delete and Backspace now take back the last corner or point of a polygon or path
you are placing, as Undo does, rather than clear the whole drawing; with nothing
being placed, they say how to clear it. The keys work on any keyboard layout,
including those that type another alphabet. See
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
bold. See [inserting an ink you have](./notes.md#insert-a-symbol-you-have).

The insert, copy, and draft lists align names beside a shared symbol column, so
you can scan the names even when symbols have different widths. When you insert
from the library into a Markdown table in Live Preview, the ink stays in the
intended cell even if you immediately click another cell.

## Find your settings

A note at the top of **Settings → Inkline** links to the guide, and the settings
are grouped under **General**, **Appearance**, **Editor**, and **Grid and
guides**. Look under **Appearance** for **Text color** and **Ink size**, which
now ranges from 50–400%, with the same 100% default. **Ink size**, **Brush
size**, and **Grid size** state their defaults in their descriptions, **Brush
size** lists its widths as plain numbers, and **Grid size** shows its value in
cells. See [Settings](./settings.md).

## Two ways to work

The **full editor** opens an ink in a tab of its own, so you can draw and edit
inks on their own, beside your notes in a split or in a popout window, several
at once, then insert them from the library when you need them. Its tab closes as
other tabs do and keeps unsaved changes as a draft, and it opens again at
startup. The **quick editor** opens over your note so you can draw and insert as
you write, or change an ink in place with a double-click. **Default editor
mode** in the settings chooses which one **Edit ink** opens, the full editor by
default.

To draw inks ahead of time, such as a whole alphabet before any note uses it,
run **Inkline: Create new ink**, or click the pencil in Obsidian's ribbon. It
opens a new ink in the same default editor and saves it without inserting it
anywhere, with or without a note open. **New ink** in a folder's menu in the
file explorer does the same, saving the ink in that folder. The **Create new
ink** and **Edit ink** commands each have a version for the full editor and one
for the quick editor, to give a hotkey of its own. See
[The full editor and the quick editor](./drawing.md#the-full-editor-and-the-quick-editor).

**Edit ink** now comes first in an ink's menu. A click on an ink in the file
explorer opens it in the full editor, and Ctrl/Cmd+double-click on an ink in a
note opens it in the full editor in a new tab. See
[Edit a symbol](./notes.md#edit-a-symbol).

## Updating

Existing inks and drafts carry over. Ink size preferences and command hotkeys
carry over too. If you update by ZIP, keep `data.json` to retain your settings.
A release before 1.3.1 reads an Ink size above 200% as 100% and can overwrite it
when saving settings. See [how to update](./install.md#update).

The guide has one **What's new** page per public minor version. This page
includes the 1.3.x previews that lead to 1.4. You can also find the archived
[guide to 1.0](./versions.md) in the version menu.

See the [full changelog][changelog] for every change.

[changelog]: https://github.com/viell-dev/slop-inkline/blob/main/CHANGELOG.md
[editor-image]: ./screenshots/tracing.png
[cards-image]: ./screenshots/library-cards-light.png
