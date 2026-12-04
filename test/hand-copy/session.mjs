// Starts, uses, and stops a hand session from the host, on any system with
// Docker: a container that runs a sandboxed Obsidian with the built plugin
// under a virtual display, which hand.mjs and examples.mjs then drive.
//
//   node test/hand-copy/session.mjs start <name> --out <dir> [--examples <dir>]
//       [--image inkline-hand:base] [--screen 1600x1000x24]
//   node test/hand-copy/session.mjs hand <name> <actions.json | ->
//   node test/hand-copy/session.mjs examples <name> <subfolder> <out name> [flags]
//   node test/hand-copy/session.mjs run <name> [--stdin] <command> [args...]
//   node test/hand-copy/session.mjs stop <name>
//
// `start` mounts this checkout's test/hand-copy at /hc, <out> at /out, and
// the examples, read-only, at /examples. `hand` passes a list of actions to
// hand.mjs, from a file or from standard input. `examples` prepares
// /examples/<subfolder> into /out/<out name>. `run` runs any command in the
// container, in /hc. The container is named inkline-hand-<name>.
//
// Build the image first, from the repository's root:
//   docker build --file test/e2e/Dockerfile --tag inkline-hand:base .

import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";

const [command, name, ...rest] = process.argv.slice(2);
if (command === undefined || name === undefined) {
  console.error(
    "usage: node session.mjs start|hand|examples|run|stop <name> …",
  );
  process.exit(2);
}
const container = `inkline-hand-${name}`;
const here = import.meta.dirname;

const docker = (args, options = {}) => {
  const result = spawnSync("docker", args, { stdio: "inherit", ...options });
  if (result.error !== undefined) throw result.error;
  return result.status ?? 1;
};

const flag = (flagName, fallback) => {
  const at = rest.indexOf(`--${flagName}`);
  return at === -1 ? fallback : rest[at + 1];
};

if (command === "start") {
  const out = flag("out");
  if (out === undefined) throw new Error("start needs --out <dir>");
  const examples = flag("examples");
  const outDir = path.resolve(out);
  mkdirSync(outDir, { recursive: true });
  const args = [
    "run",
    "--detach",
    "--name",
    container,
    "--init",
    "--shm-size=1g",
    "--env",
    `HAND_SCREEN=${flag("screen", "1600x1000x24")}`,
    "--volume",
    `${process.env.INKLINE_OBSIDIAN_CACHE_VOLUME ?? "inkline-obsidian-cache"}:/cache`,
    "--volume",
    `${outDir}:/out`,
    "--volume",
    `${here}:/hc:ro`,
    ...(examples === undefined
      ? []
      : ["--volume", `${path.resolve(examples)}:/examples:ro`]),
    "--entrypoint",
    "sh",
    flag("image", "inkline-hand:base"),
    "/hc/session.sh",
  ];
  let status = docker(args, { stdio: ["ignore", "ignore", "inherit"] });
  if (status !== 0) process.exit(status);
  // The session says when Obsidian's window is there.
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
      console.error(`${container} did not get ready:`);
      console.error(`${logs.stdout}${logs.stderr}`);
      status = 1;
      break;
    }
    spawnSync("docker", ["exec", container, "sleep", "1"]);
  }
  if (status === 0) console.log(`${container} is ready; /out is ${outDir}`);
  process.exit(status);
}

if (command === "hand") {
  const source = rest[0];
  if (source === undefined) throw new Error("hand needs a file or -");
  const input = source === "-" ? readFileSync(0) : readFileSync(source);
  process.exit(
    docker(["exec", "--interactive", container, "node", "/hc/hand.mjs", "-"], {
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
  process.exit(
    docker([
      "exec",
      container,
      "node",
      "/hc/examples.mjs",
      folder === "." ? "/examples" : `/examples/${folder}`,
      `/out/${outName}`,
      ...flags,
    ]),
  );
}

if (command === "run") {
  const interactive = rest[0] === "--stdin";
  const args = interactive ? rest.slice(1) : rest;
  if (args.length === 0) throw new Error("run needs a command");
  process.exit(
    docker([
      "exec",
      ...(interactive ? ["--interactive"] : []),
      "--workdir",
      "/hc",
      container,
      ...args,
    ]),
  );
}

if (command === "stop") {
  process.exit(docker(["rm", "--force", container]));
}

console.error(`unknown command ${command}`);
process.exit(2);
