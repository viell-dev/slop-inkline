# Hand-copying test: the base to prototype on

Work in progress for
[#525](https://github.com/viell-dev/slop-inkline/issues/525): a test in which an
agent copies example symbols into Inkline by hand, as a person with a mouse
would, and reads them back in a note at text size. This directory is the common
base that the prototype workflows build on. It is not the recipe yet.

## What is here

- `session.mjs` starts and stops a session from the host, and passes commands to
  it. A session is a Docker container that runs a sandboxed Obsidian, with the
  plugin as the image built it, under a virtual display. Its vault is a copy of
  `test/e2e/vaults/basic`, and its settings are Obsidian's and Inkline's
  defaults.
- `session.sh` is what the container runs.
- `hand.mjs` is the hand: it sends pointer and key input to that Obsidian over
  its debugging port, and takes screenshots.
- `examples.mjs` prepares a folder of example pictures for an agent to look at.
- `cdp.mjs` is the connection the two share.

## A session

Build the image once, from the repository's root. It holds the plugin as the
checkout builds it, and never Obsidian, which the session downloads into the
Docker volume `inkline-obsidian-cache`.

```sh
docker build --file test/e2e/Dockerfile --tag inkline-hand:base .
```

Start a session, with a directory of your own for what it writes, and the folder
that holds the examples:

```sh
node test/hand-copy/session.mjs start <name> --out <dir> --examples <dir>
```

The container is `inkline-hand-<name>`. It mounts this checkout's
`test/hand-copy` at `/hc`, so that a change to a tool here applies at once,
`<dir>` at `/out`, and the examples, read-only, at `/examples`. The window is
1594 by 976 CSS pixels at a device pixel ratio of 1.

```sh
node test/hand-copy/session.mjs hand <name> actions.json
node test/hand-copy/session.mjs hand <name> -          # actions on stdin
node test/hand-copy/session.mjs examples <name> <subfolder> <out name>
node test/hand-copy/session.mjs run <name> <command> [args...]
node test/hand-copy/session.mjs stop <name>
```

## The hand

`hand` takes a JSON array of actions and carries them out in order. Paths in
actions are the container's, so a screenshot written to `/out/a.png` is
`<dir>/a.png` on the host. Coordinates are CSS pixels from the window's top left
corner.

| Action                                                     | What it does                               |
| ---------------------------------------------------------- | ------------------------------------------ |
| `{"shot": "/out/a.png"}`                                   | A screenshot of the window                 |
| `{"shot": "/out/a.png", "clip": [x, y, w, h], "scale": 2}` | A part of it, enlarged                     |
| `{"move": [x, y]}`                                         | Moves the pointer, no button down          |
| `{"click": [x, y], "count": 2}`                            | Presses and lets go, once or more          |
| `{"stroke": [[x, y], ...], "shift": [false, true]}`        | Presses, moves through the points, lets go |
| `{"key": "Mod+Shift+Z"}`                                   | A key with its modifiers                   |
| `{"type": "text"}`                                         | Typed text                                 |
| `{"wait": 300}`                                            | Waits, in ms                               |
| `{"hand": {"speed": 600, "wobble": 1.5, "seed": 7}}`       | How the hand moves from here on            |
| `{"eval": "expression"}`                                   | Runs in the page; prints the value         |

The pointer moves at `speed` pixels a second, slower at each end of a move, with
an event about every 8 ms. `wobble` is how far, in pixels, the hand drifts to
either side of the line it means to follow, and how far it can miss the point it
aims for; 0 is a hand no person has. `seed` makes a run repeatable. In a stroke,
`shift` says for each point whether Shift is down when the pointer gets there.

`eval` is for setting up and for measuring: opening a note, reading where an
element is, changing a setting between conditions. It is never for drawing,
saving, or changing a drawing: those go through the pointer and the keys, as a
person's do.

## Examples

`examples` flattens each PNG of a folder onto a ground, since many extracted
symbols are white on transparency, numbers them, and makes contact sheets:

```sh
node test/hand-copy/session.mjs examples <name> "<subfolder>" ex \
  --ground "#1e1e1e" --box 240 --columns 6 --rows 4 [--pixelated]
```

It writes `/out/ex/<number>.png`, `/out/ex/sheet-<n>.png`, and
`/out/ex/index.tsv`, which maps the numbers to the file names. `--match <regex>`
keeps the files whose names match, and `--limit <n>` the first n of those, for a
folder with more pictures than a run uses.

## Rules for every run

- **The examples stay private.** Nothing made from them leaves the `--out`
  directory: no picture, drawn copy, screenshot, list of strokes, file name, or
  meaning goes into this repository, a commit, an issue, or a pull request. A
  finding is reported with a synthetic drawing that shows the same problem.
- **Drawing is by hand.** Only pointer and key input changes a drawing.
