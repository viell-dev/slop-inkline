// The actions that hand.ts carries out, as an agent writes them in JSON, and
// the checks that a parsed value is one.

import { isRecord } from "./json.ts";

/** A point in window CSS pixels from the window's top left corner. */
export type Point = [number, number];
/** A point, or "here" for where the pointer is. */
export type Pointer = Point | "here";
/** x, y, width, and height in window CSS pixels. */
export type Clip = [number, number, number, number];

export interface ShotAction {
  shot: string;
  clip?: Clip;
  scale?: number;
}
export interface LookAction {
  look: string;
  clip?: Clip;
  scale?: number;
  step?: number;
}
export interface MoveAction {
  move: Point;
}
export interface WheelAction {
  wheel: Point;
  deltaY: number;
}
export interface ClickAction {
  click: Pointer;
  count?: number;
  shift?: boolean;
}
export interface StrokeAction {
  stroke: [Pointer, ...Point[]];
  shift?: boolean[];
}
export interface KeyAction {
  key: string;
}
export interface TypeAction {
  type: string;
}
export interface WaitForAction {
  waitFor: string;
  timeout?: number;
}
export interface WaitAction {
  wait: number;
}
/** How the hand moves: see {@link Hand.set}. */
export interface HandSettings {
  speed?: number;
  wobble?: number;
  seed?: number;
}
export interface HandAction {
  hand: HandSettings;
}
export interface ClipboardAction {
  clipboard: string;
}
export interface DropAction {
  drop: string;
  at: Point;
}
export interface EvalAction {
  eval: string;
}
export interface LabelAction {
  label: string | null;
  note?: string;
}
export interface WindowAction {
  window: string | null;
  timeout?: number;
}

export type Action =
  | ShotAction
  | LookAction
  | MoveAction
  | WheelAction
  | ClickAction
  | StrokeAction
  | KeyAction
  | TypeAction
  | WaitForAction
  | WaitAction
  | HandAction
  | ClipboardAction
  | DropAction
  | EvalAction
  | LabelAction
  | WindowAction;

const isNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isFinite(value);

export function isPoint(value: unknown): value is Point {
  return Array.isArray(value) && value.length === 2 && value.every(isNumber);
}

const isPointer = (value: unknown): value is Pointer =>
  value === "here" || isPoint(value);

const isClip = (value: unknown): value is Clip =>
  Array.isArray(value) && value.length === 4 && value.every(isNumber);

/** Whether `object[key]` is absent or passes `check`. */
function optional(
  object: Record<string, unknown>,
  key: string,
  check: (value: unknown) => boolean,
): boolean {
  return object[key] === undefined || check(object[key]);
}

const isStroke = (value: unknown): value is StrokeAction["stroke"] =>
  Array.isArray(value) &&
  value.length > 0 &&
  isPointer(value[0]) &&
  value.slice(1).every(isPoint);

const isHandSettings = (value: unknown): value is HandSettings =>
  isRecord(value) &&
  optional(value, "speed", isNumber) &&
  optional(value, "wobble", isNumber) &&
  optional(value, "seed", isNumber);

/**
 * Checks one action, in the order hand.ts tells them apart, and says what is
 * wrong with one that is not right. The action is given back as it was, with
 * any other fields it has, as the log keeps it.
 */
export function parseAction(value: unknown): Action {
  if (!isRecord(value))
    throw new Error(`unknown action ${JSON.stringify(value)}`);
  const action = value;
  const wrong = (needs: string) =>
    new Error(`${needs}: ${JSON.stringify(action)}`);
  if ("label" in action) {
    if (!isLabelName(action.label))
      throw new Error("label must be a nonempty single-line name or null");
    if (!isLabel(action)) throw new Error("label note must be a string");
    return action;
  }
  if ("window" in action) {
    if (isWindow(action)) return action;
    throw new Error('window must be a title\'s start, "main", or null');
  }
  if ("shot" in action || "look" in action) {
    if (isShot(action) || isLook(action)) return action;
    throw wrong(
      "shot and look need a file, and optionally a clip of four numbers, a scale, and a step",
    );
  }
  if ("move" in action) {
    if (isMove(action)) return action;
    throw wrong("move needs a point [x, y]");
  }
  if ("wheel" in action) {
    if (isWheel(action)) return action;
    throw wrong("wheel needs a point [x, y] and a number deltaY");
  }
  if ("click" in action) {
    if (isClick(action)) return action;
    throw wrong(
      'click needs a point [x, y] or "here", and optionally a whole count and a Boolean shift',
    );
  }
  if ("stroke" in action) {
    if (isStrokeAction(action)) return action;
    throw wrong(
      'stroke needs points [x, y], the first of which can be "here", and optionally Booleans for shift',
    );
  }
  if ("key" in action) {
    if (isKey(action)) return action;
    throw wrong("key needs a key's name");
  }
  if ("type" in action) {
    if (isType(action)) return action;
    throw wrong("type needs text");
  }
  // waitForScreen checks the screen and the timeout, with its own message.
  if ("waitFor" in action) {
    if (isWaitFor(action)) return action;
    throw new Error(
      "waitFor needs editor or note and a positive timeout in milliseconds",
    );
  }
  if ("wait" in action) {
    if (isWait(action)) return action;
    throw wrong("wait needs milliseconds");
  }
  if ("hand" in action) {
    if (isHand(action)) return action;
    throw wrong("hand takes numbers for speed, wobble, and seed");
  }
  if ("clipboard" in action) {
    if (isClipboard(action)) return action;
    throw wrong("clipboard needs a picture's path");
  }
  if ("drop" in action) {
    if (isDrop(action)) return action;
    throw wrong("drop needs a file's path and a point [x, y] at");
  }
  if ("eval" in action) {
    if (isEval(action)) return action;
    throw wrong("eval needs an expression");
  }
  throw new Error(`unknown action ${JSON.stringify(action)}`);
}

/** A label: a nonempty single-line name, or null for none. */
function isLabelName(label: unknown): label is string | null {
  return (
    label === null ||
    (typeof label === "string" &&
      label.trim() !== "" &&
      !/[\t\r\n]/.test(label) &&
      label !== "(none)")
  );
}

function isLabel(
  action: Record<string, unknown>,
): action is LabelAction & Record<string, unknown> {
  return (
    isLabelName(action.label) &&
    (action.note === undefined || typeof action.note === "string")
  );
}

function isWindow(
  action: Record<string, unknown>,
): action is WindowAction & Record<string, unknown> {
  return (
    (action.window === null || typeof action.window === "string") &&
    optional(action, "timeout", isNumber)
  );
}

function isShot(
  action: Record<string, unknown>,
): action is ShotAction & Record<string, unknown> {
  return (
    typeof action.shot === "string" &&
    optional(action, "clip", isClip) &&
    optional(action, "scale", isNumber)
  );
}

function isLook(
  action: Record<string, unknown>,
): action is LookAction & Record<string, unknown> {
  return (
    action.shot === undefined &&
    typeof action.look === "string" &&
    optional(action, "clip", isClip) &&
    optional(action, "scale", isNumber) &&
    optional(action, "step", (step) => isNumber(step) && step > 0)
  );
}

function isMove(
  action: Record<string, unknown>,
): action is MoveAction & Record<string, unknown> {
  return isPoint(action.move);
}

function isWheel(
  action: Record<string, unknown>,
): action is WheelAction & Record<string, unknown> {
  return isPoint(action.wheel) && isNumber(action.deltaY);
}

function isClick(
  action: Record<string, unknown>,
): action is ClickAction & Record<string, unknown> {
  return (
    isPointer(action.click) &&
    optional(
      action,
      "count",
      (count) => Number.isSafeInteger(count) && Number(count) > 0,
    ) &&
    optional(action, "shift", (shift) => typeof shift === "boolean")
  );
}

function isStrokeAction(
  action: Record<string, unknown>,
): action is StrokeAction & Record<string, unknown> {
  return (
    isStroke(action.stroke) &&
    optional(
      action,
      "shift",
      (shift) =>
        Array.isArray(shift) &&
        shift.every((value) => typeof value === "boolean"),
    )
  );
}

function isKey(
  action: Record<string, unknown>,
): action is KeyAction & Record<string, unknown> {
  return typeof action.key === "string" && action.key !== "";
}

function isType(
  action: Record<string, unknown>,
): action is TypeAction & Record<string, unknown> {
  return typeof action.type === "string";
}

function isWaitFor(
  action: Record<string, unknown>,
): action is WaitForAction & Record<string, unknown> {
  return (
    (action.waitFor === "editor" || action.waitFor === "note") &&
    optional(action, "timeout", (timeout) => isNumber(timeout) && timeout > 0)
  );
}

function isWait(
  action: Record<string, unknown>,
): action is WaitAction & Record<string, unknown> {
  return isNumber(action.wait) && action.wait >= 0;
}

function isHand(
  action: Record<string, unknown>,
): action is HandAction & Record<string, unknown> {
  return isHandSettings(action.hand);
}

function isClipboard(
  action: Record<string, unknown>,
): action is ClipboardAction & Record<string, unknown> {
  return typeof action.clipboard === "string";
}

function isDrop(
  action: Record<string, unknown>,
): action is DropAction & Record<string, unknown> {
  return typeof action.drop === "string" && isPoint(action.at);
}

function isEval(
  action: Record<string, unknown>,
): action is EvalAction & Record<string, unknown> {
  return typeof action.eval === "string";
}

/** The actions of a run, which must be a JSON array. */
export function actionList(value: unknown): unknown[] {
  if (!Array.isArray(value))
    throw new Error("The actions must be a JSON array");
  return value;
}
