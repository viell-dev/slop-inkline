// Starts, uses, and stops a hand session from the host, on any system with
// Docker: a container that runs a sandboxed Obsidian with the built plugin
// under a virtual display, which hand.ts and examples.ts then drive.
//
// `start` mounts this checkout's test/hand-copy at /hc, <out> at /out, and
// the examples, read-only, at /examples. `clock` prints the minutes since the
// session came up and those left of an hour. `hand` passes a list of actions to
// hand.ts, from a file or from standard input. `examples` prepares
// /examples/<subfolder> into /out/<out name>. `run` runs any command in the
// container, in /hc. The container is named inkline-hand-<name>.
//
// Build the image first, from the repository's root:
//   docker build --file test/e2e/Dockerfile --tag inkline-hand:base .

import { spawnSync, type SpawnSyncOptions } from "node:child_process";
import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { setTimeout as pause } from "node:timers/promises";
import { parseArgs } from "node:util";
import { exampleFlags } from "./support/examples.ts";
import { showHelp } from "./support/help.ts";
import {
  clockLine,
  containerName,
  environmentArgs,
  examplesArgs,
  geometryArgs,
  handArgs,
  inspectedImage,
  listingArgs,
  missingFiles,
  ownArgs,
  recordArgs,
  runArgs,
  sessionStart,
  startArgs,
  stopRefusal,
  type Shell,
} from "./support/session.ts";

const usage = `usage: node test/hand-copy/session.ts start <name> --out <dir> [--examples <dir>] [--image <tag>] [--screen <width>x<height>x<depth>] [--plugin <dir>]
       node test/hand-copy/session.ts clock <name>
       node test/hand-copy/session.ts env <name> [--out <file>]
       node test/hand-copy/session.ts geometry <name> [--table]
       node test/hand-copy/session.ts hand <name> (<file.json> | -)
       node test/hand-copy/session.ts examples <name> <subfolder> <out name> ${exampleFlags}
       node test/hand-copy/session.ts run <name> [--stdin] <command> [args...]
       node test/hand-copy/session.ts stop <name> [--unfinished]`;
await showHelp(usage, ownArgs(process.argv.slice(2)));

const [command, name, ...rest] = process.argv.slice(2);
if (command === undefined || name === undefined) {
  console.error(usage);
  process.exit(2);
}
const container = containerName(name);
const here = import.meta.dirname;
const shell: Shell = { platform: process.platform, env: process.env };

const docker = (args: string[], options: SpawnSyncOptions = {}) => {
  const result = spawnSync("docker", args, { stdio: "inherit", ...options });
  if (result.error !== undefined) throw result.error;
  return result.status ?? 1;
};

/** A program's standard output, trimmed, or its error. */
const output = (program: string, args: string[]) => {
  const result = spawnSync(program, args, {
    encoding: "utf8",
    maxBuffer: 8 * 1024 * 1024,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(result.stderr.trim());
  if (result.stderr) process.stderr.write(result.stderr);
  return result.stdout.trim();
};

if (command === "start") {
  const { values } = parseArgs({
    args: rest,
    options: {
      out: { type: "string" },
      examples: { type: "string" },
      plugin: { type: "string" },
      screen: { type: "string", default: "1600x1000x24" },
      image: { type: "string", default: "inkline-hand:base" },
    },
  });
  const { out, examples, plugin } = values;
  if (out === undefined) throw new Error("start needs --out <dir>");
  if (plugin !== undefined) {
    for (const file of ["main.js", "manifest.json", "styles.css"]) {
      if (
        !statSync(path.join(plugin, file), { throwIfNoEntry: false })?.isFile()
      )
        throw new Error(`--plugin requires ${file} in ${plugin}`);
    }
  }
  const outDir = path.resolve(out);
  mkdirSync(outDir, { recursive: true });
  const args = startArgs({
    container,
    out: outDir,
    examples: examples === undefined ? undefined : path.resolve(examples),
    plugin: plugin === undefined ? undefined : path.resolve(plugin),
    screen: values.screen,
    image: values.image,
    tools: here,
    cacheVolume:
      process.env.INKLINE_OBSIDIAN_CACHE_VOLUME ?? "inkline-obsidian-cache",
  });
  let status = docker(args, { stdio: ["ignore", "ignore", "inherit"] });
  if (status !== 0) process.exit(status);
  // The entrypoint reports readiness only after Inkline has loaded.
  const until = Date.now() + 180_000;
  for (;;) {
    const logs = spawnSync("docker", ["logs", container], { encoding: "utf8" });
    if (`${logs.stdout}${logs.stderr}`.includes("hand session ready")) break;
    const state = spawnSync(
      "docker",
      ["inspect", "--format", "{{.State.Running}}", container],
      { encoding: "utf8" },
    );
    if (state.stdout.trim() !== "true" || Date.now() > until) {
      console.error(
        `${container} did not get ready within 180 seconds or exited before Inkline loaded:`,
      );
      console.error(`${logs.stdout}${logs.stderr}`);
      status = 1;
      break;
    }
    await pause(750);
  }
  if (status === 0) {
    const inspected = spawnSync(
      "docker",
      ["inspect", "--format", "{{.Image}}", container],
      { encoding: "utf8" },
    );
    if (inspected.error) throw inspected.error;
    if (inspected.status !== 0 || !inspected.stdout.trim())
      throw new Error(
        inspected.stderr.trim() || "Could not read the session image ID",
      );
    const record = {
      startedAt: new Date().toISOString(),
      name,
      imageId: inspected.stdout.trim(),
    };
    writeFileSync(
      path.join(outDir, "session.json"),
      JSON.stringify(record, null, 2) + "\n",
    );
    console.log(
      `${container} is ready at ${record.startedAt}; /out is ${outDir}`,
    );
  }
  process.exit(status);
}

if (command === "clock") {
  const start = sessionStart(output("docker", recordArgs(container)));
  console.log(clockLine(start, new Date()));
  const missing = missingFiles(output("docker", listingArgs(container)));
  if (missing.length > 0) console.log(`Not in /out yet: ${missing.join(", ")}`);
  process.exit(0);
}

if (command === "env") {
  const { values } = parseArgs({
    args: rest,
    options: { out: { type: "string" } },
  });
  const inside: unknown = JSON.parse(
    output("docker", environmentArgs(container)),
  );
  if (typeof inside !== "object" || inside === null || Array.isArray(inside))
    throw new Error("environment.ts gave no record");
  const record = {
    tools: {
      commit: output("git", ["-C", here, "rev-parse", "HEAD"]),
      dirty:
        output("git", [
          "-C",
          here,
          "status",
          "--porcelain",
          "--untracked-files=all",
        ]) !== "",
    },
    image: inspectedImage(
      output("docker", ["inspect", "--format", "{{json .}}", container]),
    ),
    ...inside,
  };
  const json = `${JSON.stringify(record, null, 2)}\n`;
  if (values.out !== undefined) writeFileSync(values.out, json);
  process.stdout.write(json);
  process.exit(0);
}

if (command === "geometry") process.exit(docker(geometryArgs(container, rest)));

if (command === "hand") {
  const source = rest[0];
  if (source === undefined) throw new Error("hand needs a file or -");
  const input = source === "-" ? readFileSync(0) : readFileSync(source);
  process.exit(
    docker(handArgs(container), {
      input,
      stdio: ["pipe", "inherit", "inherit"],
    }),
  );
}

if (command === "examples") {
  const [folder, outName, ...flags] = rest;
  if (folder === undefined || outName === undefined) {
    throw new Error("examples needs a subfolder and a name for its output");
  }
  process.exit(docker(examplesArgs(container, folder, outName, flags, shell)));
}

if (command === "run") process.exit(docker(runArgs(container, rest, shell)));

if (command === "stop") {
  const { values } = parseArgs({
    args: rest,
    options: { unfinished: { type: "boolean", default: false } },
  });
  if (!values.unfinished) {
    let refusal: string | null = null;
    try {
      refusal = stopRefusal(
        sessionStart(output("docker", recordArgs(container))),
        new Date(),
        output("docker", listingArgs(container)),
      );
    } catch {
      // A session that cannot be asked, as one that never came up, just goes.
    }
    if (refusal !== null) {
      console.error(refusal);
      process.exit(1);
    }
  }
  const status = docker(["rm", "--force", container], {
    stdio: ["ignore", "ignore", "inherit"],
  });
  if (status === 0) console.log("stopped %s", name);
  process.exit(status);
}

console.error(`unknown command ${command}`);
process.exit(2);
