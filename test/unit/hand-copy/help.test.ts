import { spawnSync } from "node:child_process";
import { describe, expect, it } from "vitest";

const usage = "usage: node command.ts <file>\n       node command.ts reset";

function run(args: string[]) {
  // Give the evaluated script an argv[1], as a command file would have.
  return spawnSync(
    process.execPath,
    [
      "--input-type=module",
      "--eval",
      `import { showHelp } from "./test/hand-copy/support/help.ts";
       await showHelp(${JSON.stringify(usage)});
       console.log("Command ran");`,
      "--",
      "command.ts",
      ...args,
    ],
    { encoding: "utf8", timeout: 5000 },
  );
}

describe("showHelp", () => {
  it.each([
    [["--help", "missing.json"]],
    [["missing.json", "-h", "--unknown"]],
    [["missing.json", "--", "--help"]],
  ])("prints usage and exits before the command runs with %j", (args) => {
    const result = run(args);
    expect(result.error).toBeUndefined();
    expect(result.status).toBe(0);
    expect(result.stderr).toBe("");
    expect(result.stdout).toBe(`${usage}\nSee test/hand-copy/TOOLS.md.\n`);
  });

  it("leaves arguments that merely contain a help flag to the command", () => {
    const result = run(["--file=--help", "-hand.json"]);
    expect(result.error).toBeUndefined();
    expect(result.status).toBe(0);
    expect(result.stderr).toBe("");
    expect(result.stdout).toBe("Command ran\n");
  });
});
