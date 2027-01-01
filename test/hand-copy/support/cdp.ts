// The debugging protocol's connection to a running Obsidian's window, and
// what the tools wait for in it.

import { setTimeout as pause } from "node:timers/promises";
import { isRecord } from "./json.ts";

/** A function sent to the page as its source text: see {@link Page.evaluate}. */
// The parameters are never[] so that any function can stand in the list.
export type PageFunction = (...args: never[]) => unknown;

/** A window the debugging port lists. */
interface Target {
  id: string;
  type: string;
  url: string;
  title: string;
  webSocketDebuggerUrl: string;
}

function isTarget(value: unknown): value is Target {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.type === "string" &&
    typeof value.url === "string" &&
    typeof value.title === "string" &&
    typeof value.webSocketDebuggerUrl === "string"
  );
}

function port(): number {
  return Number(process.env.HAND_PORT ?? 9222);
}

async function windows(): Promise<Target[]> {
  const response = await globalThis.fetch(
    `http://127.0.0.1:${String(port())}/json/list`,
  );
  const targets: unknown = await response.json();
  if (!Array.isArray(targets))
    throw new Error("The debugging port did not list its windows");
  return targets.filter(isTarget).filter(({ type }) => type === "page");
}

const isMain = (window: Target) =>
  window.url.startsWith("app://") && !window.title.startsWith("Settings -");

/** A window's size in CSS pixels, its pixel ratio, and its screen's size. */
export interface WindowInfo {
  width: number;
  height: number;
  dpr: number;
  availableWidth: number;
  availableHeight: number;
}

export interface WindowStatus {
  window: WindowInfo;
  warnings: string[];
}

/** Warnings for a main window that another one shares the screen with. */
export function windowWarnings(
  info: WindowInfo,
  otherTitles: readonly string[],
): string[] {
  const warnings = otherTitles.map(
    (title) => `Another Obsidian window is open: ${title}`,
  );
  // Xvfb's window manager normally leaves 6 px horizontally and 24 px
  // vertically for the frame. Tiling with a second window leaves much more.
  if (
    info.width < info.availableWidth - 32 ||
    info.height < info.availableHeight - 32
  ) {
    warnings.push(
      `The main window is ${String(info.width)} × ${String(info.height)} CSS px of a ${String(info.availableWidth)} × ${String(info.availableHeight)} CSS px screen.`,
    );
  }
  return warnings;
}

/**
 * What a tool says on standard error of those warnings: each of them, and how
 * to be rid of a window that was opened by mistake.
 */
export function windowAdvice(warnings: readonly string[]): string[] {
  if (warnings.length === 0) return [];
  return [
    ...warnings.map((warning) => `Warning: ${warning}`),
    'Places in the main window are not where a look of the full window had them, and a part of the editor can lie outside it. A window that was not meant to open closes with the close button of its title bar, in a command of the hand that begins with {"window": "<the start of its title>"}.',
  ];
}

export async function windowStatus(page: Page): Promise<WindowStatus> {
  const info = await page.evaluate((): WindowInfo => ({
    width: innerWidth,
    height: innerHeight,
    dpr: devicePixelRatio,
    availableWidth: screen.availWidth,
    availableHeight: screen.availHeight,
  }));
  const others = (await windows()).filter(({ id }) => id !== page.id);
  return {
    window: info,
    warnings: windowWarnings(
      info,
      others.map(({ title }) => title),
    ),
  };
}

interface Waiter {
  resolve: (result: unknown) => void;
  reject: (error: Error) => void;
}

/** The text that calls `fn` in the page, with its helpers defined first. */
export function evaluationSource(
  fn: PageFunction,
  argument: unknown,
  helpers: readonly PageFunction[] = [],
): string {
  const json = argument === undefined ? "undefined" : JSON.stringify(argument);
  const call = `(${fn.toString()})(${[json, ...helpers.map(({ name }) => name)].join(", ")})`;
  if (helpers.length === 0) return call;
  return `(() => {\n${helpers.map(String).join("\n")}\nreturn ${call};\n})()`;
}

export class Page {
  readonly id: string;
  #socket: WebSocket;
  #next = 1;
  #waiting = new Map<number, Waiter>();

  static async open(windowTitle?: string): Promise<Page> {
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

  constructor(socket: WebSocket, id: string) {
    this.id = id;
    this.#socket = socket;
    socket.addEventListener("message", (event) => {
      if (typeof event.data !== "string") return;
      const message: unknown = JSON.parse(event.data);
      if (!isRecord(message) || typeof message.id !== "number") return;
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

  async exists(): Promise<boolean> {
    return (await windows()).some(({ id }) => id === this.id);
  }

  /** Calls the protocol: what it returns is for the caller to check. */
  send(method: string, params: object = {}): Promise<unknown> {
    if (this.#socket.readyState !== WebSocket.OPEN)
      return Promise.reject(new Error("Obsidian debugging connection closed"));
    const id = this.#next++;
    return new Promise((resolve, reject) => {
      this.#waiting.set(id, { resolve, reject });
      this.#socket.send(JSON.stringify({ id, method, params }));
    });
  }

  /**
   * Runs an expression in the page, or calls a function there with a JSON
   * argument. The function is sent as its source text, which Node.js has
   * already blanked the types out of, so it must stand alone: it can use only
   * the page's globals, and the helpers given, which are defined beside it
   * under their own names and passed to it after the argument as well. What
   * it returns comes back as JSON: a function's result has the type it
   * declares, as its code is type-checked against the DOM, and an
   * expression's is unknown.
   */
  evaluate(expression: string): Promise<unknown>;
  evaluate<R>(fn: () => R): Promise<Awaited<R>>;
  evaluate<A, R>(fn: (argument: A) => R, argument: A): Promise<Awaited<R>>;
  evaluate<A, H extends readonly PageFunction[], R>(
    fn: (argument: A, ...helpers: H) => R,
    argument: A,
    helpers: H,
  ): Promise<Awaited<R>>;
  async evaluate(
    code: string | PageFunction,
    argument?: unknown,
    helpers: readonly PageFunction[] = [],
  ): Promise<unknown> {
    const reply = await this.send("Runtime.evaluate", {
      expression:
        typeof code === "function"
          ? evaluationSource(code, argument, helpers)
          : code,
      awaitPromise: true,
      returnByValue: true,
    });
    if (!isRecord(reply) || !isRecord(reply.result))
      throw new Error("Runtime.evaluate gave no result");
    const { exceptionDetails } = reply;
    if (isRecord(exceptionDetails)) {
      const { exception, text } = exceptionDetails;
      const description = isRecord(exception)
        ? exception.description
        : undefined;
      throw new Error(
        typeof description === "string"
          ? description
          : typeof text === "string"
            ? text
            : JSON.stringify(exceptionDetails),
      );
    }
    return reply.result.value;
  }

  /** The window's size, in its CSS pixels. */
  size(): Promise<{ width: number; height: number }> {
    return this.evaluate(() => ({ width: innerWidth, height: innerHeight }));
  }

  close(): void {
    this.#socket.close();
  }
}

/**
 * A window's protocol and the code run in its page: all that most tools need
 * of a {@link Page}, and what a test can stand in for.
 */
export type PageCalls = Pick<Page, "send" | "evaluate">;

/** What `waitFor` waits for. */
export type ScreenName = "editor" | "note";

export type Screen =
  | { screen: "editor"; x: number; y: number; width: number; height: number }
  | { screen: "note"; path: string; mode: string };

/** The parts of Obsidian's app that the tools use in the page. */
export interface ObsidianApp {
  workspace: {
    activeLeaf: { view: ObsidianLeafView } | null;
    activeEditor: { editor?: ObsidianEditor | undefined } | null;
    getActiveFile(): { path: string } | null;
    getLeaf(newLeaf: boolean): ObsidianLeaf;
  };
  plugins: { plugins: Partial<Record<string, InklinePlugin>> };
  vault: {
    adapter: {
      getBasePath(): string;
      readBinary(path: string): Promise<ArrayBuffer>;
    };
    getFiles(): { name: string; path: string }[];
    getFileByPath(path: string): ObsidianFile | null;
    getFolderByPath(path: string): object | null;
    create(path: string, data: string): Promise<ObsidianFile>;
    modify(file: ObsidianFile, data: string): Promise<void>;
    createFolder(path: string): Promise<unknown>;
  };
  commands: { executeCommandById(id: string): boolean };
  customCss?: { theme?: string };
  getBaseFontSize(): number;
  setBaseFontSize(size: number): void;
  changeTheme(theme: string): void;
  loadLocalStorage(key: string): unknown;
}

/** A file of the vault. */
export interface ObsidianFile {
  name: string;
  path: string;
  extension: string;
}

/** A place in a note's text. */
export interface EditorPosition {
  line: number;
  ch: number;
}

/** A note's editor. */
export interface ObsidianEditor {
  focus(): void;
  getValue(): string;
  getLine(line: number): string;
  lastLine(): number;
  offsetToPos(offset: number): EditorPosition;
  setCursor(position: EditorPosition): void;
  replaceSelection(text: string): void;
}

interface ObsidianLeafView {
  getViewType(): string;
  getMode?: () => string;
  file?: { path: string } | null;
  containerEl?: HTMLElement;
  editor?: ObsidianEditor;
}

/** A tab of the workspace. */
export interface ObsidianLeaf {
  view: ObsidianLeafView;
  openFile(
    file: ObsidianFile,
    state?: { active?: boolean; state?: Record<string, unknown> },
  ): Promise<void>;
}

/** Inkline as Obsidian holds it. */
export interface InklinePlugin {
  manifest: { dir: string; version: string };
  settingTab: {
    getControlValue(key: string): unknown;
    setControlValue(key: string, value: unknown): Promise<void>;
  };
}

/** What Electron gives the page through `require`. */
export interface Electron {
  nativeImage: {
    createFromPath(path: string): {
      isEmpty(): boolean;
      toPNG(): Uint8Array<ArrayBuffer>;
    };
  };
}

declare global {
  interface Window {
    /** Obsidian's app, which it puts on the window. */
    app: ObsidianApp;
    /** Electron's modules, in Obsidian's window. */
    require(module: "electron"): Electron;
    /** The pictures that examples.ts keeps for its contact sheets. */
    handExamples?: Map<string, OffscreenCanvas>;
  }
}

/**
 * Runs in the page: the element of the editor in front, or null if none is.
 * That is the quick editor over the note, or else the full editor, if its tab
 * is the active one: those in other tabs stay in the page too.
 */
export function frontEditor(): Element | null {
  return (
    Array.from(document.querySelectorAll(".modal.inkline-editor")).at(-1) ??
    document.querySelector(".workspace-leaf.mod-active .inkline-editor")
  );
}

/** Runs in the page: the screen in front, if it is the one asked for. */
function currentScreen(target: ScreenName): Screen | null {
  const modal = Array.from(document.querySelectorAll(".modal-container")).at(
    -1,
  );
  if (target === "editor") {
    const editor = frontEditor();
    const surface = editor?.querySelector(".inkline-surface");
    if (
      !(surface instanceof HTMLCanvasElement) ||
      !surface.width ||
      !editor?.querySelector(".inkline-name") ||
      (modal && !modal.contains(editor))
    )
      return null;
    const { x, y, width, height } = surface.getBoundingClientRect();
    return width > 0 && height > 0
      ? { screen: target, x, y, width, height }
      : null;
  }
  if (modal || document.querySelector(".prompt-container")) return null;
  const view = window.app.workspace.activeLeaf?.view;
  const path = view?.getViewType() === "markdown" && view.file?.path;
  return path && view.getMode
    ? { screen: target, path, mode: view.getMode() }
    : null;
}

export function isScreenName(value: unknown): value is ScreenName {
  return value === "editor" || value === "note";
}

/** Waits for a screen to come up and hold still for 120 ms. */
export async function waitForScreen(
  page: PageCalls,
  target: unknown,
  timeout: unknown = 5000,
): Promise<Screen> {
  if (
    !isScreenName(target) ||
    typeof timeout !== "number" ||
    !Number.isFinite(timeout) ||
    timeout <= 0
  )
    throw new Error(
      "waitFor needs editor or note and a positive timeout in milliseconds",
    );
  const until = performance.now() + timeout;
  let previous: string | undefined;
  let since = performance.now();
  while (performance.now() < until) {
    const found = await page.evaluate<
      ScreenName,
      readonly PageFunction[],
      Screen | null
    >(currentScreen, target, [frontEditor]);
    const signature = JSON.stringify(found);
    if (!found || signature !== previous) since = performance.now();
    else if (performance.now() - since >= 120) return found;
    previous = signature;
    await pause(40);
  }
  throw new Error(
    `Timed out after ${String(timeout)} ms waiting for ${target}`,
  );
}
