# Copying symbols by hand: a test for agents

You are an agent. Someone has given you this repository and a folder of pictures
of symbols from a script that no font has. This recipe has you write six of
those symbols into notes with Inkline as a person with a mouse would: fit
Inkline's settings to the script, draw each symbol by hand at two sizes, use one
again, look at them at text size, show the hardest pair larger, and leave
packets from which fresh readers can say what they can tell apart. You report
what was hard to draw, what was lost at text size, and what helped. A run takes
half an hour to an hour once the session is up.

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
   and a look at the editor. Read where a stroke should go off the rulers of a
   look, as a hand aims by eye. Do not compute a stroke from measurements of the
   example's file, and do not write a program that turns a picture into strokes.
   That is tracing by machine: its copies are more exact than a hand's, and its
   strokes, undos, and looks say nothing of what copying costs. Measuring the
   example is for the contract of step 2 and the grades of step 5 only.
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
  `node test/hand-copy/synthetic.mjs <folder>` and use those: the run is then a
  trial of the recipe, and everything in it can be published.
- An output folder outside the repository. Below it is `<out>`; inside the
  session it is `/out`, and the examples are `/examples`.

[TOOLS.md](TOOLS.md) describes every tool, action, and flag. This recipe says
what to do with them. Its commands are written for a POSIX shell; in PowerShell,
write each on one line. [TOOLS.md](TOOLS.md) shows how lists and JSON are
written there.

## 1. Start

Build the image once, from the repository's root, and start a session:

```sh
docker build --file test/e2e/Dockerfile --tag inkline-hand:base .
node test/hand-copy/session.mjs start copy --out <out> --examples <folder>
node test/hand-copy/session.mjs env copy --out <out>/environment.json
```

To test a build of your own, add `--plugin <dir>` to `start`, naming a folder
that holds the built `main.js`, `manifest.json`, and `styles.css`.

The session is a disposable vault in Obsidian, with Inkline, on a virtual
screen. Obsidian itself is downloaded into a Docker volume the first time. The
environment record names the build you are testing; keep it with the run.

`start` prints the time the session came up and writes it to
`<out>/session.json`. Building the image does not count. Stop adding conditions
when an hour is up, and report what you did not get to.

Open the note you will draw into:

```sh
node test/hand-copy/session.mjs run copy node reading/page.mjs edit
```

It opens the **Welcome** note for editing, with the cursor on an empty line at
its end. Take a screenshot with the hand's `shot` action and check that. From
here on, everything you do to a drawing goes through
`session.mjs hand copy <file>`.

## 2. Choose six symbols, and say what each must keep

Prepare the folder, so that you can look at it:

```sh
node test/hand-copy/session.mjs examples copy . sheets
```

For a large folder, add `--sample <n>` to take that many pictures spread evenly
over it, or `--match <regex>` to take a part of it, and say in the report which.
If the pictures' file names say what the symbols mean, add `--hide-names`: the
sheets and the tools then show numbers only, so that you choose by shape and not
by meaning. For pictures drawn in pixels, add `--pixelated`. Look at the sheets,
and read a README in the folder if there is one: it may say how the pictures are
meant to be seen. Many are light shapes on nothing, and some are shapes cut out
of a solid block.

Choose **three pairs of near look-alikes**: two symbols that a reader could
confuse. [TOOLS.md](TOOLS.md) gives the `reading/prepare.mjs similar` command
that lists candidates by how much their ink overlaps; choose by eye, since
overlap misses the small mark that carries the difference. Where the script has
them, take one pair of each kind:

- a few marks with space between them;
- many lines close together;
- solid shapes with narrow gaps, notches, or holes.

Among the three, take the most detailed symbol you can find with its nearest
look-alike, since that is where the limits show, and one pair that is ordinary
for the script, since three hard pairs say nothing about what is typical. If a
kind is missing, say so; do not stretch the claim to a whole script.

For each of the six, write its **feature contract** in `<out>/contracts.md`
before you draw anything. Measure on the prepared picture; do not guess.

- The two to four features that tell it from its pair and from the others: how
  many bars, openings, holes, dots, or ticks, and where.
- For each of those features, the gap or the mark that carries it, as a share of
  the symbol's height, and the row or column of the picture where you measured
  it. The narrowest gap of a whole picture is usually a corner, so measure
  through the feature:

  ```sh
  node test/hand-copy/session.mjs run copy node measure.mjs \
    --picture /out/sheets/<number>.png --zoom /out/looks/<number>-zoom.png
  node test/hand-copy/session.mjs run copy node measure.mjs \
    --picture /out/sheets/<number>.png --row <y>
  ```

  The first writes the picture enlarged, with rulers in its own pixels, so that
  you can choose the row or column; the second measures along it.

- Which way up it is, and whether a mirror image would be a different symbol.
- Whether the light part or the dark part of the picture is the symbol.
- Its **weight**: which parts are solid and which are lines, and how thick a
  line is against the symbol's height. The first command above prints both as
  numbers.

A copy succeeds when those features are there and its weight is of the same
kind. A neat copy with the wrong number of holes has failed, and so has a solid
block copied as a thin outline with every opening counted right. A rough copy
with every feature has not.

End `contracts.md` with the list of the twelve copies you owe, six symbols at
two sizes, by the labels you will give them (`a1-letter`, `a1-line`, and so on),
and tick them off as they are saved. If an attempt shows that a contract was
wrong, such as a miscounted bar, leave its text, add the correction below it
with the time, and say so in the report.

## 3. Fit the settings to the script, once

Inkline's settings hold for the whole vault, and the editor has no button for
them. A person sets them for the script they are working on and leaves them. Do
the same.

1. **See what the editor offers.** With the cursor in the note, press `Mod+P`,
   type `Inkline: Insert symbol`, press `Enter`, and look. Then:

   ```sh
   node test/hand-copy/session.mjs geometry copy --table
   ```

   It prints where the drawing area, the guides, and the controls are, how wide
   each brush is in the editor, how the grid lies, and how wide each brush and
   how tall a symbol will show in a note at 16 px and at 12 px text. Hold that
   against your contracts: the thinnest line and the narrowest gap of the
   script, at each of the two sizes of step 4.

2. **First contact.** With the editor as it opened, copy the most detailed of
   your six symbols once, about as tall as a capital letter, and save it as
   `trial-1` (step 4 says how to draw and save). This is what someone gets
   before they change anything. Record it as an attempt.

3. **Decide, for the script**, and write each choice and its reason in
   `<out>/settings.md` before you change anything. Keeping a default is a choice
   too.
   - **Brush size**: the size each editor starts with.
   - **Grid size**: how many cells span the x-height, from 2 to 10. More cells
     suit a script of many small parts.
   - **Guides**: which of the font's lines show. The grid's rows pass through
     them, so the choice shapes the grid too.
   - **Symbol size**: how tall every symbol shows in a note, from 50% to 200%.

   `docs/settings.md` describes them. If the thinnest brush is still thicker
   than the script's lines at one of the two sizes, no setting mends that: write
   it down as a finding, with the numbers, and go on.

4. **Set them by hand.** Close the editor, give the hand the label `settings` so
   that the attempts table shows what this step cost, and press `Mod+,`.
   Obsidian opens its settings in a window of their own, so begin each command
   that acts there with `{ "window": "Settings" }`; coordinates and looks are
   then that window's. While it is open, each of the two windows has half the
   screen's height, so its lists need scrolling. In the list on the left, scroll
   to the heading **Community plugins** and click **Inkline** under it. Change
   each setting, looking before each click. A list of choices, such as Brush
   size, opens on a click and is then worked with the arrow keys and `Enter`; a
   click on one of its choices does not reach it. A slider, such as Symbol size
   or Grid size, moves with the left and right arrow keys once its thumb has
   been clicked. Close the settings with the close button of that window's title
   bar, since `Escape` can leave it open. The result of that command says that
   the hand is back in the main window, and how large the window is. Then record
   the build's settings again:

   ```sh
   node test/hand-copy/session.mjs env copy --out <out>/environment-fitted.json
   ```

   If the record carries a warning that a window is still open or that the main
   window is not its full size, close the settings and record again.

5. **Keep them** for every symbol of the run. Choosing a brush, Shift, the grid,
   or Zoom in the editor is ordinary drawing and is free. Going back to the
   settings for one symbol is not: if a symbol needs a setting other than its
   script's, write that down as a finding and draw it with the script's. The one
   exception is a rescue in step 8, which says that it changed a setting.

While you draw, the line of text under the drawing shows the symbol among
letters. Check once whether it follows your Symbol size: if it shows the symbol
at 100% whatever the setting, say so in the report, and judge fine detail from
the note after saving.

## 4. Copy each symbol by hand, at two sizes

Each symbol is copied twice, at two sizes within the line:

- **`letter`**: the outer edge of its ink reaches from the baseline to the cap
  height, like a capital letter;
- **`line`**: the outer edge of its ink reaches from the lowest guide (the
  descender) to the highest (the ascender), filling the line.

Keep the symbol's proportions at both: a `line` copy is the `letter` copy
enlarged, gaps and all. Copy half the symbols at `letter` first and half at
`line` first, so that practice does not favour one size.

**Begin each attempt** by naming it and setting the hand, before you open the
editor, with a seed you have not used before. A note says what you mean to do:

```json
[
  { "label": "a1-letter-1", "note": "S, grid off; outline first" },
  { "hand": { "wobble": 3, "seed": 11 } }
]
```

**Open the editor**, wait for it, and look, in one command:

```json
[
  { "key": "Mod+P" },
  { "type": "Inkline: Insert symbol" },
  { "key": "Enter" },
  { "waitFor": "editor" },
  { "look": "/out/looks/editor.png", "clip": [0, 0, 1594, 976] }
]
```

A look has rulers along its edges, numbered in window coordinates: read
positions off the rulers, not off the picture's own pixels, which the rulers'
band and the enlargement shift.

A stroke is as wide as its brush, so a stroke drawn along a guide reaches half a
brush past it. `session.mjs geometry copy` gives, for the brush in use, the
centre lines that put the ink's outer edge on the guides for `letter` and for
`line`. Run it again after you change the brush.

**Draw**, stroke by stroke:

1. Open the example's prepared picture and look at it, as you would look at a
   game in another window. Never put it into the editor.
2. Look at the editor, and say which stroke you mean to draw and where, in
   window coordinates read off the look.
3. Draw it, move the pointer off the drawing, and take a ruled look.
4. If it is wrong (in the wrong place, closing a gap, joining what should not
   join, too thin or too heavy), undo it with `Mod+Z` and draw it again or
   another way. Write down why. Undo takes back the last stroke first, so a
   fault you see late costs every stroke after it.

Strokes that touch nothing can share a look. A stroke that must meet another,
close a shape, or keep a gap gets a look of its own; a small mark of a few short
strokes can be drawn whole and then looked at enlarged. A gap of a pixel or two
shows only in a look of a small area, about 60 pixels across, enlarged five
times (`"scale": 5`). To start a stroke on ink that is already there, move, look
at the brush's circle in an enlarged look, and then press `"here"`.

**Tools.** Use what the editor offers, as someone who has read `docs/drawing.md`
would: the brush sizes, Shift for straight lines, the grid, Zoom, the shape
tools, the Path tool, Toggle fill for solid shapes (it works once a shape tool
is chosen), the Eraser to cut a gap. Say which you chose for a symbol, and why.
After Zoom (`Z`), press `F` and look: Zoom enlarges the middle of the view, and
a symbol drawn at the left can be outside it until Fit brings it back. A solid
shape filled by scribbling with the Pen must be checked in an enlarged look for
slivers left open.

**Attempts.** If the result does not meet the contract, make up to two more
attempts. Before each, name the one thing you change, and why. Stop at three
attempts for a symbol and size, whatever the result. Do not spend attempts on
what no attempt can mend: marks closer together than the thinnest brush is wide,
at that size, are a finding.

**Save every attempt** under its label: click the name field, type the name,
press `Mod+Enter`, wait with `{ "waitFor": "note" }`, and look at the note.
Saving closes the editor and puts the symbol where the cursor was; press `End`
and `Enter`, so that the next one stands on a line of its own. An attempt you
could not finish or save is recorded as that.

**The grid, once.** When the twelve copies are saved, take the symbol whose
strokes lie most regularly and draw it once more at the size that was harder,
with the grid the other way: on, with Shift to put strokes on its dots, if you
drew it with the grid off, and off if you drew it with the grid on. Label it
`<symbol>-<size>-grid`. The two attempts, side by side, say what the script's
Grid size is worth.

**Record as you go.** The hand writes `hand-log.jsonl` itself, and the attempts
table comes from it:

```sh
node test/hand-copy/session.mjs run copy node costs.mjs \
  --attempts /out/attempts.tsv
```

It gives, for each label, the strokes, shapes, undos, and looks, the hand's
time, and your note. An attempt with no look before its first stroke or none
after its last is marked `blind`: it was not copied by eye, and step 5 does not
grade it. Write `<out>/friction.md` yourself: for each attempt, what you wanted
to do and could not, what you undid and why, what the editor did that you did
not expect, and what you looked for and did not find. Write it when it happens,
not afterwards.

## 5. Grade the structure and the weight

Copy the saved symbols out of the vault, so that you can look at the files, and
measure them against their examples:

```sh
node test/hand-copy/session.mjs run copy node keep.mjs /out/symbols
node test/hand-copy/session.mjs run copy node measure.mjs --table \
  a1-letter-1 a1-letter-2 --against /out/sheets/<number>.png \
  --out /out/measurements-a1.tsv
```

For each saved attempt, look at it large (`measure.mjs <name> --zoom <file>`)
and tick each feature of its contract as kept or lost. Then hold the numbers
against the contract:

- the ink's real height against the line: `letter` and `line` were targets, and
  the measurement is what came out;
- the weight against the example's: the table says `lighter` or `heavier` when a
  copy's lines are less than two thirds or more than one and a half times as
  thick, for its height, as the example's. Such a copy is another kind of shape,
  whatever its openings;
- the gap or mark that carries a feature, measured through it with `--row` or
  `--column`, as you measured the example.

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
   editor for a new symbol, choose **Copy from** (its button, or `V` once the
   cursor is out of the name field), choose the symbol, and save it under a new
   name. Insert the spare a second time with the trigger.
3. Open the spare's drawing from the note: double-click it, or right-click it
   and choose **Edit symbol**. Change one feature of its contract (add a dot,
   close a gap), and save. Answer the question the editor asks about the other
   places it is used, and write down what it asked.
4. Look at both places in the note. Record what each shows.

## 7. Show them at text size

Put the best copy of each symbol and size into a test note, in ordinary text,
and photograph it. Write `<out>/layout.json`: one line for the `letter` copies,
one for the `line` copies, and a run of the hardest pair side by side with no
spaces, which shows whether neighbours crowd each other. Each line has a letter
for a label, and a code of letters and digits, which is ordinary text to compare
the symbols with.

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
        { "name": "a1-line-1", "id": "A1", "method": "hand", "size": "line" },
        { "name": "a2-line-1", "id": "A2", "method": "hand", "size": "line" }
      ]
    }
  ]
}
```

Give lines A and B every symbol you drew, and the run eight or more items. If
one of your pairs is made of separate parts, give it a run of its own as well.
Then:

```sh
node test/hand-copy/session.mjs run copy node reading/page.mjs \
  note /out/layout.json
node test/hand-copy/session.mjs run copy node reading/page.mjs \
  condition '{"fontSize": 16}'
node test/hand-copy/session.mjs run copy node reading/page.mjs \
  shoot /out/shots/t16
```

and the same at `{"fontSize": 12}` into `/out/shots/t12`. Symbol size stays as
step 3 set it. Each shot prints the condition it was made under, and writes the
note at its real size, a copy enlarged by repeating pixels, the layout it
showed, and a JSON file with each copy's measurements on the screen: its ink's
height, its share of the line, its thinnest stroke, how much of its ink is
faint, and, for a run, the distance between neighbours and whether the run broke
across lines. Look at each capture before you use it.

For each copy, from the capture at its real size, tick each feature of the
contract as still visible or not; use the enlarged copy only to decide what a
speck is. Look at the runs: do the two symbols still look like two, and like
different ones? Does a symbol made of separate parts still look like one symbol
among its neighbours, or do its parts stand as far from each other as from the
next symbol's? Compare the `letter` run with the `line` run for that: drawing a
symbol larger widens the gaps inside it and leaves the space between symbols as
it was.

These are your grades of features. Whether a pair can be told apart is not yours
to say; the packets of step 9 settle it.

Afterwards, put the conditions back and return to the note you draw in:

```sh
node test/hand-copy/session.mjs run copy node reading/page.mjs \
  condition --reset
node test/hand-copy/session.mjs run copy node reading/page.mjs edit
```

## 8. Show the hardest pair larger, and rescue at most two failures

**The ladder.** Whatever you think of them, show the `line` copies of your most
detailed pair at three sizes, each captured for the readers of step 9:

1. as step 3 set the Symbol size;
2. at Symbol size 200% (`condition '{"symbolScale": 200}'`), the largest the
   setting gives;
3. twice as tall as that, as a size written into the note
   (`condition '{"embedHeight": 96}'` at 16 px text, where 200% is 48 pixels).

The third is a size no setting reaches. It shows what a larger Symbol size would
give, if readers can tell the pair apart there and not at 200%. If the pair is
plainly lost to your own eye even at the third, add `{"embedHeight": 144}`.

**Rescues.** Then pick two failures at most, each of a different kind: the ones
that matter most to someone writing in this script. For each, try the one change
that should rescue it. Change one thing at a time, and keep the failed copy
beside the rescued one. If a failure fits two kinds, try showing it differently
before drawing it again.

- **A gap closed, strokes merged, or the weight is wrong.** Draw it again with
  the brush size that fits, or with a shape tool.
- **The hand could not place a stroke.** Draw it again with the grid on and
  Shift, and once with the grid off, at the same size.
- **Every feature is there in the drawing and lost at text size.** Keep the copy
  as it is and show it larger: Symbol size 200%, then a size halfway between the
  script's setting and 200%, to see how much is needed; and 20 px text at 200%,
  which is the most a person can do with settings today.
- **One small feature is lost.** Draw the symbol again with only that feature
  changed: the gap wider, the dot larger. Say that the copy now departs from the
  source, and by how much.
- **A symbol of separate parts no longer looks like one symbol.** Draw it again
  with its parts closer together and its proportions otherwise kept. Say by how
  much the copy now departs from the source.

A rescue that needs one of step 3's settings changed for one symbol (Grid size,
the starting brush, Symbol size) says so: the script's settings did not fit that
symbol, and that is the finding.

Record, for each: the failure, the change, and whether each contract feature is
now kept, in the drawing and at text size. Put the conditions back afterwards.

## 9. Write packets for readers

A packet is a folder for one fresh reader: a capture of a note, sheets of
numbered candidates, and instructions, with nothing in it that gives away the
answers. Write these:

- the `letter` copies of all three pairs, at 16 px text and the script's Symbol
  size;
- the `line` copies of all three pairs, the same way;
- the `line` copies of the most detailed pair at each further size of step 8's
  ladder;
- one rescued condition, if you rescued anything.

One reader sees one packet, so a symbol's two sizes never share a packet.

1. **Plan the sets** in `<out>/reading-plan.json`: one set for each pair. A set
   holds the pair, two to four of their nearest look-alikes from the folder as
   distractors on the sheet, one symbol that is on no sheet and is clearly
   unlike the candidates (`"absent": true`; its right answer is 0; it must not
   be among the distractors), and one clearly different shape that is on the
   sheet (`clearControl`). Add a `control` line in a font's own script.
   [TOOLS.md](TOOLS.md) gives every field. If you hid the names, `names.tsv`
   beside the sheets maps the numbers to the files; open it now, not before.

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
           { "file": "first-of-pair.png" },
           { "file": "second-of-pair.png" },
           { "file": "unlike-and-off-the-sheet.png", "absent": true },
           { "file": "clearly-different.png" }
         ],
         "clearControl": 4,
         "distractors": ["look-alike-1.png", "look-alike-2.png"],
         "line": { "count": 8, "seed": 7, "include": [3] }
       }
     ],
     "control": { "characters": "ᐁᐃᐅᐊᐯᐱ", "line": "ᐱᐁᐊᐅ" }
   }
   ```

2. **Prepare** the sheets and the key:

   ```sh
   node test/hand-copy/session.mjs run copy node reading/prepare.mjs \
     build /out/reading-plan.json /out/prep
   ```

3. **Convert the items you did not draw.** The absent item and the clear shape
   of each set need copies to show, at both sizes, and you have no hand copies
   of them. With three sets that is twelve:

   ```sh
   node test/hand-copy/session.mjs run copy node reading/ink.mjs \
     /out/prep/pictures --only A3-letter A4-letter A3-line A4-line \
     B3-letter B4-letter B3-line B4-line C3-letter C4-letter C3-line C4-line \
     --shots /out/ink-shots
   ```

   The tool says for each whether the copy matches its picture, and whether it
   had to switch **Light ink** to stop a large solid shape coming out as its own
   negative. Look at each saved copy in `/out/ink-shots` before you use it, and
   replace an item the tool reports as failed.

4. **Lay out, show, and photograph** each condition. `<out>/copies-letter.json`
   maps each symbol of the key to the saved copy to show, such as
   `{"A1": {"name": "a1-letter-2", "method": "hand", "size": "letter"}}`:

   ```sh
   node test/hand-copy/session.mjs run copy node reading/page.mjs \
     layout /out/prep/key.json /out/copies-letter.json \
     --out /out/layout-letter.json
   node test/hand-copy/session.mjs run copy node reading/page.mjs \
     note /out/layout-letter.json
   node test/hand-copy/session.mjs run copy node reading/page.mjs \
     shoot /out/shots/read-letter
   ```

   For a size of the ladder, set its condition before `shoot`, and reset it
   after.

5. **Seal a packet** for each capture, and make the scoring file, from the
   repository's root:

   ```sh
   node test/hand-copy/reading/brief.mjs <out>/shots/read-letter.png \
     <out>/prep/sheets <out>/packets/1 --sealed \
     --layout <out>/shots/read-letter.layout.json
   node test/hand-copy/reading/score.mjs init <out>/prep/key.json \
     <out>/readers --condition letter=<out>/shots/read-letter
   ```

6. **Readers.** If you can start fresh agents, give each one packet folder and
   nothing else, and score their answers as [EXTENSIONS.md](EXTENSIONS.md) says:
   three readers a packet, and six for the packets of the ladder, whose sizes
   are compared with each other. If you cannot, hand the packets over with your
   report. Never answer a packet yourself.

## 10. Make each finding public-safe

A finding is worth reporting when you can show it without the examples. For each
one that still stands after step 8, make an invented shape that shows the same
thing: a ring too small to keep its hole, two bars a gap apart, a block with a
notch. `synthetic.mjs` makes families of such shapes that differ in one feature;
a shape you draw by hand in the editor does as well. Name invented symbols so
that they can be told from the private copies, such as `inv-ring`. Say exactly
how to draw each, with which tool and brush, at which size, and what happens.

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
  and the hand's time, with failed and unfinished attempts counted, and how many
  attempts were `blind`.
- **Drawing**: for each symbol and size, which contract features the first
  attempt and the best attempt kept, the size and the weight that came out
  against the example's, and what the change between attempts was.
- **At text size**: which features were visible at 16 px and at 12 px, for
  `letter` and for `line`, and how the pairs looked side by side.
- **Reuse**: what happened at each part of step 6.
- **The ladder and the rescues**: the sizes shown, each failure, the change
  tried, and the result as you saw it.
- **Readers**: the packets written, what each shows, and the scores if readers
  answered them, with the models' names.
- **Findings**: each difficulty, classed as a defect (the editor does not do
  what its guide says), a usability problem (it does, and it got in the way), a
  documented limit (`docs/limits.md` or the guide says so; quote it), or
  uncertain. For each: the kind of symbol by shape, the conditions, what
  happened, how sure you are, and the invented drawing that shows it.
- **Where a finding points**: if a failure would be solved by something Inkline
  does not do, say what, and what evidence you have that it would.

## 12. Stop

The vault goes when the session stops. Keep the saved copies and the notes
first, then stop:

```sh
node test/hand-copy/session.mjs run copy node keep.mjs /out/symbols
node test/hand-copy/session.mjs stop copy
```

The output folder stays. It holds private material: treat it as the examples'
owner would.

## Going further

[EXTENSIONS.md](EXTENSIONS.md) holds further tests, each answering one question:
how to run the readers and read their answers; two scripts in one vault; an
agent told nothing about Inkline; one drawing replayed under changed settings; a
comparison of the source, a converted copy, and a hand copy; and the whole
journey through the operating system's own input.
