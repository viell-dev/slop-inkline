# Settings

Open **Settings → Inkline** to change these choices. A note at the top links to
this guide, and the settings are grouped under **General**, **Appearance**,
**Editor**, and **Grid and guides**, in this order:

| Setting                     | Default              | What it changes                                                                                                             |
| --------------------------- | -------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Insert trigger              | `;;`                 | These characters and a few letters of a name, reading, or translation list inks to insert.                                  |
| Ink folder                  | Empty                | The folder in the vault for new inks. Empty puts them where new attachments go.                                             |
| Ink size                    | 100%                 | Height relative to the usual line height, from 50% to 400%, in steps of 5%.                                                 |
| Text color                  | On                   | Symbols take the surrounding text color. Turn this off to show their stored gray pixels.                                    |
| Default editor mode         | Full editor in a tab | Where an ink opens from its menu, the library, **Edit ink**, or **Create new ink**: a tab, or the quick editor in a dialog. |
| Editor buttons              | Icons only           | What the editor's buttons show: icons and text, icons only, or text only.                                                   |
| Brush size                  | 11 drawing pixels    | The width every tool's brush starts with in a new editor.                                                                   |
| Shared brush size           | On                   | Draw, Erase, and the shapes share one brush size. Off, each tool keeps its own.                                             |
| Grid size                   | 5 cells              | How many of the grid's cells span the font's x-height, from 2 to 10.                                                        |
| Show guides in a new editor | On, with every line  | Whether an editor starts with the guides shown, and which font lines they show.                                             |

Settings are kept in the vault's Inkline plugin data and survive reloading
Obsidian. Unreadable or invalid preferences use defaults. If a write fails, a
notice says the change applies for the session; the next successful change
stores the current choices together.

Obsidian keeps these settings in `data.json`, in Inkline's folder,
`.obsidian/plugins/inkline/`, or `plugins/inkline/` in the vault's own
configuration directory if it uses another. When you update Inkline by hand,
replace only the plugin's three files there, as [Update](./install.md#update)
says: replacing the whole folder puts every setting back to its default.

## General

### Insert trigger

The trigger changes at once. It has one to eight characters, no whitespace or
`[`, `]`, or `|`, and at least one character that is not a letter or digit. An
invalid trigger is refused, keeping the last valid one. Choose another if you
type `;;` for something else.

### Ink folder

New inks go where Obsidian puts a note's new attachments, as **Settings → Files
and links → Default location for new attachments** says, unless **Ink folder**
names a folder in the vault from its top, such as `Symbols` or `Conlang/Signs`.
Empty, or just `/`, follows Obsidian. Inkline makes the folder, and any folder
it is in, when it saves the first ink there; a folder there already whose name
differs only in letter case is used instead. Inks already in the vault stay
where they are.

The folder is stored as you type. Text that cannot name a folder in the vault
isn't stored, and the box says why: `.` or `..`, a name starting with a dot,
which hides it from Obsidian, or characters a file name cannot hold. If a file
stands where the folder would be, the save stops with a message and the drawing
stays open.

## Appearance

**Ink size** and **Text color** apply at once to inks in open notes, including
Reading view, Live Preview, and popout windows. At 100%, inks are 1.5 times the
text's size, the usual line height. A size written in an embed, as in
`![[tower.ink.png|24]]`, stays as written. These settings change how inks show,
leaving the PNG files and their strokes as they are. The lists of inks, such as
the insert trigger's and the library, show each ink at the size the note's text
and Ink size give it, as
[Insert a symbol you have](./notes.md#insert-a-symbol-you-have) says.

A larger Ink size, such as 150% or 200%, shows finer detail. At 100%, a brush 6
drawing pixels wide shows gray and strokes under about 8 of the drawing's pixels
apart can run together; at 200%, 6 shows mostly as dark as the text and strokes
4 apart stay apart, as [Drawing](./drawing.md#draw-and-erase) says.

## Editor

**Default editor mode** chooses where **Edit ink** opens an ink, from its menu,
the library, or the command, and where **Create new ink** opens a new one:
**Full editor in a tab**, as by default, a tab of its own that can sit beside
your notes, or **Quick editor in a dialog**, over the note. The commands that
name an editor use that one instead. The ways that start at a place in a note
always use the quick editor, which can put the ink there: double-clicking an ink
in a note, **Create and insert ink**, and drawing a new ink from the insert
trigger. A click on an ink in the file explorer, Ctrl/Cmd+double-click on one in
a note, and **Edit ink in full editor**, which an ink's menu offers when this
chooses the quick editor, always use the full editor.
[Drawing](./drawing.md#the-full-editor-and-the-quick-editor) explains the two.

**Editor buttons** chooses what the editor's buttons show when an editor opens:
**Icons only**, an icon from Obsidian's own set for each button, as by default,
which leaves the most room to draw and puts the general controls on one line;
**Icons and text**, the icon beside each button's name; or **Text only**. With
names, the view's buttons take a line of their own below the others. The brush
size keeps its number, the row that **Make ink** opens keeps its words, and
**Help**, beside the quick editor's close button, shows only its icon, under
every choice. Each button's tooltip still gives its name, and its shortcut where
it has one, and screen readers read the same names. Icons and text was the
default through 1.3.0. Inkline stores every setting whenever you change one, so
in a vault where any setting was changed in one of those versions, the buttons
keep showing icons and text until you choose again.

**Brush size** sets every tool's brush when an editor opens: Draw's, Erase's,
and the shapes'. It is a width in the drawing's pixels, from the same 13 widths
as the editor's Size field. Every ink is 192 drawing pixels tall, so at Ink size
100% in 16-pixel text, 8 drawing pixels show as one pixel of the screen.
**Next** keeps the sizes chosen. Versions before the numbered scale chose one of
four sizes, S, M, L, and XL, and M was the default. Updating from one that saved
its settings starts the brush at that size's width, 6, 12, 18, or 24, so M stays
12; those versions save every setting when any one changes, so an M that was
never chosen stays 12 too. Updating from one that never saved them starts at 11.
Going back to an earlier version finds the size chosen there, as this version
leaves it as it was.

**Shared brush size**, on by default, keeps one brush size for Draw, Erase, and
the shapes: a size chosen in one tool is the size in all of them. Turn it off
for each tool to keep a size of its own, such as a thin Draw and a wide Erase. A
shape keeps its one size whether it adds ink or takes it away. An editor follows
the setting as it was when the editor opened, so a change applies from the next
editor, including the one **Next** opens. Turned off, each tool there starts
from the size they shared; turned back on, every tool takes the size of the tool
you used last. The sizes last until the editor closes, including through
**Next**, and are not saved in inks or drafts. Versions before 1.3.1 kept one
size for drawing and another for erasing, and do not have this setting: going
back to one and changing a setting there drops it, so it is on again after
updating.

## Grid and guides

### Grid size

**Grid size** sets how many cells of the editor's grid span the x-height of your
note's font, the height of a lowercase x: more cells make a finer grid. The
grid's rows also pass through each font line turned on below it, whether the
guides are shown or not, and divide the space between two lines evenly;
[Drawing](./drawing.md#straight-lines-and-the-grid) explains the grid. Both
apply the next time the drawing area redraws. With the ascender, cap height, and
descender turned off, the rows are as far apart as the columns, for a script
built on an even lattice.

While **Zoom** is on, the grid has twice as many cells each way as **Grid size**
says, so 5 cells across the x-height become 10. The setting keeps its range of 2
to 10.

### Guides

**Show guides in a new editor** applies when an editor opens, and **Next** keeps
the current visibility; G still shows or hides the guides there. One toggle for
each font line, ascender, cap height, x-height, baseline and descender, chooses
whether the guides include it, and applies the next time the drawing area
redraws.
