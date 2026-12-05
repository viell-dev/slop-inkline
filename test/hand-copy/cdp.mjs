// The debugging protocol's connection to a running Obsidian's window.

const port = Number(process.env.HAND_PORT ?? 9222);

export class Page {
  #socket;
  #next = 1;
  #waiting = new Map();

  static async open(windowTitle) {
    const targets = await (
      await fetch(`http://127.0.0.1:${String(port)}/json/list`)
    ).json();
    const target = targets.find(
      (candidate) =>
        candidate.type === "page" &&
        (windowTitle === undefined
          ? candidate.url.startsWith("app://")
          : candidate.title.startsWith(windowTitle)),
    );
    if (target === undefined)
      throw new Error(`no Obsidian window found: ${windowTitle ?? "main"}`);
    const socket = new WebSocket(target.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      socket.addEventListener("open", resolve, { once: true });
      socket.addEventListener("error", reject, { once: true });
    });
    return new Page(socket);
  }

  constructor(socket) {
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
