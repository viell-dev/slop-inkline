# Install

Install Inkline from Obsidian's community plugins, or by hand with the install
ZIP from [GitHub releases](https://github.com/viell-dev/slop-inkline/releases);
no separate installer plugin is needed. If you would rather have updates arrive
by themselves, [BRAT](#install-with-brat) is an optional alternative.

## What you need

- Obsidian **1.13.4 or later** on desktop, with a mouse or a trackpad. Inkline
  is tested on Linux; Windows and macOS should work but are not tested.
  Obsidian's mobile apps do not offer it.
- A vault. To try Inkline, or a pre-release of it, without touching your own
  notes, use a new vault or a copy of one.

Each change is tested in Obsidian 1.13.4, on the oldest installer that can run
it, and in the latest public release of Obsidian. The host tests run on Linux;
see [Promises and evidence](./verification.md) for the tested platforms and
limits.

## The community directory

Public releases have an even minor version, such as `1.2.0`. Pre-releases have
an odd one, such as `1.3.0`, and are for trying changes before the next public
release. Before 0.9.0, pre-releases used a suffix such as `0.3.0-alpha.8`. 1.0.0
was the first stable release.

Obsidian's community directory offers public releases only, regardless of how
you first installed Inkline. If Inkline does not show there yet, install or
update by ZIP. GitHub keeps every release's ZIP and loose files, including
pre-releases.

Obsidian offers the newest public release only when it is higher than the
version installed: someone on a 0.9 or 1.1 pre-release, or on an earlier public
release, is offered it. Someone on a later pre-release, such as `1.3.0` while
`1.2.0` is the newest public release, stays on it until a public release is
higher, such as `1.4.0`.

## Install from Obsidian's community plugins

1. In Obsidian, open **Settings → Community plugins**, and turn community
   plugins on if needed.
2. Select **Browse**, search for **Inkline**, and select it.
3. Select **Install**, then **Enable**.

Inkline's page in the directory is
<https://community.obsidian.md/plugins/inkline>.

If Inkline does not show there yet, install the ZIP from the latest release,
below.

## Install the ZIP

1. Download **inkline-&lt;version&gt;.zip** from the **Assets** of your chosen
   [GitHub release](https://github.com/viell-dev/slop-inkline/releases).
   **Latest** marks the newest public release. GitHub's **Source code** archives
   contain source files, not the built plugin.
2. If Inkline is already installed, follow [Update](#update) instead to keep
   your settings. Otherwise, extract the ZIP into your vault's
   `.obsidian/plugins/` directory. The ZIP contains its own `inkline/` folder,
   so the result must be:

   ```text
   .obsidian/plugins/inkline/main.js
   .obsidian/plugins/inkline/manifest.json
   .obsidian/plugins/inkline/styles.css
   ```

   The `.obsidian` directory is hidden on some systems. If your vault uses a
   different configuration directory, use its `plugins/` directory instead.

3. In Obsidian, open **Settings → Community plugins**, turn community plugins on
   if needed, and enable **Inkline**. Restart Obsidian if it is not listed.

The ZIP has the same three plugin files as the loose assets. `SHA256SUMS`
records SHA-256 checksums for both. The older 0.1.0 release predates the install
ZIP; use the loose-file steps below for that version.

The release also carries a
[copy of the file format](./versions.md#copies-of-the-file-format). You do not
need it to install Inkline.

## Install the loose files

Download `main.js`, `manifest.json`, and `styles.css` from the same GitHub
release. If the vault has Inkline already, follow [Update](#update) with these
three files. Otherwise, create `.obsidian/plugins/inkline/` in your vault and
put all three files inside it, then enable **Inkline** under **Settings →
Community plugins**. A vault with a different configuration directory has its
plugins there instead.

## Build and install a development build

You need [Git](https://git-scm.com/) and [Node.js](https://nodejs.org/) 24.22.1
or a later 24 release, or 26.12.1 or later, with the npm it ships. A development
build can include unreleased changes.

```sh
git clone https://github.com/viell-dev/slop-inkline.git
cd slop-inkline
npm ci
npm run build
```

The build writes `main.js`, `manifest.json`, and `styles.css` to `dist/`.
Install those three files with the loose-file steps above. To make a local
install ZIP as well, run `node scripts/package.ts dist test-results/package`.

## Update

Check for public updates under **Settings → Community plugins**. To install an
update by hand or move between public and pre-release versions:

1. Save any open drawing, then turn Inkline off under **Settings → Community
   plugins**.
2. Download the newer release's install ZIP and extract it outside the vault.
   From its `inkline/` folder, copy only the three plugin files, `main.js`,
   `manifest.json`, and `styles.css`, into the vault's existing
   `plugins/inkline/` folder, in `.obsidian/` or the vault's own configuration
   directory. For a loose-file installation, download those three files from the
   release and copy them in the same way.

   ::: warning Keep data.json

   Inkline keeps its settings in `data.json`, in the same `inkline/` folder as
   the plugin's files. Deleting or replacing that folder, rather than the three
   files in it, puts every setting back to its default. Your symbols and notes
   are not in it, and stay as they are.

   :::

3. Turn Inkline on again under **Settings → Community plugins**.

Use the same steps to go back to an earlier release. Each pre-release's notes
say whether its inks open in the public release before it. The file format has
been frozen since 1.0.0: inks saved by 0.9.2 or later keep opening as they are.

**Updating from a version before 0.9.2:** the file format became final in 0.9.2,
and Inkline no longer reads the strokes of earlier files. Your symbols and the
notes that use them don't change, and they look as they did, but each symbol
opens in the editor as a
[picture to draw over](./recovery.md#pictures-without-strokes), and the editor
says why. Saving one stores strokes from then on. Unsaved drawings kept as
[drafts](./recovery.md#drafts-after-a-crash) by an earlier version are dropped,
so finish what you are drawing before you update.

A symbol saved in a newer version of the file format than the one your Inkline
reads opens with a notice to update Inkline rather than in the editor, so that
it is never saved over by a version that does not understand it. A symbol that a
later Inkline saved in a format your version reads opens as usual.

## Install with BRAT

[BRAT](https://github.com/TfTHacker/obsidian42-brat) is a third-party plugin
that installs other plugins from their GitHub releases and keeps them updated.
It is an optional alternative to the steps above, never a requirement, and it
installs the same `main.js`, `manifest.json`, and `styles.css`. Inkline's tests
show that it works, not that it is safe to use, and BRAT does not check
`SHA256SUMS`.

1. Under **Settings → Community plugins**, turn community plugins on if needed,
   select **Browse**, then install and enable **BRAT**.
2. Run **BRAT: Plugins: Add a beta plugin for testing (with or without
   version)** from the command palette.
3. Enter `viell-dev/slop-inkline` under **Repository** and press Tab. BRAT lists
   the versions once you leave the field.
4. Select **Select a version...** and choose **latest**, to follow every new
   release, or a version number, to stay on that release.
5. Leave **Enable after installing the plugin** on and **GitHub token** empty,
   and select **Add plugin**.

**latest** always takes the highest version number, whether or not GitHub marks
that release as a pre-release: BRAT has no setting to leave pre-releases out. So
once the next pre-release is published, **latest** moves to it, and to every
pre-release after it. To stay on public releases, choose a public version, such
as `1.0.0`, and change it yourself when the next one comes out.

With **latest**, BRAT checks about a minute after Obsidian starts, unless you
turn off **Auto-update plugins at startup**, and when you run **BRAT: Plugins:
Check for updates to all beta plugins and UPDATE**. It replaces the plugin files
and reloads Inkline, keeping settings and drawings. Open editors close; you can
[recover their drafts](./recovery.md#recover-drafts). Choose a version number to
decide when you update.

BRAT never updates a version you chose. To change it, or to move between a
version and **latest**, repeat steps 2 to 5 with your new choice, and BRAT
installs it at once.

## Turn off or remove

Turn Inkline off under **Settings → Community plugins**, or uninstall it there,
which deletes its plugin directory. Saved inks and notes stay in the vault;
[Without Inkline](./without-inkline.md) shows how they look. Turning Inkline off
with an editor open keeps its unsaved work as a draft.

Turning Inkline off also closes **Inkline: Insert existing ink**, and stops a
rename or a change of readings and translations that the library is still saving
and that has not yet reached Obsidian, with a notice saying so, so that you can
make it again once Inkline is on. A rename that Obsidian has not begun, from the
library or the editor, stops at once even if it is waiting for Obsidian to index
the vault or finish another rename. One that Obsidian has begun finishes, and
the embed of a new symbol renamed as it was saved follows it to the new name.

If you installed Inkline with BRAT, also remove `viell-dev/slop-inkline` from
the **Beta plugin list** in BRAT's settings, with its **×** button, twice: BRAT
otherwise installs it again at its next check. Removing it there leaves the
plugin installed. A plugin added since Obsidian started can be missing from the
list until you restart Obsidian.
