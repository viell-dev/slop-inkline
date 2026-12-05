import { setTimeout as pause } from "node:timers/promises";
import { Page } from "./support/cdp.ts";

for (;;) {
  try {
    const page = await Page.open();
    try {
      if (
        await page.evaluate(() =>
          Boolean(window.app?.plugins?.plugins?.inkline?.settingTab),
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
