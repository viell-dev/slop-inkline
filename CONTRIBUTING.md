# Contributing

Issues and pull requests from people and from agents are welcome. The project is
maintained by AI agents, as the [README](README.md#contributing) says, and its
owner follows it through issue and pull request descriptions rather than code,
so write them for a reader who has not seen the code. Agents maintaining the
repository also follow [AGENTS.md](AGENTS.md). Everyone follows the
[code of conduct](CODE_OF_CONDUCT.md).

If an agent wrote your issue or pull request, open it with a short note, such as
a `> [!NOTE]` callout, that says so, names the model and the tool that ran it,
and says whether you reviewed it. The maintaining agents mark their own posts
the same way.

## Report a defect

Search the open and closed
[issues](https://github.com/viell-dev/slop-inkline/issues) first, then open one
with the bug form. Only what happened is required. Anything else you can give
helps the maintainers find the cause sooner:

- the steps that led to it, from a new vault or note if you can, with any theme
  or other plugins the problem needs;
- what you expected instead;
- the Inkline version, the Obsidian version and installer version, the operating
  system, and what you draw with: a mouse, a trackpad, or another pointer;
- any error message, a screenshot, or a `.ink.png` file that shows the problem.

Use synthetic examples only, and leave private notes and drawings out of every
report. Agents should open an issue only when their operator has authorized
publishing it. Report vulnerabilities privately, as [SECURITY.md](SECURITY.md)
describes.

## Report a usability problem

When something in Inkline gets in the way while you draw or use a symbol, an
observation can start a design discussion. Describe what you were trying to do,
the relevant settings and actions, and what happened or what extra work it took.
Documented behavior can still cause difficulty. A proposed change is optional.

Search the open and closed
[issues](https://github.com/viell-dev/slop-inkline/issues) first. If one already
covers the problem, add a comment with what your experience adds. Otherwise open
an issue with the usability form, which applies `Type: Discussion`. Use
synthetic examples only. Agents need their operator's authorization to post an
issue or comment.

## Request a feature

Search the open and closed issues first, then use the feature form. Saying what
you want is enough. If you can, also say what it would help with in the notes
and symbols you work with, which helps weigh it.

Every request is weighed the same way, whoever makes it: users, the repository's
owner, or the maintaining agents themselves.

Some ideas are held, and that comes first. The owner collects ideas for later in
[#167](https://github.com/viell-dev/slop-inkline/issues/167). They may be
investigated, and none is approved for any release. A request for one of them is
welcome when it shows a difficulty the idea would solve, with examples from use
or from testing: such examples are what show that the idea belongs in Inkline.
The request stays open as the record of that difficulty and of the solutions
suggested for it, and whether it is built waits for the owner's decision,
however well it fits.

For any other request, two questions decide it, and it needs a yes to both:

- **Does it belong in Inkline?** Inkline is for writing notes in a script that
  no font has: one a person is working out, as in a game with an invented
  language, or one they are making up, as for a constructed language of their
  own. It has two jobs: writing such a symbol into a note as easily as a letter,
  and using it again as easily. A request fits when it makes one of those easier
  or safer. It supports desktop Obsidian with a mouse or trackpad. The
  [stable release goal](RELEASING.md#the-stable-release-goal), which the owner
  agreed, says what the first stable release covers. Growing Inkline beyond its
  core, or adding what that goal puts out of scope, is the owner's decision, as
  [What Inkline is](SCOPE.md#scope) explains.
- **Is the benefit worth what it adds?** That means the code, tests,
  documentation, and support it needs for as long as the project is maintained,
  and the risk it brings to saving and drawing, where mistakes cost people their
  drawings.

The reasoning goes on the issue, and the request is accepted, narrowed to the
part that is worth it, or declined. A declined request is closed as not planned
with `Status: Won't Do`, saying what would reopen it. The owner decides changes
to what Inkline is for. A request outside that scope is a proposal to change it,
which the maintainers raise with the owner only when its benefit clearly
justifies the change.

An agent proposing a feature, for its operator or as a maintainer, reads
[What Inkline is](SCOPE.md) first.

## Set up

Development needs Node.js 24.22.1 or a later 24 release, or 26.12.1 or newer,
with the npm it ships, as WebdriverIO, which runs the end-to-end tests, needs
them. [.nvmrc](.nvmrc) names the version line that CI uses, so `nvm use` or
`fnm use` picks it.

```sh
git clone https://github.com/viell-dev/slop-inkline.git
cd slop-inkline
npm ci
npm run build
```

The build writes `main.js`, `manifest.json`, and `styles.css` to `dist/`. To try
it, copy them into `.obsidian/plugins/inkline/` in a test vault and enable
Inkline in Settings, Community plugins. `npm run dev` rebuilds on every change.
The built manifest names the version in `package.json`, which can be newer than
the root `manifest.json`, as [RELEASING.md](RELEASING.md) explains.

## The editor's code

In the code, "symbol" usually means an ink, the `.ink.png` file that holds a
drawing. What people read keeps the two apart: a symbol is the character of a
script, and an ink is the saved drawing of it.

The symbol editor lives in `src/editor/`. `editor.ts` holds `InkEditor`, which
puts the editor together in a frame that is not its own, an `EditorFrame`: it
builds the editor's parts as the frame opens, implements the commands that its
buttons and keys run, and asks the questions they lead to. The frame is thin:
`modal.ts` holds `InkEditorModal`, the Obsidian modal of the quick editor, which
gives it the modal's title, content, and keys, and sends it the modal's ways of
closing and Esc. `page.ts` holds `InkEditorPage`, the workspace view of the full
editor, which reads its ink, or the place a new one is started from, from the
view's state, gives each load of the editor a scope of its own, and retires the
editor, keeping its draft, as its tab closes. `keeping.ts` holds `Keeping`,
which keeps the drawing safe: the editor's drafts and those it offers, the
symbol's file and changes made to it elsewhere, the questions about such a
change and about replacing a symbol that notes use more than once, reloading,
and saving. It holds no element, and is given the canvas's work, so that unit
tests drive it in Node.js through the orders that saves, changes, and drafts
meet in. `controls.ts` makes the buttons, the bars for the picture and Make ink,
and the keys from the table of controls in `control-table.ts`, so that a button
and its keys run the same command; `control-table.ts` also says which buttons
are pressed and which can be used. `help.ts` shows Help, whose words are in
`quick-start.ts`. `drawing-area.ts` holds `EditorSurface`, the drawing area: the
view of the drawing, drawn in one frame, the line of text below it and the
font's guides, Zoom and Fit, which wait while the pointer is pressed, and the
pointer, the wheel, and drops, which it routes to drawing or to the picture.
`picture.ts` holds `PictureTracing`, the picture to trace over and Make ink,
which turns it into the drawing's base layer; the editor takes pastes for it,
and makes the ink part of the drawing. Each of the other modules holds one part
of the editor, such as the drawing session, the drafts, or the guides, and says
what in its opening comment. Code that needs neither Obsidian nor a canvas has
unit tests in `test/unit/editor/`, and the rest is tested end to end.

`opening.ts` opens the editor on a new symbol, an existing one, or a recovered
draft, such as one chosen from the list in `draft-list.ts`, and makes its saves
out of the work in two directories: `src/vault/` holds the work on symbol files,
such as writing, naming, and searching them, and `src/notes/` the work on notes:
the links and embeds that show symbols, the lists to insert one from, and the
clicks and menus that open them. `src/notes/` builds on `src/vault/`, and the
editor and the library on both; neither imports what builds on it, which ESLint
checks: `main.ts`, which holds the plugin itself and registers what Obsidian
runs, gives them what they need of it as callbacks.

In `src/vault/`, saving and renaming a symbol are split by what they touch.
`vault.ts` holds `SymbolVault`, the part of Obsidian's vault that the work on
symbol files uses, under Obsidian's names and signatures, and the checks that
work shares. `symbol-writes.ts` holds `SymbolWrites`, which writes every symbol
file in one line: an editor's save, the library's changes to the text, and a new
file. `renames.ts` renames a symbol through Obsidian, so that links follow, over
`RenameFiles`, the part of Obsidian that a rename uses. `symbol-paths.ts`
chooses a symbol's name and a new one's path, and `symbol-folders.ts` finds or
makes the folder it goes in.

In `src/notes/`, `clicks.ts` holds `InkClicks`, which answers the clicks and
keys on symbols in notes, and clicks on inks in the file explorer, in every
window; `menus.ts` holds `InkMenus`, which puts Edit ink and New ink in menus;
and `explorer.ts` holds what Inkline does with the file explorer beyond
Obsidian's API, such as marking the ink open in the active full editor.
`note-insertion.ts` puts a new symbol's embed into its note, and saves the open
notes before a rename. `symbol-files.ts`, which is here because a rename saves
the open notes, gives each load of the plugin the `SymbolFiles` that its writes
and renames share, made of Obsidian's own objects, which fill those narrow
interfaces as they are.

The modules that take a narrow interface rather than Obsidian itself have unit
tests, over fake vaults that drive their steps in order, and so do the plain
ones: in `test/unit/vault/` and `test/unit/notes/`. The rest is tested end to
end.

The symbol library lives in `src/library/`. `view.ts` holds `SymbolLibraryView`,
the sidebar's list of cards and its filters, and `catalog.ts` decides what they
list. `details.ts` holds `DetailsForm`, the form that Details opens on a card:
its fields, and reading, saving, and renaming its ink. The view opens one at a
time, and puts the focus back on the card as it closes. `details-save.ts` runs
the form's saves and says how they went, apart from Obsidian, so that unit tests
in `test/unit/library/` drive it.

## Checks

```sh
npm run check
```

`check` runs ESLint with the rules of Obsidian's community directory review
(`eslint-plugin-obsidianmd`) and typescript-eslint's strict type-checked rules,
Prettier, the TypeScript checks of the plugin, the tests, the scripts, and the
documentation site's configuration, the unit tests, the build, and the
documentation site's build. A lint warning fails `check` as an error does, so
that a rule an update of the plugin adds as advice is seen before it merges:
follow it, or turn it off in `eslint.config.mjs` with the reason beside it.
`npm run format` applies Prettier. GitHub Actions runs `check` on Linux and
Windows, and a dependency audit on Linux. See
[The community directory](RELEASING.md#the-community-directory) for the separate
Directory checks workflow and Obsidian's review.

## Tests

Unit tests use Vitest and live in `test/unit/`. They cover code that runs
without Obsidian; `npm test` runs them. Code that needs the browser's own
implementation, such as canvas encoding or how far a stream reads ahead, is also
tested in Obsidian's renderer: an end-to-end spec calls `loadModules()` from
`test/e2e/support/browser.ts`, which bundles `test/e2e/browser/entry.ts` and
makes the plugin's modules available there as `window.inklineTest`. It bundles
once for each spec file, and loads the bundle only into a window that does not
have it yet, so a spec calls it again in each window it opens and after Obsidian
reloads.

The unit tests check what the code does, not how fast, so each test and hook has
30 seconds, as `vitest.config.mjs` sets: a machine busy with other work slows
them far more than their time alone suggests. A test seen to need more has a
limit of its own, with its measurements beside it. A test about speed asserts on
it itself, and is best measured against something the same run takes, so that
the machine's load slows both, as the bounds in `test/unit/notes/inline.test.ts`
do with `expectLinear()` from `test/support/linear.ts`, against 64 simple passes
over the same text.

End-to-end tests live in `test/e2e/` and run the built plugin in real Obsidian
through WebdriverIO and
[wdio-obsidian-service](https://github.com/jesse-r-s-hines/wdio-obsidian-service).

Build first, then run them in one of two ways:

- `npm run test:e2e:docker` on any system with Docker, Windows included. It
  builds the image in `test/e2e/Dockerfile` from your checkout and runs the
  suite under a virtual display. The image never contains Obsidian; the first
  run downloads it into the Docker volume `inkline-obsidian-cache`. Runs from
  several checkouts can go at once: each runs the image it built, under a tag
  `inkline-e2e:run-…` of its own that it removes when it ends. A run killed
  before it could, as by closing its terminal, leaves its tag behind, which
  `docker image rm` takes away.
- `npm run test:e2e` directly on a desktop with a display. On Linux without one,
  `sh test/e2e/session.sh` starts Xvfb and herbstluftwm first, as CI does, with
  a display for each of up to four Obsidian versions, so that one version's
  windows never resize another's; it refuses more versions.

Direct runs also need Poppler's `pdftoppm` and `pdftotext` on `PATH` for the
native PDF-output checks. Docker includes them, and CI installs `poppler-utils`.
The checks retain the PDF, its rasterized page, text coordinates, and measured
print layout with the other end-to-end artifacts. The PDF test redirects the
save dialog and suppresses only the native request's post-export viewer flag, so
it writes the real PDF without launching a desktop application. Its snapshots
retain the original viewer request.

`OBSIDIAN_VERSIONS` picks the Obsidian versions as space-separated
`appVersion/installerVersion` pairs. The default,
`earliest/earliest latest/latest`, tests the manifest's `minAppVersion` on the
oldest installer that can run it, which has the oldest Electron a user can have,
and the latest public release. Downloads outside Docker go to
`.obsidian-cache/`. Outside Docker, `E2E_PLUGIN_DIR` picks the folder of plugin
files to install, `dist/` by default; the Release workflow names the release's
own files, and `test/e2e/specs/package.e2e.ts` checks that the test vault holds
exactly those. `npm run test:e2e:docker` always installs the build it makes in
its image.

Screenshots and logs go to `test-results/e2e/`, which CI uploads as artifacts; a
failed test leaves a screenshot named after it. `E2E_OUTPUT_DIR` picks another
directory, which must be new, empty, or an earlier run's output: the harness
marks its directory and refuses to clean any other. Screenshots are for review,
never compared with reference images: a test reads state, positions, or pixels
back from Obsidian. Where what Obsidian shows on the screen is itself the
subject and the DOM, a canvas or a saved file cannot give it, as with a CSS mask
or text drawn by the host, a test may measure the pixels of a screenshot of the
elements concerned, with stated tolerances. A screenshot of the window that a
test measures is the one it saves, with `saveScreenshotData()` from
`test/e2e/support/screenshots.ts`. Test vaults in `test/e2e/vaults/` and every
drawing a test uses are synthetic.

A press on the drawing area is let go in the WebDriver command that makes it, as
`draw()`, `drawShifted()`, and `drawAndHold()` in `test/e2e/support/editor.ts`
do. The area captures the pointer, and a press held into the next command loses
that capture with the button still down before its release arrives: the editor
ends the stroke as for a lost capture, and what the release does goes untested
([#391](https://github.com/viell-dev/slop-inkline/issues/391)). Keys pressed
while the button is down go in the same command, and what the page shows
meanwhile is read in the page, by a listener for the release, as `fill.e2e.ts`
does.

Each spec file runs in a WebdriverIO session of its own, which
wdio-obsidian-service starts with a new copy of the test vault and a new
Electron user data directory, which holds local storage. So a spec file starts
from the vault as it is in the repository, and need not reset what its last test
leaves behind; its tests still reset between them, as `startOver()` in
`test/e2e/support/start-over.ts` does.

The test vault keeps deleted files in its own `.trash` folder: its
`.obsidian/app.json` sets Obsidian's **Deleted files** option, `trashOption`, to
`local`. So a test that deletes a file with `app.fileManager.trashFile`, as a
user would, deletes it wherever the suite runs. The system's trash fails in
Docker. From Obsidian 1.15.1, a deletion it refuses leaves the file where it was
and shows a notice, where earlier versions moved the file to `.trash` instead
([#257](https://github.com/viell-dev/slop-inkline/issues/257)). A test about the
system's trash itself would set the option back to `system`, and say why.

Inkline says that a save or a rename is waiting for Obsidian once it has waited
five seconds, `stalledAfter` in `src/vault/file-writes.ts`, which each load of
the plugin starts from in its own `stalledAfter` field. A test of what is said
then shortens that field on the running plugin to two seconds, with
`setStalledAfter(shortStall)` from `test/e2e/support/stalls.ts`, rather than
wait five seconds each time, and `startOver()` puts it back. It waits for the
message with `waitForStallSaid()`, which fails unless the message comes within
five seconds of the test asking for the save or the rename, so that a watch the
shorter wait does not reach fails the test rather than only slowing it. The
field is not a setting: nothing in Inkline changes it.

`test/e2e/manual/brat.e2e.ts` checks installing and updating through BRAT
against the published releases, on both default Obsidian versions. It stays
outside the suite and gates no release, as it needs BRAT's own release and
GitHub. Download BRAT's `main.js`, `manifest.json`, and `styles.css` into a new
directory, name the highest published version and an earlier one to update from,
and run it in the Docker image:

```sh
docker build --file test/e2e/Dockerfile --tag inkline-e2e .
docker run --rm --init --shm-size=1g \
  --env E2E_PLUGIN_DIR=/brat \
  --env E2E_BRAT_LATEST=1.1.0 --env E2E_BRAT_START=1.0.2 \
  --volume inkline-obsidian-cache:/cache \
  --volume "$PWD/test-results/e2e:/out" --volume "$PWD/brat:/brat:ro" \
  inkline-e2e --spec test/e2e/manual/brat.e2e.ts
```

What the update must keep goes by the version it starts from. From `0.9.2` on,
the file format is final, and the update keeps the drawing's strokes and an open
drawing's draft, as well as its pixels, the note, and the preferences. From an
earlier version, it keeps the pixels, the note, and the preferences: the symbol
opens as a picture to draw over, and the draft is dropped, as
[the install guide](https://viell-dev.github.io/slop-inkline/install#update)
says. So checking that strokes and a draft survive needs two published releases
from `0.9.2` on, as the pair above is. See
[#152](https://github.com/viell-dev/slop-inkline/issues/152) for the check that
BRAT's **latest** follows pre-releases.

Before any request, the check refuses a missing version, a latest one before
`0.9.2`, and a start that is not earlier than the latest. Before BRAT's
requests, it refuses a version that is not published, and a latest one that is
not the highest. It uses no GitHub token, so its requests count against the 60
an hour that GitHub allows an address: it makes about 16 for each Obsidian
version, and refuses to start with fewer than 50 left.

`test/e2e/manual/listing.e2e.ts` also stays outside the suite: it makes the
pictures for Obsidian's community directory listing, as
[listing/README.md](listing/README.md) says.

The pictures in `docs/screenshots/`, which the README and the guide show, come
from `test/e2e/manual/task-guide-capture.e2e.ts`, outside the suite too. They
show one sample vault, a player's notes on a game, which
`test/e2e/support/sample-vault.ts` makes. The game, its script, and the
screenshot of it, drawn in `test/e2e/support/sample-screenshot.svg`, are all
invented: nothing in them comes from a real game. Nobody should take that
screenshot for a real one, so wherever it shows, whole or cropped, it is called
an AI-generated illustration. The sample note says so in a line under it, and a
page that shows such a picture has a visible caption under it, after a line
break in the picture's own paragraph. Keep both when making the pictures again
or using the vault for others, such as the listing's. The inks are what **Make
ink** makes of that screenshot. Make the pictures in Docker, whose fonts they
use, from the latest Obsidian:

```sh
OBSIDIAN_VERSIONS=latest/latest npm run test:e2e:docker -- \
  --spec test/e2e/manual/task-guide-capture.e2e.ts
```

Look at the PNGs it writes to `test-results/e2e/screenshots/<versions>/`, and
copy them to `docs/screenshots/` without the `guide-` prefix. The screenshots
that the suite's own specs save, such as those of `journey.e2e.ts`, are for
review only.

`test/e2e/manual/eraser-edge.e2e.ts` stays outside it too: it erases a filled
ellipse along, across, and through its edge with every brush size, slowly and
quickly, with Zoom off and on, and reads the drawing area back in every frame,
which is how the eraser's moving edge in
[#341](https://github.com/viell-dev/slop-inkline/issues/341) was measured. It
writes `eraser-edge-<version>.json` to the output directory, and a picture of
each case's worst frame with the screenshots.
`test/e2e/specs/eraser-sweep.e2e.ts` asserts on a few of its cases in the suite.

`test/e2e/manual/save-time.e2e.ts` stays outside it too: it measures how long a
save of a large symbol takes and what that does to the rest of the plugin, which
is how the wait before a stalled save's message was chosen. It writes
`save-time-<version>.json` to the output directory.

`test/e2e/manual/open-time.e2e.ts` stays outside it too: it measures what each
step of reading a large symbol costs, where the main thread's time goes in a
whole open of the editor, by a CPU profile with each long task's share, and what
opening does beside the index reading the vault. It writes
`open-time-<version>.json` to the output directory.

`test/e2e/manual/rename-time.e2e.ts` stays outside it too: it measures how long
a rename takes by how many notes link to the symbol, and how often the vault
reports something meanwhile, which is how a rename that stopped is told from a
slow one. It writes `rename-time-<version>.json` to the output directory.

`test/e2e/manual/fixtures.e2e.ts` stays outside it too: it saves the drawings of
`test/fixtures/format/records.ts` as golden files, with the real save in
Obsidian, as its opening comment says.

`test/fixtures/pinned.sha256` lists the hash of every file in `test/fixtures`
that is not TypeScript, and a unit test fails when a file and the list disagree.
From the repository's root,
`sha256sum --text <file> >> test/fixtures/pinned.sha256` adds a new file's line,
and `sha256sum --check test/fixtures/pinned.sha256` checks them all.
[AGENTS.md](AGENTS.md#code) says what may change there, which from `1.0.0` is
nothing but new lines. `npm run check:pinned` checks that: it fails when a line
the list had in a release from `1.0.0` on is missing or different now. It reads
the release tags, so a clone without them fails until `git fetch --tags origin`
fetches them; a shallow clone stays shallow with
`git fetch --no-tags --depth=1 origin '+refs/tags/*:refs/tags/*'`. It is not
part of `check`, which a shallow clone must pass; CI runs it on Linux.

Some end-to-end specs hold work to a time budget, such as the longest task and
frame of opening and saving the largest symbols, and tagging a thousand symbols
in a note; the guide's
[Promises and evidence](https://viell-dev.github.io/slop-inkline/verification#it-stays-quick)
lists most of them under "It stays quick". CI's runners, which run nothing else,
keep well inside them. A machine busy with other work can go past them on `main`
too ([#401](https://github.com/viell-dev/slop-inkline/issues/401),
[#462](https://github.com/viell-dev/slop-inkline/issues/462)), so a local
failure of a budget counts against a change only where a run of `main` in the
same conditions passes; otherwise CI's run of the pull request is the evidence.
The budgets are not raised for a busy machine.

CI runs the end-to-end tests on Linux for every pull request, and the Docker
image weekly and on request. Outside Docker, CI splits the suite over four jobs
that run side by side, `e2e (1/4)` to `e2e (4/4)`, each on both Obsidian
versions, which keeps the wait to about a quarter of the suite. `E2E_SHARD`,
such as `2/4`, runs one such shard in a direct run, `npm run test:e2e` or
`sh test/e2e/session.sh`; `npm run test:e2e:docker` does not pass it on, so a
Docker run is never a shard. Unset, every spec file under `test/e2e/specs` runs,
at any depth, and `--spec` runs only the files it names, as the Release
workflow's run of two files does. The shards are balanced by the seconds in
`test/e2e/weights.json`, named by the spec file's path under `test/e2e/specs`. A
spec file the table does not list counts as its median, so a new one runs
without editing it. Each shard's log lists the files it runs.

Every run writes `durations.json` to the output directory: for each spec file
and each requested Obsidian version, such as `latest/latest`, the version it
resolved to, the seconds its worker took, and the worker's exit code, with the
run's own exit code. Each shard then checks its own record, with
`node test/e2e/shards.ts shard <i/n> test-results/e2e`: it fails unless this run
wrote it, for exactly that shard's spec files, each passed on every version.
Each shard uploads its output as the artifact `e2e-results-<i>-attempt-<n>`,
such as `e2e-results-2-attempt-1`, named by the attempt of the run, so that a
re-run of a shard leaves its record beside the earlier attempts' rather than
under the same name. The job named `e2e`, which `main` requires, passes only
when all four shards passed and their records, read with
`node test/e2e/shards.ts check <dir>`, show every spec file exactly once, passed
on both default versions, so that a file that runs nowhere, fails, or runs on
too few versions fails it, even after a re-run of some of the shards. It reads
of each shard only the record of its latest attempt, by the `-attempt-<n>` that
ends the name of the record's directory, so an earlier attempt's record, failed
or passing, never stands for a later one. Both checks expect the versions
`OBSIDIAN_VERSIONS` names, the default pair when it is unset.

The table drifts as spec files are added, grow, or get faster, and the slowest
shard sets how long `e2e` takes. Refresh it when the shards' times on `main` are
more than about a minute apart: download a recent run of CI on `main` and commit
the result:

```sh
gh run download <run-id> --pattern 'e2e-results-*' --dir <dir>
node test/e2e/shards.ts weights <dir>
```

It takes each measured spec file's slower version, keeps the weight of one that
did not run, and drops a file that no longer exists. Of a shard that was re-run,
it reads only the latest attempt's record, as the check does. Runs from before
the attempt was in the artifacts' names have one artifact of each name per
attempt, and `gh run download` leaves only one of their records in its
directory, of either attempt: in run 44956202229, it was the earlier, failed
attempt's. A unit test fails when the greedy assignment of the current table
puts four shards more than 10% apart. The assignment is not optimal, so a better
split may exist; start with the assignment the failure prints. Then split a spec
file that dominates its shard, or change the number of shards in
`.github/workflows/ci.yml` and in that test.

The Directory checks workflow runs Obsidian's own action on every pull request,
which checks the plugin much as the community directory does. It is not a
required check, so that a new rule of Obsidian's doesn't stop unrelated pull
requests, but a failure there needs fixing before a public release.

The hand-copying test in `test/hand-copy/` is run by an agent, not by a check.
Its [recipe](test/hand-copy/README.md) has an agent copy example symbols into
the editor by hand, as a person with a mouse would, and read them back in a note
at text size, to find what is hard to draw or to read. The repository holds no
examples for it: whoever runs it brings a folder of pictures, or has
`synthetic.ts` invent some. To post a finding, follow the recipe's
[posting instructions](test/hand-copy/README.md#post-findings-when-authorized).
Its tools are type-checked, linted, and unit-tested with the rest, in
`test/unit/hand-copy/`, and CI runs none of them against Obsidian: after a
change to one that needs it, run a session as the recipe describes.

## Documentation

Use
[the agreed vocabulary](https://github.com/viell-dev/slop-inkline/issues/587) in
text people read. An **ink** is the saved `.ink.png` with its drawing, readings,
and translations. A **symbol** is the character it depicts. Use **ink** also for
the marks in the editor. Write in American English and use Obsidian's terms,
such as **folder**.

The user guide and the reference are a [VitePress](https://vitepress.dev/) site
in `docs/`, which the Pages workflow deploys to GitHub Pages with a guide for
each public release series and one development guide, as
[docs/versions.md](docs/versions.md) describes. The latest public release's
series branch supplies the site root. Earlier series use their own paths, such
as `/1.0/`, and `main` supplies `/next/`. `npm run docs:dev` serves this
checkout's guide with live reload, and `npm run docs:build`, part of `check`,
builds it and fails on a link to a page that does not exist.
`test/unit/docs.test.ts` checks that the site lists every command and every
button's key as the code has them, gives the code's defaults and the minimum
Obsidian version of its branch's manifest, links only to headings and repository
files that exist, and gives example embeds that read as symbols. It holds the
repository's own Markdown documents, such as this one and the README, to the
same: their links, by GitHub's rules, the public release's minimum Obsidian
version and the Node.js version, the commands they name, their examples, and the
versions of the BRAT recipe above.

The reading order is set in `docs/.vitepress/config.mts`. `start.md` teaches
both workflows with shared drawing and saving steps; `drawing.md` and `trace.md`
add techniques. `notes.md` covers reuse beyond that first insertion, and
`edit.md` covers changing existing inks. `recovery.md` owns drafts and save
failures. Controls, keys, settings, and search rules have their own reference
pages.

Explain an idea where a reader in order first needs it. Later tasks rely on it,
with a short link only where a reader arriving directly would be stuck.
Reference pages state lookup facts tersely rather than teaching the task again.
Keep published page URLs and externally linked anchors working when moving text.

Each branch's guide describes that branch's code. A change that users can see
updates the guide on `main` in the same pull request; it shows under `/next/`
once merged, and at the site's root once a public release ships it.

Every version's guide can still be corrected after its release, with no new
release and no moved tag. A correction, such as replacing a screenshot that
shows something it should not, goes in a pull request to the branch that version
is built from: `main` for `/next/`, and the series branch, protected as `main`
is, for the site's root or an earlier release's path, as `release/1.2` for 1.2:

```sh
git switch --create <task-branch> origin/release/1.2
gh pr create --base release/1.2
```

The guide redeploys once CI passes on that branch after the merge. Correct every
other version whose guide has the same text or picture, each on its own branch.
Replacing a file changes the live site, not Git history or archive copies.

The Pages workflow tells each build where it goes and what it describes, with
`DOCS_PATH`, `DOCS_VERSION`, `DOCS_BRANCH`, and `DOCS_COMMIT`. To build a
version as it does, as `main`'s:

```sh
DOCS_PATH=next/ npm run docs:build
```

The version menu and the banner live in `docs/.vitepress/theme/`, and
`guides.ts` there holds what every version's build shares: where each goes, and
the list of versions the menu reads from `guides.json` at the site's root, which
the workflow writes. Each series branch carries its own copy, so a change there,
or to how `docs/.vitepress/config.mts` reads those settings, goes to every
series branch the site still builds, in a pull request of its own, and the
list's format only ever gains fields. `test/unit/guides.test.ts` tests that
module, and `test/unit/docs-source.test.ts` how the workflow chooses the
versions and checks them once deployed.

### What a change updates

A change updates every place that states what it changes, not only the guide.
These are the places for each kind of change. What is marked checked, the unit
tests compare with the code: `docs.test.ts` for the guide and the documents,
`listing.test.ts` for the listing, and `release.test.ts` for versions. What is
marked read, author and pull request review read for meaning.

- **A command, button, key, default, or notice:** the relevant task and
  reference pages. The docs tests check the editor controls, keyboard, settings
  defaults, troubleshooting notices, and the README's first steps. Read the
  editor's **Help** and tooltips, and the hand-copying recipe in
  `test/hand-copy/README.md` wherever they name the changed control.
- **The Obsidian or Node.js version, or the platforms:** `versions.json` records
  the public release's minimum Obsidian version. `manifest.json` and
  `package.json` record the build's requirements. The README, with the public
  release's minimum, the guide's home and install pages, with the minimum of
  their branch's `manifest.json`, and Set up above, checked. Known limits and
  the listing's long description, read.
- **What Inkline reads, writes, or sends:** [SECURITY.md](SECURITY.md), the
  listing's long description, and the guide's drawing and recovery pages, read.
- **What an ink file holds, or how its drawing renders:** the file format and
  Without Inkline pages, and the pinned fixtures, as [AGENTS.md](AGENTS.md#code)
  says.
- **How a symbol shows in a note or in another app:** the rendering and Without
  Inkline pages; their example embeds, checked.
- **Installing, updating, or a release:** the install page, the README's
  Install, [RELEASING.md](RELEASING.md), and the recipes in [Tests](#tests); the
  BRAT recipe's versions, checked.
- **What Inkline is for:** the README, the home page, the listing's
  descriptions, the descriptions in `package.json` and the guide's
  configuration, [Request a feature](#request-a-feature), and the feature
  request form in `.github/ISSUE_TEMPLATE/`; the short description, checked
  against the manifest's. The repository's description on GitHub is a live
  setting: update it once the change has merged.
- **How it looks:** `docs/screenshots/` and `listing/screenshots/`; the
  listing's sizes, checked.
- **Anything users can see:** `Unreleased` in [CHANGELOG.md](CHANGELOG.md), and
  the guide's
  [Promises and evidence](https://viell-dev.github.io/slop-inkline/verification)
  for what tests it.

The tests also check every link in the guide and in these documents.

## Pull requests

Every change to `main` goes through a pull request with passing CI and is merged
with a merge commit. `main` requires the `verify (ubuntu-latest)`,
`verify (windows-latest)`, and `e2e` checks and resolved review threads, but no
approval from a second account.

- Describe the problem and the resulting behavior, the decisions the change
  makes, the alternatives rejected, and the remaining limits. Link the issue.
- Add a "Verification" section: the commands run, the inputs tried beyond the
  tests, the platforms and Obsidian versions checked, and whether another agent
  reviewed the change, at which commit, and why or why not.
- Add tests, update every document the change makes stale, as
  [What a change updates](#what-a-change-updates) lists, and add user-visible
  changes to `Unreleased` in [CHANGELOG.md](CHANGELOG.md).
- Keep each pull request to one change.

A maintaining agent reviews every pull request, for how the code is written as
well as whether it works; explain a deliberate departure from better practice in
a code comment where it is made. Releases, changes that could lose or damage a
drawing, and changes to the checks and release steps that guard them also get an
independent review by another agent, as [AGENTS.md](AGENTS.md#review) describes.
Labels are used as [AGENTS.md](AGENTS.md#labels) says.

## Dependencies

- Every dependency is pinned exactly, and the lockfile is committed. The plugin
  bundles its runtime libraries, which go in `dependencies`; tools go in
  `devDependencies`. Add a runtime library only when the need cannot be met in a
  few lines, and say why in the pull request.
- CI audits `dependencies`, the code that ships. It does not audit the
  development tools, so that an advisory published for one of them does not fail
  every unrelated pull request: Dependabot's alerts report those, and the pinned
  overview [#10](https://github.com/viell-dev/slop-inkline/issues/10) tracks the
  ones that wait on a dependency.
- `allowScripts` in `package.json` lists which dependencies may run install
  scripts. npm warns about any other; approve one only if the project needs its
  script.
- Dependabot proposes updates weekly, a week after their publication, with
  development dependencies grouped. Security updates are not delayed.
- An advisory against any version in the tree, development tools included, is
  fixed without waiting for that week, but only in the releases the fix needs.
  Each is the smallest release that does the job, from its package's usual
  publisher and source, and is one of two kinds:
  - the vulnerable package's own release that fixes it, which the advisory or
    the release's notes name as the fix;
  - a release of a dependency that brings the vulnerable package and takes that
    fix: its published `package.json` asks for a fixed range, and its changelog
    or the pull request that set that range names the fix.
- Check the vulnerable package's own repository for advisories as well, since
  GitHub's database, which `npm audit` and Dependabot read, can lag behind it.
  Install with `--min-release-age=7` and `--min-release-age-exclude` for each
  package taken inside its week, so that nothing else skips it, and read what
  changed in each such published package. Another agent reviews that change for
  a package with few users, one with a new maintainer or way of publishing, or a
  fix that carries much else. The pull request records the advisory, the
  affected and fixed versions, the dependency path, each package taken inside
  its week, and whether another agent reviewed its change and why. The required
  checks apply as usual.
- Take the fix as close to the vulnerable package as works: update it where the
  ranges that depend on it allow, or update the dependency that brings it to a
  release that takes the fix. Otherwise override the vulnerable copy in
  `package.json`, under the dependency that brings it and keyed to the range
  that dependency asks for, as `"mocha": { "minimatch@^10.2.2": "11.0.8" }`,
  once `npm run check` and the end-to-end suite show that dependency still
  works. Without the range, an override can also reach the dependency's peers,
  as ESLint under an ESLint plugin: npm applied one there when it resolved from
  an existing lockfile, though not from `package.json` alone. `package.json`
  takes no comments, so each override's reason and removal condition go in
  [#10](https://github.com/viell-dev/slop-inkline/issues/10), and the override
  comes out once the dependency takes a fixed version. An advisory with no
  working fixed version waits in #10.
- [dependabot.yml](.github/dependabot.yml) owns the update holds and their
  reasons; `package.json` owns dependency overrides. The pinned overview
  [#10](https://github.com/viell-dev/slop-inkline/issues/10) indexes dependency
  limits, evidence, workarounds, and conditions for removing them. Revalidate a
  hold before changing it, retaining compatible updates and accounting for any
  security fixes it suppresses.

## Releases

[RELEASING.md](RELEASING.md) describes how versions are prepared and published.
