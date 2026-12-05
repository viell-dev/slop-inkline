// Prints, as JSON, what the session runs: Inkline's version and the hash of
// each of its files, Obsidian's and Electron's versions, the window, the
// appearance and fonts of notes, and Inkline's settings. session.ts env runs
// it in the session and adds what the host knows.

import { parseArgs } from "node:util";
import { Page, windowAdvice, windowStatus } from "./support/cdp.ts";
import {
  fileHashes,
  pageRecord,
  renderedFonts,
} from "./support/environment.ts";
import { showHelp } from "./support/help.ts";

await showHelp("usage: node environment.ts");
// It takes no arguments, and refuses any.
parseArgs({ args: process.argv.slice(2), options: {} });

const page = await Page.open();
try {
  const { dir, selector, ...record } = await page.evaluate(pageRecord);
  const status = await windowStatus(page);
  for (const line of windowAdvice(status.warnings)) console.error(line);
  if (!record.obsidian.version || !record.obsidian.electron)
    throw new Error(
      "Could not read the running Obsidian and Electron versions",
    );
  const files = await fileHashes(dir);
  for (const file of ["main.js", "manifest.json", "styles.css"]) {
    if (!files[file]) throw new Error(`Missing loaded plugin file ${file}`);
  }
  const out = {
    ...record,
    ...status,
    appearance: {
      ...record.appearance,
      ...(await renderedFonts(page, selector, record.appearance)),
    },
    plugin: { ...record.plugin, files },
  };
  console.log(JSON.stringify(out));
} finally {
  page.close();
}
