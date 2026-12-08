# Versions of this site

This site has a guide for each version of Inkline that people use, and the
version menu at the top of every page leads to each of them:

- **The latest release** has the guide at the site's own address,
  [viell-dev.github.io/slop-inkline](https://viell-dev.github.io/slop-inkline/).
  It describes the public release that Obsidian's community plugins install.
- **The development version** has the guide under
  [`/next/`](https://viell-dev.github.io/slop-inkline/next/). It describes the
  repository's `main` branch: what the pre-releases are built from, and changes
  that are in no release yet.
- **Earlier releases**, from 1.0 on, keep a guide under their series once a
  later public release replaces them, as `/1.0/` for 1.0. A pre-release has no
  guide of its own: the development version's describes it while it is made, and
  its public release's afterwards, as 1.2's does for 1.1.0 to 1.1.4.

A banner at the top of the development version's pages and of an earlier
release's says what they describe, and links to the latest release's guide.
Search engines are asked to index only the latest release's guide, and only its
pages are in the sitemap.

Each page's footer names the version it describes and the exact commit it was
built from. For tools, `version.json` in each version's folder records the same
facts and lists its pages, and `guides.json` at the site's root lists the
versions, which the version menu reads.

## Where each guide comes from

The guide lives in `docs/`, beside the code it describes, so each branch's guide
describes that branch's code. The development version's is built from `main`.
Each public release series has a branch of its own, `release/<series>`, made
from the tag of its first public release, as `release/1.2` from `1.2.0`, and the
guide to that series is built from it. A later release of the series, such as a
fix, is merged into the branch once it is published. Tags never move, so the
branch is where corrections to a release's guide go. A ruleset protects every
`release/` branch as it protects `main`: changes arrive by pull request, with
the same required checks.

## Corrections

Every version's guide on this site can still be corrected after its release. A
correction, such as replacing a picture that should not be there, goes in a pull
request to the branch the guide is built from: the series branch for the latest
release's guide or an earlier release's, and `main` for the development
version's. It deploys once CI passes on that branch after the merge, with no new
release and no moved tag. Where another version's guide has the same text or
picture, it is corrected there too, in a pull request to that guide's branch.

## Copies of the file format

From 0.9.4, the [file format](./file-format.md) is also kept outside this site,
so that what a symbol file holds stays known if the site or the repository goes.
Every GitHub release carries a copy of it as of the commit the release tags,
named by the format's version and the document's revision, listed in the
release's `SHA256SUMS` and attested with its other files. From 1.0.0, each
public release is also to ask
[Software Heritage](https://www.softwareheritage.org/) to archive the repository
and the [Wayback Machine](https://web.archive.org/) to keep this site's format
page, as the
[release guide](https://github.com/viell-dev/slop-inkline/blob/main/RELEASING.md#archive-copies)
describes.

## How it is deployed

The
[Pages workflow](https://github.com/viell-dev/slop-inkline/blob/main/.github/workflows/pages.yml)
on `main` builds every version of the guide from its own branch and deploys them
together. The latest release's guide comes from the series branch of the newest
public release on GitHub, each earlier series' from its own, and the development
version's from `main`. It refuses a series branch whose `manifest.json` does not
name its series' newest public release, as one that a newer release of its
series has not been merged into yet, and waits while the latest release's branch
names one that is prepared but not published yet. After the deployment, it reads
every version back and fails unless each of its pages names, in its head and its
footer, the commit it was built from.

It runs when `main` changes, when CI passes on a series branch after a merge,
and on request. It has permission to deploy Pages only: it cannot push code,
change tags, or publish a release. The `github-pages` environment permits
deployment from `main` only, which is why the workflow on `main` deploys the
series branches' guides too.
