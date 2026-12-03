// Runs the rollback that RELEASING.md gives, command by command as it stands
// there, in a synthetic repository, and puts each state through the checks CI
// runs. The guide's commands are the ones that run, so it cannot drift from
// this: a rollback that CI refuses would leave main offering a release that
// does not exist, with nothing able to merge.

import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  isRecord,
  metadataProblems,
  releasedVersionsProblems,
  releaseProblems,
  syncMetadata,
  type Metadata,
} from "../../scripts/lib/release.ts";
import { versionOrderProblems } from "../../scripts/lib/version.ts";

const heading = "### If a public release cannot be published";

/** The commands of each `sh` block in the guide's section on the rollback. */
function guideCommands(): string[][] {
  const guide = readFileSync("RELEASING.md", "utf8").replaceAll("\r\n", "\n");
  const start = guide.indexOf(`${heading}\n`);
  expect(start, heading).toBeGreaterThanOrEqual(0);
  const body = guide.slice(start + heading.length);
  const section = body.slice(0, body.search(/^#{2,3} /m));
  return [...section.matchAll(/^```sh\n([\s\S]*?)^```$/gm)].map((match) =>
    (match[1] ?? "").split("\n").filter((line) => line.trim() !== ""),
  );
}

let directory: string;

function git(...args: readonly string[]): string {
  return gitIn(directory, ...args);
}

/**
 * Runs Git in the repository at `cwd`, and in no other. Git's own variables
 * are left out of its environment, as one such as `GIT_DIR` chooses the
 * repository ahead of `cwd`, and Git sets them for commands it runs itself:
 * under `git rebase --exec` in a linked worktree, these commands reinitialised
 * the checkout's own repository, committed there, and tagged it (#521).
 */
function gitIn(cwd: string, ...args: readonly string[]): string {
  const own = Object.entries(process.env).filter(
    ([name]) => !name.toUpperCase().startsWith("GIT_"),
  );
  return execFileSync("git", args, {
    cwd,
    encoding: "utf8",
    stdio: "pipe",
    env: {
      ...Object.fromEntries(own),
      GIT_AUTHOR_NAME: "Synthetic",
      GIT_AUTHOR_EMAIL: "synthetic@example.invalid",
      GIT_COMMITTER_NAME: "Synthetic",
      GIT_COMMITTER_EMAIL: "synthetic@example.invalid",
      // Nothing of the machine's own Git settings, and no editor for messages.
      GIT_CONFIG_GLOBAL: join(directory, "no-such-config"),
      GIT_CONFIG_NOSYSTEM: "1",
      GIT_EDITOR: "true",
    },
  }).trim();
}

/** Runs a line of the guide, with its placeholders filled in. */
function runLine(line: string, values: Record<string, string>): void {
  const [command, ...args] = line
    .replace(/<[a-z-]+>/g, (name) => {
      const value = values[name];
      if (value === undefined) throw new Error(`no value for ${name}`);
      return value;
    })
    .split(/\s+/);
  expect(command, line).toBe("git");
  git(...args);
}

function read(name: string): unknown {
  return JSON.parse(readFileSync(join(directory, name), "utf8"));
}

function metadata(): Metadata {
  return {
    packageJson: read("package.json"),
    manifest: read("manifest.json"),
    versions: read("versions.json"),
  };
}

const changelog = (): string =>
  readFileSync(join(directory, "CHANGELOG.md"), "utf8");

/** What the repository's test of versions.json against the changelog finds. */
function changelogProblems(): string[] {
  const versions = read("versions.json");
  if (!isRecord(versions)) throw new Error("versions.json is not an object");
  return releasedVersionsProblems(changelog(), versions);
}

function writeJson(name: string, value: unknown): void {
  writeFileSync(join(directory, name), `${JSON.stringify(value, null, 2)}\n`);
}

function setPackageVersion(version: string): void {
  writeJson("package.json", { name: "inkline", version });
  writeJson("package-lock.json", {
    name: "inkline",
    version,
    packages: { "": { name: "inkline", version } },
  });
}

/** Merges `branch` into main as a pull request does, and gives the merge. */
function mergeToMain(branch: string): string {
  git("switch", "main");
  git("merge", "--no-ff", "--no-edit", branch);
  git("update-ref", "refs/remotes/origin/main", "main");
  return git("rev-parse", "HEAD");
}

/** Prepares `version` as the guide's steps do, and merges it. */
function mergePreparation(version: string): string {
  git("switch", "--create", `prepare-${version}`);
  setPackageVersion(version);
  const manifest = read("manifest.json") as Record<string, unknown>;
  const versions = read("versions.json") as Record<string, unknown>;
  const synced = syncMetadata(version, manifest, versions);
  writeJson("manifest.json", synced.manifest);
  writeJson("versions.json", synced.versions);
  writeFileSync(
    join(directory, "CHANGELOG.md"),
    changelog().replace(
      "## Unreleased\n",
      `## Unreleased\n\n## ${version} - 2026-11-06\n\n- Synthetic notes.\n`,
    ),
  );
  git("add", "--all");
  git("commit", "--message", `Prepare ${version}`);
  return mergeToMain(`prepare-${version}`);
}

beforeEach(() => {
  directory = mkdtempSync(join(tmpdir(), "inkline-rollback-"));
});

afterEach(() => {
  vi.unstubAllEnvs();
  rmSync(directory, { recursive: true, force: true });
});

describe("the synthetic repository", () => {
  let decoy: string;

  beforeEach(() => {
    decoy = mkdtempSync(join(tmpdir(), "inkline-rollback-decoy-"));
    gitIn(decoy, "init", "--initial-branch=main");
    gitIn(decoy, "commit", "--allow-empty", "--message", "The decoy");
  });

  afterEach(() => {
    rmSync(decoy, { recursive: true, force: true });
  });

  // As `git rebase --exec` sets it in a linked worktree: `GIT_DIR` alone, with
  // no `GIT_WORK_TREE`.
  it("is the only one Git works on, whatever GIT_DIR names", () => {
    const head = gitIn(decoy, "rev-parse", "HEAD");
    vi.stubEnv("GIT_DIR", join(decoy, ".git"));
    git("init", "--initial-branch=main");
    writeFileSync(join(directory, "synthetic.txt"), "Synthetic.\n");
    git("add", "--all");
    git("commit", "--message", "The synthetic commit");
    git("tag", "1.0.0");
    vi.unstubAllEnvs();

    expect(git("log", "--format=%s")).toBe("The synthetic commit");
    expect(git("tag", "--list")).toBe("1.0.0");
    expect(gitIn(decoy, "rev-parse", "HEAD")).toBe(head);
    expect(gitIn(decoy, "tag", "--list")).toBe("");
    expect(gitIn(decoy, "ls-files")).toBe("");
    expect(gitIn(decoy, "rev-parse", "--is-bare-repository")).toBe("false");
  });
});

describe.each([
  {
    name: "a later public release, from a line of pre-releases",
    built: "1.1.3",
    offered: "1.0.0",
    versions: { "1.0.0": "1.13.4" },
    release: "1.2.0",
  },
  {
    name: "a patch of the last public release",
    built: "1.2.0",
    offered: "1.2.0",
    versions: { "1.0.0": "1.13.4", "1.2.0": "1.13.4" },
    release: "1.2.1",
  },
])("the rollback of $name", ({ built, offered, versions, release }) => {
  beforeEach(() => {
    git("init", "--initial-branch=main");
    setPackageVersion(built);
    writeJson("manifest.json", {
      id: "inkline",
      version: offered,
      minAppVersion: "1.13.4",
    });
    writeJson("versions.json", versions);
    // The release built, and every earlier public release the map lists.
    const earlier = Object.keys(versions)
      .filter((version) => version !== built)
      .map((version) => `## ${version} - 2026-10-01\n\n- Published.\n\n`)
      .join("");
    writeFileSync(
      join(directory, "CHANGELOG.md"),
      `# Changelog\n\n## Unreleased\n\n## ${built} - 2026-11-01\n\n- Published.\n\n${earlier}`,
    );
    git("add", "--all");
    git("commit", "--message", "The state before the release");
    git("tag", built);
    git("update-ref", "refs/remotes/origin/main", "main");
  });

  // It runs Git dozens of times, which takes 5 to 8 seconds alone on Windows,
  // and up to 26.9 seconds in a whole run with the machine's CPU at 100%
  // (#402). It promises nothing about speed.
  it("passes CI's checks at each step, and touches no published version", () => {
    const blocks = guideCommands();
    expect(blocks).toHaveLength(2);
    const [rollback = [], resume = []] = blocks;
    const before = metadata();
    const notes = changelog();
    expect(metadataProblems(before)).toEqual([]);
    expect(changelogProblems()).toEqual([]);

    // The release merges, and main offers a version with no release.
    const merge = mergePreparation(release);
    expect(releaseProblems(metadata(), changelog(), release)).toEqual([]);
    expect(changelogProblems()).toEqual([]);
    expect(metadata().manifest).toMatchObject({ version: release });

    // Reverting the manifest and the map alone fails CI, as the guide says.
    git("restore", `--source=${merge}^1`, "manifest.json", "versions.json");
    expect(metadataProblems(metadata())).not.toEqual([]);
    git("restore", "manifest.json", "versions.json");

    // The guide's rollback, merged as a pull request is.
    for (const line of rollback) {
      runLine(line, { "<version>": release, "<merge-commit>": merge });
    }
    const revert = git("rev-parse", "HEAD");
    expect(metadataProblems(metadata())).toEqual([]);
    expect(changelogProblems()).toEqual([]);
    expect(metadata()).toEqual(before);
    expect(read("package-lock.json")).toMatchObject({ version: built });
    expect(changelog()).toBe(notes);
    expect(releaseProblems(metadata(), changelog(), built)).toEqual([]);
    mergeToMain(`revert-${release}`);
    expect(metadata()).toEqual(before);

    // The guide's way back, which restores the preparation whole.
    for (const line of resume) {
      runLine(line, { "<version>": release, "<revert-commit>": revert });
    }
    expect(git("rev-parse", "--abbrev-ref", "HEAD")).toBe(
      `prepare-${release}-again`,
    );
    expect(releaseProblems(metadata(), changelog(), release)).toEqual([]);
    expect(changelogProblems()).toEqual([]);
    expect(read("package-lock.json")).toMatchObject({ version: release });
    expect(versionOrderProblems(release, [offered, built])).toEqual([]);

    // Nothing published moved: the only tag still names the same commit.
    expect(git("tag", "--list")).toBe(built);
    expect(git("rev-parse", `${built}^{commit}`)).toBe(
      git("rev-parse", `${merge}^1`),
    );
  }, 60_000);
});
