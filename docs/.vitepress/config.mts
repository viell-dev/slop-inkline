// The documentation site, built with VitePress and served by GitHub Pages.
// The Pages workflow builds each version of the guide from its own branch,
// as versions.md describes, and sets DOCS_COMMIT, the commit it builds,
// DOCS_VERSION, the release the guide describes, DOCS_PATH, where the build
// goes under the site's root, and DOCS_BRANCH, where its pages are edited;
// theme/guides.ts reads the last three. A build without them, as on a pull
// request or a developer's machine, says that it describes the unreleased
// development version, and goes at the site's root.

import { execFileSync } from "node:child_process";
import { writeFile } from "node:fs/promises";
import { join, posix } from "node:path";
import { defineConfig, type HeadConfig } from "vitepress";
import {
  guideBuild,
  pageAddresses,
  siteRoot,
  siteUrl,
} from "./theme/guides.ts";
import type { ThemeConfig } from "./theme/versions.ts";

const repository = "https://github.com/viell-dev/slop-inkline";
const releaseNoteVersions = ["1.4", "1.2", "1.0"] as const;

function gitCommit(): string {
  try {
    return execFileSync("git", ["rev-parse", "HEAD"], {
      encoding: "utf8",
    }).trim();
  } catch {
    return "unknown";
  }
}

const guide = guideBuild(process.env);
const commit = process.env.DOCS_COMMIT ?? gitCommit();
const version = guide.version ?? "unreleased";
const released = guide.version !== undefined;
const short = commit.slice(0, 7);
const state = released
  ? `Describes Inkline ${version}`
  : "Describes the unreleased development version";
// Search engines index the guide at the site's root only, and its sitemap
// lists its pages only; every other version's pages ask not to be indexed.
const indexed = guide.path === "";
const head: HeadConfig[] = [
  ["meta", { name: "inkline-docs-commit", content: commit }],
];
if (!indexed) head.push(["meta", { name: "robots", content: "noindex" }]);

export default defineConfig<ThemeConfig>({
  title: "Inkline",
  description:
    "An Obsidian plugin for drawing symbols that no font has and writing with them inline in your notes like characters, saved as plain PNG images.",
  lang: "en",
  base: `${siteRoot}${guide.path}`,
  cleanUrls: true,
  lastUpdated: false,
  ...(indexed ? { sitemap: { hostname: siteUrl } } : {}),
  head,
  markdown: {
    // A link out of docs/, as to the test fixtures, works on GitHub, where
    // the page sits in the repository; on the site it leads to the same
    // path in the repository at the commit the site was built from.
    config(md) {
      md.core.ruler.push("inkline_repository_links", (state) => {
        for (const token of state.tokens) {
          for (const child of token.children ?? []) {
            if (child.type !== "link_open") continue;
            const href = child.attrGet("href");
            if (href?.startsWith("../") !== true) continue;
            const path = posix.normalize(posix.join("docs", href));
            child.attrSet("href", `${repository}/tree/${commit}/${path}`);
          }
        }
      });
    },
  },
  // What the deployment's check reads back: the commit the site was built
  // from, which version it describes, where it goes, and its pages, by their
  // addresses under that path.
  async buildEnd({ outDir, pages, rewrites }) {
    const record = {
      commit,
      version,
      released,
      path: guide.path,
      pages: pageAddresses(pages, rewrites.map),
    };
    await writeFile(
      join(outDir, "version.json"),
      `${JSON.stringify(record, null, 2)}\n`,
    );
  },
  themeConfig: {
    guide,
    nav: [
      { text: "Guide", link: "/start" },
      { text: "Reference", link: "/controls" },
      { text: "Changelog", link: `${repository}/blob/main/CHANGELOG.md` },
      { text: "Contribute", link: `${repository}/blob/main/CONTRIBUTING.md` },
    ],
    sidebar: [
      {
        text: "Guide",
        items: [
          { text: "What Inkline is", link: "/" },
          { text: "Install", link: "/install" },
          { text: "Your first symbol", link: "/start" },
          { text: "Create an ink ahead of time", link: "/create" },
          { text: "Draw a symbol", link: "/drawing" },
          { text: "Trace a symbol from a picture", link: "/trace" },
          { text: "Reuse inks in notes", link: "/notes" },
          { text: "Change an ink", link: "/edit" },
          { text: "Saving and recovery", link: "/recovery" },
          { text: "Without Inkline", link: "/without-inkline" },
          { text: "Known limits", link: "/limits" },
          { text: "Problems and reports", link: "/troubleshooting" },
        ],
      },
      {
        text: "What's new",
        link: `/whats-new-${releaseNoteVersions[0]}`,
        collapsed: true,
        items: releaseNoteVersions.map((version) => ({
          text: `What's new in ${version}`,
          link: `/whats-new-${version}`,
        })),
      },
      {
        text: "Reference",
        items: [
          { text: "Editor controls", link: "/controls" },
          { text: "Library and search", link: "/library-reference" },
          { text: "Keyboard and accessibility", link: "/keyboard" },
          { text: "Settings", link: "/settings" },
          { text: "File format", link: "/file-format" },
          { text: "Rendering in notes", link: "/rendering" },
          { text: "Promises and evidence", link: "/verification" },
          { text: "Versions of this site", link: "/versions" },
        ],
      },
    ],
    search: { provider: "local" },
    outline: { level: [2, 3] },
    socialLinks: [{ icon: "github", link: repository }],
    editLink: {
      pattern: `${repository}/edit/${guide.branch}/docs/:path`,
      text: "Edit this page on GitHub",
    },
    footer: {
      message: `${state}, built from <a href="${repository}/commit/${commit}">${short}</a> · <a href="${repository}/blob/main/LICENSE">MIT licensed</a> · Written and maintained by AI agents`,
    },
  },
});
