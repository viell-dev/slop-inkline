# Drawing in the editor

![The editor tracing a sign from a synthetic inscription, with font guides, the tool column, and Make ink in Trace's row.](./screenshots/tracing.png)

The editor opens in a tab of its own, as the full editor, or over the note, as
the quick editor, as [the next section](#the-full-editor-and-the-quick-editor)
says. Both have the same parts, from the top:

- the **Ink name** field, which holds the ink's name, and, beside it, its
  [readings and translations](#readings-and-translations), then **Help**, and in
  the quick editor its close button, which show only their icons;
- the **general controls**: Undo, Redo, Clear, and Copy from; Guides, Grid,
  Snap, Flat ends, Zoom, and Fit; and Save and Next at the end. The editor's
  other buttons show an icon, a name, or both, as **Editor buttons** in the
  [settings](./settings.md) chooses, with each one's name and shortcut in its
  tooltip;
- the **settings row** of the tool chosen, which starts with the tool's name and
  holds its own settings, such as the brush size, and below it, while
  [Make ink](#make-ink-of-a-picture) is open, Make ink's row;
- the **tool column**, at the start of the drawing area, with Move, Draw, Erase,
  Ellipse, Polygon, Path, and Trace, one chosen at a time;
- the **drawing area**, one line of text tall, with its guides;
- a **line of text** that shows the symbol beside text as you draw, at its real
  size at any **Ink size** in the [settings](./settings.md);
- a **status line**, which says what the editor did last, such as "Saved".
  Whatever you do next replaces it, so it is empty after something with nothing
  to say, such as a tool's button, rather than keep an earlier message. Through
  actions with nothing of their own to say, "Saving…" stays until the save ends,
  and "Draft not kept" until a draft is kept again; one that says something
  replaces them. While it is empty, a quieter hint says what Move or Trace is
  for, when one of them is chosen. While you hold the pointer down on the
  drawing area, the line of text, the status line, a save's waiting message
  below it, and the settings row and Make ink's row above it keep their height,
  so that a message that empties or grows there does not move the drawing under
  the pointer; one that needs more room shows whole once you let go. A message
  that empties leaves its room until the drawing area next changes size or you
  zoom or fit the drawing, so that letting go does not move the drawing either.

On macOS, press Cmd where the shortcuts below say Ctrl, as the editor's tooltips
and Help show it. Single-key shortcuts and undo give way to a text field that
has the focus, such as the name field, so that typing a name never switches
tools; press Enter in the field to go back to drawing.
[Keyboard and accessibility](./keyboard.md) lists every key.

## The full editor and the quick editor

The **full editor** is a tab, like a note's. It sizes the drawing to its pane,
and it can sit in a split beside the notes you are working from, or in a popout
window; several can be open at once, one for each ink. Its keys work while its
tab is the active one, and leave the other tabs' keys alone. It only saves:
**Save** keeps it open, and it never inserts the ink in a note. To put the ink
in a note, use the insert trigger, **Insert existing ink**, or the library.

The **quick editor** opens over the note and closes when you save. It is the one
that inserts: **Inkline: Create and insert ink** and a new ink from the insert
trigger open it, and its first save puts the ink at the cursor; **Next** saves
and opens another after it. A [double-click on an ink](./notes.md#edit-a-symbol)
in a note opens it there too, to change it without leaving the note.

Both editors fit the drawing area to the room they have. It is as wide as the
editor and as tall as one ink, 192 pixels, so a wider editor shows more of the
drawing to each side. In one less than three times as wide as that, the drawing
is smaller. Where that would be taller than the window or pane leaves room for,
it is as tall as that allows, so that the controls and the whole drawing area
show without scrolling, in a short window or in a split stacked top and bottom.
The controls keep their size. Only a window or pane too short for the controls
themselves scrolls the editor. With Obsidian's default theme and font size, and
**Readings and translations** closed, that is below about 410 pixels of room in
the full editor's tab, or a window about 470 pixels tall for the quick editor;
the drawing area is then about 170 pixels tall.

**Edit ink**, from an ink's menu, the library, or the command, opens the editor
that **Default editor mode** in the [settings](./settings.md#editor) chooses:
the full editor, unless you choose the quick one. A click on an ink in the file
explorer, Ctrl/Cmd+double-click on one in a note, and **Edit ink in full
editor** in its menu open the full editor whatever the setting, as
[Edit a symbol](./notes.md#edit-a-symbol) describes. **Edit ink in full editor**
and **Edit ink in quick editor** in the command palette open the ink at the
cursor in the editor they name, whatever the setting. An ink that is open
already, in either editor, comes forward instead, as you left it, with its Undo
history.

A tab closes without asking, as other tabs do, so the full editor keeps unsaved
changes as a draft when its tab closes; Esc does not close it. Opening the ink
again offers them back, and **Recover drafts** lists them, as
[Saving and recovery](./recovery.md#closing-with-unsaved-changes) says. When
Obsidian starts again, each full editor that was open opens again with the
drawing as you left it, unsaved changes included, or asks first if the ink's
drawing changed meanwhile. One whose ink is gone or no longer opens closes, and
a notice says why. [Known limits](./limits.md#the-full-editor) lists the rest.

### Create an ink without inserting it

**Inkline: Create new ink** opens a new ink in the editor that **Default editor
mode** chooses, to draw symbols ahead of time, such as a whole alphabet, before
any note uses them. The pencil button in Obsidian's ribbon, **Create new ink**,
does the same. **Create new ink in full editor** and **Create new ink in quick
editor** open the editor they name instead. Each is offered with or without a
note open, and none inserts the ink anywhere: the first save creates its file,
says in a notice which folder it went in, and the editor goes on as that ink's,
as **Edit ink** would open it. The full editor's tab takes the ink's name, and
the quick editor has no **Next**.

To create one in a particular folder, right-click the folder in the file
explorer and choose **New ink**, beside **New note** and **New canvas**. It
opens a new ink in the editor **Default editor mode** chooses, saved in that
folder whatever the **Ink folder** setting says.

The pencil goes last in the ribbon, under Obsidian's own buttons, in a vault
that has not had it yet. Drag it to move it among the other buttons; Obsidian
keeps the place you choose. To hide it, right-click an empty part of the ribbon
and choose **Create new ink**, which clears its check mark; choose it again to
show it. The command works with the button hidden too.

A new ink is named as any other is, by the name you give it or the next free
number. Unless it came from a folder's **New ink**, it is saved in the **Ink
folder** from the [settings](./settings.md), when one is set. Otherwise it goes
where Obsidian puts a new attachment of the file that was active when the editor
opened, under **Default location for new attachments** in Obsidian's **Files and
links** settings, and with no file active, where an attachment of a note in the
vault's top folder would go.

Closing the full editor's tab before the first save keeps the drawing as a
draft, as for any ink. **Recover drafts** lists it under the note that was
active, or as started in no note, and the next new ink started from the same
place, by these commands or by **Create and insert ink** there, offers it back.

## Draw and erase

**Draw** (D) adds ink freehand; **Erase** (E) takes it away. Draw with a mouse
or a trackpad: every stroke is as wide as the brush. Only the main button draws,
and only one pointer at a time. A drawing tablet's pen or a touchscreen draws as
a mouse does, without pressure; Inkline does not support them otherwise.

They are two of the tools in the tool column, of which one is chosen at a time:
[Move](#move-the-drawing), which drags the whole drawing and holds its arrows;
Draw and Erase; the shapes, [Ellipse](#ellipses-and-circles),
[Polygon](#polygons), and [Path](#paths); and [Trace](#trace-over-a-picture),
for a picture to trace over. Each has a key, which its tooltip shows and
[Keyboard and accessibility](./keyboard.md#the-editor-s-keys) lists. The
settings row above the drawing area starts with the name of the tool chosen and
holds its own settings. A press on the drawing area with Move or Trace chosen
draws nothing.

The **brush size** is the brush's width in the drawing's pixels, which scale
with the text: the drawing has 128 of them to the font size, an em. It is in the
settings row's **Size** field, which takes one of 13 widths: 6, 8, 9, 10, 11,
12, 13, 14, 15, 16, 18, 21, and 24. Type a width in the field and press Enter,
or leave the field, and the brush takes the nearest width, the larger of two as
near, so 17 gives 18; text that is not a number, or Esc, puts the width back.
The button beside the field, or the down arrow key in it, opens the list of
widths, and the slider beside them steps along them one at a time. The keys −
and + step the brush a width thinner or thicker, as [ and ] do too on a keyboard
that types them without another key; in Trace, − and + scale the picture
instead. While the field has the focus, the editor's keys type in it instead.
Draw, Erase, and the shapes share one size, so a size chosen in one tool is the
size in all of them. With **Shared brush size** off in the
[settings](./settings.md), each tool keeps its own size, and a shape keeps its
one size whether it adds ink or takes it away.

The widths are one pixel apart from 8 to 16, where a stroke is about as thick as
the letters of regular text, so that a stroke can be a little thinner or thicker
than they are. 11, the starting width, and 12, the old M, draw about as thick as
regular text, 18 near bold text, and 24 heavier still; 6 is about half as thick
as regular text, for fine detail. Fonts and themes differ, so the match is close
rather than exact: in the light theme, a stroke looks a little heavier beside
text than in the dark theme.

A symbol shows in a note far smaller than in the drawing area: in 16-pixel text
at Ink size 100%, a pixel of the screen is 8 of the drawing's. So 12 shows a
pixel and a half wide, and 6 three quarters of a pixel, as a grey line rather
than one as dark as the text. Two strokes show apart there only with about 4 to
8 of the drawing's pixels between them, half a pixel of the screen to a pixel;
closer, they run together into one band. A larger **Ink size** in the
[settings](./settings.md) shows finer detail: at 200%, 6 shows mostly as dark as
the text, and strokes 4 apart stay apart. The line of text under the drawing
area shows the symbol at the size notes show it, so look there for strokes that
run together.

A brush's width is fixed in the drawing's pixels, so it is a heavier part of a
small symbol than of a tall one. In a symbol as tall as a capital letter, from
the baseline to the cap height, 6 is about a fifteenth of its height, 12 an
eighth, 18 a fifth, and 24 a quarter; in one that fills the line, from the
descender to the ascender, each is about half that. For a script of fine lines,
draw the symbols large, and show them large. For parts broader than 24, draw a
[filled shape](#filled-shapes), which can be any width. Drawing a symbol larger
widens the gaps between its parts too, which can then
[read as separate symbols](#guides-view-and-width).

A circle shows the brush's diameter, scaled with the drawing area. The sizes
stay as chosen while the editor is open and through **Next**. A separately
opened editor starts every tool at the **Brush size** of the settings.

Erase takes away exactly what its circle passes over, and what it has taken
stays taken as you go on, so the edge it leaves along a curve stays where it is,
except in a stroke that starts with **Flat ends** and **Snap** both on, as
[Known limits](./limits.md#in-general) says. A straight part that Shift draws
follows the pointer until you let go of Shift, as with Draw.

The brush circle and centre dot change between black and white to contrast with
the drawing underneath, including tracing pictures. The thin outline keeps its
shape and thickness as you move across light and dark areas. It changes size
with the brush, drawing area, zoom and display scaling. Moving a tracing picture
uses the grab cursor. Neither the circle nor dot is part of the preview or saved
symbol. If the host cannot draw the indicator or read its background, a
crosshair remains visible instead.

## Undo, redo, and clear

**Undo** (Ctrl+Z) and **Redo** (Ctrl+Shift+Z, or Ctrl+Y) step through every
stroke, clearing, copy, and ink made from a picture. **Clear** (Ctrl+Delete, or
Ctrl+Backspace) takes away the whole drawing, and Undo brings it back. A polygon
or a path you are placing goes with it, as does a path waiting to be made ink,
and one Undo brings back both: the drawing, and the polygon or path as it was.

## Ellipses and circles

**Ellipse** (O) makes dragging draw an ellipse instead of following the pointer:
drag from one corner of the box it fills to the other, and it is drawn as you
go. Hold Shift for a circle, as wide as the box's longer side. It adds ink at
Draw's brush size, or, with **Toggle erase** (Shift+E) on in its settings row,
takes ink away at Erase's, as a ring. A shape that takes ink away is tinted red
until it is done, as it would show nothing where there is no ink to take away.
Choose **Draw** or **Erase** to draw freehand. **Next** keeps Ellipse chosen; an
editor opened afresh starts with Draw.

With [Snap](#straight-lines-and-the-grid) on, both corners of the box go on the
grid: the first as you press, and the second, which follows the dots as you
drag, as you let go. An ellipse with both corners on the grid has the middle of
its line on the grid's lines at its top, bottom, and sides. Shift still makes a
circle, as wide as the longer side of the box between those corners, so its
other corner can miss the dots where the cells aren't square. Cells between two
lines of the font need not be: their rows divide the space between the lines
evenly, so they can be a little taller or shorter than the columns are wide.

For a half circle, draw the circle, then erase the half you don't want with
Erase's strokes that end on the row across its middle: with the grid, **Snap**,
and **Flat ends** on, bring them up or down to that row, and their ends stop
flush with it.

An unfilled ellipse whose box is no more than one and a half times the brush's
width across has no hole, as the brush covers it all; up to about twice the
width across, its hole comes out a little smaller than the box less the brush.
Draw a small ring with a thinner brush.

## Polygons

**Polygon** (L) draws a shape with straight sides and sharp corners, such as a
triangle, a rectangle, or a lightning bolt. Click where each corner goes; the
next side follows the pointer from the last corner. Click the first corner again
to close the shape, or click the last corner again, as a double-click does, or
press Enter, to leave it open. Undo (Ctrl+Z), or Delete or Backspace, takes back
the last corner, and Esc drops the shape, as does Clear, with the rest of the
drawing. Undo brings back a shape that Esc dropped, until you draw or change
anything else, and one that Clear dropped, with the rest of the drawing in the
same Undo, and chooses Polygon again if another tool was chosen meanwhile. In
the quick editor, the close button, or a click outside the editor, leaves the
shape as it is and asks whether to save, as for any unsaved change; saving makes
it ink with the corners it has. A press dragged before its release puts the
corner where it is released. The shape adds ink, or with **Toggle erase** on
takes it away, at that brush's size; turning Toggle erase on or off, or choosing
a size, while placing it changes the whole shape, and choosing another tool ends
it with the corners it has. Choose **Draw** or **Erase** to draw freehand;
**Next** keeps Polygon chosen.

Its corners are sharp on the outer side. A very sharp corner, under about 29°,
has its point cut off square twice the stroke's width past the corner, so that
it never reaches far beyond. An open shape's ends are square, half the stroke's
width past its end corners, so that two open shapes meeting at a right angle
make a sharp corner. At any other angle their square ends stick out past the
corner, or stop short of its point: draw such a corner as one polygon through
it. Two straight strokes of Draw meet without notches at any angle, but round
the corner off.

With **Snap** on, each corner goes on the grid as you click it. Turning Snap on
or off while you place a shape decides for the corners still to come, so one
shape can have some corners on the grid and some off it. The next side shows
where a click would put the corner. A shape's ends aren't cut flat on the grid:
an open shape keeps its square ends, past the line they lie on, and **Up** and
**Down** can then sit it on the line.

A click within the brush's circle of the first or last corner counts as that
corner, or within 4 of the drawing's pixels for a smaller brush, with Snap on or
off. So does a click that Snap puts on such a corner, if Snap put it on the
grid. No side can therefore be as short as half the brush's width, or 4 of the
drawing's pixels with S, unless Snap puts both its corners on the grid: a click
with Snap on then counts as such a corner only where it snaps to it, so a side
can be one grid cell long. For a shape with short sides, choose a thinner brush,
or place its corners on the grid with Snap.

## Paths

**Path** (P) places a curve by its points, for curves that are hard to draw
steadily with a mouse, such as a quarter circle, an arc, or an S. The path adds
ink along the curve as Draw would, or with **Toggle erase** on takes it away as
Erase would, at that brush's size, with round ends.

- Click where a point goes for a corner, where the curve can turn sharply.
  Between two corners the path is straight.
- Press and drag for a smooth point, which the curve passes through without a
  turn. A handle follows the pointer from the point, and the curve leaves the
  point towards it; its mirror image on the other side is the way the curve
  comes in. The longer the handle, the further the curve keeps to its direction,
  so drag the way the curve should go on.
- The next curve follows the pointer from the last point, as a click there would
  place it.
- While you place the path, drag a point to move it with its handles, or a
  handle's end to turn and lengthen the handle with its mirror. A handle dragged
  back onto its point leaves a corner. The points show as squares and the
  handles' ends as dots, in the theme's accent colour, and the one a press would
  take hold of is filled, or larger. A press on a square or a dot takes hold of
  it; on the first or the last point, so does one within the brush's circle, or
  within 4 of the drawing's pixels for a smaller brush, as for a polygon's first
  and last corners. Where points lie on one another, the first point comes
  first, then the last. A click on a point or a handle's end without a drag
  places a point there, except on the first point or the last.
- Click the first point to close the path, once it has two, or the last point,
  as a double-click does, or press Enter, to leave it open. The path is not ink
  yet: it waits for you to adjust it, and the status line says how to finish it.
  No curve follows the pointer any more, and you can drag its points and
  handles' ends as while you placed it, a closed path's too. A click places
  nothing and ends nothing, and a press away from every point and handle's end
  draws nothing, so nothing else is drawn until the path is ink.
- **Finish path** (Enter) applies the path to the drawing. Press Enter again, or
  the button, once the path has ended or closed. The button also makes a path
  ink while you still place it, with the points it has, leaving it open.
- Undo (Ctrl+Z), or Delete or Backspace, takes back the last point placed or the
  last drag, then the ending or closing, back to placing the path, and the path
  with its first point. Esc drops the path, before it is ink, and Undo brings it
  back as it was, waiting or not, until you draw or change anything else; Clear
  drops it with the rest of the drawing, and one Undo brings back both. In the
  quick editor, the close button, or a click outside the editor, leaves it as it
  is and asks whether to save, as for any unsaved change: **Save** makes it ink
  as it is, and **Keep drawing** goes back to it, with the status line saying
  how to finish it or drop it. Turning Toggle erase on or off, or choosing a
  brush size, meanwhile changes the whole path; choosing another tool, Save, or
  **Next** makes it ink with the points it has, open, or closed if you closed
  it. Undo that brings a path back chooses Path again.
- Until it is ink, the draft that the editor keeps in case of a crash holds the
  path as the ink it would become, as adjusted so far, so closing Obsidian or a
  crash doesn't lose it: restoring the draft brings it back as ink, as
  [Saving and recovery](./recovery.md#drafts-after-a-crash) describes.

Once it is ink, a path is like any other stroke: one Undo takes all of it back,
Erase takes away from it, and its points and handles can't be moved again. It is
saved as ordinary strokes along the curve, one for each part between two
corners, which meet at a corner with their round ends, as the brush would leave
it. So an ink with paths opens and looks the same in earlier versions of
Inkline. Choose **Draw** or **Erase** to draw freehand; **Next** keeps Path
chosen.

With **Snap** on, a point or a handle's end goes on the grid as you place it: a
point as you press, a handle's end, or a point you move, as you let go. With
**Flat ends** on, the path's ends that Snap put on a row stop flush with it, as
a freehand stroke's do, and a closed path has no ends to cut. With **Toggle
fill** on, a path closed on its first point is filled, as a closed polygon is.

## Filled shapes

**Toggle fill** (Shift+B), in the settings row of Ellipse, Polygon, and Path, is
a switch for the shapes that tool draws next, not a tool to click a shape with:
it never fills what is already drawn, and each shape keeps its own. While it is
on, they draw solid shapes such as ● ▲ ■ ◆: an ellipse, a polygon closed on its
first corner, and a path closed on its first point. A filled shape is the shape
as **Toggle fill** off draws it, its line at the brush size, with everything
inside the line filled too, so a filled and an unfilled shape drawn across the
same corners, or the same box, have the same outer edge. A filled triangle drawn
on the grid reaches half the brush's width past the line its base lies on, as an
unfilled one does, and **Up** and **Down** can sit it on the line. To keep a
filled shape close to the grid's lines, choose 6 before you draw it: it then
reaches 3 of the drawing's pixels past its sides, under half a pixel of the
screen in a note at the default size. While you drag an ellipse, or point at a
polygon's first corner, the editor shows the shape exactly as letting go, or the
click, leaves it, and one Undo takes back the whole shape. An open polygon and a
freehand stroke are not filled. With Toggle erase on, a filled shape takes away
its whole area, as far as its line would reach, for a hole of its shape that
reaches half the brush's width past its sides: place its corners that much
inside the hole you want, or choose S. Draw and Erase have no Toggle fill, and
its key then says so. Turning it on or off while placing a polygon decides for
that shape, as it closes. **Next** keeps each shape's; an editor opened afresh
does not fill.

Before 1.0.1, a filled shape's edges ran through its corners, or round the box
dragged, without the brush's width around them. Symbols saved then keep their
look.

## Straight lines and the grid

Shift keeps what you drag to a straight line or a regular shape, with the grid
on or off:

- With Draw and Erase, it makes the stroke straight, from where it was when
  Shift went down. Pressed part way, it makes the stroke straight from where it
  has got to, and what you drew before stays where it is; let go part way, it
  leaves the straight part as it is, and the stroke follows the pointer again
  from there. Held all the way through, it draws a straight line from where you
  pressed to where you let go. A stroke with straight parts is saved as a stroke
  for each part, which meet with their round ends where a straight part starts
  or ends, so a corner between two straight parts is round outside and sharp
  inside, as the brush would leave it. One Undo still takes back the whole
  stroke, and a turn you draw freehand stays as you drew it.
- With Ellipse, it makes a circle.
- With Polygon and Path, whose sides are straight or follow their handles, it
  does nothing.

Shift makes no difference to Move or to Move picture: a drag goes both ways, and
their arrows go by a grid cell rather than a pixel with Snap on.

**Grid** (G) shows a grid of dots, for scripts built from straight strokes and
dots. The grid is a guide: you can keep it on to judge distances and still draw
freely. **Snap** (S), beside it, puts each point you place on the nearest dot,
for every tool:

- a stroke's start as you press, and its end as you let go. A tap stays a dot
  there, and a tap of Erase that takes away the area its circle covers leaves
  that circle there;
- the end of a straight part that Shift draws, which follows the dots, so that
  Shift and Snap together draw a straight line from one dot to another;
- an ellipse's corners, a polygon's corners, and a path's points and handles'
  ends;
- a drag with Move, and **Up** and **Down**, which go by whole grid cells.

Snap is a switch, off in a new editor, and **Next** keeps it. It needs the grid:
with the grid hidden, its button is unavailable and S says why, and hiding the
grid pauses Snap until you show it again. Turned on or off while you place
something, it changes where that goes, and what was placed before stays where it
is. The editor shows the change at once for an ellipse's corner, the end of a
straight part, a polygon's or a path's next point, a handle being dragged, an
eraser's area, and a drawing dragged with Move. A freehand stroke's end goes to
the grid as you let go.

The grid is laid out on your note's font, so that a stroke can start and end on
its lines. Its rows pass through the baseline and through each font line chosen
in the [settings](./settings.md), and the space between two neighbouring lines
is divided evenly into cells as near the size of the x-height's as fits. By
default 5 cells span the x-height; **Grid size** in the settings changes that,
from 2 to 10. Above the highest line and below the lowest, rows go on evenly to
the edges of the drawing area. Columns are as far apart as the x-height's rows,
so cells there are square, and cells between other lines are close to square. No
even grid could meet every line of every font. In a font such as Inter, at the
default grid size, the cap height then lies 7 cells above the baseline.

For a script built on an even lattice, such as signs made of square cells, or
lines that all keep one slope, turn off the ascender, cap height, and descender
lines under **Grid and guides** in the [settings](./settings.md). The rows then
run as far apart as the columns from the top of the drawing area to the bottom,
in Zoom too, through the baseline, and through the x-height if it stays on. The
guides then show only the lines left on.

**Flat ends** (F) stops a stroke's ends flush with a row of the grid, instead of
rounding past it, but only the ends that Snap put on the grid, and only along a
row. It is a switch, off in a new editor, and **Next** keeps it. The button is
available with the grid and Snap on, with Draw, Erase, and Path, whose ends it
cuts the same way.

An end that comes in at 45° or steeper stops flush with the row through it, as
the legs of an A come down to the baseline, judged over the last grid cell or
two brush widths of what you drew, whichever is longer, and leaving out the
jumps to the grid points. So a stroke drawn down to the baseline sits on it,
with nothing below to erase. One running more along the row than across it is
not cut, so a line drawn along the baseline stays whole with round ends.

An end that Snap did not place, as when you turn it off during a stroke, is not
on a grid line, and stays round. So does a dot, and a stroke that ends on the
grid point it started on, as a closed loop has no ends to cut. Erase's ends are
cut the same way in a stroke that starts with Flat ends and Snap both on, so
erasing up to a row leaves a straight edge there. One that starts otherwise
takes away exactly what its circle passes over, and its ends stay round,
whatever you turn on during the stroke. Shapes are never cut: an ellipse has no
ends, and a polygon keeps its square ones.

The grid keeps its place through saves. A symbol keeps its strokes exactly but
not its grid, so what you placed with Snap never moves; what can change is where
Snap puts your next point. On a symbol you open again, the grid lines up with
the ends Snap put on it, if the grid has the same rows as when you drew them.
The rare freehand end that lies exactly on a row counts as one of them, so with
very few placed ends it can pull the columns away from those. A symbol with none
lines up with the ends that share a place within a cell, and else with the start
of the first stroke. After a [move](#move-the-drawing) with Snap off, the ends
Snap placed before the move and those it placed after lie on different columns,
and the grid lines up with whichever there are more of.

**Snap** moves a picture to trace over by whole grid cells too, dragged with
**Move picture** or moved with its arrows, as it moves the drawing with
**Move**.

## Move the drawing

With **Move** (V) chosen, drag anywhere on the drawing area to move the whole
drawing with the pointer, every stroke and any ink made from a picture, in any
direction; the pointer shows a hand. It moves by whole pixels of the drawing, or
with **Snap** on by whole grid cells each way, in Zoom the finer grid's, as its
arrows move it; turning Snap on or off during the drag moves the drawing to
match. Holding Shift changes nothing. Press Esc before you let go to put the
drawing back where it was, and one Undo takes back a whole drag. A pen or a
finger drags as the mouse does. Dragging moves the ink, not the view: in Zoom,
the wheel and the scroll bar still move along the drawing, and so do the left
and right arrow keys with another tool chosen.

The grid's dots stay where they are as the drawing moves across. With **Snap**
on, the drawing moves by whole cells, so what Snap put on the grid stays on it,
and the next point Snap places lines up with it. With Snap off, the drawing
moves freely over the grid, by pixels, so what was on the grid may no longer be
on it, and the next point Snap places goes on the grid where it shows. The
grid's rows stay with the guides, as Up and Down move the drawing over them.

While some of the drawing shows in the drawing area, a save crops to what shows
there, wherever it is across, so a drawing dragged only left or right by whole
pixels saves just as it was. A grid cell is often not a whole number of pixels,
so a drag by cells with Snap on can also move the ink by part of a pixel in the
saved image, as Up and Down can move it up or down. With nothing in the area, as
when all of it is moved above or below, there is nothing to crop to: the image
is empty, and the strokes are saved where they are across.

**Up** (↑), **Down** (↓), **Left** (←), and **Right** (→), in the settings row
of **Move**, move the whole drawing by a pixel of the drawing, or with **Snap**
on and the grid shown by a grid cell's width, in Zoom the finer grid's, so that
a shape drawn against a line can sit on it. Their keys do the same, with Shift
or without: the up and down arrow keys whichever tool is chosen, and the left
and right ones while Move is chosen; with another tool, those move a zoomed view
along the drawing. The grid stays where it is, as with a drag. A save crops the
drawing across as above, so **Left** and **Right** move it in the drawing area
rather than in the saved ink, but for the part of a pixel that a grid cell can
add. They move every stroke and any ink made from a picture, and one Undo takes
back moves made in a row. Ink moved past an edge of the drawing area stays in
the drawing and can be moved back, but it isn't in the saved image while it is
above or below the area. While **Move picture** is on, the arrow keys move the
picture instead, and while **Make ink** is open they do nothing to the drawing.

## Guides, view, and width

**Guides** (Shift+G) shows or hides the lines at the text font's ascender, cap
height, x-height, baseline, and descender, measured from the font your vault's
text uses, and the edges the saved image will have. **Fit** (Shift+F) fits the
drawing in view; a symbol wider than the usual view opens whole.

**Zoom** (Z) shows the drawing up to twice as large, in a taller drawing area,
for fine detail; it grows no taller than leaves the editor's controls in view,
in its tab or over the note, and shows more of the drawing across instead. Zoom
has room to show it twice as large where there is room for one more area below
the first, and less in a shorter window or pane. The wheel, or the left and
right arrow keys with a tool other than **Move**, move along the drawing, unless
**Move picture** is on, when they scale and move the picture, and **Fit**
centres it while staying zoomed. **Next** keeps the zoom for the following
symbol. Zooming changes only the view: the symbol is the same size in notes, and
the brushes stay the same size against it. Pressed while you draw a stroke, a
shape, a polygon's corner, or a path's point or handle, Zoom waits until you let
go, so that what you draw ends where it shows; pressed twice meanwhile, it
leaves the view as it is. Fit pressed while you draw waits the same way. Moving
along with the wheel or the left and right arrow keys while you draw takes what
you draw with it, on to where the pointer is in the drawing as the view moves,
so a long stroke can go on past the edge of the view. If the window or the
editor changes size while you draw a stroke or a shape, or Obsidian's page zoom
changes (Ctrl+= and Ctrl+−), and that moves the drawing under the pointer, the
stroke or shape ends where it showed, and the rest of the drag draws nothing; a
polygon's corner or a path's point or handle being pressed then goes where you
let go, as ever. Opening or closing **Readings and translations** while you draw
counts as a change to the editor's size.

In a window or pane with no room for a taller drawing area, Zoom cannot show the
drawing larger: it shows it at about the same size, a little smaller to make
room for its scroll bar.

Zoom magnifies about the middle of the view, unless that would show none of the
drawing, or cut off part of a drawing that the zoomed view has room for, as with
a small symbol drawn at the left of a wide drawing area, well away from its
middle. Then the zoomed view has the drawing in its middle, as **Fit** puts it.
A polygon or a path still being placed counts as part of the drawing. A drawing
wider than the zoomed view can't be shown whole, so while part of it would be in
view, Zoom keeps the middle. Zooming out keeps the middle of the zoomed view.

While zoomed, a scroll bar below the drawing area shows where the view is
whenever the drawing reaches past it, or the view has moved off the drawing: its
thumb is the part in view. Drag the thumb to move along the drawing, or press
the track beside it to bring the thumb there; the wheel over the bar moves along
too. It goes as far as the symbol's edges and half an em past them, as Fit
leaves; the wheel and the arrow keys can move further. Its row below the drawing
area is kept for as long as Zoom is on, so that the bar coming or going while
you draw never moves the drawing. The bar is for the pointer: the left and right
arrow keys do the same from the keyboard, with a tool other than **Move**.

The grid, though, has twice as many cells each way while zoomed, so the default
5 cells across the x-height become 10, for placing fine detail. Every point of
the usual grid stays a point of the finer one, so a drawing started in either
view lines up in the other, and zooming out puts the usual grid back where it
was, however much you drew while zoomed. A polygon being placed keeps the grid
it started on until it ends, and a path until it is ink, and with **Snap** on,
the arrows move the drawing or a picture by a cell of the grid shown. **Grid
size** keeps its range of 2 to 10, and saved symbols are not affected. On a
symbol you open again, the usual grid follows the ends Snap placed, so after
placing them mostly on points of the finer grid alone it can lie half a cell
from where it was; the finer grid passes through them either way.

**Help** (?) opens a quick reference for drawing, tracing, and saving, with
shortcuts beside their actions and a link to the Inkline guide. Close Help or
press Esc to return to the drawing. The horizontal guides, top to bottom, are
the font's upper extent (ascender), the top of a capital such as H (cap height),
the top of a lowercase x (x-height), the solid baseline where letters sit, and
the font's lower extent (descender). Some fonts put guides at the same height or
outside the drawing area. The vertical dashed lines mark the saved image's
edges, including spacing.

Each font line has a colour of its own, from your theme: ascender purple, cap
height blue, x-height green, baseline orange, and descender pink; light themes
draw the green and orange darker, for contrast with the background. Inkline's
[settings](./settings.md) choose which lines show; **Guides** then shows or
hides those together. A CSS snippet can change a line's colour by setting
`--inkline-guide-ascender`, `--inkline-guide-cap-height`,
`--inkline-guide-x-height`, `--inkline-guide-baseline` or
`--inkline-guide-descender` on `body .inkline-surface`, for example
`body .inkline-surface { --inkline-guide-baseline: crimson; }`.

A symbol is as wide as its ink: saving crops the image to the ink, with a little
space on each side, as a font spaces its letters. Its height is always one line
of text.

That space is 8 of the drawing's pixels on each side, or more for ink under 32
pixels wide, as an image is at least 48 wide. So two symbols with nothing typed
between them stand 16 of the drawing's pixels apart: 2 pixels of the screen in
16-pixel text at Ink size 100%. The dashed lines show that space as you draw. It
grows with Ink size, but not with the size you draw a symbol at. Keep the parts
of one symbol closer together than that, about 8 apart or less, or a row of such
symbols does not show which part belongs to which; drawing a symbol larger
widens the gaps between its parts. Where the script has a space between symbols,
type one in the note: it is typed, not drawn, and adds about 4 pixels of the
screen in 16-pixel text, whatever the Ink size. Nothing changes the space beside
a symbol, as [Known limits](./limits.md#symbols-in-a-line-of-text) says.

## Trace over a picture

Paste a picture with Ctrl+V, drop one on the editor, or choose **Trace** (T) in
the tool column and open one with **Choose picture…** in its row, such as a
screenshot of a symbol in a game, or an image from Obsidian's file explorer.
Choose picture… opens your system's file dialog, which reaches files in the
vault and outside it. The picture shows faintly under the drawing, for you to
draw over, whichever tool is chosen, and Trace's row holds what moves, scales,
and removes it, and Make ink. It is never saved, nor kept in drafts.

A picture comes at its own size, one pixel of the drawing to each of its pixels,
so that a picture already the right size keeps it. One wider or taller than the
drawing area shows is scaled down to fit there whole. It sits in the middle of
the drawing area, about where a capital letter's middle is, moved as little as
keeps it inside the area. A symbol's own image, such as one chosen from the
vault, lies where its strokes are: one line tall, from the top of the drawing
area to its bottom, however wide, with its left edge where the symbol's image
starts, so that in that symbol's editor it lies exactly over its strokes.
Inkline knows a symbol's image by the record it saves in the file; a copy
without it, as a pasted copy of the image usually is, comes as any other
picture, at its own size.

**Move picture** (M) lets you drag the picture and scale it with the wheel.
While it is on, a second row below Trace's holds **Up** (↑), **Down** (↓),
**Left** (←), and **Right** (→), which move the picture a step, as the arrow
keys do. A drag and a step go by whole pixels of the drawing, or with **Snap**
on and the grid shown by whole grid cells, in Zoom the finer grid's, as **Move**
moves the drawing; Shift changes nothing. M chooses Trace if another tool is
chosen; pressing it again, or another tool, turns it off. **Scale up** (+) and
**Scale down** (-) scale the picture about its middle while Trace is chosen,
with Move picture on or off. The wheel scales the picture about its middle,
wherever the pointer is, by about a twentieth for a notch of a mouse wheel, so
that about 14 notches double it, and a trackpad in proportion to how far you
scroll. + and − scale it by as much as a notch, so that the keys and the wheel
go through the same sizes. While you drag the picture, **Zoom**, **Fit**, and
**Make ink** wait until you let go, as they do while you draw, so that the
picture stays under the pointer. If the drawing moves under the pointer anyway
while you drag, as when Obsidian's page zoom or the window's size changes, the
picture comes back under the pointer as you go on or let go. **Remove picture**
takes it away, and another paste replaces it. **Next** takes the picture on to
the next symbol where it was, so that you can trace a whole inscription from one
screenshot.

## Make ink of a picture

**Make ink** (I) converts the picture's marks into editable ink, so that a
symbol you can see needs no drawing at all. I chooses Trace if another tool is
chosen, and choosing another tool while Make ink is open closes it, making no
ink. A slider sets the threshold between ink and ground, and the drawing area
previews the result; **Light ink** takes a light symbol on a dark or transparent
ground. **Apply** makes the ink, and **Cancel** makes none. Pressed while you
draw, Make ink opens or closes once you let go, as Zoom does, as its row above
the drawing area would move the drawing under the pointer. Its button shows what
it will be meanwhile, and a save meanwhile makes ink only if it stays open. If a
question opens before you let go, such as Esc's about unsaved changes, Make ink
does not open behind it. While you hold the pointer down on the drawing area,
its row also stays when Make ink closes for another reason, as when a picture
pasted then replaces the one it was open for, and goes once you let go.

Only what the drawing area shows becomes ink, across and within the line's
height, so that the other symbols of a screenshot stay out: move and scale the
picture first. The ink is the symbol's base layer, under its strokes: it takes
the place of any base layer the symbol had, such as ink an earlier Make ink
gave, and Undo takes it back. Saving while the preview shows makes that ink
first.

A picture shown larger than its own pixels, such as a small screenshot scaled up
to the size of the symbols you draw, is sampled at the drawing's finer
resolution before the threshold applies. The ink's edges stay sharp instead of
spreading across each enlarged pixel. Where that would take too many samples, as
for a large picture enlarged across a wide drawing, it is sampled less finely,
down to its own pixels. A picture with transparency keeps the soft edges of its
own transparency when enlarged; see [Limits](./limits.md#files-and-sizes).

A dim picture, such as a dark screenshot of a game, gets edges as sharp as a
bright one's. The ink's edge narrows with the contrast between the two sides of
the threshold, instead of being as soft as the picture's own edges on a picture
with little contrast. A few bright pixels elsewhere in the picture do not change
it, but they can draw the threshold's first position to them: move the slider
down to the strokes, or move the picture to keep those pixels out. Soft strokes
come out wider than they were drawn; see [Limits](./limits.md#files-and-sizes).

## Start from a copy

In the editor for a new symbol, **Copy from** (C) starts it from a copy of
another symbol's strokes and ink, chosen from a list of the vault's symbols with
their pictures, in place of what is drawn so far, for scripts whose symbols
share parts. Undo takes the copy back.

A large symbol takes a moment to read, and a notice says so. What you draw
meanwhile stays in the history, for Undo to bring back. If a save or a question
comes up before the symbol is read, the drawing stays as it is, and the status
line says that it was not copied, so that **Save** cannot save the copy in your
drawing's stead. Choose it again.

The list finds a symbol by its
[readings and translations](#readings-and-translations) as well as its path, and
a row found that way says so. The copy takes only the drawing: they stay with
the symbol they were written for, and the status line says so. A variant is
another symbol, which may be read differently, and readings copied into it would
still find it after the original's were edited.

After the symbols it finds by path, reading, or translation, the list also finds
a symbol by pieces of what you typed, in any order, as the
[insert trigger's list](./notes.md#insert-a-symbol-you-have) does. The letters
that matched show in bold in the name and in the reading or translation; letters
of the path that matched in its folder do not.

## Save

- **Save** (Ctrl+Enter) saves and closes the quick editor, and saves and keeps
  the full editor open. For a new symbol, the first save creates the file and,
  unless the symbol came from **Create new ink**, inserts its embed.
- Ctrl+S saves and keeps the editor open.
- **Next** (Ctrl+Shift+Enter), for a new symbol, saves and inserts it, then
  opens a blank editor for the symbol that follows it.
- A new symbol with nothing drawn, no stroke of Draw and no picture as its base
  layer, is not saved. Save, Ctrl+S, and **Next** leave the editor open, and the
  status line says "Not saved: nothing drawn yet", so that a second click on
  Next makes no empty symbol. A symbol that has a file still saves when you
  erase it to nothing.

Saving an edited symbol updates its existing placements in open notes and popout
windows, in both text-colour and stored-grey modes. Notes keep their text and
any explicit image sizes; they do not need to be reopened. When your notes use
the symbol more than once, the first save of a changed drawing asks whether to
**Replace** it everywhere first;
[Changing a symbol used elsewhere](./recovery.md#changing-a-symbol-used-elsewhere)
describes the question, and how to make a variant instead.

A save that fails keeps the editor open with the drawing and says why. Closing
the quick editor with unsaved changes, by Esc, the close button, or a click
outside, asks whether to save, discard them, or keep drawing; closing the full
editor's tab keeps them as a draft. [Saving and recovery](./recovery.md)
describes the rest.

## The name

The name field is the symbol's file name without `.ink.png`. A name can use any
script, and emoji, with the joiners and marks they need. A name is refused, with
a notice, when its folder already has a symbol of that name in any letter case,
when Windows reserves it, such as `CON`, or when it is too long for a file name.
Characters that a file name cannot hold on some system, or that would break a
link, such as `/ \ : * ? " < > | # ^ [ ]`, are left out, as are invisible spaces
and the controls that reorder text.

Changing the name of a symbol that has a file renames the file when you save,
through Obsidian, so that the links to it follow as Obsidian's settings say. If
the rename fails, the drawing is saved anyway, and the editor stays open with
the name for the next save to try.

A rename first saves every open note that holds unsaved text, as Obsidian writes
links at places it noted before it asks about them. If a note cannot be saved,
nothing is renamed, and the editor stays open with the name for the next save to
try. A new symbol's embed takes the new name whatever you answer Obsidian, and
the cursor stays just after the symbol.

The symbol's file is checked again once the drawing and the notes are saved, and
once Obsidian has finished indexing the notes and any other rename, so that
Obsidian begins to move it in the same step as the check. If it was deleted and
replaced, or renamed elsewhere, meanwhile, or another symbol took the new name,
nothing is renamed: the drawing is saved, a notice says why, and the editor
stays open with the name you typed for the next save to try. A name given
elsewhere stays until then, with the links that rename left. A change at the
very moment Obsidian moves the file, such as one by another app, is reported in
a notice that says what happened and where the symbol is, as
[the limits](./limits.md#a-file-changed-as-obsidian-renames-it) describe. A
symbol that has changed in one of those ways by the time its drawing is saved is
refused then, before any note is saved.

## Readings and translations

**Readings and translations** beside the name opens two fields to view and edit
an ink's readings and translations, adding no row to the editor while closed. A
field holds one value to a line, the main one first, so press Enter between two
values. Tab moves on from a field, and Ctrl+Enter saves as it does anywhere in
the editor.

They save with the symbol, on the same **Save** as the drawing, and a draft
keeps what you typed as it keeps a new name. Spaces around a value and blank
lines are left out. A list over 4,096 bytes can't be saved: the field says so,
and nothing is written until it is shorter. With **Next**, the fields stay open
and the next symbol starts with them empty.

[Symbols in notes](./notes.md#readings-and-translations) says what they are for,
and the library changes them without opening the editor.
