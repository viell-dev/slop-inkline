// The documentation site's shared module: what the Pages workflow tells a
// build of the guide about itself, and the list of versions the version menu
// reads, as docs/versions.md describes.

import { describe, expect, it } from "vitest";
import {
  fallbackGuides,
  guideBuild,
  guideLabel,
  guideNotice,
  pageAddresses,
  parseGuideList,
} from "../../docs/.vitepress/theme/guides.ts";

describe("guideBuild", () => {
  it("is the development version at the root, on main, without settings", () => {
    const build = guideBuild({});
    expect(build).toEqual({ path: "", version: undefined, branch: "main" });
    expect(guideLabel(build)).toBe("Development");
    expect(guideNotice(build)).toBeUndefined();
  });

  it("puts the latest release at the root, without a banner", () => {
    const build = guideBuild({
      DOCS_PATH: "",
      DOCS_VERSION: "1.2.0",
      DOCS_BRANCH: "release/1.2",
    });
    expect(build).toEqual({
      path: "",
      version: "1.2.0",
      branch: "release/1.2",
    });
    expect(guideLabel(build)).toBe("1.2.0");
    expect(guideNotice(build)).toBeUndefined();
  });

  it("gives main's guide at next/ the development version's banner", () => {
    // The workflow passes an empty DOCS_VERSION for main.
    const build = guideBuild({ DOCS_PATH: "next/", DOCS_VERSION: "" });
    expect(guideLabel(build)).toBe("Development");
    expect(guideNotice(build)?.title).toBe("Development version.");
  });

  it("gives an earlier series its release's banner", () => {
    const build = guideBuild({
      DOCS_PATH: "1.2/",
      DOCS_VERSION: "1.2.1",
      DOCS_BRANCH: "release/1.2",
    });
    expect(guideLabel(build)).toBe("1.2.1");
    expect(guideNotice(build)).toEqual({
      title: "Inkline 1.2.1.",
      detail: "This guide describes an earlier release.",
    });
  });

  it.each([
    ["a path without its slash", { DOCS_PATH: "next" }],
    ["a path with a v", { DOCS_PATH: "v1.2/", DOCS_VERSION: "1.2.0" }],
    ["a patch in the path", { DOCS_PATH: "1.2.0/", DOCS_VERSION: "1.2.0" }],
    ["a release at next/", { DOCS_PATH: "next/", DOCS_VERSION: "1.3.0" }],
    ["an earlier series with no release", { DOCS_PATH: "1.2/" }],
    ["an empty branch", { DOCS_BRANCH: "" }],
  ])("refuses %s", (_case, env) => {
    expect(() => guideBuild(env)).toThrow();
  });
});

describe("the version menu's list", () => {
  it("reads the list, ignoring fields it does not know", () => {
    expect(
      parseGuideList({
        versions: [
          { path: "", text: "1.4.0 (latest)", released: "2027-01-01" },
          { path: "next/", text: "Development" },
          { path: "1.2/", text: "1.2.1" },
        ],
        generated: "later",
      }),
    ).toEqual([
      { path: "", text: "1.4.0 (latest)" },
      { path: "next/", text: "Development" },
      { path: "1.2/", text: "1.2.1" },
    ]);
  });

  it.each([
    ["no list", {}],
    ["an empty list", { versions: [] }],
    [
      "a path that is not a version's",
      { versions: [{ path: "x/", text: "x" }] },
    ],
    ["an entry without text", { versions: [{ path: "", text: "" }] }],
    ["not an object", "[]"],
  ])("refuses %s", (_case, json) => {
    expect(parseGuideList(json)).toBeUndefined();
  });

  it("falls back on the latest release and the development version, and the build's own", () => {
    expect(fallbackGuides(guideBuild({ DOCS_PATH: "next/" }))).toEqual([
      { path: "", text: "Latest release" },
      { path: "next/", text: "Development" },
    ]);
    expect(
      fallbackGuides(guideBuild({ DOCS_PATH: "1.2/", DOCS_VERSION: "1.2.1" })),
    ).toEqual([
      { path: "", text: "Latest release" },
      { path: "next/", text: "Development" },
      { path: "1.2/", text: "1.2.1" },
    ]);
  });
});

describe("pageAddresses", () => {
  it("gives each page's address as the sitemap does, with clean URLs", () => {
    expect(
      pageAddresses(["install.md", "index.md", "guide/index.md", "old.md"], {
        "old.md": "new.md",
      }),
    ).toEqual(["", "guide/", "install", "new"]);
  });
});
