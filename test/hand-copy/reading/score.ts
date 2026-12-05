// Scores blind readers against the key, joins what they read with what the
// pixels measured, and writes the result. Plain Node.js, on the host or in
// a session.
//
// run.json names the key and the conditions (see ../TOOLS.md):
//   { "key": "prep/key.json",
//     "conditions": [ { "name": "c16", "shot": "shots/c16",
//                       "answers": "answers/c16", "notes": "…" } ] }
// Paths are relative to run.json. Each condition's answers directory holds
// one JSON file per reader, as the reader brief asks for.
//
// It writes, under <out dir>:
//   slots.tsv      each symbol and control character in each condition:
//                  what it is, what each reader took it for, how sure, and
//                  the measurements
//   summary.md     scoring and control counts by condition, set and reader,
//                  miscounts, repeated copies, and sureness
// Both contain answers from the key: keep them private.

import {
  readdir,
  readFile,
  mkdir,
  mkdtemp,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import { parseArgs } from "node:util";
import { showHelp } from "../support/help.ts";
import { parseJson } from "../support/json.ts";
import {
  newConditions,
  parseAnswers,
  parseRun,
  parseScoreKey,
  parseShot,
  relativeTo,
} from "../support/score-input.ts";
import { scoreReading } from "../support/score.ts";

const scoreUsage = "node test/hand-copy/reading/score.ts <run.json> <out dir>";
const initUsage =
  "node test/hand-copy/reading/score.ts init <key.json> <dir> --condition <name>=<shot prefix> [--condition <name>=<shot prefix> ...] [--append]";
await showHelp(`usage: ${scoreUsage}\n       ${initUsage}`);

function fileError(error: unknown, code: string): boolean {
  return error instanceof Error && "code" in error && error.code === code;
}

async function readJson(file: string): Promise<unknown> {
  return parseJson(await readFile(file, "utf8"), file);
}

async function init(args: string[]): Promise<void> {
  const {
    positionals,
    values: { append, condition: specs },
  } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      append: { type: "boolean" },
      condition: { type: "string", multiple: true },
    },
  });
  const [keyFile, dir] = positionals;
  if (
    keyFile === undefined ||
    dir === undefined ||
    positionals.length !== 2 ||
    !specs?.length
  )
    throw new Error(`Usage: ${initUsage}`);
  const file = path.join(dir, "run.json");
  const existing = await readFile(file, "utf8").catch((error: unknown) => {
    if (!fileError(error, "ENOENT")) throw error;
    return undefined;
  });
  const exists = new Error(
    "run.json already exists; use init --append to add conditions",
  );
  if (existing !== undefined && !append) throw exists;
  if (existing === undefined && append)
    throw new Error("init --append needs an existing run.json");
  parseScoreKey(await readJson(keyFile), keyFile);
  const run =
    existing === undefined
      ? undefined
      : parseRun(parseJson(existing, file), file);
  if (
    run &&
    path.relative(path.resolve(dir, run.key), path.resolve(keyFile)) !== ""
  )
    throw new Error(
      "init --append needs the same key as the existing run.json",
    );
  const conditions = newConditions(specs, dir, run);
  for (const { answers } of conditions) {
    const folder = path.join(dir, answers);
    await mkdir(folder, { recursive: true });
    if ((await readdir(folder)).length !== 0)
      throw new Error(`Answers folder is in use: ${folder}`);
  }
  if (run) {
    run.conditions.push(...conditions);
    const staging = await mkdtemp(path.join(dir, ".score-"));
    try {
      const replacement = path.join(staging, "run.json");
      await writeFile(replacement, JSON.stringify(run, null, 2) + "\n");
      await rename(replacement, file);
    } finally {
      await rm(staging, { recursive: true, force: true });
    }
  } else {
    await writeFile(
      file,
      JSON.stringify({ key: relativeTo(dir, keyFile), conditions }, null, 2) +
        "\n",
      { flag: "wx" },
    ).catch((error: unknown) => {
      if (fileError(error, "EEXIST")) throw exists;
      throw error;
    });
  }
  console.log(file);
}

async function score(args: string[]): Promise<void> {
  const {
    positionals: [runFile, out],
  } = parseArgs({ args, allowPositionals: true });
  if (runFile === undefined || out === undefined) {
    console.error(`usage: ${scoreUsage}`);
    process.exitCode = 2;
    return;
  }
  const base = path.dirname(runFile);
  const run = parseRun(await readJson(runFile), runFile);
  const keyFile = path.resolve(base, run.key);
  const key = parseScoreKey(await readJson(keyFile), keyFile);
  const inputs = [];
  for (const condition of run.conditions) {
    const shotFile = path.resolve(base, `${condition.shot}.json`);
    const shot = parseShot(await readJson(shotFile), shotFile);
    const answerDir = path.resolve(base, condition.answers);
    const readerFiles = (await readdir(answerDir))
      .filter((file) => file.endsWith(".json"))
      .sort();
    const readers = [];
    for (const file of readerFiles) {
      const answerFile = path.join(answerDir, file);
      readers.push({
        name: file.slice(0, -5),
        answers: parseAnswers(await readJson(answerFile), answerFile),
      });
    }
    inputs.push({ condition, shot, readers });
  }
  const result = scoreReading(key, inputs);
  await mkdir(out, { recursive: true });
  await writeFile(path.join(out, "slots.tsv"), result.slots);
  await writeFile(path.join(out, "summary.md"), result.summary);
  console.log(result.consoleSummary);
}

const args = process.argv.slice(2);
if (args[0] === "init") await init(args.slice(1));
else await score(args);
