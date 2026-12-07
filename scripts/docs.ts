// The Pages workflow's steps, as docs/versions.md describes:
//
//   node scripts/docs.ts resolve          choose the versions of the guide to
//                                         build, from REF and REF_TYPE, the
//                                         run's own branch or tag, COMMIT,
//                                         its commit, and GitHub's releases
//                                         and release series branches, and
//                                         write them to GITHUB_OUTPUT
//   node scripts/docs.ts assemble <builds> <site>
//                                         put each build in <builds>, one
//                                         directory per artifact, at its path
//                                         in <site>, with the list of versions
//   node scripts/docs.ts verify <url>     read every version of the deployed
//                                         site back until it is its commit,
//                                         then check every page
//
// assemble and verify read the versions resolve chose from GUIDES. It reads
// GitHub's API with the token in GH_TOKEN, if set, for the repository in
// GITHUB_REPOSITORY, by default viell-dev/slop-inkline. It imports only
// Node.js's own modules and this repository's, so the workflow runs it
// without installing the dependencies.

import { cp, readFile, stat, appendFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { guideListFile, siteUrl } from "../docs/.vitepress/theme/guides.ts";
import {
  guideList,
  guidedSeries,
  isRecord,
  pageProblems,
  parseBuildRecord,
  parseGuideJobs,
  publishedReleases,
  seriesBranch,
  siteSource,
  sitemapProblems,
  type DocsRelease,
  type GuideJob,
  type SeriesHead,
} from "./lib/docs.ts";
import { stableVersionPattern } from "./lib/version.ts";

const repository = process.env.GITHUB_REPOSITORY ?? "viell-dev/slop-inkline";
const token = process.env.GH_TOKEN;

function fail(message: string): never {
  console.error(message);
  process.exit(1);
}

/** GitHub's answer to `GET path`, or undefined if it has no such thing. */
async function api(path: string): Promise<unknown> {
  const response = await fetch(`https://api.github.com/${path}`, {
    headers: {
      accept: "application/vnd.github+json",
      "x-github-api-version": "2022-11-28",
      ...(token === undefined ? {} : { authorization: `Bearer ${token}` }),
    },
  });
  if (response.status === 404) return undefined;
  if (!response.ok) fail(`GET ${path}: ${String(response.status)}`);
  return response.json();
}

/** Published releases, newest first, from every page of GitHub's list. */
async function releases(): Promise<DocsRelease[]> {
  const pages: unknown[][] = [];
  const pageSize = 100;
  for (let page = 1; ; page++) {
    const response = await api(
      `repos/${repository}/releases?per_page=${String(pageSize)}&page=${String(page)}`,
    );
    if (!Array.isArray(response)) fail("the releases are not a list");
    const listed: unknown[] = response;
    pages.push(listed);
    if (listed.length < pageSize) break;
  }
  try {
    return publishedReleases(pages);
  } catch (error) {
    fail(error instanceof Error ? error.message : String(error));
  }
}

/**
 * The head of `branch` and the version manifest.json names there, or
 * undefined if GitHub has no such branch.
 */
async function seriesHead(branch: string): Promise<SeriesHead | undefined> {
  const found = await api(
    `repos/${repository}/branches/${encodeURIComponent(branch)}`,
  );
  if (found === undefined) return undefined;
  const commit =
    isRecord(found) && isRecord(found.commit) ? found.commit.sha : undefined;
  if (typeof commit !== "string") fail(`${branch} has no commit`);
  const file = await api(
    `repos/${repository}/contents/manifest.json?ref=${commit}`,
  );
  let manifestVersion: string | undefined;
  if (isRecord(file) && typeof file.content === "string") {
    try {
      const manifest: unknown = JSON.parse(
        Buffer.from(file.content, "base64").toString("utf8"),
      );
      if (
        isRecord(manifest) &&
        typeof manifest.version === "string" &&
        stableVersionPattern.test(manifest.version)
      ) {
        manifestVersion = manifest.version;
      }
    } catch {
      manifestVersion = undefined;
    }
  }
  return { commit, manifestVersion };
}

async function output(values: Record<string, string>): Promise<void> {
  const file = process.env.GITHUB_OUTPUT;
  const lines = Object.entries(values)
    .map(([key, value]) => `${key}=${value}\n`)
    .join("");
  if (file === undefined) process.stdout.write(lines);
  else await appendFile(file, lines);
}

async function resolve(): Promise<void> {
  // The ref and commit this run is on, and builds main's guide from.
  const ref = process.env.REF ?? "main";
  const refType = process.env.REF_TYPE;
  if (refType !== "branch" && refType !== "tag") {
    fail(`REF_TYPE is ${String(refType)}, not branch or tag`);
  }
  const commit = process.env.COMMIT;
  if (commit === undefined || !/^[0-9a-f]{40}$/.test(commit)) {
    fail(`COMMIT is ${String(commit)}, not a commit`);
  }
  const published = await releases();
  const branches = new Map<string, SeriesHead>();
  for (const { series } of guidedSeries(published)) {
    const branch = seriesBranch(series);
    const head = await seriesHead(branch);
    if (head !== undefined) branches.set(branch, head);
  }
  const source = siteSource({
    ref,
    refType,
    commit,
    releases: published,
    branches,
  });
  if (!source.deploy) {
    console.log(source.reason);
    await output({ deploy: "false" });
    if (source.error) process.exit(1);
    return;
  }
  for (const guide of source.guides) {
    console.log(
      `${guide.path === "" ? "/" : guide.path}: ${guide.branch} at ${guide.commit}, ${guide.version === "" ? "the development version" : guide.version}`,
    );
  }
  await output({ deploy: "true", guides: JSON.stringify(source.guides) });
}

/** The versions resolve chose, from GUIDES. */
function guideJobs(): GuideJob[] {
  try {
    return parseGuideJobs(JSON.parse(process.env.GUIDES ?? ""));
  } catch (error) {
    fail(`GUIDES: ${error instanceof Error ? error.message : String(error)}`);
  }
}

async function exists(path: string): Promise<boolean> {
  return stat(path).then(
    () => true,
    () => false,
  );
}

/**
 * Puts each build at its path in `site`, the root's first, and writes the
 * list of versions. Refuses a build whose version.json is not its commit and
 * path, and one whose path the root's build already has, as a page or a
 * folder of its own.
 */
async function assemble(builds: string, site: string): Promise<void> {
  if (await exists(site)) fail(`${site} exists already`);
  const guides = guideJobs();
  const rootFirst = [...guides].sort((a, b) => a.path.length - b.path.length);
  if (rootFirst[0]?.path !== "") fail("no guide goes at the site's root");
  for (const guide of rootFirst) {
    const from = join(builds, `guide-${guide.name}`);
    const record = parseBuildRecord(
      JSON.parse(
        await readFile(join(from, "version.json"), "utf8").catch(() =>
          fail(`${from} has no version.json`),
        ),
      ),
    );
    if (record?.commit !== guide.commit || record.path !== guide.path) {
      fail(`${from} is not the build of ${guide.branch} for ${guide.path}`);
    }
    const to = join(site, guide.path);
    if (guide.path !== "") {
      const name = guide.path.slice(0, -1);
      if ((await exists(to)) || (await exists(join(site, `${name}.html`)))) {
        fail(`The site's root already has ${name}, where ${guide.path} goes`);
      }
    }
    await cp(from, to, { recursive: true, errorOnExist: true, force: false });
    console.log(`${guide.path === "" ? "/" : guide.path}: ${guide.branch}`);
  }
  await writeFile(
    join(site, guideListFile),
    `${JSON.stringify(guideList(guides), null, 2)}\n`,
  );
}

/**
 * How long the deployment may take to show: Pages' cache serves a page for
 * up to ten minutes, and each address below asks past it with a query.
 */
const deadline = Date.now() + 12 * 60_000;

/**
 * Reads `url` until `fresh` accepts what it says, or the deadline passes;
 * each attempt asks with a query of its own, so that Pages' cache cannot
 * answer with what an earlier deployment left. The last text read, or
 * undefined if none ever answered.
 */
async function readFresh(
  url: string,
  fresh: (text: string) => boolean,
): Promise<string | undefined> {
  let last: string | undefined;
  for (let attempt = 0; ; attempt++) {
    const separator = url.includes("?") ? "&" : "?";
    const response = await fetch(`${url}${separator}v=${String(attempt)}`, {
      headers: { "cache-control": "no-cache" },
    }).catch(() => undefined);
    if (response?.ok === true) {
      last = await response.text();
      if (fresh(last)) return last;
    }
    if (Date.now() > deadline) return last;
    await sleep(10_000);
  }
}

function parsed(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/**
 * Every problem with one version of the site deployed at `root`. The sitemap
 * names the pages by the site's own address, wherever `root` is.
 */
async function guideProblems(root: string, guide: GuideJob): Promise<string[]> {
  const base = `${root}${guide.path}`;
  const text = await readFresh(
    `${base}version.json`,
    (read) => parseBuildRecord(parsed(read))?.commit === guide.commit,
  );
  const record = parseBuildRecord(parsed(text ?? ""));
  if (record?.commit !== guide.commit) {
    return [
      `${base}version.json does not name ${guide.commit} after 12 minutes`,
    ];
  }
  if (record.pages.length === 0) return [`${base}version.json lists no pages`];
  const problems: string[] = [];
  const built = `content="${guide.commit}"`;
  for (const page of record.pages) {
    const address = `${base}${page}`;
    const html = await readFresh(address, (read) => read.includes(built));
    if (html === undefined) problems.push(`${address} does not answer`);
    else problems.push(...pageProblems(address, html, guide));
  }
  if (guide.path === "") {
    const listed = record.pages.map((page) => `${siteUrl}${page}`);
    const sitemap = await readFresh(`${base}sitemap.xml`, (read) =>
      listed.every((address) => read.includes(`<loc>${address}</loc>`)),
    );
    if (sitemap === undefined) {
      problems.push(`${base}sitemap.xml does not answer`);
    } else {
      problems.push(...sitemapProblems(sitemap, listed));
    }
  } else {
    const sitemap = await fetch(`${base}sitemap.xml`).catch(() => undefined);
    if (sitemap?.ok === true) problems.push(`${base}sitemap.xml exists`);
  }
  if (problems.length === 0) {
    console.log(
      `${base} serves ${guide.branch} at ${guide.commit} on all ${String(record.pages.length)} pages.`,
    );
  }
  return problems;
}

async function verify(site: string): Promise<void> {
  const root = site.endsWith("/") ? site : `${site}/`;
  const guides = guideJobs();
  const expected = JSON.stringify(guideList(guides));
  const list = await readFresh(
    `${root}${guideListFile}`,
    (read) => JSON.stringify(parsed(read)) === expected,
  );
  const problems =
    list !== undefined && JSON.stringify(parsed(list)) === expected
      ? []
      : [`${root}${guideListFile} does not list the deployed versions`];
  for (const guide of guides) {
    problems.push(...(await guideProblems(root, guide)));
  }
  if (problems.length > 0) fail(problems.join("\n"));
}

const [command, ...rest] = process.argv.slice(2);
switch (command) {
  case "resolve":
    await resolve();
    break;
  case "assemble": {
    const [builds, site] = rest;
    if (builds === undefined || site === undefined) {
      fail("usage: docs.ts assemble <builds> <site>");
    }
    await assemble(builds, site);
    break;
  }
  case "verify": {
    const [site] = rest;
    if (site === undefined) fail("usage: docs.ts verify <url>");
    await verify(site);
    break;
  }
  default:
    fail("usage: docs.ts resolve | assemble <builds> <site> | verify <url>");
}
