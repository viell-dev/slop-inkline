# Keyboard and accessibility

## Commands

Inkline's commands are in Obsidian's command palette. None has a hotkey of its
own; give one any of them under **Settings → Hotkeys**.

| Command                                     | What it does                                                                         |
| ------------------------------------------- | ------------------------------------------------------------------------------------ |
| **Inkline: Create new ink**                 | Opens a new ink in the default editor and saves it without inserting it.             |
| **Inkline: Create new ink in full editor**  | Opens a new ink in a tab, whatever the default editor.                               |
| **Inkline: Create new ink in quick editor** | Opens a new ink in the quick editor, whatever the default editor.                    |
| **Inkline: Create and insert ink**          | Opens the quick editor to draw a symbol, then inserts the ink at the cursor on save. |
| **Inkline: Insert existing ink**            | Lists your inks and inserts the one chosen at the cursor.                            |
| **Inkline: Edit ink**                       | Opens the ink whose embed the cursor is on, in the default editor.                   |
| **Inkline: Edit ink in full editor**        | Opens the ink whose embed the cursor is on, in a tab.                                |
| **Inkline: Edit ink in quick editor**       | Opens the ink whose embed the cursor is on, in the quick editor.                     |
| **Inkline: Show ink library**               | Opens the Inks view in the right sidebar.                                            |
| **Inkline: Recover drafts**                 | Lists the unsaved drawings kept as drafts, to get back.                              |

The **Create new ink** commands are offered everywhere, with or without a note
open, and the ribbon's pencil button runs the first;
[Drawing](./drawing.md#create-an-ink-without-inserting-it) says where the ink is
saved. The insert commands are offered in a note in editing view, and the **Edit
ink** commands only with the cursor on a symbol's embed. In a note, the insert
trigger, `;;` by default, and a few letters of a symbol's name, or of a reading
or translation, list your symbols as you type; the arrow keys choose one, Enter
or Tab inserts it, and Esc closes the list. For a name no ink has, the list's
last row opens the editor to draw it, and its first save inserts it in place of
what you typed. Enter or Tab also chooses the highlighted ink in **Insert
existing ink** and **Copy from**.

In the library, Tab reaches the filter, the folder selector, each card's symbol,
**Uses**, and **Details** buttons, and the notes in an expanded list. Enter
activates a button or opens a note; Space also activates a button. Inserting
keeps the focus in the library for the next symbol.

**Details** opens a symbol's name, readings, and translations on its card, with
the name selected, and Tab moves on through the readings, translations,
**Save**, and **Cancel**. Enter in the name saves; in the readings or
translations it starts another value. Mod+Enter saves from any field, and Esc
cancels. Afterward focus returns to the symbol's Details button, or to the
filter if the symbol no longer shows.

The card's symbol and **Details** buttons stay above the fields, so Shift+Tab
from the name reaches **Details** and then the symbol; the card's **Uses** waits
with the other cards'. **Details** tells a screen reader that its fields are
open, and Enter, Space, or Esc on it closes them as **Cancel** does, with the
focus staying on it.

While one card's Details is open, Tab passes over the other cards' **Uses** and
**Details** buttons and **Show more**, which wait for it to close. A screen
reader names them as before, says that they are unavailable, and says to save or
cancel Details to use them. A click on one leaves the focus where it was.

**Show more** moves the focus to the first of the new cards, so that Tab goes on
from there.

## The editor's keys

Mod is Ctrl, or Cmd on macOS. Each button's tooltip shows its key, and **Help**
lists them all. The keys that would also type, the single keys, undo and redo,
and Clear, give way to a text field that has the focus, such as the name field;
the saving keys work anywhere in the editor.

Each tool has one letter, its name's where it can: **D**raw, **E**rase,
**P**ath, **T**race, and Ellipse's O. Move takes V and Polygon L, as many
drawing apps have them for moving and for straight lines. A switch that shares
its letter with another control takes Shift with it: Grid beside Guides, Flat
ends beside Fit, and Toggle erase beside Erase. Shift does nothing else to a
key; held while drawing, it keeps a line straight or an ellipse round. The keys
are the same in the quick editor and the full editor, and none is one of
Obsidian's own shortcuts, other than Mod+S, which saves in both, and Mod+Enter,
which in a note opens a link. The editor's keys are fixed: Obsidian's **Settings
→ Hotkeys** changes Inkline's commands, not them.

A letter works on any keyboard layout, by the key that types it on an English
one where the layout types another alphabet. On a layout that types −, +, or ?
only with Shift, hold Shift as for typing them; [ and ] work on layouts that
type them without another key.

The drawing area has focus as soon as the editor opens, so a shortcut works
immediately. The full editor's keys work while its tab is the active one, and
apply to that editor alone; with several open, each has its own drawing, Undo,
and keys. Select the name field to type a name; Enter returns to drawing. So
does **Keep drawing**, by its button or Esc, in the question that closing with
unsaved changes asks, even after Esc in a field.

| Key                          | Button       | What it does                                                  |
| ---------------------------- | ------------ | ------------------------------------------------------------- |
| V                            | Move         | Drag the whole drawing, or move it with Up and Down.          |
| D                            | Draw         | Add ink freehand.                                             |
| E                            | Erase        | Take ink away freehand.                                       |
| O                            | Ellipse      | Draw ellipses by dragging.                                    |
| L                            | Polygon      | Draw shapes by clicking their corners.                        |
| P                            | Path         | Draw curves by their points.                                  |
| T                            | Trace        | Trace over a picture, and move, scale, or make ink of it.     |
| Shift+E                      | Toggle erase | Make the shape chosen take ink away, or add it again.         |
| B                            | Toggle fill  | Fill the shape chosen: ellipses, closed polygons and paths.   |
| Enter                        | Finish path  | End a shape being placed, or finish a path.                   |
| Delete, or Backspace         |              | Take back the last corner or point of a shape being placed.   |
| -, or [                      |              | Make the brush a width thinner; in Trace, `-` scales instead. |
| +, or ]                      |              | Make the brush a width thicker; in Trace, `+` scales instead. |
| Mod+Z                        | Undo         | Undo the last change, or the last point placed.               |
| Mod+Shift+Z, or Mod+Y        | Redo         | Redo it.                                                      |
| Mod+Delete, or Mod+Backspace | Clear        | Clear the drawing; Undo brings it back.                       |
| C                            | Copy from    | Start a new ink from a copy of another.                       |
| G                            | Guides       | Show or hide the guides.                                      |
| Shift+G                      | Grid         | Show or hide the grid of dots.                                |
| S                            | Snap         | Place points on the grid while it shows, or freely.           |
| Shift+F                      | Flat ends    | End strokes that Snap put on the grid flat, or round.         |
| Z                            | Zoom         | Show the drawing up to twice as large, or as usual.           |
| F                            | Fit          | Center the drawing; out of Zoom, show a wide one whole.       |
| Shift, held while drawing    |              | Draw a straight line or a circle.                             |
| ArrowUp                      | Up           | Move the drawing up a pixel; with Snap, a grid cell.          |
| ArrowDown                    | Down         | Move it down the same way.                                    |
| M                            | Move picture | Move and scale the picture being traced, or stop.             |
| +                            | Scale up     | In Trace, make the picture a step larger.                     |
| -                            | Scale down   | In Trace, make the picture a step smaller.                    |
| I                            | Make ink     | Turn the picture being traced into ink.                       |
| Mod+Enter                    | Save         | Save, and close the quick editor.                             |
| Mod+S                        |              | Save and keep drawing.                                        |
| Mod+Shift+Enter              | Next         | Save, insert, and start the symbol that follows.              |
| ?                            | Help         | Open the quick reference.                                     |
| Esc                          |              | Drop a shape, or else close the quick editor.                 |

Shift held while drawing keeps what you drag straight or regular, with the grid
on or off: a straight line with Draw and Erase, and a circle with Ellipse. It
does nothing to a polygon's corners, a path's points, or the drawing moved with
**Move**. **Snap** puts what you place on the grid instead: a stroke's start and
end, an ellipse's or a polygon's corners, and a path's points and handles' ends;
and it moves the drawing by whole grid cells, dragged with Move or with Up and
Down. It needs the grid shown, and hiding the grid pauses it.
[Drawing](./drawing.md#straight-lines-and-the-grid) says what each does at each
moment. Esc before you let go of a drag with Move puts the drawing back where it
was.

Closing the quick editor with unsaved changes asks first; the full editor's tab
closes as other tabs do, keeping them as a draft. While **Move picture** is on,
the arrow keys move the picture, with Shift by one column of the grid, and while
**Trace** is chosen, + and − scale it. Otherwise, the up and down arrow keys
move the drawing, whichever tool is chosen, and while **Zoom** is on, the left
and right arrow keys, and the wheel, move along it. Tab goes from the name field
to the button that shows the readings and translations; Enter or Space on it
opens their fields and moves there, where Enter starts another value. A second
press closes them and returns to the drawing.

A polygon or a path being placed, or a path waiting for **Finish path**, is an
unsaved change too, so the close button and a click outside leave it as it is
and ask. Undo brings back one that Esc dropped, until you draw or change
anything else.

In Trace, the + and − keys scale the picture about its middle by about a
twentieth a press, as a notch of the wheel does.

Copy from and Next are only in the editor for a new ink. With no shape being
placed, Delete and Backspace say how to clear the drawing. The brush size is a
field in the settings row, which takes a typed width, with a list and a slider
beside it. Enter, or Tab out of the field, chooses the nearest width to what it
holds, and Esc puts the width back; while it has the focus, the editor's keys
type in it. The down arrow key in the field opens the list, which the arrow
keys, Home, End, and Enter work, and Esc closes. Make ink's threshold is a
slider too, which, like the size's, its arrow keys change; **Light ink**,
**Apply**, and **Cancel** are buttons, as are **Choose picture…**, which opens
the system's file dialog, and **Remove picture**, which have no key of their
own: Tab reaches them, and Enter or Space presses them. M and I choose Trace
when there is a picture.

**Zoom** also shows the grid with twice as many cells each way, so while it is
on, Shift with an arrow key moves the picture by a column of that finer grid.

The **Help** button opens a quick reference with shortcuts. Esc closes Help and
returns focus to the drawing area.

## Accessibility

- Every control has a label which screen readers read, whether its button shows
  an icon, a name, or both, and each button's tooltip also gives its shortcut.
  The tool column's buttons say which tool is chosen; Toggle erase, Toggle fill,
  Guides, Grid, Snap, Flat ends, Zoom, Move picture, Make ink, and Light ink say
  whether they are on. The settings row is a group named for the tool chosen,
  and Make ink's row is named too. The brush size's field and slider say the
  width in drawing pixels, and the button beside the field says whether its list
  is open.
- The drawing area keeps its accessible name without a hover tooltip.
- The library's list of symbols and its Details form keep their names for screen
  readers without showing a tooltip where the pointer rests.
- The fields for readings and translations have labels, and say when a list
  cannot be saved. Each value in a list shows in its own direction, so
  right-to-left text reads as it should beside other text.
- In a right-to-left interface, as Obsidian's in Hebrew, Inkline's screens are
  mirrored with Obsidian's, and its English, which it does not translate, keeps
  its full stops and ellipses where English puts them, in the editor and its
  Help, the library, the settings, its tooltips, and its notices.
- The editor's status line, such as "Saving…", "Saved", or "Not saved" and why,
  is announced as it changes. It speaks only for the last thing you did: a key
  or button with nothing to say, such as a tool's, empties it without a word,
  rather than leave an earlier message to read as its result, and the buttons
  that turn something on or off say so themselves. The hint beside it, which
  says what Move or Trace is for, is not announced, and shows only while the
  status line is empty.
- The editor puts the focus on the drawing area when it opens, and drawing puts
  it back there, so that its keys work again after typing elsewhere.
- Hovering a symbol in a note shows its name, which screen readers read as the
  image's name.
- Drawing itself needs a pointer, such as a mouse or a trackpad. Make ink turns
  a pasted picture into a symbol without drawing, with the keyboard moving and
  scaling the picture.
