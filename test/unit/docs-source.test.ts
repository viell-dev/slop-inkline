import { describe, expect, it } from "vitest";
import { parseGuideList } from "../../docs/.vitepress/theme/guides.ts";
import {
  guideList,
  guidedSeries,
  pageProblems,
  parseBuildRecord,
  parseGuideJobs,
  publishedReleases,
  siteSource,
  sitemapProblems,
  type DocsRelease,
  type GuideJob,
  type SeriesHead,
  type SiteRequest,
} from "../../scripts/lib/docs.ts";

const release = (tag: string): DocsRelease => ({
  tag,
  prerelease: Number(tag.split(".")[1]) % 2 === 1 || tag.includes("-"),
});
const mainCommit = "a".repeat(40);
const head = (commit: string, manifestVersion: string): SeriesHead => ({
  commit: commit.repeat(40),
  manifestVersion,
});
/** The release series branches on GitHub: 1.0's at 1.0.2, and `entries`. */
const branches = (
  entries: Record<string, SeriesHead>,
): ReadonlyMap<string, SeriesHead> =>
  new Map(Object.entries({ "release/1.0": head("e", "1.0.2"), ...entries }));
const earlier = {
  name: "1.0",
  path: "1.0/",
  branch: "release/1.0",
  commit: "e".repeat(40),
  version: "1.0.2",
  text: "1.0.2",
};

/** Newest first, as GitHub publishes them: 1.2.0 is the latest public. */
const published = ["1.2.0", "1.1.4", "1.0.2", "1.0.0", "0.9.5"].map(release);
const request = {
  ref: "main",
  refType: "branch",
  commit: mainCommit,
  releases: published,
  branches: branches({ "release/1.2": head("b", "1.2.0") }),
} satisfies SiteRequest;

describe("guidedSeries", () => {
  it("keeps each public series from 1.0 on, newest first", () => {
    expect(
      guidedSeries(
        [
          "1.4.0",
          "1.3.1",
          "1.2.1",
          "1.2.0",
          "1.1.4",
          "1.0.2",
          "1.0.0",
          "0.9.5",
          "0.8.0",
        ].map(release),
      ),
    ).toEqual([
      { series: "1.4", first: "1.4.0", newest: "1.4.0" },
      { series: "1.2", first: "1.2.0", newest: "1.2.1" },
      { series: "1.0", first: "1.0.0", newest: "1.0.2" },
    ]);
  });

  it("orders series by number, not by text", () => {
    expect(
      guidedSeries(["1.10.0", "1.8.0", "2.0.0"].map(release)).map(
        ({ series }) => series,
      ),
    ).toEqual(["2.0", "1.10", "1.8"]);
  });
});

describe("siteSource", () => {
  it("puts 1.2's branch at the root, main at next/, and 1.0's under 1.0/", () => {
    expect(siteSource(request)).toEqual({
      deploy: true,
      guides: [
        {
          name: "latest",
          path: "",
          branch: "release/1.2",
          commit: "b".repeat(40),
          version: "1.2.0",
          text: "1.2.0 (latest)",
        },
        {
          name: "next",
          path: "next/",
          branch: "main",
          commit: mainCommit,
          version: "",
          text: "Development",
        },
        earlier,
      ],
    });
  });

  it("deploys the same while a pre-release line is published", () => {
    const source = siteSource({
      ...request,
      releases: ["1.3.1", "1.3.0", ...published.map(({ tag }) => tag)].map(
        release,
      ),
    });
    expect(source.deploy && source.guides.map(({ path }) => path)).toEqual([
      "",
      "next/",
      "1.0/",
    ]);
  });

  it("moves the root to a new public series, and keeps the earlier one under its series", () => {
    const source = siteSource({
      ...request,
      releases: ["1.4.0", "1.3.2", ...published.map(({ tag }) => tag)].map(
        release,
      ),
      branches: branches({
        "release/1.4": head("c", "1.4.0"),
        "release/1.2": head("b", "1.2.0"),
      }),
    });
    expect(source).toMatchObject({
      deploy: true,
      guides: [
        { path: "", branch: "release/1.4", version: "1.4.0" },
        { path: "next/", branch: "main" },
        {
          name: "1.2",
          path: "1.2/",
          branch: "release/1.2",
          version: "1.2.0",
          text: "1.2.0",
        },
        { path: "1.0/", branch: "release/1.0", version: "1.0.2" },
      ],
    });
  });

  it("builds a series' guide for its newest public release", () => {
    const source = siteSource({
      ...request,
      releases: ["1.2.1", ...published.map(({ tag }) => tag)].map(release),
      branches: branches({ "release/1.2": head("b", "1.2.1") }),
    });
    expect(source).toMatchObject({
      deploy: true,
      guides: [
        { version: "1.2.1", text: "1.2.1 (latest)" },
        { path: "next/" },
        { path: "1.0/" },
      ],
    });
  });

  it.each([
    ["the latest series'", ["1.2.1"], {}],
    [
      "an earlier series'",
      ["1.4.0", "1.2.1"],
      { "release/1.4": head("c", "1.4.0") },
    ],
  ] as const)(
    "refuses %s branch until a later release of its series is merged into it, and says how",
    (_case, newer, other) => {
      const source = siteSource({
        ...request,
        releases: [...newer, ...published.map(({ tag }) => tag)].map(release),
        branches: branches({ ...other, "release/1.2": head("b", "1.2.0") }),
      });
      expect(source).toMatchObject({ deploy: false, error: true });
      expect(source.deploy ? "" : source.reason).toContain(
        "Merge 1.2.1 into release/1.2 by a pull request",
      );
    },
  );

  it("waits while the root's branch prepares a release that is not published", () => {
    const source = siteSource({
      ...request,
      branches: branches({ "release/1.2": head("b", "1.2.1") }),
    });
    expect(source).toMatchObject({ deploy: false, error: false });
    expect(source.deploy ? "" : source.reason).toContain("1.2.1");
  });

  it.each([
    ["an earlier version", "1.0.2"],
    ["another series", "1.4.0"],
    ["no version", undefined],
  ] as const)("refuses a series branch that names %s", (_case, version) => {
    expect(
      siteSource({
        ...request,
        branches: branches({
          "release/1.2": { commit: "b".repeat(40), manifestVersion: version },
        }),
      }),
    ).toMatchObject({ deploy: false, error: true });
  });

  it("refuses a series branch whose release is flagged as a pre-release", () => {
    const source = siteSource({
      ...request,
      releases: [{ tag: "1.2.1", prerelease: true }, ...published],
      branches: branches({ "release/1.2": head("b", "1.2.1") }),
    });
    expect(source).toMatchObject({ deploy: false, error: true });
    expect(source.deploy ? "" : source.reason).toContain("flag");
  });

  it("refuses an earlier series whose branch names a later release", () => {
    expect(
      siteSource({
        ...request,
        releases: ["1.4.0", ...published.map(({ tag }) => tag)].map(release),
        branches: branches({
          "release/1.4": head("c", "1.4.0"),
          "release/1.2": head("b", "1.2.1"),
        }),
      }),
    ).toMatchObject({ deploy: false, error: true });
  });

  it("refuses while a series has no branch, and says which tag to make it from", () => {
    const source = siteSource({
      ...request,
      releases: ["1.4.0", ...published.map(({ tag }) => tag)].map(release),
    });
    expect(source).toMatchObject({ deploy: false, error: true });
    expect(source.deploy ? "" : source.reason).toContain(
      "release/1.4 does not exist. Make it from the 1.4.0 tag",
    );
  });

  it("refuses while an earlier series has no branch", () => {
    const source = siteSource({
      ...request,
      branches: new Map([["release/1.2", head("b", "1.2.0")]]),
    });
    expect(source).toMatchObject({ deploy: false, error: true });
    expect(source.deploy ? "" : source.reason).toContain(
      "release/1.0 does not exist. Make it from the 1.0.0 tag",
    );
  });

  it("refuses when no public release from 1.0.0 on is published", () => {
    expect(
      siteSource({ ...request, releases: ["0.9.5", "0.8.0"].map(release) }),
    ).toMatchObject({ deploy: false, error: true });
  });

  it("ignores a pre-release even if its flag or version suggests a public release", () => {
    expect(
      siteSource({
        ...request,
        releases: [
          { tag: "1.4.0", prerelease: true },
          { tag: "1.3.0", prerelease: false },
          { tag: "1.4.0-rc.1", prerelease: false },
          ...published,
        ],
      }),
    ).toMatchObject({
      deploy: true,
      guides: [{ version: "1.2.0" }, {}, { version: "1.0.2" }],
    });
  });

  // A correction, such as a replaced picture, merges to the branch a guide is
  // built from, and changes no version. The run after it builds that guide
  // from the branch's new head, and the others as they were.
  describe("after a correction merges", () => {
    const corrected = "d".repeat(40);
    const before = {
      ...request,
      releases: ["1.4.0", ...published.map(({ tag }) => tag)].map(release),
      branches: branches({
        "release/1.4": head("c", "1.4.0"),
        "release/1.2": head("b", "1.2.0"),
      }),
    } satisfies SiteRequest;
    const commits = (source: ReturnType<typeof siteSource>) =>
      Object.fromEntries(
        source.deploy
          ? source.guides.map(({ path, commit }) => [path, commit])
          : [],
      );

    it.each([
      [
        "the latest release's guide, at the root",
        "",
        {
          branches: new Map([
            ...before.branches,
            ["release/1.4", head("d", "1.4.0")],
          ]),
        },
      ],
      [
        "an earlier release's guide",
        "1.2/",
        {
          branches: new Map([
            ...before.branches,
            ["release/1.2", head("d", "1.2.0")],
          ]),
        },
      ],
      ["the development version's guide", "next/", { commit: corrected }],
    ] as const)(
      "redeploys %s from its branch's new head",
      (_case, path, change) => {
        const after = siteSource({ ...before, ...change });
        expect(after.deploy).toBe(true);
        expect(commits(after)).toEqual({
          ...commits(siteSource(before)),
          [path]: corrected,
        });
      },
    );
  });

  it.each([
    ["main", "tag"],
    ["release/1.2", "branch"],
    ["docs-0.1.0", "branch"],
    ["feature", "branch"],
  ] as const)("refuses %s (%s)", (ref, refType) => {
    expect(siteSource({ ...request, ref, refType })).toMatchObject({
      deploy: false,
      error: true,
    });
  });
});

describe("the list of versions", () => {
  it("reads back in the version menu as the deployment writes it", () => {
    const source = siteSource(request);
    const guides = source.deploy ? source.guides : [];
    const list = guideList(guides);
    expect(parseGuideList(JSON.parse(JSON.stringify(list)))).toEqual([
      { path: "", text: "1.2.0 (latest)" },
      { path: "next/", text: "Development" },
      { path: "1.0/", text: "1.0.2" },
    ]);
  });

  it("passes the builds from job to job unchanged", () => {
    const source = siteSource(request);
    const guides = source.deploy ? source.guides : [];
    expect(parseGuideJobs(JSON.parse(JSON.stringify(guides)))).toEqual(guides);
    expect(() => parseGuideJobs([])).toThrow();
    expect(() => parseGuideJobs([{ ...guides[0], commit: 1 }])).toThrow();
  });
});

describe("the deployment's checks", () => {
  const commit = "c".repeat(40);
  const page = (meta: string, footer: string, robots = ""): string =>
    `<head><meta name="inkline-docs-commit" content="${meta}">${robots}</head><footer>built from <a href="https://github.com/viell-dev/slop-inkline/commit/${footer}">c</a></footer>`;
  const noindex = '<meta name="robots" content="noindex">';
  const guide = (path: string): GuideJob => ({
    name: path === "" ? "latest" : "next",
    path,
    branch: "main",
    commit,
    version: "",
    text: "Development",
  });

  it("accepts a page from its commit, indexed only at the root", () => {
    expect(pageProblems("/", page(commit, commit), guide(""))).toEqual([]);
    expect(
      pageProblems("/next/", page(commit, commit, noindex), guide("next/")),
    ).toEqual([]);
  });

  it("finds another commit in the head or the footer, and the wrong robots", () => {
    const other = "d".repeat(40);
    expect(pageProblems("/a", page(other, commit), guide(""))).toEqual([
      `/a is not from ${commit}`,
    ]);
    expect(pageProblems("/a", page(commit, other), guide(""))).toEqual([
      `/a's footer does not name ${commit}`,
    ]);
    expect(
      pageProblems("/a", page(commit, commit, noindex), guide("")),
    ).toEqual(["/a asks not to be indexed"]);
    expect(pageProblems("/a", page(commit, commit), guide("next/"))).toEqual([
      "/a does not ask not to be indexed",
    ]);
  });

  it("finds a page missing from the sitemap, and one that should not be there", () => {
    const xml =
      "<urlset><url><loc>https://x/</loc></url><url><loc>https://x/next/</loc></url></urlset>";
    expect(sitemapProblems(xml, ["https://x/", "https://x/install"])).toEqual([
      "the sitemap does not list https://x/install",
      "the sitemap lists https://x/next/, which it should not",
    ]);
  });

  it("reads a build's record, and refuses anything else", () => {
    expect(
      parseBuildRecord({ commit, path: "", pages: ["", "install"] }),
    ).toEqual({ commit, path: "", pages: ["", "install"] });
    expect(parseBuildRecord({ commit, path: "" })).toBeUndefined();
    expect(parseBuildRecord({ commit, path: "", pages: [1] })).toBeUndefined();
    expect(parseBuildRecord("x")).toBeUndefined();
  });
});

describe("publishedReleases", () => {
  const listed = (
    tag: string,
    published: string,
    extra: Record<string, unknown> = {},
  ): Record<string, unknown> => ({
    tag_name: tag,
    draft: false,
    prerelease: release(tag).prerelease,
    published_at: published,
    ...extra,
  });

  it("lists every page's releases newest first, without drafts", () => {
    expect(
      publishedReleases([
        [
          listed("1.1.0", "2026-11-20T10:00:00Z"),
          {
            tag_name: "1.2.0",
            draft: true,
            prerelease: false,
            published_at: null,
          },
          listed("0.9.5", "2026-11-15T21:00:00Z"),
        ],
        [listed("1.0.0", "2026-11-16T14:28:32Z")],
        [],
      ]),
    ).toEqual([
      { tag: "1.1.0", prerelease: true },
      { tag: "1.0.0", prerelease: false },
      { tag: "0.9.5", prerelease: true },
    ]);
  });

  it("keeps GitHub's flag, even where the version says otherwise", () => {
    // siteSource refuses a public version flagged by hand as a pre-release,
    // so the flag must come through as GitHub gives it.
    expect(
      publishedReleases([
        [listed("1.2.0", "2026-11-30T10:00:00Z", { prerelease: true })],
      ]),
    ).toEqual([{ tag: "1.2.0", prerelease: true }]);
  });

  it.each([
    ["a non-object", "1.0.0"],
    [
      "no prerelease flag",
      { ...listed("1.0.0", "2026-11-16T14:28:32Z"), prerelease: undefined },
    ],
    ["no tag", { ...listed("1.0.0", "2026-11-16T14:28:32Z"), tag_name: 100 }],
    [
      "an empty tag",
      { ...listed("1.0.0", "2026-11-16T14:28:32Z"), tag_name: "" },
    ],
    ["no time of publication", listed("1.0.0", "")],
    ["a time that is not one", listed("1.0.0", "yesterday")],
    [
      "a draft flag that is not a boolean",
      listed("1.0.0", "2026-11-16T14:28:32Z", { draft: "no" }),
    ],
  ] as const)("refuses a list with %s", (_case, entry) => {
    expect(() =>
      publishedReleases([[listed("1.1.0", "2026-11-20T10:00:00Z"), entry]]),
    ).toThrow(/the releases list contains/);
  });
});
