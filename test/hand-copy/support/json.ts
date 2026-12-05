// What a tool reads from a file, an argument, or Obsidian's window is unknown
// until it has been checked. These are the checks every tool begins with.

/** Whether a value is an object, as JSON gives one, to read fields from. */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The value a JSON text holds, or an error that names where it came from. */
export function parseJson(text: string, source: string): unknown {
  try {
    const value: unknown = JSON.parse(text);
    return value;
  } catch {
    throw new Error(`${source} is not JSON`);
  }
}
