# Inkline

Write symbols that no font has in your Obsidian notes. Draw or trace a symbol
once, then reuse it in any note. It sits in the line like a letter, matching the
surrounding text's size and color by default.

![A player's notes on an invented game, with symbols in a heading and sentences, beside the library of inks.](docs/screenshots/reading-dark.png)<br>
_The game is invented, and its picture is an AI-generated illustration._

## Install

Inkline runs in Obsidian 1.13.4 or later on desktop.

1. Open **Settings → Community plugins** and turn community plugins on if
   needed.
2. Select **Browse**, search for **Inkline**, then select **Install** and
   **Enable**.

The [installation guide][install] covers the manual ZIP, older versions,
updating, and BRAT.

## Your first symbol

An **ink** is the saved drawing of a symbol, with a name and optional readings
and translations. In either editor, draw with a mouse or trackpad and use the
orange line to place the symbol where letters sit.

### Draw and insert as you write

1. Put the cursor in a note in Live Preview or source mode. Run **Inkline:
   Create and insert ink** from the command palette.
2. In the quick editor, draw the symbol, name it `tower`, and select **Save**.
   Inkline saves `tower.ink.png` and inserts it at the cursor.

### Draw ahead of time

1. Click the pencil in the ribbon or run **Inkline: Create new ink**. The full
   editor opens in a tab by default.
2. Draw and name a symbol, such as `moon`, and select **Save**. The ink is ready
   to insert wherever you need it.

![A moon ink in the full editor.](docs/screenshots/full-editor.png)

To insert either saved ink, type `;;` and the first few letters of its name,
such as `;;tow`. Choose it from the list with Enter, Tab, or a click.

[Your first symbol](https://viell-dev.github.io/slop-inkline/start) in the guide
goes on from there.

## What it is for

Use Inkline to work out someone else's script or to make one for your own
constructed language. Add readings and translations as you learn or revise them,
search by any of those details, and use the library to see which notes use an
ink. Inks are ordinary PNG attachments, so your notes still show them with
Inkline turned off.

## Documentation

The [user guide][guide] covers drawing, tracing, reuse, and recovery. The
[version menu][versions] links to earlier guides and the development guide.

## Contributing

AI agents write and maintain Inkline, and no person reviews the code.
[CONTRIBUTING.md](CONTRIBUTING.md) explains how to report problems, request
features, and contribute. [SCOPE.md](SCOPE.md) explains what belongs in Inkline.

## For theme, plugin, and tool authors

The [rendering reference](docs/rendering.md) covers CSS and rendering in plugin
views. The [file format](docs/file-format.md) specifies how to read or write an
ink file.

## License

[MIT](LICENSE). The stroke outline is adapted from
[perfect-freehand](https://github.com/steveruizok/perfect-freehand), copyright
2021 Stephen Ruiz Ltd, under the MIT license. Its notice is in
[src/ink/freehand.LICENSE.txt](src/ink/freehand.LICENSE.txt) and in `main.js`.

[guide]: https://viell-dev.github.io/slop-inkline/
[install]: https://viell-dev.github.io/slop-inkline/install
[versions]: https://viell-dev.github.io/slop-inkline/versions
