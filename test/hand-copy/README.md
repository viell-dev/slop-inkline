# Hand-copy test tools

These tools run Inkline in a disposable Obsidian vault. They send pointer and
key input, prepare example pictures, replay drawings, and measure symbols in
notes. They require Node.js 24 and Docker. The tools use Node's built-ins.

Keep example pictures and anything made from them in a private output folder.
Draw and save through the editor with pointer and key input. Use page evaluation
for setup and measurements.

## session.mjs

Run this launcher on the host. Build the base image from the repository root.

```sh
docker build --file test/e2e/Dockerfile --tag inkline-hand:base .
node test/hand-copy/session.mjs start <name> --out <dir> --examples <dir>
```

- `start <name> --out <dir>` creates the output folder if needed and starts
  `inkline-hand-<name>`. It mounts the output at `/out` and this checkout's
  tools read-only at `/hc`. Edits to the tools are live.
- `--examples <dir>` mounts a folder read-only at `/examples`.
- `--image <tag>` selects the image. Default is `inkline-hand:base`.
- `--screen <width>x<height>x<depth>` sets the virtual display. Default is
  `1600x1000x24`, which gives a 1594 by 976 CSS-pixel window at pixel ratio 1.
- `hand <name> <file.json>` sends a host action file to `hand.mjs`. Use `-` to
  send JSON on standard input.
- `examples <name> <subfolder> <output> [flags]` takes examples from the named
  subfolder and writes to `/out/<output>`. Use `.` for `/examples`.
- `run <name> [--stdin] <command> [args...]` runs in `/hc` inside the session.
  Use `--stdin` before the command to pipe input into it.
- `stop <name>` removes the container and its temporary vault. The mounted
  output remains on the host.

On Windows, use PowerShell or prefix the Node command with `MSYS_NO_PATHCONV=1`
in Git Bash when passing container paths.

```sh
MSYS_NO_PATHCONV=1 node test/hand-copy/session.mjs run demo ls /out
node test/hand-copy/session.mjs hand demo actions.json
```

Paths in action JSON are always container paths. For example, `/out/look.png`
reaches the host folder given to `--out`.

## session.sh

The launcher uses `sh /hc/session.sh` as the container entrypoint. The script
starts Xvfb and the window manager on display `:99`, launches a copy of the test
vault with the built plugin, and waits for Obsidian's debugging port. Obsidian
downloads go in the cache volume. The host environment variable
`INKLINE_OBSIDIAN_CACHE_VOLUME` selects it (default `inkline-obsidian-cache`).

The container variables are `HAND_SCREEN`, `HAND_VAULT`, `E2E_PLUGIN_DIR`,
`HAND_OBSIDIAN`, `HAND_INSTALLER`, and `OBSIDIAN_CACHE_DIR`. The app and
installer versions default to `latest` and the cache path is `/cache`.

## cdp.mjs

Shared connection to Obsidian's local Chrome DevTools Protocol. `Page.open()`
connects to the app window. `Page.open(titlePrefix)` selects a window by title.
`send(method, params)` calls the protocol. `evaluate(expression)` runs a page
expression, and `evaluate(fn, arg)` calls a function with a JSON argument.
`close()` closes the connection. `HAND_PORT` defaults to 9222.

## hand.mjs

Reads a JSON array and runs its actions in order. From inside the session use
`node hand.mjs '<json>'`, `node hand.mjs @/out/actions.json`, or
`node hand.mjs -`. From the host, use `session.mjs hand`.

Coordinates are CSS pixels from the window's top left. The examples below show
the fields each action takes.

- `{"shot": "/out/window.png"}` writes a window screenshot. Add
  `"clip": [x, y, width, height]` and optionally `"scale": 2` to crop and
  enlarge. The default scale for a crop is 1.
- `{"look": "/out/look.png", "clip": [x, y, width, height]}` adds rulers in
  window coordinates to a crop. Default scale is 2. `"step": 10` is the default
  tick interval in CSS pixels. Every fifth tick has a number.
- `{"move": [x, y]}` moves without pressing. `{"click": [x, y]}` presses and
  releases. Add `"count": 2` for a double click. Use `"click": "here"` to press
  where the pointer is.
- `{"stroke": [[x, y], ...]}` presses at the first point, moves through the
  rest, and releases. The first point can be `"here"`. Optional `"shift"` is a
  Boolean array. Each value sets Shift for the corresponding point.
- `{"wheel": [x, y], "deltaY": 120}` moves there and rolls the wheel vertically.
  A positive delta scrolls down.
- `{"key": "Mod+Shift+Z"}` sends a key. Mod and Ctrl mean Control. Other
  modifiers are Alt, Meta, and Shift. Keys include single characters, Enter,
  Escape, Backspace, Delete, Tab, Home, End, ArrowLeft, ArrowUp, ArrowRight,
  ArrowDown, Space, Minus, and Plus.
- `{"type": "some text"}` enters text one character at a time.
- `{"wait": 300}` waits in milliseconds.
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

Command runs keep the pointer position, speed, wobble, and random state in
`HAND_STATE` (default `/tmp/hand-state.json`). They append a record of the
actions, counts, and elapsed time to `HAND_LOG` (default `/out/hand-log.jsonl`)
if its directory exists. The module also exports `Hand` for input, `capture` for
PNG data, and `shot` to write a PNG.

## examples.mjs

Flattens PNGs on a ground, numbers them, and lays out contact sheets. Run
through `session.mjs examples` or inside the session as follows.

```sh
node examples.mjs <source dir> <out dir> [flags]
```

- `--ground` sets the background colour (default `#1e1e1e`).
- `--box` sets the longest side of a prepared picture (default 240 px).
- `--columns` and `--rows` set each sheet's layout (default 6 by 4).
- `--pixelated` uses nearest-neighbour scaling.
- `--match <regex>` filters filenames. `--limit <n>` keeps the first n matches.

Output includes `<number>.png`, `sheet-<n>.png`, and `index.tsv` mapping numbers
to source filenames.

## synthetic.mjs

Runs on the host and generates seeded white-on-transparent PNGs and a
`sheet.png` showing them on dark ground.

```sh
node test/hand-copy/synthetic.mjs <out dir> [flags]
```

- `--seed` sets the random seed (default 1).
- `--each` sets the number of pictures of each kind (default 6).
- `--size` sets the side of each square PNG in pixels (default 200).
- `--kinds` takes a comma-separated list. The default contains all five kinds:
  `blocks` (cut-outs), `lattice` (related line shapes), `dense` (many strokes),
  `pixels` (small pixel shapes), and `brush` (tapered strokes).

## replay.mjs

Runs plans through the editor and saves each copy by its attempt name. It
expects an open editable Live Preview note and a closed Inkline editor.

```sh
node test/hand-copy/session.mjs run demo node replay.mjs /out/attempts.json
```

The manifest is a JSON array of attempts. For example:

```json
[
  {
    "name": "sample-letter-s",
    "planFile": "plan.json",
    "condition": {
      "place": "letter",
      "brush": "S",
      "seed": 7,
      "wobble": 3,
      "speed": 800,
      "grid": false,
      "gridCells": 5,
      "zoom": false
    }
  }
]
```

Names are lowercase letters, digits, or hyphens, start with a letter or digit,
and have at most 41 characters. Use a fresh name for each attempt. `planFile` is
relative to `/out`. A plan looks like this:

```json
{
  "round": 1,
  "box": { "top": 1, "bottom": 0 },
  "strokes": [
    {
      "tool": "pen",
      "brush": "S",
      "shift": false,
      "points": [
        [0, 0],
        [0.2, 1]
      ]
    }
  ]
}
```

`round` is a positive integer. Coordinates count x-height units, with x zero at
the surface's centre and y zero at the baseline. Positive y goes up. Tools are
`pen`, `eraser`, or `ellipse`. An ellipse needs two corner points and can set
`"fill": true`. A pen or eraser needs at least one point. `{"undo": true}`
undoes a preceding stroke. A plan must leave ink to save.

The condition sets the seed, positive wobble, positive speed, Grid on or off,
Grid size from 2 to 10, and Zoom on or off. Optional `brush` (`S`, `M`, `L`,
`XL`) and `shift` override each stroke's choice.

Optional `place` is `"letter"` (cap to baseline), `"line"` (ascender to
descender), or `{"top": "xheight", "bottom": "baseline"}`. Custom guide names
are `ascender`, `cap`, `xheight`, `baseline`, and `descender`, in that order.
Replay fits the plan box to those rows with one scale for both axes. The plan
keeps its horizontal centre and the brush keeps its size. Omit `box` to use the
highest and lowest points. Omit `place` for the original x-height coordinates. A
placed box needs a top above its bottom.

Each attempt gets `/out/<name>/record.json`, with settings, measured guides,
placement and scale, gesture targets, elapsed time, and status. A saved attempt
includes `editor.png` and `note.png`. On an error during replay, the runner
records the failure, tries to write `failure.png`, and stops.

## reading/prepare.mjs

`similar <folder> [--ink light|dark] [--top n]` prints ranked look-alikes to
standard output as tab-separated rows. The ranking uses ink overlap and also
checks mirrors. Default is light ink and five candidates.

```sh
node test/hand-copy/session.mjs run demo node reading/prepare.mjs \
  build /out/reading-plan.json /out/prep
```

`build <plan.json> <out dir>` reads PNGs and writes `pictures/` for Make ink,
`sheets/` for readers, and `key.json` for scoring. The plan fields are:

- `examples` is the root path in the container. `ink` is `light` (default) or
  `dark`. `seed` (default 1) shuffles the sheets.
- `sizes` maps `letter` and/or `line` to `{ "top": n, "bottom": n }`. Each
  number is a fraction of the surface height from its top. Use measured cap and
  baseline fractions for `letter`, and ascender and descender fractions for
  `line`. The prepared files are named `A1-letter.png` and `A1-line.png` for
  example. `pictureHeight` defaults to 600 px.
- For a single size, the original `line` box field also works, with optional
  `suffix` for the picture names.
- `sets` is an array. Each set has an uppercase one-letter `name`, a `folder`
  relative to `examples`, a `kind` description, a `symbols` array of objects
  with `file` and optional `kind`, a `distractors` array of filenames, and
  `line`, the slot order as one-based indices into `symbols`. A set may override
  `ink`. The first symbol in set A is `A1`.
- Optional `control` has `characters` (candidate string), `line` (the characters
  in the note, as a string), and `font` for the sheet. Use Canadian Aboriginal
  syllabics (U+1400 to U+167F) for the pixel measurements.

## reading/ink.mjs

```sh
node test/hand-copy/session.mjs run demo node reading/ink.mjs \
  /out/prep/pictures --note Symbols.md --shots /out/ink-shots
```

Reads a folder of PNGs. For each file it pastes the picture, clicks Make ink and
Apply, and saves through the editor. Each symbol is named after its picture's
basename and embedded in the vault note. `--note` selects the vault note
(default `Symbols.md`). `--only A1-letter,B2-line` selects names without the PNG
extension. `--shots <dir>` keeps each Make ink preview.

## reading/page.mjs

Use `session.mjs run <name> node reading/page.mjs <command> ...`.

- `note <layout.json>` writes or replaces a vault note and opens it in Reading
  view. The layout has a vault `path`, a `template` for each paragraph, and
  `lines` in screen order. For compatibility with the reader brief, use this
  template:

  ```text
  {label}. Code {code} reads {1} {2} {3} and {4} {5} {6} here.
  ```

  Each line has a one-letter `label` matching its set and a `code` of letters
  and digits. Give it six `symbols` or a control `characters` string. The
  control label follows the last set. A symbol slot can be a saved name without
  `.ink.png`, in the order recorded by the key. To put copies side by side or
  change the order, supply the example ID, saved name, copy method (`make-ink`,
  `hand`, or `replay`), and drawn size (`letter` or `line`) per slot.

  ```json
  { "name": "saved-copy", "id": "A1", "method": "hand", "size": "letter" }
  ```

  Names must exist unambiguously in the vault. Slot metadata is held for the
  active test note in the session window until another layout is loaded or the
  window reloads. Run `note` again after a reload.

- `condition '<json>'` sets any of `fontSize` (CSS pixels), `theme` (`light` or
  `dark`), `symbolScale` (percent, such as 100, 150, or 200), and `textColor`
  (Boolean). It prints the actual settings.
- `shoot <out prefix> [--dpr 2] [--enlarge 3] [--pad 12]` writes `<prefix>.png`
  at native size, `<prefix>-x<n>.png` if enlargement is above 1, and
  `<prefix>.json` with settings and per-slot measurements. The options set the
  temporary pixel ratio (default 1), enlargement (default 3), and crop padding
  in CSS pixels (default 12). The page must fit the window. Measurements include
  ink size, stroke widths, coverage, faint ink, contrast, and holes, with pixel
  units at the shot's ratio.

## reading/brief.mjs

```sh
node test/hand-copy/reading/brief.mjs <note.png> <sheets dir> <reader dir>
```

Runs on the host or in the session. Copies the image and the set sheets to the
reader's folder under neutral names and writes and prints `brief.md`. With
`--enlarged <n>`, it describes the supplied image as enlarged n times. Supply
the enlarged PNG itself.

## reading/reader.md

Template filled by `brief.mjs`. It names the files and asks for one JSON object
keyed by line label, with the read `code` and six `symbols` answers. Each answer
has candidate number `n` (0 for no match) and `sure` from 1 to 5.

## reading/score.mjs

```sh
node test/hand-copy/reading/score.mjs <run.json> <out dir>
```

Runs on the host or in the session. The run file points to the key and an array
of conditions. Paths are relative to that file. Each condition has `name`, a
`shot` prefix without `.json`, an `answers` directory with one JSON file per
reader, and optional `notes`.

```json
{
  "key": "prep/key.json",
  "conditions": [
    { "name": "base16", "shot": "shots/base16", "answers": "answers/q01" }
  ]
}
```

Writes `slots.tsv` with the identities, copy names, reader answers, and
measurements for each slot. `summary.md` reports scores by condition, set, copy
method and drawn size where given, control scores, reader agreement, sureness,
and which measurements predict misreading.

## os/Dockerfile

Adds xdotool, ImageMagick, and xclip to the base image for Linux desktop input,
screen capture, and the system clipboard.

```sh
docker build -f test/hand-copy/os/Dockerfile \
  -t inkline-hand:os test/hand-copy/os
node test/hand-copy/session.mjs start demo-os --out runs/demo-os \
  --image inkline-hand:os
```

## os/os-hand.mjs

Uses the virtual desktop at display `:99`. Coordinates are screen pixels,
including the window frame. Run with a JSON action file as the only argument, or
use `-` for standard input with `run --stdin`.

```sh
node test/hand-copy/session.mjs run demo-os node os/os-hand.mjs \
  /out/actions.json
```

- `{"shot": "/out/screen.png"}` captures the desktop.
- `{"crop": "/out/screen.png", "geometry": "200x100+30+40", "out": "a.png"}`
  crops with ImageMagick's width, height, and offsets and enlarges to 200%.
- `{"move": [x, y]}` moves the pointer.
- `{"click": [x, y], "button": 1}` moves and clicks. Button 1 is the default.
- `{"stroke": [[x, y], ...]}` drags from the first point through the rest,
  adding a small seeded jitter. The seed resets on each command run.
- `{"key": "ctrl+p"}` sends an xdotool key combination.
- `{"type": "text"}` types text.
- `{"wait": 300}` waits in milliseconds.

Each successful action is logged to `/out/os-actions.jsonl` with elapsed time.
