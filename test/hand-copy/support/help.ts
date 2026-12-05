// Help takes precedence over parsing arguments or doing the command's work.

export async function showHelp(usage: string): Promise<void> {
  const args = process.argv.slice(2);
  if (!args.includes("--help") && !args.includes("-h")) return;

  // Wait for stdout to finish writing, including when it goes to a pipe.
  await new Promise<void>((resolve, reject) => {
    process.stdout.write(
      `${usage}\nSee test/hand-copy/TOOLS.md.\n`,
      (error) => {
        if (error) reject(error);
        else resolve();
      },
    );
  });
  process.exit(0);
}
