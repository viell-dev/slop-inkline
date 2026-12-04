# Copying symbols by hand: a test for agents

You are an agent. Someone has given you this repository and a folder of pictures
of symbols from a script that no font has. This recipe has you write six of
those symbols into notes with Inkline as a person with a mouse would: draw each
by hand at two sizes, use one again, look at them at text size, and try to
rescue what failed. You report what was hard to draw, what was lost at text
size, and what helped. A run takes about an hour once the session is up.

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

## Rules

1. **The examples stay private.** Pictures of a game's or a book's script are
   usually someone's copyright, and the notes about them are their owner's.
   Everything made from them stays in your output folder: prepared pictures,
   sheets, screenshots, saved copies, stroke lists, names, meanings. None of it
   goes into this repository, a commit, an issue, a pull request, or a report
   for anyone but the person who gave you the folder. Outside the output folder,
   describe a symbol by its shape, such as "a solid square with a notch", and
   show a finding with a drawing you invented.
2. **Drawing is by hand.** A drawing changes only through pointer and key input
   sent by the hand. Page evaluation is for setting up and measuring: reading
   where things are, changing a setting between conditions, writing the text of
   a test note. Never to draw, and never to change a saved symbol.
3. **Look before you go on.** After anything that changes the screen (a command,
   a save, a dialog, a question, a change of layout), look, and only then act.
   Input sent at a screen that is not there is lost, or lands on something else.
4. **Decide what success is before you draw**, and do not change it after.
5. **Keep the failures.** An attempt that went wrong, could not be finished, or
   could not be saved stays in the records and in the counts.
6. **Post nothing** unless the person you work for has told you to.

## What you need

- Docker, and Node.js 24 on the host. The tools need nothing from npm.
- This repository, checked out.
- A folder of example pictures: PNG files, one symbol each, in subfolders if
  there are several scripts. If you have none, make invented ones with
  `node test/hand-copy/synthetic.mjs <folder>` and use those: the run is then a
  trial of the recipe, and everything in it can be published.
- An output folder outside the repository. Below it is `<out>`; inside the
  session it is `/out`, and the examples are `/examples`.

[TOOLS.md](TOOLS.md) describes every tool, action, and flag. This recipe says
what to do with them.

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

Open a note with the hand: click **Welcome** in the file list, then click in its
text. Take a screenshot and check that the note is open and can be typed in.
From here on, everything you do to a drawing goes through
`session.mjs hand copy <file>`.

Write down the time. Stop adding conditions when your hour is up, and report
what you did not get to.

## 2. Choose six symbols

Prepare each subfolder you will use, so that you can look at it:

```sh
node test/hand-copy/session.mjs examples copy "<subfolder>" <short>
```

Look at the sheets, and read a README in the folder if there is one: it may say
how the pictures are meant to be seen. Many are light shapes on nothing, and
some are shapes cut out of a solid block.

Choose **three pairs of near look-alikes**: two symbols that a reader could
confuse. `reading/prepare.mjs similar` lists candidates by how much their ink
overlaps; choose by eye, since overlap misses the small mark that carries the
difference. Where the folder has them, take one pair of each kind:

- a few marks with space between them;
- many lines close together;
- solid shapes with narrow gaps, notches, or holes.

If a kind is missing, say so; do not stretch the claim to a whole script. Take a
pair you did not pick for its difficulty, too, if you can: three hard pairs say
nothing about what is typical.

For each of the six, write its **feature contract** in `<out>/contracts.md`
before you draw anything:

- the two to four features that tell it from its pair and from the others: how
  many bars, openings, holes, dots, or ticks, and where;
- which way up it is, and whether a mirror image would be a different symbol;
- whether the light part or the dark part of the picture is the symbol.

A copy succeeds when those features are there. A neat copy with the wrong number
of holes has failed; a rough one with every feature has not.

## 3. Copy each symbol by hand, at two sizes

Each symbol is copied twice, at two sizes within the line:

- **`letter`**: the outer edge of its ink reaches from the baseline to the cap
  height, like a capital letter;
- **`line`**: the outer edge of its ink reaches from the lowest guide (the
  descender) to the highest (the ascender), filling the line.

Keep the symbol's proportions at both. Copy half the symbols at `letter` first
and half at `line` first, so that practice does not favour one size.

**Open the editor**: with the cursor in the note, press `Mod+P`, type
`Inkline: Insert symbol`, press `Enter`, and look. Read the editor's real
positions from a ruled look: the drawing area, the five guide lines, and the
line of text under the drawing that shows the symbol at text size.

**Set the hand** once for each symbol, with a seed of its own, and write the
seed down: `{"hand": {"wobble": 3, "seed": <n>}}`.

**Draw**, stroke by stroke:

1. Look at the example in its own picture, beside the editor, as a game in
   another window would be. Never put it into the editor.
2. Say which stroke you mean to draw, and where, in window coordinates.
3. Draw it, move the pointer off the drawing, and take a ruled look.
4. If it is wrong (in the wrong place, closing a gap, joining what should not
   join, too thin or too heavy), undo it with `Mod+Z` and draw it again or
   another way. Write down why.

A stroke that touches nothing can share a look with the next. A stroke that must
meet another, close a shape, or keep a gap gets a look of its own. To start a
stroke on ink that is already there, move, look at the brush's circle in an
enlarged look, and then press `"here"`.

**Attempts.** The first attempt uses the editor as it opens: the Pen at its
default size, the Eraser, and Undo. If the result does not meet the contract,
make up to two more attempts. Before each, name the one thing you change and
why: a brush size, Shift for straight lines, the grid, Zoom, a shape tool, the
Path tool, cutting a gap with the Eraser. `docs/drawing.md` describes them all.
Stop at three attempts, whatever the result.

**Save every attempt** under a name that says what it is, such as `a1-letter-1`:
click the name field, type the name, press `Mod+Enter`, and look at the note. An
attempt you could not finish or save is recorded as that.

**Record as you go**, in `<out>`:

- `attempts.tsv`, one row an attempt: the symbol, the size, the attempt's
  number, what changed from the one before, strokes, undos, looks, whether it
  was finished and saved, and its saved name.
- `friction.md`: for each attempt, what you wanted to do and could not, what you
  undid and why, what the editor did that you did not expect, and what you
  looked for and did not find. Write it when it happens, not afterwards.

The hand writes `hand-log.jsonl` itself; the counts and the hand's time come
from it.

## 4. Grade the structure

For each saved attempt, look at it large (reopen it in the editor, or look at
the file) and tick each feature of its contract as kept or lost. Then measure
what was drawn:

```sh
node test/hand-copy/session.mjs run copy node measure.mjs <name> [<name>...]
```

Record the ink's real height against the line, and the thinnest stroke or gap
that carries a feature of the contract. `letter` and `line` were targets; the
measurement is what came out. A stroke centred on a guide reaches half a brush
past it.

The best attempt of each symbol and size goes on to step 6. The first attempt
stays in the record beside it.

## 5. Use one again

Using a symbol again is half of what Inkline is for. Once in the run, with a
symbol whose look-alike is also saved:

1. Put the cursor somewhere else in the note, type the insert trigger (`;;`
   unless it was changed) and a few letters of the symbol's name, and pick it
   from the suggestions. Could you tell it from its look-alike in the list?
2. Open that symbol's drawing again from the note, change one feature of its
   contract (add a dot, close a gap), and save. Answer the question the editor
   asks about the other places it is used, and write down what it asked.
3. Look at both places in the note. Record what each shows.

## 6. Show them at text size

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

Give lines A and B all six symbols, and the run eight or more items. Then:

```sh
node test/hand-copy/session.mjs run copy node reading/page.mjs \
  note /out/layout.json
node test/hand-copy/session.mjs run copy node reading/page.mjs \
  condition '{"fontSize": 16}'
node test/hand-copy/session.mjs run copy node reading/page.mjs \
  shoot /out/shots/t16
```

and the same at `{"fontSize": 12}` into `/out/shots/t12`. Each shot writes the
note at its real size, an enlarged copy for checking, and a JSON file with each
copy's measurements on the screen: its ink's height, its share of the line, its
thinnest stroke, and, for the run, the distance between neighbours.

For each copy, from the capture at its real size, not the enlarged one, tick
each feature of the contract as still visible or not. You know what the symbol
is, so this is not a reading test: record it as what survives, never as a score.
Look at the run: do the two symbols still look like two, and like different
ones?

The page tool leaves its note open in Reading view. To draw again, open the
**Welcome** note as in step 1.

## 7. Rescue at most two failures

Pick the two failures that matter most, each a different kind, and for each try
the one change that should rescue it. Change one thing at a time, and keep the
failed copy beside the rescued one.

- **A gap closed, strokes merged, or the weight is wrong.** Draw it again with
  the brush size that fits, or with a shape tool.
- **The hand could not place a stroke.** Draw it again with the grid at its
  finest and Shift, and once with the grid off, at the same size.
- **Every feature is there in the drawing and lost at text size.** Keep the copy
  as it is. Show it at Symbol size 200% (`condition '{"symbolScale": 200}'`,
  then `shoot`). If that rescues it, try 150%. If it does not, show it with an
  explicit larger size in the note (`"embedSize"`, see [TOOLS.md](TOOLS.md)), to
  find a size that does, and at 20 px text, which is what a user can do today.
  Set the conditions back afterwards.
- **One small feature is lost.** Draw the symbol again with only that feature
  changed: the gap wider, the dot larger. Say that the copy now departs from the
  source, and by how much.

Record, for each: the failure, the change, and whether each contract feature is
now kept, in the drawing and at text size.

## 8. Make each finding public-safe

A finding is worth reporting when you can show it without the examples. For each
one that survived step 7, draw an invented shape that shows the same thing: a
ring too small to keep its hole, two bars a gap apart, a block with a notch.
`synthetic.mjs` makes families of such shapes that differ in one feature. Say
exactly how to draw it, with which tool and brush, at which size, and what
happens.

## 9. Report

Write `<out>/report.md` with these parts:

- **What ran**: the environment record's main lines, the kinds of symbol by
  shape, and what you did not get to.
- **Costs**: for each symbol and size, attempts, strokes, undos, looks, and the
  hand's time, with failed and unfinished attempts counted.
- **Drawing**: for each symbol and size, which contract features the first
  attempt and the best attempt kept, the size that came out, and what the change
  between attempts was.
- **At text size**: which features survived at 16 px and at 12 px, for `letter`
  and for `line`, and how the pair looked side by side.
- **Reuse**: what happened at each step of step 5.
- **Rescues**: each failure, the change tried, and the result.
- **Findings**: each difficulty, classed as a defect (the editor does not do
  what its guide says), a usability problem (it does, and it got in the way), a
  documented limit (`docs/limits.md` or the guide says so; quote it), or
  uncertain. For each: the kind of symbol by shape, the conditions, what
  happened, how sure you are, and the invented drawing that shows it.
- **Where a finding points**: if a failure would be solved by something Inkline
  does not do, say what, and what evidence you have that it would.

## 10. Stop

The vault goes when the session stops. Keep the saved copies first, then stop:

```sh
node test/hand-copy/session.mjs run copy node keep.mjs /out/symbols
node test/hand-copy/session.mjs stop copy
```

The output folder stays. It holds private material: treat it as the examples'
owner would.

## Going further

[EXTENSIONS.md](EXTENSIONS.md) holds further tests, each answering one question:
fresh readers who do not know the answers; an agent told nothing about Inkline;
one drawing replayed under changed settings; a comparison of the source, a
converted copy, and a hand copy; and the whole journey through the operating
system's own input.
