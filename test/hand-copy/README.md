# Copying symbols by hand: a test for agents

You are an agent. Someone has given you this repository and a folder of pictures
of symbols from a script that no font has. This recipe has you write six of
those symbols into notes with Inkline as a person with a mouse would: fit
Inkline's settings to the script, draw each symbol by hand at two sizes, use one
again, look at them at text size, try to rescue what failed, and leave packets
from which fresh readers can say what they can tell apart, at the script's size
and at larger ones. You report what was hard to draw, what was lost at text
size, and what helped. A run takes half an hour to an hour once the session is
up.

The recipe gates nothing. It finds difficulties so that they can be reported and
weighed. A run that finds none is a valid run.

## What a run can show, and what it cannot

It can show that a recorded sequence of input, on a recorded build, gave a
recorded result; that one setting kept a feature which another lost; and that a
named model, shown a picture, could or could not tell two shapes apart.

It cannot show how a person's hand moves or what a person's eye reads. The
hand's wobble is a made-up disturbance that stops the hand drawing perfect
lines; it is not a measured human hand. An agent's minutes are not a person's
minutes. Say so in the report, and report counts, not percentages of people.

Your own grade of your own copy sorts the copies; it is not a result. You know
what each symbol is, and you see what you meant to draw. In trials of this
recipe, agents passed copies that no fresh reader could match, and failed copies
that every reader matched. What can be told apart is settled by readers who do
not know the answers, from the packets of step 9. Readers differ among
themselves too: in a trial, two sets of readers given the same packet differed
by four answers in 54. Treat a smaller difference between two packets as none.
Readers have faults of their own as well. In trials one model returned seven
items for a line of eight on every script, two models answered a mirror pair the
wrong way round, and the best model read at one size what another could not read
at twice that. So readers of more than one model answer each packet, and their
results are reported apart.

## Rules

1. **The examples stay private.** Pictures of a game's or a book's script are
   usually someone's copyright, and the notes about them are their owner's.
   Everything made from them stays in your output folder: prepared pictures,
   sheets, screenshots, saved copies, stroke lists, names, meanings. None of it
   goes into this repository, a commit, an issue, a pull request, or a report
   for anyone but the person who gave you the folder. Outside the output folder,
   describe a symbol by its shape, such as "a solid square with a notch", and
   show a finding with a drawing you invented. Looking is not publishing: open
   the pictures and your own screenshots with your image viewing as often as you
   need. A run in which you did not look is not this test.
2. **Drawing is by hand.** A drawing changes only through pointer and key input
   sent by the hand, and so do Inkline's settings in step 3, which a person
   changes in Obsidian's settings. Page evaluation is for setting up and
   measuring: reading where things are, changing how a test note is shown
   between conditions, writing the text of a test note. Never to draw, and never
   to change a saved symbol.
3. **Copy by eye.** Place each stroke from what you see: the example's picture,
   and a look at the editor. Judge where a stroke goes against the guides and
   the ink already drawn, as a hand aims by eye, and read that place off the
   rulers of the editor's look. Do not compute a stroke from measurements of the
   example's file, and do not write a program that turns a picture into strokes.
   A position read off the example's enlarged picture and scaled into the window
   is computed too. That is tracing by machine: its copies are more exact than a
   hand's, and its strokes, undos, and looks say nothing of what copying costs.
   Counting is not computing: where a script is built on a lattice, count its
   units on the example and on the editor's grid, as a person does. Measuring
   the example is for the contract of step 2 and the grades of step 5 only. A
   look counts once you have opened it: a command ends at a look, and the next
   command is written after you have seen it. Draw no more than three strokes or
   shapes between two looks you have seen. An attempt sent as one command, from
   opening the editor to saving, would be drawn blind, whatever looks it holds.
   The hand holds you to this: it refuses a stroke that no look came before, a
   fourth stroke or shape since the last look you saw, and a save that no look
   came before. Step 4 says what a refusal looks like.
4. **Look before you go on.** After anything that changes the screen (a command,
   a save, a dialog, a question, a change of layout), look, and only then act.
   Input sent at a screen that is not there is lost, or lands on something else.
5. **Decide what success is before you draw**, and do not change it after.
6. **Keep the failures.** An attempt that went wrong, could not be finished, or
   could not be saved stays in the records and in the counts.
7. **Post nothing** unless the person you work for has told you to.

## What you need

- Docker, and Node.js 24 on the host. The tools need nothing from npm.
- This repository, checked out.
- A folder of example pictures of one script: PNG files, one symbol each. If you
  were given several scripts, each in a subfolder, run the recipe once for each,
  in a session and an output folder of its own, or say which you left out. If
  you have none, make invented ones with
  `node test/hand-copy/synthetic.ts <folder>` and use those: the run is then a
  trial of the recipe, and everything in it can be published.
- An output folder outside the repository. Below it is `<out>`; inside the
  session it is `/out`, and the examples are `/examples`.

[TOOLS.md](TOOLS.md) describes every tool, action, and flag. This recipe says
what to do with them. Its commands are written for a POSIX shell; in PowerShell,
write each on one line. [TOOLS.md](TOOLS.md) shows how lists and JSON are
written there. A command that begins `session.ts run copy node` runs its tool
inside the session, where Obsidian is: the tools that measure a picture or read
the page fail with a refused connection when started on the host.

## 1. Start

Build the image once, from the repository's root, and start a session:

```sh
docker build --file test/e2e/Dockerfile --tag inkline-hand:base .
node test/hand-copy/session.ts start copy --out <out> --examples <folder>
node test/hand-copy/session.ts env copy --out <out>/environment.json
```

To test a build of your own, add `--plugin <dir>` to `start`, naming a folder
that holds the built `main.js`, `manifest.json`, and `styles.css`.

The session is a disposable vault in Obsidian, with Inkline, on a virtual
screen. Obsidian itself is downloaded into a Docker volume the first time. The
environment record names the build you are testing; keep it with the run.

`start` prints the time the session came up and writes it to
`<out>/session.json`. Building the image does not count. Ask the clock how long
you have been at it; do not work it out from two clocks, which may not be in the
same time zone:

```sh
node test/hand-copy/session.ts clock copy
```

It prints the minutes since the session came up and the minutes left of an hour,
and names the files that the steps leave and your output folder does not hold
yet, each with its step. The hour is a limit, and no reason to stop early: a run
that looks after every command can draw its twelve copies in a quarter of an
hour and be done in half an hour, and a slower one uses the whole hour. Go on
while the clock leaves time. When the hour is up, stop adding conditions, and
report what you did not get to. Time is a reason to leave a step out only when
the clock gives it: run the clock before you leave one out, and put its line
beside that step in the report. A run that has done every step is finished,
however much of the hour is left.

Open the note you will draw into, once the environment record is written. The
record reads the note that is open, so the two commands run one after the other
and never at the same time:

```sh
node test/hand-copy/session.ts run copy node reading/page.ts edit
```

It opens the **Welcome** note for editing, puts the cursor on an empty line at
its end, and prints where. Take a screenshot with the hand's `shot` action and
check that the note is in front; the text cursor blinks, so a screenshot may or
may not show it. From here on, everything you do to a drawing goes through
`session.ts hand copy <file>`.

## 2. Choose six symbols, and say what each must keep

Prepare the folder, so that you can look at it. Do not list or open the folder
yourself before that: its file names may say what the symbols mean.

```sh
node test/hand-copy/session.ts examples copy . sheets
```

For a large folder, add `--sample <n>` to take that many pictures spread evenly
over it, or `--match <regex>` to take a part of it, and say in the report which;
"most detailed" and "nearest" below then mean among the pictures you took. Add
`--hide-names` unless you were told that the file names say nothing of what the
symbols mean: the sheets and the tools then show numbers only, in an order that
says nothing of the files', so that you choose by shape and not by meaning. For
pictures drawn in pixels with hard edges, add `--pixelated`, which enlarges them
without smoothing; leave it out where the edges are soft, and for a folder that
mixes the two. Look at the sheets. The command says whether the folder has a
README, and names it: read one if it is there, since it may say how the pictures
are meant to be seen. If you hid the names, read it for that, and do not look up
in it what a picture means. Many are light shapes on nothing, and some are
shapes cut out of a solid block. For a script cut out of a block, the block is
the symbol: you will draw the block and cut its channels out of it, unless the
folder's notes say otherwise.

Choose **three pairs of near look-alikes**: two symbols that a reader could
confuse. [TOOLS.md](TOOLS.md) gives the `reading/prepare.ts similar` command
that lists candidates by how much their ink overlaps; choose by eye, since
overlap misses the small mark that carries the difference. Do not take two
symbols that are mirror images of each other, which the command marks `mirror`:
reader models answer those the wrong way round, and that says nothing about
Inkline. A pair that is nearly a mirror image, alike but for the thickness of a
part, reads the same way: take one only where the script has no other pair of
its kind, and say so in the report. Nor take a picture's exact repeat, which
some folders hold, as the other of a pair or as a distractor: nobody can tell
those apart. A row whose `view` says `mirrored` or `flipped` scored as it did
with one of the two turned over, so look at that pair as it stands before you
take it. Where the script has them, take one pair of each kind:

- a few marks with space between them;
- many lines close together;
- solid shapes with narrow gaps, notches, or holes.

One of the three is the most detailed pair you can find, since that is where the
limits show: the pair with the most separate parts, and the narrowest gaps for
its height; where those two disagree, the narrowest gaps decide. It has to be a
pair. A symbol with no near look-alike cannot be taken for another, so readers
learn nothing from it, however detailed it is. If the most detailed symbol of
the script is such a one, say so in the report, and take the most detailed
symbol that has a look-alike. Two detailed symbols that do not look like each
other are not a pair. Another of the three is ordinary for the script, since
three hard pairs say nothing about what is typical. If a kind is missing, say
so; do not stretch the claim to a whole script.

The recipe copies single symbols, each fitted to the guides by its own ink. If
the script builds its signs from parts that share one cell, a short part comes
out as tall as a whole sign, and how the parts combine is not tested. Say that
in the report too. A sign that is short in its script, as a dash is beside a
capital, is another matter. Where the pictures share one frame, so that the
heights of their ink compare, keep it short: give the tallest of your six the
size's full height, and the short one its share of that, on the rows where it
sits in its picture. Write the share into its contract. Where the pictures were
each cut to their ink, the sizes between signs are not known: say so.

For each of the six, write its **feature contract** in `<out>/contracts.md`
before you draw anything. Measure on the prepared picture; do not guess.

- The two to four features that tell it from its pair and from the others: how
  many bars, openings, holes, dots, or ticks, and where. For a shape cut out of
  a block, they are its channels and holes. Count them on the enlarged picture
  of the command below: a contact sheet is too small to keep close lines apart.
- For each of those features, the gap or the mark that carries it, as a share of
  the height of the symbol's ink, and the row or column of the picture where you
  measured it. Each feature gets a measurement of its own, taken through that
  feature: the narrowest gap of a whole picture is usually a corner, and one
  column down the middle misses what lies beside it.

  ```sh
  node test/hand-copy/session.ts run copy node measure.ts --table \
    --picture /out/sheets/<number>.png --zoom /out/looks/<number>-zoom.png
  node test/hand-copy/session.ts run copy node measure.ts \
    --picture /out/sheets/<number>.png --row <y> --brief
  ```

  The first writes the picture enlarged, with rulers in its own pixels, so that
  you can choose the row or column, and prints one line of a table; the second
  lists the runs of ink and of ground along the row. A feature's share is its
  run's length divided by the `height` in that line, which is the height of the
  ink. The picture itself is taller than its ink by a border.

- Which way up it is, and whether a mirror image would be a different symbol.
- Whether the light part or the dark part of the picture is the symbol.
- Its **weight**: which parts are solid and which are lines, as you see them,
  and how thick a line is against the height of the ink, which the first command
  above prints as `weight`.
- For a sign that is short in its script, its share of the tallest sign's
  height, as above.

A copy succeeds when those features are there and its weight is of the same
kind. A neat copy with the wrong number of holes has failed, and so has a solid
block copied as a thin outline with every opening counted right. A rough copy
with every feature has not.

End `contracts.md` with the list of the twelve copies you owe, six symbols at
two sizes, by the labels you will give them (`a1-letter`, `a1-line`, and so on),
and tick them off as they are saved. If an attempt shows that a contract was
wrong, such as a miscounted bar, leave its text, add the correction below it
with the time, and say so in the report. Take every time you write down from a
clock or from the hand's log, never from memory.

## 3. Fit the settings to the script, once

Inkline's settings hold for the whole vault, and the editor has no button for
them. A person sets them for the script they are working on and leaves them. Do
the same.

1. **See what the editor offers.** With the cursor in the note, open the editor
   for a first symbol, `trial-1`, show the grid, and look at the whole window:

   ```json
   [
     { "label": "trial-1", "note": "first contact: the editor as it opens" },
     { "hand": { "wobble": 3, "seed": 1 } },
     { "key": "Mod+P" },
     { "type": "Inkline: Insert symbol" },
     { "key": "Enter" },
     { "waitFor": "editor" },
     { "type": "trial-1" },
     { "key": "Enter" },
     { "key": "G" },
     { "look": "/out/looks/editor.png", "clip": [0, 0, 1594, 976], "scale": 1 }
   ]
   ```

   The label names what follows in the hand's log, and `hand` gives the hand its
   wobble. The editor opens with the cursor in its name field, where single keys
   are typed and choose nothing, so the name goes in first; `Enter` there goes
   to the drawing, and `G` shows the grid (`Shift+G` in a release before 1.4.0,
   where `G` is Guides). Then:

   ```sh
   node test/hand-copy/session.ts geometry copy --table
   ```

   It prints where the drawing area, the guides, and the controls are, how wide
   each brush is in the editor, the rows and columns of the grid, and how wide
   each brush and how tall a symbol will show in a note at 16 px and at 12 px
   text. Hold that against your contracts: the thinnest line and the narrowest
   gap of the script, at each of the two sizes of step 4.
   - A gap stays open only while the centre lines of the strokes on its two
     sides are more than a brush's width apart. The gap that shows is that
     distance less the brush's width.
   - The grid's rows pass through the baseline and through each guide that is
     turned on, and the space between two neighbouring guides is divided evenly.
     So with every guide on, the rows above the x-height need not be as far
     apart as those below it, and a script built on one even lattice may want a
     guide turned off. The dots stand on the corners of the cells.

   Press `G` again to hide the grid, and leave the editor open.

2. **First contact.** In that editor, which is again as it opened, copy the most
   detailed of your six symbols once, about as tall as a capital letter, and
   save it with `Mod+Enter` (step 4 says how to draw and save). Keep the brush
   it opened with, which is one of the settings you are about to weigh; the
   tools are yours to choose. This is what someone gets before they change a
   setting.

3. **Decide, for the script**, and write each choice and its reason in
   `<out>/settings.md` before you change anything. Keeping a default is a choice
   too.
   - **Brush size**: the size each editor starts with, for every tool. The
     table's `Brush weight` line gives each brush's width as a share of the
     ink's height, at `letter` and at `line`. It is the same measure as the
     weight in your contracts, so the brush whose number is nearest draws lines
     about as thick as the example's. The two sizes seldom want the same brush,
     since a `line` copy is nearly twice as tall: set the brush of the size you
     will draw most, and change it in the editor for the other. The weight of a
     solid block chooses no brush: such a script is drawn with filled shapes,
     which want the thinnest brush at both sizes, as step 4 says.
   - **Grid size**: how many cells span the x-height, from 2 to 10. More cells
     suit a script of many small parts.
   - **Guides**: which of the font's lines show. The grid's rows pass through
     them, so the choice shapes the grid too.
   - **Symbol size**: how tall every symbol shows in a note, from 50% to 200%. A
     script that takes all of 200% leaves no larger setting to try: steps 8 and
     9 say what to do then.

   `docs/settings.md` describes them. Two limits no setting moves: the thinnest
   brush can be thicker than the script's lines at one of the two sizes, and the
   thickest can be thinner than its broad parts. Write either down as a finding,
   with the numbers, and go on; step 4 says how to draw a broad part.

4. **Set them by hand**, once `settings.md` says what you chose and why. Saving
   `trial-1` closed the editor. Give the hand the label `settings`, so that the
   attempts table shows what this step cost, press `Mod+,`, and look. Obsidian
   opens its settings in a window of their own, so begin each command that acts
   there with `{ "window": "Settings" }`, which waits for that window;
   coordinates and looks are then that window's. While it is open, each of the
   two windows has half the screen's height, so its lists need scrolling. The
   list on the left scrolls apart from the settings beside it: roll the wheel
   with the pointer over that list until the heading **Community plugins**
   shows, and click **Inkline** under it. Change each setting, looking before
   each click and after each change. A command that ends in the main window
   while the settings are open warns that another window is open, which is as it
   should be until you close them.
   - A list of choices, such as Brush size, opens on a click and is then worked
     with the arrow keys and `Enter`. The open list does not show in a look, and
     a click on one of its choices does not reach it. Look at the control's
     value after `Enter`: if it has not changed, the click missed the control,
     and `Enter` may have pressed another button.
   - A slider moves with the left and right arrow keys once its thumb has been
     clicked: Symbol size by 5% a press, Grid size by one cell.

   Close the settings with the close button at the top right corner of that
   window, since `Escape` can leave it open. The result of that command says
   that the hand is back in the main window, and how large the window is. A
   warning after it that names a window still open means that a click opened
   another one, such as Help. Begin a command with
   `{ "window": "<the start of the title the warning gives>" }`, look, and close
   that window by its own close button. Then record the build's settings again:

   ```sh
   node test/hand-copy/session.ts env copy --out <out>/environment-fitted.json
   ```

   It names the starting brush as `brushSizeName`. If the record carries a
   warning that a window is still open or that the main window is not its full
   size, close the window it names and record again. The table of part 1 changes
   with the settings. When you open the editor for your first copy in step 4,
   press `G` and print the table again: step 4 uses that one.

5. **Keep them** for every symbol of the run. Choosing a brush, Shift, the grid,
   Snap, or Zoom in the editor is ordinary drawing and is free. Going back to
   the settings for one symbol is not: if a symbol needs a setting other than
   its script's, write that down as a finding and draw it with the script's. The
   one exception is a rescue in step 8, which says that it changed a setting.

While you draw, the line of text under the drawing shows the symbol among
letters. As this is written, it shows the symbol at Symbol size 100% whatever
the setting ([#534](https://github.com/viell-dev/slop-inkline/issues/534)), so
judge fine detail from the note after saving. If your build's line follows the
setting, say so in the report.

## 4. Copy each symbol by hand, at two sizes

Each symbol is copied twice, at two sizes within the line:

- **`letter`**: the outer edge of its ink reaches from the baseline to the cap
  height, like a capital letter;
- **`line`**: the outer edge of its ink reaches from the lowest guide (the
  descender) to the highest (the ascender), filling the line.

Keep the symbol's proportions at both: a `line` copy is the `letter` copy
enlarged, gaps and all. That takes a thicker brush at `line`: choose the brush
for each size from the table's `Brush weight` line, and change it with its key
(`1` to `4` for S to XL, which are 6, 12, 18, and 24 drawing pixels; in a
release with the numbered scale, `−` and `+` step down and up it, and its Size
field takes any width on it). Copy half the symbols at `letter` first and half
at `line` first, so that practice does not favour one size. Three symbols at
`letter`, then all six at `line`, then the other three at `letter` does that
with two changes of brush.

The rules of every command, in short; the rest of this step says how and why:

- The label comes first. No stroke is sent until a command under the label has
  ended with a look, and you have opened that look.
- A command draws at most three strokes or shapes, and ends with a look.
- A shape that is being placed is ended before the look: a polygon with a click
  on its last corner, a path with Finish path. `Esc` drops it.
- Look after the last stroke, and save in the command after that:
  `Mod+Shift+Enter` to go on with the same tools, `Mod+Enter` otherwise.
- The label changes only once that look has been taken.

**An attempt is several commands.** Each ends at a look, and you write the next
one after you have opened that look. The first command names the attempt, sets
the hand with a seed you have not used before, opens the editor, names the
symbol, and looks. The label's note says what you mean to do:

```json
[
  { "label": "a1-letter-1", "note": "S, grid off; outline first" },
  { "hand": { "wobble": 3, "seed": 11 } },
  { "key": "Mod+P" },
  { "type": "Inkline: Insert symbol" },
  { "key": "Enter" },
  { "waitFor": "editor" },
  { "type": "a1-letter-1" },
  { "key": "Enter" },
  { "look": "/out/looks/a1-letter-1-0.png", "clip": [325, 395, 944, 330] }
]
```

The editor opens with the cursor in the name field, so the name goes in first;
`Enter` there goes to the drawing, where single keys choose tools. A letter sent
while the name field has the focus again, as `Tab` can give it, is typed into
the name, and a symbol renamed so makes Obsidian ask about its links when it is
saved. The label comes before the look, or the look is counted for the attempt
before. The clip is the drawing area with a margin, as `geometry --table` gave
it; a smaller one around the part you are working on does as well. A look of the
whole window, enlarged twice as looks are, is a picture of 3188 by 1952 pixels:
ask for the area you need. A look counts for the rules above when its picture
holds the drawing or a part of it, in the main window with the editor open. One
of the toolbar alone, of a note, or of the Settings window is taken, and counts
for nothing; neither does one with a question of the editor's, or its Help, over
the drawing. The hand warns when a picture of the editor shows none of its
drawing.

A look has rulers along its edges, numbered in window coordinates: read
positions off the rulers, not off the picture's own pixels, which the rulers'
band and the enlargement shift. A stroke sent to a place read off the pixels
lands beside the drawing and draws nothing; the hand warns when one began there.

**The hand refuses to draw blind.** It does not touch the drawing until a
command under the attempt's label has ended with a look. It stops at a fourth
stroke or shape since the last look that ended a command. It does not save a
drawing that has had no look since its last stroke: not by Save or Next, clicked
or pushed with `Enter` or `Space` while one has the focus, not by their keys or
`Mod+S`, and not by the Save that the editor offers when you close it with
changes. It names the action it refused, and carries out neither that one nor
those after it in the command; what came before it stands, and the editor is as
that left it. So a command that opens the editor and draws stops at its first
stroke, with the editor open: open the look, and send the strokes in the next
command. A click is asked about before each of its presses, and stops before one
that the hand refuses, with the presses before it sent. The second press on a
symbol in a note opens its editor, and a third would draw there. On the drawing,
each press with the pen draws a dot, so a double click after two strokes draws
the third and stops; the two presses that end a polygon on its last corner make
one shape, and count as one. A refusal costs the command and nothing else, and
the attempts table counts it.

Two more refusals keep a look with the attempt it belongs to:

- **A polygon or a path that is still being placed is not saved.** Saving would
  make it ink, and no look could follow that. End the polygon with a click on
  its last corner again, or with `Enter`. A path takes two: the first `Enter`
  ends it, and the second makes it ink, which Finish path does in one click.
  Then look, and save. `Enter` reaches the shape only while the drawing has the
  focus, which a question of the editor's takes from it. `Esc` drops a shape
  that is being placed, and the hand never refuses it.
- **The label does not change while its drawing waits for a look**, or while a
  shape is being placed: a look under the next label would not count for this
  one. Look first, and then change the label. To give an attempt up, close the
  editor without saving, and change the label after that; the table then shows
  that attempt as `blind`, which it is.

The hand waits for a save to end before it goes on, so what follows a Save and
close, or a Save and next, that went through finds the editor closed, or holding
the next drawing. `Mod+S` leaves the editor open, and so does a save that failed
or that asks first. A command can also end with an error, where the hand cannot
know what an action did: when a save has not ended after ten seconds, or when a
press reached an editor that the hand had not read. That is one that was not
open yet as the hand read the window, which `{ "waitFor": "editor" }` before the
first press prevents, or one that opened on a draft that was kept, with strokes
in it already. The attempts table counts such an action as `failed`, and the
hand draws, saves, and changes the label again only once a look has been seen.

A stroke is as wide as its brush, so a stroke drawn along a guide reaches half a
brush past it. `session.ts geometry copy` gives, for the brush in use, the
centre lines that put the ink's outer edge on the guides for `letter` and for
`line`. Run it again after you change the brush. A shape drawn with a shape
tool, filled or not, reaches half its brush past its corners as well, so the
same centre lines hold for the corners you click.

**Draw**, stroke by stroke:

1. Open the example's prepared picture and look at it, as you would look at a
   game in another window. Never put it into the editor.
2. In the look your last command ended with, find where the next stroke goes,
   and say which stroke you mean to draw and where, in window coordinates read
   off that look.
3. Draw it, move the pointer off the drawing, and take a ruled look, in one
   command:

   ```json
   [
     {
       "stroke": [
         [452, 630],
         [455, 560],
         [451, 494]
       ]
     },
     { "move": [300, 800] },
     { "look": "/out/looks/a1-letter-1-1.png", "clip": [325, 395, 944, 330] }
   ]
   ```

4. If it is wrong (in the wrong place, closing a gap, joining what should not
   join, too thin or too heavy), undo it with `Mod+Z` and draw it again or
   another way. Write down why. Undo takes back the last stroke first, so a
   fault you see late costs every stroke after it.

Up to three strokes that touch nothing can share a command and its look: plan
them from one look, draw them, and look. No command draws more than three
strokes or shapes, however simple the symbol: a symbol of six strokes takes two
commands at the least, and the second is planned from the look that ended the
first. A freehand stroke that must meet another, close an outline, or keep a gap
gets a look of its own; a small mark of two or three short strokes can be drawn
whole and then looked at enlarged. A gap of a pixel or two shows only in a look
of a small area, about 60 pixels across, enlarged five times (`"scale": 5`). To
start a stroke on ink that is already there, move, look at the brush's circle in
an enlarged look, and then press `"here"`.

**Tools.** Use what the editor offers, as someone who has read `docs/drawing.md`
would: the brush sizes, Shift for straight lines, the grid, Snap, Flat ends,
Zoom, the shape tools, the Path tool, Toggle fill (`Shift+B`, or `B` before
1.4.0) for solid shapes (it works once a shape tool is chosen), Erase to cut a
gap, Clear (`Mod+Delete`, or `Delete` in a release before 1.4.0) to start the
drawing again. Say which you chose for a symbol, and why.

- The tool column holds one chosen tool. **Draw** (`D`) and **Erase** (`E`) draw
  freehand; **Ellipse** (`O`), **Polygon** (`L`), and **Path** (`P`) draw their
  shapes. A release before 1.4.0 has Draw on `P`, Polygon on `Y`, and Path on
  `A`; the editor's Help lists the keys of the release in hand. A shape tool
  stays chosen after its shape is drawn, and through Next, until you choose
  another. A stroke sent while Polygon is chosen is not a stroke: its two ends
  become corners of a polygon. Each shape keeps its own Toggle fill and Toggle
  erase, in its settings row above the drawing; with Toggle erase on, the shape
  takes ink away. The `Tool` line of `geometry --table` names the brush and the
  shape, as `pen, polygon` or `eraser, freehand`. Before a freehand stroke that
  follows a shape, press Draw's key or `E`, and see in the look that the stroke
  came out as one. A release from before the tool column has **Pen** (`P`) and
  **Eraser** (`E`) instead, which choose between drawing and erasing and leave a
  shape tool on, and there a shape's key turns it off again.
- With **Shared brush size** on, the default, every tool uses one brush size,
  and a size key sets it for all of them. With it off, each tool keeps its own,
  so choose the tool first and its size after. A release before it has two
  sizes: Draw and the shapes that add ink share one, and Erase and the shapes
  that take ink away share another.
- After Zoom (`Z`), press `F` and look: Zoom enlarges the middle of the view,
  and a symbol drawn at the left can be outside it until Fit brings it back.
- A solid shape filled by scribbling with Draw must be checked in an enlarged
  look for slivers left open.
- A part broader than the thickest brush is a filled shape, not a stroke: choose
  a shape tool, turn Toggle fill on, and take the thinnest brush, so that the
  shape reaches least past the corners you click.
- The hand goes straight from each point of a stroke to the next. Give a curve a
  point every 10 to 15 pixels: with fewer it comes out with corners.
- A fast stroke rounds a sharp corner, however many points it passes through.
  Polygon keeps the corner.
- The hand's wobble moves each click as it moves a stroke, so the sides of a
  polygon tilt a little unless Snap puts its corners on the grid.
- A click within the brush's circle of a polygon's last corner ends the shape
  there, left open, and one within it of the first corner closes it. So no side
  of a polygon can be shorter than that reach, which in the editor is about 6
  pixels with S, 10 with M, 14 with L, and 19 with XL: a step of 8 pixels cannot
  be clicked with M, and can with S. While a side still follows the pointer in a
  look, the shape is not finished; when none does before you meant to finish, it
  ended early.

**On the grid.** The grid (`G`) is a guide: nothing goes on it until **Snap**
(`S`) is on too. Snap then puts each point placed on the nearest dot: a stroke's
start and end, a shape's corners, and a path's points. It is off in an editor
opened with the command, and hiding the grid pauses it. Shift is separate: held
through a whole stroke, it draws one straight line from the first point to the
last, whatever lies between, so a shape with corners is not one stroke with
Shift held. Draw it with **Polygon** (`Y`), with Snap on, clicking each corner.
The hand sends Shift with a click as `{ "click": [x, y], "shift": true }`, and
with a stroke as a list with a value for each of its points, as
`"shift": [true, true]`. A click on the first corner closes the shape:

```json
[
  { "key": "S" },
  { "click": [445, 635] },
  { "click": [445, 525] },
  { "click": [534, 525] },
  { "click": [534, 635] },
  { "click": [445, 635] },
  { "move": [300, 800] },
  { "look": "/out/looks/a1-letter-1-2.png", "clip": [325, 395, 944, 330] }
]
```

Read each dot's place off a look with the grid shown, and aim at the dot: Snap
puts a click on the nearest one, and a click aimed halfway between two rows can
go to either. The corners of one shape can share a look when each aims at a dot.

A stroke's round end passes its dot by half a brush. **Flat ends** (`T`) stops
an end that Snap put on a dot flush with the row through it. It cuts along rows
only: the ends of a level stroke stay round. Shapes are never cut, so a polygon
still reaches half a brush past its corners.

**From one attempt to the next.** An editor opened with the command starts over:
the grid and Snap off, Draw chosen, every shape's Toggle fill and Toggle erase
off, and every tool's brush at the size of the settings. **Next**
(`Mod+Shift+Enter`) saves the symbol, puts it in the note, and opens an editor
for the following one that keeps the grid, Snap, Flat ends, the tool chosen,
each shape's toggles, Zoom, and each brush's size: after an attempt that ended
with Erase, press `P` before you draw. So a switch that is not as you left it
was most likely reset by an editor opened with the command, or pressed twice.
Read the hand's log before you report it as a fault of Inkline. When the
following attempt wants the same tools, end with Next, and begin the following
attempt in the same command:

```json
[
  { "key": "Mod+Shift+Enter" },
  { "waitFor": "editor" },
  { "label": "a2-letter-1", "note": "as a1: filled polygon on the dots, S" },
  { "hand": { "wobble": 3, "seed": 12 } },
  { "type": "a2-letter-1" },
  { "key": "Enter" },
  { "look": "/out/looks/a2-letter-1-0.png", "clip": [325, 395, 944, 330] }
]
```

The following editor opens with the cursor in its name field, as the first did.
Draw nothing in that command: check in its look that the drawing is empty, and
plan the first stroke from it. Symbols saved with Next stand side by side on one
line of the note, which does no harm here.

**Save** the last attempt before a change of tools, and any attempt you want to
see in the note, with `Mod+Enter`. Wait with `{ "waitFor": "note" }`, and take a
screenshot of the whole window, with `"scale": 1`, to see that the new copy is
there; an enlarged look of its place shows its detail. Saving closes the editor
and puts the symbol where the cursor was; press `End` and `Enter`, so that the
next one stands on a line of its own. Send those two keys in the following
attempt's first command, after its label and before `Mod+P`, so that the table
counts them as that attempt's setup. An attempt you could not finish or save is
recorded as that.

**Attempts.** If the result does not meet the contract, make up to two more
attempts. Before each, name the one thing you change, and why. The weight of a
copy shows in step 5's table and not in the editor, so measure a saved attempt
before you decide on another. Stop at three attempts for a symbol and size,
whatever the result. Do not spend attempts on what no attempt can mend: marks
closer together than the thinnest brush is wide, at that size, are a finding. An
attempt lost to the tools and not to the drawing, such as strokes that a shape
tool left on turned into corners, is written down in `friction.md` with its
label, and does not count among the three.

**The grid, once.** When the twelve copies are saved, take the symbol whose
strokes lie most regularly and draw it once more the other way. There are two
ways: the grid shown (`G`) with Snap on (`S`), which puts strokes and corners on
its dots; or the grid hidden. The grid shown without Snap moves nothing, and is
not a third. Do it at the size that cost more attempts or undos, or at `line` if
neither did. Label it `<symbol>-<size>-grid`. The two attempts, side by side,
say what the script's Grid size is worth. The grid changes the way of drawing
too, strokes into corners placed one by one, so say which differences come from
that. Take the dots nearest to where the first copy has its corners and the ends
of its strokes. A curve keeps only its ends on the dots, unless Shift held
through a stroke makes it straight. A corner on a guide's row puts half a brush
of ink beyond the guide, so the copy on the grid comes out a few pixels taller:
that belongs to the grid, and is not a fault of the copy.

**Record as you go.** The hand writes `hand-log.jsonl` itself, and the attempts
table comes from it:

```sh
node test/hand-copy/session.ts run copy node costs.ts \
  --attempts /out/attempts.tsv
```

It gives, for each label, the strokes, shapes, undos, and looks, the clicks and
keys spent on setting up before the first stroke or shape (`setupClicks`,
`setupKeys`), the most strokes and shapes drawn between two looks you had seen
(`mostBetweenLooks`), the hand's time, and your note. `refused` counts the
actions the hand would not carry out. The `blind` column says `yes`, with the
reason, for an attempt that was not copied by eye all the same:

- no look under its label ended a command before its first stroke (a look in the
  same command as a stroke was not seen before the stroke was sent);
- no look came between its last stroke and the closing of the editor, as when
  the editor was closed without saving;
- more than three strokes or shapes were drawn between two looks that had been
  seen.

Step 5 does not grade a blind attempt. Draw it again under a new label; that
does not count among the three attempts. Run `costs.ts` after your first two
attempts, so that a habit shows before it has cost twelve, and ask the clock
then: two attempts say how long twelve will take. A row with no drawing in it,
such as `settings`, has `n/a` there.

Write `<out>/friction.md` yourself: for each attempt, what you wanted to do and
could not, what you undid and why, what the editor did that you did not expect,
and what you looked for and did not find. Record what you had to do differently
to get the drawing you wanted, even when the copy succeeded. Write it when it
happens. Attempts that went the same way can share an entry. Leave deliberate
fault tests, such as forcing a reload mid-edit to exercise recovery, to a
separate test.

## 5. Grade the structure and the weight

Copy the saved symbols out of the vault, so that you can look at the files, and
measure them against their examples:

```sh
node test/hand-copy/session.ts run copy node keep.ts /out/symbols
node test/hand-copy/session.ts run copy node measure.ts --table \
  --pair a1-letter-1=/out/sheets/<number>.png \
  --pair a2-letter-1=/out/sheets/<number>.png \
  --out /out/measurements.tsv
```

Each `--pair` holds one saved attempt against its example's prepared picture;
give as many as you have.

Look at every saved attempt large (`measure.ts <name> --zoom <file>`), and tick
each feature of its contract as kept or lost. A look at the editor before saving
is not the saved file. Then hold the numbers against the contract:

- the ink's real height against the line: `letter` and `line` were targets, and
  the measurement is what came out;
- the weight against the example's: the table says `lighter` or `heavier` when a
  copy's lines are less than two thirds or more than one and a half times as
  thick, for its height, as the example's. Such a copy is another kind of shape,
  whatever its openings. `same` says that the lines are about as thick, and
  nothing about the structure, which the zoom shows. The line between the labels
  is sharp, so read the ratio beside a label. The `solid` column names what is
  mostly solid, with ink over more than half of the box around it or parts
  thicker than a quarter of its height: `copy`, `example`, or `both`. With
  `both` the table gives no label, since a ratio taken across solid parts says
  little: `thinnest` and `median` are then widths of the solid parts, not of
  what is cut out of them. Judge the channels and holes on the zoom. `copy` or
  `example` alone says that one is mostly solid and the other is not: lines that
  ran together, or a block copied as its outline. The label and the zoom say how
  far that went. The same drawing can be `copy` at letter size and not at line
  size, where the same brush covers less of it;
- the gap or mark that carries a feature, measured through it with `--row` or
  `--column` and `--brief`, as you measured the example. A saved symbol is 192
  pixels tall and cropped to the width of its ink, so a row or column of the
  example does not carry over: choose it again on the zoom of the saved symbol.

The best attempt of each symbol and size goes on. The first attempt stays in the
record beside it. A `blind` attempt is not graded: say in the report how many
there were.

## 6. Use one again

Using a symbol again is half of what Inkline is for. Once in the run, with a
symbol whose look-alike is also saved:

1. On an empty line of the note, type the insert trigger (`;;` unless it was
   changed) and a few letters of the symbol's name, and look at the suggestions.
   Can you tell it from its look-alike by the pictures in the list, without the
   names? Pick it.
2. Make a spare to change, so that the copy you graded stays as it is: open the
   editor for a new symbol with the command, as in step 4 (the trigger lists
   saved symbols only), choose **Copy from** (its button, or `V` once the cursor
   is out of the name field), choose the symbol, and save it under a new name.
   Insert the spare a second time with the trigger.
3. Open the spare's drawing from the note: double-click it, or right-click it
   and choose **Edit symbol**. Change one feature of its contract (add a dot,
   close a gap), and save. Answer the question the editor asks about the other
   places it is used, and write down what it asked.
4. Look at both places in the note. Record what each shows.

## 7. Show them at text size

Put the best copy of each symbol and size into a test note, in ordinary text,
and photograph it. Write `<out>/layout.json`: one line for the `letter` copies,
one for the `line` copies, and two runs of the hardest pair side by side with no
spaces, one of its `letter` copies and one of its `line` copies, which show
whether neighbours crowd each other. Each line has a letter for a label, and a
code of letters and digits, which is ordinary text to compare the symbols with.

```json
{
  "path": "Text size.md",
  "lines": [
    {
      "label": "A",
      "code": "K4T9",
      "symbols": [
        {
          "name": "a1-letter-2",
          "id": "A1",
          "method": "hand",
          "size": "letter"
        }
      ]
    },
    {
      "label": "B",
      "code": "R7M3",
      "symbols": [
        { "name": "a1-line-1", "id": "A1", "method": "hand", "size": "line" }
      ]
    },
    {
      "label": "C",
      "type": "run",
      "symbols": [
        {
          "name": "a1-letter-2",
          "id": "A1",
          "method": "hand",
          "size": "letter"
        },
        {
          "name": "a2-letter-1",
          "id": "A2",
          "method": "hand",
          "size": "letter"
        }
      ]
    },
    {
      "label": "D",
      "type": "run",
      "symbols": [
        { "name": "a1-line-1", "id": "A1", "method": "hand", "size": "line" },
        { "name": "a2-line-1", "id": "A2", "method": "hand", "size": "line" }
      ]
    }
  ]
}
```

Give lines A and B every symbol you drew, and each run eight or more items, the
pair's two symbols by turns. If one of your pairs is made of separate parts,
give it runs of its own as well. Then:

```sh
node test/hand-copy/session.ts run copy node reading/page.ts \
  note /out/layout.json
node test/hand-copy/session.ts run copy node reading/page.ts \
  condition '{"fontSize": 16}'
node test/hand-copy/session.ts run copy node reading/page.ts \
  shoot /out/shots/t16
```

and the same at `{"fontSize": 12}` into `/out/shots/t12`. Symbol size stays as
step 3 set it; it is a share of the text's size, so the symbols are smaller at
12 px. Each shot prints the condition it was made under, and writes the note at
its real size, a copy enlarged by repeating pixels, the layout it showed, and a
JSON file with each copy's measurements on the screen: its ink's height, its
share of the line, its thinnest stroke, how much of its ink is faint, how far
apart its parts stand (`partGap`), the distance between neighbours (`gap`), and
whether a run broke across lines. [TOOLS.md](TOOLS.md) lists its fields. Look at
each capture before you use it.

For each copy, from the capture at its real size, tick each feature of the
contract as still visible or not; use the enlarged copy only to decide what a
speck is. Look at the runs: do the two symbols still look like two, and like
different ones? Does a symbol made of separate parts still look like one symbol
among its neighbours, or do its parts stand as far from each other as from the
next symbol's? `shoot` prints a line where they do, with the two distances. A
symbol whose strokes all touch is one piece: its `partGap` is 0, and no line is
printed for it. Compare the `letter` run with the `line` run for that. The space
between two neighbours is part of every saved picture, about a twelfth of its
height, whatever the size of the drawing in it. So drawing a symbol larger
widens the gaps inside it and not the space around it, and a larger Symbol size
widens both alike.

These are your grades of features. Whether a pair can be told apart is not yours
to say; the packets of step 9 settle it.

`note` and `shoot` leave the test note in front, in Reading view. Afterwards,
put the conditions back and return to the note you draw in, here and after every
later `note` or `shoot`:

```sh
node test/hand-copy/session.ts run copy node reading/page.ts \
  condition --reset
node test/hand-copy/session.ts run copy node reading/page.ts edit
```

## 8. Rescue at most two failures

Pick two failures at most, each of a different kind: the ones that matter most
to someone writing in this script. For each, try the one change that should
rescue it. Change one thing at a time, and keep the failed copy beside the
rescued one. If a failure fits two kinds, try showing it differently before
drawing it again. If nothing failed, or none of these fits what did, say so and
go on: a rescue is not owed. A rescue that needs another note gets a layout file
of its own with another `path` in it, since `note` writes over the note its
layout names, and the first capture's note is worth keeping.

- **A gap closed, strokes merged, or the weight is wrong.** Draw it again with
  the brush size that fits, or with a shape tool. If the thinnest brush is
  already too thick for the gap at that size, drawing again mends nothing: the
  rescue is to show it larger, as below.
- **The hand could not place a stroke.** Draw it again with the grid and Snap
  on, and once with the grid off, at the same size.
- **Every feature is there in the drawing and lost at text size.** Keep the copy
  as it is and show it larger: Symbol size 200%; then 20 px text at 200%, which
  is the most a person can do with settings today; then, back at 16 px text, a
  size halfway between the script's setting and 200%, to see how much is needed.
  If the script's own Symbol size is 200%, the larger text is all that is left.
- **One small feature is lost.** Draw the symbol again with only that feature
  changed: the gap wider, the dot larger. Say that the copy now departs from the
  source, and by how much.
- **A symbol of separate parts no longer looks like one symbol.** Draw it again
  with its parts closer together and its proportions otherwise kept. Say by how
  much the copy now departs from the source.
- **Neighbours crowd in a run.** The space between two symbols is no wider than
  a gap inside one, so a run reads as one long shape, or as more symbols than it
  holds. Put a space between them, which a person would type, and capture the
  run again: give the run's line `"separator": " "` in a copy of step 7's
  layout. No drawing mends this, since the space around a symbol is not drawn:
  report it as a finding, with both captures' distances.

A rescue that needs one of step 3's settings changed for one symbol (Grid size,
the starting brush, Symbol size) says so: the script's settings did not fit that
symbol, and that is the finding.

Record, for each: the failure, the change, and whether each contract feature is
now kept, in the drawing and at text size. A rescue that mends one feature and
loses another is recorded as both. Put the conditions back afterwards.

## 9. Write packets for readers, at the script's size and larger

A packet is a folder for one fresh reader: a capture of a note, sheets of
numbered candidates, and instructions, with nothing in it that gives away the
answers. Write these:

- the `letter` copies of all three pairs, at 16 px text and the script's Symbol
  size;
- the `line` copies of all three pairs, the same way;
- the `line` copies again at each larger size of the ladder in part 5;
- one rescued condition, if you rescued anything. A rescue that is a size the
  ladder already holds, or a space between symbols, which every packet has,
  needs no packet of its own: say so.

One reader sees one packet, so a symbol's two sizes never share a packet. In a
packet each symbol stands apart from the next, with a space between, and the
reader matches it to a candidate. Whether a reader finds where one symbol ends
and the next begins in a run is not asked: step 7's distances are what a run has
to show for that. A symbol whose own parts stand as far apart as that space can
still be counted as two. `shoot` says so for a packet's capture as well; write
it into your list of packets, since a line a reader miscounts is not scored.

1. **Plan the sets** in `<out>/reading-plan.json`: one set for each pair. A set
   holds the pair, two to four of their nearest look-alikes from the folder as
   distractors on the sheet, one symbol that is on none of the sets' sheets and
   is clearly unlike the candidates (`"absent": true`; its right answer is 0),
   and one clearly different shape that is on the sheet (`clearControl`). The
   same absent symbol and the same clear shape may serve every set. Add a
   `control` line in a font's own script. Name each picture by the number it has
   on the contact sheets, which the tool looks up in the `sheets` folder beside
   the plan. If you hid the names, it reads `names.tsv` there to find each
   picture; you never open that file, and nothing from it goes into a packet.
   [TOOLS.md](TOOLS.md) gives every field.

   ```json
   {
     "examples": "/examples",
     "sizes": ["letter", "line"],
     "sets": [
       {
         "name": "A",
         "folder": ".",
         "kind": "many lines close together",
         "symbols": [
           { "sheet": 12 },
           { "sheet": 31 },
           { "sheet": 58, "absent": true },
           { "sheet": 7 }
         ],
         "clearControl": 4,
         "distractors": [{ "sheet": 14 }, { "sheet": 40 }],
         "line": { "count": 8, "seed": 7, "include": [3] }
       }
     ],
     "control": { "characters": "ᐁᐃᐅᐊᐯᐱ", "line": "ᐱᐁᐊᐅ" }
   }
   ```

   The numbers in `clearControl` and `include` are places in `symbols`, counted
   from 1. Here the pair comes first, the absent symbol is third, and the clear
   shape fourth; `include` puts the absent symbol into the line. The pair and
   the clear shape always stand in it.

2. **Prepare** the sheets and the key:

   ```sh
   node test/hand-copy/session.ts run copy node reading/prepare.ts \
     build /out/reading-plan.json /out/prep
   ```

3. **Convert the items you did not draw.** The absent item and the clear shape
   of each set need copies to show, at both sizes, and you have no hand copies
   of them. With three sets that is twelve:

   ```sh
   node test/hand-copy/session.ts run copy node reading/ink.ts \
     /out/prep/pictures --only A3-letter A4-letter A3-line A4-line \
     B3-letter B4-letter B3-line B4-line C3-letter C4-letter C3-line C4-line \
     --shots /out/ink-shots
   ```

   The tool prints, for each, `ok`, `corrected`, or `failed`, and writes the
   details to `/out/ink-report.jsonl`: whether the copy matches its picture, and
   whether it had to switch **Light ink** to stop a large solid shape coming out
   as its own negative. Look at each saved copy in `/out/ink-shots` before you
   use it, and replace an item the tool reports as failed. The copies look grey
   there: every saved symbol stores its ink as grey, and a note paints it in the
   colour of its text.

4. **Lay out, show, and photograph** the two base conditions.
   `<out>/copies-letter.json` maps every symbol of the key to the saved copy to
   show: your best hand copy of each of the six, and the converted items under
   the names the tool gave them.

   ```json
   {
     "A1": { "name": "a1-letter-2", "method": "hand", "size": "letter" },
     "A2": { "name": "a2-letter-1", "method": "hand", "size": "letter" },
     "A3": { "name": "A3-letter", "method": "make-ink", "size": "letter" },
     "A4": { "name": "A4-letter", "method": "make-ink", "size": "letter" }
   }
   ```

   With three sets it has twelve entries. Then:

   ```sh
   node test/hand-copy/session.ts run copy node reading/page.ts \
     layout /out/prep/key.json /out/copies-letter.json \
     --out /out/layout-letter.json
   node test/hand-copy/session.ts run copy node reading/page.ts \
     note /out/layout-letter.json
   node test/hand-copy/session.ts run copy node reading/page.ts \
     shoot /out/shots/read-letter
   ```

   and the same with `copies-line.json` into `/out/shots/read-line`. The two
   layouts name the same note, so the second `note` writes over the first: that
   is why each is captured before the next is written.

5. **The ladder.** Whatever you think of the copies, capture the `line` note at
   two larger sizes as well. Leave the note of `layout-line.json` in front, set
   the condition, and shoot:
   - Symbol size 200%, the largest the setting gives:
     `condition '{"symbolScale": 200}'`, into `/out/shots/read-line-200`;
   - twice as tall as that, as a size written into the note:
     `condition '{"embedHeight": 96}'` at 16 px text, where 200% is 48 pixels,
     into `/out/shots/read-line-96`.

   The second is a size no setting reaches. It shows what a larger Symbol size
   would give, if readers can tell a pair apart there and not at 200%. If your
   most detailed pair is plainly lost to your own eye even there, add
   `{"embedHeight": 144}`. At these sizes a line of eight may no longer fit the
   note's width, and breaks onto a second row; the capture records where, and
   how tall each symbol really shows, which is what to report. All three pairs
   stand in each capture, so that the packets of the ladder differ from the
   `line` packet in size alone. If the script's own Symbol size is 200%, the
   first of the two is the `line` capture over again: leave it out, say so, and
   capture `{"embedHeight": 144}` after the 96, so that the ladder still has two
   sizes above the script's.

   A `condition` call changes only what it names, and the rest stays as it was.
   A height written into the note holds whatever Symbol size is set, so the
   capture at 96 pixels follows the one at 200% with no reset between. After the
   last, put everything back with `condition --reset`.

   A rescue of step 8 is a capture of its own, made the same way: a copies file
   with the rescued copy in the failed one's place, or the rescue's condition.
   The base captures keep the copy that failed.

6. **Seal a packet** for each capture, from the repository's root. `brief.ts`
   and `score.ts` run on your machine and not in the session, so they take the
   output folder's own path, written `<out>` here, where the session's commands
   had `/out`. Name a packet's folder by a number, never by what it shows, since
   its reader sees the name:

   ```sh
   node test/hand-copy/reading/brief.ts <out>/shots/read-letter.png \
     <out>/prep/sheets <out>/packets/1 --sealed \
     --layout <out>/shots/read-letter.layout.json
   ```

   Then make the scoring file once, with every condition you captured:

   ```sh
   node test/hand-copy/reading/score.ts init <out>/prep/key.json \
     <out>/readers --condition letter=<out>/shots/read-letter \
     --condition line=<out>/shots/read-line \
     --condition line-200=<out>/shots/read-line-200 \
     --condition line-96=<out>/shots/read-line-96
   ```

   A condition you capture later is added with `init --append`. Keep a list of
   which packet number is which condition in `<out>/readers`, outside the
   packets.

7. **Readers.** If you can start fresh agents, give each one packet folder and
   nothing else, and score their answers as [EXTENSIONS.md](EXTENSIONS.md) says:
   three readers a packet, of more than one model where you can choose, and six
   for the `line` packet and the packets of the ladder, whose sizes are compared
   with each other. If you cannot, hand the packets over with your report. Never
   answer a packet yourself.

## 10. Make each finding public-safe

A finding is worth reporting when you can show it without the examples. Include
difficulties encountered while trying to draw the symbol, even when the final
copy succeeds or a rescue works. Describe the intended result, the settings and
actions that mattered, what happened, and the effect on the drawing. For
example, when trying to draw closely spaced parallel lines on adjacent grid
rows, the S brush may leave too wide a gap while the M brush makes the lines
touch. Describe what you saw and how it affected the result.

Where a shape is needed to show the finding, use an invented one, such as a ring
too small to keep its hole, two bars a gap apart, or a block with a notch.
`synthetic.ts` makes families of such shapes that differ in one feature. You can
also draw one by hand. Name invented symbols so that they can be told from the
private copies, such as `inv-ring`. They are saved in the session's vault and
kept with the run like the others. Say how to draw each, with which tool and
brush, at which size, and what happens.

If the invented shape does not show what the example showed, say so, and try
once with a shape nearer to the example's kind. A finding that only the private
examples show is reported as that: seen, and not reproduced.

## 11. Report

Write `<out>/report.md` with these parts:

- **What ran**: the environment record's main lines, the kinds of symbol by
  shape, which part of the folder you looked at, and what you did not get to.
- **Settings**: what first contact gave, each setting you chose for the script
  and why, what setting them cost, each symbol that the script's settings did
  not fit, and what the grid comparison of step 4 showed.
- **Costs**: for each symbol and size, attempts, strokes, shapes, undos, looks,
  and the hand's time, with failed and unfinished attempts counted; the clicks
  and keys an attempt spent on setting up before it drew, and which attempts
  began with Next; and how many attempts were `blind`.
- **Drawing**: for each symbol and size, which contract features the first
  attempt and the best attempt kept, the size and the weight that came out
  against the example's, and what the change between attempts was.
- **At text size**: which features were visible at 16 px and at 12 px, for
  `letter` and for `line`, and how the pairs looked side by side.
- **Reuse**: what happened at each part of step 6.
- **The rescues**: each failure, the change tried, and the result as you saw it,
  or that none was owed.
- **Readers**: the packets written, what each shows, the sizes of the ladder,
  and the scores if readers answered them, for each model apart, with the
  models' names.
- **Findings**: each difficulty, classed as a defect (the editor does not do
  what its guide says), a usability problem (it does, and it got in the way), a
  documented limit (`docs/limits.md` or the guide says so; quote it), or
  uncertain. For each: the kind of symbol by shape, the conditions, what
  happened, the effect on the task, how sure you are, and any invented drawing
  that shows it. A proposed change is optional.
- **Not done**: each step or part you left out, and why, with the clock's line
  for one left out for time. A run that stopped early is still worth its report,
  if the report says where it stopped.

Before you stop, list the output folder, and see from the listing, not from
memory, that it holds what the steps asked for:

| File                                          | From step |
| --------------------------------------------- | --------- |
| `environment.json`, `environment-fitted.json` | 1, 3      |
| `contracts.md`, with each feature ticked      | 2, 5, 7   |
| `settings.md`                                 | 3         |
| `friction.md`                                 | 4         |
| `attempts.tsv`, with no attempt left `blind`  | 4         |
| `measurements.tsv` and the zooms              | 5         |
| `shots/t16` and `shots/t12`, with their files | 7         |
| `packets`, and the list of which is which     | 9         |
| `report.md`                                   | 11        |

`session.ts clock` names the files of this table that the folder lacks. Steps 6,
8, and 10 leave no file of their own: the report says what happened at each.

## 12. Stop

The vault goes when the session stops. Keep the saved copies and the notes
first, then stop:

```sh
node test/hand-copy/session.ts run copy node keep.ts /out/symbols
node test/hand-copy/session.ts stop copy
```

While the hour has time left, `stop` does not stop a session whose output folder
lacks a file of step 11's table: it lists what is missing. Go on with those
steps. If you must stop all the same, add `--unfinished`, and say in the report
what was left out and why.

The output folder stays. It holds private material: treat it as the examples'
owner would.

## Post findings when authorized

Search open and closed issues for the difficulty before posting. If an issue
already covers it, add a comment with the run's public-safe evidence when it
adds to the record. Otherwise, follow
[the reporting instructions](../../CONTRIBUTING.md#report-a-usability-problem)
and use the usability form for a difficulty with the current design. The
observation is enough to open the discussion. Include the tested versions and
the evidence from step 10. Report defects and proposed changes through their
respective forms.

## Going further

[EXTENSIONS.md](EXTENSIONS.md) holds further tests, each answering one question:
how to run the readers and read their answers; two scripts in one vault; an
agent told nothing about Inkline; and a comparison of the source, a converted
copy, and a hand copy.
