# Going further than the core run

The [recipe](README.md) is one agent's run of about an hour. Each test here
answers one more question. Do one when a finding from the core run needs it, not
all of them every time. The recipe's rules hold in each, and
[TOOLS.md](TOOLS.md) describes every tool and flag.

## Fresh readers: can the copies be told apart?

In the core run you looked at copies whose identity you knew. Here, agents that
know nothing are shown a capture of the note and a sheet of numbered candidates,
and say which candidate each item is. Use it for a finding that matters: a
baseline and its rescue first.

A reader is a fresh agent with no memory of your run. If you cannot start one,
write the packets and hand them over with your report; do not answer them
yourself.

1. **Plan the sets.** A set is a few symbols a reader must tell apart, with
   their nearest look-alikes added to the sheet as distractors. Give each set
   one symbol that is on no sheet (`"absent": true`; its right answer is 0) and
   one clearly different shape that must be found (`clearControl`). Draw the
   line's items with repeats (`"line": {"count": 6, "seed": 7}`). Add a
   `control` line in a font's own script.
2. **Prepare** with `reading/prepare.mjs build`: it writes the candidate sheets
   and the key that scoring uses.
3. **Write the note** with `reading/page.mjs note`, giving each slot the saved
   copy to show: your hand copies, and converted copies if you made them (see
   below). Then set one condition and `shoot` it.
4. **Write a packet for each reader** with `reading/brief.mjs --sealed`: a
   folder holding the capture, the sheets, and the reader's instructions, with
   nothing in its names or text that gives away the answers or the condition.
5. **Start each reader** with its packet folder and nothing else. One reader
   sees one condition. A reader that sees a baseline and then its rescue learns
   from the first.
6. **Score** the answers with `reading/score.mjs`.

Read the result with care:

- The clear shape must be found, the font's script must be read, and an absent
  item must be answered 0. If not, the packet or the reader is at fault, and the
  other answers mean little. Keep the result and say so.
- Count by symbol, not by answer. Six slots showing two symbols are two results.
  Three readers of one model show how steady that model is, not how three people
  would do.
- Use one model for a comparison, then another model on the case that matters.
  Name the models in the report.
- A reader that picks the right candidate has told shapes apart with a sheet
  beside it. That is less than reading a script, and it is not a person.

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

Each of these changes one thing and repeats step 6 of the recipe: the light and
dark themes; **Text colour** off, which shows the ink's stored colour; a pixel
ratio of 2 (`shoot --dpr 2`), which stands in for a dense display and is not
one; another text font; tracing over a picture, by hand, against copying from
beside it.
