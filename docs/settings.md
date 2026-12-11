# Settings

Open **Settings → Inkline**. Settings are stored in the vault's plugin
`data.json`. If a write fails, a notice says the change applies for this
session. The next successful change saves the current settings together.

## General

| Setting            | Default | What it changes                       |
| ------------------ | ------- | ------------------------------------- |
| **Insert trigger** | `;;`    | Starts a search for an ink to insert. |
| **Ink folder**     | Empty   | Sets the vault folder for new inks.   |

### Insert trigger

The trigger takes one to eight characters. Include at least one character that
isn't a letter or digit. Spaces, `[`, `]`, and `|` are unavailable. A valid
change applies immediately. Invalid text leaves the old trigger in use.

### Ink folder

Enter a path from the vault's top folder, such as `Scripts/Signs`. Inkline
creates the folder on the first save there. Blank or `/` follows Obsidian's
**Default location for new attachments**. For a new ink without an active file,
Inkline uses the attachment location of a note in the vault's top folder. **New
ink** on a folder overrides these locations. Existing inks stay where they are.
A hidden folder name or a path occupied by a file is refused.

## Appearance

| Setting        | Default | What it changes                                                              |
| -------------- | ------- | ---------------------------------------------------------------------------- |
| **Ink size**   | 100%    | Sets the displayed height, from 50% to 400%, in steps of 5%.                 |
| **Text color** | On      | Uses the surrounding text color. Turn it off to show the stored gray pixels. |

Both apply immediately to open notes. **Ink size** also sets the size in the
editor's preview and lists of inks. At 100% the ink is 1.5 times the text size.
An explicit size such as `![[tower.ink.png|24]]` still applies.

## Editor

| Setting                 | Default              | What it changes                                                                                    |
| ----------------------- | -------------------- | -------------------------------------------------------------------------------------------------- |
| **Default editor mode** | Full editor in a tab | Sets which editor **Edit ink**, **Create new ink**, the ribbon, and the folder's **New ink** open. |
| **Editor buttons**      | Icons only           | Shows **Icons only**, **Icons and text**, or **Text only**. Some header buttons always use icons.  |
| **Brush size**          | 11 drawing pixels    | Sets the starting width for Draw, Erase, and shapes.                                               |
| **Shared brush size**   | On                   | Uses one brush width for Draw, Erase, and shapes.                                                  |

**Default editor mode** also offers **Quick editor in a dialog**. Other entry
points keep their [chosen editor](./edit.md#open-the-editor); creating an ink to
insert always uses the quick editor. An already-open ink stays in its editor.

Button and brush settings apply from the next editor. **Next** carries the
current brush width to the following drawing. A change to **Shared brush size**
applies there too. Switching it off starts the tools at their shared width.
Switching it on starts them at the width last used.

## Grid and guides

| Setting                         | Default | What it changes                                             |
| ------------------------------- | ------- | ----------------------------------------------------------- |
| **Grid size**                   | 5 cells | Sets how many cells span the font's x-height, from 2 to 10. |
| **Show guides in a new editor** | On      | Shows the chosen font lines when an editor opens.           |
| **Ascender line**               | On      | Shows the font's upper extent in purple.                    |
| **Cap height line**             | On      | Shows the top of a capital H in blue.                       |
| **x-height line**               | On      | Shows the top of a lowercase x in green.                    |
| **Baseline**                    | On      | Shows where letters sit, as a solid orange line.            |
| **Descender line**              | On      | Shows the font's lower extent in pink.                      |

### Grid size

The line choices and grid size apply on the next redraw. **Next** keeps the
current visibility of the guides. Grid geometry and snapping rules are in
[Grid and guides](./controls.md#grid-and-guides).
