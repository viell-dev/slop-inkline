// The debugging protocol's connection to a running Obsidian's window.

const port = Number(process.env.HAND_PORT ?? 9222);

async function windows() {
  const targets = await (
    await globalThis.fetch(`http://127.0.0.1:${String(port)}/json/list`)
  ).json();
  return targets.filter(({ type }) => type === "page");
}

const isMain = (window) =>
  window.url.startsWith("app://") && !window.title.startsWith("Settings -");

export async function windowStatus(page) {
  const info = await page.evaluate(() => ({
    width: innerWidth,
    height: innerHeight,
    dpr: devicePixelRatio,
    availableWidth: screen.availWidth,
    availableHeight: screen.availHeight,
  }));
  const others = (await windows()).filter(({ id }) => id !== page.id);
  const warnings = others.map(
    ({ title }) => `Another Obsidian window is open: ${title}`,
  );
  // Xvfb's window manager normally leaves 6 px horizontally and 24 px
  // vertically for the frame. Tiling with a second window leaves much more.
  if (
    info.width < info.availableWidth - 32 ||
    info.height < info.availableHeight - 32
  ) {
    warnings.push(
      `The main window is ${info.width} × ${info.height} CSS px of a ${info.availableWidth} × ${info.availableHeight} CSS px screen.`,
    );
  }
  return { window: info, warnings };
}

export class Page {
  #socket;
  #next = 1;
  #waiting = new Map();

  static async open(windowTitle) {
    const target = (await windows()).find((candidate) =>
      windowTitle === undefined
        ? isMain(candidate)
        : candidate.title.startsWith(windowTitle),
    );
    if (target === undefined)
      throw new Error(`no Obsidian window found: ${windowTitle ?? "main"}`);
    const socket = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      socket.addEventListener("open", resolve, { once: true });
      socket.addEventListener("error", reject, { once: true });
    });
    return new Page(socket, target.id);
  }

  constructor(socket, id) {
    this.id = id;
    this.#socket = socket;
    socket.addEventListener("message", (event) => {
      const message = JSON.parse(event.data);
      const waiter = this.#waiting.get(message.id);
      if (waiter === undefined) return;
      this.#waiting.delete(message.id);
      if (message.error === undefined) waiter.resolve(message.result);
      else waiter.reject(new Error(JSON.stringify(message.error)));
    });
    socket.addEventListener("close", () => {
      for (const waiter of this.#waiting.values()) {
        waiter.reject(new Error("Obsidian debugging connection closed"));
      }
      this.#waiting.clear();
    });
  }

  async exists() {
    return (await windows()).some(({ id }) => id === this.id);
  }

  send(method, params = {}) {
    if (this.#socket.readyState !== WebSocket.OPEN)
      return Promise.reject(new Error("Obsidian debugging connection closed"));
    const id = this.#next++;
    return new Promise((resolve, reject) => {
      this.#waiting.set(id, { resolve, reject });
      this.#socket.send(JSON.stringify({ id, method, params }));
    });
  }

  async evaluate(code, argument) {
    const { result, exceptionDetails } = await this.send("Runtime.evaluate", {
      expression:
        typeof code === "function"
          ? `(${code.toString()})(${JSON.stringify(argument)})`
          : code,
      awaitPromise: true,
      returnByValue: true,
    });
    if (exceptionDetails !== undefined) {
      throw new Error(
        exceptionDetails.exception?.description ?? exceptionDetails.text,
      );
    }
    return result.value;
  }

  close() {
    this.#socket.close();
  }
}
