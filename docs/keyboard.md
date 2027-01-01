# Keyboard and accessibility

## Commands

Open Obsidian's command palette with Ctrl+P (Cmd+P on macOS). Inkline's commands
have no preset hotkeys. Assign them under **Settings → Hotkeys**.

| Command                                     | What it does                                                                         |
| ------------------------------------------- | ------------------------------------------------------------------------------------ |
| **Inkline: Create new ink**                 | Opens a new ink in the default editor. Saving leaves the note alone.                 |
| **Inkline: Create new ink in full editor**  | Opens a new ink in a tab, whatever the default editor.                               |
| **Inkline: Create new ink in quick editor** | Opens a new ink in the quick editor, whatever the default editor.                    |
| **Inkline: Create and insert ink**          | Opens the quick editor to draw a symbol, then inserts the ink at the cursor on save. |
| **Inkline: Insert existing ink**            | Lists your inks and inserts the one chosen at the cursor.                            |
| **Inkline: Edit ink**                       | Opens the ink whose embed the cursor is on, in the default editor.                   |
| **Inkline: Edit ink in full editor**        | Opens the ink whose embed the cursor is on, in a tab.                                |
| **Inkline: Edit ink in quick editor**       | Opens the ink whose embed the cursor is on, in the quick editor.                     |
| **Inkline: Show ink library**               | Opens the Inks view in the right sidebar.                                            |
| **Inkline: Recover drafts**                 | Lists the unsaved drawings kept as drafts, to get back.                              |

The create commands can start without a note. **Create and insert ink** and
**Insert existing ink** need a note in editing view. The edit commands need the
cursor on an ink embed outside code and front matter.

## The editor's keys

Use Cmd on macOS where the table says Ctrl. The editor's tooltips and **Help**
show keys for your system. These shortcuts apply to the active editor. A text
field takes typing keys, Undo, Redo, and Clear while it has focus. The saving
shortcuts still work there.

Letter shortcuts also use the English letter's physical key on layouts that type
another alphabet. Symbols such as `?`, `+`, `-`, `[`, and `]` follow the
character the key types. Use the same modifiers you use for typing that symbol
on your keyboard.

| Key                            | Button                | What it does                                                                 |
| ------------------------------ | --------------------- | ---------------------------------------------------------------------------- |
| V                              | Move                  | Drag the whole drawing, or move it with its arrows.                          |
| D                              | Draw                  | Add ink freehand.                                                            |
| E                              | Erase                 | Take ink away freehand.                                                      |
| O                              | Ellipse               | Draw ellipses by dragging.                                                   |
| R                              | Rectangle             | Draw rectangles by dragging.                                                 |
| L                              | Polygon               | Draw shapes by clicking their corners.                                       |
| P                              | Path                  | Draw curves by their points.                                                 |
| T                              | Trace                 | Trace over a picture, and move, scale, or make ink of it.                    |
| Shift+E                        | Toggle erase          | Make the shape chosen take ink away, or add it again.                        |
| Shift+B                        | Toggle fill           | Fill the shape chosen: ellipses, rectangles, closed polygons and paths.      |
| Shift+O                        | Fill only             | Fill the shape without its line, or with it again.                           |
| Enter                          | Finish path           | End an open polygon or path. Press again to apply a path after adjusting it. |
| Delete, or Backspace           |                       | Take back the last corner or point of a shape being placed.                  |
| -, or [                        |                       | Make the brush a width thinner; in Trace, `-` scales instead.                |
| +, or ]                        |                       | Make the brush a width thicker; in Trace, `+` scales instead.                |
| Ctrl+Z                         | Undo                  | Undo the last change, or the last point placed.                              |
| Ctrl+Shift+Z, or Ctrl+Y        | Redo                  | Redo it.                                                                     |
| Ctrl+Delete, or Ctrl+Backspace | Clear                 | Clear the drawing. Undo brings it back.                                      |
| C                              | Copy from             | Copy the drawing into a new ink.                                             |
| Shift+G                        | Guides                | Show or hide the guides.                                                     |
| G                              | Grid                  | Show or hide the grid of dots.                                               |
| S                              | Snap                  | Place points on the grid while it shows, or freely.                          |
| F                              | Flat ends             | End strokes that Snap put on the grid flat, or round.                        |
| Z                              | Zoom                  | Switch between the usual view and up to twice its scale.                     |
| Shift+F                        | Fit                   | Center the drawing in the view.                                              |
| Shift, held while drawing      |                       | Draw a straight line, a circle, or a square.                                 |
| ↑                              | Up                    | Move the drawing up a pixel; with Snap, a grid cell.                         |
| ↓                              | Down                  | Move it down the same way.                                                   |
| ←                              | Left                  | With Move chosen, move it left the same way.                                 |
| →                              | Right                 | With Move chosen, move it right the same way.                                |
| M                              | Move picture          | Move and scale the picture being traced, or stop.                            |
| +                              | Scale up              | In Trace, make the picture a step larger.                                    |
| -                              | Scale down            | In Trace, make the picture a step smaller.                                   |
| ↑, ↓, ←, →                     | Up, Down, Left, Right | While Move picture is on, move the picture the same way.                     |
| I                              | Make ink              | Turn the picture being traced into ink.                                      |
| Ctrl+Enter                     | Save                  | Save. In the quick editor, also close.                                       |
| Ctrl+S                         |                       | Save and keep drawing.                                                       |
| Ctrl+Shift+Enter               | Next                  | Save the ink, then start a new one. An ink created to insert goes in first.  |
| ?                              | Help                  | Open the quick reference.                                                    |
| Esc                            |                       | Drop an unfinished shape or close the quick editor.                          |

See [Editor controls](./controls.md) for tool behavior. Enter in **Ink name**
returns focus to drawing. Enter in the **Size** field applies the width and
returns focus to drawing. Down opens the width list. Use the arrow keys, Home,
End, and Enter to choose, or Esc to close it. The arrow keys change the brush
size or threshold slider when it has focus.

Outside **Move** and **Move picture**, Left and Right move along the drawing.
Esc cancels a **Move** drag before release, or closes **Help** and returns focus
to the drawing area.

## Lists and library

- In the insert list and **Copy from**, use arrows to highlight an ink and Enter
  or Tab to choose it. Esc closes the list.
- In the library, Tab reaches the filters, ink pictures, **Uses**, **Details**,
  and expanded note links. Enter activates them. Space also activates buttons.
  Inserting keeps focus in the library.
- **Details** selects the name when it opens. Enter in the name saves. Enter in
  **Readings** or **Translations** adds a line. Ctrl+Enter saves from any field.
  Esc or **Cancel** closes Details and returns focus to its button, or to the
  filter if the card is gone.
- Tab skips unavailable buttons while Details is open. Screen readers can still
  announce their names and what needs to happen before using them.

## Accessibility

- Controls have accessible names, and tool and toggle buttons announce their
  state. The brush field and slider announce widths in drawing pixels.
- The editor starts with focus on the drawing area. Tab reaches the editor
  fields and buttons. Enter or Space activates a focused button.
- Status changes such as saving, a successful save, or an error are announced.
  The idle hint beside the status is visual.
- Right-to-left interfaces mirror the layout. Each reading or translation keeps
  its own text direction. Inkline's interface text is in English.
- Hovering an embedded ink shows its name, or the embed's alias or alt text if
  provided. Screen readers announce the same text.
- Drawing needs a pointer. You can convert a picture with **Make ink**, using
  keys to move and scale the picture and adjust the threshold.
