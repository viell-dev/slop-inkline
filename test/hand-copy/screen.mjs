import { setTimeout as pause } from "node:timers/promises";

function screen(target) {
  const modal = Array.from(document.querySelectorAll(".modal-container")).at(
    -1,
  );
  if (target === "editor") {
    const surface = modal?.querySelector(".inkline-editor .inkline-surface");
    if (!surface?.width || !modal.querySelector(".inkline-name")) return null;
    const { x, y, width, height } = surface.getBoundingClientRect();
    return width > 0 && height > 0
      ? { screen: target, x, y, width, height }
      : null;
  }
  if (modal || document.querySelector(".prompt-container")) return null;
  const leaf = window.app.workspace.activeLeaf;
  const path = leaf?.view.getViewType() === "markdown" && leaf.view.file?.path;
  return path ? { screen: target, path, mode: leaf.view.getMode() } : null;
}

export async function waitForScreen(page, target, timeout = 5000) {
  if (
    !["editor", "note"].includes(target) ||
    !Number.isFinite(timeout) ||
    timeout <= 0
  )
    throw new Error(
      "waitFor needs editor or note and a positive timeout in milliseconds",
    );
  const until = performance.now() + timeout;
  let previous;
  let since;
  while (performance.now() < until) {
    const found = await page.evaluate(screen, target);
    const signature = JSON.stringify(found);
    if (!found || signature !== previous) since = performance.now();
    else if (performance.now() - since >= 120) return found;
    previous = signature;
    await pause(40);
  }
  throw new Error(`Timed out after ${timeout} ms waiting for ${target}`);
}
