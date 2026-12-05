# Going further than the core run

The [recipe](README.md) is one agent's run of an hour at most. Each test here
answers one more question. Do one when a finding from the core run needs it, not
all of them every time. The recipe's rules hold in each, and
[TOOLS.md](TOOLS.md) describes every tool and flag.

## Readers: can the copies be told apart?

Step 9 of the recipe leaves sealed packets. Here, agents that know nothing
answer them: each is shown a capture of a note and sheets of numbered
candidates, and says which candidate each item is.

A reader is a fresh agent with no memory of your run. If you cannot start one,
hand the packets over with your report; do not answer them yourself.

1. **Start each reader** with one packet folder and nothing else: no recipe, no
   report, no other packet. One reader sees one condition. A reader that sees a
   baseline and then its rescue, or a symbol at two sizes, learns from the
   first. Use three readers a packet, of more than one model if you can. For
   packets whose scores you will compare with each other, such as the `line`
   packet and the sizes of the ladder in step 9, use six: two of each model.
   Give a reader the packet under a folder name that says nothing, such as a
   random word, and keep the list of which is which to yourself.
2. **Collect** each reader's answer, one JSON file a reader, in the answers
   folder that `reading/score.mjs init` made for that condition. Name the file
   after the reader's model, such as `opus-1.json`, so that the scorer's table
   of readers shows the models apart.
3. **Score** them:

   ```sh
   node test/hand-copy/reading/score.mjs <out>/readers/run.json \
     <out>/readers/results
   ```

Read the result with care:

- The clear shape must be found, the font's script must be read, and the absent
  item must be answered 0. If not, the packet or the reader is at fault, and the
  other answers mean little. Keep the result and say so.
- An absent item catches a reader that matches anything, and no more. Readers
  seldom answer 0 for a symbol that resembles the candidates, which is why the
  absent item is one that does not.
- Look at the count of items each reader gave for a line. A reader that gives
  more items than the line holds has taken one symbol for several: a symbol made
  of separate parts, standing closer to its neighbours than its parts stand to
  each other. That is a finding about spacing, not a slip. Such a line cannot be
  scored place by place: the scorer reports it as miscounted for that reader and
  leaves it out of the totals.
- A reader that gives fewer items than the line holds has skipped one, and that
  is the reader's slip. In a trial 28 lines came back short, 22 of them from one
  model, which returned seven for eight on every script it was shown. Report
  such lines apart from those with too many.
- Readers differ. The scorer's table of readers shows by how much: in a trial,
  two sets of three readers given the same packet scored 49 and 53 of 54. A
  difference between two packets that is no larger than the difference between
  readers of one packet is no difference.
- Models differ more than readers of one model do. Over five scripts in a trial,
  one model answered 98% of the places right, another 88%, and a third 72%, on
  the same packets; the first told two pairs apart at 48 pixels that the others
  needed 96 pixels or more for. So compare two packets within one model's
  readers, report each model apart, and never set one model's answers to one
  packet against another model's answers to the other.
- Two symbols that mirror each other can be answered the wrong way round by a
  model even at a large size: in a trial two models did so at 96 pixels, where a
  third had every place right. That is the model's left and right, not the
  copies'. The recipe takes no such pair; if a script leaves you no other, say
  so beside its score.
- Count by symbol, not by answer. Six slots showing two symbols are two results.
  Three readers of one model show how steady that model is, not how three people
  would do.
- Name the models in the report.
- A reader that picks the right candidate has told shapes apart with a sheet
  beside it. That is less than reading a script, and it is not a person.
- Hold the readers' result against your own grade in step 7, and report where
  they differ. They differ in both directions.

## Two scripts in one vault: what do shared settings cost?

Step 3 fits Inkline's settings to one script. A person who keeps two scripts in
one vault has one Brush size, one Grid size, one choice of guides, and one
Symbol size for both. If you ran the recipe for two scripts and their fitted
settings differ, start a session with the first script's settings, copy the
second script's most detailed pair in it at both sizes, and show it beside the
first script's copies. Report what each setting cost the script it was not
chosen for, and which setting it was: the brush an editor starts with is a click
to change, the grid's fineness and the size in notes are not.

## An agent told nothing: can the way be found?

An agent that read the recipe knows the command, the trigger, and the tools. To
learn what the editor shows on its own, start a fresh agent with a separate
brief: the task ("write this symbol into this note with Inkline, so that you can
use it again"), a clean session, the example's picture, and the hand. Name no
command, key, or control in it. Help and tooltips it finds are fair.

Give it a short budget of actions. When it is stuck, give one hint, the smallest
that could help, and write it down. The finding is the smallest hint that got it
moving at each point. Even so, the model may know Obsidian or Inkline from its
training: call it an untold agent, not a newcomer.

## Replay: what does one setting change?

Write the best copy as a plan in units of the guides and replay it with
`replay.mjs`. First replay it twice unchanged, with a wobble of 0, and compare
the two pictures with `diff.mjs`: if they differ, find out why before reading
anything into a small difference. Then change one thing at a time: the brush
size, the grid and its size, Zoom, the wobble, or the size within the line
(`"place": "letter"` or `"line"`, which fits the ink's outer edge between the
guides and leaves the brush as it is). Measure each result with `measure.mjs`
and in a shot of the note.

A replay shows what a setting does to one drawing. It does not show what is
hard: it never hesitates, looks for a tool, or decides to undo.

## Source, conversion, hand copy: where was a feature lost?

When a feature is missing at text size, compare three things shown at the same
ink height: the source picture, a copy converted with **Make ink**
(`reading/ink.mjs` makes it through the editor's own controls), and the hand
copy. If the source loses it too, the size is the limit. If only the conversion
loses it, the conversion is: it can widen a stroke, soften an edge, or take the
wrong side of a cut-out, as `docs/drawing.md` says. If only the hand copy loses
it, the drawing is. A converted copy is not the best possible copy: a hand copy
with a widened gap can keep what a faithful conversion loses. Never count the
source or the conversion as hand work.

## A font's own script: is the eye good enough?

To learn what the reader, or the screen, can resolve at all, show unfamiliar
glyphs of a font that is installed in the session three ways at the same ink
height: as live text, as a picture, and converted. Choose glyphs about as
complex as your symbols. A font is drawn for small sizes, so it sets the bar a
drawn symbol can be held against, not one it must reach.

## The operating system's own input: does the whole journey work?

`os/os-hand.mjs` sees only the screen and sends only what a desktop sends:
pointer moves, clicks, and keys, through the virtual display. Use it for what
the debugging hand cannot reach or should not skip: finding the command, focus
after a dialog, the system's file chooser for a picture to trace, and a picture
pasted from the clipboard. Build its image as [TOOLS.md](TOOLS.md) says. It is
slower, so do one journey with it, not every drawing.

## Others

Each of these changes one thing and repeats step 7 of the recipe: the light and
dark themes; **Text colour** off, which shows the ink's stored colour; a pixel
ratio of 2 (`shoot --dpr 2`), which stands in for a dense display and is not
one; another text font; tracing over a picture, by hand, against copying from
beside it.
