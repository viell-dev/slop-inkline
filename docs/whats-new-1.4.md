# What's new in 1.4

In 1.4, the saved drawing is called an **ink**, and the character it depicts a
**symbol**. This release adds full editor tabs alongside the quick editor.

## Next in the full editor in 1.4.2

The full editor now has **Next**, as the quick editor has when you draw to
insert. It saves the ink and starts a blank one in the same tab, with the same
tools. The new ink goes in the same folder, and nothing is inserted. See
[Draw several in a row](./start.md#copy-several-in-one-pass).

## Picture fixes in 1.4.1

Earlier eraser strokes no longer cut holes in the marks you convert with
[Make ink](./trace.md#turn-the-picture-into-ink). You can still erase the new
marks after you select **Apply**.

When you save, Inkline keeps only what shows of the picture, at the saved
image's resolution. This also applies to pictures you open as inks. Before
sharing an older ink, open it in the editor and select **Save** to remove hidden
picture details. Updating the plugin alone leaves your files untouched. The file
can still contain pen strokes you erased or moved out of view.

## Draw as you write

**Insert symbol** is now **Inkline: Create and insert ink**. The insert trigger
also offers to draw a new ink with the name you typed. See
[Draw and insert as you write](./start.md#draw-it).

## Draw inks ahead of time

The new full editor lets you prepare inks apart from a note. **Create new ink**,
a ribbon pencil, and a folder's **New ink** open it by default. Both workflows
share [one drawing walkthrough](./start.md#draw-and-save).

## Open an ink you already have

Inks now open in the full editor from the file explorer and with
Ctrl/Cmd+double-click. **Edit ink** follows your default editor setting. See
[Change an ink](./edit.md).

## Use the redesigned drawing tools

Tools now sit beside the drawing area, with controls above it for the selected
tool. **Move**, revised **Snap** and Shift behavior, and numbered brush widths
are covered in [More drawing tools](./drawing.md).

The drawing area is 288 pixels tall, or 576 with **Zoom**, and smaller only in a
short window or pane. A wide drawing scrolls instead of shrinking. The quick
editor is only as wide as it needs to be, and the full editor uses its whole
pane. **Make ink** can convert more of a reference picture across a wider
drawing area. See [Trace a symbol from a picture](./trace.md) and
[Editor controls](./controls.md#view-and-preview).

![Trace and Make ink controls above a preview of a gate symbol.](./screenshots/make-ink.png)<br>
_The symbol is from an AI-generated illustration of an invented game._

## New keys in the editor

**Draw** is now D, **Path** is P, and **Polygon** is L. Use minus and plus or
the bracket keys for brush size. Ctrl/Cmd+Delete clears the drawing. **Help**
shows the shortcuts for your keyboard. See
[Keyboard and accessibility](./keyboard.md#the-editor-s-keys).

## Find and reuse inks

The library now has cards and pinned filters. Insert and copy lists match pieces
in any order and accept Tab as well as Enter. See
[Reuse inks in notes](./notes.md) and
[Library and search](./library-reference.md).

## Find your settings

Settings are grouped by task and **Ink size** reaches 400%. The defaults are
**Icons only** for editor buttons and **Shared brush size** on. See
[Settings](./settings.md).

## Updating

Existing inks, drafts, settings, and command hotkeys carry over. See
[Update](./install.md#update) and the [full changelog][changelog].

[changelog]: https://github.com/viell-dev/slop-inkline/blob/main/CHANGELOG.md
