// The debugging protocol's connection to a running Obsidian's window.

const port = Number(process.env.HAND_PORT ?? 9222);

export class Page {
  #socket;
  #next = 1;
  #waiting = new Map();

  static async open() {
    const targets = await (
      await fetch(`http://127.0.0.1:${String(port)}/json/list`)
    ).json();
    const target = targets.find(
      (candidate) =>
        candidate.type === "page" && candidate.url.startsWith("app://"),
    );
    if (target === undefined) throw new Error("no Obsidian window found");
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
  }

  send(method, params = {}) {
    const id = this.#next++;
    return new Promise((resolve, reject) => {
      this.#waiting.set(id, { resolve, reject });
      this.#socket.send(JSON.stringify({ id, method, params }));
    });
  }

  close() {
    this.#socket.close();
  }
}
