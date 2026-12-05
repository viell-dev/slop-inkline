// What session.ts asks Docker to do: the arguments of each command, and the
// container paths that Git Bash rewrites on the way.

/** The parts of the process that decide how a path reaches Docker. */
export interface Shell {
  platform: NodeJS.Platform;
  env: Partial<Record<string, string>>;
}

/** Git for Windows' root, from Git Bash's environment, with forward slashes. */
export function gitRoot({ env }: Shell): string | undefined {
  // The first that is set and not empty.
  return [env.EXEPATH, env.MSYSTEM_PREFIX]
    .find(Boolean)
    ?.replaceAll("\\", "/")
    .replace(/\/$/, "")
    .replace(/\/(?:bin|mingw64|mingw32|ucrt64|clang64|usr)$/i, "");
}

/**
 * Gives back a container path that Git Bash rewrote. MSYS rewrites absolute
 * container paths, such as /out/a.png into C:/Program Files/Git/out/a.png,
 * before Windows Node receives them; only arguments bound for Docker exec
 * need to be restored. A path after `@` or after `name=` is restored too.
 */
export function containerArg(arg: string, shell: Shell): string {
  const root = gitRoot(shell);
  if (shell.platform !== "win32" || !shell.env.MSYSTEM || !root) return arg;
  const normalized = arg.replaceAll("\\", "/");
  const prefix = /^(?:@|[^=/]+=)/.exec(normalized)?.[0] ?? "";
  if (
    normalized
      .slice(prefix.length)
      .toLowerCase()
      .startsWith(root.toLowerCase() + "/")
  )
    return prefix + normalized.slice(prefix.length + root.length);
  return arg;
}

/** The container's name for a session's name. */
export function containerName(name: string): string {
  return `inkline-hand-${name}`;
}

/** What `start` mounts and sets, with its paths resolved. */
export interface StartOptions {
  container: string;
  /** The host folder mounted at /out. */
  out: string;
  /** The host folder of examples, mounted read-only at /examples. */
  examples?: string | undefined;
  /** A built plugin's folder, mounted read-only in place of the image's. */
  plugin?: string | undefined;
  screen: string;
  image: string;
  /** This checkout's test/hand-copy, mounted read-only at /hc. */
  tools: string;
  /** The volume that keeps Obsidian's downloads. */
  cacheVolume: string;
}

/** The arguments of `docker run` that start a session. */
export function startArgs(options: StartOptions): string[] {
  const { container, out, examples, plugin, screen, image, tools } = options;
  return [
    "run",
    "--detach",
    "--name",
    container,
    "--init",
    "--shm-size=1g",
    "--env",
    `HAND_SCREEN=${screen}`,
    "--volume",
    `${options.cacheVolume}:/cache`,
    "--volume",
    `${out}:/out`,
    "--volume",
    `${tools}:/hc:ro`,
    ...(examples === undefined ? [] : ["--volume", `${examples}:/examples:ro`]),
    ...(plugin === undefined
      ? []
      : [
          "--volume",
          `${plugin}:/hand-plugin:ro`,
          "--env",
          "E2E_PLUGIN_DIR=/hand-plugin",
        ]),
    "--entrypoint",
    "sh",
    image,
    "/hc/session.sh",
  ];
}

/** The arguments of `docker exec` for `examples`, its folders in /examples. */
export function examplesArgs(
  container: string,
  folder: string,
  outName: string,
  flags: readonly string[],
  shell: Shell,
): string[] {
  return [
    "exec",
    container,
    "node",
    "/hc/examples.ts",
    folder === "." ? "/examples" : `/examples/${folder}`,
    `/out/${outName}`,
    ...flags.map((flag) => containerArg(flag, shell)),
  ];
}

/**
 * The launcher's own arguments. After `run <name>` and a flag of its own, the
 * rest is the command it passes on, and so is a `--help` among them.
 */
export function ownArgs(args: readonly string[]): readonly string[] {
  if (args[0] !== "run") return args;
  return args.slice(0, args[2]?.startsWith("-") === true ? 3 : 2);
}

/** The arguments of `docker exec` for `run`, in /hc. */
export function runArgs(
  container: string,
  rest: readonly string[],
  shell: Shell,
): string[] {
  const interactive = rest[0] === "--stdin";
  const args = interactive ? rest.slice(1) : rest;
  if (args.length === 0) throw new Error("run needs a command");
  return [
    "exec",
    ...(interactive ? ["--interactive"] : []),
    "--workdir",
    "/hc",
    container,
    ...args.map((arg) => containerArg(arg, shell)),
  ];
}

/** The arguments of `docker exec` for `hand`, its actions on standard input. */
export function handArgs(container: string): string[] {
  return ["exec", "--interactive", container, "node", "/hc/hand.ts", "-"];
}

/** The arguments of `docker exec` for `geometry`. */
export function geometryArgs(
  container: string,
  rest: readonly string[],
): string[] {
  return ["exec", container, "node", "/hc/geometry.ts", ...rest];
}

/** The arguments of `docker exec` for `env`'s reading inside the session. */
export function environmentArgs(container: string): string[] {
  return ["exec", container, "node", "/hc/environment.ts"];
}

/** The arguments of `docker exec` that print the record `start` wrote. */
export function recordArgs(container: string): string[] {
  return ["exec", container, "cat", "/out/session.json"];
}

/** When the session came up, from the record `start` wrote. */
export function sessionStart(json: string): Date {
  const record: unknown = JSON.parse(json);
  const startedAt =
    typeof record === "object" && record !== null && "startedAt" in record
      ? record.startedAt
      : undefined;
  const start = typeof startedAt === "string" ? new Date(startedAt) : undefined;
  if (start === undefined || Number.isNaN(start.getTime()))
    throw new Error("session.json does not say when the session started");
  return start;
}

/** How long a run may take, in minutes. */
const hour = 60;

/**
 * What `clock` prints: the whole minutes since the session came up, and how
 * many of the hour are left. The record's time is in UTC, and whoever reads
 * a clock of their own may not be, so the tool does the subtraction.
 */
export function clockLine(start: Date, now: Date): string {
  const used = Math.max(
    0,
    Math.floor((now.getTime() - start.getTime()) / 60_000),
  );
  const left =
    used < hour
      ? `${String(hour - used)} min of the hour left`
      : `the hour ended ${String(used - hour)} min ago`;
  return `${String(used)} min since the session came up at ${start.toISOString()}; ${left}`;
}

/** The image a container runs, from `docker inspect`'s JSON. */
export function inspectedImage(json: string): { tag: string; id: string } {
  const state: unknown = JSON.parse(json);
  const config =
    typeof state === "object" && state !== null && "Config" in state
      ? state.Config
      : undefined;
  const tag =
    typeof config === "object" && config !== null && "Image" in config
      ? config.Image
      : undefined;
  const id =
    typeof state === "object" && state !== null && "Image" in state
      ? state.Image
      : undefined;
  if (typeof tag !== "string" || typeof id !== "string")
    throw new Error("docker inspect gave no image for the session");
  return { tag, id };
}

/** The arguments of `docker exec` that list what the output folder holds. */
export function listingArgs(container: string): string[] {
  return [
    "exec",
    "--workdir",
    "/out",
    container,
    "sh",
    "-c",
    "ls -1d * shots/* packets/*/brief.md 2>/dev/null; true",
  ];
}

/**
 * What the recipe's steps leave in the output folder, as the table at the
 * end of its step 11 lists them, each with its step. A packet's folder has a
 * name of the run's choosing, so the brief of any one stands for step 9.
 */
const stepFiles: readonly (readonly [file: string | RegExp, step: number])[] = [
  ["environment.json", 1],
  ["contracts.md", 2],
  ["settings.md", 3],
  ["environment-fitted.json", 3],
  ["friction.md", 4],
  ["attempts.tsv", 4],
  ["measurements.tsv", 5],
  ["shots/t16.png", 7],
  ["shots/t12.png", 7],
  [/^packets\/[^/]+\/brief\.md$/, 9],
  ["report.md", 11],
];

/**
 * The files the recipe's steps leave that a listing of the output folder
 * lacks, each as `<file> (step <n>)`.
 */
export function missingFiles(listing: string): string[] {
  const held = listing.split(/\r?\n/).map((line) => line.trim());
  return stepFiles
    .filter(([file]) =>
      typeof file === "string"
        ? !held.includes(file)
        : !held.some((line) => file.test(line)),
    )
    .map(
      ([file, step]) =>
        `${typeof file === "string" ? file : "packets, with a packet"} (step ${String(step)})`,
    );
}

/**
 * Why `stop` does not stop a session yet, or null if it may: while the hour
 * has time left, the output folder has to hold what the steps leave.
 */
export function stopRefusal(
  start: Date,
  now: Date,
  listing: string,
): string | null {
  const left = hour - Math.floor((now.getTime() - start.getTime()) / 60_000);
  const missing = missingFiles(listing);
  if (left <= 0 || missing.length === 0) return null;
  return [
    `Not stopped: ${String(left)} min of the hour are left, and /out lacks what these steps leave:`,
    ...missing.map((file) => `  ${file}`),
    "Go on with those steps. To stop all the same, add --unfinished, and say in the report what was left out and why.",
  ].join("\n");
}
