import { describe, expect, it } from "vitest";
import {
  containerArg,
  examplesArgs,
  geometryArgs,
  gitRoot,
  handArgs,
  inspectedImage,
  runArgs,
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
