# Releasing

A release is a GitHub release whose tag is the version, with no `v` prefix,
carrying the three files Obsidian installs: `main.js`, `manifest.json`, and
`styles.css`, plus `inkline-<version>.zip` containing those files inside an
`inkline/` directory for extraction into `.obsidian/plugins/`, and a copy of
[the format's specification](#the-formats-specification). The
[Release workflow](.github/workflows/release.yml) builds them from `main`,
attests their build provenance, and publishes the loose files, the ZIP, and the
specification with a `SHA256SUMS` file. Published versions, tags, and release
assets are never replaced: a correction gets a new version. The repository's
immutable releases setting enforces this for published releases.

Versions are plain `x.y.z`, with no `v` prefix, build metadata or prerelease
suffix. **An odd minor version is a pre-release, and an even one a public
release:**

| Versions            | What they are                                                                |
| ------------------- | ---------------------------------------------------------------------------- |
| `0.9.0`, `0.9.1`, … | Pre-releases of `1.0.0`, the first public release                            |
| `1.0.0`, `1.0.1`, … | Public releases; a patch is a fix, until `1.1.0` is published                |
| `1.1.0`, `1.1.1`, … | Pre-releases of `1.2.0`, the next public release, which is also the next fix |

A line of pre-releases counts its builds in the patch number, and leads to the
next even minor version, or from the last odd minor of a major version to the
next major. Each pre-release carries GitHub's prerelease flag, and its section
of the changelog, which is its release notes, opens by saying its stage:

- **alpha:** features still arrive and change. Before the first public release,
  the file format was a draft and compatibility between alphas could change.
  Later alphas follow the
  [file format's compatibility rules](docs/file-format.md#versions). An agreed
  release goal sets the conditions for leaving alpha.
- **beta:** the features of the agreed stable release goal are complete; fixes
  and polish follow. A beta that needs a new feature gives way to an alpha of
  the next pre-release line.
- **rc:** a build meant to become the public release unchanged, for its last
  checks, including the human pass described below.

**This is an exception to the SemVer prerelease convention,** for a host that
cannot order it. Obsidian compares versions number by number, so its updater
takes `1.0.0-rc.1` for newer than `1.0.0` and would never offer `1.0.0` to
someone who installed the rc, and its community directory accepts only `x.y.z`.
With plain versions, Obsidian, BRAT and SemVer all order releases the same way.
Users tell a pre-release by its odd minor version and its prerelease flag on
GitHub. The owner's decision and the evidence are in
[#141](https://github.com/viell-dev/slop-inkline/issues/141). Revisit it if
Obsidian orders SemVer prerelease versions correctly, or offers a channel for
pre-releases. Releases before `0.9.0` carried SemVer suffixes, as
`0.3.0-alpha.8`, and stay pre-releases; `0.9.0` sorts above all of them, in
either order.

Leaving alpha needs a stable release goal agreed with the owner: what the first
stable release supports, its tasks, formats, and platforms, what stays out, and
when beta, rc, and stable begin. The maintaining agents propose it in an issue
with `Needs: Owner`, record the agreement there, and link it here. With a goal
agreed, they move to beta and rc on the evidence, recorded in the release pull
request; a case the goal does not settle goes back to the owner. The agreed goal
is [below](#the-stable-release-goal); the owner decided on 2026-11-05 that the
builds after 0.3.0-alpha.8 are betas. The goals for [`1.2.0`](#the-goal-for-120)
and [`1.4.0`](#the-goal-for-140) follow it.

Each new version must be higher than every published version, in SemVer's order
and in Obsidian's, or someone on that version is never offered it. The two
differ on the old suffixes: Obsidian reads `0.3.0-alpha.8` as the numbers 0, 3,
0, 8, and so ranks it above `0.3.0`. `node scripts/publish.ts order <version>`
checks both against the published releases, and the Release workflow runs it.

This covers public releases too. A patch such as `1.0.1` is a fix only until the
next pre-release line starts: once `1.1.0` is published, `1.0.1` is lower than
it and is refused, so a fix for the public line is the next public release,
`1.2.0`. Releases come from `main` alone, so a `1.0.1` built then would hold
`1.1.x` anyway.

From `1.2`, each public release series also has a branch, `release/<series>`,
made from the tag of its first public release, which its guide is built from, as
[Documentation](#documentation) says. A later public release of the series,
published from `main`, as `1.2.1` before `1.3.0` is published, is merged into
that branch afterwards, which is a step of its release. Publishing a fix from
the series branch itself, as a `1.2.1` from `release/1.2` during `1.3.x`,
holding none of `main`'s changes, is not possible yet: the Release workflow, the
version order above, and the metadata on `main` that Obsidian reads do not allow
it, and [#593](https://github.com/viell-dev/slop-inkline/issues/593) records
what it needs. Until it is built, every release is published from `main`.

Every release, public or pre-release, is a GitHub release with the install ZIP
and the loose files: Obsidian's own installer and BRAT download `main.js`,
`manifest.json`, and `styles.css` by name, and the ZIP is for installing by
hand, the route the [install guide](docs/install.md) describes. From 0.9.4, each
also carries the format's specification, which no installer reads. BRAT is an
optional alternative, never a requirement
([#149](https://github.com/viell-dev/slop-inkline/issues/149)). The first public
release, `1.0.0`, is also the first to go to Obsidian's community directory,
which lists public releases only.

The maintaining agents publish prereleases once ready by the steps below,
without asking the owner for each one: GitHub releases are the plugin's channel.
**Stable publication is on hold by the owner's explicit instruction in
[#5](https://github.com/viell-dev/slop-inkline/issues/5).** Passing human
testing does not lift it. A stable release requires the owner's explicit change
of direction as well as the agreed goal, human evidence, and blocker
dispositions below. Each public release has a tracker that links its human test
requests and remaining work: #5 for `1.0.0`,
[#453](https://github.com/viell-dev/slop-inkline/issues/453) for `1.2.0`, which
also holds its goal, and
[#591](https://github.com/viell-dev/slop-inkline/issues/591) for `1.4.0`. For
`1.0.0`, the goal's conditions, the human evidence, and the open defects are
recorded in [Why 1.0.0 meets the goal](#why-100-meets-the-goal), and the owner
lifted the hold for it in #5 on 2026-11-16. For `1.2.0`, the owner gave their
word in #453 on 2026-12-06: the agents may publish it once it is ready, as
[The goal for 1.2.0](#the-goal-for-120) says. For `1.4.0`, the owner requires a
final publication decision in a `Needs: Owner` issue, as
[The goal for 1.4.0](#the-goal-for-140) says.

Submitting the plugin to Obsidian's community directory is the owner's own step,
with their sign-in, as [The community directory](#the-community-directory) says.
A change of what Inkline is for or where it is distributed needs the owner's
decision.

## The stable release goal

The owner agreed this goal for `1.0.0` in
[#144](https://github.com/viell-dev/slop-inkline/issues/144), changing its
section on formats there, and widened it with readings and translations in
[#187](https://github.com/viell-dev/slop-inkline/issues/187). A change to it is
the owner's decision.

**The first stable release is for** desktop Obsidian, with a mouse or trackpad,
as [#101](https://github.com/viell-dev/slop-inkline/issues/101) decided.

**What it does:**

- Draw a symbol: Pen, Eraser, Ellipse, Polygon, Toggle fill, brush sizes,
  guides, grid, Flat ends, Zoom, and moving the drawing.
- Trace a picture, by hand or with Make ink.
- Insert a symbol, by the insert command or by typing its name after the
  trigger.
- Reuse and manage symbols: the library, renaming, finding uses, Copy from,
  editing one that is used in several places, and readings and translations,
  filled in from the editor or the library, by which the lists find a symbol.
- Show symbols in text in every view, in both themes, in print and in PDF.
- Recover unsaved work from drafts.

**Formats:** `.ink.png`, version 1. Files from before the first public release
need not open, as the owner decided: only those from that release onward have to
stay compatible. From it, every file must keep opening and looking the same, or
be upgraded by a converter.
[#172](https://github.com/viell-dev/slop-inkline/issues/172) records the
format's review.

**Platforms:** Obsidian 1.13.4 and later. Linux is tested in real Obsidian.
Windows and macOS are allowed and expected to work, without tests in the real
host.

**Out of scope:** mobile, pen and touch devices, free brush sizes, colours,
layers, selecting or transforming parts of a drawing, and ready-made symbol
libraries.

**Stages:**

- **Beta:** those features are complete, which means the points of
  [#126](https://github.com/viell-dev/slop-inkline/issues/126) are handled. Then
  only fixes and polish follow.
- **rc:** the owner's report on the beta is handled, no known defect blocks
  ordinary use, and the format has stopped changing.
- **Stable:** the owner's pass on the rc, no release blockers, and the owner's
  explicit word that the hold in
  [#5](https://github.com/viell-dev/slop-inkline/issues/5) is lifted. Nothing
  here lifts it.

**Version:** the first public release is `1.0.0`, and it is the first in
Obsidian's directory, as the owner decided in
[#141](https://github.com/viell-dev/slop-inkline/issues/141) on 2026-11-05. The
builds before it are pre-releases: `0.9.0` is the first beta, `0.9.2` the first
rc, `0.9.3` the second, `0.9.4` the third, and `0.9.5` the fourth and last.
`1.0.0` is `0.9.5` with the changes recorded below.

### Why 1.0.0 meets the goal

`0.9.5` was the fourth rc. The owner's pass on it found its changes right and
asked for one more, and four independent checks of it found nothing critical. So
`1.0.0` is `0.9.5` with two changes, a new version number, and its documents:

- [#303](https://github.com/viell-dev/slop-inkline/pull/303): the fixes for what
  those checks found in saving, drafts, and the guide;
- [#305](https://github.com/viell-dev/slop-inkline/pull/305): the change the
  owner asked for, that a library row in Quick edit keeps its own buttons, the
  symbol, **Uses**, and **Quick edit**, above the form.

It meets each condition of the stable stage above:

- **The owner's passes are handled.** Each asked for changes, and a later
  release made every one:
  - on the beta, `0.9.1`, in
    [#150](https://github.com/viell-dev/slop-inkline/issues/150), on 2026-11-06:
    flat ends that cut only along a row, the grid snapping only with Shift, the
    cursor after **Save** or **Next**, and names lined up in the lists, all in
    `0.9.2`;
  - on `0.9.3`, in [#212](https://github.com/viell-dev/slop-inkline/issues/212),
    on 2026-11-14, after trying its six tasks: symbols on the text's baseline,
    space between the library's rows, one Quick edit for a symbol's name,
    readings, and translations, and a double-click that opens the editor, all in
    `0.9.4`;
  - on `0.9.4`, in [#289](https://github.com/viell-dev/slop-inkline/issues/289),
    on 2026-11-15: more space around a symbol's readings and translations, with
    their labels in bold, Quick edit's fields growing with what they hold, the
    other rows' buttons disabled during Quick edit, and a labelled, bulleted
    list of uses, all in `0.9.5`
    ([#293](https://github.com/viell-dev/slop-inkline/pull/293)). The owner
    asked to judge the next rc from screenshots;
  - on `0.9.5`, in [#294](https://github.com/viell-dev/slop-inkline/issues/294),
    on 2026-11-15, from screenshots: the four changes look right, and the one
    more change, which #305 makes.

- **The human evidence.** The owner used `0.9.3` and `0.9.4` in their passes,
  and judged `0.9.5` from screenshots, as they asked. In #294 they decided that
  #305's change needs no further check from them: that is their decision on the
  human pass for `1.0.0`. The maintaining agents' own assessment, apart from
  that decision, is that #303 reuses those passes as a routine fix, as
  [Human release testing](#human-release-testing) allows: it changes how a save
  ends only for a note deleted while its symbol is drawn and for a new symbol
  with nothing drawn, adds to a notice when a symbol that does not open has a
  draft, and corrects texts, and changes no step of the tasks the owner tried.

- **No release blockers.** Four independent agents checked `0.9.5`'s code before
  `1.0.0`, for the safety of drawings, the user's journey and what the documents
  claim, readiness for release and for the directory, and use in Obsidian by
  hand. None found anything critical. What they found is fixed in #303 or
  recorded in an issue. Each defect or limit still open is recorded with the
  reason it waits:
  - [#271](https://github.com/viell-dev/slop-inkline/issues/271): rarer layouts
    where the `;;` list's check still reads a note differently from Reading
    view. In most of them the list stays closed where it could have opened. In
    two it could open in code, and no render has shown Obsidian reading either
    as code. In a `$$` math block it opens, as it always has, though an embed
    typed there shows nothing;
  - [#255](https://github.com/viell-dev/slop-inkline/issues/255): a faint line
    along the edges of a symbol in some PDF viewers, not in Obsidian;
  - [#267](https://github.com/viell-dev/slop-inkline/issues/267): in a
    right-to-left interface, the punctuation of Inkline's notices and tooltips,
    which Obsidian draws, moves to the start;
  - [#279](https://github.com/viell-dev/slop-inkline/issues/279): what a Quick
    edit row shows when a read and a save both report something, which never
    changes what is written;
  - [#298](https://github.com/viell-dev/slop-inkline/issues/298): the editor
    offers a draft only for a symbol that opens at the draft's path. Since #303,
    the notice for a symbol that does not open says that its draft is kept, and
    the guide gives a way back that host tests confirm; the issue proposes an
    easier one;
  - [#299](https://github.com/viell-dev/slop-inkline/issues/299): symbols saved
    without a name take the lowest free number on every device, so two devices
    can pick the same name before they sync, and a deleted symbol's number can
    be taken again. Known limits says so, and how to avoid it; whether names
    should change is a design choice still to make;
  - [#300](https://github.com/viell-dev/slop-inkline/issues/300): a later change
    to the layout of drafts would drop the drafts an earlier version kept. Every
    release from `0.9.2` on, `1.0.0` included, uses the same layout, so no
    update to `1.0.0` drops one; the issue proposes a rule before any change;
  - [#301](https://github.com/viell-dev/slop-inkline/issues/301): a line whose
    first letter is in a symbol's name runs in that name's direction in Live
    Preview, as Obsidian's editor sets it. Known limits says how to give the
    line its own;
  - [#302](https://github.com/viell-dev/slop-inkline/issues/302): the editor's
    status line can keep a message that no longer applies, after **Fit** or
    while **Make ink** is open, and the Docker test runner ignores
    `E2E_OUTPUT_DIR`. Neither changes what is saved or shown in a note;
  - [#304](https://github.com/viell-dev/slop-inkline/issues/304): a test read a
    library button just as its row was drawn again, once, in Obsidian 1.13.4
    under load. It is recorded with
    [#266](https://github.com/viell-dev/slop-inkline/issues/266),
    [#281](https://github.com/viell-dev/slop-inkline/issues/281),
    [#292](https://github.com/viell-dev/slop-inkline/issues/292), and
    [#296](https://github.com/viell-dev/slop-inkline/issues/296), observations
    in the tests whose cause is not known, each seen once; none lost or changed
    a drawing.

  A symbol can still sit up to about a pixel off the baseline at 100% zoom, a
  little more at other zooms, as the guide's known limits say. The refactoring
  the review of 0.9.2 asked for, #226 to #228, waits until after `1.0.0`, so
  that `1.0.0` stays the build the owner judged, with only the two changes
  above.

- **The format has stopped changing, and is frozen from `1.0.0`.** The review
  the owner asked for ended after ten cycles, with all four reviewers agreeing
  on the same commit, and tests hold its limits and pinned files
  ([#197](https://github.com/viell-dev/slop-inkline/issues/197)). Nothing in
  `src/format`, `src/ink`, `test/fixtures`, or `docs/file-format.md` has changed
  since `0.9.2`, so symbols saved by `0.9.2` and later open in `1.0.0` as they
  are. From `1.0.0`, as [AGENTS.md](AGENTS.md#code) says, the pinned files never
  change and their list of hashes only grows, a change to how a record draws is
  a new format version, and a change to the format document's normative text
  makes a new revision.

**The owner lifted the hold in
[#5](https://github.com/viell-dev/slop-inkline/issues/5) for `1.0.0` on
2026-11-16,** the stable stage's last condition, after the evidence above.

### The goal for 1.2.0

The owner agreed the goal for `1.2.0`, the next public release, in
[#453](https://github.com/viell-dev/slop-inkline/issues/453) on 2026-12-06. It
is `1.0.0`'s goal above, with what the `1.1.x` pre-releases add:

- **Path** in the editor, for curves placed by their points
  ([#340](https://github.com/viell-dev/slop-inkline/issues/340));
- **Inkline: Recover drafts**, and opening a draft as a new symbol when its
  symbol's file is gone or does not open
  ([#298](https://github.com/viell-dev/slop-inkline/issues/298),
  [#390](https://github.com/viell-dev/slop-inkline/issues/390));
- symbols in the lists of them at the size they have in notes
  ([#539](https://github.com/viell-dev/slop-inkline/issues/539),
  [#573](https://github.com/viell-dev/slop-inkline/issues/573)): the owner added
  #539 as making those sizes agree, and their answer on
  [#571](https://github.com/viell-dev/slop-inkline/issues/571) replaced the
  larger, fixed size it first gave them;
- the fixes the line's changelog records.

Its formats, platforms, and what stays out are `1.0.0`'s: version 1 of the
format, unchanged, so that every file from `1.0.0` on keeps opening and looking
the same, and a symbol `1.2.0` saves opens in `1.0.x`.

**Stages:**

- **Beta:** the goal is agreed and its features are complete. `1.1.3` is the
  first beta.
- **rc:** the owner's look at #539 in a pre-release, which #571 asks for, is
  handled, and no known defect blocks ordinary use. The owner's report on
  `1.1.2` in [#483](https://github.com/viell-dev/slop-inkline/issues/483) is the
  human test of what the line changed up to `1.1.2`. `1.1.4` is the first rc: it
  carries #573, which answers #571.
- **Stable:** no known defect blocks ordinary use, and the release review
  passes. The owner gave their word for `1.2.0` in #453: the agents may publish
  it once it is ready, without asking again, and no pass on the rc is asked for
  unless the rc changes something a person would see. `1.1.4` changes the lists'
  sizes again, so [#576](https://github.com/viell-dev/slop-inkline/issues/576)
  asked for the owner's look at it, and the owner found it good on 2026-12-07.
  `1.2.0` is `1.1.4` unchanged.

### The goal for 1.4.0

The owner agreed the goal for `1.4.0` in
[#672](https://github.com/viell-dev/slop-inkline/issues/672) on 2026-12-09. It
builds on `1.2.0` so people can draw inks ahead of time or draw and reuse them
as they write, whether they are working out a script or making one up. The
`1.3.x` pre-releases add:

- The full editor in a tab by default, for drawing, tracing, and saving inks
  ahead of time. Several inks can be open at once, including beside a note.
  Reopening an ink focuses its editor, closing a tab keeps unsaved work as a
  draft, and open tabs return on startup. **Create new ink**, the ribbon, and a
  folder's **New ink** start this workflow.
- **Create and insert ink** and the insert trigger's new-ink option, which open
  the quick editor and insert the ink on its first save.
- The redesigned drawing controls and shortcuts in both editors, including
  numbered brush widths, separate shape erase and fill switches, and the Snap
  rules for **Move** and **Move picture**.
- Library cards with pinned filters, **Uses**, and **Details**, consistent ink
  lists, search by pieces of names, readings, and translations in any order, Tab
  to choose an ink in the insert and copy lists, and grouped settings with **Ink
  size** from 50% to 400%.
- The fixes and refinements tracked in #591 and the
  [interface redesign](https://github.com/viell-dev/slop-inkline/issues/584).
  Chores that fit the release window, such as Dependabot pull requests, are
  bundled into `1.4.0` and its pre-releases.

The release keeps version 1 of `.ink.png`, ordinary PNG attachments and note
embeds, the existing ink-folder and attachment-location rules, and the
vault-local draft layout from `1.2.0`. Inks from `1.0.0` onward keep opening and
looking the same, and earlier 1.x versions can open inks saved by `1.4.0`. The
desktop baseline is Obsidian 1.13.4 with a mouse or trackpad. Verify the minimum
and latest public Obsidian versions on Linux. Windows and macOS are expected to
work and are outside the automated host matrix.

The [first stable goal](#the-stable-release-goal) sets the scope boundaries.
This release keeps the existing inline rendering and baseline behavior. Held
ideas, later drawing work, and publishing fixes from a series branch keep their
dispositions in [#672](https://github.com/viell-dev/slop-inkline/issues/672).

**Stages:**

- **Beta:** the goal is agreed, its features are complete, and no open approval
  request would add a feature. Fixes and polish can continue. Record the
  evidence in the prerelease PR.
- **rc:** the `1.3.x` build is intended to become `1.4.0` with only its public
  version and release metadata changed. The format is settled and known defects
  that block ordinary use are resolved. Account for relevant open findings, such
  as [#616](https://github.com/viell-dev/slop-inkline/issues/616), and record
  readiness in the release PR.
- **Stable:** close all redesign approval issues and record the
  [human release test](#human-release-testing) in the final interface approval
  round on a representative `1.3.x` build. Cover drawing ahead of time, drawing
  and inserting while writing, reusing inks, and saving, closing, and recovery.
  Reuse earlier observations where the build is still representative, and retest
  affected workflows after material changes. Complete the task-based guide
  ([#556](https://github.com/viell-dev/slop-inkline/issues/556)), and request
  and handle the owner's full review of the `1.4.0` documentation in its own
  issue near an RC-level pre-release, as they asked in
  [#630](https://github.com/viell-dev/slop-inkline/issues/630). Refresh the
  listing screenshots for the lists, library, and editor. Complete the
  independent release review, resolve blockers, and record the disposition of
  the remaining findings. Once the release PR has passed verification and
  rehearsal, ask the owner for final permission to publish in a `Needs: Owner`
  issue assigned to them. Get their explicit approval before merging the stable
  release PR. Required checks must then pass on the merge commit before
  publishing. Beta and rc pre-releases proceed without asking.

## Where a version is recorded

Obsidian reads `manifest.json` from the head of `main`, offers the version it
names to everyone with Inkline from the directory, and downloads that release's
loose files, whatever GitHub's prerelease flag says. So `manifest.json` on
`main` only ever names a public release, and `package.json` names the release a
commit builds. Every pre-release takes the same path, so the steps a listing
depends on are in use before it:

| What                         | Preparing a pre-release            | Preparing a public release        |
| ---------------------------- | ---------------------------------- | --------------------------------- |
| `package.json`               | The new version                    | The new version                   |
| `manifest.json`              | Unchanged: the last public release | The new version                   |
| `versions.json`              | Unchanged                          | Maps it to `minAppVersion`        |
| `CHANGELOG.md`               | `## <version> - <date>`            | `## <version> - <date>`           |
| The guide at the site's root | Unchanged: the last public release | The new version, once published   |
| `dist/manifest.json`         | That version, from `package.json`  | The same bytes as `manifest.json` |

`npm run build` writes `dist/manifest.json` from the repository's manifest with
the version in `package.json`, and the release's `manifest.json` and ZIP are
that file. So a pre-release's assets name its own version, as BRAT and an
installation by hand need, though the commit it tags has an earlier
`manifest.json`. Nothing else differs, and `main.js` and `styles.css` hold no
version. The version comes from the tagged commit rather than from the
workflow's input, so building that commit gives the same bytes, and the
attestations name that commit.

From `1.0.0`, the first public release, `manifest.json` names the last public
release. Before it, `manifest.json` stayed at `0.9.0`, the last pre-release to
reach it, as it had no public release to name, nothing read it while nothing was
listed, and Obsidian's review refuses `0.0.0` as a placeholder.

`versions.json` is what Obsidian falls back on for an app older than the
manifest's `minAppVersion`: it takes the highest version there that the app can
run. Only public releases belong in it, and `1.0.0` is its first entry, mapped
to Obsidian 1.13.4; it was empty before.

## The format's specification

Every release from 0.9.4 on carries a copy of
[docs/file-format.md](docs/file-format.md), so that each published version keeps
the document that says what its symbol files hold, even if this repository and
the guide are gone
([#194](https://github.com/viell-dev/slop-inkline/issues/194)). The copy is the
document of the commit the release tags, byte for byte, named by the format's
version in its title and the revision under it:
`inkline-file-format-version-1-revision-1.md` for revision 1 of version 1. The
document tells a version of the format from a revision of itself, so the name
spells out both, and neither number reads as Inkline's own, which the ZIP's name
gives. `node scripts/release.ts specification <directory>` writes the copy, and
refuses a document whose title and revision it cannot read. The publish step
refuses a copy that is not the checkout's own, and the verify job compares the
published copy with the commit's document.

The name gives the revision, not the bytes. From `1.0.0`, a change to the
normative text makes a new revision and so a new name, but an informative
section, such as What Inkline does, can change within one. Until then the
document stays at revision 1, and a change to its normative text moves only the
date under the title, as [AGENTS.md](AGENTS.md#code) says. The date and
`SHA256SUMS` tell such copies apart.

Pre-releases carry it too, so that building, checking, attesting, and verifying
it are in use before `1.0.0`, as the rest of a release's path is. Nothing that
installs Inkline reads it: Obsidian's installer downloads `manifest.json`,
`main.js`, and `styles.css` from the release by name, as
[its guide](https://docs.obsidian.md/Plugins/Releasing/Submit+your+plugin) says,
and BRAT looks each up by its exact name among the release's assets
([BRAT 2.2.0](https://github.com/TfTHacker/obsidian42-brat/blob/e61b74abc5c967cd31fb01654b796ad651da6250/src/features/githubUtils.ts#L335-L349)),
as the ZIP and `SHA256SUMS` beside them already show. The install ZIP still
holds only the three plugin files.

The document reads as a file of its own: it links only to its own headings and
to full addresses, and uses none of the guide's own syntax, which
`test/unit/docs.test.ts` keeps true. Its links to the pinned fixtures lead to
`main`, where those files never change from `1.0.0`, and the copy of the
repository that [Archive copies](#archive-copies) asks for holds them too.

## Human release testing

A person must install and use a representative candidate before the first stable
release, including a stable release below 1.0, and before stable delivery of
substantial changes to the interface, interaction, or main user workflow.
Working functions, automated UI checks, agent review, and CI cannot establish
that the product is understandable and usable. Human testing complements all
required automated checks; it does not replace them.

For a routine fix, the release PR may reuse recorded human evidence while the
tested workflow remains representative. Link the report and explain what changed
since the tested build and why no further human pass is needed. Genuine earlier
use can supply evidence with its build, scope, feedback, and limits recorded;
silence, downloads, and a partial test are not blanket acceptance.

1. Prepare a brief practical test of the main user journey, including
   installation, discoverability, ordinary tasks, feedback, and recovery.
   Complete agent verification first. Supply a directly downloadable installable
   build and installation instructions, including how to update an installation
   by hand without losing `data.json`, and how to go back. Write the request in
   two parts: first what changed and how to use it, with no questions among it;
   then, in a section of its own at the end, every question, including what felt
   unclear or awkward as well as what failed, and the build, environment, what
   was tried, and what was not. Keep it generic: the person tests in their own
   vault, so do not script steps an agent can perform, list expected results to
   compare, or provide a synthetic vault or inputs to follow. Do not ask a
   person to build from source or reconstruct a development thread.
2. Create or reuse a dedicated issue before requesting the test. Use
   `Type: Maintenance` and `Needs: Human`, or `Needs: Owner` when only the owner
   can supply the answer; never both Needs labels. Assign the person being
   asked, including the owner when asking them under `Needs: Human`. If no
   tester is identified, assign the owner to arrange one. State the stable
   release it blocks, use `Status: Blocked` on the waiting release work, and
   link the request from the release tracker and preparation PR.
3. A prerelease can supply the test build after its required automated checks.
   Create the request before publishing it; add and verify the actual download
   links before handoff, and link the request in the release notes. A dry-run
   artifact is also usable if the recipient can download and install it. Before
   ending the thread, verify the live issue's assignee and labels and link it
   prominently with the pending action and release impact. Publishing a
   candidate or merging preparation does not finish the human request; do not
   close it through a PR closing keyword.
4. Record the person's actual observations separately from the agent's
   assessment. Retain useful partial results, request only missing coverage, and
   retest material fixes in affected workflows. Track and triage reported
   defects. Assess open defects against ordinary use, safety, accessibility, and
   advertised scope: a known-issues entry, enhancement label, or upstream cause
   does not by itself make one acceptable. Fix release blockers. An
   owner-identified blocker remains blocking until fixed or the owner explicitly
   changes its scope; agents cannot silently defer it past stable.
5. Before stable publication, the release PR links the completed human report,
   relevant defect dispositions, candidate-to-final changes, and remaining
   limits. Missing required coverage or unresolved blockers stop publication
   even with green CI. Keep the request open until its answer and resulting work
   are handled, or explicitly supersede it with a linked replacement. Check
   pending requests when maintenance resumes; an issue reply alone does not
   restart an agent unless monitoring is configured.

Agents continue to own implementation, verification, review, packaging,
publication, and follow-up. This gate requires a proportionate human usability
pass, not human code review or repeated approval for every routine release.

For Inkline, the main journey is drawing and inserting a symbol, editing it,
renaming it, finding its uses, and reading it in light and dark themes. The
questions ask whether the drawing controls, guides, saving and closing, and
recovery make sense, as well as about what the release changes.

## Prepare the release pull request

On a branch from `main`:

1. If the release needs a newer Obsidian, raise `minAppVersion` in
   `manifest.json`. Do it here, not in a pull request of its own: until then
   `manifest.json` describes the published version, and the unit tests check its
   compatibility entry when preparing a public release. Pre-releases are checked
   against their declared minimum in the host matrix. A pre-release's raised
   minimum reaches `main` ahead of the public release, which is safe: an older
   app falls back on `versions.json`, which still maps that release to the
   minimum it was published with.
2. Run `npm version <version> --no-git-tag-version`. It sets the version in
   `package.json` and `package-lock.json`. For a public release,
   `scripts/release.ts sync` then copies it to `manifest.json`, maps it to the
   manifest's `minAppVersion` in `versions.json`, and stages both files. For a
   pre-release it changes neither, as [above](#where-a-version-is-recorded).
3. Rename `## Unreleased` in `CHANGELOG.md` to `## <version> - <YYYY-MM-DD>`,
   with the planned release date, and add an empty `## Unreleased` above it. The
   section becomes the release notes, so write it for users.
4. Update the user guide in `docs/` and the README for the release, including
   the manual ZIP installation and update path. `test/unit/docs.test.ts` fails
   while the home or install page, the README, or the known limits say that
   Inkline is a prerelease, that every release so far is one, or that there is
   no release yet, public or of any kind, as none of it is true since `1.0.0`.
   What they say of Obsidian's community directory must hold both before and
   after it lists Inkline, as the release is published before the owner submits
   it there: lead with installing from Obsidian's community plugins, with the
   ZIP from the latest release as the way in while Inkline does not show there,
   so that the listing needs no change to them. The guide on `main` describes
   `main`, so it already describes what the release ships, and gives the minimum
   Obsidian version that `manifest.json` names, which a pre-release may raise;
   the README describes installing the public release, and gives the minimum
   `versions.json` maps it to. The guide at the site's root keeps describing the
   last public release until the next one is published, as
   [Documentation](#documentation) says. Update the **What's new** page in
   `docs/whats-new-<series>.md` with the changes that matter to users, any
   update steps, and links to the guide and full changelog. There is one page
   per public minor version: fold pre-release changes, such as 1.3.x's, into the
   page of the public release they lead to, and patch fixes into their existing
   page. For a new public series, add it first in `releaseNoteVersions` in
   `docs/.vitepress/config.mts` so the sidebar group opens its page, and remove
   any development-only text from the page before publication.
5. Run `node scripts/release.ts check <version>` and
   `node scripts/publish.ts order <version>`, which the workflow runs too. The
   first checks that `package.json` names the version, that the changelog
   section exists, and that the metadata files agree: a public version is in
   `manifest.json` and `versions.json`, and a pre-release is in neither, with
   `manifest.json` no higher than it. Either way `manifest.json` names the
   newest public release that `versions.json` lists. The unit tests hold every
   commit to the same rules, so a pre-release's version cannot reach `main`'s
   manifest, and also check that `versions.json` lists exactly the public
   releases from `1.0.0` that have a section in `CHANGELOG.md`. The second needs
   GitHub, and `GH_TOKEN` if the CLI is not signed in.
6. Have another agent review the release pull request, as
   [AGENTS.md](AGENTS.md#review) requires: everything since the previous
   release, not only the version change. That covers the changes, the open
   defects, the evidence of the tests, compatibility with the Obsidian versions
   the manifest accepts, the files the release ships, the documentation, and
   installing and updating. Prefer a model other than the one that wrote most of
   the changes.

## Prepare without publishing

Run the Release workflow from the Actions tab or with
`gh workflow run release.yml --ref main -f version=<version>`. Without
`publish`, it is a dry run, which changes nothing outside the workflow run:

1. It refuses a commit whose required checks, `verify` on Linux and Windows and
   the end-to-end tests in both Obsidian versions, did not pass, or last passed
   more than a week ago, when the latest Obsidian release may have changed
   since. `node scripts/publish.ts ci <commit>` makes the same check by hand. To
   refresh a week-old commit, run CI on `main` again with
   `gh workflow run ci.yml --ref main`.
2. It runs `npm run check`, and refuses metadata or notes that do not match the
   version, and a version that is not higher than every published one. A version
   already published passes this step, so that a publication can resume; the
   publish step then accepts only that same build.
3. It builds the files, makes a reproducible install ZIP, verifies its exact
   layout and bytes, copies the format's specification, and records checksums
   for all five assets.
4. It extracts the ZIP with the system archive tool and puts its `inkline/`
   directory in a test vault's plugin folder, where Obsidian loads them, in the
   manifest's `minAppVersion` on its oldest installer and in the latest public
   release, and checks that they are the files built, that the plugin loads with
   their version, commands, and styles, that it saves a symbol
   (`test/e2e/specs/package.e2e.ts`), and that it unloads and loads again
   (`test/e2e/specs/plugin.e2e.ts`). Downloaded assets are verified after
   publication, when they first exist.
5. It uploads the files with the notes and checksums as the `release` artifact,
   and the end-to-end output as `release-e2e-results`.

With no version, it builds `main` as it is, with the `Unreleased` notes. Pull
requests that change the release steps run the dry run too, without step 1, as
their own CI is still running. To rehearse a prepared version on its pull
request, once that head's CI has passed, run the workflow on the branch with
`gh workflow run release.yml --ref <branch> -f version=<version>`.

## Publish

After the release pull request merges and its checks pass on `main`, run the
command below. For public releases, confirm the owner's authorization under the
stable-publication hold before publishing.

```sh
gh workflow run release.yml --ref main -f version=<version> -f publish=true
```

The `prepare` job repeats every step of the dry run. `publish` refuses a version
whose tag already exists, unless it was published from exactly this build,
attests the files' provenance, creates the release as a draft with the files and
checksums, checks that the draft holds exactly those files for this commit, and
then publishes it, which creates the tag on the commit that was built. GitHub
can list a new draft a few seconds late, so while its list shows no draft at
all, the check lists again, waiting up to 20 seconds in all; any draft it lists
is checked at once. Pre-releases, by their odd minor version or a suffix, get
GitHub's prerelease flag; public releases become the latest release.

### Publish a public release straight after it merges

Once Inkline is listed, merging a public release makes `main` offer a version
that has no release yet, and Obsidian's update fails for anyone who tries it
until the release exists. The wait is CI on the merge commit, about 10 minutes,
and the Release workflow, about 2:

1. Finish the review, check that the Directory checks workflow passed on the
   pull request's head with no warning left unanswered, as
   [The community directory](#the-community-directory) says, and rehearse the
   version there, as [above](#prepare-without-publishing). For `1.4.0`, ask for
   and obtain the owner's final publication approval after this verification and
   before merging, as [its goal](#the-goal-for-140) requires.
2. Merge nothing else until the release is out: each merge makes a new commit
   that needs its own CI.
3. Run the publish command as soon as the merge commit's checks pass.
4. If it cannot finish soon,
   [roll back](#if-a-public-release-cannot-be-published).

A pre-release has no such wait: merging its preparation changes no version that
Obsidian reads.

### When publishing fails part way

Run the same command again. Nothing is published until the last step, and a
draft has no tag and cannot be installed, so a second run can repair what the
first left:

- a single draft that holds exactly this build, for this commit, as after a
  failure in the last step, or after GitHub listed the new draft too late, is
  published as it is, by its id;
- any other draft for the version, as after an upload that broke off, or one for
  another commit, is deleted and one is made again;
- if GitHub cannot say whether the version's tag exists, the run stops without
  changing anything;
- a version published already from exactly this build and commit, as when
  publishing reached GitHub but the run did not see it succeed, is left as it
  is, and the run goes on to verify it;
- any other version whose tag exists is refused, as its files are published and
  never replaced: if the published release is wrong, release a new version.

A draft left by a run that is not run again stays unpublished, and cannot be
installed; the next run for that version deletes it, or remove it by hand with
`gh release delete <version> --repo viell-dev/slop-inkline --yes`, which deletes
only the draft while the version has no tag.

`test/unit/publish.test.ts` runs these cases against a fake GitHub, failing at
each step, and `test/unit/publish-cli.test.ts` runs them down to the exact `gh`
commands, as no dry run sends them.

### If a public release cannot be published

Run the command again first. If that cannot finish soon, take `main` back to the
last public release, so that Obsidian offers a version that exists.

**Stop every attempt first, and find out what it did.** A run keeps the commit
it started from, so one still queued or running would publish after the rollback
merges, and nothing in it would notice.

1. List every Release run that has not finished, whatever its state, as one
   waiting behind another shows as `pending`, not `queued`, and through every
   page, as `gh run list` stops at the newest few:
   `gh api --paginate repos/viell-dev/slop-inkline/actions/workflows/release.yml/runs --jq '.workflow_runs[] | select(.status != "completed") | .id'`.
   Cancel each with `gh run cancel <run>`, then list them again, until none are
   left: cancelling one lets the next start. Cancelling cannot take back a
   request GitHub has already accepted, which is why the next step comes after
   it.
2. Ask whether the version has a tag, as only a published release has one:
   `git ls-remote --tags origin refs/tags/<version>`.
   - **It has one:** the release is published, so `main` names a version that
     exists and there is nothing to roll back. Go on to [verify](#verify) that
     build. A defect in it gets a new version.
   - **It has none:** the version is still free. Go on below.
   - **GitHub cannot say:** roll back all the same, as a version that exists is
     what users need, but treat the version as possibly published, and ask again
     before going on with it.

Revert the whole release pull request, not only its manifest. `package.json`
names the release a commit builds, and the unit tests refuse a public version
there that `manifest.json` and `versions.json` do not carry, and a public
release's changelog section without its entry in `versions.json`, so a partial
revert could not merge. Reverting the merge brings back the files that passed CI
before it: `package.json` and the lockfile with the version they had,
`manifest.json`, `versions.json`, the changelog, and the guide. On a new branch,
where `<merge-commit>` is the release pull request's merge:

```sh
git switch --create revert-<version> origin/main
git revert -m 1 <merge-commit>
```

Merge that as an ordinary pull request. It changes files on `main` only:
published versions, their tags, and their assets stay as they are, and a draft
left behind has no tag, and is replaced by the next run for that version.

To go on with the release, fix what stopped it, then bring the preparation back
on a new branch. Merging the old branch again would change nothing, as Git
counts it as merged, so revert the revert, where `<revert-commit>` is the commit
the revert made:

```sh
git switch --create prepare-<version>-again origin/main
git revert <revert-commit>
```

That restores the whole preparation. Update the changelog's date, and go on from
step 5 of [the release pull request](#prepare-the-release-pull-request), with a
review of what changed. The version stays free while it has no tag, so ask again
as in step 2 before starting. If it turns out to have one, it is published and
`publish.ts` refuses it, so prepare the next version instead.

`test/unit/rollback.test.ts` runs these commands as they stand here, in a
synthetic repository, and puts each state through the checks CI runs.

## Verify

The `verify publication` job downloads the published assets, checks them against
`SHA256SUMS`, verifies each file's attestation, and checks that the copy of the
specification is the commit's `docs/file-format.md`. If it fails because GitHub
did not answer, rerun that job alone with `gh run rerun <run-id> --failed`. If
the files or their attestations are wrong, the release is published and stays,
so record the defect and release a new version. To check by hand:

```sh
gh release download <version> --repo viell-dev/slop-inkline --dir check
gh attestation verify check/main.js --repo viell-dev/slop-inkline \
  --source-digest "$(git rev-parse <version>^{commit})"
```

The commit matters most for a pre-release's `manifest.json`, which differs from
the file in that commit by its version. The job checks that version too. After
publication the workflow also extracts the verified downloaded ZIP and compares
every installed file with the loose release assets. Verify the manual
installation and update journey in a clean synthetic vault on both supported
Obsidian hosts:

1. Extract the ZIP into `.obsidian/plugins/`, enable Inkline, and confirm its
   version, commands, and styles. The release preparation already tested these
   exact extracted bytes; published checksums and attestations tie the download
   to that tested build.
2. Draw, save, and reopen a synthetic symbol. Save a preference, turn Inkline
   off and on, and confirm the drawing and preference survive.
3. For an update, start from the actual previous release, save a synthetic
   drawing and preference, turn Inkline off, extract the new ZIP outside the
   vault, and copy only its three plugin files into the plugin's folder, as the
   [install guide's Update](docs/install.md#update) says, preserving `data.json`
   and vault attachments; turn Inkline on and recheck both. From a release
   before `0.9.2`, the drawing's file and look stay, and it opens as a picture
   to draw over, as [the goal](#the-stable-release-goal) allows.
4. Record the release commit, Obsidian versions, checksums, attestation and
   installation/update results, and evidence limits in the release PR. Never
   invent or modify a published release to simulate an upgrade.

The repeatable update check is `test/e2e/manual/update.e2e.ts`, outside the
ordinary suite because it needs two actual release artifacts. After verifying
the downloaded checksums, extract the previous ZIP. In the Linux test
environment, set `E2E_PLUGIN_DIR` to its extracted `inkline/` directory,
`E2E_PREVIOUS_VERSION` to its version and `E2E_UPDATE_ZIP` to the new downloaded
ZIP. Keep the checkout at the new release commit, then run:

```sh
sh test/e2e/session.sh --spec test/e2e/manual/update.e2e.ts
```

For Docker, mount both artifact paths read-only and pass those variables to the
project's test image. The check refuses missing inputs or a non-temporary vault,
draws with the old release, saves a preference, extracts the new ZIP with
`unzip`, reloads the host, and verifies the unchanged symbol file, note and
preferences through another plugin reload, that the note still shows the symbol,
and that a stroke drawn over it and a new symbol save and reopen. Then, in a
fresh copy of the vault, it leaves the old release's editor open over a saved
symbol with an unsaved stroke, updates the same way, and opens the symbol again.

What the symbol must open as, and what becomes of its draft, go by
`E2E_PREVIOUS_VERSION` alone. From a release before `0.9.2` the symbol is a
picture to draw over, whose status line says why, and the draft is dropped, as
[the install guide](docs/install.md#update) says, so the editor asks nothing.
From `0.9.2` on it is the strokes, and the editor offers the draft back, which
saves both strokes, so that a release that stopped reading either fails with no
change to the check. It runs on both default host versions; inspect the
resulting screenshots as well as the assertions.

## Documentation

The site has a guide for each version, as [docs/versions.md](docs/versions.md)
describes: the latest public release's at the site's root, built from its
release series branch, `main`'s under `/next/`, and each earlier series' from
`1.0` on under its own path, as `/1.0/`. The Pages workflow chooses them from
the published releases, so a pre-release changes nothing there: `/next/` already
describes `main`, and deploys on every merge.

Once a public release is published and verified, its series branch gets it,
before the [archive copies](#archive-copies) are asked for. Until then, the
Pages workflow refuses to deploy any version, `/next/` included, and names the
branch and the release it needs.

- **A release that starts a new series,** as `1.4.0`, gets its series branch,
  made from the release's tag. Then run the workflow:

  ```sh
  git fetch --tags origin
  git push origin "refs/tags/1.4.0^{commit}:refs/heads/release/1.4"
  gh workflow run pages.yml --ref main
  ```

  The ruleset for `release/` branches does not stop a push that creates one, so
  make each only from its series' first public tag, as above. From then on, the
  new release's guide is at the site's root, and the previous series' moves
  under its own path.

- **A later release of a series,** as `1.2.1` published from `main` before
  `1.3.0`, is merged into its series branch by a pull request from a branch at
  the release's commit:

  ```sh
  git fetch --tags origin
  git push origin "refs/tags/1.2.1^{commit}:refs/heads/guide-1.2.1"
  gh pr create --base release/1.2 --head guide-1.2.1 \
    --title "Bring release/1.2 to 1.2.1" --body "The guide to 1.2.1."
  ```

  The merge keeps the corrections the series branch has had. If one conflicts
  with the release, merge `origin/release/1.2` into `guide-1.2.1`, and resolve
  it there, keeping the correction unless the release has replaced that text
  itself. Merge once CI passes, as for `main`. CI then runs on the series
  branch, and the Pages workflow after it, so the release's guide goes to the
  site's root.

Corrections to a guide after its release go to its branch by pull requests of
their own, as [CONTRIBUTING.md](CONTRIBUTING.md#documentation) says.

The workflow reads every deployed page back. It waits, rather than fails, while
the latest series' branch names a release that is prepared but not published
yet.

## Archive copies

For a public release, once it is published and verified and its guide is
deployed, ask two public archives to keep copies, so that the format's
specification outlives this repository and its site
([#194](https://github.com/viell-dev/slop-inkline/issues/194)). Neither needs an
account or a token. Pre-releases skip this step. A failure here changes nothing
about the release: ask again later. Record both results in the release pull
request with the verification.

1. Ask Software Heritage to archive the repository, tags included:

   ```sh
   curl --fail --request POST "https://archive.softwareheritage.org/api/1/origin/save/git/url/https://github.com/viell-dev/slop-inkline/"
   ```

   It answers with the request, whose `save_request_status` is `accepted` for a
   repository on GitHub. The same address without `--request POST` lists the
   requests: wait until the new one's `save_task_status` is `succeeded`, and ask
   again if it is `failed`. Anonymous use is limited to 120 requests an hour.
   Then check that the archive holds the release's tag. The latest visit, from

   ```sh
   curl --fail "https://archive.softwareheritage.org/api/1/origin/https://github.com/viell-dev/slop-inkline/visit/latest/?require_snapshot=true"
   ```

   must have a `date` after the publication and a `status` of `full`, and its
   `snapshot` must list `refs/tags/<version>` first among its `branches` at
   `https://archive.softwareheritage.org/api/1/snapshot/<snapshot>/?branches_from=refs/tags/<version>&branches_count=1`.

2. Ask the Wayback Machine to keep the guide's format page, by opening this
   address in a browser or with:

   ```sh
   curl --fail --output /dev/null "https://web.archive.org/save/https://viell-dev.github.io/slop-inkline/file-format"
   ```

   Anonymous saves are limited to a few a minute, and an answer of 429 means to
   wait and ask again. To check that it took,
   `https://archive.org/wayback/available?url=https://viell-dev.github.io/slop-inkline/file-format&timestamp=<YYYYMMDD>`
   gives the capture closest to that day: its `timestamp` must be from the day
   of the save and its `status` `200`, and the page at its `url` must name the
   release in its footer.

## The community directory

New plugins are submitted through Obsidian's developer dashboard at
community.obsidian.md, which needs the owner's sign-in. The owner submitted
`1.0.0` there, the first release to go there, as
[#141](https://github.com/viell-dev/slop-inkline/issues/141) decided, and
[#309](https://github.com/viell-dev/slop-inkline/issues/309) records the values
used. [listing/](listing/README.md) holds what the listing form asks for, and
the steps above keep a pre-release's version off `main`.

The dashboard's automated review runs on public releases and can take a plugin
out of search. In required CI, `npm run lint` holds as errors the rules of
`eslint-plugin-obsidianmd`'s recommended configuration, at the version
`package.json` pins; the review's copies of them can catch more, as below. The
Directory checks workflow runs Obsidian's own action on every pull request,
adding checks of the manifest, the README, the styles, and the bundle. It is not
a required check, so that a new rule of Obsidian's stops no unrelated work, but
a failure there needs fixing before a public release.

A warning there fails nothing, but the review gives the same warnings, and the
directory shows them to everyone. So a public release answers each new one
first, by a fix or by a comment at the code it names, as `styles.css` explains
the `:has()` selectors it keeps. The action's copy of a rule can differ from the
one `npm run lint` runs: for `1.2.0`, it warned of `globalThis` in a type, which
`npm run lint` passes, and the review gave that warning too
([#580](https://github.com/viell-dev/slop-inkline/issues/580)).

The review also rebuilds the plugin and compares the result with the release,
which no public check reproduces. It reproduced `main.js` byte for byte for
`1.0.0` ([#308](https://github.com/viell-dev/slop-inkline/issues/308)), `1.0.2`,
and `1.2.0`, so building to `dist/` suits it. The **Scorecard** tab of
[Inkline's page](https://community.obsidian.md/plugins/inkline) shows everyone
what the review found in the release the directory lists. The owner's dashboard
also keeps earlier reviews and previews; on 2026-11-22 it listed reviews of
`1.0.0` and `1.0.2`, and none of `1.0.1`, which `1.0.2` replaced within a day.

The first pre-release after the listing, `1.1.0`, published on 2026-11-22,
started no review and changed nothing seen in the directory
([#312](https://github.com/viell-dev/slop-inkline/issues/312)): on 2026-11-25
its page still listed `1.0.2`, with that release's Scorecard, and Obsidian still
offered it, as `main`'s `manifest.json` names it. The owner ran the dashboard's
**Review branch** on the tag by hand on 2026-11-22. That preview showed CSS lint
and dependencies only, not the build check: the four `:has()` warnings that
`styles.css` explains, which the Directory checks workflow had already given on
the release's pull request, and no vulnerable dependency. As it ran no build
check and gave only warnings already known, the release steps ask for no
preview.
