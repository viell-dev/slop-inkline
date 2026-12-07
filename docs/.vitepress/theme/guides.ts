// What every build of the guide shares about the site's versions, as
// docs/versions.md describes them: where each version goes, what the Pages
// workflow tells a build about itself, and the list of versions it writes at
// the site's root, which the version menu reads at run time.
//
// Each release series branch carries a copy of this file, made when the
// branch got the version menu, and its build reads the list with that copy.
// So the list's format only gains fields: a field never changes its meaning
// or goes, and the reader ignores what it does not know.
//
// It imports nothing, so that the Pages workflow's scripts can run it without
// installing the dependencies.

/** The path of every version of the guide on GitHub Pages. */
export const siteRoot = "/slop-inkline/";

/** The site's address: the latest public release's guide. */
export const siteUrl = `https://viell-dev.github.io${siteRoot}`;

/** The list of the guide's versions, at the site's root. */
export const guideListFile = "guides.json";

/** Where `main`'s guide goes, under the site's root. */
export const developmentPath = "next/";

/** A build of the guide, as the Pages workflow describes it. */
export interface GuideBuild {
  /**
   * Where the build goes under the site's root: `""` for the latest public
   * release, `next/` for `main`, or the series and a slash, as `1.2/`, for an
   * earlier release series.
   */
  readonly path: string;
  /** The release it describes, or undefined for the development version. */
  readonly version: string | undefined;
  /** The branch its pages are edited on. */
  readonly branch: string;
}

/** A version in the list: where its guide is, and what the menu calls it. */
export interface GuideEntry {
  /** As `GuideBuild.path`. */
  readonly path: string;
  readonly text: string;
}

/** The text of the banner on a guide that is not the latest release's. */
export interface GuideNotice {
  readonly title: string;
  readonly detail: string;
}

const pathPattern = /^(?:|next\/|\d+\.\d+\/)$/;

/**
 * The build that the Pages workflow's settings describe: `DOCS_PATH`,
 * `DOCS_VERSION`, and `DOCS_BRANCH`. Without them, as on a developer's machine
 * or in a pull request's checks, it is the development version at the site's
 * root, edited on `main`.
 */
export function guideBuild(
  env: Readonly<Record<string, string | undefined>>,
): GuideBuild {
  const path = env.DOCS_PATH ?? "";
  if (!pathPattern.test(path)) {
    throw new Error(
      `DOCS_PATH is "${path}", not "", "${developmentPath}", or a series such as "1.2/"`,
    );
  }
  const version = env.DOCS_VERSION === "" ? undefined : env.DOCS_VERSION;
  if (path === developmentPath && version !== undefined) {
    throw new Error(`The guide at ${developmentPath} describes no release`);
  }
  if (path !== "" && path !== developmentPath && version === undefined) {
    throw new Error(`The guide at ${path} needs the release it describes`);
  }
  const branch = env.DOCS_BRANCH ?? "main";
  if (branch === "") throw new Error("DOCS_BRANCH is empty");
  return { path, version, branch };
}

/** What the version menu calls the build's own version. */
export function guideLabel(build: GuideBuild): string {
  return build.version ?? "Development";
}

/**
 * The banner a build shows: none for the guide at the site's root, which
 * search engines index, and one for every other, which links to the root.
 */
export function guideNotice(build: GuideBuild): GuideNotice | undefined {
  if (build.path === "") return undefined;
  return build.version === undefined
    ? {
        title: "Development version.",
        detail: "This guide can describe changes that no release has yet.",
      }
    : {
        title: `Inkline ${build.version}.`,
        detail: "This guide describes an earlier release.",
      };
}

/**
 * The menu to show before the list is read, or when it cannot be: the latest
 * release and the development version, which every deployment has, and the
 * build's own version.
 */
export function fallbackGuides(build: GuideBuild): GuideEntry[] {
  const entries: GuideEntry[] = [
    { path: "", text: "Latest release" },
    { path: developmentPath, text: "Development" },
  ];
  if (!entries.some(({ path }) => path === build.path)) {
    entries.push({ path: build.path, text: guideLabel(build) });
  }
  return entries;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * The versions in the list at the site's root, or undefined if `json` is not
 * such a list. Fields it does not know are ignored, so that a list written by
 * a later version of the Pages workflow still reads.
 */
export function parseGuideList(json: unknown): GuideEntry[] | undefined {
  if (!isRecord(json) || !Array.isArray(json.versions)) return undefined;
  const versions: unknown[] = json.versions;
  const entries: GuideEntry[] = [];
  for (const entry of versions) {
    if (
      !isRecord(entry) ||
      typeof entry.path !== "string" ||
      !pathPattern.test(entry.path) ||
      typeof entry.text !== "string" ||
      entry.text === ""
    ) {
      return undefined;
    }
    entries.push({ path: entry.path, text: entry.text });
  }
  return entries.length === 0 ? undefined : entries;
}

/**
 * The addresses of a build's pages under its own path, as VitePress makes
 * them with clean URLs and as its sitemap lists them: `index.md` as `""`,
 * `install.md` as `install`, after the build's rewrites.
 */
export function pageAddresses(
  pages: readonly string[],
  rewrites: Readonly<Record<string, string | undefined>> = {},
): string[] {
  return pages
    .map((page) =>
      (rewrites[page] ?? page)
        .replace(/(^|\/)index\.md$/, "$1")
        .replace(/\.md$/, ""),
    )
    .sort();
}
