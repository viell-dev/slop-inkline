# What's new in 1.4

Inkline calls your saved drawing an **ink**. The **symbol** is the character you
draw. In 1.4, you can draw inks ahead of time in tabs or draw them in a note as
you write.

::: info In development

This page follows the development version. See
[Versions of this site](./versions.md) for the public release guide.

:::

## Draw as you write

The old **Insert symbol** command is now **Inkline: Create and insert ink**. It
opens the quick editor over your note. You can also type the insert trigger and
a new name, then choose the row that offers to draw it. The first save inserts
the ink at the cursor. See [Your first symbol](./start.md).

## Draw inks ahead of time

The new **Create new ink** command and the pencil in the ribbon open a full
editor in a tab by default. Keep it beside a note or open several inks at once.
**Save** keeps the tab open. Closing it keeps unsaved work as a draft. A
folder's **New ink** saves in that folder. See
[Create an ink ahead of time](./create.md) and
[Saving and recovery](./recovery.md).

## Open an ink you already have

Plain double-click in a note opens the quick editor. Ctrl/Cmd+double-click and a
click in the file explorer open a full editor tab. **Edit ink** follows
**Default editor mode**. An ink that's already open comes forward in its editor.
See [Change an ink](./edit.md).

## Use the redesigned drawing tools

The tools sit beside the drawing area, and the selected tool's controls appear
above it. Use **Move** to drag the drawing and **Move picture** to position a
reference. **Snap** puts points on grid dots and makes moves step by grid cells
in either case. Hold Shift to draw a straight freehand stroke or a circle. The
numbered brush widths let you pick finer steps. See
[Draw a symbol](./drawing.md).

The drawing area fills the editor's width. A wider editor shows more of the
drawing at the same scale. In a short pane or window, **Zoom** may show the
drawing at the same size. **Make ink** converts the entire visible part of a
reference picture, including marks visible in the extra width. See
[Trace a symbol from a picture](./trace.md) and
[Editor controls](./controls.md#view-and-preview).

![Trace and Make ink controls above a preview of a gate symbol.](./screenshots/make-ink.png)

## New keys in the editor

**Draw** is now D, **Path** is P, and **Polygon** is L. Use minus and plus or
the bracket keys for brush size. Ctrl/Cmd+Delete clears the drawing. **Help**
shows the shortcuts for your keyboard. See
[Keyboard and accessibility](./keyboard.md#the-editor-s-keys).

## Find and reuse inks

The library shows each ink on a card, with filters that stay in view. Click its
picture to insert it, **Uses** to find notes that link to it, or **Details** to
change its name, readings, and translations. The insert and copy lists can match
pieces of a name, reading, or translation in any order. Press Tab or Enter to
choose the highlighted ink. See [Reuse inks in notes](./notes.md) and
[Library and search](./library-reference.md).

## Find your settings

**Settings → Inkline** groups preferences by task. **Ink size** now goes up to
400%. New editors show icon buttons by default and share one brush width across
drawing tools. Change **Editor buttons**, **Brush size**, and **Shared brush
size** under **Editor**. See [Settings](./settings.md).

## Updating

Existing inks, drafts, settings, and command hotkeys carry over. If you update
by ZIP, keep `data.json` to retain your settings. See
[Update](./install.md#update) and the [full changelog][changelog].

[changelog]: https://github.com/viell-dev/slop-inkline/blob/main/CHANGELOG.md
