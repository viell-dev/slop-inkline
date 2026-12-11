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

| Example versions    | What they are                                   |
| ------------------- | ----------------------------------------------- |
| `1.3.0`, `1.3.1`, … | Pre-releases leading to 1.4.0                   |
| `1.4.0`, `1.4.1`, … | Public releases. Patches are fixes until 1.5.0. |
| `1.5.0`, `1.5.1`, … | Pre-releases leading to 1.6.0                   |

A line of pre-releases counts its builds in the patch number, and leads to the
next even minor version, or from the last odd minor of a major version to the
next major. Each pre-release carries GitHub's prerelease flag, and its section
of the changelog, which is its release notes, opens by saying its stage:

- **alpha:** features still arrive and change within the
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

Leaving alpha needs a stable release goal agreed with the owner. It defines the
supported tasks, formats, and platforms, the scope boundaries, and the
conditions for beta, rc, and stable. The maintaining agents propose it in an
issue with `Needs: Owner`, record the agreement there, and link it here. With a
goal agreed, they move to beta and rc on the evidence, recorded in the release
pull request. A case the goal does not settle goes back to the owner. See
[the first stable goal](#the-stable-release-goal) and
[the goal for 1.4.0](#the-goal-for-140).

Each new version must be higher than every published version, in SemVer's order
and in Obsidian's, or someone on that version is never offered it. The two
differ on the old suffixes: Obsidian reads `0.3.0-alpha.8` as the numbers 0, 3,
0, 8, and so ranks it above `0.3.0`. `node scripts/publish.ts order <version>`
checks both against the published releases, and the Release workflow runs it.

A public series can receive a patch from `main` only until the next pre-release
line starts. Once `1.3.0` is published, a `1.2.1` would fail the version-order
check, and `main` carries the next series' changes. The next public release is
then `1.4.0`. Publishing fixes independently from a series branch also requires
changes to the Release workflow and the metadata on `main` that Obsidian reads,
tracked in [#593](https://github.com/viell-dev/slop-inkline/issues/593). Until
then, publish every release from `main`. Series branches build the guides, as
[Documentation](#documentation) describes.

Obsidian and BRAT install `main.js`, `manifest.json`, and `styles.css` by name.
The ZIP is for [manual installation](docs/install.md). BRAT is an optional
alternative ([#149](https://github.com/viell-dev/slop-inkline/issues/149)). The
community directory offers public releases only.

The maintaining agents publish prereleases once ready by the steps below,
without asking the owner for each one: GitHub releases are the plugin's channel.
**Stable publication is on hold by the owner's explicit instruction in
[#5](https://github.com/viell-dev/slop-inkline/issues/5).** Passing human
testing does not lift it. A stable release requires the owner's explicit change
of direction as well as the agreed goal, human evidence, and blocker
dispositions below. Each public release has a tracker for its test requests and
remaining work, currently
[#591](https://github.com/viell-dev/slop-inkline/issues/591) for `1.4.0`. For
`1.4.0` the owner requires a final publication decision in a `Needs: Owner`
issue, as [the goal for 1.4.0](#the-goal-for-140) says.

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

The original stage criteria are in
[#144](https://github.com/viell-dev/slop-inkline/issues/144). The release
records below show how they were met.

### Why 1.0.0 meets the goal

[The 1.0.0 release PR](https://github.com/viell-dev/slop-inkline/pull/306)
records the candidate-to-final changes, human testing, independent reviews, open
findings, and the file-format freeze. The owner lifted the hold for 1.0.0 in
[#5](https://github.com/viell-dev/slop-inkline/issues/5) and designated it the
first release in the directory in
[#141](https://github.com/viell-dev/slop-inkline/issues/141).

### The goal for 1.2.0

[#453](https://github.com/viell-dev/slop-inkline/issues/453) records the agreed
additions within the first stable goal, the stage criteria, and the owner's
publication authorization.
[The 1.2.0 release PR](https://github.com/viell-dev/slop-inkline/pull/579)
records how the release met the goal, including the human testing and
verification.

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

| File or page         | Pre-release             | Public release          |
| -------------------- | ----------------------- | ----------------------- |
| `package.json`       | New version             | New version             |
| `manifest.json`      | Last public version     | New version             |
| `versions.json`      | Unchanged               | Maps to `minAppVersion` |
| `CHANGELOG.md`       | `## <version> - <date>` | Same                    |
| Guide at site root   | Last public release     | New after publication   |
| `dist/manifest.json` | From `package.json`     | Same as root manifest   |

`npm run build` writes `dist/manifest.json` from the repository's manifest with
the version in `package.json`, and the release's `manifest.json` and ZIP are
that file. So a pre-release's assets name its own version, as BRAT and an
installation by hand need, though the commit it tags has an earlier
`manifest.json`. Nothing else differs, and `main.js` and `styles.css` hold no
version. The version comes from the tagged commit rather than from the
workflow's input, so building that commit gives the same bytes, and the
attestations name that commit.

`versions.json` is what Obsidian falls back on for an app older than the
manifest's `minAppVersion`: it takes the highest version there that the app can
run. Only public releases belong in it, starting with `1.0.0`.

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

A change to normative text makes a new revision and a new filename, as
[AGENTS.md](AGENTS.md#code) says. Informative text may change within one
revision. The date and `SHA256SUMS` tell those copies apart. Every release,
including pre-releases, carries the specification outside the install ZIP.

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

For Inkline, the main journey is drawing and inserting an ink, editing it,
renaming it, finding its uses, and reading it in light and dark themes. Ask
whether the drawing controls, guides, saving and closing, and recovery make
sense, as well as about what the release changes.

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
4. Update the user guide in `docs/` for the release, including the manual ZIP
   installation and update path. Lead with Obsidian's community plugins and link
   to the guide's ZIP steps from the README. Keep the README aligned with the
   public release, including its minimum Obsidian version in `versions.json`.
   Update it in the public release's pull request wherever the release changes
   what it says. The guide on `main` describes its own branch, including the
   minimum in its `manifest.json`, which a pre-release may raise. The site root
   describes the published release until the next public release is out, as
   [Documentation](#documentation) says. Update the **What's new** page in
   `docs/whats-new-<series>.md` with the changes that matter to users, update
   steps, and links to the guide and full changelog. Fold pre-release changes
   into the upcoming public series' page and patch fixes into their existing
   page. For a new public series, add it first in `releaseNoteVersions` in
   `docs/.vitepress/config.mts` so the sidebar group opens its page. Remove
   development-only text from the page before publication.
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
   their version, commands, and styles, that it saves an ink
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
can list a new draft late, so the workflow retries an empty draft list for up to
20 seconds. An odd minor or legacy suffix sets GitHub's prerelease flag; public
releases become the latest release.

### Publish a public release straight after it merges

Merging a public release makes `main` offer the new version before its release
exists. Obsidian's update fails until publication, so minimize the gap between
merge and release.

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

   ```sh
   repo=viell-dev/slop-inkline
   gh api --paginate "repos/$repo/actions/workflows/release.yml/runs" \
     --jq '.workflow_runs[] | select(.status != "completed") | .id'
   ```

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
2. Draw a synthetic symbol, then save and reopen the ink. Save a preference,
   turn Inkline off and on, and confirm the drawing and preference survive.
3. For an update, start from the actual previous release, save a synthetic ink
   and a preference, turn Inkline off, extract the new ZIP outside the vault,
   and copy only its three plugin files into the plugin's folder, as the
   [install guide's Update](docs/install.md#update) says, preserving `data.json`
   and vault attachments; turn Inkline on and recheck both. From a release
   before `0.9.2`, the ink file and its appearance stay, and it opens as a
   picture to draw over, as [the goal](#the-stable-release-goal) allows.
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
`unzip`, and reloads the host. The check verifies through another plugin reload
that the ink file, note, and preferences are unchanged and the note still shows
the symbol. It verifies that an ink with an added stroke and a new ink both save
and reopen. Then, in a fresh copy of the vault, it leaves the old release's
editor open on a saved ink with an unsaved stroke, updates the same way, and
opens the ink again.

How the ink opens and what becomes of its draft depend on `E2E_PREVIOUS_VERSION`
alone. From a release before `0.9.2`, the ink opens as a picture to draw over,
with an explanation in the status line. The draft is dropped and the editor asks
nothing, as the [install guide](docs/install.md#update) says. From `0.9.2` on,
the ink opens as strokes and the editor offers the draft back. The test saves
both strokes and catches a release that stops reading either. It runs on both
default host versions; inspect the resulting screenshots as well as the
assertions.

## Documentation

The site has one guide per public release series and a development guide, as
[docs/versions.md](docs/versions.md) describes. The latest public release's
series branch supplies the site root. Earlier series from 1.0 onward use their
own paths, such as `/1.0/`. The guide under `/next/` is built from `main`,
including changes that have yet to ship. The Pages workflow chooses the series
from published public releases. It runs on pushes to `main`, after CI passes on
a push to a series branch, and on request.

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
   swh=https://archive.softwareheritage.org/api/1
   origin=https://github.com/viell-dev/slop-inkline/
   curl --fail --request POST "$swh/origin/save/git/url/$origin"
   ```

   It answers with the request, whose `save_request_status` is `accepted` for a
   repository on GitHub. The same address without `--request POST` lists the
   requests: wait until the new one's `save_task_status` is `succeeded`, and ask
   again if it is `failed`. Anonymous use is limited to 120 requests an hour.
   Then check that the archive holds the release's tag. The latest visit, from

   ```sh
   swh=https://archive.softwareheritage.org/api/1
   origin=https://github.com/viell-dev/slop-inkline/
   curl --fail "$swh/origin/${origin}visit/latest/?require_snapshot=true"
   ```

   must have a `date` after the publication and a `status` of `full`, and its
   `snapshot` must list `refs/tags/<version>` first among its `branches`.
   Substitute the snapshot ID and release version:

   ```sh
   swh=https://archive.softwareheritage.org/api/1
   snapshot='<snapshot>'
   version='<version>'
   branch="refs/tags/$version"
   curl --fail "$swh/snapshot/$snapshot/?branches_from=$branch&branches_count=1"
   ```

2. Ask the Wayback Machine to keep the guide's format page, by opening this
   address in a browser or with:

   ```sh
   page=https://viell-dev.github.io/slop-inkline/file-format
   curl --fail --output /dev/null "https://web.archive.org/save/$page"
   ```

   Anonymous saves are limited to a few a minute, and an answer of 429 means to
   wait and ask again. To check the capture closest to the day of the save:

   ```sh
   page=https://viell-dev.github.io/slop-inkline/file-format
   day='<YYYYMMDD>'
   curl --fail "https://archive.org/wayback/available?url=$page&timestamp=$day"
   ```

   The capture's `timestamp` must be from the day of the save and its `status`
   `200`. The page at its `url` must name the release in its footer.

## The community directory

The owner signs in to Obsidian's developer dashboard to manage the listing.
[listing/](listing/README.md) holds the form's current content and
[#309](https://github.com/viell-dev/slop-inkline/issues/309) records its
original submission for 1.0.0.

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
first, by a fix where one keeps the behavior, or else by a comment at the code
it names that says why not, as `styles.css` explains the `display: contents` it
keeps. The action's copy of a rule can differ from the pinned one `npm run lint`
uses, as
[the 1.2.0 review](https://github.com/viell-dev/slop-inkline/issues/580) shows.

Obsidian's review also rebuilds the plugin and compares it with the release.
Prior reviews verified the `dist/` build, including
[1.0.0](https://github.com/viell-dev/slop-inkline/issues/308). The **Scorecard**
on [Inkline's page](https://community.obsidian.md/plugins/inkline) shows the
current review. The owner's dashboard also keeps earlier reviews and previews. A
branch preview runs a subset of the checks and cannot verify reproduction of the
published build. [#312](https://github.com/viell-dev/slop-inkline/issues/312)
records that behavior and why an ordinary pre-release needs no preview or
listing change.
