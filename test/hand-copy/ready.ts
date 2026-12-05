// Waits until Obsidian's window is up with Inkline loaded, for session.sh.

import { setTimeout as pause } from "node:timers/promises";
import { parseArgs } from "node:util";
import { Page } from "./support/cdp.ts";
import { showHelp } from "./support/help.ts";

await showHelp("usage: node ready.ts");
// It takes no arguments, and refuses any.
parseArgs({ args: process.argv.slice(2), options: {} });

for (;;) {
  try {
    const page = await Page.open();
    try {
      // Throws while Obsidian has no app or plugins yet, as does Page.open
      // before its debugging port is up: either way, try again.
      if (
        await page.evaluate(() =>
          Boolean(window.app.plugins.plugins.inkline?.settingTab),
        )
      )
        break;
    } finally {
      page.close();
    }
  } catch {
    // The debugging port and the vault become available separately.
  }
  await pause(250);
}
