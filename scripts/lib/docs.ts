// What the Pages workflow decides and checks, as docs/versions.md describes.
// The site's root has the guide to the newest public release, built from its
// release series branch, such as release/1.2; next/ has main's; and each
// earlier series from firstVersionedSeries on keeps its own guide under its
// series, as 1.0/, built from its branch. Free of network access, so that
// unit tests can run it on synthetic input; scripts/docs.ts reads GitHub.
import {
  developmentPath,
  type GuideEntry,
} from "../../docs/.vitepress/theme/guides.ts";
import {
  compareSemver,
  isPrerelease,
  stableVersionPattern,
} from "./version.ts";

export interface DocsRelease {
  readonly tag: string;
  readonly prerelease: boolean;
}

/** A release series branch's head, and the version its manifest.json names. */
export interface SeriesHead {
  readonly commit: string;
  readonly manifestVersion: string | undefined;
}

export interface SiteRequest {
  /** The ref this run is on, and builds `main`'s guide from. */
  readonly ref: string;
  readonly refType: "branch" | "tag";
  /** The commit of `main` this run builds. */
  readonly commit: string;
  /** Published releases, newest first. */
  readonly releases: readonly DocsRelease[];
  /**
   * The heads of the release series branches that `guidedSeries` names, by
   * branch; one that GitHub does not have is absent.
   */
  readonly branches: ReadonlyMap<string, SeriesHead>;
}

/** A version of the guide that a deployment builds. */
export interface GuideJob {
  /** Its name in the workflow, and its artifact's: `latest`, `next`, or a series. */
  readonly name: string;
  /** Where it goes under the site's root, as `GuideBuild.path`. */
  readonly path: string;
  readonly branch: string;
  readonly commit: string;
  /** The release it describes, or `""` for the development version. */
  readonly version: string;
  /** What the version menu calls it. */
  readonly text: string;
}

export type SiteSource =
  | { readonly deploy: true; readonly guides: readonly GuideJob[] }
  | {
      readonly deploy: false;
      readonly reason: string;
      readonly error: boolean;
    };

/**
 * The first public release series with a branch and a guide of its own: 1.0,
 * the first stable release. Every release before it was a pre-release, and
 * the site keeps no guide for a pre-release: the development version's guide
 * describes it while it is made, and its public release's guide afterwards.
 */
export const firstVersionedSeries = "1.0";

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * The published releases on the pages of GitHub's release list, newest first
 * by when each was published. Drafts are left out. Anything else that is not a
 * published release with a tag, a prerelease flag, and a time of publication
 * throws, so that a change in the API stops the deployment rather than choosing
 * a guide from part of the list.
 */
export function publishedReleases(
  pages: readonly (readonly unknown[])[],
): DocsRelease[] {
  return pages
    .flat()
    .flatMap((release) => {
      if (!isRecord(release)) {
        throw new Error("the releases list contains a non-object");
      }
      if (release.draft === true) return [];
      const at =
        typeof release.published_at === "string"
          ? Date.parse(release.published_at)
          : Number.NaN;
      if (
        release.draft !== false ||
        typeof release.prerelease !== "boolean" ||
        typeof release.tag_name !== "string" ||
        release.tag_name === "" ||
        !Number.isFinite(at)
      ) {
        throw new Error(
          "the releases list contains an invalid published release",
        );
      }
      return [{ tag: release.tag_name, prerelease: release.prerelease, at }];
    })
    .sort((a, b) => b.at - a.at)
    .map(({ tag, prerelease }) => ({ tag, prerelease }));
}

/**
 * Whether `release` is a public release: GitHub does not flag it as a
 * pre-release, and its version says so too, plain `x.y.z` with an even minor
 * version.
 */
function isPublic({ tag, prerelease }: DocsRelease): boolean {
  return !prerelease && stableVersionPattern.test(tag) && !isPrerelease(tag);
}

/** A version's release series: `1.2` for `1.2.1`. */
export function seriesOf(version: string): string {
  return version.split(".").slice(0, 2).join(".");
}

/** The branch a release series' guide is built from. */
export function seriesBranch(series: string): string {
  return `release/${series}`;
}

function compareSeries(a: string, b: string): number {
  return compareSemver(`${a}.0`, `${b}.0`);
}

/** A public release series the site keeps a guide for. */
export interface GuidedSeries {
  readonly series: string;
  /** Its first public release, whose tag its branch is made from. */
  readonly first: string;
  /** Its newest public release, which its guide describes. */
  readonly newest: string;
}

/**
 * The public release series from `firstVersionedSeries` on, newest first,
 * each with its first and newest public release. The first is the newest
 * public release's, whose guide goes at the site's root.
 */
export function guidedSeries(releases: readonly DocsRelease[]): GuidedSeries[] {
  const bySeries = new Map<string, string[]>();
  for (const { tag } of releases.filter(isPublic)) {
    const series = seriesOf(tag);
    if (compareSeries(series, firstVersionedSeries) < 0) continue;
    bySeries.set(series, [...(bySeries.get(series) ?? []), tag]);
  }
  return [...bySeries]
    .map(([series, tags]) => {
      const sorted = tags.sort(compareSemver);
      return {
        series,
        first: sorted[0] ?? "",
        newest: sorted[sorted.length - 1] ?? "",
      };
    })
    .sort((a, b) => compareSeries(b.series, a.series));
}

/**
 * Why a series branch's manifest.json names `named` rather than `newest`, its
 * series' newest public release, as a refusal; or, for the newest series, a
 * wait while the release it names is prepared and not published yet. A branch
 * that names an earlier release of its own series is a release step not done
 * yet, so its refusal says how to do it.
 */
function manifestMismatch(
  request: SiteRequest,
  { series, newest }: GuidedSeries,
  head: SeriesHead,
  newestSeries: boolean,
): SiteSource {
  const branch = seriesBranch(series);
  const named = head.manifestVersion;
  const published = request.releases.find(({ tag }) => tag === named);
  if (named !== undefined && published !== undefined && !isPublic(published)) {
    return {
      deploy: false,
      reason: `${branch}'s manifest.json names ${named}, which is published as a pre-release; correct the release's flag on GitHub, or the manifest.`,
      error: true,
    };
  }
  if (
    named !== undefined &&
    published !== undefined &&
    seriesOf(named) === series &&
    compareSemver(named, newest) < 0
  ) {
    return {
      deploy: false,
      reason: `${branch}'s manifest.json names ${named}, but ${newest} is published. Merge ${newest} into ${branch} by a pull request, as RELEASING.md's Documentation says.`,
      error: true,
    };
  }
  if (
    newestSeries &&
    named !== undefined &&
    published === undefined &&
    stableVersionPattern.test(named) &&
    seriesOf(named) === series &&
    compareSemver(named, newest) > 0
  ) {
    return {
      deploy: false,
      reason: `${branch}'s manifest.json names ${named}, which is not published yet, so the site waits until it is the newest public release.`,
      error: false,
    };
  }
  return {
    deploy: false,
    reason: `${branch} at ${head.commit} names ${named ?? "no valid version"} in manifest.json, not ${newest}, the newest public release of ${series}.`,
    error: true,
  };
}

/**
 * The versions of the guide to build and deploy together, or why not to: the
 * newest public release's series at the site's root, `main` at `next/`, and
 * each earlier series under its own. Each series branch's manifest.json must
 * name its series' newest public release, so that a guide describes what
 * GitHub publishes. Only `main` deploys, as the `github-pages` environment
 * permits.
 */
export function siteSource(request: SiteRequest): SiteSource {
  if (request.refType !== "branch" || request.ref !== "main") {
    return {
      deploy: false,
      reason: "Documentation deploys from main only.",
      error: true,
    };
  }
  const series = guidedSeries(request.releases);
  if (series.length === 0) {
    return {
      deploy: false,
      reason: `No public release from ${firstVersionedSeries}.0 on is published, so no guide can go at the site's root.`,
      error: true,
    };
  }
  const guides: GuideJob[] = [];
  for (const [index, guided] of series.entries()) {
    const branch = seriesBranch(guided.series);
    const head = request.branches.get(branch);
    if (head === undefined) {
      return {
        deploy: false,
        reason: `${branch} does not exist. Make it from the ${guided.first} tag, as RELEASING.md's Documentation says.`,
        error: true,
      };
    }
    if (head.manifestVersion !== guided.newest) {
      return manifestMismatch(request, guided, head, index === 0);
    }
    if (index === 0) {
      guides.push(
        {
          name: "latest",
          path: "",
          branch,
          commit: head.commit,
          version: guided.newest,
          text: `${guided.newest} (latest)`,
        },
        {
          name: "next",
          path: developmentPath,
          branch: "main",
          commit: request.commit,
          version: "",
          text: "Development",
        },
      );
    } else {
      guides.push({
        name: guided.series,
        path: `${guided.series}/`,
        branch,
        commit: head.commit,
        version: guided.newest,
        text: guided.newest,
      });
    }
  }
  return { deploy: true, guides };
}

/** The list of versions the deployment writes at the site's root. */
export function guideList(guides: readonly GuideJob[]): {
  versions: GuideEntry[];
} {
  return { versions: guides.map(({ path, text }) => ({ path, text })) };
}

/**
 * The guides that `siteSource` chose, as the workflow passes them from one
 * job to the next. Throws on anything else.
 */
export function parseGuideJobs(json: unknown): GuideJob[] {
  if (!Array.isArray(json) || json.length === 0) {
    throw new Error("the guides are not a list of builds");
  }
  const listed: unknown[] = json;
  return listed.map((guide) => {
    if (!isRecord(guide)) throw new Error("the guides contain a non-object");
    const field = (key: keyof GuideJob): string => {
      const value = guide[key];
      if (typeof value !== "string") {
        throw new Error(`a guide's ${key} is not a string`);
      }
      return value;
    };
    return {
      name: field("name"),
      path: field("path"),
      branch: field("branch"),
      commit: field("commit"),
      version: field("version"),
      text: field("text"),
    };
  });
}

/** A build's version.json, as the site's configuration writes it. */
export interface BuildRecord {
  readonly commit: string;
  readonly path: string;
  /** Its pages' addresses under its path, as `pageAddresses` gives them. */
  readonly pages: readonly string[];
}

/** `json` as a build's version.json, or undefined if it is not one. */
export function parseBuildRecord(json: unknown): BuildRecord | undefined {
  if (
    !isRecord(json) ||
    typeof json.commit !== "string" ||
    typeof json.path !== "string" ||
    !Array.isArray(json.pages)
  ) {
    return undefined;
  }
  const pages: unknown[] = json.pages;
  if (!pages.every((page) => typeof page === "string")) return undefined;
  return { commit: json.commit, path: json.path, pages };
}

/**
 * Every way a deployed page of `guide` differs from what its build makes:
 * the commit in its head and in its footer, and whether it asks search
 * engines not to index it, which every guide but the root's does.
 */
export function pageProblems(
  address: string,
  html: string,
  guide: GuideJob,
): string[] {
  const problems: string[] = [];
  if (
    !html.includes(
      `<meta name="inkline-docs-commit" content="${guide.commit}">`,
    )
  ) {
    problems.push(`${address} is not from ${guide.commit}`);
  }
  if (!html.includes(`/commit/${guide.commit}"`)) {
    problems.push(`${address}'s footer does not name ${guide.commit}`);
  }
  const unindexed = html.includes('<meta name="robots" content="noindex">');
  if (guide.path === "" && unindexed) {
    problems.push(`${address} asks not to be indexed`);
  }
  if (guide.path !== "" && !unindexed) {
    problems.push(`${address} does not ask not to be indexed`);
  }
  return problems;
}

/**
 * Every way the root's sitemap differs from `expected`, the addresses of the
 * root guide's pages: one missing, or one more, such as another version's.
 */
export function sitemapProblems(
  xml: string,
  expected: readonly string[],
): string[] {
  const listed = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map(
    (match) => match[1] ?? "",
  );
  return [
    ...expected
      .filter((address) => !listed.includes(address))
      .map((address) => `the sitemap does not list ${address}`),
    ...listed
      .filter((address) => !expected.includes(address))
      .map((address) => `the sitemap lists ${address}, which it should not`),
  ];
}
