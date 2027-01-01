# Hand-copy test tools

These tools run Inkline in a disposable Obsidian vault. They send pointer and
key input, prepare example pictures, and measure inks in notes. They require
Node.js 24 and Docker. The tools use Node's built-ins. They work with Inkline
1.4.0 and its release candidates: for an older release, use the tools at its
tag.

Each tool is a TypeScript file that Node.js runs as it is. A command reads its
arguments, its files, and the connection to Obsidian. The logic it uses is in
[support/](#support), with unit tests in `test/unit/hand-copy/`.
`npm run typecheck`, `npm run lint`, and `npm test` cover the tools. No check
starts a session: run one, as the recipe does, after a change to code that runs
in Obsidian. Each command prints its usage with `--help`; after
`session.ts run <name>` and its command, the flag is that command's. A tool
refuses a flag it does not know.

## session.ts

Run this launcher on the host. Build the base image from the repository root.

```sh
docker build --file test/e2e/Dockerfile --tag inkline-hand:base .
node test/hand-copy/session.ts start <name> --out <dir> --examples <dir>
```

- `start <name> --out <dir>` creates the output folder if needed and starts
  `inkline-hand-<name>`. It mounts the output at `/out` and this checkout's
  tools read-only at `/hc`. Edits to the tools are live. Start waits for
  Obsidian and Inkline to load before returning. It prints the UTC ready time
  and writes it as `startedAt` in `session.json`, with `name` and `imageId`. The
  recipe's hour starts at this time.
- `clock <name>` prints the whole minutes since `startedAt` and those left of an
  hour, as in
  `12 min since the session came up at <time>; 48 min of the hour left`. After
  the hour it gives the minutes since it ended. It reads `session.json` from the
  session's `/out`. A second line, `Not in /out yet:`, names each file that the
  recipe's steps leave and `/out` does not hold, with its step: the files of the
  table at the end of the recipe's step 11, and the `brief.md` of any one packet
  in `packets`. One packet's brief satisfies it: it does not check that each
  condition of step 9 has its packet.
- `--examples <dir>` mounts a folder read-only at `/examples`.
- `--image <tag>` selects the image. Default is `inkline-hand:base`.
- `--plugin <dir>` mounts a built plugin read-only and loads it into the vault.
  The folder must contain `main.js`, `manifest.json`, and `styles.css`. Without
  this flag the session uses the build in the image.
- `--screen <width>x<height>x<depth>` sets the virtual display. Default is
  `1600x1000x24`, which gives a 1594 by 976 CSS-pixel window at pixel ratio 1.
- `hand <name> <file.json>` sends a host action file to `hand.ts`. Use `-` to
  send JSON on standard input.
- `examples <name> <subfolder> <output> [flags]` takes examples from the named
  subfolder and writes to `/out/<output>`. Use `.` for `/examples`.
- `run <name> [--stdin] <command> [args...]` runs in `/hc` inside the session.
  Use `--stdin` before the command to pipe input into it.
- `env <name> [--out <file>]` prints JSON and optionally writes it to a host
  file. It records the tool checkout's commit and dirty status, image tag and
  ID, the loaded Inkline version and SHA-256 of every file in its vault plugin
  directory, Obsidian and Electron versions, window size in CSS pixels and pixel
  ratio, theme, text size, computed font family, rendered fonts, and Inkline's
  settings under the names it stores them by: `symbolScale` is Ink size in
  percent, and `brushWidth` is Brush size in drawing pixels. It samples the
  active note or a probe in the same font style when the note has no available
  font sample. It warns on standard error and in `warnings` if another window is
  open or the main window is smaller than its normal full-screen size, and names
  the other window by its title. It reads the note that is open, so run it while
  nothing else is changing the view, and not at the same time as `page.ts edit`.
- `geometry <name> [--table]` reads the Inkline editor in front. See
  [geometry.ts](#geometryts).
- `stop <name> [--unfinished]` removes the container and its temporary vault.
  The mounted output remains on the host. On success it prints `stopped <name>`.
  While the hour has time left and `/out` lacks a file that `clock` would name,
  it stops nothing, lists what is missing, and exits with status 1. With
  `--unfinished` it stops all the same, as for a session that ran no recipe. A
  session that cannot be asked, such as one that never came up, is removed
  without the question.

The launcher accepts container paths in PowerShell, Git Bash, and POSIX shells.
In Git Bash it restores paths rewritten by MSYS in arguments passed to Docker
exec. For direct calls to other tools that pass container paths, use
`MSYS_NO_PATHCONV=1` if Git Bash rewrites them.

```sh
node test/hand-copy/session.ts run demo ls /out
node test/hand-copy/session.ts hand demo actions.json
```

Paths in action JSON are always container paths. For example, `/out/look.png`
reaches the host folder given to `--out`.

## session.sh

The launcher uses `sh /hc/session.sh` as the container entrypoint. The script
starts Xvfb and the window manager on display `:99`, launches a copy of the test
vault with the built plugin, and waits up to 90 seconds for Inkline to load.
Obsidian downloads go in the cache volume. The host environment variable
`INKLINE_OBSIDIAN_CACHE_VOLUME` selects it (default `inkline-obsidian-cache`).

The container variables are `HAND_SCREEN`, `HAND_VAULT`, `E2E_PLUGIN_DIR`,
`HAND_OBSIDIAN`, `HAND_INSTALLER`, and `OBSIDIAN_CACHE_DIR`. The app and
installer versions default to `latest` and the cache path is `/cache`.

## support/

The modules the commands import. Importing one runs nothing.

- `cdp.ts` is the connection to Obsidian's local Chrome DevTools Protocol.
  `Page.open()` connects to the app window. `Page.open(titlePrefix)` selects a
  window by title. `send(method, params)` calls the protocol.
  `evaluate(expression)` runs a page expression, and `evaluate(fn, arg)` calls a
  function with a JSON argument. `close()` closes the connection. `HAND_PORT`
  defaults to 9222. A function given to `evaluate` is sent as its source text
  and runs in Obsidian's window, so it uses nothing from the module around it.
- `hand.ts` has `Hand` for input, `capture` for PNG data, `shot` to write a PNG,
  and `HandRun`, which carries out a list of actions. `actions.ts` checks the
  actions. `log.ts` writes the hand's log and counts it.
- `pixels.ts` measures the ink of pictures and saved inks. `random.ts` has the
  seeded generator and the sampling of a line's slots. `json.ts` has the first
  checks of what a tool reads from a file, an argument, or the page.
- Each other module holds the logic of the command it is named after.

## hand.ts

Reads a JSON array and runs its actions in order. From inside the session use
`node hand.ts '<json>'`, `node hand.ts @/out/actions.json`, or `node hand.ts -`.
From the host, use `session.ts hand`. Anything but an array is refused. Each
action is checked as its turn comes: one with a wrong field stops the run there,
with a message that names it, after the actions before it have been carried out.

In PowerShell, pipe a single-quoted JSON array to the launcher:

```powershell
'[{"shot":"/out/window.png"}]' | node test/hand-copy/session.ts hand demo -
```

Coordinates are CSS pixels from the window's top left. The examples below show
the fields each action takes.

- `{"shot": "/out/window.png"}` writes a window screenshot. Add
  `"clip": [x, y, width, height]` and optionally `"scale": 2` to crop and
  enlarge. Without a clip it uses the whole window. Default scale is 1.
- `{"look": "/out/look.png", "clip": [x, y, width, height]}` adds rulers in
  window coordinates to a crop. Default scale is 2. `"step": 10` is the default
  tick interval in CSS pixels. Every fifth tick has a number. The ruler band is
  40 image pixels wide. Use the printed ruler values for window CSS coordinates,
  interpolating between ticks. Image pixel offsets include the band, clip
  origin, and enlargement. Omit the clip for a ruled look at the whole window.
  Both actions return `path`, `width`, and `height` in the results. They warn on
  standard error when a side exceeds 2000 image pixels. Use `clip` or reduce
  `scale` to make the picture smaller.
- `{"move": [x, y]}` moves without pressing. `{"click": [x, y]}` presses and
  releases. Add `"count": 2` for a double click; a click of several presses can
  stop between two of them, as the rule below says. Use `"click": "here"` to
  press where the pointer is. Add `"shift": true` to hold Shift through the
  press and release, as for a circle with Ellipse or a square with Rectangle. A
  single Shift-click sends the same gesture as a one-point stroke with
  `"shift": [true]`.
- `{"stroke": [[x, y], ...]}` presses at the first point, moves through the
  rest, and releases. The first point can be `"here"`. The pointer is sent to
  every point given, and between them to a place for each 8 ms of the way at the
  hand's speed. Optional `"shift"` is a Boolean array. Each value sets Shift for
  the corresponding point.
- `{"wheel": [x, y], "deltaY": 120}` moves there and rolls the wheel vertically.
  A positive delta scrolls down.
- `{"key": "Mod+Shift+Z"}` sends a key. Mod and Ctrl mean Control. Other
  modifiers are Alt, Meta, and Shift. Keys include single characters, Enter,
  Escape, Backspace, Delete, Tab, Home, End, ArrowLeft, ArrowUp, ArrowRight,
  ArrowDown, Space, Minus, and Plus. One action is one press: repeat the action
  to press again.
- `{"type": "some text"}` enters text one character at a time.
- `{"wait": 300}` waits in milliseconds.
- `{"waitFor": "editor"}` waits for an editor to open and settle: the quick
  editor over a note, or the full editor in the tab in front.
  `{"waitFor": "note"}` waits for a note in front with no modal or prompt.
  Optional `"timeout"` sets the limit in milliseconds (default 5000). The result
  identifies the screen that appeared. For a note it gives the `path` and the
  `mode`, which is `source` for a note open for editing, Live Preview included,
  and `preview` for Reading view.
- `{"label": "a1-letter-1", "note": "left bar first"}` labels subsequent log
  records across calls. The note is optional. `{"label": null}` clears the
  label.
- `{"window": "Settings"}` sends the actions that follow in this command to the
  window whose title starts with that text, once it is there. Obsidian opens its
  settings in a window of their own. Send `{"key": "Mod+,"}` once, then
  `{"window": "Settings"}` waits for that window before the next action.
  Optional `"timeout"` sets the wait in milliseconds (default 5000).
  `{"window": "main"}` or `null` goes back to the main window, where every
  command starts. Coordinates, shots, and page evaluation are the chosen
  window's. The result gives its width and height in window CSS pixels. In
  Inkline's settings, click the **Brush size** control, use the arrow keys to
  select a width, and press Enter. Chromium's native select menu consumes its
  own pointer events outside the page, so hand clicks on its options do not
  reach them. Escape can dismiss the menu or return focus to the Settings
  sidebar while leaving the window open. To close Settings reliably, click the
  title bar's close button in that window. When the target closes, the hand
  reports `{"window":"main","width":1594,"height":976,"closed":"Settings"}` and
  sends any following actions to the main window. Any other window is chosen the
  same way, by the start of its title as a warning gives it after
  `Another Obsidian window is open:`. One that a stray click opened, such as
  Help, closes with its title bar's close button in a command that begins with
  `{"window": "<the start of its title>"}`.
- `{"hand": {"speed": 600, "wobble": 3, "seed": 7}}` sets any of those fields.
  Speed is in CSS pixels per second. Wobble is drift in CSS pixels. A new hand
  starts at speed 600, wobble 0, and seed 1. Within each stroke, drift continues
  across segments.
- `{"clipboard": "/examples/source.png"}` puts a picture on the system
  clipboard. A separate `Mod+V` pastes it.
- `{"drop": "/examples/source.png", "at": [x, y]}` drags and drops a file
  through the browser.
- `{"eval": "expression"}` runs in the page for setup or measurement. Values
  from all the eval actions are printed as a JSON array.

Command runs keep the pointer position, speed, wobble, random state, and label
in `HAND_STATE` (default `/tmp/hand-state.json`). They append a record per label
segment with the actions, counts, and elapsed time to `HAND_LOG` (default
`/out/hand-log.jsonl`) if its directory exists. Every record that one run writes
carries the same `run` id, and runs differ in it.

The hand copies by eye, by the rule that `costs.ts` reports as `blind`. In the
main window, with an editor in front, it refuses:

- a press or a drag on the drawing while no look under the current label has
  been seen;
- a press or a drag on the drawing once three strokes or shapes have been drawn
  under the label since the last look that was seen;
- a save, when the label has drawn something and no look has been taken since
  with the editor open. A save is Mod+Enter, Mod+Shift+Enter, or Mod+S, with the
  modifiers in any order; a click on Save or Next, or Enter or Space while one
  of them has the focus; and a click, Enter, or Space on the Save or Replace of
  the question that closing an unsaved drawing asks;
- a save while a polygon or a path is being placed, which saving would make ink
  with no look after it;
- any other click or key while a polygon or a path is being placed, when a press
  on the drawing would be refused: Enter, Finish path, or another tool would
  make the shape ink. Esc, Clear and its keys, Undo, Delete, Tab, and anything
  sent while a question of the editor's is open are let through, since none of
  them makes the shape ink, and the refusal ends with `Esc drops it.` The
  presses that placed a shape were let through, so this stops only one that Undo
  brought back after Esc dropped it;
- a change of label while the label's drawing is open and has had no look since
  its last stroke or shape, or while a polygon or a path is being placed. This
  one holds in whichever window the hand is, since the drawing waits in the main
  one.

The hand asks the rule before each press of a click, of the editor as it reads
it then, since a press can change what the next one reaches: the second press on
an ink in a note opens its editor, and a press on an answer of a question leaves
the drawing under the pointer. What the earlier presses drew counts for the ones
to come, and room is kept for no press beyond the next, since a press need not
draw: one that places a corner of a polygon makes no shape, and the two that end
a polygon on its last corner make one. So a click can stop between two of its
presses, where the next would be refused: a double click with Draw, after two
strokes since the last look, draws the third as a dot and stops. The presses
before the one refused stand, the log keeps the click with the `count` that was
sent, and the refusal after it there ends with
`The click stopped after <n> of its <m> presses.`

A look, for the rule, is a `look` or a `shot` whose picture shows the drawing:
taken in the main window with the editor open and no dialog over it, of the
whole window or of a clip that holds the drawing's area or a part of it. A
picture of another window, as of Settings, of a note with no editor open, or of
a clip beside the drawing, as of the toolbar alone, is taken like any other and
is no look at the drawing. Neither is one taken while a question of the
editor's, or its Help, is open: that is a dialog over the middle of the drawing.
The hand reads the editor just before the picture is taken and again just after,
and the picture is a look only if both readings show the drawing, and of one
drawing: an editor that closed, opened, or took another drawing while the
picture was taken, or that a dialog came over, may not be in it. The log says
which, with `"shows": true` or `false` on the action, and the hand warns on
standard error, with the reason, of a picture of the editor's window that shows
none of its drawing. A picture of a part of the drawing counts whichever part it
is, so the part that was drawn on is for you to ask for.

A look is seen once the run that took it has ended with no stroke or shape after
it. Each label keeps what it has seen, as its row of the table does, so a label
that comes back has its looks still. The refused action is not carried out, and
neither are those after it in the run. What came before it stands, and its
results are printed. The reason goes to standard error with the number of the
action, the run exits with status 1, and the log keeps
`{"refused": "<reason>", "action": {...}}` in the action's place. What each
label has seen is kept in `HAND_STATE` with the rest.

The hand and `costs.ts` apply the rule with the same code to the same logged
actions. The hand knows a save by the editor's keys and buttons, as listed
above, so the table calls nothing blind that the hand let be saved by one of
them. The rule holds for the hand's input alone: a save that reaches the editor
another way, as through `eval`, is not held back, and the table does not know of
it either. It holds in the main window alone as well: what the hand sends to
another window is neither counted nor refused. The rule reads a click or a key
as closing the editor when the editor is gone after it, or holds another
drawing; a key's logged action says which, as `editorClosed`. That holds for the
keys of Save and of Next too: one that a question of the editor's took for the
button with its focus saved nothing and closed nothing, and the drawing still
waits for its look.

The quick editor's Save, and Next, write the file first, and only then close the
editor or put the next drawing in it. The editor's Save button is off while a
save runs, and by that the hand waits for a running save to end: before each
press or key that it sends to the main window, and after it. So what a key's
action says of the editor, and what the next action finds there, is how the save
left it. The hand waits ten seconds. A save that takes longer ends the command
with an error: after the press or key that began it, which is logged as an
action that failed part of the way, below; and before a press or a key that
comes while it still runs, which is then not sent. A save is all that the hand
waits for. If something else closes the editor or changes its drawing between
two of the hand's readings, as a change to the symbol's file from outside
Obsidian can, a picture taken then is no look, and a press that reached an
editor the hand had not read is not known, as below; but a key's action says
only what the hand read after it.

An action that fails part of the way, as when the page goes away between two
presses of a click, is logged as
`{"failed": "<error>", "action": {...}, "strokes": <n>, "shapes": <n>}`, with
what it was seen to draw before it failed. What else reached the drawing is not
known, so the hand then refuses to draw, to save, and to change the label until
a look has been seen. No look from before the failure counts for that: one taken
earlier in the same command is not seen, and the label is taken to have had no
look since its last stroke. A `HAND_STATE` in which the hand finds no record of
what was seen, as one that an older hand wrote, is treated the same way.

Two more actions end that way, with an error that says which, since the hand
cannot know what they did. One is a press or a key after which the editor was
still saving when the hand's wait ran out. The other is a press after which the
hand finds an editor that it had not read before the press: one that opened
while the pointer was on its way, or another drawing that came by itself, as at
the end of a save. If that editor holds strokes, or a shape that is being
placed, the press may have drawn them, with no rule asked and nothing to count
them by. An editor that holds nothing took nothing in, and a click on Next
brings the next drawing itself, so neither is an error.

An editor that opens on a draft that was kept, as from the button that recovers
one, holds that draft's strokes, which the hand cannot tell from strokes that
the press drew: the press that opens it ends this way too. Look, and go on. A
draft keeps a polygon that is being placed as it keeps one that is ink, so the
hand takes a polygon in such an editor for ink: the drawing can be saved once a
look has been seen, and a polygon that the press did begin is counted as a shape
only if another corner follows. For an editor that the hand's own input opens,
wait with `waitFor` before the first press on it, as the recipe does: the hand
then reads the editor before it presses. That does not help where a drawing
comes by itself later, or with the press that opens a kept draft.

The state and the log are written when a command ends, the state first. A
command that is killed before then, as by a shell's time limit, leaves no record
of what it drew, or one in the state alone, and neither the hand nor the table
can hold those strokes to the rule: look before going on, and say so in the
report. A save that went through before an action failed stands as well.

A drag that begins beside the drawing, on no button of the editor's, draws
nothing. The hand warns of it on standard error with the place it began, since
that is most often a place read off a look's pixels and not off its rulers.

A command that ends in the main window while another window of Obsidian's is
open, or while the main window is not its full size, prints the warnings of
`env` on standard error, with a line on how to close a window. Places in the
main window are then not where a look of the full window had them. A command
that ends in the main window while Settings is open gets the warning too, and
there it is as it should be.

## costs.ts

`costs.ts [--log <file>] [--attempts <file.tsv>]` prints a TSV from the hand
log. `--attempts` writes the same TSV to a file. `--out` also writes the TSV.
The default input is `/out/hand-log.jsonl`. Rows follow the labels' first
appearance. `(none)` collects unlabelled actions, such as opening a note.
`settings` is the recipe's label for the one-time vault settings work. The rows
count strokes, Undo key chords and button presses, ruled looks, plain shots, key
actions, and clicks (including both clicks of a double click). The hand seconds
sum time spent inside the label, including waits. First and last are UTC
timestamps. The last column, `note`, carries the label's note, with tabs and
newlines flattened to spaces. A line of the log that is not a record of the
hand's is refused, with its number.

`strokes` counts each drag, and each press of a click, on the drawing with no
shape tool chosen that changed the drawing: a stroke, a clicked dot, or the
eraser's stroke or tap, which the editor adds whether or not ink lay under it. A
drag that draws nothing, or that moves the drawing with **Move**, is not
counted. A double click that drew two dots counts two. `shapes` counts finished
polygons, ellipses, rectangles, and paths. A filled shape counts once, and its
intermediate placement clicks count only as clicks. A polygon that Esc or Clear
dropped while it was being placed is not counted, and counts once made ink after
Undo brought it back, also when Mod+S saved the drawing in between; Esc that
only answered the editor's question about closing leaves it being placed. A
polygon whose only corner Undo or Delete took back is gone, and a shape that was
still being placed when its editor closed without saving is not counted either.
`gestures` is strokes plus shapes.

A look for these counts is a completed `look` or `shot` action in the hand log
whose picture showed the drawing, as the hand logged it with `shows`. The
columns of ruled looks and plain shots count every such action, whatever it
showed. The pictures of one run of `hand.ts` can be opened only when the run has
ended. A look therefore counts as seen only if no gesture follows it in the same
run, whatever the gesture's label. The records of one run share their `run` id,
so a label inside a run does not divide it. A record without an id, as an older
hand wrote, is a run of its own.

`looksBefore` counts the looks under the label, before its first gesture, that
were seen. `looksAfter` counts looks after the last gesture and before the
editor closed: before a click or a key after which the editor was gone or held
another drawing, such as a save that closed it or confirming a discard. Mod+S
saves and leaves the editor open, so a look after it counts. So does one after
Escape, or a click on the close button, that only drops a shape or asks about
the drawing's changes, and one after a key that such a question took for itself.
A log of an older hand does not say what its keys did or what its pictures
showed. There Escape, Mod+Enter, and Mod+Shift+Enter count as closing, with Ctrl
for Mod and the modifiers in any order, and every `look` and `shot` counts as a
look at the drawing; such logs can lack shape and button observations too.
`gesturesPerLook` divides by all `look` and `shot` actions, including any
between gestures and any that did not show the drawing, and is blank without
them. `mostBetweenLooks` is the most gestures of the label drawn between two
looks that were seen. The runs are taken in the log's order. Each adds its
gestures of the label to a count, and a run with a seen look, under any label,
then sets every label's count back to zero. `blind` is `no`, or `yes:` with its
reasons: `no look before`, `no look after`, or `<n> between looks` when
`mostBetweenLooks` is over three. It is `n/a` for a label with no gestures.
`refused` counts the actions that the hand refused under the label, and `failed`
those that failed part of the way. A look from before a failed action does not
count as one after the label's last stroke. Since the hand refuses what would
make a copy blind, `blind` says `yes: no look after` only for an attempt that
the hand did not save: one given up, whose editor closed with no look after the
last stroke, or one whose drawing still waited for a look when the log ended.
The one exception has `failed` beside it: a save that the hand gave up waiting
for may have gone through, and the table takes no look for having followed that
label's strokes. A log of an older hand can say more. The table counts what the
hand's input drew and saved, so it says nothing of what `eval` did to a drawing.

`setupClicks` and `setupKeys` count the clicks and key actions before the first
stroke or finished shape that set something up: every key, and every click that
is not on the drawing, such as one on a toolbar button. `setupTyped` counts the
characters typed in that time, such as the insert trigger and the ink's name.
The clicks that place a polygon's corners or a path's points are on the drawing
and are not setup. Choosing from the trigger's list takes two keys; after Next,
the name takes a click on its field and the key that leaves it. For a label with
no gesture they count every such click and key action. Logs made by an older
hand do not mark clicks on the drawing, and count them as setup. The existing
click and key columns give totals.

## geometry.ts

```sh
node test/hand-copy/session.ts geometry demo --table
```

Reads the editor in front without moving the hand. It prints JSON by default and
exits with an error if none is open. Coordinates are window CSS pixels. The JSON
includes the main window size and `warnings`, also printed to standard error.

The result gives the drawing and preview rectangles, font guide rows, visible
saved-image edges, drawing scale, Zoom, the tool chosen and the width of its
brush, Grid size and visible grid points, and the editor's controls by
accessible name. The dashed edge lines may be hidden or outside the view. Grid
and edge positions come from the surface's pixels, so ink over those marks can
hide them. With the grid off, the table says that G shows it. With it on, the
table lists detectable rows and columns.

- `In note` gives how tall letter-sized and line-sized ink shows in 16 px and 12
  px text, at the vault's Ink size. At 100%, the 192 px picture is 1.5 times the
  text size tall.
- `Tool` is the tool chosen, with `filled` or `erasing` for a shape whose Toggle
  fill or Toggle erase is on, and `fill only` in place of `filled` for one whose
  Fill only is on too. In JSON these are `tool`, the name of its button, `fill`,
  `fillOnly`, and `erasing`. `brush` is the width in the Size field, or null for
  a tool with no brush and for a shape with Fill only on.
- `Flat ends` is on, off, or unavailable for the current tool: `true`, `false`,
  and `null` for `flatEnds` in JSON.
- `Centres letter` and `Centres line` (`centres`) are the rows half the current
  brush's width inside the guide span, or the guides themselves with no brush.
  To make a vertical letter-height stroke with round ends, draw from the first
  `letter` y to the second at the same x. Measure the saved result to check its
  actual extent.
- The rows under `Brush` (`brushes`) give each width that Size goes through, in
  drawing pixels, with how wide it is in the drawing area (`screen`), as a share
  of the ink's height when the ink is letter-sized and when it is line-sized
  (`letter` and `line`), and in a note with 16 px and 12 px text (`inNote`). The
  shares are the same measure as the `weight` that `measure.ts` prints for an
  example, so the brush whose number is nearest the example's draws lines of
  about the example's thickness.

## examples.ts

Flattens PNGs on a ground, numbers them, and lays out contact sheets. Run
through `session.ts examples` or inside the session as follows.

```sh
node examples.ts <source dir> <out dir> [flags]
```

- `--ground` sets the background colour (default `#1e1e1e`).
- `--box` sets the longest side of the symbol in a prepared picture (default 240
  px). The picture has a border of a tenth of that on each side, so it is 288 px
  along that side.
- `--columns` and `--rows` set each sheet's layout (default 6 by 4).
- `--pixelated` uses nearest-neighbour scaling.
- `--hide-names` puts the filename mapping in `names.tsv`. The `index.tsv` then
  gives only numbers and sizes. The pictures are numbered in an order of the
  seed's (`--seed`, default 1), since files named in an alphabet's order would
  say by their numbers which symbol is which. Without the flag the numbers
  follow the sorted filenames. Give the scribe the numbered pictures, sheets,
  index, and similarity ranking. Keep `names.tsv` with the scoring material so
  the scribe chooses by shape without meanings carried by names.
- `--match <regex>` filters filenames. `--limit <n>` keeps the first n matches.
- `--sample <n> [--seed <s>]` takes up to n evenly spaced matches across the
  sorted list. One seeded offset (default seed 1) shifts all picks within their
  intervals. Use `--sample` or `--limit`. The index records the selected
  pictures.

`--box`, `--columns`, `--rows`, `--limit`, and `--seed` take whole numbers. The
tool refuses any other value, and a third folder.

Output includes `<number>.png`, `sheet-<n>.png`, and `index.tsv`.

## synthetic.ts

Runs on the host and generates seeded white-on-transparent PNGs and a
`<out dir>-sheet.png` showing them on dark ground. Specify `--sheet <file>` to
choose the sheet path.

```sh
node test/hand-copy/synthetic.ts <out dir> [flags]
```

- `--seed` sets the random seed (default 1).
- `--each` sets the number of pictures for the five original kinds (default 6).
  Each of the other kinds produces one complete family.
- `--size` sets the side of each square PNG in pixels (default 200).
- `--kinds` takes a comma-separated or space-separated list. The default
  contains all eleven kinds: `blocks` (cut-outs), `lattice` (related line
  shapes), `dense` (many strokes), `pixels` (small pixel shapes), `brush`
  (tapered strokes), `marks` (thin lines with no mark, a dot, or one to three
  ticks), `holes` (a block with no cut-out, a small hole, or a notch), `gaps`
  (one gap at three widths), `frames` (a square frame with four inner marks
  including an empty variant), `parts` (three pairs of solid squares or
  triangles with three gap widths each), and `cuts` (a solid block with one,
  two, or three thin cuts). These six families need a side of at least 32 px.
  `<out dir>-families.json`, beside the folder, records the seed and size, their
  members, and which feature changes. It is kept out of the folder so that an
  agent given the folder chooses by eye.

```powershell
node test/hand-copy/synthetic.ts ./invented --kinds blocks,brush,marks
```

## measure.ts

```sh
node test/hand-copy/session.ts run demo node measure.ts \
  symbol-a symbol-b --out /out/measurements.json
```

Prints JSON for saved symbols found by unique filename, with or without the
`.ink.png` suffix. Optional `--out <file>` also writes the output in the
container. `--table` gives one TSV line per symbol with its bounds, dimensions,
line share, strokes, faint share, weight, and coverage. Use a TSV path with
`--table`. It rejects an `--out` filename ending in `.json`. Measurements use
the PNG's alpha at its own resolution. The ink box and its width and height use
pixels at least half opaque, with the right and bottom edges exclusive. The
record reports the fraction of the full drawing line occupied and the top and
bottom offsets from each guide. The baseline is at 75% of the image height. The
other guides use the active note's font metrics, since the PNG does not store a
font.

Stroke widths are estimates from local ridges in an eight-neighbour distance
transform, reported as the minimum, tenth percentile, and median. The last two
count each ridge pixel by its width, so that the one pixel at the middle of a
solid shape outweighs the few of width 1 at its sharp corners. The narrowest gap
is the shortest horizontal or vertical run of ground with ink at both ends, or
null when none exists. Corners or holes can set that minimum. A distinguishing
stroke or gap can be elsewhere in the drawing. Weight is the median stroke width
divided by ink height. Coverage is the share of the ink box at least half
opaque.

Use `--row <y>` or `--column <x>` for runs of ink and ground along that axis, or
`--box <x0>,<y0>,<x1>,<y1>` for the shortest ground run between ink pixels in
that box. Use saved PNG coordinates starting at 0. The `end`, `x1`, and `y1`
coordinates are exclusive. The box result includes the direction, fixed
coordinate, and run bounds. Ties favour horizontal runs, then the first run in
scan order. With `--table`, requested local measurements are JSON cells in the
TSV. For one image and one selection, `--brief` prints only tab-separated runs
in coordinate order. Each line gives start, exclusive end, length, and `ink` or
`ground`. A box lists the runs along the row or column of its shortest gap,
clipped to the box. A box without a bounded gap prints no runs.

`--picture <file.png> [--ink light|dark]` measures a source picture in place of
saved symbols. It removes the typical colour of an opaque border and infers ink
polarity from that ground. With a transparent border it defaults to light ink
and weights luminance by alpha. Set `--ink` explicitly when needed. It gives the
same measurements, plus bounds, dimensions, and stroke widths divided by the
full picture height.

`--zoom <file.png>` writes one measured picture at 4× by pixel repetition, and
is refused with more than one saved name. The top and left rulers give the
original picture coordinates. The command creates the output folder if needed. A
saved symbol is 192 pixels tall and cropped to its ink's width. Its zoom also
shows faint font guide rows. Choose the saved symbol's row or column again on
its zoom, using its own coordinates.

`--against <prepared.png>` compares each named saved symbol with one example.
For different examples, repeat `--pair '<saved name>=<prepared picture>'`
without positional names or `--against`. `--ink` also applies to the prepared
pictures in either form. Both forms give `exampleWeight`, `weightRatio` (saved
divided by example), `solid`, and `weightMatch`. The comparison table gives ink
height and its fraction of the full picture height. Its weight columns start
with the ratio, then the match label. The label is `lighter` below 0.67,
`heavier` above 1.5, or `same` in between. `solid` names what is mostly solid:
`copy` (the saved symbol), `example`, or `both`, and is blank (`null` in JSON)
for neither. Ink is mostly solid when over half of its ink bounding box is ink,
or when its `weight` is over 0.25, which catches a solid shape that fills less
of its box, such as a triangle. For `both` the ratio is still available and the
match label is blank (`null` in JSON). Inspect the channels and holes on the
zoomed pictures.

In PowerShell, quote coordinate lists or pass four separate values.

```powershell
node test/hand-copy/session.ts run demo node measure.ts mark --box 4 8 20 48
```

## keep.ts

```sh
node test/hand-copy/session.ts run demo node keep.ts /out/symbols
```

Copies `.ink.png` files to the given folder (default `/out/symbols`) and `.md`
notes to `/out/notes`, whatever folder is given, keeping their paths within the
vault. Each run adds or replaces files and prints a count for each kind. It can
run repeatedly before the vault disappears at session stop. It takes one folder
at most, and refuses a second as it does a flag.

## reading/prepare.ts

`similar <folder> [--ink light|dark] [--top n] [--index <index.tsv>] [--hide-names]`
prints ranked look-alikes to standard output as tab-separated rows. Pass the
output folder from `session.ts examples demo . examples --hide-names` like this:

```sh
node test/hand-copy/session.ts run demo node reading/prepare.ts \
  similar /out/examples
```

In that folder it ranks the indexed, numbered pictures and ignores contact
sheets. A hidden index gives sheet numbers only. The optional
`--index <index.tsv>` can also pair source PNGs with an index, and
`--hide-names` then gives sheet numbers only, as a hidden index does. With no
index, it lists source filenames. Each pair gets one row. The default is five
candidates per picture. It ranks overall ink overlap and can miss pairs that
differ in one small mark. The `mirror` column marks a reflection with at least
95% overlap that beats the unreflected alignment by more than two percentage
points. The `view` column gives its direction (`mirrored` for left-right,
`flipped` for top-bottom). Exclude mirror pairs when choosing look-alikes for
the test. Readers can reverse the two items in a mirror pair.

`fonts` lists installed families covering the Canadian Aboriginal syllabics used
for Inuktitut. The first is the default control font.

```sh
node test/hand-copy/session.ts run demo node reading/prepare.ts \
  build /out/reading-plan.json /out/prep
```

`build <plan.json> <out dir> [--pixelated]` reads PNGs and writes `pictures/`
for Make ink, `sheets/` for readers, and `key.json` for scoring. Use a new or
empty output directory. A refused build leaves it as it found it. The plan
fields are:

- `examples` is the root path in the container. `ink` is `light` (default) or
  `dark`. `seed` (default 1) shuffles the sheets.
- `--pixelated` uses nearest-neighbour scaling for pictures and sheets. A plan
  can instead set `"pixelated": true`. A set may override that plan default. The
  command-line flag applies to every set.
- `sizes` can list `["letter", "line"]` to take the fractions from the active
  note font and record them in the key. It can also map `letter` and/or `line`
  to `{ "top": n, "bottom": n }`. Each number is a fraction of the surface
  height from its top. Use measured cap and baseline fractions for `letter`, and
  ascender and descender fractions for `line`. The prepared files are named
  `A1-letter.png` and `A1-line.png` for example. `pictureHeight` defaults to 600
  px. A prepared picture is as wide as its ink needs, up to 2.65 times its
  height, which is the widest picture the quick editor shows whole at that
  height. A symbol whose ink is wider at the size asked is refused, with its
  name and the widest shape that fits. The ink's height is never reduced to make
  it fit.
- For a single size, the original `line` box field also works, with optional
  `suffix` for the picture names.
- `sets` is an array. Each set has an uppercase one-letter `name`, a `folder`
  relative to `examples`, a `kind` description, a `symbols` array of objects
  with `file` and optional `kind`, and a `distractors` array. A set may override
  `ink`. The first symbol in set A is `A1`.
- A symbol's `file` and each distractor accept a filename or `{"sheet": 7}` for
  picture 07 on the example contact sheets. A symbol can also use `{"sheet": 7}`
  in place of its `file` field. Use sheet numbers for every picture to keep
  source filenames out of the key and tool output. Set `sheets` on the plan or
  set to locate the folder written by `examples`. It defaults to `sheets` beside
  the plan. The tool reads `names.tsv` for hidden names, or falls back to the
  index when it lists filenames. Set `names` to supply an explicit mapping file.
  Relative paths start at the plan's directory. Keep the mapping with the
  scoring material.
- `line` takes one-based indices into `symbols`, or
  `{"count": 6, "seed": 7, "include": [1, 3]}` to sample. The seed defaults to
  the plan's seed. Every ordinary symbol, each explicitly included index, and
  the clear control get a slot first. Each slot left goes to an ordinary symbol
  that has the fewest so far, so the ordinary symbols' counts differ by one at
  most. The count must cover the required slots. The tool shuffles the slots and
  records the order in the key.
- A symbol's optional `"absent": true` prepares its picture and keeps it off
  every candidate sheet. Its answer is 0. Sampled lines include it only when
  specified in `include`. A set's optional `clearControl` is the one-based index
  of a distinctly shaped on-sheet symbol. Sampled lines include it
  automatically. An explicit order must include it. The same absent picture and
  the same clear control can be reused in every set. The absent picture must
  stay off every set's candidate sheet.
- Optional `control` has `characters` (candidate string), `line` (the characters
  in the note, as a string), and optional `font` for the sheet. Use Canadian
  Aboriginal syllabics (U+1400 to U+167F) for the pixel measurements.

A candidate sheet shows each picture once. The build refuses a set that names
one source twice, as two symbols, two distractors, or one of each, and a control
whose characters repeat, naming the duplicates: only one of two candidates that
are the same picture could be the right answer. It refuses a control line with a
character that the control's characters do not hold.

## reading/ink.ts

```sh
node test/hand-copy/session.ts run demo node reading/ink.ts \
  /out/prep/pictures --note Symbols.md --shots /out/ink-shots
```

Reads a folder of PNGs. For each file it opens the quick editor, pastes the
picture, clicks Trace, Make ink, and Apply, and saves. Each ink is named after
its picture's basename and embedded in the vault note. `--note` selects the
vault note (default `Symbols.md`). `--only A1-letter,B2-line` selects names
without the PNG extension. Space-separated names also work, including in
PowerShell. `--shots <dir>` keeps each saved PNG enlarged 3× by pixel
repetition. Drawn and converted inks are both stored gray, with the shape in the
alpha channel. The shots and exported files show that gray. By default a note
paints the ink in its text's color.

The per-item report in `/out/ink-report.jsonl` records the ink coverage within
its bounding box and centre of mass relative to that box for the prepared
picture, its negative, and the saved symbol. A result closer to the negative is
opened again, converted with **Light ink** switched by pointer, and checked
again. Each invocation appends report lines. Use `--report <file>` to choose
another path. The console prints one line per item with its name and `ok`,
`corrected`, or `failed`. A failed comparison gives a nonzero exit status.

The tool types and clicks in the editor it opened, so it refuses to start while
an editor or dialog is open. When a symbol fails with its editor open, the tool
closes that editor and discards its drawing before the next symbol.

```powershell
$session = 'test/hand-copy/session.ts'
node $session run demo node reading/ink.ts /out/prep/pictures --only A1,B2
```

## reading/page.ts

Use `session.ts run <name> node reading/page.ts <command> ...`.

- `layout <key.json> <copies.json> [--out <layout.json>]` prints the layout for
  `Reading test.md`, with codes from the key's seed. It takes each slot's ID and
  order from the key. Map every displayed ID, including an absent item or clear
  control, to its saved copy. For one set, a complete `copies-letter.json` can
  map two hand copies, an absent item (A3), and a clear control (A4):

  ```json
  {
    "A1": { "name": "a1-letter-2", "method": "hand", "size": "letter" },
    "A2": { "name": "a2-letter-1", "method": "hand", "size": "letter" },
    "A3": { "name": "A3-letter", "method": "make-ink", "size": "letter" },
    "A4": { "name": "A4-letter", "method": "make-ink", "size": "letter" }
  }
  ```

  For a line-sized condition, make another copies file with the line-sized names
  and `"size": "line"`. Use the names that Make ink printed for A3 and A4. To
  compare copies typed without spaces, add these two entries to the generated
  layout's `lines`. Choose unused paragraph labels.

  ```json
  [
    {
      "label": "E",
      "type": "run",
      "template": "{label}. Letter copies {run} in a line.",
      "symbols": ["a1-letter-2", "a2-letter-1", "a1-letter-2"]
    },
    {
      "label": "F",
      "type": "run",
      "template": "{label}. Line copies {run} in a line.",
      "symbols": ["a1-line-1", "a2-line-1", "a1-line-1"]
    }
  ]
  ```

- `note <layout.json>` writes or replaces a vault note and opens it in Reading
  view and prints a reminder to use `page.ts edit` to return to Live Preview.
  The layout has a vault `path`, optional paragraph `template`, and `lines` in
  screen order. The default puts the code after "Code" and the items between
  "reads" and "here". A six-slot template can use:

  ```text
  {label}. Code {code} reads {1} {2} {3} and {4} {5} {6} here.
  ```

  Each line has a unique uppercase one-letter `label`, an optional `set`
  (defaults to the label), and a `code` of letters and digits. Give it `symbols`
  or a font-control `characters` string. A symbol slot can be a saved name
  without `.ink.png`, in the order recorded by the key. To change the order or
  group copies, give an object. It needs the saved `name` and an `id`, and can
  give the copy `method` (`make-ink` or `hand`) and the drawn `size` (`letter`
  or `line`). An object without an `id` is refused.

  ```json
  { "name": "saved-copy", "id": "A1", "method": "hand", "size": "letter" }
  ```

  A line's optional `sample` takes `count`, `seed` (default 1), and an optional
  `include` array of required slots. The slots left go to that line's `symbols`,
  each to one that has the fewest so far. Required slots and draws are shuffled
  together. Sampled matching lines require slot objects with IDs.

  A `"type": "run"` line places consecutive embeds without spaces in a paragraph
  of ordinary text that can wrap. A per-line `template` can set the prose with
  `{label}` and `{run}` placeholders, and `"separator": " "` puts a space, or
  several, between neighbours. Run lines are omitted from scoring and have no
  candidate sheet.

  Names must exist unambiguously in the vault. Resolved slots and embed size are
  stored in `/out/reading-layout.json` and survive a window reload. Each new
  note starts with plain embeds.

- `edit [<note path>]` opens an existing note in Live Preview, leaves the cursor
  at its end on an empty line, and prints a click point in window CSS pixels.
  The default is `Welcome.md`.
- `condition '<json>'` sets any of `fontSize` (CSS pixels), `theme` (`light` or
  `dark`), `symbolScale` (percent, such as 100, 200, or 400), and `textColor`
  (Boolean). It prints settings before and after the change. Use
  `condition --reset` to restore the values from the first `note` or `condition`
  call, including unsized embeds. `embedSize` rewrites the current test note's
  embeds as `![[name.ink.png|62]]` for a width of 62 CSS px, or
  `![[name.ink.png|64x72]]` for explicit width and height. Set it to null to
  restore unsized embeds. The width is the same for every embed and a
  width-by-height pair stretches the picture. Use `embedHeight` instead to give
  every embed the same height in CSS pixels, using its own width times that
  height divided by 192 and rounded. Set it to null or reset for plain embeds.
  Use `symbolScale` for the Ink size setting, which takes 50 to 400. The [note
  guide][notes] says Inkline honors explicit embed sizes and keeps baseline
  alignment. Obsidian shrinks an embed proportionally if it is too wide for the
  space. An explicit size can exceed the 400% limit of Ink size.
- `shoot <out prefix> [--dpr 2] [--enlarge 3] [--pad 12]` writes `<prefix>.png`
  at native size, `<prefix>-x<n>.png` if enlargement is above 1, and
  `<prefix>.json` with settings and per-slot measurements. It clears hover
  labels before capture and writes `<prefix>.layout.json` with the resolved
  slots and the actual condition. It prints that condition, including both embed
  size keys, and reports when it extends the capture viewport for a tall note.
  The options set the temporary pixel ratio (default 1), enlargement by pixel
  repetition (default 3), and crop padding in CSS pixels (default 12). The
  command reports wraps in coded paragraphs and run lines. It leaves the note in
  Reading view and prints a reminder to use `page.ts edit`.

The `shoot` measurement record has these fields:

- `pixelMethod` gives the ink threshold and the stroke and gap definitions.
- `condition` gives the font size, theme, symbol scale, text colour, embed
  sizing, and device pixel ratio.
- `image` gives the PNG dimensions, the CSS-pixel clip and capture height.
- `ground` gives the background as an RGB triplet.
- `wraps` gives paragraph labels and one-based `from` and `to` item numbers.
  These numbers are null if the paragraph wraps without an item boundary.
- `lines` gives each paragraph's `label`, optional `set` and `type`, and whether
  it `wrapped`.
- `lines[].fontSize` gives the text size in CSS pixels.
- `lines[].lineHeight` gives the text line height in CSS pixels.
- `lines[].xHeight` gives the font's x-height in screenshot pixels.
- `lines[].capHeight` gives its cap height in screenshot pixels.
- `lines[].code` gives the code text and its ink measurements.
- `lines[].characters` gives each font control character, box and measurements.
- `lines[].symbols` gives one record per displayed symbol.
- `lines[].neighbours` gives each adjacent pair of a line's symbols, in a run
  and in a line whose symbols stand apart.
- `neighbours[].from` numbers the first item in an adjacent pair.
- `neighbours[].to` numbers the second item.
- `neighbours[].wraps` says whether the next item starts a new row.
- `neighbours[].gap` gives the pair's horizontal ink-to-ink distance. It is
  negative for overlap and null across a wrap or without visible ink. When a
  symbol of a line has a `partGap` at least as wide as the line's smallest
  `gap`, `shoot` prints a line saying so, with both.

Each symbol record includes these fields. Font characters and codes carry the
measurements that apply to them. Lengths and positions are in screenshot pixels
unless indicated otherwise.

- `slot` gives the one-based item number within the paragraph.
- `name` gives the name of the saved copy.
- `id` gives the symbol's identity in the scoring key, when supplied.
- `method` gives the copy method, when supplied.
- `size` gives the drawn size, when supplied.
- `box` gives the embed's rectangle in the screenshot.
- `boxWidth` gives the embed width.
- `boxHeight` gives the embed height.
- `inkBox` gives the half-ink bounds, with exclusive right and bottom edges.
- `inkTop` gives the top row of the ink box.
- `inkHeight` gives the height of the ink box.
- `inkWidth` gives the width of the ink box.
- `centre` is the ink's centre of mass relative to its bounding box.
- `mass` is the sum of ink fractions divided by the bounding box area.
- `coverage` is the fraction of the ink box at least half ink.
- `partGap` is how far apart the ink's parts stand side by side: the widest run
  of columns without ink between its left and right edges, or 0.
- `faint` is the share of pixels above 10% ink that fall below half ink.
- `contrast` is the luminance contrast ratio between full ink and ground.
- `minimumStroke` gives the smallest estimated stroke width.
- `thinnest` gives the tenth percentile of estimated stroke widths, with each
  ridge pixel counted by its width.
- `median` gives the median of estimated stroke widths, counted the same way.
- `weight` is the median stroke width divided by ink height.
- `narrowestGap` is the shortest ground run bounded by ink, or null.
- `holes` counts enclosed ground areas. The count is rough at small sizes.
- `smallestHole` gives the smallest hole area in square pixels, or null.
- `lineHeight` is the rendered line box height, the embed height for symbols.
- `lineShare` is the ink height divided by that line box height.
- `textLineShare` is the ink height divided by the text line's height.
- `guides` gives the guide rows, with the baseline 75% down the symbol embed.
- `inkAgainstGuides` gives signed top and bottom ink offsets from each guide.
- `source` gives stroke widths and hole measurements from the saved PNG.
- `expected` gives those widths and the smallest hole area scaled to the embed.

In PowerShell 7, put JSON in single quotes. To pass a file instead, use
`condition '@/out/condition.json'`.

```powershell
$session = 'test/hand-copy/session.ts'
node $session run demo node reading/page.ts condition '{"embedHeight":96}'
```

[notes]: ../../docs/notes.md#how-symbols-show

## reading/brief.ts

```sh
node test/hand-copy/reading/brief.ts <note.png> <sheets dir> <reader dir>
```

Runs on the host or in the session. Copies the image and the set sheets to the
reader's folder under neutral names and writes and prints `brief.md`. With
`--enlarged <n>`, it describes the supplied image as enlarged n times. Supply
the enlarged PNG itself. `--layout <file>` maps paragraph labels to sheets and
omits run lines. Without it, sheets map to lines by label, with the font control
sheet last. `--sealed` requires a new output directory and writes a complete
packet with relative, neutral file names and no description of the condition or
enlargement. It does not invoke a reader.

## reading/reader.md

Template filled by `brief.ts`. It names the files and asks for one JSON object
keyed by each line's letter, with the read `code` and one `symbols` answer per
item. Each answer has candidate number `n` (0 for no match) and `sure` from 1
to 5. The scorer takes a line keyed `Line A` as line `A`, since the template
lists the lines so, and refuses a file that answers one line under both keys.

## reading/score.ts

```sh
node test/hand-copy/reading/score.ts <run.json> <out dir>
```

Use `score.ts init <key.json> <dir> --condition <name>=<shot prefix>` to write
`<dir>/run.json` and an empty answers folder for that condition. Repeat
`--condition` for each shot. The input paths are relative to the current
directory. Use `init --append` with the same key and new condition names to add
to an existing `run.json` while preserving its prior conditions and answers. A
second `init` without the flag refuses.

Scoring runs on the host or in the session. The run file points to the key and
an array of conditions. Paths are relative to that file. Each condition has
`name`, a `shot` prefix without `.json`, an `answers` directory with one JSON
file per reader, and optional `notes`.

```json
{
  "key": "prep/key.json",
  "conditions": [
    { "name": "base16", "shot": "shots/base16", "answers": "answers/q01" }
  ]
}
```

Writes `slots.tsv` with the identities, copy names, reader answers, and
measurements for each scored slot. `summary.md` reports raw counts for each
condition, then each unique symbol and set by copy method and drawn size.
Separate tables report 0 answers for absent items, whether the clear control was
found, and agreement within a reader on pairs of appearances of the same saved
copy from the same sheet. **Items counted** lists readers and lines where the
number of answers differs from the number of items shown. `Count difference`
gives `more` or `fewer`. Those reader-lines are excluded from positional scoring
and counted in `Miscounted lines` by condition and set. With several readers,
**By reader** shows each one's `Symbols right` and `Miscounted lines`, using
answer filenames such as `opus-1.json` or `sol-1.json` for reader names. Missing
answers do not count as 0.

A place of the font control is scored against the character the capture found
there, by that character's number on the control's sheet. The scorer refuses a
capture whose control line holds a character the sheet does not, naming the line
and the slot. It refuses a key whose candidate sheet holds the same source
twice, or the same control character twice, naming the duplicates: two
candidates that are one picture cannot both be the right answer.
