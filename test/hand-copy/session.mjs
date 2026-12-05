// Starts, uses, and stops a hand session from the host, on any system with
// Docker: a container that runs a sandboxed Obsidian with the built plugin
// under a virtual display, which hand.mjs and examples.mjs then drive.
//
//   node test/hand-copy/session.mjs start <name> --out <dir> [--examples <dir>]
//       [--image inkline-hand:base] [--screen 1600x1000x24] [--plugin <dir>]
//   node test/hand-copy/session.mjs env <name> [--out <file>]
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
import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";

const [command, name, ...rest] = process.argv.slice(2);
if (command === undefined || name === undefined) {
  console.error(
    "usage: node session.mjs start|env|geometry|hand|examples|run|stop <name> …",
  );
  process.exit(2);
}
const container = `inkline-hand-${name}`;
const here = import.meta.dirname;

// MSYS rewrites absolute container paths before Windows Node receives them.
// Only arguments bound for Docker exec need to be restored.
const gitRoot = (process.env.EXEPATH || process.env.MSYSTEM_PREFIX)
  ?.replaceAll("\\", "/")
  .replace(/\/$/, "")
  .replace(/\/(?:bin|mingw64|mingw32|ucrt64|clang64|usr)$/i, "");
function containerArg(arg) {
  if (process.platform !== "win32" || !process.env.MSYSTEM || !gitRoot)
    return arg;
  const normalized = arg.replaceAll("\\", "/");
  const prefix = /^(?:@|[^=/]+=)/.exec(normalized)?.[0] ?? "";
  if (
    normalized
      .slice(prefix.length)
      .toLowerCase()
      .startsWith(gitRoot.toLowerCase() + "/")
  )
    return prefix + normalized.slice(prefix.length + gitRoot.length);
  return arg;
}

const docker = (args, options = {}) => {
  const result = spawnSync("docker", args, { stdio: "inherit", ...options });
  if (result.error !== undefined) throw result.error;
  return result.status ?? 1;
};

const flag = (flagName, fallback) => {
  const at = rest.indexOf(`--${flagName}`);
  if (at === -1) return fallback;
  const value = rest[at + 1];
  if (!value || value.startsWith("--"))
    throw new Error(`--${flagName} requires a value`);
  return value;
};

if (command === "start") {
  const out = flag("out");
  if (out === undefined) throw new Error("start needs --out <dir>");
  const examples = flag("examples");
  const plugin = flag("plugin");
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
    ...(plugin === undefined
      ? []
      : [
          "--volume",
          `${path.resolve(plugin)}:/hand-plugin:ro`,
          "--env",
          "E2E_PLUGIN_DIR=/hand-plugin",
        ]),
    "--entrypoint",
    "sh",
    flag("image", "inkline-hand:base"),
    "/hc/session.sh",
  ];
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
    if (state.stdout?.trim() !== "true" || Date.now() > until) {
      console.error(
        `${container} did not get ready within 180 seconds or exited before Inkline loaded:`,
      );
      console.error(`${logs.stdout}${logs.stderr}`);
      status = 1;
      break;
    }
    await new Promise((resolve) => setTimeout(resolve, 750));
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

if (command === "env") {
  const output = (program, args) => {
    const result = spawnSync(program, args, {
      encoding: "utf8",
      maxBuffer: 8 * 1024 * 1024,
    });
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error(result.stderr.trim());
    if (result.stderr) process.stderr.write(result.stderr);
    return result.stdout.trim();
  };
  const state = JSON.parse(
    output("docker", ["inspect", "--format", "{{json .}}", container]),
  );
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
    image: { tag: state.Config.Image, id: state.Image },
    ...JSON.parse(
      output("docker", ["exec", container, "node", "/hc/environment.mjs"]),
    ),
  };
  const json = `${JSON.stringify(record, null, 2)}\n`;
  const out = flag("out");
  if (out !== undefined) writeFileSync(out, json);
  process.stdout.write(json);
  process.exit(0);
}

if (command === "geometry") {
  process.exit(
    docker(["exec", container, "node", "/hc/geometry.mjs", ...rest]),
  );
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
      ...flags.map(containerArg),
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
      ...args.map(containerArg),
    ]),
  );
}

if (command === "stop") {
  const status = docker(["rm", "--force", container], {
    stdio: ["ignore", "ignore", "inherit"],
  });
  if (status === 0) console.log("stopped %s", name);
  process.exit(status);
}

console.error(`unknown command ${command}`);
process.exit(2);
