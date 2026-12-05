import { describe, expect, it } from "vitest";
import {
  clockLine,
  containerArg,
  examplesArgs,
  geometryArgs,
  gitRoot,
  handArgs,
  inspectedImage,
  ownArgs,
  recordArgs,
  runArgs,
  sessionStart,
  startArgs,
  type Shell,
} from "../../hand-copy/support/session.ts";

/** Git Bash on Windows, as Git for Windows sets it up. */
const gitBash: Shell = {
  platform: "win32",
  env: {
    MSYSTEM: "MINGW64",
    EXEPATH: String.raw`C:\Program Files\Git\bin`,
  },
};

describe("gitRoot", () => {
  it("is Git's folder, from EXEPATH or else MSYSTEM_PREFIX", () => {
    expect(gitRoot(gitBash)).toBe("C:/Program Files/Git");
    expect(
      gitRoot({
        platform: "win32",
        env: { EXEPATH: "", MSYSTEM_PREFIX: "C:/Git/mingw64/" },
      }),
    ).toBe("C:/Git");
    expect(gitRoot({ platform: "linux", env: {} })).toBeUndefined();
  });
});

describe("containerArg", () => {
  it("gives back a container path that Git Bash rewrote", () => {
    expect(containerArg("C:/Program Files/Git/out/a.png", gitBash)).toBe(
      "/out/a.png",
    );
    expect(
      containerArg(String.raw`C:\Program Files\Git\out\a.png`, gitBash),
    ).toBe("/out/a.png");
    expect(containerArg("c:/program files/git/hc/x.ts", gitBash)).toBe(
      "/hc/x.ts",
    );
  });

  it("restores a path after @ or after name=", () => {
    expect(containerArg("@C:/Program Files/Git/out/a.json", gitBash)).toBe(
      "@/out/a.json",
    );
    expect(
      containerArg("mark=C:/Program Files/Git/out/mark.png", gitBash),
    ).toBe("mark=/out/mark.png");
  });

  it("leaves other arguments, and every argument outside Git Bash", () => {
    for (const arg of [
      "measure.ts",
      "--box",
      "4,8,20,48",
      "C:/Program Files/Gitx/a",
    ])
      expect(containerArg(arg, gitBash)).toBe(arg);
    const rewritten = "C:/Program Files/Git/out/a.png";
    expect(
      // PowerShell on Windows: no MSYSTEM, so nothing was rewritten.
      containerArg(rewritten, {
        platform: "win32",
        env: { EXEPATH: String.raw`C:\Program Files\Git\bin` },
      }),
    ).toBe(rewritten);
    expect(containerArg(rewritten, { ...gitBash, platform: "linux" })).toBe(
      rewritten,
    );
  });
});

describe("startArgs", () => {
  const options = {
    container: "inkline-hand-demo",
    out: "/home/me/out",
    screen: "1600x1000x24",
    image: "inkline-hand:base",
    tools: "/home/me/inkline/test/hand-copy",
    cacheVolume: "inkline-obsidian-cache",
  };

  it("mounts the output, the tools, and the cache, and runs session.sh", () => {
    expect(startArgs(options)).toEqual([
      "run",
      "--detach",
      "--name",
      "inkline-hand-demo",
      "--init",
      "--shm-size=1g",
      "--env",
      "HAND_SCREEN=1600x1000x24",
      "--volume",
      "inkline-obsidian-cache:/cache",
      "--volume",
      "/home/me/out:/out",
      "--volume",
      "/home/me/inkline/test/hand-copy:/hc:ro",
      "--entrypoint",
      "sh",
      "inkline-hand:base",
      "/hc/session.sh",
    ]);
  });

  it("mounts examples and a plugin read-only when given", () => {
    const args = startArgs({
      ...options,
      examples: "/home/me/examples",
      plugin: "/home/me/plugin",
    });
    expect(args.slice(14, 22)).toEqual([
      "--volume",
      "/home/me/examples:/examples:ro",
      "--volume",
      "/home/me/plugin:/hand-plugin:ro",
      "--env",
      "E2E_PLUGIN_DIR=/hand-plugin",
      "--entrypoint",
      "sh",
    ]);
  });
});

describe("the commands run in the session", () => {
  it("runs the tools' TypeScript in the container", () => {
    expect(handArgs("c")).toEqual([
      "exec",
      "--interactive",
      "c",
      "node",
      "/hc/hand.ts",
      "-",
    ]);
    expect(geometryArgs("c", ["--table"])).toEqual([
      "exec",
      "c",
      "node",
      "/hc/geometry.ts",
      "--table",
    ]);
  });

  it("prepares examples from a subfolder, or all of them for .", () => {
    expect(
      examplesArgs("c", "runes", "prep", ["--box", "240"], gitBash),
    ).toEqual([
      "exec",
      "c",
      "node",
      "/hc/examples.ts",
      "/examples/runes",
      "/out/prep",
      "--box",
      "240",
    ]);
    expect(
      examplesArgs(
        "c",
        ".",
        "prep",
        ["C:/Program Files/Git/out/x"],
        gitBash,
      ).slice(4),
    ).toEqual(["/examples", "/out/prep", "/out/x"]);
  });

  it("runs a command in /hc, with standard input when asked", () => {
    expect(
      runArgs(
        "c",
        ["node", "measure.ts", "C:/Program Files/Git/out/a.png"],
        gitBash,
      ),
    ).toEqual([
      "exec",
      "--workdir",
      "/hc",
      "c",
      "node",
      "measure.ts",
      "/out/a.png",
    ]);
    expect(runArgs("c", ["--stdin", "cat"], gitBash)).toEqual([
      "exec",
      "--interactive",
      "--workdir",
      "/hc",
      "c",
      "cat",
    ]);
    expect(() => runArgs("c", ["--stdin"], gitBash)).toThrow(
      "run needs a command",
    );
  });
});

describe("ownArgs", () => {
  it("leaves the flags of a command that run passes on to that command", () => {
    expect(ownArgs(["run", "c", "node", "measure.ts", "--help"])).toEqual([
      "run",
      "c",
    ]);
    expect(ownArgs(["run", "c", "--stdin", "cat", "-h"])).toEqual([
      "run",
      "c",
      "--stdin",
    ]);
  });

  it("keeps a flag where the command would begin, and every other call", () => {
    expect(ownArgs(["run", "c", "--help"])).toEqual(["run", "c", "--help"]);
    expect(ownArgs(["run"])).toEqual(["run"]);
    expect(ownArgs(["examples", "c", ".", "sheets", "--help"])).toEqual([
      "examples",
      "c",
      ".",
      "sheets",
      "--help",
    ]);
  });
});

describe("inspectedImage", () => {
  it("reads the image's tag and id", () => {
    expect(
      inspectedImage(
        JSON.stringify({
          Image: "sha256:1",
          Config: { Image: "inkline-hand:base" },
        }),
      ),
    ).toEqual({ tag: "inkline-hand:base", id: "sha256:1" });
  });

  it("refuses a record without them", () => {
    expect(() => inspectedImage("{}")).toThrow(
      "docker inspect gave no image for the session",
    );
  });
});

describe("clock", () => {
  const start = new Date("2026-12-05T04:01:23.797Z");
  const after = (minutes: number, seconds = 0) =>
    new Date(start.getTime() + (minutes * 60 + seconds) * 1000);

  it("reads the record that start wrote, in the session", () => {
    expect(recordArgs("inkline-hand-copy")).toEqual([
      "exec",
      "inkline-hand-copy",
      "cat",
      "/out/session.json",
    ]);
    expect(
      sessionStart('{"startedAt":"2026-12-05T04:01:23.797Z","name":"copy"}'),
    ).toEqual(start);
  });

  it("refuses a record that does not say when the session started", () => {
    const message = "session.json does not say when the session started";
    expect(() => sessionStart("{}")).toThrow(message);
    expect(() => sessionStart('{"startedAt":5}')).toThrow(message);
    expect(() => sessionStart('{"startedAt":"soon"}')).toThrow(message);
    expect(() => sessionStart("null")).toThrow(message);
  });

  it("gives the whole minutes used and those left of the hour", () => {
    expect(clockLine(start, after(8, 38))).toBe(
      "8 min since the session came up at 2026-12-05T04:01:23.797Z; 52 min of the hour left",
    );
    expect(clockLine(start, start)).toContain("0 min since");
    expect(clockLine(start, after(59, 59))).toContain("1 min of the hour left");
  });

  it("says how long ago the hour ended", () => {
    expect(clockLine(start, after(60))).toContain(
      "60 min since the session came up",
    );
    expect(clockLine(start, after(60))).toContain("the hour ended 0 min ago");
    expect(clockLine(start, after(64, 30))).toContain(
      "the hour ended 4 min ago",
    );
  });

  it("counts nothing for a clock that is behind the session's", () => {
    expect(clockLine(start, after(-3))).toContain("0 min since");
  });
});
